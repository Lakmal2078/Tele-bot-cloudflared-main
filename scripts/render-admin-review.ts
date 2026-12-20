// Offline design preview, not a server. No environment secrets or real data.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { staticPreview } from "./static-preview";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { renderAdminPage, renderAdminLoginPage } from "../src/adminPage";
import { createMockD1 } from "../tests/helpers/mockD1";
import type { Env, SystemStats, DailyTrendItem } from "../src/types";

const output = process.argv[2] ?? mkdtempSync(join(tmpdir(), "fastcash-internal-preview-"));
const env = {
  DB: createMockD1(),
  BOT_TOKEN: "dummy",
  ADMIN_IDS: "0",
  WEBHOOK_SECRET: "dummy",
  ADMIN_API_SECRET: "dummy",
  BOT_USERNAME: "example_preview",
  CHANNEL_USERNAME: "example_preview",
  CASHIER_ENABLED: "false",
  MIN_TRANSACTION_LKR: "100",
  MAX_TRANSACTION_LKR: "100000",
} as Env;
const stats: SystemStats = {
  totalUsers: 12, todayUsers: 1, pendingDeposits: 0,
  approvedDepositsCount: 3, approvedDepositsVolume: 12000, rejectedDepositsCount: 0,
  pendingWithdrawals: 0, approvedWithdrawalsCount: 2, approvedWithdrawalsVolume: 5000,
  rejectedWithdrawalsCount: 0, todayDepositsVolume: 4000, todayWithdrawalsVolume: 1000,
};
const trends: DailyTrendItem[] = [{
  date: "2026-12-20", label: "Dec 20", depositCount: 3, depositVolume: 12000,
  approvedDepositCount: 3, approvedDepositVolume: 12000, withdrawalCount: 2,
  withdrawalVolume: 5000, approvedWithdrawalCount: 2, approvedWithdrawalVolume: 5000,
  netVolume: 7000, totalTransactions: 5,
}];

mkdirSync(output, { recursive: true, mode: 0o700 });
writeFileSync(join(output, "dashboard.html"), staticPreview(renderAdminPage(env, new Request("https://preview.invalid/admin"), {
  stats, trends, days: 7, metric: "volume", isAuthorized: true,
  financeReview: { month: "2026-12", deposits: { pending: 0, approved: 1200000 }, withdrawals: { pending: 0, approved: 500000 }, estimate: 70000 },
})), { flag: "wx", mode: 0o600 });
writeFileSync(join(output, "login.html"), staticPreview(renderAdminLoginPage(env)), { flag: "wx", mode: 0o600 });
console.log("Offline synthetic previews written to " + output);
