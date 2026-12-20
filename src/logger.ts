import { isR2Configured, putObject } from "./storage";
import type { Env } from "./types";

/** Normalize field names so snake_case, camelCase and header spelling agree. */
const SENSITIVE_KEYS = new Set([
  "securitycode", "securitycodepepper", "password", "token", "bottoken",
  "secret", "webhooksecret", "adminapisecret", "apikey", "authorization",
  "destinationaccount", "accountnumber", "bankaccount", "otp", "pin",
  "phonenumber", "phone", "whatsappnumber", "email", "photofileid", "fileid",
  "idempotencykey", "playerid", "username", "adminusername", "fraudflags", "r2url", "receipturl",
]);

/** Redact nested objects and arrays with bounded traversal and cycle handling. */
export function redactSensitiveFields<T>(input: T): T {
  const seen = new WeakSet<object>();
  function walk(value: unknown, depth: number): unknown {
    if (value === null || typeof value !== "object") return value;
    if (depth >= 32 || seen.has(value)) return "[OMITTED]";
    seen.add(value);
    try {
      if (Array.isArray(value)) return value.map(item => walk(item, depth + 1));
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [
        key,
        SENSITIVE_KEYS.has(key.toLowerCase().replace(/[^a-z0-9]/g, "")) ? "[REDACTED]" : walk(item, depth + 1),
      ]));
    } finally {
      seen.delete(value);
    }
  }
  return walk(input, 0) as T;
}

export type TransactionCategory = "DEPOSIT" | "WITHDRAWAL";
export type TransactionAction = "CREATED" | "APPROVED" | "REJECTED";

export interface TransactionAuditData {
  category: TransactionCategory;
  action: TransactionAction;
  transactionId: number | string;
  userId: number;
  username?: string | null;
  playerId: string;
  amount: number;
  currency?: string;
  method: string;
  status: string;
  performedBy?: {
    adminId?: number;
    adminUsername?: string | null;
  };
  details?: Record<string, unknown>;
}

export interface TransactionAuditRecord {
  category: TransactionCategory;
  action: TransactionAction;
  transactionId: number | null;
  status: string;
  type: "TRANSACTION_AUDIT";
  eventId: string;
  timestamp: string;
  colomboTime: string;
  currency: string;
}

export interface BotErrorData {
  severity?: "ERROR" | "WARN" | "CRITICAL";
  source: string;
  message: string;
  stack?: string;
  errorDetails?: unknown;
  context?: {
    updateId?: number;
    userId?: number;
    username?: string | null;
    chatId?: number;
    flow?: string;
    payload?: unknown;
  };
}

export interface BotErrorRecord extends BotErrorData {
  type: "BOT_ERROR";
  eventId: string;
  timestamp: string;
  colomboTime: string;
  severity: "ERROR" | "WARN" | "CRITICAL";
}

function generateEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now()}_${Date.now().toString(36)}`;
}

function getColomboTime(date: Date = new Date()): string {
  try {
    return date.toLocaleString("si-LK", {
      timeZone: "Asia/Colombo",
      dateStyle: "medium",
      timeStyle: "medium",
    });
  } catch {
    return date.toISOString();
  }
}

function getDateFolder(date: Date = new Date()): { year: string; month: string; day: string } {
  return {
    year: String(date.getUTCFullYear()),
    month: String(date.getUTCMonth() + 1).padStart(2, "0"),
    day: String(date.getUTCDate()).padStart(2, "0"),
  };
}

/**
 * Captures structured transaction events and persists them to Cloudflare R2
 * under logs/transactions/YYYY/MM/DD/ for compliance, auditing, and ledger tracking.
 */
export async function logTransactionAudit(
  env: Env,
  data: TransactionAuditData,
  waitUntil?: (promise: Promise<unknown>) => void
): Promise<string | null> {
  const now = new Date();
  const eventId = generateEventId();
  const { year, month, day } = getDateFolder(now);

  // D1 is the durable audit source. Do not duplicate user IDs, payment details,
  // administrator identifiers, arbitrary notes, or receipt paths in R2 telemetry.
  const numericId = typeof data.transactionId === "number" ? data.transactionId : Number(data.transactionId);
  const fullRecord: TransactionAuditRecord = {
    type: "TRANSACTION_AUDIT",
    eventId,
    timestamp: now.toISOString(),
    colomboTime: getColomboTime(now),
    currency: "LKR",
    category: data.category === "WITHDRAWAL" ? "WITHDRAWAL" : "DEPOSIT",
    action: data.action === "APPROVED" || data.action === "REJECTED" ? data.action : "CREATED",
    transactionId: Number.isSafeInteger(numericId) && numericId > 0 ? numericId : null,
    status: ["PENDING", "APPROVED", "REJECTED"].includes(data.status) ? data.status : "UNKNOWN",
  };

  console.log(`[AUDIT_TRANSACTION] ${fullRecord.category} ${fullRecord.action} Status:${fullRecord.status}`);
  if (!isR2Configured(env)) return null;
  const key = `logs/transactions/${year}/${month}/${day}/tx_${eventId}.json`;

  const uploadTask = (async () => {
    try {
      await putObject(env, key, JSON.stringify(fullRecord, null, 2), "application/json; charset=utf-8");
      return key;
    } catch {
      console.error("[R2 Logger] Failed to upload transaction audit log.");
      return null;
    }
  })();

  if (waitUntil) {
    waitUntil(uploadTask);
  } else {
    uploadTask.catch(() => {});
  }

  return key;
}

/**
 * Captures structured bot errors and system faults, persisting them to Cloudflare R2
 * under logs/errors/YYYY/MM/DD/ for rapid debugging, RCA, and alerting.
 */
export async function logBotError(
  env: Env,
  data: BotErrorData,
  waitUntil?: (promise: Promise<unknown>) => void
): Promise<string | null> {
  const now = new Date();
  const eventId = generateEventId();
  const { year, month, day } = getDateFolder(now);

  const fullRecord: BotErrorRecord = redactSensitiveFields({
    type: "BOT_ERROR",
    eventId,
    timestamp: now.toISOString(),
    colomboTime: getColomboTime(now),
    severity: data.severity || "ERROR",
    source: data.source,
    message: "Error details omitted to protect customer data and credentials.",
    context: data.context?.updateId !== undefined ? { updateId: data.context.updateId } : undefined,
  });

  // Do not copy arbitrary error text, stack, or raw request data to the audit log.
  console.error(
    `[AUDIT_ERROR] Source:${fullRecord.source} Severity:${fullRecord.severity} ` +
      `Event:${eventId}`
  );

  if (!isR2Configured(env)) {
    return null;
  }

  const key = `logs/errors/${year}/${month}/${day}/err_${Date.now()}_${eventId.slice(0, 8)}.json`;

  const uploadTask = (async () => {
    try {
      await putObject(env, key, JSON.stringify(fullRecord, null, 2), "application/json; charset=utf-8");
      return key;
    } catch {
      console.error("[R2 Logger] Failed to upload error audit log.");
      return null;
    }
  })();

  if (waitUntil) {
    waitUntil(uploadTask);
  } else {
    uploadTask.catch(() => {});
  }

  return key;
}
