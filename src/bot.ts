import { Bot, Context, InlineKeyboard, GrammyError, HttpError } from "grammy";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Env, SystemStats } from "./types";
import * as db from "./db";
import { t, Language, PaymentMethod, PAYMENT_METHOD_NAMES } from "./i18n";
import { backupReceiptToR2, R2FileMetadata } from "./r2";
import { escapeMarkdown, escapeCode, getTransactionLimits, validateTransactionAmount, formatBytes } from "./utils";
import { logTransactionAudit, logBotError } from "./logger";
import { cleanupOldR2Logs } from "./logCleanup";
import * as fraud from "./fraud";
import { RateLimiter, DEFAULT_TIPS_BLOCK_MESSAGE } from "./rateLimit";
import { isUsableTrackingHost, normalizeChannelUrl } from "./tips";
import { getLiveScoresOnDemand, type LiveScoreRecord } from "./liveScores";
import { refreshBestOddsOnDemand, type BestOddsSnapshot } from "./bestOdds";
import { getDetailedPerformanceReport } from "./tipsPerformance";
import * as cashier from "./cashier";
import { neutralBrandingEnabled, neutralBotReply } from "./publicBrand";

export const executionContextStorage = new AsyncLocalStorage<{
  waitUntil?: (promise: Promise<unknown>) => void;
  env?: Env;
}>();

export type MyContext = Context & {
  env: Env;
  waitUntil: (promise: Promise<unknown>) => void;
};


function getMethodDisplayName(method: string | null | undefined, lang: Language): string {
  if (!method) return "BANK";
  const m = method as PaymentMethod;
  if (PAYMENT_METHOD_NAMES[m] && PAYMENT_METHOD_NAMES[m][lang]) {
    return PAYMENT_METHOD_NAMES[m][lang];
  }
  return method;
}

function parseAdminIds(raw: string): Set<number> {
  return new Set(
    raw
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n))
  );
}

let mainMenuChannelUrl = "";

function cancelKeyboard(lang: Language = "si") {
  const dict = t(lang);
  return new InlineKeyboard().text(dict.cancelBtn, "cancel_flow");
}

function quickAmountKeyboard(
  prefix: "dep_amt" | "wd_amt",
  lang: Language = "si",
  min = 1000,
  max = 100000
) {
  const dict = t(lang);
  const presets = [1000, 2000, 5000, 10000, 25000, 50000];
  const validPresets = presets.filter((amt) => amt >= min && amt <= max);

  const kb = new InlineKeyboard();
  let rowCount = 0;
  for (let i = 0; i < validPresets.length; i++) {
    const amt = validPresets[i];
    kb.text(amt.toLocaleString(), `${prefix}:${amt}`);
    rowCount++;
    if (rowCount === 3 && i !== validPresets.length - 1) {
      kb.row();
      rowCount = 0;
    }
  }
  if (validPresets.length > 0) {
    kb.row();
  }
  kb.text(dict.cancelBtn, "cancel_flow");
  return kb;
}

function languageKeyboard() {
  return new InlineKeyboard()
    .text("🇱🇰 සිංහල (Sinhala)", "lang:si")
    .row()
    .text("🇬🇧 English", "lang:en")
    .row()
    .text("🇮🇳 தமிழ் (Tamil)", "lang:ta")
    .row()
    .text("⬅️ Back / ආපසු", "back");
}

function paymentMethodKeyboard(prefix: "pay_dep" | "pay_wd", lang: Language = "si") {
  const kb = new InlineKeyboard();
  kb.text(PAYMENT_METHOD_NAMES.BOC[lang], `${prefix}:BOC`).row();
  kb.text(PAYMENT_METHOD_NAMES.PEOPLES[lang], `${prefix}:PEOPLES`).row();
  kb.text(PAYMENT_METHOD_NAMES.SAMPATH[lang], `${prefix}:SAMPATH`).row();
  kb.text(PAYMENT_METHOD_NAMES.LOLC[lang], `${prefix}:LOLC`).row();
  kb.text(PAYMENT_METHOD_NAMES.IPAY[lang], `${prefix}:IPAY`).row();
  kb.text(PAYMENT_METHOD_NAMES.EZCASH[lang], `${prefix}:EZCASH`).row();
  if (prefix === "pay_wd") {
    kb.text(PAYMENT_METHOD_NAMES.BANK[lang], `${prefix}:BANK`).row();
  }
  kb.text(t(lang).cancelBtn, "cancel_flow");
  return kb;
}

function depositStepKeyboard(lang: Language = "si") {
  const dict = t(lang);
  const changeMethodText =
    lang === "en"
      ? "🔄 Change Payment Method"
      : lang === "ta"
      ? "🔄 கணக்கு முறையை மாற்றவும்"
      : "🔄 වෙනත් ගිණුමක් තෝරන්න";
  return new InlineKeyboard()
    .text(changeMethodText, "deposit")
    .row()
    .text(dict.cancelBtn, "cancel_flow");
}

function confirmDepositKeyboard(lang: Language = "si") {
  const dict = t(lang);
  const kb = new InlineKeyboard();
  kb.text(PAYMENT_METHOD_NAMES.BOC[lang], "conf_dep:BOC").row();
  kb.text(PAYMENT_METHOD_NAMES.PEOPLES[lang], "conf_dep:PEOPLES").row();
  kb.text(PAYMENT_METHOD_NAMES.SAMPATH[lang], "conf_dep:SAMPATH").row();
  kb.text(PAYMENT_METHOD_NAMES.LOLC[lang], "conf_dep:LOLC").row();
  kb.text(PAYMENT_METHOD_NAMES.IPAY[lang], "conf_dep:IPAY").row();
  kb.text(PAYMENT_METHOD_NAMES.EZCASH[lang], "conf_dep:EZCASH").row();
  kb.text(dict.cancelBtn, "cancel_flow");
  return kb;
}

function faqMenuKeyboard(lang: Language, env: Env): InlineKeyboard {
  const dict = t(lang);
  const kb = new InlineKeyboard()
    .text(dict.faqBtnRegister, "faq:register")
    .row()
    .text(dict.faqBtnLimits, "faq:limits")
    .row()
    .text(dict.faqBtnDeposit, "faq:deposit")
    .row()
    .text(dict.faqBtnWithdraw, "faq:withdraw")
    .row()
    .text(dict.faqBtnPlayerId, "faq:playerid")
    .row()
    .text(dict.faqBtnProcessingTime, "faq:time");

  if (env.WHATSAPP_NUMBER) {
    const cleanPhone = env.WHATSAPP_NUMBER.replace(/[^0-9]/g, "");
    kb.row().url(dict.faqBtnContactSupport, `https://wa.me/${cleanPhone}`);
  }
  const officialFaqChannel = normalizeChannelUrl(env.CHANNEL_URL, env.CHANNEL_USERNAME);
  if (officialFaqChannel) {
    kb.row().url(dict.btnOfficialChannel, officialFaqChannel);
  }
  kb.row().text(dict.btnBack, "back");
  return kb;
}

async function getUserLang(database: import("./types").D1Database, userId: number): Promise<Language> {
  const user = await db.getUser(database, userId);
  return (user?.language as Language) || "si";
}

export function getPaymentMethodInstructions(method: PaymentMethod, env: Env, lang: Language): string {
  const bankDetails: Partial<Record<PaymentMethod, string | undefined>> = {
    BOC: env.BOC_DETAILS,
    PEOPLES: env.PEOPLES_DETAILS,
    SAMPATH: env.SAMPATH_DETAILS,
    LOLC: env.LOLC_DETAILS,
  };

  if (method === "BOC" || method === "PEOPLES" || method === "SAMPATH" || method === "LOLC") {
    const details = bankDetails[method]?.trim();
    if (!details) {
      if (lang === "en") return "🏦 *Bank Transfer:*\nThis payment method is temporarily unavailable.";
      if (lang === "ta") return "🏦 *வங்கி பரிமாற்றம்:*\nஇந்த கட்டண முறை தற்காலிகமாக கிடைக்கவில்லை.";
      return "🏦 *බැංකු තැන්පතු:*\nමෙම ගෙවීම් ක්‍රමය තාවකාලිකව ලබා ගත නොහැක.";
    }
    const labels: Record<Language, string> = {
      si: method === "BOC" ? "🏦 *BOC Bank (ලංකා බැංකුව)*" : method === "PEOPLES" ? "🏦 *People's Bank (මහජන බැංකුව)*" : method === "SAMPATH" ? "🏦 *Sampath Bank (සම්පත් බැංකුව)*" : "🏦 *LOLC Bank / Finance*",
      en: method === "BOC" ? "🏦 *Bank of Ceylon (BOC)*" : method === "PEOPLES" ? "🏦 *People's Bank*" : method === "SAMPATH" ? "🏦 *Sampath Bank*" : "🏦 *LOLC Bank / Finance*",
      ta: method === "BOC" ? "🏦 *BOC வங்கி (Bank of Ceylon)*" : method === "PEOPLES" ? "🏦 *மக்கள் வங்கி (People's Bank)*" : method === "SAMPATH" ? "🏦 *சம்பத் வங்கி (Sampath Bank)*" : "🏦 *LOLC வங்கி (LOLC Bank)*",
    };
    return `${labels[lang]}\n━━━━━━━━━━━━━━━━━━━━━━━━━\n\n${details}`;
  }

  if (method === "IPAY") {
    const ipayNumber = env.IPAY_NUMBER?.trim();
    if (!ipayNumber) {
      if (lang === "en") return "📱 *iPay:*\nThis payment method is temporarily unavailable.";
      if (lang === "ta") return "📱 *iPay:*\nஇந்த கட்டண முறை தற்காலிகமாக கிடைக்கவில்லை.";
      return "📱 *iPay:*\nමෙම ගෙවීම් ක්‍රමය තාවකාලිකව ලබා ගත නොහැක.";
    }
    return `📱 *iPay Mobile:*\n\`${ipayNumber}\``;
  }

  if (method === "EZCASH") {
    const ezNumber = env.EZCASH_NUMBER?.trim();
    if (!ezNumber) {
      if (lang === "en") return "📱 *eZ Cash:*\nThis payment method is temporarily unavailable.";
      if (lang === "ta") return "📱 *eZ Cash:*\nஇந்த கட்டண முறை தற்காலிகமாக கிடைக்கவில்லை.";
      return "📱 *eZ Cash:*\nමෙම ගෙවීම් ක්‍රමය තාවකாலிகமாக ලබා ගත නොහැක.";
    }
    return `📱 *eZ Cash Mobile:*\n\`${ezNumber}\``;
  }

  if (method === "BANK") {
    if (env.BANK_DETAILS?.trim()) return `🏦 *Bank Account Details:*\n\`${env.BANK_DETAILS.trim()}\``;
    if (lang === "en") return "🏦 *Bank Transfer:*\nPlease transfer to active official bank account details.";
    if (lang === "ta") return "🏦 *வங்கி பரிமாற்றம்:*\nசெயலில் உள்ள வங்கி விவரங்களுக்கு தொகையை மாற்றவும்.";
    return "🏦 *බැංකු තැන්පතු:*\nකරුණාකර නිල බැංකු ගිණුම් විස්තර වෙත මුදල් තැන්පත් කරන්න.";
  }

  if (method === "MCASH") {
    if (env.MCASH_NUMBER?.trim()) return `📲 *mCash Number:*\n\`${env.MCASH_NUMBER.trim()}\``;
    if (lang === "en") return "📲 *mCash:*\nSend funds to the official cashier mCash wallet number.";
    if (lang === "ta") return "📲 *mCash:*\nஅதிகாரப்பூர்வ mCash எண்ணிற்கு பணம் அனுப்பவும்.";
    return "📲 *mCash (Mobitel):*\nනිල cashier mCash අංකයට මුදල් transfer කරන්න.";
  }

  if (method === "FRIMI") {
    if (env.FRIMI_NUMBER?.trim()) return `💳 *FriMi Number / ID:*\n\`${env.FRIMI_NUMBER.trim()}\``;
    if (lang === "en") return "💳 *FriMi:*\nSend funds via FriMi app to the official cashier account.";
    if (lang === "ta") return "💳 *FriMi:*\nFriMi செயலி மூலம் பணம் அனுப்பவும்.";
    return "💳 *FriMi (NTB):*\nFriMi app එක හරහා නිල cashier ගිණුමට මුදල් transfer කරන්න.";
  }

  return env.DEPOSIT_INSTRUCTIONS || "කරුණාකර payment receipt screenshot එක එවන්න.";
}

