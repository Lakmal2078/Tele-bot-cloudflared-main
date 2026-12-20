import { financePanel } from "./financeReview";
import type { Env, SystemStats, DailyTrendItem, AttributionFunnelStats } from "./types";
import type { R2StorageAnalytics } from "./r2";
import type { MonthlyCreditSummary } from "./oddsCreditManager";
import type { ValueAlertRecord } from "./bestOdds";
import type { DetailedPerformanceReport } from "./tipsPerformance";
import { renderTrendsChartSvg } from "./adminChart";
import { ADMIN_BRAND, ADMIN_MARK, ADMIN_FAVICON } from "./adminBrand";

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeText(value: string): string {
  return escapeAttribute(value);
}

export interface AdminPageData {
  financeReview?: Parameters<typeof financePanel>[0];
  stats: SystemStats;
  trends: DailyTrendItem[];
  days: number;
  metric: "volume" | "count";
  isAuthorized: boolean;
  r2Analytics?: R2StorageAnalytics;
  tickets?: any[];
  alerts?: any[];
  tips?: any[];
  funnel?: AttributionFunnelStats;
  channelGrowth?: {
    trackedMembers: number; joins: number; leaves: number; netGrowth: number; days: number;
    bySource: Array<{ source: string; campaign: string; joins: number; leaves: number }>;
    invites: Array<{ id: number; title: string; source: string; campaign?: string | null; invite_link: string; created_at: string }>;
  };
  oddsBudget?: MonthlyCreditSummary;
  tipsPerformance?: DetailedPerformanceReport;
  recentValueAlerts?: ValueAlertRecord[];
  oddsMonitor?: {
    apiFailureSince: string | null;
    apiFailureCount: number;
    emptySince: string | null;
    emptyCount: number;
  };
  paymentMethods?: {
    bank: string;
    ezcash: string;
    mcash: string;
    frimi: string;
    ipay: string;
    whatsapp: string;
  };
}

/**
 * Rendered for unauthenticated /admin visitors. Deliberately contains no
 * stats, trends, tickets, alerts, or payment-method data — only a secret
 * entry form — so that anonymous visitors cannot view business/financial
 * information just by navigating to /admin.
 */
