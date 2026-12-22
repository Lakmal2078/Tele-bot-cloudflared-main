import { Context } from "grammy";
import { Language, t } from "../i18n";
import type { BotRuntime } from "./context";
import { faqMenuKeyboard } from "./keyboards";

export type FaqMenu = ReturnType<typeof createFaqMenu>;

export function createFaqMenu(runtime: BotRuntime) {
  const { env, config } = runtime;

  // Helper: Show Automated FAQ Menu
  async function showFaqMenu(ctx: Context, lang: Language, isEdit = false) {
    const dict = t(lang);
    const text = dict.faqMenuHeader;
    const kb = faqMenuKeyboard(lang, env, config);
    if (isEdit) {
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
          link_preview_options: { is_disabled: true },
        });
        return;
      } catch {}
    }
    await ctx.reply(text, {
      parse_mode: "Markdown",
      reply_markup: kb,
      link_preview_options: { is_disabled: true },
    });
  }

  return showFaqMenu;
}