export function createBot(env: Env) {
  const bot = new Bot<MyContext>(env.BOT_TOKEN);
  const adminIds = parseAdminIds(env.ADMIN_IDS || "");

  // Membership updates are delivered only when the bot is an administrator
  // of the tracked channel and the webhook subscribes to chat_member.
  bot.on("chat_member", async (ctx) => {
    const update = ctx.chatMember;
    const trackedChat = String(env.CHANNEL_USERNAME || env.TIPS_CHANNEL_ID || "").trim();
    if (!trackedChat) return;
    const expectedChat = trackedChat.replace(/^@/, "");
    const actualChat = String(update.chat.id);
    if (actualChat !== expectedChat && update.chat.username?.toLowerCase() !== expectedChat.toLowerCase()) return;

    const isMember = (member: typeof update.new_chat_member) =>
      ["creator", "administrator", "member"].includes(member.status) ||
      (member.status === "restricted" && Boolean(member.is_member));
    const wasMember = isMember(update.old_chat_member);
    const nowMember = isMember(update.new_chat_member);
    if (wasMember === nowMember) return;

    await db.recordChannelMemberUpdate(env.DB, {
      updateId: ctx.update.update_id,
      chatId: actualChat,
      userId: update.new_chat_member.user.id,
      username: update.new_chat_member.user.username,
      isMember: nowMember,
      inviteLink: update.invite_link?.invite_link,
      occurredAt: update.date,
    });
  });
  mainMenuChannelUrl = normalizeChannelUrl(env.CHANNEL_URL, env.CHANNEL_USERNAME) || "";



  // 🛡️ Global, per-user & command-specific rate limiting — runs BEFORE every handler.
  // Admins listed in ADMIN_IDS are exempt; deposits/withdrawals keep their own
  // stricter DB-backed limits in fraud.ts on top of this.
  // Command-specific limits protect high-overhead betting tips queries (/tips, /freetips)
  // and other slash commands against automated spamming.
  const rateLimiter = new RateLimiter({
    db: env.DB,
    windowMs: 60_000,
    maxPerUser: 20,
    maxGlobal: 300,
    exemptUserIds: [...adminIds],
    // Max 10 slash commands per minute for regular commands
    defaultCommandLimit: {
      windowMs: 60_000,
      maxPerUser: 10,
    },
    // Stricter limit on betting tips queries to prevent API flood & automated scraping:
    // max 5 tips queries per minute per user
    commandLimits: {
      tips: {
        windowMs: 60_000,
        maxPerUser: 5,
        blockMessage: DEFAULT_TIPS_BLOCK_MESSAGE,
      },
      freetips: {
        windowMs: 60_000,
        maxPerUser: 5,
        blockMessage: DEFAULT_TIPS_BLOCK_MESSAGE,
      },
      scores: {
        windowMs: 60_000,
        maxPerUser: 5,
        blockMessage: DEFAULT_TIPS_BLOCK_MESSAGE,
      },
      odds: {
        windowMs: 60_000,
        maxPerUser: 5,
        blockMessage: DEFAULT_TIPS_BLOCK_MESSAGE,
      },
      bestodds: {
        windowMs: 60_000,
        maxPerUser: 5,
        blockMessage: DEFAULT_TIPS_BLOCK_MESSAGE,
      },
    },
  });
  bot.use(rateLimiter.middleware());

  // Attach env and waitUntil to context
  bot.use(async (ctx, next) => {
    const workerCtx = executionContextStorage.getStore();
    ctx.env = workerCtx?.env ?? env;
    ctx.waitUntil = (promise: Promise<unknown>) => {
      if (workerCtx && typeof workerCtx.waitUntil === "function") {
        workerCtx.waitUntil(promise);
      } else {
        promise.catch((_err) => console.error("[Background Task Error]: (details omitted)"));
      }
    };
    await next();
  });

  // Neutral customer mode: informational responses only, after existing rate limiting.
  // Enforce this before the legacy customer handlers, including stale inline buttons.
  bot.use(async (ctx, next) => {
    if (!neutralBrandingEnabled(ctx.env)) return next();
    // Administrators retain legacy tools, but the advertised information commands
    // and their neutral inline buttons must also work for administrators.
    const isAdmin = Boolean(ctx.from && adminIds.has(ctx.from.id));
    const neutralAdminAction = ctx.hasCommand(["status", "privacy"])
      || /^fc:(si|en|ta):(menu|status|privacy|support)$/.test(ctx.callbackQuery?.data || "");
    if (isAdmin && !neutralAdminAction) return next();
    if (ctx.chat?.type !== "private" || !ctx.from) {
      if (ctx.callbackQuery) await ctx.answerCallbackQuery();
      return;
    }
    const reply = neutralBotReply(ctx.from.language_code, ctx.callbackQuery?.data, ctx.message?.text);
    if (ctx.callbackQuery) await ctx.answerCallbackQuery();
    await ctx.reply(reply.text, { reply_markup: reply.keyboard });
  });

  // The cashier is fail-closed unless it is explicitly enabled in runtime config.
  // Check commands, old inline buttons, and any message continuing a saved flow.
  bot.use(async (ctx, next) => {
    const decision = ctx.callbackQuery?.data || "";
    if (/^(dep|wd):/.test(decision) && !cashier.isValidCashierDecision(decision)) {
      await ctx.answerCallbackQuery({ text: "Invalid request", show_alert: true });
      return;
    }
    const enabled = ctx.env.CASHIER_ENABLED?.trim().toLowerCase() === "true";
    if (enabled) return next();

    const command = ctx.message?.text?.trimStart().match(/^\/(deposit|withdraw|confirm_deposit|confirm)(?:@\w+)?(?:\s|$)/i);
    const callback = ctx.callbackQuery?.data || "";
    const cashierCallback = cashier.isValidCashierDecision(callback) || callback === "deposit" || callback === "withdraw" || callback === "confirm_deposit" ||
      callback.startsWith("pay_dep:") || callback.startsWith("pay_wd:") || callback.startsWith("conf_dep:") ||
      callback.startsWith("dep_amt:") || callback.startsWith("wd_amt:");

    let hasCashierState = false;
    if (!command && !cashierCallback && ctx.message && ctx.from) {
      const state = await db.getUserState(ctx.env.DB, ctx.from.id);
      hasCashierState = Boolean(state && /^(deposit_|confirm_deposit_|withdraw_)/.test(state.state));
      if (hasCashierState) await db.clearUserState(ctx.env.DB, ctx.from!.id);
    }

    if (command || cashierCallback || hasCashierState) {
      const lang = ctx.from ? await getUserLang(ctx.env.DB, ctx.from.id) : "si";
      const message = lang === "en"
        ? "Cashier functions are temporarily unavailable."
        : lang === "ta"
          ? "பணம் செலுத்தும் சேவை தற்காலிகமாக கிடைக்கவில்லை."
          : "මුදල් තැන්පතු සහ ලබාගැනීම තාවකාලිකව අක්‍රියයි.";
      if (ctx.callbackQuery) {
        await ctx.answerCallbackQuery({ text: message, show_alert: true });
      } else {
        await ctx.reply(message);
      }
      return;
    }

    await next();
  });

  // ========== Command & Message Processing Middleware ==========
  // Ensures ALL commands (e.g. /start, /menu, /help, /deposit, /withdraw, /cancel, /language, etc.)
  // are reliably detected, normalized, and executed:
  // 1. Handles mobile keyboard auto-capitalization (e.g. /Start, /MENU, /Deposit, /Help)
  // 2. Trims leading whitespace (e.g. "  /start")
  // 3. Normalizes bot mention suffixes in private chats or when directed to this bot (e.g. /start@fastxbetcash_bot)
  // 4. Injects bot_command entity at offset 0 so grammY's command routers always match
  // 5. Clears active user form state when a slash command is sent so users are never trapped in a multi-step form
  bot.use(async (ctx, next) => {
    if (ctx.message?.text) {
      const rawText = ctx.message.text;
      const trimmed = rawText.trimStart();
      if (trimmed.startsWith("/")) {
        const match = trimmed.match(/^(\/[a-zA-Z0-9_]+)(@\w+)?(\s.*)?$/s);
        if (match) {
          const cmdName = match[1].toLowerCase();
          const atPart = match[2] ? match[2].toLowerCase() : "";
          const restArgs = match[3] || "";

          let normalizedCommand = cmdName;
          let myUsername: string | undefined;
          try {
            myUsername = ctx.me?.username?.toLowerCase();
          } catch {}

          if (atPart) {
            if (ctx.chat?.type === "private" || (myUsername && atPart.slice(1) === myUsername)) {
              normalizedCommand = cmdName;
            } else {
              normalizedCommand = cmdName + atPart;
            }
          }

          const normalizedFullText = normalizedCommand + restArgs;
          ctx.message.text = normalizedFullText;

          const cmdLength = normalizedCommand.length;
          const otherEntities = (ctx.message.entities || []).filter(
            (e) => e.type !== "bot_command" && e.offset >= rawText.length - restArgs.length
          );
          ctx.message.entities = [
            { type: "bot_command", offset: 0, length: cmdLength },
            ...otherEntities,
          ];

          // Clear any active multi-step input form state so commands are not intercepted by form listeners
          if (ctx.from) {
            try {
              await db.clearUserState(env.DB, ctx.from.id);
            } catch {
              console.warn("[Middleware] Warning clearing user state: (details omitted)");
            }
          }
        }
      }
    }
    await next();
  });

  // Helper: safely check channel membership, accounting for Telegram 400 'member not found'
  async function checkChannelMembership(
    channelUsername: string | undefined,
    userId: number
  ): Promise<{ isMember: boolean }> {
    if (!channelUsername || channelUsername.trim() === "") {
      return { isMember: true };
    }

    let clean = channelUsername.trim();
    // If clean username is accidentally set to a bot username (e.g. ends with _bot), bypass check
    if (clean.toLowerCase().endsWith("_bot")) {
      console.warn("[Force-Join] \" (details omitted)");
      return { isMember: true };
    }

    if (!clean.startsWith("@") && !/^-?\d+$/.test(clean)) {
      clean = `@${clean}`;
    }

    try {
      const chat = await bot.api.getChat(clean);
      if (chat.type === "private") {
        console.warn("[Force-Join] \" (details omitted)");
        return { isMember: true };
      }
      const member = await bot.api.getChatMember(clean, userId);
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
      console.warn("[Force-Join] Could not verify channel membership for (details omitted)");
      return { isMember: true };
    }
  }

  // ========== /start ==========
  bot.command("start", async (ctx) => {
    const user = ctx.from;
    if (!user) return;

    let lang = await getUserLang(env.DB, user.id);
    let dict = t(lang);

    // Force join check (Admins bypass automatically)
    if (!adminIds.has(user.id)) {
      const check = await checkChannelMembership(env.CHANNEL_USERNAME, user.id);
      if (!check.isMember) {
        const channelLink = env.CHANNEL_URL || "https://t.me/fast_xbet_official_tips";
        const kb = new InlineKeyboard()
          .url(dict.joinChannelBtn, channelLink)
          .row()
          .text(dict.checkJoinBtn, "check_channel_join");
        await ctx.reply(dict.forceJoinMsg, { reply_markup: kb });
        return;
      }
    }

    // Referral & Attribution Deep Links
    let referredBy: number | null = null;
    const payload = ctx.match ? String(ctx.match).trim() : "";

    if (payload) {
      let attrSource: string | null;
      let attrCampaign: string | null = null;
      let attrSubId: string | null = null;

      if (payload.startsWith("ref") && /^\d+$/.test(payload.slice(3))) {
        referredBy = parseInt(payload.slice(3), 10);
        attrSource = "referral";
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

    await ctx.reply(dict.welcomeBanner(escapeMarkdown(user.first_name || "Member")), {
      reply_markup: mainMenu(user.id, adminIds, lang),
    });
  });

  // ========== Callback: Check Channel Join ==========
  bot.callbackQuery("check_channel_join", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);

    const check = await checkChannelMembership(env.CHANNEL_USERNAME, user.id);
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
      reply_markup: mainMenu(user.id, adminIds, lang),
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
      reply_markup: mainMenu(user.id, adminIds, lang),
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
      reply_markup: mainMenu(user.id, adminIds, lang),
    });
  });

  // Helper: Show Free Tips View
  async function showFreeTipsView(ctx: Context, lang: Language, isEdit = false) {
    const dict = t(lang);
    let latestPost: any = null;
    try {
      if (env.DB) {
        latestPost = await env.DB.prepare(`
          SELECT id, scheduled_key, slot_time, event_id, sport_key, sport_title,
                 home_team, away_team, commence_time, market, selection, odds,
                 tips_json, result, posted_at
          FROM tip_posts
          WHERE status = 'POSTED'
          ORDER BY id DESC
          LIMIT 1
        `).first<any>();
      }
    } catch {
      console.warn("[Tips Bot] Failed to query latest tip post: (details omitted)");
    }

    const channelLink =
      normalizeChannelUrl(env.TIPS_CHANNEL_URL) ||
      normalizeChannelUrl(env.CHANNEL_URL, env.CHANNEL_USERNAME) ||
      "https://t.me/fastxbettips";
    const xbetUrl = env.XBET_LINK?.trim() || "";
    const kb = new InlineKeyboard();

    if (!latestPost) {
      const text =
        lang === "en"
          ? `🎯 *Free Sports Betting Tips*\n━━━━━━━━━━━━━━━━━━━━━━━━━\n\nDaily automated tips are posted 3 times every day:\n• 08:00 AM (Sri Lanka)\n• 12:00 PM (Sri Lanka)\n• 06:00 PM (Sri Lanka)\n\nJoin our official tips channel to receive real-time notifications!`
          : lang === "ta"
          ? `🎯 *இலவச விளையாட்டு பந்தய குறிப்புகள்*\n━━━━━━━━━━━━━━━━━━━━━━━━━\n\nதினசரி தானியங்கி குறிப்புகள் ஒரு நாளைக்கு 3 முறை பகிரப்படும்:\n• 08:00 AM (இலங்கை)\n• 12:00 PM (இலங்கை)\n• 06:00 PM (இலங்கை)\n\nநேரடி அறிவிப்புகளைப் பெற எங்கள் சேனலில் சேருங்கள்!`
          : `🎯 *නොමිලේ ලබාදෙන ක්‍රීඩා Betting Tips*\n━━━━━━━━━━━━━━━━━━━━━━━━━\n\nදිනපතා ස්වයංක්‍රීයව විශ්ලේෂණය කළ Tips දිනකට 3 වරක් පළවේ:\n• උදෑසන 08:00 (ශ්‍රී ලංකා)\n• දහවල් 12:00 (ශ්‍රී ලංකා)\n• සවස 06:00 (ශ්‍රී ලංකා)\n\nනවතම Tips සජීවීව ලබාගැනීමට අපගේ නිල Tips Channel එකට සම්බන්ධ වන්න!`;

      kb.text("📡 Live Scores", "view_live_scores")
        .text("💹 Best Odds", "view_best_odds")
        .row()
        .text("📈 Win Rate & ROI", "view_tips_performance")
        .row();
      kb.url("📢 Official Tips Channel", channelLink).row();
      if (xbetUrl) kb.url("🎲 1xBet හි ලියාපදිංචි වන්න", xbetUrl).row();
      kb.text(dict.btnBack, "back");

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
      return;
    }

    let picksSummary = "";
    if (latestPost.tips_json) {
      try {
        const picks = JSON.parse(latestPost.tips_json);
        if (Array.isArray(picks) && picks.length > 0) {
          picksSummary = picks
            .map((p: any, idx: number) => {
              const num = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"][idx] || `[${idx + 1}]`;
              const pickOdds = typeof p.odds === "number" ? p.odds.toFixed(2) : p.odds || "—";
              return `${num} *${escapeMarkdown(p.homeTeam || "")}* vs *${escapeMarkdown(p.awayTeam || "")}*\n🎯 Pick: \`${escapeCode(p.selection || "")}\` | Odds: *${pickOdds}*`;
            })
            .join("\n\n");
        }
      } catch {}
    }

    if (!picksSummary && latestPost.home_team) {
      const oddsStr = latestPost.odds ? Number(latestPost.odds).toFixed(2) : "—";
      picksSummary = `1️⃣ *${escapeMarkdown(latestPost.home_team)}* vs *${escapeMarkdown(latestPost.away_team || "")}*\n🎯 Pick: \`${escapeCode(latestPost.selection || "")}\` | Odds: *${oddsStr}*`;
    }

    let resultBadge = "⏳ Pending";
    if (latestPost.result === "WON") resultBadge = "✅ WON";
    else if (latestPost.result === "LOST") resultBadge = "❌ LOST";
    else if (latestPost.result === "VOID") resultBadge = "⚪ VOID";

    const slotLabel = latestPost.slot_time || "Today";
    const text = [
      `🎯 *LATEST FREE TIPS — SRI LANKA*`,
      `⏰ *වේලාව:* ${escapeMarkdown(slotLabel)} (SL) | ප්‍රතිඵලය: *${resultBadge}*`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━`,
      picksSummary || "Tips available in the official channel.",
      `━━━━━━━━━━━━━━━━━━━━━━━━━`,
      `⚡ _Accumulator bets අධික අවදානම් සහිතයි. Single bets නිර්දේශ කරමු._`,
      `⚠️ _18+ පමණි. වගකීමෙන් යුතුව ක්‍රීඩා කරන්න._`,
    ].join("\n");

    const trackingBase = env.CHANNEL_URL || undefined;
    if (isUsableTrackingHost(trackingBase)) {
      kb.url("🎲 Bet on 1xBet", `${trackingBase.replace(/\/$/, "")}/go/tip/${latestPost.id}`).row();
    } else if (xbetUrl) {
      // Never send an InlineKeyboard URL button with an empty URL.
      // Missing XBET_LINK previously caused Telegram to reject the whole Free Tips message.
      kb.url("🎲 Bet on 1xBet", xbetUrl).row();
    }
    kb.text("📡 Live Scores", "view_live_scores")
      .text("💹 Best Odds", "view_best_odds")
      .row()
      .text("📈 Win Rate & ROI", "view_tips_performance")
      .row();
    kb.url("📢 Official Tips Channel", channelLink).row();
    kb.text(dict.btnBack, "back");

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

  function formatShortTimeSl(iso: string | null | undefined): string {
    if (!iso) return "—";
    const normalized = iso.endsWith("Z") || iso.includes("+") ? iso : `${iso}Z`;
    const d = new Date(normalized);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
    return d.toLocaleTimeString("en-GB", {
      timeZone: "Asia/Colombo",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }

  // Helper: Show Live Scores View (/scores)
  async function showLiveScoresView(ctx: MyContext, lang: Language, isEdit = false, forceLive = false) {
    const dict = t(lang);
    const res = await getLiveScoresOnDemand(ctx.env, { forceLive });
    const items: LiveScoreRecord[] = res.items.slice(0, 8);

    const header =
      lang === "en"
        ? "📡 *LIVE & RECENT SCORES*"
        : lang === "ta"
        ? "📡 *நேரடி & சமீபத்திய முடிவுகள்*"
        : "📡 *LIVE & RECENT SCORES (සජීවී ලකුණු)*";

    const lines = items.map((item) => {
      const badge = item.completed ? "🏁 FT" : item.isLive ? "🔴 LIVE" : `🕒 ${formatShortTimeSl(item.commenceTime)}`;
      const score =
        item.scoreHome != null && item.scoreAway != null
          ? `*${escapeMarkdown(item.scoreHome)} - ${escapeMarkdown(item.scoreAway)}*`
          : "_vs_";
      return (
        `${badge} · _${escapeMarkdown(item.sportTitle || "Sports")}_\n` +
        `*${escapeMarkdown(item.homeTeam)}* ${score} *${escapeMarkdown(item.awayTeam)}*`
      );
    });

    const emptyNotice =
      lang === "en"
        ? "_No cached live or settled match scores yet. Scores update automatically every hour for active daily tips._"
        : lang === "ta"
        ? "_தற்போது நேரடி முடிவுகள் எதுவும் இல்லை. செயலில் உள்ள குறிப்புகளுக்கான முடிவுகள் மணிக்கு ஒருமுறை புதுப்பிக்கப்படும்._"
        : "_දැනට වාර්තා වූ සජීවී හෝ අවසන් ලකුණු නොමැත. පළ කළ tips තරඟ සඳහා ලකුණු සෑම පැයකම ස්වයංක්‍රීයව යාවත්කාලීන වේ._";

    const statusLine = res.notice
      ? `\nℹ️ _${escapeMarkdown(res.notice.slice(0, 160))}_`
      : res.refreshed
      ? "\n🔄 _Refreshed live via Odds API_"
      : items[0]?.fetchedAt
      ? `\n🕒 _Cached SL Time: ${formatShortTimeSl(items[0].fetchedAt)}_`
      : "";

    const text = [
      header,
      "━━━━━━━━━━━━━━━━━━━━━━━━━",
      lines.length > 0 ? lines.join("\n\n") : emptyNotice,
      "━━━━━━━━━━━━━━━━━━━━━━━━━",
      statusLine.trim(),
    ]
      .filter(Boolean)
      .join("\n");

    const kb = new InlineKeyboard()
      .text("🔄 Refresh Scores", "refresh_live_scores")
      .text("💹 Best Odds", "view_best_odds")
      .row()
      .text("🎯 Free Tips", "view_free_tips")
      .text(dict.btnBack, "back");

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

  function oddsMovementArrow(current: number | null, prev: number | null): string {
    if (current == null || prev == null || Math.abs(current - prev) < 0.01) return "";
    return current > prev ? " ↑" : " ↓";
  }

  // Helper: Show Best Odds Finder View (/odds)
  async function showBestOddsView(
    ctx: MyContext,
    lang: Language,
    isEdit = false,
    sportQuery = "",
    forceRefresh = false
  ) {
    const dict = t(lang);
    const res = await refreshBestOddsOnDemand(ctx.env, {
      sportKey: sportQuery || undefined,
      bucket: "on_demand",
      maxAgeMinutes: forceRefresh ? 0 : 45,
    });
    const items: BestOddsSnapshot[] = res.items.slice(0, 5);

    const header =
      lang === "en"
        ? "💹 *BEST ODDS FINDER*"
        : lang === "ta"
        ? "💹 *சிறந்த ODDS ஒப்பீடு*"
        : "💹 *BEST ODDS FINDER (හොඳම Odds)*";

    const lines = items.map((item, idx) => {
      const homeArrow = oddsMovementArrow(item.bestHomeOdds, item.prevBestHomeOdds);
      const awayArrow = oddsMovementArrow(item.bestAwayOdds, item.prevBestAwayOdds);
      const hStr = item.bestHomeOdds != null
        ? `${item.bestHomeOdds.toFixed(2)}${homeArrow} (${escapeMarkdown(item.bestHomeBookmaker || "Book")})`
        : "—";
      const dStr = item.bestDrawOdds != null
        ? ` | Draw *${item.bestDrawOdds.toFixed(2)}*`
        : "";
      const aStr = item.bestAwayOdds != null
        ? `${item.bestAwayOdds.toFixed(2)}${awayArrow} (${escapeMarkdown(item.bestAwayBookmaker || "Book")})`
        : "—";
      const edgeStr =
        item.bestValueScore != null && item.bestValueScore > 0.005
          ? `\n💎 Value: \`+${(item.bestValueScore * 100).toFixed(1)}%\` on *${escapeMarkdown(item.bestSelection || "")}*`
          : "";
      return (
        `${idx + 1}. *${escapeMarkdown(item.homeTeam)}* vs *${escapeMarkdown(item.awayTeam)}*\n` +
        `🏆 _${escapeMarkdown(item.sportTitle)}_ · 🕒 ${formatShortTimeSl(item.commenceTime)} SL\n` +
        `🏠 *${hStr}*${dStr}\n` +
        `✈️ *${aStr}*${edgeStr}`
      );
    });

    const emptyNotice =
      lang === "en"
        ? "_No cached odds comparisons available yet. Snapshots update automatically with scheduled tip scans._"
        : lang === "ta"
        ? "_தற்போது odds ஒப்பீடுகள் எதுவும் இல்லை. திட்டமிட்ட tip ஸ்கேன்களின்போது இவை புதுப்பிக்கப்படும்._"
        : "_දැනට odds සංසන්දන දත්ත නොමැත. නියමිත tips scan වාර සමඟ මෙය ස්වයංක්‍රීයව යාවත්කාලීන වේ._";

    const statusLine = res.notice
      ? `\nℹ️ _${escapeMarkdown(res.notice.slice(0, 160))}_`
      : res.refreshed
      ? "\n🔄 _Refreshed from Odds API_"
      : items[0]?.fetchedAt
      ? `\n🕒 _Cached SL Time: ${formatShortTimeSl(items[0].fetchedAt)}_`
      : "";

    const text = [
      header,
      "━━━━━━━━━━━━━━━━━━━━━━━━━",
      lines.length > 0 ? lines.join("\n\n") : emptyNotice,
      "━━━━━━━━━━━━━━━━━━━━━━━━━",
      statusLine.trim(),
      "⚠️ _18+ only · Compare odds responsibly._",
    ]
      .filter(Boolean)
      .join("\n");

    const xbetUrl = (ctx.env.XBET_LINK || "").trim();
    const kb = new InlineKeyboard();
    if (xbetUrl.startsWith("https://")) {
      kb.url("🎲 Bet on 1xBet", xbetUrl).row();
    }
    kb.text("🔄 Refresh Odds", "refresh_best_odds")
      .text("📡 Live Scores", "view_live_scores")
      .row()
      .text("📈 Win Rate & ROI", "view_tips_performance")
      .text(dict.btnBack, "back");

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

  // Helper: Show Win Rate & ROI Performance View (D1-only, 0 API credits)
  async function showTipsPerformanceView(ctx: MyContext, lang: Language, isEdit = false) {
    const dict = t(lang);
    const report = await getDetailedPerformanceReport(ctx.env);

    const fmtWindow = (title: string, w: typeof report.days7) => {
      const unitsSign = w.netUnits >= 0 ? "+" : "";
      const roiSign = w.roiPct >= 0 ? "+" : "";
      return (
        `*${escapeMarkdown(title)}:* ${w.wonPicks}W / ${w.lostPicks}L / ${w.voidPicks}V` +
        ` · Win Rate *${w.pickWinRatePct.toFixed(1)}%*\n` +
        `   └ Net: \`${unitsSign}${w.netUnits.toFixed(2)}u\` | ROI: \`${roiSign}${w.roiPct.toFixed(1)}%\``
      );
    };

    const formStr =
      report.recentForm.length > 0
        ? report.recentForm.map((r) => (r === "W" ? "✅" : r === "L" ? "❌" : "⚪")).join(" ")
        : "_No settled picks yet_";

    const sportLines = report.bySport.slice(0, 4).map((s) => {
      const roiSign = s.roiPct >= 0 ? "+" : "";
      return `• ${escapeMarkdown(s.sportTitle)}: ${s.wonPicks}W-${s.lostPicks}L (${s.winRatePct.toFixed(0)}% | \`${roiSign}${s.roiPct.toFixed(1)}%\`)`;
    });

    const header =
      lang === "en"
        ? "📈 *TIPS RESULTS & ROI TRACKER*"
        : lang === "ta"
        ? "📈 *குறிப்புகள் & ROI செயல்திறன்*"
        : "📈 *TIPS RESULTS & ROI TRACKER (සාර්ථකත්ව වාර්තාව)*";

    const text = [
      header,
      "━━━━━━━━━━━━━━━━━━━━━━━━━",
      fmtWindow("Today (SL)", report.today),
      fmtWindow("Last 7 Days", report.days7),
      fmtWindow("Last 30 Days", report.days30),
      "",
      `🔥 *Recent Form:* ${formStr}`,
      ...(sportLines.length > 0 ? ["", "*Top Sports:*", ...sportLines] : []),
      "━━━━━━━━━━━━━━━━━━━━━━━━━",
      "🛡️ _100% verified from settled D1 records (0 API credits used)._",
    ].join("\n");

    const kb = new InlineKeyboard()
      .text("🎯 Free Tips", "view_free_tips")
      .text("💹 Best Odds", "view_best_odds")
      .row()
      .text("📡 Live Scores", "view_live_scores")
      .text(dict.btnBack, "back");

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

  // Helper: Show Automated FAQ Menu
  async function showFaqMenu(ctx: Context, lang: Language, isEdit = false) {
    const dict = t(lang);
    const text = dict.faqMenuHeader;
    const kb = faqMenuKeyboard(lang, env);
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
    await ctx.reply(text, { parse_mode: "Markdown", reply_markup: mainMenu(user.id, adminIds, lang) });
  });

  bot.command("ticket", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    const raw = String(ctx.match || "").trim();
    const [subject, ...messageParts] = raw.split("|");
    if (!subject?.trim() || !messageParts.join("|").trim()) {
      await ctx.reply("🎫 Ticket format: /ticket Subject | Your message\n\nExample: /ticket Deposit pending | Please check request #123");
      return;
    }
    const id = await db.createSupportTicket(env.DB, user.id, subject, "GENERAL", messageParts.join("|"));
    await ctx.reply(`🎫 Support ticket #${id} created.\nStatus: OPEN\n\nAdmin team will reply here through support.`);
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
    await ctx.reply(text, { parse_mode: "Markdown", reply_markup: mainMenu(user.id, adminIds, lang) });
  });

  async function notifyR2ScreenshotUploadToAdminChannel(
    ctx: MyContext,
    userInfo: { id: number; username?: string | null; first_name?: string | null },
    r2Meta: R2FileMetadata,
    extra?: {
      requestId?: number;
      playerId?: string;
      amount?: number;
      methodName?: string;
      photoFileId?: string;
    }
  ) {
    const adminChannel = (env.ADMIN_CHANNEL_ID || env.CHANNEL_USERNAME || "").replace(/^id:\s*/i, "").trim();
    if (!adminChannel) {
      console.warn("[Admin Channel] Neither ADMIN_CHANNEL_ID nor CHANNEL_USERNAME is set for R2 upload notification.");
      return;
    }

    const timeColombo = new Date().toLocaleString("si-LK", { timeZone: "Asia/Colombo" });
    const formattedSize = formatBytes(r2Meta.fileSize);

    const notificationText =
      `☁️ *R2 SCREENSHOT UPLOAD NOTIFICATION*\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `🆔 *User ID:* \`${userInfo.id}\`\n` +
      `👤 *User:* ${escapeMarkdown(userInfo.first_name || "User")} (@${escapeMarkdown(userInfo.username || "none")})\n` +
      `🔖 *Workflow:* \`/confirm_deposit\`\n` +
      (extra?.requestId ? `🔖 *Deposit Request ID:* #${extra.requestId}\n` : "") +
      (extra?.playerId ? `🎮 *Player ID:* \`${escapeCode(extra.playerId)}\`\n` : "") +
      (extra?.amount ? `💰 *Amount:* LKR *${extra.amount.toLocaleString()}*\n` : "") +
      (extra?.methodName ? `💳 *Payment Method:* *${escapeMarkdown(extra.methodName)}*\n` : "") +
      `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `📁 *FILE METADATA:*\n` +
      `• *R2 Key:* \`${escapeCode(r2Meta.r2Key)}\`\n` +
      `• *Bucket:* \`${escapeCode(r2Meta.bucket)}\`\n` +
      `• *File Size:* *${formattedSize}* (${r2Meta.fileSize.toLocaleString()} bytes)\n` +
      `• *MIME Type:* \`${escapeCode(r2Meta.mimeType)}\`\n` +
      (r2Meta.telegramFilePath ? `• *Telegram File Path:* \`${escapeCode(r2Meta.telegramFilePath)}\`\n` : "") +
      `• *Uploaded At:* ${timeColombo}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `🔗 *Direct R2 URL:*\n${r2Meta.r2Url}`;

    const linkKb = new InlineKeyboard().url("☁️ View Receipt on Cloudflare R2", r2Meta.r2Url);

    try {
      if (extra?.photoFileId && notificationText.length <= 1024) {
        await ctx.api.sendPhoto(adminChannel, extra.photoFileId, {
          caption: notificationText,
          parse_mode: "Markdown",
          reply_markup: linkKb,
        });
      } else {
        await ctx.api.sendMessage(adminChannel, notificationText, {
          parse_mode: "Markdown",
          reply_markup: linkKb,
        });
      }
      console.log("[Admin Channel] R2 upload notification sent.");
    } catch {
      console.warn("[Admin Channel] Failed to send R2 upload notification to (details omitted)");
      if (extra?.photoFileId) {
        try {
          await ctx.api.sendMessage(adminChannel, notificationText, {
            parse_mode: "Markdown",
            reply_markup: linkKb,
          });
        } catch {
          console.error("[Diagnostic] (details omitted)");
        }
      }
    }
  }

  async function notifyDepositSubmission(
    ctx: MyContext,
    requestId: number,
    userInfo: { id: number; username?: string | null; first_name?: string | null },
    playerId: string,
    amount: number,
    methodName: string,
    photoFileId?: string | null,
    r2Url?: string | null,
    isConfirmation = false,
    r2Meta?: R2FileMetadata | null,
    fraudFlags?: string[]
  ) {
    const timeColombo = new Date().toLocaleString("si-LK", { timeZone: "Asia/Colombo" });
    const r2Line = r2Meta
      ? `\n☁️ *R2 Backup:* [View on Cloudflare R2](${r2Meta.r2Url})\n` +
        `📦 *File Metadata:* \`${escapeCode(r2Meta.r2Key)}\` (${formatBytes(r2Meta.fileSize)}, \`${escapeCode(r2Meta.mimeType)}\`)`
      : r2Url
      ? `\n☁️ *R2 Backup:* [View Receipt on Cloudflare R2](${r2Url})`
      : "";
    const header = isConfirmation
      ? `📸 *NEW DEPOSIT CONFIRMATION SLIP #${requestId}*`
      : `🔔 *NEW DEPOSIT REQUEST #${requestId}*`;

    const fraudBanner = fraud.formatFraudBanner(fraudFlags || []);

    const alert =
      `${header}\n\n` +
      (fraudBanner ? `${fraudBanner}\n` : "") +
      `👤 *User:* ${escapeMarkdown(userInfo.first_name || "User")} (@${escapeMarkdown(userInfo.username || "none")})\n` +
      `🆔 *User ID:* \`${userInfo.id}\`\n` +
      `💳 *Method:* *${escapeMarkdown(methodName)}*\n` +
      `🎮 *Player ID:* \`${escapeCode(playerId)}\`\n` +
      `💰 *Amount:* LKR *${amount.toLocaleString()}*\n` +
      `📅 *Time:* ${timeColombo}` +
      r2Line +
      `\n\n📌 *Status:* ⏳ Pending Admin Approval`;

    // 1. Post to Admin Channel (ADMIN_CHANNEL_ID or fallback to CHANNEL_USERNAME)
    const adminChannel = (env.ADMIN_CHANNEL_ID || env.CHANNEL_USERNAME || "").replace(/^id:\s*/i, "").trim();
    if (adminChannel) {
      try {
        if (photoFileId) {
          await ctx.api.sendPhoto(adminChannel, photoFileId, {
            caption: alert,
            parse_mode: "Markdown",
          });
        } else {
          await ctx.api.sendMessage(adminChannel, alert, {
            parse_mode: "Markdown",
          });
        }
        console.log("[Admin Channel] Deposit notification recorded.");
      } catch {
        console.warn("[Admin Channel] Could not log to channel (details omitted)");
      }
    }

    // 2. Alert each Admin individually with interactive Approve / Reject buttons
    const adminKb = new InlineKeyboard()
      .text("✅ Approve", `dep:approve:${requestId}`)
      .text("❌ Reject", `dep:reject:${requestId}`);

    for (const adminId of adminIds) {
      try {
        if (photoFileId) {
          await ctx.api.sendPhoto(adminId, photoFileId, {
            caption: alert,
            parse_mode: "Markdown",
            reply_markup: adminKb,
          });
        } else {
          await ctx.api.sendMessage(adminId, alert, {
            parse_mode: "Markdown",
            reply_markup: adminKb,
          });
        }
      } catch {
        console.error("[Admin] Deposit alert delivery failed.");
      }
    }
  }

  async function handleDepositExecution(
    ctx: MyContext,
    user: { id: number; username?: string | null; first_name?: string | null },
    stateData: any,
    amount: number,
    lang: Language
  ) {
    const dict = t(lang);
    const { photo, playerId, method = "BANK", isConfirmationWorkflow = false } = stateData;
    const methodName = getMethodDisplayName(method, lang);

    // 🛡️ Rate limit
    const depRateCheck = await fraud.checkRateLimit(env.DB, user.id, "deposits");
    if (!depRateCheck.allowed) {
      await ctx.reply(depRateCheck.blockMessage || "Rate limit exceeded.", {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
      return;
    }

    try {
      const result = await cashier.processDepositSubmission({
        env,
        userId: user.id,
        username: user.username || user.first_name || null,
        playerId,
        amount,
        photoFileId: photo || null,
        paymentMethod: method,
        isConfirmationWorkflow: Boolean(isConfirmationWorkflow),
        r2Meta: stateData?.r2Meta || null,
        r2Url: stateData?.r2Url || null,
        waitUntil: ctx.waitUntil,
      });

      const requestId = result.depositId;
      await db.clearUserState(env.DB, user.id);

      // Record attribution event asynchronously
      db.recordAnalyticsEvent(env.DB, {
        eventName: "deposit_submitted",
        userId: user.id,
        language: lang,
        details: JSON.stringify({ depositId: requestId, amount, method }),
      }).catch(() => {});

      // Notify Admin Channel and Individual Admins
      await notifyDepositSubmission(
        ctx,
        requestId,
        user,
        playerId,
        amount,
        methodName,
        photo,
        result.r2Url,
        Boolean(isConfirmationWorkflow),
        result.r2Meta,
        result.fraudFlags
      );

      if (isConfirmationWorkflow) {
        await ctx.reply(
          dict.confirmDepositSubmitted(
            requestId,
            amount,
            escapeCode(playerId),
            escapeMarkdown(methodName),
            Boolean(result.r2Url)
          ),
          {
            parse_mode: "Markdown",
            reply_markup: mainMenu(user.id, adminIds, lang),
          }
        );
      } else {
        await ctx.reply(
          dict.depositSubmitted(
            requestId,
            amount,
            escapeCode(playerId),
            escapeMarkdown(methodName)
          ),
          {
            parse_mode: "Markdown",
            reply_markup: mainMenu(user.id, adminIds, lang),
          }
        );
      }
    } catch (err: any) {
      console.error("[Deposit] Submission error: (details omitted)");
      logBotError(
        env,
        {
          source: "DepositSubmission",
          message: err instanceof Error ? err.message : String(err),
          context: { userId: user.id, payload: { playerId, amount } },
        },
        ctx.waitUntil
      );
      await ctx.reply(dict.genericError, {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
    }
  }

  async function handleWithdrawalExecution(
    ctx: MyContext,
    user: { id: number; username?: string | null; first_name?: string | null },
    stateData: any,
    code: string | null,
    lang: Language
  ) {
    const dict = t(lang);
    const { playerId, amount, method = "BANK", destinationAccount = "N/A" } = stateData;
    const methodName = getMethodDisplayName(method, lang);

    // Rate limit
    const wdRateCheck = await fraud.checkRateLimit(env.DB, user.id, "withdrawals");
    if (!wdRateCheck.allowed) {
      await ctx.reply(wdRateCheck.blockMessage || "Rate limit exceeded.", {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
      return;
    }

    try {
      const pepper = (env.SECURITY_CODE_PEPPER || "").trim();
      if (!pepper || pepper.length < 16) {
        console.error("[Withdrawal] SECURITY_CODE_PEPPER is missing or too short");
        await ctx.reply("Service configuration error. Please try again later.", {
          reply_markup: mainMenu(user.id, adminIds, lang),
        });
        return;
      }
      const hashedCode = code ? await db.hashSecurityCode(code, pepper) : null;

      const result = await cashier.processWithdrawalSubmission({
        env,
        userId: user.id,
        username: user.username || user.first_name || null,
        playerId,
        amount,
        securityCode: hashedCode,
        paymentMethod: method,
        destinationAccount,
        waitUntil: ctx.waitUntil,
      });

      const requestId = result.withdrawalId;
      await db.clearUserState(env.DB, user.id);

      db.recordAnalyticsEvent(env.DB, {
        eventName: "withdrawal_submitted",
        userId: user.id,
        language: lang,
        details: JSON.stringify({ withdrawalId: requestId, amount, method }),
      }).catch(() => {});

      const fraudBanner = fraud.formatFraudBanner(result.fraudFlags);
      const maskedCode = code && code.length > 2 ? `****${code.slice(-2)}` : "****";
      const timeColombo = new Date().toLocaleString("si-LK", { timeZone: "Asia/Colombo" });

      const alert =
        `🔔 *NEW WITHDRAWAL REQUEST #${requestId}*\n\n` +
        (fraudBanner ? `${fraudBanner}\n` : "") +
        `👤 *User:* ${escapeMarkdown(user.first_name || "User")} (@${escapeMarkdown(user.username || "none")})\n` +
        `🆔 *User ID:* \`${user.id}\`\n` +
        `💳 *Method:* *${escapeMarkdown(methodName)}*\n` +
        `🏦 *Destination Account:* \`${escapeCode(destinationAccount)}\`\n` +
        `🎮 *Player ID:* \`${escapeCode(playerId)}\`\n` +
        `💰 *Amount:* LKR *${amount.toLocaleString()}*\n` +
        `🔐 *Security Code:* \`${escapeCode(maskedCode)}\`\n` +
        `📅 *Time:* ${timeColombo}\n\n` +
        `📌 *Status:* ⏳ Pending Admin Approval`;

      const adminKb = new InlineKeyboard()
        .text("✅ Approve", `wd:approve:${requestId}`)
        .text("❌ Reject", `wd:reject:${requestId}`);

      if (env.ADMIN_CHANNEL_ID) {
        try {
          await ctx.api.sendMessage(env.ADMIN_CHANNEL_ID, alert, {
            parse_mode: "Markdown",
            reply_markup: adminKb,
          });
        } catch {
          console.error("Failed to notify admin channel for withdrawal: (details omitted)");
        }
      }

      for (const adminId of adminIds) {
        try {
          await ctx.api.sendMessage(adminId, alert, {
            parse_mode: "Markdown",
            reply_markup: adminKb,
          });
        } catch {
          console.error("Failed to notify admin (details omitted)");
        }
      }

      await ctx.reply(
        dict.withdrawSubmitted(
          requestId,
          amount,
          escapeCode(playerId),
          escapeMarkdown(methodName)
        ),
        {
          parse_mode: "Markdown",
          reply_markup: mainMenu(user.id, adminIds, lang),
        }
      );
    } catch (err: any) {
      console.error("[Withdrawal] Submission error: (details omitted)");
      logBotError(
        env,
        {
          source: "WithdrawalSubmission",
          message: err instanceof Error ? err.message : String(err),
          context: { userId: user.id, payload: { playerId, amount } },
        },
        ctx.waitUntil
      );
      await ctx.reply(dict.genericError, {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
    }
  }

  async function renderAdminPanel(ctx: MyContext, _userId: number, isEdit = false) {
    const kb = new InlineKeyboard()
      .text("📊 Stats & Analytics", "admin_stats")
      .row()
      .text("💰 Pending Deposits", "admin_pend_deposits")
      .row()
      .text("💸 Pending Withdrawals", "admin_pend_withdraws")
      .row()
      .text("📢 Broadcast", "admin_broadcast")
      .row()
      .text("📣 Post to Official Channel", "admin_channel_post")
      .row()
      .text("🧾 Free Tips Status", "admin_tips_status")
      .row()
      .text("🧹 Preview R2 Error Logs (>30d)", "admin_clean_logs")
      .row()
      .text("⬅️ Back", "back");
    const text = "🧑‍💼 *ADMIN CONTROL PANEL*";
    if (isEdit) {
      await ctx.editMessageText(text, { parse_mode: "Markdown", reply_markup: kb });
    } else {
      await ctx.reply(text, { parse_mode: "Markdown", reply_markup: kb });
    }
  }

  // ========== /admin and /panel commands ==========
  bot.command(["admin", "panel"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    if (!adminIds.has(user.id)) {
      await ctx.reply("🔒 මෙම විධානය භාවිත කළ හැක්කේ Bot Admin වරුන්ට පමණි (Admin access required).", {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
      return;
    }
    await renderAdminPanel(ctx, user.id, false);
  });

  // ========== /stats command (Admin Only) ==========
  bot.command("stats", async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    if (!adminIds.has(user.id)) {
      await ctx.reply("🔒 මෙම විධානය භාවිත කළ හැක්කේ Bot Admin වරුන්ට පමණි (Admin access required).", {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
      return;
    }
    const stats = await db.getStats(env.DB);
    const text = formatAdminStats(stats);
    const kb = new InlineKeyboard()
      .text("🔄 Refresh Stats", "admin_stats")
      .text("🧑‍💼 Admin Panel", "admin_panel");
    await ctx.reply(text, {
      parse_mode: "Markdown",
      reply_markup: kb,
    });
  });

  // ========== /cleanuplogs command (Admin Only) ==========
  bot.command(["cleanuplogs", "cleanup"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    if (!adminIds.has(user.id)) {
      await ctx.reply("🔒 මෙම විධානය භාවිත කළ හැක්කේ Bot Admin වරුන්ට පමණි (Admin access required).", {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
      return;
    }

    await ctx.reply("⏳ Inventorying Cloudflare R2 error logs older than 30 days (no deletion)...");
    const result = await cleanupOldR2Logs(env, 30);
    const kb = new InlineKeyboard()
      .text("🔄 Run Again", "admin_clean_logs")
      .text("🧑‍💼 Admin Panel", "admin_panel");

    const report = [
      "🧹 *R2 ERROR LOG RETENTION PREVIEW*",
      "━━━━━━━━━━━━━━━━━━━━━━━━━",
      `*Status:* ${result.success ? "✅ Success" : "⚠️ Notice"}`,
      `*Retention Period:* > ${result.retentionDays} Days`,
      `*Cutoff Date:* \`${result.cutoffDate.split("T")[0]}\``,
      `*Logs Scanned:* ${result.totalScanned}`,
      `*Eligible Error Logs:* ${result.eligibleCount}`,
      `*Eligible Storage:* ${(result.eligibleBytes / 1024).toFixed(2)} KB`,
      `*Duration:* ${result.durationMs} ms`,
      "━━━━━━━━━━━━━━━━━━━━━━━━━",
      result.errors.length > 0
        ? `⚠️ *Details:* ${result.errors[0]}`
        : "💾 Preview only. No objects deleted.",
    ].join("\n");

    await ctx.reply(report, {
      parse_mode: "Markdown",
      reply_markup: kb,
    });
  });

  // ========== /auditlog command (Admin Only) — permanent admin action trail ==========
  bot.command(["auditlog", "auditlogs"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    if (!adminIds.has(user.id)) {
      await ctx.reply("🔒 මෙම විධානය භාවිත කළ හැක්කේ Bot Admin වරුන්ට පමණි (Admin access required).", {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
      return;
    }

    const actions = await db.getRecentAdminActions(env.DB, 15);
    if (actions.length === 0) {
      await ctx.reply("📋 Admin action log එකේ දැනට records නැහැ.");
      return;
    }

    const lines = actions.map((a) => {
      const amt = a.amount != null ? `LKR ${(a.amount / 100).toLocaleString()}` : "-";
      const icon = a.action.endsWith("APPROVED") ? "✅" : "❌";
      return (
        `${icon} *${escapeMarkdown(a.action)}* — ${a.target_type} #${a.target_id}\n` +
        `   👤 Admin: @${escapeMarkdown(a.admin_username || String(a.admin_id))} | 💰 ${amt}\n` +
        `   🕒 ${escapeMarkdown(a.created_at)}`
      );
    });

    const text = [`📋 *ADMIN AUDIT TRAIL* (Last ${actions.length})`, "━━━━━━━━━━━━━━━━━━━━━━━━━", ...lines].join(
      "\n"
    );

    await ctx.reply(text, { parse_mode: "Markdown" });
  });

  // ========== /id, /myid, /whoami command ==========
  bot.command(["id", "myid", "whoami"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const text =
      `👤 *USER TELEGRAM INFO*\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `• *ID:* \`${user.id}\`\n` +
      `• *Name:* ${escapeMarkdown(user.first_name || "User")}\n` +
      `• *Username:* ${user.username ? `@${escapeMarkdown(user.username)}` : "_None_"}\n` +
      `• *Language:* \`${lang.toUpperCase()}\`\n` +
      `• *Role:* ${adminIds.has(user.id) ? "👑 Admin" : "👤 Member"}`;
    await ctx.reply(text, {
      parse_mode: "Markdown",
      reply_markup: mainMenu(user.id, adminIds, lang),
    });
  });

  // ========== /myreferrals command (User Referral Dashboard) ==========
  bot.command(["myreferrals", "referrals"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    await renderReferralDashboard(ctx, user.id, false);
  });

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
          reply_markup: mainMenu(user.id, adminIds, lang),
        });
      } catch {
        await ctx.reply(dict.cancelled, {
          reply_markup: mainMenu(user.id, adminIds, lang),
        });
      }
      return;
    }

    // Language Selector Menu
    if (data === "choose_lang") {
      await ctx.editMessageText(dict.chooseLanguage, {
        reply_markup: languageKeyboard(),
      });
      return;
    }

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
        console.error("[Tips Bot] Free Tips menu action failed: (details omitted)");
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
            { reply_markup: mainMenu(user.id, adminIds, lang) }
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
      } catch {
        console.error("[LiveScores Bot] Callback error: (details omitted)");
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
      } catch {
        console.error("[BestOdds Bot] Callback error: (details omitted)");
        await ctx.reply("⚠️ Best odds finder is temporarily unavailable.").catch(() => {});
      }
      return;
    }

    // Tips Results & ROI Performance View (D1-only, 0 API credits)
    if (data === "view_tips_performance") {
      try {
        await showTipsPerformanceView(ctx, lang, true);
      } catch {
        console.error("[TipsPerformance Bot] Callback error: (details omitted)");
        await ctx.reply("⚠️ Performance report is temporarily unavailable.").catch(() => {});
      }
      return;
    }

    // Set Language
    if (data.startsWith("lang:")) {
      const newLang = data.split(":")[1] as Language;
      if (["si", "en", "ta"].includes(newLang)) {
        await db.setUserLanguage(env.DB, user.id, newLang);
        lang = newLang;
        dict = t(lang);
        await ctx.editMessageText(`${dict.languageChanged}\n\n${dict.mainMenuHeader}`, {
          reply_markup: mainMenu(user.id, adminIds, lang),
        });
      }
      return;
    }

    // Deposit start -> Choose Payment Method
    if (data === "deposit") {
      await db.clearUserState(env.DB, user.id);
      await ctx.editMessageText(dict.selectDepositMethod, {
        parse_mode: "Markdown",
        reply_markup: paymentMethodKeyboard("pay_dep", lang),
      });
      return;
    }

    // Selected Deposit Payment Method
    if (data.startsWith("pay_dep:")) {
      const method = data.split(":")[1] as PaymentMethod;
      await db.setUserState(env.DB, user.id, "deposit_photo", { method });
      const methodName = getMethodDisplayName(method, lang);
      const instructions = getPaymentMethodInstructions(method, env, lang);
      await ctx.editMessageText(dict.depositStepPhoto(methodName, instructions), {
        parse_mode: "Markdown",
        reply_markup: depositStepKeyboard(lang),
      });
      return;
    }

    // Confirm Deposit start -> Show prompt and bank selection
    if (data === "confirm_deposit") {
      await db.setUserState(env.DB, user.id, "confirm_deposit_photo", {
        method: "BOC",
        isConfirmationWorkflow: true,
      });
      await ctx.editMessageText(dict.confirmDepositPrompt, {
        parse_mode: "Markdown",
        reply_markup: confirmDepositKeyboard(lang),
      });
      return;
    }

    // Selected Bank / Wallet in Confirm Deposit flow
    if (data.startsWith("conf_dep:")) {
      const method = data.split(":")[1] as PaymentMethod;
      await db.setUserState(env.DB, user.id, "confirm_deposit_photo", {
        method,
        isConfirmationWorkflow: true,
      });
      const methodName = getMethodDisplayName(method, lang);
      const promptText =
        lang === "en"
          ? `📸 *CONFIRM DEPOSIT — ${methodName}*\n\nPlease upload the screenshot or photo of your transaction receipt/slip.`
          : lang === "ta"
          ? `📸 *வைப்புத்தொகை உறுதிப்படுத்தல் — ${methodName}*\n\nஉங்கள் பரிவர்த்தனை ரசீது அல்லது Screenshot-ஐ அனுப்பவும்.`
          : `📸 *තැන්පතු තහවුරු කිරීම — ${methodName}*\n\nකරුණාකර ඔබ මුදල් ගෙවූ Slip එකෙහි හෝ Transaction Screenshot එකෙහි ඡායාරූපයක් (Photo) මෙහි එවන්න.`;
      await ctx.editMessageText(promptText, {
        parse_mode: "Markdown",
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    // Withdraw start -> Choose Payment Method
    if (data === "withdraw") {
      await db.clearUserState(env.DB, user.id);
      await ctx.editMessageText(dict.selectWithdrawMethod, {
        parse_mode: "Markdown",
        reply_markup: paymentMethodKeyboard("pay_wd", lang),
      });
      return;
    }

    // Selected Withdraw Payment Method
    if (data.startsWith("pay_wd:")) {
      const method = data.split(":")[1] as PaymentMethod;
      await db.setUserState(env.DB, user.id, "withdraw_details", { method });
      const methodName = getMethodDisplayName(method, lang);
      await ctx.editMessageText(dict.withdrawStepDetails(methodName), {
        parse_mode: "Markdown",
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    // Quick Amount selection for Deposit
    if (data.startsWith("dep_amt:")) {
      const state = await db.getUserState(env.DB, user.id);
      if (state && (state.state === "deposit_amount" || state.state === "confirm_deposit_amount")) {
        const rawAmount = data.split(":")[1];
        const { min, max } = getTransactionLimits(env);
        const validation = validateTransactionAmount(rawAmount, min, max);

        if (!validation.valid) {
          if (validation.error === "BELOW_MIN") {
            await ctx.reply(dict.amountBelowMin(min), {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          } else if (validation.error === "ABOVE_MAX") {
            await ctx.reply(dict.amountAboveMax(max), {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          } else {
            await ctx.reply(dict.invalidAmount, {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          }
          return;
        }

        const amount = validation.amount;
        await handleDepositExecution(ctx, user, state.data, amount, lang);
        return;
      }
    }

    // Quick Amount selection for Withdrawal
    if (data.startsWith("wd_amt:")) {
      const state = await db.getUserState(env.DB, user.id);
      if (state && state.state === "withdraw_amount") {
        const rawAmount = data.split(":")[1];
        const { min, max } = getTransactionLimits(env);
        const validation = validateTransactionAmount(rawAmount, min, max);

        if (!validation.valid) {
          if (validation.error === "BELOW_MIN") {
            await ctx.reply(dict.amountBelowMin(min), {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          } else if (validation.error === "ABOVE_MAX") {
            await ctx.reply(dict.amountAboveMax(max), {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          } else {
            await ctx.reply(dict.invalidAmount, {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          }
          return;
        }

        const amount = validation.amount;
        await db.setUserState(env.DB, user.id, "withdraw_code", { ...state.data, amount });
        await ctx.reply(dict.withdrawStepCode(amount), {
          parse_mode: "Markdown",
          reply_markup: cancelKeyboard(lang),
        });
        return;
      }
    }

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
        reply_markup: mainMenu(user.id, adminIds, lang),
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
          reply_markup: mainMenu(user.id, adminIds, lang),
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: "Markdown",
          reply_markup: mainMenu(user.id, adminIds, lang),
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

    // ========== Admin Control Panel ==========
    if (data === "admin_panel") {
      if (!adminIds.has(user.id)) {
        await ctx.answerCallbackQuery({ text: "Admin access required", show_alert: true });
        return;
      }
      const kb = new InlineKeyboard()
        .text("📊 Stats & Analytics", "admin_stats")
        .row()
        .text("💰 Pending Deposits", "admin_pend_deposits")
        .row()
        .text("💸 Pending Withdrawals", "admin_pend_withdraws")
        .row()
        .text("📢 Broadcast", "admin_broadcast")
        .row()
        .text("📣 Post to Official Channel", "admin_channel_post")
        .row()
        .text("🧾 Free Tips Status", "admin_tips_status")
        .row()
        .text("🧹 Preview R2 Error Logs (>30d)", "admin_clean_logs")
        .row()
        .text("⬅️ Back", "back");
      await ctx.editMessageText("🧑‍💼 *ADMIN CONTROL PANEL*", {
        parse_mode: "Markdown",
        reply_markup: kb,
      });
      return;
    }

    if (data === "admin_clean_logs") {
      if (!adminIds.has(user.id)) return;
      await ctx.reply("⏳ Inventorying Cloudflare R2 error logs older than 30 days (no deletion)...");
      const result = await cleanupOldR2Logs(env, 30);
      const kb = new InlineKeyboard()
        .text("🔄 Run Again", "admin_clean_logs")
        .row()
        .text("⬅️ Back to Admin Panel", "admin_panel");

      const report = [
        "🧹 *R2 ERROR LOG RETENTION PREVIEW*",
        "━━━━━━━━━━━━━━━━━━━━━━━━━",
        `*Status:* ${result.success ? "✅ Success" : "⚠️ Notice"}`,
        `*Retention Period:* > ${result.retentionDays} Days`,
        `*Cutoff Date:* \`${result.cutoffDate.split("T")[0]}\``,
        `*Logs Scanned:* ${result.totalScanned}`,
        `*Eligible Error Logs:* ${result.eligibleCount}`,
        `*Eligible Storage:* ${(result.eligibleBytes / 1024).toFixed(2)} KB`,
        `*Duration:* ${result.durationMs} ms`,
        "━━━━━━━━━━━━━━━━━━━━━━━━━",
        result.errors.length > 0
          ? `⚠️ *Details:* ${result.errors[0]}`
          : "💾 Preview only. No objects deleted.",
      ].join("\n");

      await ctx.reply(report, {
        parse_mode: "Markdown",
        reply_markup: kb,
      });
      return;
    }

    if (data === "admin_stats") {
      if (!adminIds.has(user.id)) return;
      const stats = await db.getStats(env.DB);
      const text = formatAdminStats(stats);
      const kb = new InlineKeyboard()
        .text("🔄 Refresh (නැවත පූරණය)", "admin_stats")
        .row()
        .text("⬅️ Back to Admin Panel", "admin_panel");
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

    if (data === "admin_pend_deposits") {
      if (!adminIds.has(user.id)) return;
      const { results } = await db.getPendingDeposits(env.DB);
      if (!results.length) {
        await ctx.reply("✅ No pending deposits at the moment.");
        return;
      }
      for (const row of results) {
        const kb = new InlineKeyboard()
          .text("✅ Approve", `dep:approve:${row.id}`)
          .text("❌ Reject", `dep:reject:${row.id}`);
        const r2Info = row.r2_url ? `\n☁️ R2 Backup: [View Link](${row.r2_url})` : "";
        await ctx.reply(
          `💰 *Deposit #${row.id}*\n` +
          `User: ${escapeMarkdown(row.username || "N/A")} (${row.user_id})\n` +
          `Method: *${escapeMarkdown(row.payment_method || "BANK")}*\n` +
          `Player ID: \`${escapeCode(row.player_id)}\`\n` +
          `Amount: LKR ${Number(row.amount).toLocaleString()}\n` +
          `Date: ${row.created_at}${r2Info}`,
          { reply_markup: kb, parse_mode: "Markdown" }
        );
      }
      return;
    }

    if (data === "admin_pend_withdraws") {
      if (!adminIds.has(user.id)) return;
      const { results } = await db.getPendingWithdrawals(env.DB);
      if (!results.length) {
        await ctx.reply("✅ No pending withdrawals at the moment.");
        return;
      }
      for (const row of results) {
        const kb = new InlineKeyboard()
          .text("✅ Approve", `wd:approve:${row.id}`)
          .text("❌ Reject", `wd:reject:${row.id}`);
        await ctx.reply(
          `💸 *Withdrawal #${row.id}*\n` +
          `User: ${escapeMarkdown(row.username || "N/A")} (${row.user_id})\n` +
          `Method: *${escapeMarkdown(row.payment_method || "BANK")}*\n` +
          `Destination: \`${escapeCode(row.destination_account || "N/A")}\`\n` +
          `Player ID: \`${escapeCode(row.player_id)}\`\n` +
          `Amount: LKR ${Number(row.amount).toLocaleString()}\n` +
          `Date: ${row.created_at}`,
          { reply_markup: kb, parse_mode: "Markdown" }
        );
      }
      return;
    }

    if (data === "admin_broadcast") {
      if (!adminIds.has(user.id)) return;
      await db.setUserState(env.DB, user.id, "await_broadcast");
      await ctx.reply("📢 Broadcast message එක එවන්න (text only). Cancel කිරීමට /cancel ඔබන්න.", {
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    if (data === "admin_channel_post") {
      if (!adminIds.has(user.id)) return;
      const channelTarget = (env.CHANNEL_USERNAME || "").trim();
      if (!channelTarget || (!channelTarget.startsWith("@") && !channelTarget.startsWith("-100"))) {
        await ctx.reply("⚠️ Official Channel target එක configure කර නැත. CHANNEL_USERNAME එක පරීක්ෂා කරන්න.");
        return;
      }
      await db.setUserState(env.DB, user.id, "await_channel_post");
      await ctx.reply("📣 Official Channel එකට යැවීමට text post එක එවන්න. Cancel කිරීමට /cancel ඔබන්න.", {
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    if (data === "admin_tips_status") {
      if (!adminIds.has(user.id)) return;
      const kb = new InlineKeyboard()
        .text("🔄 Refresh", "admin_tips_status")
        .row()
        .text("⬅️ Back to Admin Panel", "admin_panel");
      try {
        const latest = await db.getLatestTipPost(env.DB);
        const error = latest.error || "None";
        const displayStatus = latest.market === "fallback" ? "POSTED (FALLBACK UPDATE)" : latest.status;
        const result =
          `🧾 FREE TIPS STATUS\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `Status: ${displayStatus}\n` +
          `Slot: ${latest.slot_time} (Sri Lanka)\n` +
          `Scheduled key: ${latest.scheduled_key}\n` +
          `Attempts: ${latest.attempt_count}\n` +
          `Lease expires: ${latest.lease_expires_at || "—"}\n` +
          `Last updated: ${latest.updated_at}\n` +
          `Message ID: ${latest.message_id ?? "—"}\n` +
          `Selection: ${latest.selection || "—"}\n` +
          `Last failure reason: ${error}` +
          (latest.status === "PROCESSING" ? "\n\nℹ️ The scheduler is still processing this slot. If the lease expires, the next scheduled run can retry it." : "");
        try {
          await ctx.editMessageText(result, { reply_markup: kb });
        } catch (editError: any) {
          if (String(editError?.description || editError?.message || "").includes("message is not modified")) {
            await ctx.answerCallbackQuery({ text: "Free Tips status is already up to date." });
          } else {
            throw editError;
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await ctx.reply(`🧾 FREE TIPS STATUS\n\n⚠️ ${message}`, { reply_markup: kb });
      }
      return;
    }

    // ========== Approve / Reject Deposit with Multi-Language Notification ==========
    if (data.startsWith("dep:")) {
      if (!adminIds.has(user.id)) {
        await ctx.answerCallbackQuery({ text: "Admin access required", show_alert: true });
        return;
      }
      const [, action, idStr] = data.split(":");
      const id = parseInt(idStr, 10);
      const deposit = await db.getDepositById(env.DB, id);
      if (!deposit) {
        await ctx.answerCallbackQuery({ text: "Deposit record not found.", show_alert: true });
        return;
      }
      if (deposit.status !== "PENDING") {
        await ctx.answerCallbackQuery({
          text: `⚠️ මෙම තැන්පතු ඉල්ලීම දැනටමත් ${deposit.status} කර ඇත! (Already processed)`,
          show_alert: true,
        });
        try {
          const originalText = ctx.callbackQuery.message?.text || ctx.callbackQuery.message?.caption || "";
          const note = `\n\n━━━━━━━━━━━━━━\n⚠️ ALREADY PROCESSED (${deposit.status})`;
          if (ctx.callbackQuery.message?.photo) {
            await ctx.editMessageCaption({ caption: `${originalText}${note}` });
          } else {
            await ctx.editMessageText(`${originalText}${note}`);
          }
        } catch {}
        return;
      }

      const status = action === "approve" ? "APPROVED" : "REJECTED";
      const updated = await db.updateDepositStatus(env.DB, id, status, user.id);
      if (!updated) {
        await ctx.answerCallbackQuery({
          text: "⚠️ මෙම තැන්පතු ඉල්ලීම දැනටමත් වෙනත් Admin කෙනෙකු විසින් සකසා ඇත! (Already processed)",
          show_alert: true,
        });
        try {
          const originalText = ctx.callbackQuery.message?.text || ctx.callbackQuery.message?.caption || "";
          const note = `\n\n━━━━━━━━━━━━━━\n⚠️ ALREADY PROCESSED BY ANOTHER ADMIN`;
          if (ctx.callbackQuery.message?.photo) {
            await ctx.editMessageCaption({ caption: `${originalText}${note}` });
          } else {
            await ctx.editMessageText(`${originalText}${note}`);
          }
        } catch {}
        return;
      }

      const actionText = status === "APPROVED" ? "✅ APPROVED" : "❌ REJECTED";
      const adminSign = `@${escapeMarkdown(user.username || user.first_name || String(user.id))}`;
      const originalText = ctx.callbackQuery.message?.text || ctx.callbackQuery.message?.caption || "";
      const updatedText = `${originalText}\n\n━━━━━━━━━━━━━━\n${actionText} by ${adminSign}`;

      // Audit log deposit approval or rejection to Cloudflare R2
      logTransactionAudit(
        env,
        {
          category: "DEPOSIT",
          action: status as "APPROVED" | "REJECTED",
          transactionId: id,
          userId: deposit.user_id,
          username: deposit.username,
          playerId: deposit.player_id,
          amount: Number(deposit.amount),
          method: deposit.payment_method,
          status,
          performedBy: {
            adminId: user.id,
            adminUsername: user.username || user.first_name || String(user.id),
          },
          details: {
            previousStatus: deposit.status,
            r2Url: deposit.r2_url,
          },
        },
        ctx.waitUntil
      );

      // 🛡️ Permanent admin audit trail (durable, never auto-deleted unlike the 30-day R2 logs)
      ctx.waitUntil(
        db.logAdminAction(
          env.DB,
          user.id,
          user.username || user.first_name || String(user.id),
          `DEPOSIT_${status}`,
          "DEPOSIT",
          id,
          deposit.user_id,
          Number(deposit.amount),
          { playerId: deposit.player_id, method: deposit.payment_method }
        )
      );

      try {
        if (ctx.callbackQuery.message?.photo) {
          await ctx.editMessageCaption({ caption: updatedText });
        } else {
          await ctx.editMessageText(updatedText);
        }
      } catch {
        console.error("Failed to edit admin message: (details omitted)");
      }

      // 🔔 Direct Multi-Language Notification to User
      try {
        const targetUser = await db.getUser(env.DB, deposit.user_id);
        const userLang = (targetUser?.language as Language) || "si";
        const userDict = t(userLang);
        const colomboDate = new Date().toLocaleString("si-LK", { timeZone: "Asia/Colombo" });

        const safePlayerId = escapeCode(deposit.player_id);
        const userMsg =
          status === "APPROVED"
            ? userDict.notifyDepApproved(Number(deposit.amount), safePlayerId, deposit.id, colomboDate)
            : userDict.notifyDepRejected(Number(deposit.amount), safePlayerId, deposit.id, colomboDate);

        await ctx.api.sendMessage(deposit.user_id, userMsg, { parse_mode: "Markdown" });
      } catch {
        console.error("Failed to send notification to user (details omitted)");
      }

      await ctx.answerCallbackQuery({ text: `Deposit #${id} ${status}` });
      return;
    }

    // ========== Approve / Reject Withdrawal with Multi-Language Notification ==========
    if (data.startsWith("wd:")) {
      if (!adminIds.has(user.id)) {
        await ctx.answerCallbackQuery({ text: "Admin access required", show_alert: true });
        return;
      }
      const [, action, idStr] = data.split(":");
      const id = parseInt(idStr, 10);
      const withdrawal = await db.getWithdrawalById(env.DB, id);
      if (!withdrawal) {
        await ctx.answerCallbackQuery({ text: "Withdrawal record not found.", show_alert: true });
        return;
      }
      if (withdrawal.status !== "PENDING") {
        await ctx.answerCallbackQuery({
          text: `⚠️ මෙම මුදල් ලබාගැනීමේ ඉල්ලීම දැනටමත් ${withdrawal.status} කර ඇත! (Already processed)`,
          show_alert: true,
        });
        try {
          const originalText = ctx.callbackQuery.message?.text || ctx.callbackQuery.message?.caption || "";
          const note = `\n\n━━━━━━━━━━━━━━\n⚠️ ALREADY PROCESSED (${withdrawal.status})`;
          await ctx.editMessageText(`${originalText}${note}`);
        } catch {}
        return;
      }

      const status = action === "approve" ? "APPROVED" : "REJECTED";
      const updated = await db.updateWithdrawalStatus(env.DB, id, status, user.id);
      if (!updated) {
        await ctx.answerCallbackQuery({
          text: "⚠️ මෙම මුදල් ලබාගැනීමේ ඉල්ලීම දැනටමත් වෙනත් Admin කෙනෙකු විසින් සකසා ඇත! (Already processed)",
          show_alert: true,
        });
        try {
          const originalText = ctx.callbackQuery.message?.text || ctx.callbackQuery.message?.caption || "";
          const note = `\n\n━━━━━━━━━━━━━━\n⚠️ ALREADY PROCESSED BY ANOTHER ADMIN`;
          await ctx.editMessageText(`${originalText}${note}`);
        } catch {}
        return;
      }

      const actionText = status === "APPROVED" ? "✅ APPROVED" : "❌ REJECTED";
      const adminSign = `@${escapeMarkdown(user.username || user.first_name || String(user.id))}`;
      const originalText = ctx.callbackQuery.message?.text || ctx.callbackQuery.message?.caption || "";
      const updatedText = `${originalText}\n\n━━━━━━━━━━━━━━\n${actionText} by ${adminSign}`;

      // Audit log withdrawal approval or rejection to Cloudflare R2
      logTransactionAudit(
        env,
        {
          category: "WITHDRAWAL",
          action: status as "APPROVED" | "REJECTED",
          transactionId: id,
          userId: withdrawal.user_id,
          username: withdrawal.username,
          playerId: withdrawal.player_id,
          amount: Number(withdrawal.amount),
          method: withdrawal.payment_method,
          status,
          performedBy: {
            adminId: user.id,
            adminUsername: user.username || user.first_name || String(user.id),
          },
          details: {
            previousStatus: withdrawal.status,
            destinationAccount: withdrawal.destination_account,
          },
        },
        ctx.waitUntil
      );

      // 🛡️ Permanent admin audit trail (durable, never auto-deleted unlike the 30-day R2 logs)
      ctx.waitUntil(
        db.logAdminAction(
          env.DB,
          user.id,
          user.username || user.first_name || String(user.id),
          `WITHDRAWAL_${status}`,
          "WITHDRAWAL",
          id,
          withdrawal.user_id,
          Number(withdrawal.amount),
          { playerId: withdrawal.player_id, method: withdrawal.payment_method }
        )
      );

      try {
        await ctx.editMessageText(updatedText);
      } catch {
        console.error("Failed to edit admin message: (details omitted)");
      }

      // 🔔 Direct Multi-Language Notification to User
      try {
        const targetUser = await db.getUser(env.DB, withdrawal.user_id);
        const userLang = (targetUser?.language as Language) || "si";
        const userDict = t(userLang);
        const colomboDate = new Date().toLocaleString("si-LK", { timeZone: "Asia/Colombo" });

        const safePlayerId = escapeCode(withdrawal.player_id);
        const userMsg =
          status === "APPROVED"
            ? userDict.notifyWdApproved(Number(withdrawal.amount), safePlayerId, withdrawal.id, colomboDate)
            : userDict.notifyWdRejected(Number(withdrawal.amount), safePlayerId, withdrawal.id, colomboDate);

        await ctx.api.sendMessage(withdrawal.user_id, userMsg, { parse_mode: "Markdown" });
      } catch {
        console.error("Failed to send notification to user (details omitted)");
      }

      await ctx.answerCallbackQuery({ text: `Withdrawal #${id} ${status}` });
      return;
    }
  });

  // ========== General message handler (Multi-step forms & Automated FAQ) ==========
  bot.on("message", async (ctx) => {
    const user = ctx.from;
    if (!user) return;

    const state = await db.getUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    const dict = t(lang);

    const rawText = ctx.message.text?.trim() || "";
    const normalizedText = rawText.toLowerCase().replace(/^\//, "").replace(/@\w+$/, "").trim();

    // Cancel text check
    if (["cancel", "අවලංගු", "அவலங்கு", "ரத்து", "ரத்துசெய்"].includes(normalizedText)) {
      await db.clearUserState(env.DB, user.id);
      await ctx.reply(dict.cancelled, {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
      return;
    }

    // Telegram Menu button / command list often sends "Menu" or "Help" as plain text
    // (no leading slash). Route those explicitly so Menu never opens the FAQ.
    const menuAliases = new Set([
      "menu",
      "main",
      "mainmenu",
      "main menu",
      "මෙනු",
      "ප්‍රධාන මෙනුව",
      "முதன்மை மெனு",
      "மெனு",
    ]);
    const helpAliases = new Set([
      "help",
      "support",
      "faq",
      "සහාය",
      "උදව්",
      "உதவி",
    ]);
    if (menuAliases.has(normalizedText) || normalizedText === dict.mainMenuHeader.replace(/^[^\s]+\s/, "").trim().toLowerCase()) {
      await db.clearUserState(env.DB, user.id);
      await ctx.reply(dict.mainMenuHeader, {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
      return;
    }
    if (helpAliases.has(normalizedText)) {
      await db.clearUserState(env.DB, user.id);
      await showFaqMenu(ctx, lang, false);
      return;
    }

    // If user entered any slash command while in a state, clear the state
    if (state && ctx.message?.text?.trim().startsWith("/")) {
      await db.clearUserState(env.DB, user.id);
      await ctx.reply(dict.cancelled, {
        reply_markup: mainMenu(user.id, adminIds, lang),
      });
      return;
    }

    // Automated Response & FAQ intent matching for non-form messages
    if (!state) {
      // If user sends a photo when no state is active, treat it as a deposit receipt confirmation!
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

      const msgText = ctx.message?.text?.trim().toLowerCase() || "";
      if (!msgText) return;

      // If an unrecognized slash command reaches here, reply with a helpful prompt and main menu
      if (msgText.startsWith("/")) {
        await ctx.reply(dict.unknownCommand || "❓ නොදන්නා විධානයකි. කරුණාකර /menu භාවිත කරන්න.", {
          reply_markup: mainMenu(user.id, adminIds, lang),
        });
        return;
      }

      const { min, max } = getTransactionLimits(env);
      const promo = escapeCode(env.XBET_PROMO_CODE?.trim() || "");
      const link = env.XBET_LINK?.trim() || "";

      // 1. Question about 1XBet Registration
      if (
        msgText.includes("register") ||
        msgText.includes("registration") ||
        msgText.includes("signup") ||
        msgText.includes("sign up") ||
        msgText.includes("account") ||
        msgText.includes("acc") ||
        msgText.includes("ලියාපදිංචි") ||
        msgText.includes("රෙජිස්ටර්") ||
        msgText.includes("පොතක්") ||
        msgText.includes("ගිණුමක්") ||
        msgText.includes("பதிவு")
      ) {
        const kb = new InlineKeyboard();
        if (link && link.startsWith("http")) {
          kb.url(dict.btnRegisterNow, link).row();
        }
        kb.text(dict.faqBtnMore, "faq_menu").text(dict.btnBack, "back");
        await ctx.reply(dict.faqAnsRegister(promo), {
          parse_mode: "Markdown",
          reply_markup: kb,
          link_preview_options: { is_disabled: true },
        });
        return;
      }

      // 2. Question about Minimum / Maximum deposit / limits
      if (
        msgText.includes("minimum") ||
        msgText.includes("min") ||
        msgText.includes("maximum") ||
        msgText.includes("max") ||
        msgText.includes("limit") ||
        msgText.includes("limits") ||
        msgText.includes("අඩුම") ||
        msgText.includes("වැඩිම") ||
        msgText.includes("කීයද") ||
        msgText.includes("ගාන") ||
        msgText.includes("ගාණ") ||
        msgText.includes("සීමා") ||
        msgText.includes("ප්‍රමාණය") ||
        msgText.includes("குறைந்தபட்ச") ||
        msgText.includes("அதிகபட்ச")
      ) {
        const kb = new InlineKeyboard()
          .text(dict.btnDeposit, "deposit")
          .text(dict.btnWithdraw, "withdraw")
          .row()
          .text(dict.faqBtnMore, "faq_menu")
          .text(dict.btnBack, "back");
        await ctx.reply(dict.faqAnsLimits(min, max), {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
        return;
      }

      // 3. Question about Cash Deposit
      if (
        msgText.includes("deposit") ||
        msgText.includes("තැන්පතු") ||
        msgText.includes("තැන්පත්") ||
        msgText.includes("සල්ලි දාන්") ||
        msgText.includes("දාන්නෙ") ||
        msgText.includes("දාන්නේ") ||
        msgText.includes("ඩිපොසිට්") ||
        msgText.includes("வைப்பு")
      ) {
        const kb = new InlineKeyboard()
          .text(dict.btnDeposit, "deposit")
          .row()
          .text(dict.faqBtnMore, "faq_menu")
          .text(dict.btnBack, "back");
        await ctx.reply(dict.faqAnsDeposit(min, max), {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
        return;
      }

      // 4. Question about Cash Withdrawal
      if (
        msgText.includes("withdraw") ||
        msgText.includes("විත්ඩ්‍රෝ") ||
        msgText.includes("ලබාගන්න") ||
        msgText.includes("සල්ලි ගන්න") ||
        msgText.includes("ගන්නේ") ||
        msgText.includes("ගන්නෙ") ||
        msgText.includes("பணம் எடுக்க")
      ) {
        const kb = new InlineKeyboard()
          .text(dict.btnWithdraw, "withdraw")
          .row()
          .text(dict.faqBtnMore, "faq_menu")
          .text(dict.btnBack, "back");
        await ctx.reply(dict.faqAnsWithdraw(), {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
        return;
      }

      // 5. Question about Player ID
      if (
        msgText.includes("player id") ||
        msgText.includes("playerid") ||
        msgText.includes("user id") ||
        msgText.includes("userid") ||
        msgText.includes("id එක") ||
        msgText.includes("අංකය") ||
        msgText.includes("මගේ id") ||
        msgText.includes("ஐடி")
      ) {
        const kb = new InlineKeyboard()
          .text(dict.faqBtnMore, "faq_menu")
          .text(dict.btnBack, "back");
        await ctx.reply(dict.faqAnsPlayerId(), {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
        return;
      }

      // 6. Question about Processing time
      if (
        msgText.includes("time") ||
        msgText.includes("කාලය") ||
        msgText.includes("වෙලාව") ||
        msgText.includes("පරක්කු") ||
        msgText.includes("duration") ||
        msgText.includes("minutes") ||
        msgText.includes("hours") ||
        msgText.includes("කොච්චර වෙලා") ||
        msgText.includes("நேரம்")
      ) {
        const kb = new InlineKeyboard()
          .text(dict.faqBtnMore, "faq_menu")
          .text(dict.btnBack, "back");
        await ctx.reply(dict.faqAnsProcessingTime(), {
          parse_mode: "Markdown",
          reply_markup: kb,
        });
        return;
      }

      // 7. General inquiry or greeting -> show Automated FAQ & Support Menu
      await showFaqMenu(ctx, lang, false);
      return;
    }

    if (state.state === "await_channel_post" && ctx.message.text) {
      if (!adminIds.has(user.id)) return;
      const channelTarget = (env.CHANNEL_USERNAME || "").trim();
      const channelPost = ctx.message.text.trim();
      await db.clearUserState(env.DB, user.id);
      if (!channelPost) {
        await ctx.reply("⚠️ හිස් post එකක් Official Channel එකට යැවිය නොහැක.", {
          reply_markup: mainMenu(user.id, adminIds, lang),
        });
        return;
      }

      try {
        const posted = await ctx.api.sendMessage(channelTarget, channelPost, {
          link_preview_options: { is_disabled: true },
        });
        await ctx.reply(
          `✅ Official Channel post එක සාර්ථකව යවන ලදී.\n\n🆔 Message ID: ${posted.message_id}`,
          { reply_markup: mainMenu(user.id, adminIds, lang) }
        );
      } catch (err: any) {
        console.error("[Official Channel Post] Failed: (details omitted)");
        await ctx.reply(
          `❌ Official Channel post එක යැවීමට නොහැකි විය.\n\n${err?.description || err?.message || "Telegram API error"}`,
          { reply_markup: mainMenu(user.id, adminIds, lang) }
        );
      }
      return;
    }

    // Broadcast handling with chunked batching & Telegram Rate-Limiting & 429 Backoff protection
    if (state.state === "await_broadcast" && ctx.message.text) {
      if (!adminIds.has(user.id)) return;
      const totalUsers = await db.getTotalUserCount(env.DB);
      if (totalUsers === 0) {
        await db.clearUserState(env.DB, user.id);
        await ctx.reply("ℹ️ Broadcast යැවීමට ලියාපදිංචි පරිශීලකයින් නොමැත.", {
          reply_markup: mainMenu(user.id, adminIds, lang),
        });
        return;
      }

      await ctx.reply(
        `📢 *Broadcast ආරම්භ විය (Started)*\n\n` +
        `👥 මුළු සාමාජිකයින්: *${totalUsers}*\n` +
        `⏳ Telegram Rate Limit (25 msg/s) ආරක්ෂාව සමඟ යවමින් පවතී...`,
        { parse_mode: "Markdown" }
      );

      const broadcastText = `📢 *Announcement:*\n\n${escapeMarkdown(ctx.message.text)}`;
      const adminChatId = ctx.chat.id;
      const api = ctx.api;

      // Cloudflare Workers abort a request handler that runs too long, and
      // Telegram re-delivers the update - which would send the broadcast twice.
      // So the send loop runs as a background task via waitUntil().
      const broadcastTask = (async () => {
        let success = 0;
        let blocked = 0;
        let failed = 0;
        const batchSize = 250;
        let offset = 0;

        while (true) {
          const userIds = await db.getUserIdsPaged(env.DB, batchSize, offset);
          if (!userIds || userIds.length === 0) break;

          for (const uid of userIds) {
            let sent = false;
            let retries = 0;
            while (!sent && retries < 3) {
              try {
                await api.sendMessage(uid, broadcastText, { parse_mode: "Markdown" });
                success++;
                sent = true;
              } catch (err: any) {
                if (err?.error_code === 429) {
                  const retryAfter = (err.parameters?.retry_after || 1) * 1000;
                  await new Promise((resolve) => setTimeout(resolve, retryAfter + 100));
                  retries++;
                } else if (err?.error_code === 403 || err?.description?.includes("blocked")) {
                  blocked++;
                  sent = true;
                } else {
                  failed++;
                  sent = true;
                }
              }
            }
            // Stay within Telegram's ~30 msg/s ceiling.
            await new Promise((resolve) => setTimeout(resolve, 40));
          }

          offset += userIds.length;
          if (userIds.length < batchSize) break;
        }

        await api.sendMessage(
          adminChatId,
          `✅ *Broadcast සාර්ථකව අවසන් විය (Finished):*\n\n` +
            `• 📩 සාර්ථකව ලැබුණු ගණන (Delivered): *${success}*\n` +
            `• 🚫 Bot Block කළ ගණන (Blocked): *${blocked}*\n` +
            `• ⚠️ අසාර්ථක වූ ගණන (Failed): *${failed}*\n` +
            `• 👥 මුළු පරිශීලකයින් (Total): *${totalUsers}*`,
          { parse_mode: "Markdown", reply_markup: mainMenu(user.id, adminIds, lang) }
        );
      })();

      await db.clearUserState(env.DB, user.id);
      ctx.waitUntil(broadcastTask);
      return;
    }

    // ===== Deposit Flow & Confirm Deposit Flow =====
    // Step 1: Deposit Photo Validation
    if (state.state === "deposit_photo" || state.state === "confirm_deposit_photo") {
      if (!ctx.message.photo || ctx.message.photo.length === 0) {
        await ctx.reply(dict.invalidPhoto, {
          parse_mode: "Markdown",
          reply_markup: cancelKeyboard(lang),
        });
        return;
      }
      const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;

      let r2Meta: R2FileMetadata | null = null;
      if (state.state === "confirm_deposit_photo") {
        // Upload screenshot to R2 and send notification to ADMIN_CHANNEL_ID
        r2Meta = await backupReceiptToR2(env, env.BOT_TOKEN, fileId, `conf_${user.id}_${Date.now()}`);
        if (r2Meta) {
          const methodName = getMethodDisplayName(state.data?.method, lang);
          await notifyR2ScreenshotUploadToAdminChannel(ctx, user, r2Meta, {
            photoFileId: fileId,
            methodName,
          });
        }
      }

      const nextState =
        state.state === "confirm_deposit_photo"
          ? "confirm_deposit_player_id"
          : "deposit_player_id";
      await db.setUserState(env.DB, user.id, nextState, {
        ...state.data,
        photo: fileId,
        ...(r2Meta ? { r2Meta, r2Url: r2Meta.r2Url } : {}),
      });
      await ctx.reply(dict.photoReceived, {
        parse_mode: "Markdown",
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    // Step 2: Deposit Player ID Validation
    if (
      (state.state === "deposit_player_id" || state.state === "confirm_deposit_player_id") &&
      ctx.message.text
    ) {
      const playerId = ctx.message.text.trim();
      if (!/^\d{6,20}$/.test(playerId) || /^0+$/.test(playerId)) {
        await ctx.reply(dict.invalidPlayerId, {
          parse_mode: "Markdown",
          reply_markup: cancelKeyboard(lang),
        });
        return;
      }
      const nextState =
        state.state === "confirm_deposit_player_id"
          ? "confirm_deposit_amount"
          : "deposit_amount";
      await db.setUserState(env.DB, user.id, nextState, { ...state.data, playerId });
      const { min, max } = getTransactionLimits(env);
      await ctx.reply(dict.depositStepAmount(playerId, min, max), {
        parse_mode: "Markdown",
        reply_markup: quickAmountKeyboard("dep_amt", lang, min, max),
      });
      return;
    }

    // Step 3: Deposit Amount Validation
    if (
      (state.state === "deposit_amount" || state.state === "confirm_deposit_amount") &&
      ctx.message.text
    ) {
      const { min, max } = getTransactionLimits(env);
      const validation = validateTransactionAmount(ctx.message.text, min, max);

      if (!validation.valid) {
        if (validation.error === "BELOW_MIN") {
          await ctx.reply(dict.amountBelowMin(min), {
            parse_mode: "Markdown",
            reply_markup: cancelKeyboard(lang),
          });
        } else if (validation.error === "ABOVE_MAX") {
          await ctx.reply(dict.amountAboveMax(max), {
            parse_mode: "Markdown",
            reply_markup: cancelKeyboard(lang),
          });
        } else {
          await ctx.reply(dict.invalidAmount, {
            parse_mode: "Markdown",
            reply_markup: cancelKeyboard(lang),
          });
        }
        return;
      }

      const amount = validation.amount;
      await handleDepositExecution(ctx, user, state.data, amount, lang);
      return;
    }

    // ===== Withdraw Flow =====
    // Step 1: Destination Account / Wallet Details
    if (state.state === "withdraw_details" && ctx.message.text) {
      const destinationAccount = ctx.message.text.trim();
      if (!destinationAccount || destinationAccount.length < 4) {
        await ctx.reply(dict.invalidAccountDetails, {
          parse_mode: "Markdown",
          reply_markup: cancelKeyboard(lang),
        });
        return;
      }
      await db.setUserState(env.DB, user.id, "withdraw_player_id", {
        ...state.data,
        destinationAccount,
      });
      await ctx.reply(dict.withdrawStepPlayerId(destinationAccount), {
        parse_mode: "Markdown",
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    // Step 2: Withdraw Player ID Validation
    if (state.state === "withdraw_player_id" && ctx.message.text) {
      const playerId = ctx.message.text.trim();
      if (!/^\d{6,20}$/.test(playerId) || /^0+$/.test(playerId)) {
        await ctx.reply(dict.invalidPlayerId, {
          parse_mode: "Markdown",
          reply_markup: cancelKeyboard(lang),
        });
        return;
      }
      await db.setUserState(env.DB, user.id, "withdraw_amount", {
        ...state.data,
        playerId,
      });
      const { min, max } = getTransactionLimits(env);
      await ctx.reply(dict.withdrawStepAmount(playerId, min, max), {
        parse_mode: "Markdown",
        reply_markup: quickAmountKeyboard("wd_amt", lang, min, max),
      });
      return;
    }

    // Step 3: Withdraw Amount Validation
    if (state.state === "withdraw_amount" && ctx.message.text) {
      const { min, max } = getTransactionLimits(env);
      const validation = validateTransactionAmount(ctx.message.text, min, max);

      if (!validation.valid) {
        if (validation.error === "BELOW_MIN") {
          await ctx.reply(dict.amountBelowMin(min), {
            parse_mode: "Markdown",
            reply_markup: cancelKeyboard(lang),
          });
        } else if (validation.error === "ABOVE_MAX") {
          await ctx.reply(dict.amountAboveMax(max), {
            parse_mode: "Markdown",
            reply_markup: cancelKeyboard(lang),
          });
        } else {
          await ctx.reply(dict.invalidAmount, {
            parse_mode: "Markdown",
            reply_markup: cancelKeyboard(lang),
          });
        }
        return;
      }

      const amount = validation.amount;

      await db.setUserState(env.DB, user.id, "withdraw_code", { ...state.data, amount });
      await ctx.reply(dict.withdrawStepCode(amount), {
        parse_mode: "Markdown",
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    // Step 4: Withdraw Security Code Validation
    if (state.state === "withdraw_code" && ctx.message.text) {
      const code = ctx.message.text.trim();
      if (!code || code.length < 3 || code.length > 100) {
        await ctx.reply(dict.invalidSecurityCode, {
          parse_mode: "Markdown",
          reply_markup: cancelKeyboard(lang),
        });
        return;
      }

      await handleWithdrawalExecution(ctx, user, state.data, code, lang);
      return;
    }
  });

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
      console.error("[Telegram GrammyError] Update (details omitted)");
    } else if (error instanceof HttpError) {
      console.error("[Telegram HttpError] Update (details omitted)");
    } else {
      console.error("[Bot Unhandled Error] Update (details omitted)");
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
        // The fallback must never leak legacy payment or registration buttons to
        // a neutral customer, including errors before the context was attached.
        if (neutralBrandingEnabled(executionContextStorage.getStore()?.env ?? ctx.env ?? env) && !adminIds.has(userId)) {
          if (ctx.chat.type === "private") {
            const reply = neutralBotReply(ctx.from?.language_code);
            await ctx.reply(reply.text, { reply_markup: reply.keyboard });
          }
          return;
        }
        let lang: Language = "si";
        try {
          lang = await getUserLang(env.DB, userId);
        } catch {}
        const dict = t(lang);

        await ctx.reply(dict.genericError, {
          parse_mode: "Markdown",
          reply_markup: mainMenu(userId, adminIds, lang),
        });
      }
    } catch {
      console.error("[Bot Error Handler] Failed to dispatch user-friendly error response: (details omitted)");
    }
  });

  return bot;
}

function mainMenu(userId: number, adminIds: Set<number>, lang: Language = "si") {
  const dict = t(lang);
  // Clean, focused main menu — only primary actions
  const kb = new InlineKeyboard()
    .text(dict.btnDeposit, "deposit")
    .text(dict.btnWithdraw, "withdraw")
    .row()
    .text(dict.btnConfirmDeposit, "confirm_deposit")
    .text(dict.btnHistory, "history")
    .row()
    .text(dict.btnFreeTips, "view_free_tips")
    .text(dict.btnRegistration, "xbet")
    .row()
    .text(dict.btnReferral, "referral")
    .text(dict.btnLanguage, "choose_lang")
    .row()
    .text(dict.btnHelp, "help")
    .row()
    .text(dict.btnDashboard, "user_dashboard")
    .text(dict.btnMyId, "id_info");

  if (mainMenuChannelUrl.startsWith("http")) {
    kb.row().url(dict.btnOfficialChannel, mainMenuChannelUrl);
  }

  if (adminIds.has(userId)) {
    kb.row().text(dict.btnAdminPanel, "admin_panel");
  }
  return kb;
}

function formatAdminStats(stats: SystemStats): string {
  const netApprovedVolume = stats.approvedDepositsVolume - stats.approvedWithdrawalsVolume;
  return (
    `📊 *XBET ADMIN ANALYTICS & REPORTS*\n` +
    `━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `👥 *පරිශීලක සංඛ්‍යාලේඛන (Users):*\n` +
    `• මුළු සාමාජිකයින් (Total Users): *${stats.totalUsers.toLocaleString()}*\n` +
    `• අද ලියාපදිංචි වූවන් (Today's New): *${stats.todayUsers.toLocaleString()}*\n\n` +
    `💰 *තැන්පතු වාර්තාව (Deposits):*\n` +
    `• අනුමත මුළු මුදල (Approved Volume): *LKR ${stats.approvedDepositsVolume.toLocaleString()}*\n` +
    `• අනුමත ගණන (Approved Count): *${stats.approvedDepositsCount.toLocaleString()}*\n` +
    `• අද අනුමත මුදල (Today's Volume): *LKR ${stats.todayDepositsVolume.toLocaleString()}*\n` +
    `• පොරොත්තු ඉල්ලීම් (Pending): *${stats.pendingDeposits.toLocaleString()}*\n` +
    `• ප්‍රතික්ෂේප වූ ගණන (Rejected): *${stats.rejectedDepositsCount.toLocaleString()}*\n\n` +
    `💸 *මුදල් ලබාගැනීම් (Withdrawals):*\n` +
    `• අනුමත මුළු මුදල (Approved Volume): *LKR ${stats.approvedWithdrawalsVolume.toLocaleString()}*\n` +
    `• අනුමත ගණන (Approved Count): *${stats.approvedWithdrawalsCount.toLocaleString()}*\n` +
    `• අද ගෙවූ මුදල (Today's Volume): *LKR ${stats.todayWithdrawalsVolume.toLocaleString()}*\n` +
    `• පොරොත්තු ඉල්ලීම් (Pending): *${stats.pendingWithdrawals.toLocaleString()}*\n` +
    `• ප්‍රතික්ෂේප වූ ගණන (Rejected): *${stats.rejectedWithdrawalsCount.toLocaleString()}*\n\n` +
    `📈 *ශුද්ධ ලැබීම (Net Cash Flow):*\n` +
    `• *LKR ${netApprovedVolume >= 0 ? "+" : ""}${netApprovedVolume.toLocaleString()}*\n` +
    `━━━━━━━━━━━━━━━━━━━━━━\n` +
    `_📅 උත්පාදනය කළ වේලාව: ${new Date().toLocaleString("si-LK", { timeZone: "Asia/Colombo" })}_`
  );
}

async function renderReferralDashboard(ctx: MyContext, userId: number, editMessage = false) {
  let botUsername = "fastxbetcash_bot";
  try {
    const me = await ctx.api.getMe();
    if (me.username) botUsername = me.username;
  } catch {
    console.error("Failed to get bot info (details omitted)");
  }

  const lang = await getUserLang(ctx.env.DB, userId);
  const refLink = `https://t.me/${botUsername}?start=ref${userId}`;
  const summary = await db.getUserReferralSummary(ctx.env.DB, userId);
  const referrals = await db.getUserReferrals(ctx.env.DB, userId);

  let friendsList: string;
  if (referrals.length === 0) {
    friendsList = lang === "en"
      ? "_No friends have joined via your link yet._"
      : lang === "ta"
      ? "_உங்கள் இணைப்பு மூலம் இதுவரை எந்த நண்பரும் இணையவில்லை._"
      : "_තවමත් කිසිදු යහළුවෙකු ඔබගේ link එකෙන් සම්බන්ධ වී නොමැත._";
  } else {
    friendsList = referrals
      .slice(0, 10)
      .map((r, i) => {
        const safeName = escapeMarkdown(r.first_name || r.username || `User ${r.referred_id}`);
        const handle = r.username ? ` (@${escapeMarkdown(r.username)})` : "";
        const status =
          r.total_deposited > 0
            ? `✅ Active (LKR ${Number(r.total_deposited).toLocaleString()})`
            : `⏳ Registered`;
        const date = r.created_at ? r.created_at.slice(0, 10) : "";
        return `${i + 1}. *${safeName}*${handle}\n   └ ${status} • \`${date}\``;
      })
      .join("\n");
  }

  const shareText = encodeURIComponent(
    `1XBet Cashier Bot හරහා ක්ෂණිකව Deposit & Withdrawal කරන්න! මෙතැනින් එක්වන්න:\n${refLink}`
  );
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(refLink)}&text=${shareText}`;

  const text =
    `🔄 *REFERRAL DASHBOARD*\n` +
    `━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `🔗 *Referral Link:*\n` +
    `\`${refLink}\`\n\n` +
    `📊 *Live Stats:*\n` +
    `• Total Referrals: *${summary.totalReferrals.toLocaleString()}*\n` +
    `• Active Depositors: *${summary.activeReferrals.toLocaleString()}*\n` +
    `• Referral Deposit Volume: *LKR ${summary.totalVolume.toLocaleString()}*\n\n` +
    `👥 *Recent Referrals:*\n` +
    `${friendsList}\n` +
    `━━━━━━━━━━━━━━━━━━━━━━\n` +
    `_Share this link via Telegram or social media!_`;

  const kb = new InlineKeyboard()
    .url("📤 Share on Telegram", shareUrl)
    .row()
    .text("🔄 Refresh", "ref_refresh")
    .text("⬅️ Back to Menu", "back");

  if (editMessage) {
    try {
      await ctx.editMessageText(text, { parse_mode: "Markdown", reply_markup: kb });
      return;
    } catch {}
  }
  await ctx.reply(text, { parse_mode: "Markdown", reply_markup: kb });
}
