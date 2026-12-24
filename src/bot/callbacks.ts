import { InlineKeyboard } from "grammy";
import * as db from "../db";
import { Language, t } from "../i18n";
import { RateLimiter } from "../rateLimit";
import { escapeCode, escapeMarkdown, getTransactionLimits } from "../utils";
import { BotRuntime, getUserLang } from "./context";
import { languageKeyboard } from "./keyboards";
import { renderReferralDashboard } from "./referrals";
import type { TipsViews } from "./tipsViews";
import type { Transactions } from "./transactions";

import { createAdminCallbacks } from "./adminCallbacks";
import { createCashierCallbacks } from "./cashierCallbacks";
import type { FaqMenu } from "./faq";
import { createTipsCallbacks } from "./tipsCallbacks";

export function registerCallbacks(runtime: BotRuntime, views: TipsViews, transactions: Transactions, showFaqMenu: FaqMenu, rateLimiter: RateLimiter) {
  const { bot, env, adminIds, mainMenu } = runtime;

  const tips = createTipsCallbacks(runtime, views, rateLimiter);
  const cashierButtons = createCashierCallbacks(runtime, transactions);
  const admin = createAdminCallbacks(runtime);

  // ========== Callback queries ==========
  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data;
    const user = ctx.from;
    if (!user) return;

    await ctx.answerCallbackQuery();
    let lang = await getUserLang(env.DB, user.id);
    let dict = t(lang);

    // Cancel in-progress flow via inline button
    if (data === "cancel_flow") {
      await db.clearUserState(env.DB, user.id);
      try {
        await ctx.editMessageText(dict.cancelled, {
          reply_markup: mainMenu(user.id, lang),
        });
      } catch {
        await ctx.reply(dict.cancelled, {
          reply_markup: mainMenu(user.id, lang),
        });
      }
      return;
    }

    // Language Selector Menu
    if (data === "choose_lang") {
      try {
        await ctx.editMessageText(dict.chooseLanguage, {
          reply_markup: languageKeyboard(),
        });
      } catch {
        await ctx.reply(dict.chooseLanguage, {
          reply_markup: languageKeyboard(),
        });
      }
      return;
    }

    const input = { ctx, lang };
    if (await tips(input) !== "unhandled") return;

    // Set Language
    if (data.startsWith("lang:")) {
      const newLang = data.split(":")[1] as Language;
      if (["si", "en", "ta"].includes(newLang)) {
        await db.setUserLanguage(env.DB, user.id, newLang);
        lang = newLang;
        dict = t(lang);
        try {
          await ctx.editMessageText(`${dict.languageChanged}\n\n${dict.mainMenuHeader}`, {
            reply_markup: mainMenu(user.id, lang),
          });
        } catch {
          await ctx.reply(`${dict.languageChanged}\n\n${dict.mainMenuHeader}`, {
            reply_markup: mainMenu(user.id, lang),
          });
        }
      }
      return;
    }

    if (await cashierButtons(input) !== "unhandled") return;

    // Registration
    if (data === "xbet") {
      db.recordAnalyticsEvent(env.DB, {
        eventName: "registration_view",
        userId: user.id,
        language: lang,
      }).catch(() => {});

      const link = env.XBET_LINK?.trim() || "";
      const promo = escapeCode(env.XBET_PROMO_CODE?.trim() || "");
      const text = `${dict.registrationHeader}\n\n${dict.registrationInstructions(promo)}`;

      const kb = new InlineKeyboard();
      if (link && link.startsWith("http")) {
        kb.url(dict.btnRegisterNow, link).row();
      }
      kb.text(dict.btnBack, "back");

      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
          link_preview_options: { is_disabled: true },
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
          link_preview_options: { is_disabled: true },
        });
      }
      return;
    }

    // History
    if (data === "history") {
      const history = await db.getUserHistory(env.DB, user.id);
      const format = (rows: any[]) =>
        rows.length
          ? rows
              .map(
                (r) =>
                  `• ${r.status === "APPROVED" ? "✅" : r.status === "REJECTED" ? "❌" : "⏳"} ${r.status} — LKR ${Number(
                    r.amount
                  ).toLocaleString()} [${r.payment_method || "BANK"}] (${r.created_at.slice(0, 10)})`
              )
              .join("\n")
          : "_No records found_";
      const text = `📜 *${dict.btnHistory}*\n\n*💰 Deposits:*\n${format(
        history.deposits
      )}\n\n*💸 Withdrawals:*\n${format(history.withdrawals)}`;
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: new InlineKeyboard().text(dict.btnBack, "back"),
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: new InlineKeyboard().text(dict.btnBack, "back"),
        });
      }
      return;
    }

    // Referral Dashboard
    if (data === "referral" || data === "ref_refresh") {
      await renderReferralDashboard(ctx, user.id, true);
      return;
    }

    if (data === "user_dashboard") {
      const history = await db.getUserHistory(env.DB, user.id);
      const safety = await db.getSafetyPreferences(env.DB, user.id);
      const pending = [...history.deposits, ...history.withdrawals].filter((row: any) => row.status === "PENDING").length;
      const text = `📊 *MY DASHBOARD*\n━━━━━━━━━━━━━━━━━━━━\n⏳ Pending requests: *${pending}*\n📥 Deposits: *${history.deposits.length}*\n📤 Withdrawals: *${history.withdrawals.length}*\n🛡️ Promotions: *${safety?.promotional_messages === 0 ? "OFF" : "ON"}*`;
      await ctx.editMessageText(text, { parse_mode: "Markdown", reply_markup: new InlineKeyboard().text("📜 Transaction history", "history").row().text("🎫 Create ticket", "support_ticket_help").row().text("⬅️ Back", "back") });
      return;
    }

    if (data === "support_ticket_help") {
      await ctx.editMessageText("🎫 *SUPPORT TICKETS*\n\nTo create a ticket, send:\n`/ticket Subject | Your message`\n\nCategories include deposit, withdrawal, account, and safety issues. Every ticket receives a unique ID and status.", { parse_mode: "Markdown", reply_markup: new InlineKeyboard().text("⬅️ Back", "back") });
      return;
    }

    if (data === "safety_info") {
      await ctx.editMessageText("🛡️ *RESPONSIBLE GAMING*\n\n18+ only. Bet responsibly, never chase losses, and remember that tips do not guarantee outcomes. Set limits and take breaks. For self-exclusion or promotional opt-out, create a support ticket with `/ticket Safety request | ...`.", { parse_mode: "Markdown", reply_markup: new InlineKeyboard().text("🎫 Open safety ticket", "support_ticket_help").row().text("⬅️ Back", "back") });
      return;
    }

    // Automated FAQ Menu & Help Center
    if (data === "help" || data === "faq_menu") {
      await showFaqMenu(ctx, lang, true);
      return;
    }

    if (data === "faq:register") {
      const link = env.XBET_LINK?.trim() || "";
      const promo = escapeCode(env.XBET_PROMO_CODE?.trim() || "");
      const text = dict.faqAnsRegister(promo);
      const kb = new InlineKeyboard();
      if (link && link.startsWith("http")) {
        kb.url(dict.btnRegisterNow, link).row();
      }
      kb.text(dict.faqBtnMore, "faq_menu").text(dict.btnBack, "back");
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
          link_preview_options: { is_disabled: true },
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
          link_preview_options: { is_disabled: true },
        });
      }
      return;
    }

    if (data === "faq:limits") {
      const { min, max } = getTransactionLimits(env);
      const text = dict.faqAnsLimits(min, max);
      const kb = new InlineKeyboard()
        .text(dict.btnDeposit, "deposit")
        .text(dict.btnWithdraw, "withdraw")
        .row()
        .text(dict.faqBtnMore, "faq_menu")
        .text(dict.btnBack, "back");
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      }
      return;
    }

    if (data === "faq:deposit") {
      const { min, max } = getTransactionLimits(env);
      const text = dict.faqAnsDeposit(min, max);
      const kb = new InlineKeyboard()
        .text(dict.btnDeposit, "deposit")
        .row()
        .text(dict.faqBtnMore, "faq_menu")
        .text(dict.btnBack, "back");
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      }
      return;
    }

    if (data === "faq:withdraw") {
      const text = dict.faqAnsWithdraw();
      const kb = new InlineKeyboard()
        .text(dict.btnWithdraw, "withdraw")
        .row()
        .text(dict.faqBtnMore, "faq_menu")
        .text(dict.btnBack, "back");
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      }
      return;
    }

    if (data === "faq:playerid") {
      const text = dict.faqAnsPlayerId();
      const kb = new InlineKeyboard()
        .text(dict.faqBtnMore, "faq_menu")
        .text(dict.btnBack, "back");
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      }
      return;
    }

    if (data === "faq:time") {
      const text = dict.faqAnsProcessingTime();
      const kb = new InlineKeyboard()
        .text(dict.faqBtnMore, "faq_menu")
        .text(dict.btnBack, "back");
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      }
      return;
    }

    // Back to main menu
    if (data === "back") {
      await db.clearUserState(env.DB, user.id);
      await ctx.editMessageText(dict.mainMenuHeader, {
        reply_markup: mainMenu(user.id, lang),
      });
      return;
    }

    // ========== My ID / Account Info (inline button) ==========
    if (data === "id_info") {
      const text =
        `👤 *USER TELEGRAM INFO*\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `• *ID:* \`${user.id}\`\n` +
        `• *Name:* ${escapeMarkdown(user.first_name || "User")}\n` +
        `• *Username:* ${user.username ? `@${escapeMarkdown(user.username)}` : "_None_"}\n` +
        `• *Language:* \`${lang.toUpperCase()}\`\n` +
        `• *Role:* ${adminIds.has(user.id) ? "👑 Admin" : "👤 Member"}`;
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: mainMenu(user.id, lang),
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: mainMenu(user.id, lang),
        });
      }
      return;
    }

    // ========== Share Bot (inline button) ==========
    if (data === "share_bot") {
      let botUsername = "fastxbetcash_bot";
      try {
        const me = await ctx.api.getMe();
        if (me.username) botUsername = me.username;
      } catch {
        // keep fallback username
      }
      const botLink = `https://t.me/${botUsername}`;
      const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(botLink)}&text=${encodeURIComponent(
        "1XBet Cashier Bot හරහා ක්ෂණිකව Deposit & Withdrawal කරන්න! මෙතැනින් එක්වන්න:"
      )}`;
      const shareText =
        lang === "en"
          ? "📣 *Share this bot with your friends!*"
          : lang === "ta"
          ? "📣 *நண்பர்களுடன் இந்த பாட்டை பகிரவும்!*"
          : "📣 *මේ Bot එක ඔබේ යාළුවන් සමඟ Share කරන්න!*";
      const kb = new InlineKeyboard()
        .url("📣 Share Bot", shareUrl)
        .row()
        .text(dict.btnBack, "back");
      try {
        await ctx.editMessageText(shareText, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      } catch {
        await ctx.reply(shareText, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      }
      return;
    }

    // ========== History Filters (deposits only / withdrawals only) ==========
    if (data.startsWith("hist_filt:")) {
      const which = data.split(":")[1];
      const history = await db.getUserHistory(env.DB, user.id);
      const rows = which === "withdrawals" ? history.withdrawals : history.deposits;
      const title = which === "withdrawals" ? "💸 *Withdrawals*" : "💰 *Deposits*";
      const format = (list: any[]) =>
        list.length
          ? list
              .map(
                (r) =>
                  `• ${r.status === "APPROVED" ? "✅" : r.status === "REJECTED" ? "❌" : "⏳"} ${r.status} — LKR ${Number(
                    r.amount
                  ).toLocaleString()} [${r.payment_method || "BANK"}] (${String(r.created_at).slice(0, 10)})`
              )
              .join("\n")
          : "_No records found_";
      const text = `📜 *${dict.btnHistory}*\n\n${title}:\n${format(rows)}`;
      const kb = new InlineKeyboard()
        .text("💰 Deposits", "hist_filt:deposits")
        .text("💸 Withdrawals", "hist_filt:withdrawals")
        .row()
        .text("📜 All", "history")
        .text(dict.btnBack, "back");
      try {
        await ctx.editMessageText(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
      }
      return;
    }

    await admin(input);
  });
}
