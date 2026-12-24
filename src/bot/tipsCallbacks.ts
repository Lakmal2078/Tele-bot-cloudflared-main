import { logBotError } from "../logger";
import { DEFAULT_TIPS_BLOCK_MESSAGE, RateLimiter } from "../rateLimit";
import type { BotRuntime, CallbackInput } from "./context";
import type { TipsViews } from "./tipsViews";

export function createTipsCallbacks(runtime: BotRuntime, views: TipsViews, rateLimiter: RateLimiter) {
  const { env, mainMenu } = runtime;

  const { showFreeTipsView, showLiveScoresView, showBestOddsView, showTipsPerformanceView } = views;

  return async ({ ctx, lang }: CallbackInput) => {
    const data = ctx.callbackQuery.data;
    const user = ctx.from;

    // Free Tips View
    if (data === "view_free_tips") {
      const tipsScopeResult = rateLimiter.checkScope("tips", user.id, {
        windowMs: 60_000,
        maxPerUser: 5,
        blockMessage: DEFAULT_TIPS_BLOCK_MESSAGE,
      });
      if (!tipsScopeResult.allowed) {
        const secs = Math.max(1, Math.ceil((tipsScopeResult.retryAfterMs ?? 1000) / 1000));
        await ctx.answerCallbackQuery({
          text: `⏳ ${secs}s: Tips rate limit reached. Please wait.`,
          show_alert: true,
        });
        return;
      }
      try {
        await showFreeTipsView(ctx, lang, true);
      } catch (err) {
        console.error("[Tips Bot] Free Tips menu action failed:", err);
        logBotError(
          env,
          {
            source: "FreeTipsMenu",
            message: err instanceof Error ? err.message : String(err),
            stack: err instanceof Error ? err.stack : undefined,
            context: {
              updateId: ctx.update?.update_id,
              userId: user.id,
              username: user.username,
              chatId: ctx.chat?.id,
              flow: "view_free_tips",
            },
          },
          ctx.waitUntil
        );
        try {
          await ctx.reply(
            lang === "en"
              ? "🎯 Free Tips are temporarily unavailable. Please use the official Tips Channel and try again shortly."
              : lang === "ta"
              ? "🎯 இலவச குறிப்புகள் தற்காலிகமாக கிடைக்கவில்லை. அதிகாரப்பூர்வ Tips Channel-ஐ பயன்படுத்தி சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும்."
              : "🎯 Free Tips තාවකාලිකව ලබාගත නොහැක. නිල Tips Channel එක භාවිතා කර ටික වේලාවකින් නැවත උත්සාහ කරන්න.",
            { reply_markup: mainMenu(user.id, lang) }
          );
        } catch (fallbackErr) {
          logBotError(
            env,
            {
              source: "FreeTipsRecovery",
              message: fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
              stack: fallbackErr instanceof Error ? fallbackErr.stack : undefined,
              context: {
                updateId: ctx.update?.update_id,
                userId: user.id,
                username: user.username,
                chatId: ctx.chat?.id,
                flow: "view_free_tips_recovery",
              },
            },
            ctx.waitUntil
          );
        }
      }
      return;
    }

    // Live Scores View & Refresh
    if (data === "view_live_scores" || data === "refresh_live_scores") {
      const isForce = data === "refresh_live_scores";
      if (isForce) {
        const tipsScopeResult = rateLimiter.checkScope("tips", user.id, {
          windowMs: 60_000,
          maxPerUser: 5,
          blockMessage: DEFAULT_TIPS_BLOCK_MESSAGE,
        });
        if (!tipsScopeResult.allowed) {
          const secs = Math.max(1, Math.ceil((tipsScopeResult.retryAfterMs ?? 1000) / 1000));
          await ctx.reply(`⏳ ${secs}s: Please wait before refreshing again.`).catch(() => {});
          return;
        }
      }
      try {
        await showLiveScoresView(ctx, lang, true, isForce);
      } catch (err) {
        console.error("[LiveScores Bot] Callback error:", err);
        await ctx.reply("⚠️ Live scores are temporarily unavailable.").catch(() => {});
      }
      return;
    }

    // Best Odds View & Refresh
    if (data === "view_best_odds" || data === "refresh_best_odds") {
      const isForce = data === "refresh_best_odds";
      if (isForce) {
        const tipsScopeResult = rateLimiter.checkScope("tips", user.id, {
          windowMs: 60_000,
          maxPerUser: 5,
          blockMessage: DEFAULT_TIPS_BLOCK_MESSAGE,
        });
        if (!tipsScopeResult.allowed) {
          const secs = Math.max(1, Math.ceil((tipsScopeResult.retryAfterMs ?? 1000) / 1000));
          await ctx.reply(`⏳ ${secs}s: Please wait before refreshing odds again.`).catch(() => {});
          return;
        }
      }
      try {
        await showBestOddsView(ctx, lang, true, "", isForce);
      } catch (err) {
        console.error("[BestOdds Bot] Callback error:", err);
        await ctx.reply("⚠️ Best odds finder is temporarily unavailable.").catch(() => {});
      }
      return;
    }

    // Tips Results & ROI Performance View (D1-only, 0 API credits)
    if (data === "view_tips_performance") {
      try {
        await showTipsPerformanceView(ctx, lang, true);
      } catch (err) {
        console.error("[TipsPerformance Bot] Callback error:", err);
        await ctx.reply("⚠️ Performance report is temporarily unavailable.").catch(() => {});
      }
      return;
    }

    return "unhandled" as const;
  };
}
