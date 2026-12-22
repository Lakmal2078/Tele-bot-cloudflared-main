import { GrammyError, HttpError } from "grammy";
import { Language, t } from "../i18n";
import { logBotError } from "../logger";
import { BotRuntime, getUserLang } from "./context";

export function registerErrorHandler(runtime: BotRuntime) {
  const { bot, env, mainMenu } = runtime;

  // Global error handler to prevent silent drops and raw stack traces
  bot.catch(async (err) => {
    const ctx = err.ctx;
    const error = err.error;

    // Log detailed technical telemetry server-side
    const errMessage = error instanceof Error ? error.message : String(error);
    const errStack = error instanceof Error ? error.stack : undefined;
    const errSource =
      error instanceof GrammyError
        ? "GrammyError"
        : error instanceof HttpError
        ? "HttpError"
        : "UnhandledBotError";

    if (error instanceof GrammyError) {
      console.error(`[Telegram GrammyError] Update ${ctx.update.update_id}:`, error.description);
    } else if (error instanceof HttpError) {
      console.error(`[Telegram HttpError] Update ${ctx.update.update_id}:`, error.message);
    } else {
      console.error(`[Bot Unhandled Error] Update ${ctx.update.update_id}:`, error);
    }

    // Persist structured error log to Cloudflare R2
    logBotError(
      env,
      {
        source: errSource,
        message: errMessage,
        stack: errStack,
        errorDetails:
          error instanceof GrammyError
            ? { description: error.description, parameters: error.parameters }
            : undefined,
        context: {
          updateId: ctx.update?.update_id,
          userId: ctx.from?.id,
          username: ctx.from?.username,
          chatId: ctx.chat?.id,
        },
      },
      ctx.waitUntil
    );

    // Safely dismiss pending callback queries to stop spinner
    if (ctx.callbackQuery) {
      try {
        await ctx.answerCallbackQuery({
          text: "⚠️ කරුණාකර සුළු මොහොතකින් නැවත උත්සාහ කරන්න.",
          show_alert: false,
        });
      } catch {}
    }

    // Deliver user-friendly, non-technical recovery message
    try {
      const userId = ctx.from?.id;
      if (userId && ctx.chat?.id) {
        let lang: Language = "si";
        try {
          lang = await getUserLang(env.DB, userId);
        } catch {}
        const dict = t(lang);

        await ctx.reply(dict.genericError, {
          parse_mode: "Markdown",
          reply_markup: mainMenu(userId, lang),
        });
      }
    } catch (fallbackErr) {
      console.error("[Bot Error Handler] Failed to dispatch user-friendly error response:", fallbackErr);
    }
  });
}
