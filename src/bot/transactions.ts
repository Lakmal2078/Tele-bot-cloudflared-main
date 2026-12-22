import { InlineKeyboard } from "grammy";
import * as cashier from "../cashier";
import * as db from "../db";
import * as fraud from "../fraud";
import { Language, t } from "../i18n";
import { logBotError } from "../logger";
import { R2FileMetadata } from "../r2";
import { escapeCode, escapeMarkdown, formatBytes } from "../utils";
import { BotRuntime, MyContext } from "./context";
import { getMethodDisplayName } from "./payments";

export type Transactions = ReturnType<typeof createTransactions>;

export function createTransactions(runtime: BotRuntime) {
  const { env, adminIds, mainMenu } = runtime;

  // A numeric chat ID can also point at a public channel. Verify privacy
  // before each delivery and skip the channel if Telegram cannot confirm it.
  async function privateAdminChannel(ctx: MyContext): Promise<number | undefined> {
    const target = env.ADMIN_CHANNEL_ID?.trim().replace(/^id:\s*/i, "").trim();
    if (!target) return;
    try {
      const chat = await ctx.api.getChat(target);
      if (chat.type === "group") return chat.id;
      if ((chat.type === "channel" || chat.type === "supergroup") &&
          !chat.username && !chat.active_usernames?.length) return chat.id;
      console.warn("[Admin Channel] Skipping non-private transaction destination.");
    } catch {
      console.warn("[Admin Channel] Could not verify transaction destination.");
    }
  }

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
    const adminChannel = await privateAdminChannel(ctx);
    if (!adminChannel) return;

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
    } catch {
      console.warn("Receipt notification failed.");
      if (extra?.photoFileId) {
        try {
          await ctx.api.sendMessage(adminChannel, notificationText, {
            parse_mode: "Markdown",
            reply_markup: linkKb,
          });
        } catch {
          console.error("Receipt notification retry failed.");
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

    // Individual admin notifications below do not depend on the channel.
    const adminChannel = await privateAdminChannel(ctx);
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
      } catch {
        console.warn("Deposit notification failed.");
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
        reply_markup: mainMenu(user.id, lang),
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
            reply_markup: mainMenu(user.id, lang),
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
            reply_markup: mainMenu(user.id, lang),
          }
        );
      }
    } catch {
      console.error("Deposit submission failed.");
      logBotError(
        env,
        {
          source: "DepositSubmission",
          message: "Transaction submission failed.",
        },
        ctx.waitUntil
      );
      await ctx.reply(dict.genericError, {
        reply_markup: mainMenu(user.id, lang),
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
        reply_markup: mainMenu(user.id, lang),
      });
      return;
    }

    try {
      const pepper = (env.SECURITY_CODE_PEPPER || "").trim();
      if (!pepper || pepper.length < 16) {
        console.error("[Withdrawal] SECURITY_CODE_PEPPER is missing or too short");
        await ctx.reply("Service configuration error. Please try again later.", {
          reply_markup: mainMenu(user.id, lang),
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

      const adminChannel = await privateAdminChannel(ctx);
      if (adminChannel) {
        try {
          await ctx.api.sendMessage(adminChannel, alert, {
            parse_mode: "Markdown",
            reply_markup: adminKb,
          });
        } catch {
          console.error("Withdrawal channel notification failed.");
        }
      }

      for (const adminId of adminIds) {
        try {
          await ctx.api.sendMessage(adminId, alert, {
            parse_mode: "Markdown",
            reply_markup: adminKb,
          });
        } catch {
          console.error("Withdrawal admin notification failed.");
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
          reply_markup: mainMenu(user.id, lang),
        }
      );
    } catch {
      console.error("Withdrawal submission failed.");
      logBotError(
        env,
        {
          source: "WithdrawalSubmission",
          message: "Transaction submission failed.",
        },
        ctx.waitUntil
      );
      await ctx.reply(dict.genericError, {
        reply_markup: mainMenu(user.id, lang),
      });
    }
  }

  return { notifyR2ScreenshotUploadToAdminChannel, handleDepositExecution, handleWithdrawalExecution };
}
