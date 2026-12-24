import { InlineKeyboard, type Bot } from "grammy";
import * as db from "../db";
import { t } from "../i18n";
import { escapeMarkdown } from "../utils";
import { BotRuntime, getUserLang, type MyContext } from "./context";
import { appendContactButtons, languageKeyboard, paymentMethodKeyboard } from "./keyboards";

// Helper: safely check channel membership, accounting for Telegram 400 'member not found'
export async function checkChannelMembership(
  bot: Bot<MyContext>,
  channelUsername: string | undefined,
  userId: number
): Promise<{ isMember: boolean }> {
  if (!channelUsername || channelUsername.trim() === "") {
    return { isMember: true };
  }

  let clean = channelUsername.trim();
  // If clean username is accidentally set to a bot username (e.g. ends with _bot), bypass check
  if (clean.toLowerCase().endsWith("_bot")) {
    console.warn("[Force-Join] Bot username configured instead of a channel. Bypassing check.");
    return { isMember: true };
  }

  if (!clean.startsWith("@") && !/^-?\d+$/.test(clean)) {
    clean = `@${clean}`;
  }

  try {
    const chat = await bot.api.getChat(clean);
    if (chat?.type === "private") {
      console.warn("[Force-Join] Private chat configured instead of a channel. Bypassing check.");
      return { isMember: true };
    }
    const member = await bot.api.getChatMember(clean, userId);
    if (!member || typeof member.status !== "string") {
      return { isMember: true };
    }
    if (["creator", "administrator", "member"].includes(member.status)) {
      return { isMember: true };
    }
    if (member.status === "restricted" && (member as any).is_member) {
      return { isMember: true };
    }
    // Explicitly left or kicked
    return { isMember: false };
  } catch (err: any) {
    const desc = (err?.description || err?.message || String(err)).toLowerCase();

    // Telegram Bot API returns 400 "member not found" or "user not found" when the user is NOT a subscriber of the channel
    if (
      desc.includes("member not found") ||
      desc.includes("user not found") ||
      desc.includes("participant_id_invalid")
    ) {
      return { isMember: false };
    }

    // If bot lacks admin rights in channel, chat is not found, or other Telegram configuration issue:
    // Gracefully allow access with a warning so users aren't locked out
    console.warn("[Force-Join] Channel membership verification failed. Bypassing check.");
    return { isMember: true };
  }
}

export function registerOnboarding(runtime: BotRuntime) {
  const { bot, env, config, adminIds, mainMenu } = runtime;

  // ========== /start ==========
  bot.command("start", async (ctx) => {
    const user = ctx.from;
    if (!user) return;

    let lang = await getUserLang(env.DB, user.id);
    let dict = t(lang);

    // Force join check (Admins bypass automatically)
    if (!adminIds.has(user.id)) {
      const check = await checkChannelMembership(bot, env.CHANNEL_USERNAME, user.id);
      if (!check.isMember) {
        const channelLink = env.CHANNEL_URL || "https://t.me/fast_xbet_official_tips";
        const kb = new InlineKeyboard()
          .url(dict.joinChannelBtn, channelLink)
          .row()
          .text(dict.checkJoinBtn, "check_channel_join");
        await ctx.reply(dict.forceJoinMsg, { reply_markup: appendContactButtons(kb, lang, config) });
        return;
      }
    }

    // Referral & Attribution Deep Links
    let referredBy: number | null = null;
    let depositPrefillAmount: number | null = null;
    const payload = ctx.match ? String(ctx.match).trim() : "";

    if (payload) {
      let attrSource: string | null;
      let attrCampaign: string | null = null;
      let attrSubId: string | null = null;

      if (payload.startsWith("ref") && /^\d+$/.test(payload.slice(3))) {
        referredBy = parseInt(payload.slice(3), 10);
        attrSource = "referral";
      } else if (payload.startsWith("dep_")) {
        attrSource = "deposit_calculator";
        const parsed = Number.parseInt(payload.slice(4), 10);
        if (Number.isFinite(parsed) && parsed > 0) depositPrefillAmount = parsed;
      } else if (payload.startsWith("c_")) {
        const parts = payload.slice(2).split("_s_");
        attrCampaign = parts[0] || null;
        attrSubId = parts[1] || null;
        attrSource = "campaign";
      } else if (payload.startsWith("landing_")) {
        attrSource = payload.slice(8) || "landing";
      } else if (payload.startsWith("sub_")) {
        attrSubId = payload.slice(4) || null;
        attrSource = "subid";
      } else {
        attrSource = payload;
      }

      // Record attribution event asynchronously
      db.recordAnalyticsEvent(env.DB, {
        eventName: "bot_start",
        telegramPayload: payload,
        userId: user.id,
        source: attrSource,
        campaign: attrCampaign,
        subId: attrSubId,
        language: lang,
      }).catch(() => {});
    }

    await db.saveUser(env.DB, user.id, user.username || null, user.first_name || null, referredBy, lang);
    if (referredBy && referredBy !== user.id) {
      await db.addReferral(env.DB, referredBy, user.id);
    }

    await db.clearUserState(env.DB, user.id);

    const cashierEnabled = (ctx.env?.CASHIER_ENABLED ?? env.CASHIER_ENABLED)?.trim().toLowerCase() === "true";
    if (depositPrefillAmount !== null && cashierEnabled) {
      const amountLine = lang === "en"
        ? `💰 Selected amount: *LKR ${depositPrefillAmount.toLocaleString()}*\n\n`
        : lang === "ta"
          ? `💰 தேர்ந்தெடுக்கப்பட்ட தொகை: *LKR ${depositPrefillAmount.toLocaleString()}*\n\n`
          : `💰 තෝරාගත් මුදල: *LKR ${depositPrefillAmount.toLocaleString()}*\n\n`;
      await ctx.reply(`${amountLine}${dict.selectDepositMethod}`, {
        parse_mode: "Markdown",
        reply_markup: paymentMethodKeyboard("pay_dep", lang),
      });
      return;
    }

    await ctx.reply(dict.welcomeBanner(escapeMarkdown(user.first_name || "Member")), {
      reply_markup: mainMenu(user.id, lang),
    });
  });

  // ========== Callback: Check Channel Join ==========
  bot.callbackQuery("check_channel_join", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);

    const check = await checkChannelMembership(bot, env.CHANNEL_USERNAME, user.id);
    if (!check.isMember) {
      await ctx.answerCallbackQuery({
        text: dict.notJoinedAlert,
        show_alert: true,
      });
      return;
    }

    await ctx.answerCallbackQuery();
    try {
      await ctx.deleteMessage();
    } catch {}

    await db.saveUser(env.DB, user.id, user.username || null, user.first_name || null, null, lang);
    await db.clearUserState(env.DB, user.id);

    await ctx.reply(dict.welcomeBanner(escapeMarkdown(user.first_name || "Member")), {
      reply_markup: mainMenu(user.id, lang),
    });
  });

  // ========== /cancel command ==========
  bot.command("cancel", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);
    await db.clearUserState(env.DB, user.id);
    await ctx.reply(dict.cancelled, {
      reply_markup: mainMenu(user.id, lang),
    });
  });

  // ========== /language command ==========
  bot.command(["language", "lang"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);
    await ctx.reply(dict.chooseLanguage, {
      reply_markup: languageKeyboard(),
    });
  });

  // ========== /menu command ==========
  bot.command("menu", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);
    await ctx.reply(dict.mainMenuHeader, {
      reply_markup: mainMenu(user.id, lang),
    });
  });
}
