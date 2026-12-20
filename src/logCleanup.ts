// Review-only retention inventory. Never delete historical objects before an approved policy.
import { isR2Configured, listObjects } from "./storage";
import type { Env } from "./types";

export interface CleanupResult {
  success: boolean;
  dryRun: true;
  retentionDays: number;
  cutoffDate: string;
  totalScanned: number;
  eligibleCount: number;
  eligibleBytes: number;
  totalDeleted: 0;
  bytesFreed: 0;
  errors: string[];
  durationMs: number;
  timestamp: string;
  message: string;
}

let lastCleanupResult: CleanupResult | null = null;
let isCleanupRunning = false;
const MAX_PAGES = 100;

export function getLastCleanupResult(): CleanupResult | null {
  return lastCleanupResult;
}

export function isValidRetentionDays(days: unknown): days is number {
  return typeof days === "number" && Number.isSafeInteger(days) && days >= 30 && days <= 3650;
}

/** Counts eligible error-log objects only. Preserves transaction logs and receipts. */
export async function cleanupOldR2Logs(env: Env, retentionDays = 30): Promise<CleanupResult> {
  const start = Date.now();
  const validDays = isValidRetentionDays(retentionDays);
  const cutoff = start - (validDays ? retentionDays : 30) * 86400000;
  const result: CleanupResult = {
    success: false, dryRun: true, retentionDays: validDays ? retentionDays : 30,
    cutoffDate: new Date(cutoff).toISOString(), totalScanned: 0, eligibleCount: 0,
    eligibleBytes: 0, totalDeleted: 0, bytesFreed: 0, errors: [],
    durationMs: 0, timestamp: new Date(start).toISOString(), message: "",
  };
  function finish(message: string, error?: string) {
    if (error) result.errors.push(error);
    result.success = !result.errors.length;
    result.message = message;
    result.durationMs = Date.now() - start;
    return result;
  }
  if (!validDays) return finish("Invalid retention period.", "Expected an integer between 30 and 3650 days.");
  if (isCleanupRunning) return finish("Inventory already running.", "Concurrent inventory is not allowed.");
  if (!isR2Configured(env)) return finish("Storage not configured.", "No R2 configured.");
  isCleanupRunning = true;
  try {
    let cursor: string | undefined;
    const cursors = new Set<string>();
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await listObjects(env, "logs/errors/", cursor);
      result.totalScanned += page.objects.length;
      for (const obj of page.objects) {
        // Require the actual upload timestamp and the expected namespace and shape.
        // Never infer age from an object key, which could predate its upload.
        if (!/^logs\/errors\/\d{4}\/\d{2}\/\d{2}\/[^/]+\.json$/.test(obj.key)) continue;
        const uploaded = obj.uploaded?.getTime();
        if (uploaded === undefined || !Number.isFinite(uploaded) || uploaded >= cutoff) continue;
        result.eligibleCount++;
        if (Number.isSafeInteger(obj.size) && obj.size >= 0) result.eligibleBytes += obj.size;
      }
      if (!page.truncated) return finish("Inventory only; no objects deleted.");
      if (!page.cursor || cursors.has(page.cursor)) return finish("Inventory incomplete; no objects deleted.", "Invalid pagination cursor.");
      cursors.add(page.cursor);
      cursor = page.cursor;
    }
    return finish("Inventory incomplete; no objects deleted.", "Page limit reached.");
  } catch {
    return finish("Inventory failed; no objects deleted.", "Storage inventory failed; details omitted.");
  } finally {
    lastCleanupResult = result;
    isCleanupRunning = false;
  }
}