export function renderAdminLoginPage(
  env: Env,
  nonce?: string,
  options: { error?: string } = {}
): string {
  const nonceAttr = nonce ? ` nonce="${escapeAttribute(nonce)}"` : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>Admin Login — Operations</title>
  <meta name="robots" content="noindex, nofollow">
  <meta name="theme-color" content="${ADMIN_BRAND.background}">
  <link rel="icon" type="image/svg+xml" href="${ADMIN_FAVICON}">
  <style${nonceAttr}>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: ${ADMIN_BRAND.background}; color: ${ADMIN_BRAND.text};
      font-family: "Noto Sans Sinhala", "Iskoola Pota", "Segoe UI", system-ui, sans-serif;
      line-height: 1.6; padding: 24px 16px; min-height: 100vh;
      display: flex; align-items: center; justify-content: center;
    }
    .login-card {
      width: 100%; max-width: 380px; background: ${ADMIN_BRAND.panel};
      border: 1px solid rgba(244,240,230,.12); border-radius: 10px; padding: 28px;
    }
    .login-card h1 { font-size: 22px; font-weight: 800; margin-bottom: 6px; }
    .login-card p { color: #8FA59B; font-size: 14px; margin-bottom: 18px; }
    .auth-input {
      width: 100%; min-height: 44px; padding: 10px 12px; border-radius: 6px;
      border: 1px solid rgba(244,240,230,.22); background: ${ADMIN_BRAND.background}; color: ${ADMIN_BRAND.text}; font: inherit; font-size: 14px;
    }
    .auth-input:focus { outline: 2px solid ${ADMIN_BRAND.accent}; outline-offset: 2px; }
    .login-card button {
      width: 100%; min-height: 44px; margin-top: 12px; border-radius: 6px; border: 0;
      background: ${ADMIN_BRAND.accent}; color: ${ADMIN_BRAND.background}; font: inherit; font-weight: 700; cursor: pointer;
    }
    .login-card a {
      display: inline-flex; align-items: center; justify-content: center; margin-top: 16px;
      font-size: 12px; color: #8FA59B; text-decoration: none; min-height: 44px; padding: 10px 4px;
    }
    .login-card a:hover { color: ${ADMIN_BRAND.accent}; }
</style>
</head>
<body>
  <div class="login-card">
    <span style="width:40px; height:40px; display:inline-flex; border-radius:10px; overflow:hidden;">${ADMIN_MARK}</span>
    <h1>Admin Login</h1>
    <p>Enter the admin secret to view the dashboard.</p>
    ${options.error ? `<p style="color:#f87171; font-size:13px;">${escapeAttribute(options.error)}</p>` : ""}
    <form id="admin-secret-form" method="POST" action="/admin/login">
      <label class="sr-only" for="admin-secret-input">Admin API secret</label>
      <input type="password" name="secret" class="auth-input" id="admin-secret-input" placeholder="Enter ADMIN_API_SECRET..." aria-label="Admin API secret" autocomplete="current-password">
      <button type="submit" id="btn-apply-secret">Sign In</button>
    </form>
    <a href="/">← Back to public website</a>
  </div>
</body>
</html>`;
}

export function renderAdminPage(
  env: Env,
  request: Request,
  data: AdminPageData,
  nonce?: string
): string {
  const nonceAttr = nonce ? ` nonce="${escapeAttribute(nonce)}"` : "";
  const { stats, trends, days, metric, isAuthorized, tickets = [], alerts = [], r2Analytics, funnel, oddsBudget, tipsPerformance, recentValueAlerts = [], oddsMonitor, channelGrowth } = data;
  const r2 = r2Analytics || {
    configured: false,
    bucket: "chat-media",
    receiptsCount: 0,
    receiptsTotalBytes: 0,
    receiptsFormattedSize: "0 B",
    lastReceiptUploadedAt: null,
    logsCount: 0,
    logsTotalBytes: 0,
    logsFormattedSize: "0 B",
    totalObjects: 0,
    totalStorageBytes: 0,
    totalFormattedSize: "0 B",
    timestamp: new Date().toISOString(),
    scanComplete: true,
    continuation: null,
    pagesProcessed: 0,
    objectsProcessed: 0,
  };
  const r2Configured = Boolean(r2.configured);

  const chartSvg = renderTrendsChartSvg(trends, { metric });

  const totalDepVol = trends.reduce((sum, d) => sum + d.depositVolume, 0);
  const totalWdVol = trends.reduce((sum, d) => sum + d.withdrawalVolume, 0);
  const netTrendVol = totalDepVol - totalWdVol;
  const totalTxs = trends.reduce((sum, d) => sum + d.totalTransactions, 0);

  // Table rows for daily trend details
  const tableRows = trends
    .slice()
    .reverse()
    .map((d) => {
      const net = d.approvedDepositVolume - d.approvedWithdrawalVolume;
      const netClass = net >= 0 ? "text-emerald-400" : "text-rose-400";
      const netSign = net >= 0 ? "+" : "";

      return `
        <tr class="border-b border-slate-800/80 hover:bg-slate-800/40 transition-colors">
          <td class="py-3 px-4 text-sm font-medium text-slate-200">${escapeText(d.label)} <span class="text-xs text-slate-500 font-mono">(${escapeText(d.date)})</span></td>
          <td class="py-3 px-4 text-sm text-right font-mono text-emerald-400">
            LKR ${d.depositVolume.toLocaleString()}
            <span class="text-xs text-slate-400 ml-1">(${d.depositCount} txs)</span>
          </td>
          <td class="py-3 px-4 text-sm text-right font-mono text-amber-400">
            LKR ${d.withdrawalVolume.toLocaleString()}
            <span class="text-xs text-slate-400 ml-1">(${d.withdrawalCount} txs)</span>
          </td>
          <td class="py-3 px-4 text-sm text-right font-mono font-semibold ${netClass}">
            ${netSign}LKR ${Math.abs(net).toLocaleString()}
          </td>
          <td class="py-3 px-4 text-sm text-center">
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
              ${d.totalTransactions} total
            </span>
          </td>
        </tr>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>${ADMIN_BRAND.heading}</title>
  <meta name="description" content="Internal operations and historical financial review.">
  <meta name="robots" content="noindex, nofollow">
  <meta name="theme-color" content="${ADMIN_BRAND.background}">
  <link rel="icon" type="image/svg+xml" href="${ADMIN_FAVICON}">
  <style${nonceAttr}>
    /* ==========================================================
       FastCash LK — Internal Review
       Direction: slate and emerald; red marks exceptions,
       numbers sit in tabular columns.
       ========================================================== */
    :root {
      --pitch: ${ADMIN_BRAND.background};
      --pitch-2: #101824;
      --card: ${ADMIN_BRAND.panel};
      --card-2: #0D1520;
      --chalk: ${ADMIN_BRAND.text};
      --chalk-2: #CBD5E1;
      --faint: ${ADMIN_BRAND.muted};
      --line: rgba(244, 240, 230, 0.12);
      --line-strong: rgba(244, 240, 230, 0.22);
      --accent: ${ADMIN_BRAND.accent};
      --accent-ink: ${ADMIN_BRAND.background};
      --gold: ${ADMIN_BRAND.warning};
      --win: #86EFAC;
      --loss: #E4572E;
      --info: #7FB7E0;
      --radius: 6px;
      --radius-lg: 10px;
      --sans: "Noto Sans Sinhala", "Iskoola Pota", "Segoe UI", system-ui, -apple-system, sans-serif;
      --num: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    }

    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { max-width: 100%; overflow-x: clip; }
    html { scroll-padding-top: 16px; }
    body {
      background: var(--pitch);
      background-image: radial-gradient(1200px 500px at 85% -10%, rgba(0, 229, 160, 0.05), transparent 60%);
      color: var(--chalk);
      font-family: var(--sans);
      font-size: 15px;
      line-height: 1.6;
      padding: 28px 18px 48px;
      min-height: 100vh;
    }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 4px; }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; transition: none !important; }
    }

    .container { width: 100%; max-width: 1180px; margin: 0 auto; }

    /* ---------- Cards ---------- */
    .card {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      padding: 22px;
      margin-bottom: 20px;
    }
    .card h2 {
      color: #F4F0E6 !important;
      font-size: 17px;
      font-weight: 700;
      color: var(--chalk);
      letter-spacing: 0;
    }

    .review-status { border-left: 3px solid var(--gold); }
    .review-status h2 { margin-bottom: 8px; }
    .review-status p + p { margin-top: 8px; }
    .review-status [role="status"] { color: var(--gold); font-weight: 600; }
    #finance-review { margin: 0 0 20px; }
    #finance-review h2 { font-size: 18px; margin-bottom: 10px; }
    #finance-review p + p { margin-top: 8px; }
    #finance-review .finance-balances { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 12px; margin: 16px 0 12px; }
    #finance-review .finance-balances label { display: grid; gap: 6px; min-width: 0; color: var(--chalk-2); font-size: 13px; }
    #finance-review .finance-balances input { width: 100%; min-height: 44px; min-width: 0; padding: 8px 12px; color: var(--chalk); background: var(--pitch); border: 1px solid var(--line-strong); border-radius: var(--radius); font: inherit; color-scheme: dark; }
    #finance-review .finance-balances input:focus-visible { outline: 2px solid var(--accent); }
    #finance-review #coverage { color: var(--muted); }

    .login-card p { overflow-wrap: anywhere; }

    /* ---------- Header ---------- */
    .header-bar {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 16px;
      padding: 0 0 20px;
      margin-bottom: 20px;
      border-bottom: 1px solid var(--line);
    }
    .header-bar h1 {
      font-size: 24px;
      font-weight: 800;
      color: var(--chalk);
      letter-spacing: -0.01em;
    }
    .header-bar > div:first-child > div { color: var(--faint); font-size: 13px; }
    .header-actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }

    /* ---------- Badges ---------- */
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: transparent;
      color: var(--chalk-2);
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
    }
    .badge-dot {
      width: 7px; height: 7px; border-radius: 50%;
      background: var(--win);
      flex-shrink: 0;
    }

    /* ---------- Buttons ---------- */
    .btn, .btn-primary, .btn-secondary, .btn-tab {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 40px;
      padding: 9px 16px;
      border-radius: var(--radius);
      font: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      text-decoration: none;
      border: 1px solid var(--line-strong);
      background: transparent;
      color: var(--chalk);
      transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
    }
    .btn-primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }
    .btn-primary:hover { background: #73F7C9; border-color: #73F7C9; color: var(--accent-ink); }
    .btn-secondary:hover, .btn-tab:hover { border-color: var(--accent); color: var(--accent); }
    .btn-tab.active {
      background: var(--chalk);
      border-color: var(--chalk);
      color: var(--pitch);
    }
    .btn-tab { min-height: 34px; padding: 6px 12px; font-size: 12px; }
    #btn-manual-poll { min-height: 34px; padding: 5px 12px; font-size: 12px; }

    /* ---------- Auth ---------- */
    .auth-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 14px 16px;
      margin-bottom: 20px;
      border-radius: var(--radius-lg);
      border: 1px solid var(--line);
      background: var(--card-2);
    }
    .auth-banner form { display: flex; gap: 8px; flex-wrap: wrap; width: 100%; }
    .auth-banner button { min-height: 40px; }
    .auth-input {
      flex: 1 1 220px;
      min-height: 40px;
      padding: 9px 12px;
      border-radius: var(--radius);
      border: 1px solid var(--line-strong);
      background: var(--pitch);
      color: var(--chalk);
      font: inherit;
      font-size: 14px;
    }
    .auth-input:focus { border-color: var(--gold); outline: none; }

    /* ---------- KPI grid ---------- */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 20px;
    }
    .kpi-card {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      padding: 18px;
      position: relative;
      overflow: hidden;
    }
    .kpi-card::after {
      content: "";
      position: absolute;
      left: 0; top: 0; bottom: 0;
      width: 3px;
      background: var(--line-strong);
    }
    #kpi-users::after { background: var(--chalk-2); }
    #kpi-deposits::after { background: var(--win); }
    #kpi-withdrawals::after { background: var(--gold); }
    #kpi-net::after { background: var(--info); }
    .kpi-label {
      color: var(--faint) !important;
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 8px;
    }
    .kpi-value {
      font-family: var(--num);
      font-size: 22px;
      font-weight: 700;
      color: var(--chalk) !important;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.01em;
      word-break: break-word;
    }
    #kpi-deposits .kpi-value { color: var(--win) !important; }
    #kpi-withdrawals .kpi-value { color: var(--gold) !important; }
    .kpi-sub {
      color: var(--faint);
      font-size: 12px;
      margin-top: 6px;
    }
    .r2-stat-card .kpi-value { font-size: 18px; }

    /* ---------- Section cards with custom backgrounds (ids) ---------- */
    #section-r2-analytics,
    #section-attribution-funnel {
      background: var(--card-2) !important;
      border-color: var(--line) !important;
    }

    /* ---------- Grids ---------- */
    .r2-grid, .botfather-grid, .payment-methods-grid, .budget-buckets-grid, .key-slots-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
    }
    .r2-stat-card {
      background: var(--pitch);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 14px;
      transition: border-color 0.15s ease;
    }
    .r2-stat-card:hover { border-color: var(--line-strong); }
    .operational-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 20px;
    }
    .operational-grid > .card { margin-bottom: 0; }
    .botfather-grid > div, .payment-methods-grid > div {
      background: var(--pitch);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 14px;
    }
    .botfather-grid img { max-width: 100%; height: auto; border-radius: var(--radius); }

    /* ---------- Controls ---------- */
    .polling-control-row, .chart-controls, .controls-group, .trend-summary-row,
    .kit-header, .kit-header-actions, .chart-toggles-wrap {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .kit-header { justify-content: space-between; margin-bottom: 14px; }
    .controls-group .btn-tab { font-size: 12px; }
    .polling-select {
      min-height: 34px;
      padding: 5px 10px;
      border-radius: var(--radius);
      border: 1px solid var(--line-strong);
      background: var(--pitch);
      color: var(--chalk);
      font: inherit;
      font-size: 12px;
    }
    .polling-select:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
    .spinning { display: inline-block; animation: admin-spin 1s linear infinite; }
    @keyframes admin-spin { to { transform: rotate(360deg); } }
    .flash-highlight { animation: admin-flash 1.2s ease-out; }
    @keyframes admin-flash { from { background-color: rgba(245, 183, 0, 0.18); } to { background-color: transparent; } }

    /* ---------- Chart ---------- */
    .chart-box {
      width: 100%;
      background: var(--pitch);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 12px;
      overflow: hidden;
    }
    #d3-trends-svg { width: 100%; height: auto; display: block; }

    /* ---------- Tables ---------- */
    .table-container {
      width: 100%;
      overflow-x: auto;
      border: 1px solid var(--line);
      border-radius: var(--radius);
    }
    .table-container table { width: 100%; border-collapse: collapse; }
    .table-container th {
      text-align: left;
      font-size: 12px;
      font-weight: 600;
      color: var(--faint);
      padding: 10px 14px;
      background: var(--pitch);
      border-bottom: 1px solid var(--line-strong);
    }
    .table-container td {
      padding: 11px 14px;
      border-bottom: 1px solid var(--line);
      font-size: 14px;
    }
    .table-container tbody tr:hover { background: rgba(244, 240, 230, 0.03); }
    .table-container tbody tr:last-child td { border-bottom: 0; }
    .table-compact td, .table-compact th { padding: 8px 10px; font-size: 13px; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .text-slate-200, .text-sm { color: var(--chalk); }
    .font-mono, .tabular { font-family: var(--num); font-variant-numeric: tabular-nums; }
    .text-emerald-400 { color: var(--win); }
    .text-rose-400 { color: var(--loss); }
    .text-amber-400 { color: var(--gold); }

    /* ---------- Tier pills & meters ---------- */
    .tier-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      border: 1px solid var(--line-strong);
    }
    .tier-normal { color: var(--win); border-color: rgba(123, 211, 137, 0.35); }
    .tier-warn { color: var(--gold); border-color: rgba(245, 183, 0, 0.4); }
    .tier-crit { color: var(--loss); border-color: rgba(228, 87, 46, 0.45); }
    .meter-track {
      width: 100%;
      height: 6px;
      border-radius: 999px;
      background: rgba(244, 240, 230, 0.1);
      overflow: hidden;
    }
    .meter-fill { height: 100%; border-radius: 999px; background: var(--win); transition: width 0.4s ease; }
    .budget-bucket-card, .odds-health-banner {
      background: var(--pitch);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 14px;
    }
    .odds-actions-row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }

    /* ---------- Mobile nav ---------- */
    .mobile-dashboard-nav { display: none; }

    /* ---------- Login card ---------- */
    .login-card {
      width: 100%;
      max-width: 380px;
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      padding: 28px;
    }
    .login-card a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-top: 16px;
      min-height: 44px;
      padding: 10px 4px;
      font-size: 12px;
      color: var(--faint);
      text-decoration: none;
    }
    .login-card a:hover { color: var(--gold); }

    /* ---------- Responsive ---------- */
    @media (max-width: 1024px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 640px) {
      body { padding: 18px 12px 40px; font-size: 14px; }
      .kpi-grid { grid-template-columns: 1fr; gap: 10px; }
      .kpi-value { font-size: 20px; }
      .header-bar h1 { font-size: 20px; min-width: 0; }
      .header-bar > div:first-child > div { flex-wrap: wrap; }
      .card { padding: 16px; }
      .operational-grid { grid-template-columns: 1fr; }
      .mobile-dashboard-nav {
        display: flex;
        gap: 6px;
        overflow-x: auto;
        position: sticky;
        top: 0;
        z-index: 20;
        padding: 10px 0;
        margin-bottom: 14px;
        background: var(--pitch);
        border-bottom: 1px solid var(--line);
      }
      .mobile-dashboard-nav a {
        flex: 0 0 auto;
        min-height: 40px;
        display: inline-flex;
        align-items: center;
        padding: 8px 12px;
        border-radius: var(--radius);
        border: 1px solid var(--line-strong);
        color: var(--chalk-2);
        font-size: 13px;
        text-decoration: none;
      }
      .mobile-dashboard-nav a:focus-visible { outline: 2px solid var(--accent); }
      .btn, .btn-tab, .polling-select { min-height: 44px; }
    }
    /* ---------- Tablet and phone refinements ---------- */
    @media (max-width: 768px) {
      .header-bar { flex-direction: column; align-items: stretch; }
      .header-actions { width: 100%; }
      .chart-controls, .controls-group { overflow-x: auto; flex-wrap: nowrap; padding-bottom: 4px; }
      .r2-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 480px) {
      .r2-grid, .botfather-grid, .payment-methods-grid, .operational-grid { grid-template-columns: minmax(0, 1fr); }
      .kpi-value { font-size: 18px; }
      .header-bar h1 { font-size: 18px; }
      .auth-banner form { flex-direction: column; }
      table.table-compact { display: block; overflow-x: auto; white-space: nowrap; }
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- Header -->
    <header class="header-bar" id="admin-header">
      <div>
        <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 4px;">
          <span style="width:32px; height:32px; display:inline-flex; border-radius:8px; overflow:hidden; box-shadow:0 0 10px rgba(0,229,160,0.18); flex-shrink:0;">${ADMIN_MARK}</span>
          <h1 style="font-weight: 800; color: #f8fafc;">${ADMIN_BRAND.heading}</h1>
          <span class="badge" id="sys-badge" style="color:var(--gold)"><span class="badge-dot" style="background:var(--gold)"></span> Internal review</span>
          <span class="badge" id="admin-bot-badge" style="background:rgba(250,204,21,0.12); color:#facc15; border-color:rgba(250,204,21,0.3); cursor:pointer;" title="Click to test Telegram Bot API ping"><span class="badge-dot" id="admin-bot-dot" style="background:#facc15;"></span> <span id="admin-bot-text">Bot: Checking...</span></span>
        </div>
        <p style="font-size: 13px; color: #94a3b8;">Financial integrity monitor, Telegram agent stats &amp; D3.js trend analytics</p>
      </div>

      <div class="header-actions">
        <a href="/" class="btn btn-secondary" id="btn-back-home">← Public Website</a>
        <a href="https://t.me/${escapeAttribute((env.BOT_USERNAME || "fast_1xbetcash_bot").replace(/^@/, ""))}" target="_blank" rel="noopener noreferrer" class="btn btn-primary" id="btn-open-bot">🚀 Open Bot</a>
      </div>
    </header>

    <!-- Optional Admin Key Bar -->
    <div class="auth-banner" id="auth-section">
      <div style="font-size: 13px; color: #cbd5e1;">
        <strong style="color: #38bdf8;">Admin API Access:</strong> 
        ${isAuthorized ? '<span style="color: #10b981; font-weight: 600;">Authenticated Session Active</span>' : 'Preview Mode Active. Enter secret for direct API write controls.'}
      </div>
      <form id="admin-secret-form" style="display: flex; gap: 8px;" method="POST" action="${isAuthorized ? "/admin/logout" : "/admin/login"}">
        ${isAuthorized ? "" : `<label class="sr-only" for="admin-secret-input">Admin API secret</label><input type="password" name="secret" class="auth-input" id="admin-secret-input" placeholder="Enter ADMIN_API_SECRET..." value="" aria-label="Admin API secret" autocomplete="current-password">`}
        <button type="submit" class="btn btn-secondary" id="btn-apply-secret">${isAuthorized ? "Sign Out" : "Sign In"}</button>
      </form>
    </div>

    ${isAuthorized ? `<section class="card review-status" aria-labelledby="compliance-review-title">
      <h2 id="compliance-review-title">Launch status: approval pending</h2>
      <p>Internal review only. Customer-facing promotion and cashier operation must remain on hold pending documented legal, partner and payment approvals.</p>
      <p role="status">${env.CASHIER_ENABLED?.trim().toLowerCase() === "true" ? "Warning: cashier configuration is enabled; this is not evidence of authorization. Review the configuration." : "Cashier is not enabled in the supplied configuration."}</p>
      <p>Historical figures and commission estimates are not verified available funds.</p>
    </section>` : ""}
    <!-- KPI Grid -->
    <div class="kpi-grid">
      <div class="kpi-card" id="kpi-users">
        <div class="kpi-label">👥 Total Users</div>
        <div class="kpi-value">${stats.totalUsers.toLocaleString()}</div>
        <div class="kpi-sub">+${stats.todayUsers.toLocaleString()} today</div>
      </div>

      <div class="kpi-card" id="kpi-deposits">
        <div class="kpi-label" style="color: #34d399;">💰 Approved Deposits</div>
        <div class="kpi-value" style="color: #10b981;">LKR ${stats.approvedDepositsVolume.toLocaleString()}</div>
        <div class="kpi-sub">${stats.approvedDepositsCount.toLocaleString()} approved · ${stats.pendingDeposits} pending</div>
      </div>

      <div class="kpi-card" id="kpi-withdrawals">
        <div class="kpi-label" style="color: #fbbf24;">💸 Approved Withdrawals</div>
        <div class="kpi-value" style="color: #f59e0b;">LKR ${stats.approvedWithdrawalsVolume.toLocaleString()}</div>
        <div class="kpi-sub">${stats.approvedWithdrawalsCount.toLocaleString()} approved · ${stats.pendingWithdrawals} pending</div>
      </div>

      <div class="kpi-card" id="kpi-net">
        <div class="kpi-label" style="color: #38bdf8;">⚖️ Approved volume difference</div>
        <div class="kpi-value" style="color: ${stats.approvedDepositsVolume >= stats.approvedWithdrawalsVolume ? '#10b981' : '#f43f5e'};">
          LKR ${(stats.approvedDepositsVolume - stats.approvedWithdrawalsVolume).toLocaleString()}
        </div>
        <div class="kpi-sub">Today Deposits: LKR ${stats.todayDepositsVolume.toLocaleString()}</div>
      </div>
    </div>

    ${isAuthorized ? financePanel(data.financeReview, nonceAttr) : ""}
    <!-- Cloudflare R2 Analytics & Polling Dashboard Section -->
    <section class="card" id="section-r2-analytics" style="margin-bottom: 24px; border: 1px solid rgba(56, 189, 248, 0.2); background: linear-gradient(145deg, #0b1322, #070b13);">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 4px;">
        <div>
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 4px;">
            <h2 style="font-size: 18px; font-weight: 700; color: #38bdf8; margin: 0; display: flex; align-items: center; gap: 8px;">
              ☁️ Cloudflare R2 Storage &amp; Receipt Analytics
            </h2>
            <span class="badge" id="r2-engine-badge" style="background: ${r2Configured ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)'}; color: ${r2Configured ? '#10b981' : '#f59e0b'}; border-color: ${r2Configured ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)'};">
              <span class="badge-dot" id="r2-engine-dot" style="background: ${r2Configured ? '#10b981' : '#f59e0b'};"></span>
              <span id="r2-engine-status">${r2Configured ? 'R2 Connected' : 'R2 Standby'}</span>
            </span>
          </div>
          <p style="font-size: 12px; color: #94a3b8; margin: 0;">
            Receipt image storage telemetry, audit logs footprint &amp; live polling engine
          </p>
        </div>

        <!-- Polling Controls & Real-Time Sync Indicator -->
        <div class="polling-control-row">
          <span class="badge" id="polling-status-badge" style="background: rgba(16, 185, 129, 0.12); color: #10b981; border-color: rgba(16, 185, 129, 0.25);">
            <span class="badge-dot" id="polling-dot" style="background: #10b981;"></span>
            <span id="polling-status-text">Auto-Poll: 15s</span>
          </span>

          <label style="font-size: 11px; color: #94a3b8; display: flex; align-items: center; gap: 4px;">
            Poll:
            <select id="polling-interval-select" class="polling-select">
              <option value="10000">10s</option>
              <option value="15000" selected>15s</option>
              <option value="30000">30s</option>
              <option value="60000">60s</option>
              <option value="0">Paused</option>
            </select>
          </label>

          <button type="button" id="btn-manual-poll" class="btn btn-secondary" style="padding: 5px 12px; font-size: 12px; display: inline-flex; align-items: center; gap: 6px; cursor: pointer;">
            <span id="poll-spinner-icon" style="display: inline-block;">🔄</span> Refresh Now
          </button>
        </div>
      </div>

      <div class="r2-grid" id="r2-metrics-grid">
        <!-- Metric 1: Backed Up Receipts -->
        <div class="r2-stat-card" id="card-r2-receipts">
          <div class="kpi-label" style="color: #38bdf8;">🧾 Stored Deposit Receipts</div>
          <div class="kpi-value" id="r2-receipts-count" style="color: #38bdf8; font-size: 24px;">${r2.receiptsCount.toLocaleString()}</div>
          <div class="kpi-sub" id="r2-receipts-size">${r2.receiptsFormattedSize} verified slips</div>
        </div>

        <!-- Metric 2: Total Storage Footprint -->
        <div class="r2-stat-card" id="card-r2-storage">
          <div class="kpi-label" style="color: #10b981;">💾 Total Bucket Footprint</div>
          <div class="kpi-value" id="r2-total-size" style="color: #10b981; font-size: 24px;">${r2.totalFormattedSize}</div>
          <div class="kpi-sub" id="r2-total-objects">${r2.totalObjects.toLocaleString()} objects (slips + logs)</div>
        </div>

        <!-- Metric 3: Target Bucket -->
        <div class="r2-stat-card" id="card-r2-bucket">
          <div class="kpi-label" style="color: #fbbf24;">🪣 Target R2 Bucket</div>
          <div class="kpi-value" id="r2-bucket-name" style="color: #f8fafc; font-size: 18px; word-break: break-all;">${escapeText(r2.bucket)}</div>
          <div class="kpi-sub" id="r2-engine-sub">${r2Configured ? 'Direct binding active' : 'Fallback / Unconfigured'}</div>
        </div>

        <!-- Metric 4: Latest Upload & Sync Timestamp -->
        <div class="r2-stat-card" id="card-r2-backup">
          <div class="kpi-label" style="color: #a855f7;">⏱️ Latest Storage Activity</div>
          <div class="kpi-value" id="r2-last-upload" style="color: #e2e8f0; font-size: 15px; font-weight: 700;">
            ${r2.lastReceiptUploadedAt ? new Date(r2.lastReceiptUploadedAt).toLocaleTimeString() : 'No uploads yet'}
          </div>
          <div class="kpi-sub" id="r2-last-sync-time">${r2.scanComplete ? "Last synced: Just now" : "Scanning " + r2.objectsProcessed.toLocaleString() + " objects"}</div>
        </div>
      </div>
    </section>

    <!-- Attribution & Conversion Funnel Section -->
    <section class="card" id="section-attribution-funnel" style="margin-bottom: 24px; border: 1px solid rgba(56, 189, 248, 0.2); background: linear-gradient(145deg, #0b1322, #070b13);">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 4px;">
        <div>
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 4px;">
            <h2 style="font-size: 18px; font-weight: 700; color: #38bdf8; margin: 0; display: flex; align-items: center; gap: 8px;">
              🎯 Attribution &amp; Conversion Funnel
            </h2>
            <span class="badge" style="background: rgba(56, 189, 248, 0.12); color: #38bdf8; border-color: rgba(56, 189, 248, 0.28);">
              Last ${days} Days
            </span>
          </div>
          <p style="font-size: 12px; color: #94a3b8; margin: 0;">
            Real-time pipeline tracking from web landing beacon clicks to Telegram bot starts and cashier deposits
          </p>
        </div>
      </div>

      <div class="r2-grid" id="funnel-metrics-grid" style="margin-top: 14px;">
        <div class="r2-stat-card">
          <div class="kpi-label" style="color: #38bdf8;">1. Web CTA Clicks</div>
          <div class="kpi-value" style="color: #38bdf8; font-size: 24px;">${(funnel?.ctaClicks || 0).toLocaleString()}</div>
          <div class="kpi-sub">Landing beacon triggers</div>
        </div>

        <div class="r2-stat-card">
          <div class="kpi-label" style="color: #a855f7;">2. Bot Starts</div>
          <div class="kpi-value" style="color: #a855f7; font-size: 24px;">${(funnel?.botStarts || 0).toLocaleString()}</div>
          <div class="kpi-sub">Telegram deep links</div>
        </div>

        <div class="r2-stat-card">
          <div class="kpi-label" style="color: #fbbf24;">3. Reg Views</div>
          <div class="kpi-value" style="color: #fbbf24; font-size: 24px;">${(funnel?.registrationViews || 0).toLocaleString()}</div>
          <div class="kpi-sub">1xBet affiliate page views</div>
        </div>

        <div class="r2-stat-card">
          <div class="kpi-label" style="color: #10b981;">4. Deposits Submitted</div>
          <div class="kpi-value" style="color: #10b981; font-size: 24px;">${(funnel?.depositsCount || 0).toLocaleString()}</div>
          <div class="kpi-sub">Cashier slip submissions</div>
        </div>
      </div>

      ${funnel && funnel.bySource && funnel.bySource.length > 0 ? `
      <h3 style="font-size: 13px; font-weight: 700; color: #cbd5e1; margin-top: 16px; margin-bottom: 8px;">
        🏷️ Performance by Attribution Source
      </h3>
      <div class="table-container" style="margin-top: 0;">
        <table class="table-compact">
          <thead>
            <tr>
              <th>Campaign / Source</th>
              <th style="text-align: right;">Total Events</th>
            </tr>
          </thead>
          <tbody>
            ${funnel.bySource.map(s => `
              <tr class="border-b border-slate-800/80">
                <td class="font-mono text-sm text-slate-200" style="word-break: break-word;">${escapeText(s.source || "direct")}</td>
                <td class="text-right font-mono text-emerald-400" style="text-align: right; white-space: nowrap;">${s.count.toLocaleString()}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
      ` : ""}
    </section>

    <!-- Telegram Channel Growth Analytics -->
    <section class="card" id="section-channel-growth" style="margin-bottom:24px; border:1px solid rgba(16,185,129,.25); background:linear-gradient(145deg,#0b1b19,#07110f);">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
        <div>
          <h2 style="font-size:18px; font-weight:700; color:#34d399; margin:0 0 4px;">📈 Telegram Channel Growth</h2>
          <p style="font-size:12px; color:#94a3b8; margin:0;">Verified join/leave events and tracked invite-link campaign attribution · Last ${channelGrowth?.days || days} days</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="channel-webhook-enable" class="btn-secondary" style="padding:8px 12px;">⚙ Enable Join/Leave Tracking</button>
          <button type="button" id="channel-growth-refresh" class="btn-secondary" style="padding:8px 12px;">↻ Refresh</button>
        </div>
      </div>
      <div class="r2-grid" style="margin-top:12px;">
        <div class="r2-stat-card"><div class="kpi-label" style="color:#34d399;">Current Tracked Members</div><div class="kpi-value" id="channel-members" style="color:#34d399; font-size:24px;">${(channelGrowth?.trackedMembers || 0).toLocaleString()}</div><div class="kpi-sub">Telegram live count loads on refresh</div></div>
        <div class="r2-stat-card"><div class="kpi-label" style="color:#38bdf8;">New Joins</div><div class="kpi-value" style="color:#38bdf8; font-size:24px;">${(channelGrowth?.joins || 0).toLocaleString()}</div><div class="kpi-sub">Last ${channelGrowth?.days || days} days</div></div>
        <div class="r2-stat-card"><div class="kpi-label" style="color:#fb7185;">Leaves</div><div class="kpi-value" style="color:#fb7185; font-size:24px;">${(channelGrowth?.leaves || 0).toLocaleString()}</div><div class="kpi-sub">Last ${channelGrowth?.days || days} days</div></div>
        <div class="r2-stat-card"><div class="kpi-label" style="color:#fbbf24;">Net Growth</div><div class="kpi-value" style="color:#fbbf24; font-size:24px;">${(channelGrowth?.netGrowth || 0) >= 0 ? '+' : ''}${(channelGrowth?.netGrowth || 0).toLocaleString()}</div><div class="kpi-sub">Joins minus leaves</div></div>
      </div>
      <h3 style="font-size:13px; font-weight:700; color:#cbd5e1; margin:18px 0 8px;">🏷️ Joins by Campaign / Source</h3>
      <div class="table-container"><table class="table-compact"><thead><tr><th>Source</th><th>Campaign</th><th style="text-align:right;">Joins</th><th style="text-align:right;">Leaves</th></tr></thead><tbody>
        ${(channelGrowth?.bySource || []).map(item => `<tr><td>${escapeText(String(item.source || "direct"))}</td><td>${escapeText(String(item.campaign || '—'))}</td><td style="text-align:right;color:#34d399;">${item.joins}</td><td style="text-align:right;color:#fb7185;">${item.leaves}</td></tr>`).join('') || '<tr><td colspan="4" style="color:#94a3b8;">No channel membership events recorded yet.</td></tr>'}
      </tbody></table></div>
      <div style="border-top:1px solid rgba(148,163,184,.16); margin-top:18px; padding-top:16px;">
        <h3 style="font-size:13px; font-weight:700; color:#cbd5e1; margin:0 0 10px;">🔗 Create Tracked Invite Link</h3>
        <form id="channel-invite-form" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:8px;">
          <input name="title" maxlength="32" required placeholder="Link title (max 32)" class="auth-input" style="min-height:40px;">
          <input name="source" maxlength="80" required placeholder="Source (e.g. WhatsApp)" class="auth-input" style="min-height:40px;">
          <input name="campaign" maxlength="100" placeholder="Campaign (optional)" class="auth-input" style="min-height:40px;">
          <button type="submit" class="btn-primary" style="padding:8px 12px;">Create invite link</button>
        </form>
        <p id="channel-invite-status" role="status" style="font-size:12px;color:#94a3b8;margin:8px 0;"></p>
        <div id="channel-invite-result" style="font-size:12px;word-break:break-all;"></div>
        <div style="margin-top:10px;display:grid;gap:6px;">
          ${(channelGrowth?.invites || []).map(item => `<div style="font-size:12px;padding:8px 10px;background:rgba(15,23,42,.55);border-radius:6px;"><strong>${escapeText(String(item.title || "Tracked link"))}</strong> · ${escapeText(String(item.source || "direct"))}${item.campaign ? ' / ' + escapeText(item.campaign) : ''}<br><a href="${escapeAttribute(String(item.invite_link || ""))}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;">${escapeText(String(item.invite_link || ""))}</a></div>`).join('') || '<p style="font-size:12px;color:#94a3b8;">No tracked invite links created yet.</p>'}
        </div>
      </div>
    </section>
    <script${nonceAttr}>
      (function () {
        var webhookButton = document.getElementById('channel-webhook-enable');
        if (webhookButton) webhookButton.addEventListener('click', async function () {
          var status = document.getElementById('channel-webhook-status');
          webhookButton.disabled = true;
          status.textContent = 'Registering Telegram webhook updates…';
          try {
            var response = await fetch('/api/setup-webhook', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            var result = await response.json();
            if (!response.ok || !result.ok || !result.telegramOk) throw new Error(result.error || 'Telegram webhook registration failed');
            status.textContent = '✓ Webhook registered. Join/Leave updates are enabled. Ensure the bot is an administrator of the official channel.';
          } catch (error) { status.textContent = error.message || 'Could not register webhook'; }
          finally { webhookButton.disabled = false; }
        });
        var refresh = document.getElementById('channel-growth-refresh');
        if (refresh) refresh.addEventListener('click', async function () {
          refresh.disabled = true;
          try {
            var response = await fetch('/api/admin/channel-growth?days=${channelGrowth?.days || days}', { credentials: 'same-origin', cache: 'no-store' });
            var result = await response.json();
            if (result.ok && result.telegramMemberCount !== null) document.getElementById('channel-members').textContent = Number(result.telegramMemberCount).toLocaleString();
          } catch (_) {} finally { refresh.disabled = false; }
        });
        var form = document.getElementById('channel-invite-form');
        if (form) form.addEventListener('submit', async function (event) {
          event.preventDefault();
          var status = document.getElementById('channel-invite-status');
          var resultBox = document.getElementById('channel-invite-result');
          var values = Object.fromEntries(new FormData(form).entries());
          status.textContent = 'Creating invite link…';
          try {
            var response = await fetch('/api/admin/channel-invites', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
            var result = await response.json();
            if (!response.ok || !result.ok) throw new Error(result.error || 'Request failed');
            resultBox.textContent = result.inviteLink;
            status.textContent = 'Invite link created and attribution tracking enabled. Reload the dashboard to see it in the saved list.';
            form.reset();
          } catch (error) { status.textContent = error.message || 'Could not create invite link'; }
        });
      })();
    </script>

    ${(() => {
      const b = oddsBudget;
      const used = b?.totalUsed ?? 0;
      const budgetCap = b?.totalBudget ?? 1000;
      const remaining = b?.remaining ?? Math.max(0, budgetCap - used);
      const pct = Math.min(100, Math.round((used / Math.max(1, budgetCap)) * 100));
      const tier = b?.tier ?? "NORMAL";
      const tierClass = tier === "NORMAL" ? "tier-normal" : (tier === "WARN_800" || tier === "RESTRICT_900") ? "tier-warn" : "tier-crit";
      const barColor = used >= 950 ? "#f43f5e" : used >= 800 ? "#f59e0b" : "#10b981";
      const bucketItems: Array<{ key: "tips" | "scores" | "odds_refresh" | "on_demand"; label: string }> = [
        { key: "tips", label: "Scheduled Tips" },
        { key: "scores", label: "Live Scores" },
        { key: "odds_refresh", label: "Odds Refresh & Alerts" },
        { key: "on_demand", label: "On-Demand (/scores, /odds)" },
      ];
      const perf = tipsPerformance;
      const monHasFailure = Boolean(oddsMonitor && oddsMonitor.apiFailureCount > 0);
      const monHasEmpty = Boolean(oddsMonitor && oddsMonitor.emptyCount > 0);
      return `
    <!-- Odds API 1,000-Credit Budget & Feed Health Section -->
    <section class="card" id="section-odds-budget" style="margin-bottom: 24px;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px;">
        <div>
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 4px; flex-wrap: wrap;">
            <h2 style="font-size: 18px; font-weight: 700; color: #f8fafc; margin: 0;">
              💳 Odds API Credit Budget &amp; Bot Health
            </h2>
            <span class="tier-pill ${tierClass}" id="odds-budget-tier">${escapeText(tier)}</span>
          </div>
          <p style="font-size: 12px; color: #94a3b8; margin: 0;">
            Combined monthly limit across dual 500-credit keys (${escapeText(b?.monthUtc || new Date().toISOString().slice(0, 7))}) · Safety reserve: ${b?.safetyReserve ?? 81} credits
          </p>
        </div>
        <div style="text-align: right;">
          <div class="kpi-value tabular" id="odds-budget-used" style="font-size: 22px; color: ${barColor};">${used.toLocaleString()} / ${budgetCap.toLocaleString()}</div>
          <div class="kpi-sub tabular" id="odds-budget-remaining">${remaining.toLocaleString()} credits remaining (${pct}% used)</div>
        </div>
      </div>

      <div class="meter-track" style="height: 10px; margin-top: 12px;">
        <div class="meter-fill" id="odds-budget-bar" style="width: ${pct}%; background: ${barColor};"></div>
      </div>

      <div class="budget-buckets-grid">
        ${bucketItems.map(({ key, label }) => {
          const bk = b?.buckets?.[key] ?? { used: 0, cap: key === "tips" ? 519 : key === "on_demand" ? 80 : 160, calls: 0 };
          const bkPct = Math.min(100, Math.round((bk.used / Math.max(1, bk.cap)) * 100));
          const bkColor = bkPct >= 95 ? "#f43f5e" : bkPct >= 80 ? "#f59e0b" : "#38bdf8";
          return `
            <div class="budget-bucket-card">
              <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px;">
                <span style="font-size: 12px; font-weight: 700; color: #cbd5e1;">${escapeText(label)}</span>
                <span class="tabular" id="bucket-${key}-val" style="font-size: 12px; color: ${bkColor}; font-weight: 700;">${bk.used} / ${bk.cap}</span>
              </div>
              <div class="meter-track"><div class="meter-fill" id="bucket-${key}-bar" style="width: ${bkPct}%; background: ${bkColor};"></div></div>
              <div class="kpi-sub tabular" id="bucket-${key}-calls" style="margin-top: 6px;">${bk.calls} API requests this month</div>
            </div>`;
        }).join("")}
      </div>

      <div class="key-slots-grid">
        ${(b?.keys && b.keys.length > 0 ? b.keys : [
          { keySlot: 1, accountLimit: 500, requestsUsed: 0, requestsRemaining: null, lastRequestCost: 0, totalCalls: 0, failedCalls: 0, lastStatus: null, lastEndpoint: null, lastError: null, updatedAt: null },
          { keySlot: 2, accountLimit: 500, requestsUsed: 0, requestsRemaining: null, lastRequestCost: 0, totalCalls: 0, failedCalls: 0, lastStatus: null, lastEndpoint: null, lastError: null, updatedAt: null },
        ]).map((k) => `
          <div class="budget-bucket-card">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span style="font-size: 12px; font-weight: 700; color: #e2e8f0;">🔑 Key Slot #${k.keySlot}</span>
              <span class="tabular" style="font-size: 11px; color: ${k.failedCalls > 0 ? "#f59e0b" : "#34d399"};">
                HTTP ${k.lastStatus ?? "—"} · ${k.failedCalls} failures
              </span>
            </div>
            <div class="tabular" style="font-size: 15px; font-weight: 800; color: #f8fafc; margin-top: 6px;">
              Used: ${k.requestsUsed.toLocaleString()} · Rem: ${k.requestsRemaining != null ? k.requestsRemaining.toLocaleString() : "—"}
            </div>
            <div class="kpi-sub" style="margin-top: 4px; word-break: break-all;">
              Last endpoint: ${escapeText(k.lastEndpoint || "No calls recorded yet")}
            </div>
          </div>
        `).join("")}
      </div>

      <div class="odds-health-banner">
        <div style="color: ${monHasFailure || monHasEmpty ? "#fbbf24" : "#34d399"}; font-weight: 600;">
          ${monHasFailure
            ? `⚠️ API Failures detected (${oddsMonitor?.apiFailureCount} since ${escapeText(oddsMonitor?.apiFailureSince || "")})`
            : monHasEmpty
            ? `⚠️ Empty odds responses (${oddsMonitor?.emptyCount} checks since ${escapeText(oddsMonitor?.emptySince || "")})`
            : "✓ Odds API feed &amp; scheduled worker pipeline healthy"}
        </div>
        <div style="color: #94a3b8; font-size: 11px;">
          Protection thresholds: WARN 800 · RESTRICT 900 · CRITICAL 950 · HARD STOP 1,000
        </div>
      </div>

      ${isAuthorized ? `
      <div class="odds-actions-row">
        <button type="button" id="btn-settle-tips" class="btn btn-secondary">⚖️ Settle Pending Tips</button>
        <button type="button" id="btn-refresh-odds" class="btn btn-primary">💹 Refresh Best Odds (1 cr)</button>
        <span id="odds-action-status" aria-live="polite" style="font-size: 12px; color: #94a3b8;"></span>
      </div>` : ""}
    </section>

    <!-- Tips Results, Win Rate & ROI Performance Tracker -->
    <section class="card" id="section-tips-performance" style="margin-bottom: 24px;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px;">
        <div>
          <h2 style="font-size: 18px; font-weight: 700; color: #f8fafc; margin: 0 0 4px;">
            📊 Tips Results, Win Rate &amp; ROI Tracker
          </h2>
          <p style="font-size: 12px; color: #94a3b8; margin: 0;">
            100% D1-backed settlement analytics (0 API credits) · Automated nightly channel summary at 23:00 SLT
          </p>
        </div>
      </div>

      <div class="r2-grid" style="margin-top: 14px;">
        <div class="r2-stat-card">
          <div class="kpi-label">Today (SL)</div>
          <div class="kpi-value tabular" id="perf-today-winrate" style="font-size: 22px; color: #38bdf8;">${(perf?.today?.pickWinRatePct ?? 0).toFixed(1)}%</div>
          <div class="kpi-sub tabular">${perf?.today?.wonPicks ?? 0}W - ${perf?.today?.lostPicks ?? 0}L · ROI ${(perf?.today?.roiPct ?? 0) >= 0 ? "+" : ""}${(perf?.today?.roiPct ?? 0).toFixed(1)}%</div>
        </div>
        <div class="r2-stat-card">
          <div class="kpi-label">Last 7 Days</div>
          <div class="kpi-value tabular" id="perf-7d-winrate" style="font-size: 22px; color: #10b981;">${(perf?.days7?.pickWinRatePct ?? 0).toFixed(1)}%</div>
          <div class="kpi-sub tabular" id="perf-7d-roi">${perf?.days7?.wonPicks ?? 0}W - ${perf?.days7?.lostPicks ?? 0}L · ROI ${(perf?.days7?.roiPct ?? 0) >= 0 ? "+" : ""}${(perf?.days7?.roiPct ?? 0).toFixed(1)}% (${(perf?.days7?.netUnits ?? 0) >= 0 ? "+" : ""}${(perf?.days7?.netUnits ?? 0).toFixed(2)}u)</div>
        </div>
        <div class="r2-stat-card">
          <div class="kpi-label">Last 30 Days</div>
          <div class="kpi-value tabular" id="perf-30d-winrate" style="font-size: 22px; color: #a855f7;">${(perf?.days30?.pickWinRatePct ?? 0).toFixed(1)}%</div>
          <div class="kpi-sub tabular">${perf?.days30?.wonPicks ?? 0}W - ${perf?.days30?.lostPicks ?? 0}L · ROI ${(perf?.days30?.roiPct ?? 0) >= 0 ? "+" : ""}${(perf?.days30?.roiPct ?? 0).toFixed(1)}%</div>
        </div>
        <div class="r2-stat-card">
          <div class="kpi-label">All-Time</div>
          <div class="kpi-value tabular" style="font-size: 22px; color: #f8fafc;">${(perf?.allTime?.pickWinRatePct ?? 0).toFixed(1)}%</div>
          <div class="kpi-sub tabular">${perf?.allTime?.wonPicks ?? 0}W - ${perf?.allTime?.lostPicks ?? 0}L · Avg Odds ${(perf?.allTime?.avgOdds ?? 0) ? (perf?.allTime?.avgOdds ?? 0).toFixed(2) : "—"}</div>
        </div>
      </div>

      ${perf && perf.bySport.length > 0 ? `
      <h3 style="font-size: 13px; font-weight: 700; color: #cbd5e1; margin-top: 18px; margin-bottom: 8px;">🏆 Performance by Sport</h3>
      <div class="table-container" style="margin-top: 0;">
        <table class="table-compact">
          <thead>
            <tr>
              <th>Sport</th>
              <th style="text-align: right;">W - L - V</th>
              <th style="text-align: right;">Win Rate</th>
              <th style="text-align: right;">Net Units</th>
              <th style="text-align: right;">ROI %</th>
            </tr>
          </thead>
          <tbody>
            ${perf.bySport.map((sp) => `
              <tr>
                <td style="color: #e2e8f0; font-weight: 600;">${escapeText(sp.sportTitle)}</td>
                <td class="tabular" style="text-align: right;">${sp.wonPicks}W - ${sp.lostPicks}L - ${sp.voidPicks}V</td>
                <td class="tabular" style="text-align: right; color: #38bdf8;">${sp.winRatePct.toFixed(1)}%</td>
                <td class="tabular" style="text-align: right; color: ${sp.netUnits >= 0 ? "#10b981" : "#f43f5e"};">${sp.netUnits >= 0 ? "+" : ""}${sp.netUnits.toFixed(2)}u</td>
                <td class="tabular" style="text-align: right; color: ${sp.roiPct >= 0 ? "#10b981" : "#f43f5e"};">${sp.roiPct >= 0 ? "+" : ""}${sp.roiPct.toFixed(1)}%</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>` : ""}

      <h3 style="font-size: 13px; font-weight: 700; color: #cbd5e1; margin-top: 18px; margin-bottom: 8px;">💎 Recent Value Odds Alerts</h3>
      ${recentValueAlerts.length > 0 ? `
      <div class="table-container" style="margin-top: 0;">
        <table class="table-compact">
          <thead>
            <tr>
              <th>Match</th>
              <th>Selection</th>
              <th style="text-align: right;">Best Odds</th>
              <th style="text-align: right;">EV Edge</th>
              <th>Bookmaker</th>
            </tr>
          </thead>
          <tbody>
            ${recentValueAlerts.map((a) => `
              <tr>
                <td style="color: #e2e8f0;">${escapeText(a.homeTeam)} vs ${escapeText(a.awayTeam)}</td>
                <td style="color: #38bdf8; font-weight: 600;">${escapeText(a.selection)}</td>
                <td class="tabular" style="text-align: right; color: #10b981; font-weight: 700;">${a.bestOdds.toFixed(2)}</td>
                <td class="tabular" style="text-align: right; color: #fbbf24;">+${(a.valueScore * 100).toFixed(1)}%</td>
                <td style="color: #cbd5e1;">${escapeText(a.bookmaker)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>` : `<div style="font-size: 12px; color: #64748b; padding: 10px 12px; border: 1px dashed rgba(148,163,184,0.2); border-radius: 8px;">No value odds alerts triggered yet. Alerts fire automatically when +4.0% EV opportunities appear during scheduled scans.</div>`}
    </section>
      `;
    })()}

    <!-- Main Chart Card (D3.js Visualization) -->
    <section class="card" id="section-trends">
      <div class="chart-controls">
        <div>
          <h2 style="font-size: 18px; font-weight: 700; color: #f8fafc; margin-bottom: 2px;">
            📈 Daily Deposit &amp; Withdrawal Trends
          </h2>
          <p style="font-size: 12px; color: #94a3b8;">
            Rendered with D3.js · Dual-series visualization tracking deposit velocity vs withdrawal demand
          </p>
        </div>

        <div class="chart-toggles-wrap">
          <!-- Metric Mode Switcher -->
          <div class="controls-group" id="metric-toggles">
            <a href="?days=${days}&metric=volume" class="btn-tab ${metric === 'volume' ? 'active' : ''}" id="toggle-metric-vol">LKR Volume</a>
            <a href="?days=${days}&metric=count" class="btn-tab ${metric === 'count' ? 'active' : ''}" id="toggle-metric-count">Tx Count</a>
          </div>

          <!-- Date Window Switcher -->
          <div class="controls-group" id="window-toggles">
            <a href="?days=7&metric=${metric}" class="btn-tab ${days === 7 ? 'active' : ''}" id="toggle-window-7d">7 Days</a>
            <a href="?days=14&metric=${metric}" class="btn-tab ${days === 14 ? 'active' : ''}" id="toggle-window-14d">14 Days</a>
            <a href="?days=30&metric=${metric}" class="btn-tab ${days === 30 ? 'active' : ''}" id="toggle-window-30d">30 Days</a>
          </div>
        </div>
      </div>

      <!-- D3 Chart Render Container -->
      <div class="chart-box" id="d3-chart-container">
        ${chartSvg}
      </div>

      <!-- Trend Summary Stats Row -->
      <div class="trend-summary-row">
        <div>Window Period: <strong style="color: #f1f5f9;" id="summary-window-period">Last ${trends.length} days</strong></div>
        <div>Total Window Deposits: <strong style="color: #10b981;" id="summary-dep-vol">LKR ${totalDepVol.toLocaleString()}</strong></div>
        <div>Total Window Withdrawals: <strong style="color: #f59e0b;" id="summary-wd-vol">LKR ${totalWdVol.toLocaleString()}</strong></div>
        <div>Window Approved volume difference: <strong style="color: ${netTrendVol >= 0 ? '#10b981' : '#f43f5e'};" id="summary-net-vol">${netTrendVol >= 0 ? '+' : ''}LKR ${netTrendVol.toLocaleString()}</strong></div>
        <div>Total Activity: <strong style="color: #38bdf8;" id="summary-activity">${totalTxs} transactions</strong></div>
      </div>

      <!-- Detailed Day-by-Day Table -->
      <h3 style="font-size: 14px; font-weight: 700; color: #cbd5e1; margin-bottom: 10px; margin-top: 18px;">
        📊 Detailed Daily Breakdown
      </h3>
      <div class="table-container" style="margin-top: 0;">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th style="text-align: right;">Deposits (Vol &amp; Txs)</th>
              <th style="text-align: right;">Withdrawals (Vol &amp; Txs)</th>
              <th style="text-align: right;">Approved volume difference</th>
              <th style="text-align: center;">Transactions</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>
      </div>
    </section>

    <!-- Telegram Bot Profile & BotFather Assets Kit -->
    <section class="card" id="section-bot-profile-kit" style="margin-bottom: 24px; border: 1px solid rgba(56, 189, 248, 0.25); background: linear-gradient(145deg, #0c1524, #080d17);">
      <div class="kit-header">
        <div>
          <h3 style="font-size: 16px; font-weight: 700; color: #38bdf8; margin-bottom: 4px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px;">
            <span>🤖 Telegram BotFather Setup Kit</span>
            <span style="font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(56, 189, 248, 0.15); color: #38bdf8; font-weight: 600; white-space: nowrap; flex-shrink: 0;">640x360 Ready</span>
          </h3>
          <p style="font-size: 13px; color: #94a3b8; margin: 0;">
            Copy verified BotFather configuration texts and download the exact 640x360 description photo.
          </p>
        </div>
        <div class="kit-header-actions">
          <a id="bot-desc-download-top" href="/bot-description-640x360.jpg" download="fast-xbet-bot-description-640x360.jpg" class="btn-tab active" style="text-decoration: none; display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; font-size: 12px;">
            ⬇️ Download Photo (640x360)
          </a>
          <a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer" class="btn-tab" style="text-decoration: none; display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; font-size: 12px;">
            ↗ Open @BotFather
          </a>
        </div>
      </div>

      <div class="botfather-grid">
        <!-- Photo Preview Card -->
        <div style="background: #060a12; border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 14px;">
          <div style="font-size: 12px; font-weight: 700; color: #cbd5e1; margin-bottom: 8px; display: flex; justify-content: space-between;">
            <span>🖼️ Description Photo (/setdescriptionphoto)</span>
            <span style="color: #10b981; font-family: monospace;">640 × 360 px</span>
          </div>
          <a id="bot-desc-preview-link" href="/bot-description-640x360.jpg" target="_blank" style="display: block; overflow: hidden; border-radius: 8px; border: 1px solid rgba(56, 189, 248, 0.3);">
            <img id="bot-desc-preview-img" src="/bot-description-640x360.jpg" alt="Telegram Bot Description Photo" style="width: 100%; height: auto; display: block; aspect-ratio: 16/9; object-fit: cover;" />
          </a>
          <div style="margin-top: 10px; display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #94a3b8;">
            <span>Aspect Ratio: 16:9 (Telegram standard)</span>
            <a id="bot-desc-download-card" href="/bot-description-640x360.jpg" download="bot-description-640x360.jpg" style="color: #38bdf8; text-decoration: none; font-weight: 600;">Download JPG</a>
          </div>
          ${isAuthorized ? `
          <div style="margin-top: 10px; display: flex; gap: 8px; flex-wrap: wrap;">
            <input type="file" id="bot-desc-file-input" accept="image/jpeg,image/png,image/webp" style="display: none;" />
            <button type="button" id="btn-change-desc-photo" class="btn-tab active" style="flex: 1; text-align: center; justify-content: center; padding: 8px 10px; cursor: pointer;">
              📷 Change Photo (640×360)
            </button>
            <button type="button" id="btn-reset-desc-photo" class="btn-tab" style="text-align: center; justify-content: center; padding: 8px 12px; cursor: pointer;">
              ↺ Reset
            </button>
          </div>
          <div id="bot-desc-upload-status" aria-live="polite" style="margin-top: 8px; font-size: 11px; color: #94a3b8; line-height: 1.4;">
            Select any image to auto-crop to 640×360 JPEG and update the live site preview.
          </div>
          ` : ""}
        </div>

        <!-- Description (Under 512 chars) -->
        <div style="background: #060a12; border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 14px; display: flex; flex-direction: column;">
          <div style="font-size: 12px; font-weight: 700; color: #cbd5e1; margin-bottom: 8px; display: flex; justify-content: space-between;">
            <span>📝 Bot Description (/setdescription)</span>
            <span style="color: #10b981; font-family: monospace;">433 / 512 chars</span>
          </div>
          <div id="copy-desc-box" style="background: #0a111e; border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 12px; font-size: 12px; line-height: 1.5; color: #e2e8f0; font-family: sans-serif; white-space: pre-line; flex: 1; margin-bottom: 10px;">⚡ Welcome to Fast xBet Cash 🇱🇰
Independent support in Sinhala, English and Tamil. Service availability varies. Never share passwords or OTPs. 18+.</div>
          <button type="button" class="btn-tab" aria-live="polite" data-copy-target="copy-desc-box" data-copy-label="📋 Copy Description Text" style="width: 100%; text-align: center; justify-content: center; padding: 8px; cursor: pointer;">
            📋 Copy Description Text
          </button>
        </div>

        <!-- About Text (Under 120 chars) -->
        <div style="background: #060a12; border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 14px; display: flex; flex-direction: column;">
          <div style="font-size: 12px; font-weight: 700; color: #cbd5e1; margin-bottom: 8px; display: flex; justify-content: space-between;">
            <span>ℹ️ About Text (/setabouttext)</span>
            <span style="color: #10b981; font-family: monospace;">109 / 120 chars</span>
          </div>
          <div id="copy-about-box" style="background: #0a111e; border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 12px; font-size: 12px; line-height: 1.5; color: #e2e8f0; font-family: sans-serif; white-space: pre-line; flex: 1; margin-bottom: 10px;">⚡ Fast xBet Cash 🇱🇰 | Independent multilingual support. 18+ only.</div>
          <button type="button" class="btn-tab" aria-live="polite" data-copy-target="copy-about-box" data-copy-label="📋 Copy About Text" style="width: 100%; text-align: center; justify-content: center; padding: 8px; cursor: pointer;">
            📋 Copy About Text
          </button>
        </div>

        <!-- Privacy Policy URL (/setprivacy) -->
        <div style="background: #060a12; border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 14px; display: flex; flex-direction: column;">
          <div style="font-size: 12px; font-weight: 700; color: #cbd5e1; margin-bottom: 8px; display: flex; justify-content: space-between;">
            <span>🛡️ Privacy Policy (/setprivacy)</span>
            <span style="color: #38bdf8; font-family: monospace;">Public URL</span>
          </div>
          <div id="copy-privacy-box" style="background: #0a111e; border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 12px; font-size: 12px; line-height: 1.5; color: #7dd3fc; font-family: monospace; word-break: break-all; flex: 1; margin-bottom: 10px;">/privacy</div>
          <div style="display: flex; gap: 8px; margin-bottom: 8px;">
            <button type="button" class="btn-tab" aria-live="polite" data-copy-path="/privacy" data-copy-label="📋 Copy Privacy URL" style="flex: 1; text-align: center; justify-content: center; padding: 8px; cursor: pointer;">
              📋 Copy Privacy URL
            </button>
            <a href="/privacy" target="_blank" class="btn-tab" style="text-align: center; justify-content: center; padding: 8px 12px; text-decoration: none; display: inline-flex; align-items: center; color: #e2e8f0;">
              ↗ View
            </a>
          </div>
          <div style="font-size: 11px; color: #94a3b8; line-height: 1.4;">
            Send this public URL to @BotFather after typing <code>/setprivacy</code>, or use <code>/empty</code> to revert to Telegram's default policy.
          </div>
        </div>
      </div>
    </section>

    <!-- Payment Methods Config -->
    <section class="card" id="section-payment-methods" style="margin-bottom: 24px;">
      <h3 style="font-size: 15px; font-weight: 700; margin-bottom: 12px; color: #f8fafc;">
        💳 Active Payment Methods
      </h3>
      <p style="font-size: 13px; color: #94a3b8; margin-bottom: 16px;">
        Current deposit accounts and wallets active in the Telegram Bot menu.
      </p>
      <div class="payment-methods-grid">
        ${data.paymentMethods ? `
          <div style="background: rgba(5, 12, 22, 0.65); border: 1px solid rgba(148, 163, 184, 0.14); padding: 12px; border-radius: 10px;">
            <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; margin-bottom: 4px;">Bank Transfer</div>
            <div style="font-size: 13px; font-family: monospace; color: #38bdf8; word-break: break-all;">${escapeText(data.paymentMethods.bank)}</div>
          </div>
          <div style="background: rgba(5, 12, 22, 0.65); border: 1px solid rgba(148, 163, 184, 0.14); padding: 12px; border-radius: 10px;">
            <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; margin-bottom: 4px;">eZ Cash</div>
            <div style="font-size: 13px; font-family: monospace; color: #10b981;">${escapeText(data.paymentMethods.ezcash)}</div>
          </div>
          <div style="background: rgba(5, 12, 22, 0.65); border: 1px solid rgba(148, 163, 184, 0.14); padding: 12px; border-radius: 10px;">
            <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; margin-bottom: 4px;">mCash</div>
            <div style="font-size: 13px; font-family: monospace; color: #f59e0b;">${escapeText(data.paymentMethods.mcash)}</div>
          </div>
          <div style="background: rgba(5, 12, 22, 0.65); border: 1px solid rgba(148, 163, 184, 0.14); padding: 12px; border-radius: 10px;">
            <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; margin-bottom: 4px;">FriMi</div>
            <div style="font-size: 13px; font-family: monospace; color: #a855f7;">${escapeText(data.paymentMethods.frimi)}</div>
          </div>
          <div style="background: rgba(5, 12, 22, 0.65); border: 1px solid rgba(148, 163, 184, 0.14); padding: 12px; border-radius: 10px;">
            <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; margin-bottom: 4px;">iPay</div>
            <div style="font-size: 13px; font-family: monospace; color: #ef4444;">${escapeText(data.paymentMethods.ipay)}</div>
          </div>
          <div style="background: rgba(5, 12, 22, 0.65); border: 1px solid rgba(148, 163, 184, 0.14); padding: 12px; border-radius: 10px;">
            <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; margin-bottom: 4px;">WhatsApp Support</div>
            <div style="font-size: 13px; font-family: monospace; color: #22c55e;">${escapeText(data.paymentMethods.whatsapp)}</div>
          </div>
        ` : '<div style="font-size: 13px; color: #64748b;">Payment details unavailable.</div>'}
      </div>
    </section>

    <!-- Operational Tickets & Alerts Section -->
    <div class="operational-grid">
      <div class="card" id="section-tickets">
        <h3 style="font-size: 15px; font-weight: 700; margin-bottom: 12px; color: #f8fafc;">
          🎫 Support Tickets Queue
        </h3>
        <p style="font-size: 13px; color: #94a3b8; margin-bottom: 12px;">
          User requests submitted via the Telegram <code>/ticket</code> command.
        </p>
        <div style="font-size: 13px; color: #64748b;">
          ${tickets.length === 0 ? 'No open support tickets in queue.' : `${tickets.length} active tickets recorded.`}
        </div>
      </div>

      <div class="card" id="section-alerts">
        <h3 style="font-size: 15px; font-weight: 700; margin-bottom: 12px; color: #f8fafc;">
          🛡️ Operational Integrity
        </h3>
        <p style="font-size: 13px; color: #94a3b8; margin-bottom: 12px;">
          D1 SQLite database active, rate limiting enabled, and cryptographic fraud detection online.
        </p>
        <div style="font-size: 13px; color: ${alerts.length === 0 ? '#10b981' : '#f59e0b'};">
          ${alerts.length === 0 ? '✓ All financial operations and bot webhooks running normal.' : `⚠️ ${alerts.length} operational alerts pending review.`}
        </div>
      </div>
    </div>
  </div>

  <nav class="mobile-dashboard-nav" aria-label="Dashboard quick navigation">
    <a href="#admin-header"><span aria-hidden="true">⌂</span><span>Overview</span></a>
    <a href="#section-trends"><span aria-hidden="true">⌁</span><span>Analytics</span></a>
    <a href="#section-r2-analytics"><span aria-hidden="true">◈</span><span>Storage</span></a>
    <a href="#section-tickets"><span aria-hidden="true">✉</span><span>Support</span></a>
  </nav>

  <script${nonceAttr}>
  (function(){
    // Set absolute Privacy Policy URL for current host
    var privacyBox = document.getElementById("copy-privacy-box");
    if (privacyBox) {
      privacyBox.textContent = window.location.origin + "/privacy";
    }

    // Telegram Bot ping
    var badge = document.getElementById("admin-bot-badge");
    var dot = document.getElementById("admin-bot-dot");
    var text = document.getElementById("admin-bot-text");
    function pingBot() {
      if (text) text.textContent = "Bot: Pinging...";
      if (dot) dot.style.background = "#facc15";
      fetch("/api/bot/status", { cache: "no-store" })
        .then(function(r){ return r.ok ? r.json() : null; })
        .then(function(d){
          if (d && d.ok && d.status === "connected") {
            if (text) text.textContent = "Bot: Connected (" + (d.pingMs ? d.pingMs + "ms" : "OK") + ")";
            if (dot) dot.style.background = "#10b981";
            if (badge) {
              badge.style.background = "rgba(16, 185, 129, 0.12)";
              badge.style.color = "#10b981";
              badge.style.borderColor = "rgba(16, 185, 129, 0.28)";
            }
          } else if (d && d.status === "not_configured") {
            if (text) text.textContent = "Bot: Unconfigured";
            if (dot) dot.style.background = "#f59e0b";
            if (badge) {
              badge.style.background = "rgba(245, 158, 11, 0.12)";
              badge.style.color = "#f59e0b";
              badge.style.borderColor = "rgba(245, 158, 11, 0.28)";
            }
          } else {
            if (text) text.textContent = "Bot: Offline";
            if (dot) dot.style.background = "#ef4444";
            if (badge) {
              badge.style.background = "rgba(239, 68, 68, 0.12)";
              badge.style.color = "#ef4444";
              badge.style.borderColor = "rgba(239, 68, 68, 0.28)";
            }
          }
        })
        .catch(function(){
          if (text) text.textContent = "Bot: Unreachable";
          if (dot) dot.style.background = "#ef4444";
        });
    }
    if (badge) badge.addEventListener("click", pingBot);
    pingBot();

    // R2 Analytics & Dashboard Periodic Polling Engine
    var pollIntervalMs = 15000;
    var pollTimer = null;
    var isPollingInProgress = false;
    var r2AnalyticsContinuation = ${JSON.stringify(r2.continuation || null)};
    var isTabActive = !document.hidden;

    var intervalSelect = document.getElementById("polling-interval-select");
    var manualPollBtn = document.getElementById("btn-manual-poll");
    var spinnerIcon = document.getElementById("poll-spinner-icon");
    var pollBadge = document.getElementById("polling-status-badge");
    var pollDot = document.getElementById("polling-dot");
    var pollStatusText = document.getElementById("polling-status-text");
    var lastSyncText = document.getElementById("r2-last-sync-time");

    function setPollingUI(state) {
      if (!pollDot || !pollStatusText) return;
      if (state === "syncing") {
        if (spinnerIcon) spinnerIcon.classList.add("spinning");
        pollDot.style.background = "#38bdf8";
        pollStatusText.textContent = "Syncing...";
      } else if (state === "paused") {
        if (spinnerIcon) spinnerIcon.classList.remove("spinning");
        pollDot.style.background = "#94a3b8";
        pollStatusText.textContent = "Polling: Paused";
        if (pollBadge) {
          pollBadge.style.background = "rgba(148, 163, 184, 0.12)";
          pollBadge.style.color = "#94a3b8";
          pollBadge.style.borderColor = "rgba(148, 163, 184, 0.25)";
        }
      } else if (state === "error") {
        if (spinnerIcon) spinnerIcon.classList.remove("spinning");
        pollDot.style.background = "#f59e0b";
        pollStatusText.textContent = "Retrying...";
      } else if (state === "expired") {
        if (spinnerIcon) spinnerIcon.classList.remove("spinning");
        pollDot.style.background = "#ef4444";
        pollStatusText.textContent = "Session Expired";
        if (pollBadge) {
          pollBadge.style.background = "rgba(239, 68, 68, 0.12)";
          pollBadge.style.color = "#ef4444";
          pollBadge.style.borderColor = "rgba(239, 68, 68, 0.28)";
        }
      } else { // active
        if (spinnerIcon) spinnerIcon.classList.remove("spinning");
        pollDot.style.background = "#10b981";
        var sec = Math.round(pollIntervalMs / 1000);
        pollStatusText.textContent = "Auto-Poll: " + sec + "s";
        if (pollBadge) {
          pollBadge.style.background = "rgba(16, 185, 129, 0.12)";
          pollBadge.style.color = "#10b981";
          pollBadge.style.borderColor = "rgba(16, 185, 129, 0.25)";
        }
      }
    }

    function triggerHighlight(elementId) {
      var el = document.getElementById(elementId);
      if (el) {
        el.classList.remove("flash-highlight");
        void el.offsetWidth;
        el.classList.add("flash-highlight");
      }
    }

    function refreshR2Dashboard() {
      if (isPollingInProgress) return;
      isPollingInProgress = true;
      setPollingUI("syncing");

      var searchParams = new URLSearchParams(window.location.search);
      var days = searchParams.get("days") || "7";
      var metric = searchParams.get("metric") || "volume";

      var analyticsUrl = "/api/admin/r2-analytics?days=" + encodeURIComponent(days) + "&metric=" + encodeURIComponent(metric);
      fetch(analyticsUrl, {
        cache: "no-store",
        headers: {
          "Accept": "application/json",
          ...(r2AnalyticsContinuation ? { "X-R2-Analytics-Continuation": r2AnalyticsContinuation } : {})
        }
      })
      .then(function(res) {
        if (res.status === 401 || res.status === 403) {
          setPollingUI("expired");
          stopPolling();
          return null;
        }
        if (res.status === 400) {
          r2AnalyticsContinuation = null;
          throw new Error("Invalid analytics continuation; restarting on next poll");
        }
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function(data) {
        if (!data || !data.ok) return;
        if (data.r2) {
          r2AnalyticsContinuation = data.r2.continuation || null;
          var scanStatusEl = document.getElementById("r2-last-sync-time");
          if (scanStatusEl) {
            scanStatusEl.textContent = data.r2.scanComplete
              ? "Last synced: " + new Date().toLocaleTimeString()
              : "Scanning " + (data.r2.objectsProcessed || 0).toLocaleString() + " objects · " + (data.r2.pagesProcessed || 0) + " pages this batch";
          }
        }

        // 1. Update R2 Storage Analytics card
        if (data.r2) {
          var r = data.r2;
          var countEl = document.getElementById("r2-receipts-count");
          var sizeEl = document.getElementById("r2-receipts-size");
          var totalSizeEl = document.getElementById("r2-total-size");
          var totalObjEl = document.getElementById("r2-total-objects");
          var bucketEl = document.getElementById("r2-bucket-name");
          var lastUpEl = document.getElementById("r2-last-upload");
          var statusEl = document.getElementById("r2-engine-status");
          var dotEl = document.getElementById("r2-engine-dot");
          var subEl = document.getElementById("r2-engine-sub");

          if (countEl) countEl.textContent = (r.receiptsCount || 0).toLocaleString();
          if (sizeEl) sizeEl.textContent = (r.receiptsFormattedSize || "0 B") + " verified slips";
          if (totalSizeEl) totalSizeEl.textContent = r.totalFormattedSize || "0 B";
          if (totalObjEl) totalObjEl.textContent = (r.totalObjects || 0).toLocaleString() + " objects (slips + logs)";
          if (bucketEl && r.bucket) bucketEl.textContent = r.bucket;
          if (statusEl) statusEl.textContent = r.configured ? "R2 Connected" : "R2 Standby";
          if (dotEl) dotEl.style.background = r.configured ? "#10b981" : "#f59e0b";
          if (subEl) subEl.textContent = r.configured ? "Direct binding active" : "Fallback / Unconfigured";
          if (lastUpEl) {
            lastUpEl.textContent = r.lastReceiptUploadedAt ? new Date(r.lastReceiptUploadedAt).toLocaleTimeString() : "No uploads yet";
          }
          triggerHighlight("card-r2-receipts");
          triggerHighlight("card-r2-storage");
        }

        // 2. Update KPI Grid cards
        if (data.stats) {
          var s = data.stats;
          var usersVal = document.querySelector("#kpi-users .kpi-value");
          var usersSub = document.querySelector("#kpi-users .kpi-sub");
          var depVal = document.querySelector("#kpi-deposits .kpi-value");
          var depSub = document.querySelector("#kpi-deposits .kpi-sub");
          var wdVal = document.querySelector("#kpi-withdrawals .kpi-value");
          var wdSub = document.querySelector("#kpi-withdrawals .kpi-sub");
          var netVal = document.querySelector("#kpi-net .kpi-value");

          if (usersVal) usersVal.textContent = (s.totalUsers || 0).toLocaleString();
          if (usersSub) usersSub.textContent = "+" + (s.todayUsers || 0).toLocaleString() + " today";
          if (depVal) depVal.textContent = "LKR " + (s.approvedDepositsVolume || 0).toLocaleString();
          if (depSub) depSub.textContent = (s.approvedDepositsCount || 0).toLocaleString() + " approved · " + (s.pendingDeposits || 0) + " pending";
          if (wdVal) wdVal.textContent = "LKR " + (s.approvedWithdrawalsVolume || 0).toLocaleString();
          if (wdSub) wdSub.textContent = (s.approvedWithdrawalsCount || 0).toLocaleString() + " approved · " + (s.pendingWithdrawals || 0) + " pending";
          if (netVal) {
            var net = (s.approvedDepositsVolume || 0) - (s.approvedWithdrawalsVolume || 0);
            netVal.textContent = "LKR " + net.toLocaleString();
            netVal.style.color = net >= 0 ? "#10b981" : "#f43f5e";
          }
        }

        // 3. Update Window Trends Summary row
        if (data.summary) {
          var sum = data.summary;
          var depRow = document.getElementById("summary-dep-vol");
          var wdRow = document.getElementById("summary-wd-vol");
          var netRow = document.getElementById("summary-net-vol");
          var actRow = document.getElementById("summary-activity");
          if (depRow) depRow.textContent = "LKR " + (sum.totalDepositVolume || 0).toLocaleString();
          if (wdRow) wdRow.textContent = "LKR " + (sum.totalWithdrawalVolume || 0).toLocaleString();
          if (netRow) {
            var netV = sum.netVolume || 0;
            netRow.textContent = (netV >= 0 ? "+" : "") + "LKR " + netV.toLocaleString();
            netRow.style.color = netV >= 0 ? "#10b981" : "#f43f5e";
          }
          if (actRow) {
            var txs = (sum.totalDepositCount || 0) + (sum.totalWithdrawalCount || 0);
            actRow.textContent = txs + " transactions";
          }
        }

        // 4. Update Odds Budget & Tips Performance metrics
        if (data.oddsBudget) {
          var ob = data.oddsBudget;
          var obUsed = Number(ob.totalUsed || 0);
          var obCap = Number(ob.totalBudget || 1000);
          var obRem = Number(ob.remaining != null ? ob.remaining : Math.max(0, obCap - obUsed));
          var obPct = Math.min(100, Math.round((obUsed / Math.max(1, obCap)) * 100));
          var obColor = obUsed >= 950 ? "#f43f5e" : obUsed >= 800 ? "#f59e0b" : "#10b981";
          var obUsedEl = document.getElementById("odds-budget-used");
          var obRemEl = document.getElementById("odds-budget-remaining");
          var obBarEl = document.getElementById("odds-budget-bar");
          var obTierEl = document.getElementById("odds-budget-tier");
          if (obUsedEl) { obUsedEl.textContent = obUsed.toLocaleString() + " / " + obCap.toLocaleString(); obUsedEl.style.color = obColor; }
          if (obRemEl) obRemEl.textContent = obRem.toLocaleString() + " credits remaining (" + obPct + "% used)";
          if (obBarEl) { obBarEl.style.width = obPct + "%"; obBarEl.style.background = obColor; }
          if (obTierEl) obTierEl.textContent = ob.tier || "NORMAL";
          ["tips", "scores", "odds_refresh", "on_demand"].forEach(function(bkKey) {
            var bk = ob.buckets && ob.buckets[bkKey];
            if (!bk) return;
            var bkPct = Math.min(100, Math.round((Number(bk.used || 0) / Math.max(1, Number(bk.cap || 1))) * 100));
            var valEl = document.getElementById("bucket-" + bkKey + "-val");
            var barEl = document.getElementById("bucket-" + bkKey + "-bar");
            var callsEl = document.getElementById("bucket-" + bkKey + "-calls");
            if (valEl) valEl.textContent = bk.used + " / " + bk.cap;
            if (barEl) barEl.style.width = bkPct + "%";
            if (callsEl) callsEl.textContent = bk.calls + " API requests this month";
          });
        }

        if (data.tipsPerformance && data.tipsPerformance.days7) {
          var tp = data.tipsPerformance;
          var pToday = document.getElementById("perf-today-winrate");
          var p7d = document.getElementById("perf-7d-winrate");
          var p7dRoi = document.getElementById("perf-7d-roi");
          var p30d = document.getElementById("perf-30d-winrate");
          if (pToday && tp.today) pToday.textContent = Number(tp.today.pickWinRatePct || 0).toFixed(1) + "%";
          if (p7d) p7d.textContent = Number(tp.days7.pickWinRatePct || 0).toFixed(1) + "%";
          if (p7dRoi) {
            var uSign = tp.days7.netUnits >= 0 ? "+" : "";
            var rSign = tp.days7.roiPct >= 0 ? "+" : "";
            p7dRoi.textContent = tp.days7.wonPicks + "W - " + tp.days7.lostPicks + "L · ROI " + rSign + Number(tp.days7.roiPct || 0).toFixed(1) + "% (" + uSign + Number(tp.days7.netUnits || 0).toFixed(2) + "u)";
          }
          if (p30d && tp.days30) p30d.textContent = Number(tp.days30.pickWinRatePct || 0).toFixed(1) + "%";
        }

        if (lastSyncText && data.r2) {
          lastSyncText.textContent = data.r2.scanComplete
            ? "Last synced: " + new Date().toLocaleTimeString()
            : "Scanning " + (data.r2.objectsProcessed || 0).toLocaleString() + " objects · " + (data.r2.pagesProcessed || 0) + " pages this batch";
        }
        if (pollIntervalMs > 0) {
          setPollingUI("active");
        }
      })
      .catch(function(err) {
        console.warn("[R2 Polling Warning] Details omitted.");
        if (pollIntervalMs > 0) {
          setPollingUI("error");
        }
      })
      .finally(function() {
        isPollingInProgress = false;
      });
    }

    function startPolling() {
      stopPolling();
      if (pollIntervalMs > 0) {
        setPollingUI("active");
        pollTimer = setInterval(function() {
          if (isTabActive && pollIntervalMs > 0) {
            refreshR2Dashboard();
          }
        }, pollIntervalMs);
      } else {
        setPollingUI("paused");
      }
    }

    function stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    if (intervalSelect) {
      intervalSelect.addEventListener("change", function() {
        pollIntervalMs = parseInt(intervalSelect.value, 10) || 0;
        if (pollIntervalMs > 0) {
          startPolling();
          refreshR2Dashboard();
        } else {
          stopPolling();
          setPollingUI("paused");
        }
      });
    }

    if (manualPollBtn) {
      manualPollBtn.addEventListener("click", function() {
        refreshR2Dashboard();
        if (pollIntervalMs > 0) {
          startPolling();
        }
      });
    }

    document.addEventListener("visibilitychange", function() {
      isTabActive = !document.hidden;
      if (isTabActive && pollIntervalMs > 0) {
        refreshR2Dashboard();
      }
    });

    // CSP-safe clipboard copy handlers for BotFather profile cards
    document.querySelectorAll("[data-copy-target], [data-copy-path]").forEach(function(btn) {
      btn.addEventListener("click", function() {
        var targetId = btn.getAttribute("data-copy-target");
        var copyPath = btn.getAttribute("data-copy-path");
        var defaultLabel = btn.getAttribute("data-copy-label") || btn.textContent || "Copy";
        var text = "";
        if (targetId) {
          var box = document.getElementById(targetId);
          text = box ? (box.innerText || box.textContent || "") : "";
        } else if (copyPath) {
          text = window.location.origin + copyPath;
        }
        if (!text || !navigator.clipboard) return;
        navigator.clipboard.writeText(text).then(function() {
          btn.textContent = "✓ Copied!";
          setTimeout(function() {
            btn.textContent = defaultLabel;
          }, 2000);
        });
      });
    });

    // BotFather Description Photo upload (auto center-crop to 640x360 JPEG) & reset
    var descFileInput = document.getElementById("bot-desc-file-input");
    var changeDescBtn = document.getElementById("btn-change-desc-photo");
    var resetDescBtn = document.getElementById("btn-reset-desc-photo");
    var descStatusEl = document.getElementById("bot-desc-upload-status");
    var descPreviewImg = document.getElementById("bot-desc-preview-img");
    var descPreviewLink = document.getElementById("bot-desc-preview-link");
    var descDownloadTop = document.getElementById("bot-desc-download-top");
    var descDownloadCard = document.getElementById("bot-desc-download-card");

    function setDescStatus(msg, color) {
      if (!descStatusEl) return;
      descStatusEl.textContent = msg;
      descStatusEl.style.color = color || "#94a3b8";
    }

    function applyDescPhotoUrl(url) {
      if (descPreviewImg) descPreviewImg.src = url;
      if (descPreviewLink) descPreviewLink.href = url;
      if (descDownloadTop) descDownloadTop.href = url;
      if (descDownloadCard) descDownloadCard.href = url;
    }

    if (changeDescBtn && descFileInput) {
      changeDescBtn.addEventListener("click", function() {
        descFileInput.value = "";
        descFileInput.click();
      });

      descFileInput.addEventListener("change", function() {
        var file = descFileInput.files && descFileInput.files[0];
        if (!file) return;
        setDescStatus("Resizing to 640×360 JPEG and uploading...", "#38bdf8");
        changeDescBtn.disabled = true;

        var reader = new FileReader();
        reader.onerror = function() {
          changeDescBtn.disabled = false;
          setDescStatus("Could not read selected image.", "#f87171");
        };
        reader.onload = function() {
          var img = new Image();
          img.onerror = function() {
            changeDescBtn.disabled = false;
            setDescStatus("Invalid image file. Please choose a JPEG, PNG, or WebP.", "#f87171");
          };
          img.onload = function() {
            var targetW = 640;
            var targetH = 360;
            var canvas = document.createElement("canvas");
            canvas.width = targetW;
            canvas.height = targetH;
            var ctx = canvas.getContext("2d");
            if (!ctx) {
              changeDescBtn.disabled = false;
              setDescStatus("Canvas not supported in this browser.", "#f87171");
              return;
            }
            var srcRatio = img.width / img.height;
            var dstRatio = targetW / targetH;
            var sx = 0, sy = 0, sw = img.width, sh = img.height;
            if (srcRatio > dstRatio) {
              sw = img.height * dstRatio;
              sx = (img.width - sw) / 2;
            } else {
              sh = img.width / dstRatio;
              sy = (img.height - sh) / 2;
            }
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
            canvas.toBlob(function(blob) {
              if (!blob) {
                changeDescBtn.disabled = false;
                setDescStatus("Failed to encode 640×360 JPEG.", "#f87171");
                return;
              }
              fetch("/api/admin/bot/description-photo", {
                method: "POST",
                headers: { "Content-Type": "image/jpeg" },
                body: blob
              })
              .then(function(res) { return res.json().then(function(d) { return { ok: res.ok, data: d }; }); })
              .then(function(result) {
                changeDescBtn.disabled = false;
                if (!result.ok || !result.data || !result.data.ok) {
                  setDescStatus((result.data && result.data.error) || "Upload failed.", "#f87171");
                  return;
                }
                applyDescPhotoUrl(result.data.url || ("/bot-description-640x360.jpg?v=" + Date.now()));
                setDescStatus("✓ Saved custom 640×360 photo! Download JPG and send it to @BotFather (/setdescriptionphoto).", "#10b981");
              })
              .catch(function() {
                changeDescBtn.disabled = false;
                setDescStatus("Network error while uploading image.", "#f87171");
              });
            }, "image/jpeg", 0.9);
          };
          img.src = String(reader.result || "");
        };
        reader.readAsDataURL(file);
      });
    }

    if (resetDescBtn) {
      resetDescBtn.addEventListener("click", function() {
        resetDescBtn.disabled = true;
        setDescStatus("Restoring default 640×360 photo...", "#38bdf8");
        fetch("/api/admin/bot/description-photo", { method: "DELETE" })
          .then(function(res) { return res.json().then(function(d) { return { ok: res.ok, data: d }; }); })
          .then(function(result) {
            resetDescBtn.disabled = false;
            if (!result.ok || !result.data || !result.data.ok) {
              setDescStatus((result.data && result.data.error) || "Reset failed.", "#f87171");
              return;
            }
            applyDescPhotoUrl(result.data.url || ("/bot-description-640x360.jpg?v=" + Date.now()));
            setDescStatus("✓ Restored default 640×360 photo.", "#10b981");
          })
          .catch(function() {
            resetDescBtn.disabled = false;
            setDescStatus("Network error while resetting photo.", "#f87171");
          });
      });
    }

    // Admin write actions for Settlement & Controlled Odds Refresh (CSP-safe event listeners)
    var settleBtn = document.getElementById("btn-settle-tips");
    var refreshOddsBtn = document.getElementById("btn-refresh-odds");
    var oddsActionStatus = document.getElementById("odds-action-status");

    function setOddsActionStatus(msg, color) {
      if (!oddsActionStatus) return;
      oddsActionStatus.textContent = msg;
      oddsActionStatus.style.color = color || "#94a3b8";
    }

    if (settleBtn) {
      settleBtn.addEventListener("click", function() {
        settleBtn.disabled = true;
        setOddsActionStatus("Running pending tip settlement sweep...", "#38bdf8");
        fetch("/api/tips/settle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ maxPosts: 10 })
        })
          .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, data: d }; }); })
          .then(function(res) {
            settleBtn.disabled = false;
            if (!res.ok || !res.data || !res.data.ok) {
              setOddsActionStatus((res.data && res.data.error) || "Settlement sweep failed.", "#f87171");
              return;
            }
            var s = res.data.summary || {};
            setOddsActionStatus("Settled " + (s.settledPosts || 0) + " posts / " + (s.settledPicks || 0) + " picks.", "#10b981");
            refreshR2Dashboard();
          })
          .catch(function() {
            settleBtn.disabled = false;
            setOddsActionStatus("Network error while settling tips.", "#f87171");
          });
      });
    }

    if (refreshOddsBtn) {
      refreshOddsBtn.addEventListener("click", function() {
        refreshOddsBtn.disabled = true;
        setOddsActionStatus("Refreshing Best Odds snapshot (1 credit)...", "#38bdf8");
        fetch("/api/admin/odds-refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({})
        })
          .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, status: r.status, data: d }; }); })
          .then(function(res) {
            refreshOddsBtn.disabled = false;
            if (!res.ok || !res.data || !res.data.ok) {
              setOddsActionStatus((res.data && res.data.error) || ("Blocked (" + res.status + ")"), "#fbbf24");
              return;
            }
            setOddsActionStatus("Refreshed " + (res.data.itemsCount || 0) + " match snapshots.", "#10b981");
            refreshR2Dashboard();
          })
          .catch(function() {
            refreshOddsBtn.disabled = false;
            setOddsActionStatus("Network error while refreshing odds.", "#f87171");
          });
      });
    }

    // Initialize auto-polling
    startPolling();
  })();
  </script>
</body>
</html>`;
}
