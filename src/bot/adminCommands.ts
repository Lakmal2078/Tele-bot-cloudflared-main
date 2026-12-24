import { InlineKeyboard } from "grammy";
import * as db from "../db";
import { cleanupOldR2Logs } from "../logCleanup";
import type { SystemStats } from "../types";
import { escapeMarkdown } from "../utils";
import { BotRuntime, getUserLang, MyContext } from "./context";
import { renderReferralDashboard } from "./referrals";

export function formatAdminStats(stats: SystemStats): string {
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

export async function renderAdminPanel(ctx: MyContext, _userId: number, isEdit = false) {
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
  const text = "🧑‍💼 *ADMIN CONTROL PANEL*";
  if (isEdit) {
    await ctx.editMessageText(text, { parse_mode: "Markdown", reply_markup: kb });
  } else {
    await ctx.reply(text, { parse_mode: "Markdown", reply_markup: kb });
  }
}

export function registerAdminCommands(runtime: BotRuntime) {
  const { bot, env, adminIds, mainMenu } = runtime;

  // ========== /admin and /panel commands ==========
  bot.command(["admin", "panel"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    if (!adminIds.has(user.id)) {
      await ctx.reply("🔒 මෙම විධානය භාවිත කළ හැක්කේ Bot Admin වරුන්ට පමණි (Admin access required).", {
        reply_markup: mainMenu(user.id, lang),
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
        reply_markup: mainMenu(user.id, lang),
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
        reply_markup: mainMenu(user.id, lang),
      });
      return;
    }

    await ctx.reply("⏳ Cleaning up Cloudflare R2 audit & error logs older than 30 days...");
    const result = await cleanupOldR2Logs(env, 30);
    const kb = new InlineKeyboard()
      .text("🔄 Run Again", "admin_clean_logs")
      .text("🧑‍💼 Admin Panel", "admin_panel");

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
  });

  // ========== /auditlog command (Admin Only) — permanent admin action trail ==========
  bot.command(["auditlog", "auditlogs"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    const lang = await getUserLang(env.DB, user.id);
    if (!adminIds.has(user.id)) {
      await ctx.reply("🔒 මෙම විධානය භාවිත කළ හැක්කේ Bot Admin වරුන්ට පමණි (Admin access required).", {
        reply_markup: mainMenu(user.id, lang),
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
      reply_markup: mainMenu(user.id, lang),
    });
  });

  // ========== /myreferrals command (User Referral Dashboard) ==========
  bot.command(["myreferrals", "referrals"], async (ctx) => {
    const user = ctx.from;
    if (!user) return;
    await db.clearUserState(env.DB, user.id);
    await renderReferralDashboard(ctx, user.id, false);
  });
}
