import type { D1Database, R2ObjectSummary } from "./types";

export const RETENTION_DAYS = 90;
const DAY_MS = 86_400_000;

// There is no transaction-to-ticket relation in the current schema. Hold all
// records for a user with an unresolved ticket or any pending transaction.
export const HELD_USERS = `
  WITH held_users AS (
    SELECT user_id FROM support_tickets WHERE status IN ('OPEN', 'PENDING')
    UNION SELECT user_id FROM deposits WHERE status = 'PENDING'
    UNION SELECT user_id FROM withdrawals WHERE status = 'PENDING'
  )
`;

// Start at the latest known transaction activity, not its original creation.
// Missing/invalid timestamps fail closed, and soft deletion does not end a hold.
const OLD_TERMINAL = `
  t.status IN ('APPROVED', 'REJECTED')
  AND julianday(t.created_at) <= julianday(?1)
  AND (t.updated_at IS NULL OR julianday(t.updated_at) <= julianday(?1))
  AND (t.deleted_at IS NULL OR julianday(t.deleted_at) <= julianday(?1))
`;

export function cutoffAt(now: Date): string {
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid retention review date");
  return new Date(now.getTime() - RETENTION_DAYS * DAY_MS).toISOString();
}

interface CountRow { eligible: number; held: number }
async function countReview(db: D1Database, query: string, cutoff: string): Promise<CountRow> {
  const row = await db.prepare(query).bind(cutoff).first<CountRow>();
  if (!row) throw new Error("Retention review returned no counts");
  return row;
}

const counts = (from: string, old: string) => `
  ${HELD_USERS}
  SELECT COUNT(CASE WHEN h.user_id IS NULL THEN 1 END) AS eligible,
         COUNT(CASE WHEN h.user_id IS NOT NULL THEN 1 END) AS held
  FROM ${from} t LEFT JOIN held_users h ON h.user_id = t.user_id
  WHERE ${old}
`;

function currentReceiptKey(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, "https://retention.invalid");
    if (parsed.pathname !== "/api/admin/receipts" && parsed.pathname !== "/api/receipts/get") return null;
    return parsed.searchParams.get("key");
  } catch {
    return null;
  }
}

/**
 * Read-only review of a database and one supplied receipt inventory page.
 * No environment binding, cron, network call, delete, or raw identifier output.
 * "eligible" means a candidate for further review, NOT authorization to purge.
 */
export async function reviewRetention(
  db: D1Database,
  receiptInventory: readonly R2ObjectSummary[],
  now = new Date()
) {
  if (receiptInventory.length > 1000) throw new Error("Review one receipt inventory page at a time");
  const cutoff = cutoffAt(now);
  const [deposits, payouts, analytics, channelEvents, audit, adminActions, payoutKeys] = await Promise.all([
    countReview(db, counts("deposits", OLD_TERMINAL), cutoff),
    countReview(db, counts("withdrawals", OLD_TERMINAL), cutoff),
    countReview(db, counts("analytics_events", "julianday(t.created_at) <= julianday(?1)"), cutoff),
    countReview(db, counts("channel_member_events", "julianday(t.occurred_at) <= julianday(?1)"), cutoff),
    countReview(db, counts("financial_audit", "julianday(t.created_at) <= julianday(?1)"), cutoff),
    countReview(db, counts("(SELECT target_user_id AS user_id, created_at FROM admin_actions)", "julianday(t.created_at) <= julianday(?1)"), cutoff),
    // Count explicit destination copies in legacy idempotency keys; no raw
    // account or key leaves the review. Already-cleared destination fields
    // cannot be checked this way and require separate migration review.
    countReview(db, counts("withdrawals", OLD_TERMINAL + " AND t.destination_account IS NOT NULL AND length(t.destination_account) > 0 AND instr(t.idempotency_key, t.destination_account) > 0"), cutoff),

  ]);
  const receipts = { eligible: 0, held: 0, recent: 0, manualReview: 0 };
  const seen = new Set<string>();
  for (const object of receiptInventory) {
    if (seen.has(object.key)) continue;
    seen.add(object.key);
    // Do not guess the owner of unrecognised, orphaned or legacy keys.
    const match = /^receipts\/deposit_(\d+)_(\d+)_[a-f0-9]{32}\.(?:jpg|png|webp|pdf)$/.exec(object.key);
    const objectTime = object.uploaded?.getTime();
    const keyTime = match ? Number(match[2]) : NaN;
    const id = match ? Number(match[1]) : NaN;
    if (!match || !Number.isSafeInteger(id) || id <= 0 || typeof objectTime !== "number" || !Number.isFinite(objectTime) || !Number.isSafeInteger(keyTime)) {
      receipts.manualReview++;
      continue;
    }
    if (Math.max(objectTime, keyTime) > Date.parse(cutoff)) {
      receipts.recent++;
      continue;
    }
    const row = await db.prepare(`
      ${HELD_USERS}
      SELECT t.r2_url, CASE WHEN h.user_id IS NOT NULL THEN 1 ELSE 0 END AS held,
         CASE WHEN ${OLD_TERMINAL} THEN 1 ELSE 0 END AS old_terminal
      FROM deposits t LEFT JOIN held_users h ON h.user_id = t.user_id
      WHERE t.id = ?2
    `).bind(cutoff, id).first<{ r2_url: string | null; held: number; old_terminal: number }>();
    if (!row || currentReceiptKey(row.r2_url) !== object.key) receipts.manualReview++;
    else if (row.held) receipts.held++;
    else if (!row.old_terminal) receipts.recent++;
    else receipts.eligible++;
  }

  return {
    mode: "dry-run" as const, cutoff, retentionDays: RETENTION_DAYS,
    deposits, payouts, analytics, channelEvents, receipts,
    // These records are deliberately durable today. Count, do not purge.
    durableAuditReview: { financialAudit: audit, adminActions },
    payoutKeyReview: payoutKeys,
  };
}
