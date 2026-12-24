import { InlineKeyboard } from "grammy";
import * as db from "../db";
import { t } from "../i18n";
import { backupReceiptToR2, R2FileMetadata } from "../r2";
import { escapeCode, escapeMarkdown, getTransactionLimits, validateTransactionAmount } from "../utils";
import { BotRuntime, getUserLang } from "./context";
import { cancelKeyboard, quickAmountKeyboard } from "./keyboards";
import { getMethodDisplayName } from "./payments";
import type { Transactions } from "./transactions";

import type { FaqMenu } from "./faq";

export function registerMessages(runtime: BotRuntime, transactions: Transactions, showFaqMenu: FaqMenu) {
  const { bot, env, adminIds, mainMenu } = runtime;

  const { notifyR2ScreenshotUploadToAdminChannel, handleDepositExecution, handleWithdrawalExecution } = transactions;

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
        reply_markup: mainMenu(user.id, lang),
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
        reply_markup: mainMenu(user.id, lang),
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
        reply_markup: mainMenu(user.id, lang),
      });
      return;
    }

    // Automated Response & FAQ intent matching for non-form messages
    if (!state) {
      // If user sends a photo when no state is active, treat it as a deposit receipt confirmation
      // only when cashier is explicitly enabled.
      if (ctx.message?.photo && ctx.message.photo.length > 0) {
        const cashierEnabled = (ctx.env?.CASHIER_ENABLED ?? env.CASHIER_ENABLED)?.trim().toLowerCase() === "true";
        if (!cashierEnabled) {
          const disabledMsg = lang === "en"
            ? "Cashier functions are temporarily unavailable."
            : lang === "ta"
              ? "பணம் செலுத்தும் சேவை தற்காலிகமாக கிடைக்கவில்லை."
              : "මුදල් තැන්පතු සහ ලබාගැනීම තාවකාලිකව අක්‍රියයි.";
          await ctx.reply(disabledMsg);
          return;
        }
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
          reply_markup: mainMenu(user.id, lang),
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
          reply_markup: mainMenu(user.id, lang),
        });
        return;
      }

      try {
        const posted = await ctx.api.sendMessage(channelTarget, channelPost, {
          link_preview_options: { is_disabled: true },
        });
        await ctx.reply(
          `✅ Official Channel post එක සාර්ථකව යවන ලදී.\n\n🆔 Message ID: ${posted.message_id}`,
          { reply_markup: mainMenu(user.id, lang) }
        );
      } catch (err: any) {
        console.error("[Official Channel Post] Failed:", err);
        await ctx.reply(
          `❌ Official Channel post එක යැවීමට නොහැකි විය.\n\n${err?.description || err?.message || "Telegram API error"}`,
          { reply_markup: mainMenu(user.id, lang) }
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
          reply_markup: mainMenu(user.id, lang),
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
          { parse_mode: "Markdown", reply_markup: mainMenu(user.id, lang) }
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
}
