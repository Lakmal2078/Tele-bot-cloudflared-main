import type { D1Database } from "./types";

// Approved requests are a proxy only. The operator settles commission separately.
export async function getFinanceReview(db: D1Database, now = new Date()) {
  const month = new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 7);
  const totals = async (table: "deposits" | "withdrawals") => {
    const row = await db.prepare(`
      SELECT COALESCE(SUM(CASE WHEN status='PENDING' THEN amount ELSE 0 END),0) AS pending,
        COALESCE(SUM(CASE WHEN status='APPROVED'
          AND strftime('%Y-%m',created_at,'+330 minutes')=? THEN amount ELSE 0 END),0) AS approved,
        COALESCE(SUM(CASE WHEN typeof(amount) <> 'integer' OR amount <= 0
          OR strftime('%Y-%m',created_at,'+330 minutes') IS NULL THEN 1 ELSE 0 END),0) AS invalid
      FROM ${table} WHERE deleted_at IS NULL AND status IN ('PENDING','APPROVED')
    `).bind(month).first<{pending:number; approved:number; invalid:number}>();
    if (!row || row.invalid !== 0 || ![row.pending, row.approved].every(n => Number.isSafeInteger(n) && n >= 0)) {
      throw new Error("Invalid finance totals");
    }
    return { pending: row.pending, approved: row.approved };
  };
  const [deposits, withdrawals] = await Promise.all([totals("deposits"), totals("withdrawals")]);
  const weighted = deposits.approved * 5 + withdrawals.approved * 2;
  if (!Number.isSafeInteger(weighted)) throw new Error("Commission exceeds safe range");
  return { month, deposits, withdrawals, estimate: Math.round(weighted / 100) };
}

type Review = Awaited<ReturnType<typeof getFinanceReview>>;

export function financePanel(review: Review | undefined, nonceAttr: string) {
  if (!review) return '<p role="alert">Finance review unavailable. Verify the ledger before relying on totals.</p>';
  const money = (cents: number) => "LKR " + (cents / 100).toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
  return `<section class="kpi-card" id="finance-review">
    <h2>Monthly commission review · ${review.month} (Sri Lanka)</h2>
    <p>Approved requests created this month · Deposits ${money(review.deposits.approved)} × 5% · Withdrawals ${money(review.withdrawals.approved)} × 2%</p>
    <p><strong>Estimated commission ${money(review.estimate)}</strong> · Unverified. Exclude from available funds until paid. Compare with the monthly statement.</p>
    <p>All open requests · Deposits ${money(review.deposits.pending)} · Withdrawals ${money(review.withdrawals.pending)}</p>
    <p>Snapshot at page load. Reload to refresh. Enter verified balances in LKR below. Values stay on this page.</p>
    <div class="finance-balances">
      <label>Agent balance <input id="agent-funds" type="number" min="0" step="0.01" autocomplete="off"></label>
      <label>Available bank funds <input id="bank-funds" type="number" min="0" step="0.01" autocomplete="off"></label>
    </div>
    <p role="status" id="coverage">Coverage unknown until both balances are entered.</p>
    <script${nonceAttr}>
    (() => {
      const agent = document.getElementById("agent-funds");
      const bank = document.getElementById("bank-funds");
      const result = document.getElementById("coverage");
      function check() {
        const balances = [agent,bank].map(input => Math.round(input.valueAsNumber * 100));
        if (![agent,bank].every(input => input.validity.valid) || !balances.every(Number.isSafeInteger)) {
          result.textContent = "Enter both non-negative balances to check coverage.";
          return;
        }
        const gaps = [${review.deposits.pending}, ${review.withdrawals.pending}].map((due,i) => Math.max(0, due - balances[i]));
        result.textContent = gaps.some(Boolean)
          ? "Shortfall on open requests · Agent LKR " + (gaps[0]/100).toFixed(2) + " · Bank LKR " + (gaps[1]/100).toFixed(2)
          : "Balances cover the displayed requests only. Check other liabilities separately.";
      }
      agent.addEventListener("input", check);
      bank.addEventListener("input", check);
    })();
    </script>
  </section>`;
}
