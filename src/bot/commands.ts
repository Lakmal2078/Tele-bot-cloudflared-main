import { InlineKeyboard } from "grammy";
import * as db from "../db";
import { t } from "../i18n";
import { backupReceiptToR2 } from "../r2";
import { escapeCode } from "../utils";
import { BotRuntime, getUserLang } from "./context";
import { appendContactButtons, cancelKeyboard, confirmDepositKeyboard, paymentMethodKeyboard } from "./keyboards";
import type { TipsViews } from "./tipsViews";
import type { Transactions } from "./transactions";

import type { FaqMenu } from "./faq";

export function registerCommands(runtime: BotRuntime, views: TipsViews, transactions: Transactions, showFaqMenu: FaqMenu) {
  const { bot, env, config, mainMenu } = runtime;

  const { showFreeTipsView, showLiveScoresView, showBestOddsView, showTipsPerformanceView } = views;
  const { notifyR2ScreenshotUploadToAdminChannel } = transactions;

  // ========== /tips and /freetips commands ==========
  bot.command(["tips", "freetips"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    await showFreeTipsView(ctx, lang, false);
  });

  // ========== /scores and /livescores commands ==========
  bot.command(["scores", "livescores"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    await showLiveScoresView(ctx, lang, false, false);
  });

  // ========== /odds and /bestodds commands ==========
  bot.command(["odds", "bestodds"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const sportQuery = typeof ctx.match === "string" ? ctx.match.trim().slice(0, 60) : "";
    await showBestOddsView(ctx, lang, false, sportQuery, false);
  });

  // ========== /roi and /results commands ==========
  bot.command(["roi", "results"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    await showTipsPerformanceView(ctx, lang, false);
  });

  // ========== /help, /support, /faq commands ==========
  bot.command(["help", "support", "faq"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    await showFaqMenu(ctx, lang, false);
  });

  // ========== /deposit command ==========
  bot.command("deposit", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);
    await ctx.reply(dict.selectDepositMethod, {
      parse_mode: "Markdown",
      reply_markup: paymentMethodKeyboard("pay_dep", lang),
    });
  });

  // ========== /confirm_deposit and /confirm commands ==========
  bot.command(["confirm_deposit", "confirm"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);

    // If user uploaded a screenshot photo with the command as caption
    if (ctx.message?.photo && ctx.message.photo.length > 0) {
      const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;

      // Upload screenshot to R2 and send notification to ADMIN_CHANNEL_ID
      const r2Meta = await backupReceiptToR2(env, env.BOT_TOKEN, fileId, `conf_${user.id}_${Date.now()}`);
      if (r2Meta) {
        await notifyR2ScreenshotUploadToAdminChannel(ctx, user, r2Meta, { photoFileId: fileId });
      }

      await db.setUserState(env.DB, user.id, "confirm_deposit_player_id", {
        method: "BOC",
        photo: fileId,
        r2Meta,
        r2Url: r2Meta?.r2Url || null,
        isConfirmationWorkflow: true,
      });
      await ctx.reply(dict.photoReceived, {
        parse_mode: "Markdown",
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    await db.setUserState(env.DB, user.id, "confirm_deposit_photo", {
      method: "BOC",
      isConfirmationWorkflow: true,
    });
    await ctx.reply(dict.confirmDepositPrompt, {
      parse_mode: "Markdown",
      reply_markup: confirmDepositKeyboard(lang),
    });
  });

  // ========== /withdraw command ==========
  bot.command("withdraw", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);
    await ctx.reply(dict.selectWithdrawMethod, {
      parse_mode: "Markdown",
      reply_markup: paymentMethodKeyboard("pay_wd", lang),
    });
  });

  // ========== /register and /xbet command ==========
  bot.command(["register", "xbet"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);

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

    await ctx.reply(text, {
      parse_mode: "Markdown",
      reply_markup: kb,
      link_preview_options: { is_disabled: true },
    });
  });

  // ========== /history and /transactions command ==========
  bot.command(["history", "transactions"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);
    const history = await db.getUserHistory(env.DB, user.id);
    const format = (rows: any[]) =>
      rows.length
        ? rows
            .map(
              (r) =>
                `• ${r.status === "APPROVED" ? "✅" : r.status === "REJECTED" ? "❌" : "⏳"} ${r.status} — LKR ${Number(
                  r.amount
                ).toLocaleString()} [${r.payment_method || "BANK"}] (${String(r.created_at).slice(0, 10)})`
            )
            .join("\n")
        : "_No records found_";
    const text = `📜 *${dict.btnHistory}*\n\n*💰 Deposits:*\n${format(
      history.deposits
    )}\n\n*💸 Withdrawals:*\n${format(history.withdrawals)}`;
    const kb = new InlineKeyboard()
      .text("💰 Deposits", "hist_filt:deposits")
      .text("💸 Withdrawals", "hist_filt:withdrawals")
      .row()
      .text("🔄 Refresh", "history")
      .text(dict.btnBack, "back");
    await ctx.reply(text, {
      parse_mode: "Markdown",
      reply_markup: kb,
    });
  });

  // ========== User dashboard / support / responsible gaming ==========
  bot.command(["dashboard", "account"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const _profile = await db.getUser(env.DB, user.id);
    const history = await db.getUserHistory(env.DB, user.id);
    const safety = await db.getSafetyPreferences(env.DB, user.id);
    const pending = [...history.deposits, ...history.withdrawals].filter((row: any) => row.status === "PENDING").length;
    const text = lang === "en"
      ? `📊 *MY DASHBOARD*\n\n👤 Telegram ID: \`${user.id}\`\n🌐 Language: ${lang.toUpperCase()}\n⏳ Pending requests: ${pending}\n📥 Deposits: ${history.deposits.length}\n📤 Withdrawals: ${history.withdrawals.length}\n🛡️ Promotions: ${safety?.promotional_messages === 0 ? "OFF" : "ON"}`
      : lang === "ta"
      ? `📊 *என் டாஷ்போர்டு*\n\n👤 Telegram ID: \`${user.id}\`\n🌐 மொழி: ${lang.toUpperCase()}\n⏳ நிலுவை கோரிக்கைகள்: ${pending}\n📥 வைப்பு: ${history.deposits.length}\n📤 பணம் பெறுதல்: ${history.withdrawals.length}`
      : `📊 *මගේ Dashboard*\n\n👤 Telegram ID: \`${user.id}\`\n🌐 භාෂාව: ${lang.toUpperCase()}\n⏳ Pending requests: ${pending}\n📥 Deposits: ${history.deposits.length}\n📤 Withdrawals: ${history.withdrawals.length}\n🛡️ Promotions: ${safety?.promotional_messages === 0 ? "OFF" : "ON"}`;
    await ctx.reply(text, { parse_mode: "Markdown", reply_markup: mainMenu(user.id, lang) });
  });

  bot.command("ticket", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    const lang = await getUserLang(env.DB, user.id);
    const contacts = config.whatsappUrl ? { reply_markup: appendContactButtons(new InlineKeyboard(), lang, config) } : {};
    const raw = String(ctx.match || "").trim();
    const [subject, ...messageParts] = raw.split("|");
    if (!subject?.trim() || !messageParts.join("|").trim()) {
      await ctx.reply("🎫 Ticket format: /ticket Subject | Your message\n\nExample: /ticket Deposit pending | Please check request #123", contacts);
      return;
    }
    const id = await db.createSupportTicket(env.DB, user.id, subject, "GENERAL", messageParts.join("|"));
    await ctx.reply(`🎫 Support ticket #${id} created.\nStatus: OPEN\n\nAdmin team will reply here through support.`, contacts);
  });

  bot.command("safety", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    const lang = await getUserLang(env.DB, user.id);
    await db.upsertSafetyPreferences(env.DB, user.id, { ageConfirmed: true });
    const text = lang === "en"
      ? "🛡️ *RESPONSIBLE GAMING*\n\n18+ only. Bet only what you can afford to lose. No outcome is guaranteed. Set personal limits, take breaks, and contact support if betting stops being fun. Use /ticket for a self-exclusion request."
      : lang === "ta"
      ? "🛡️ *பொறுப்பான விளையாட்டு*\n\n18+ மட்டும். இழக்க முடியும் அளவுக்கு மட்டும் பயன்படுத்துங்கள். எந்த முடிவும் உறுதி இல்லை. வரம்புகளை அமைத்து இடைவெளி எடுக்கவும். Self-exclusion க்கு /ticket பயன்படுத்தவும்."
      : "🛡️ *වගකීම් සහගත ක්‍රීඩා*\n\n18+ පමණි. ඔබට අහිමි විය හැකි මුදල පමණක් භාවිතා කරන්න. කිසිදු ප්‍රතිඵලයක් සහතික නොවේ. ඔබේ සීමා තබා විවේක ගන්න. Self-exclusion ඉල්ලීමකට /ticket භාවිතා කරන්න.";
    await ctx.reply(text, { parse_mode: "Markdown", reply_markup: mainMenu(user.id, lang) });
  });
}
