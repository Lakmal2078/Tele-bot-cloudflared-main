import { InlineKeyboard } from "grammy";
import * as db from "../db";
import { Language, t } from "../i18n";
import { cleanupOldR2Logs } from "../logCleanup";
import { logTransactionAudit } from "../logger";
import { escapeCode, escapeMarkdown } from "../utils";
import { formatAdminStats } from "./adminCommands";
import type { BotRuntime, CallbackInput } from "./context";
import { cancelKeyboard } from "./keyboards";

export function createAdminCallbacks(runtime: BotRuntime) {
  const { env, adminIds } = runtime;

  return async ({ ctx, lang }: CallbackInput) => {
    const data = ctx.callbackQuery.data;
    const user = ctx.from;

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
        .text("🧹 Cleanup R2 Logs (>30d)", "admin_clean_logs")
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
      await ctx.reply("⏳ Cleaning up Cloudflare R2 logs older than 30 days...");
      const result = await cleanupOldR2Logs(env, 30);
      const kb = new InlineKeyboard()
        .text("🔄 Run Again", "admin_clean_logs")
        .row()
        .text("⬅️ Back to Admin Panel", "admin_panel");

      const report = [
        "🧹 *CLOUDFLARE R2 LOG RETENTION CLEANUP*",
        "━━━━━━━━━━━━━━━━━━━━━━━━━",
        `*Status:* ${result.success ? "✅ Success" : "⚠️ Notice"}`,
        `*Retention Period:* > ${result.retentionDays} Days`,
        `*Cutoff Date:* \`${result.cutoffDate.split("T")[0]}\``,
        `*Logs Scanned:* ${result.totalScanned}`,
        `*Logs Deleted:* ${result.totalDeleted}`,
        `*Storage Freed:* ${(result.bytesFreed / 1024).toFixed(2)} KB`,
        `*Duration:* ${result.durationMs} ms`,
        "━━━━━━━━━━━━━━━━━━━━━━━━━",
        result.errors.length > 0
          ? `⚠️ *Details:* ${result.errors[0]}`
          : "💾 R2 storage optimized & old logs removed successfully!",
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
      const updated = await db.updateDepositStatus(env.DB, id, status);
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
      } catch (e) {
        console.error("Failed to edit admin message:", e);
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
      } catch (notifErr) {
        console.error(`Failed to send notification to user ${deposit.user_id}:`, notifErr);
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
      const updated = await db.updateWithdrawalStatus(env.DB, id, status);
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
      } catch (e) {
        console.error("Failed to edit admin message:", e);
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
      } catch (notifErr) {
        console.error(`Failed to send notification to user ${withdrawal.user_id}:`, notifErr);
      }

      await ctx.answerCallbackQuery({ text: `Withdrawal #${id} ${status}` });
      return;
    }
  };
}
