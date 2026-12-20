import { createHash, timingSafeEqual } from "node:crypto";
import { hasOddsApiKeys } from "./oddsKeys";
import { logConfigWarning } from "./logger";
import type { Env } from "./types";

const MIN_SECRET_LENGTH = 16;
const MIN_ADMIN_API_SECRET_LENGTH = 24;

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parsePositiveNumber(name: string, value: unknown, errors: string[]): number | null {
  if (!nonEmpty(value)) {
    errors.push(`${name} is required`);
    return null;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    errors.push(`${name} must be a positive number`);
    return null;
  }
  return parsed;
}

export interface TipQualityConfig {
  minConsensus: number;
  minValue: number;
  minBookmakers: number;
  maxStaleHours: number;
}

const TIP_QUALITY_DEFAULTS: TipQualityConfig = {
  // Free-plan tuned: wider kickoff window + slightly softer bookmaker floor
  minConsensus: 0.52,
  minValue: 0.01,
  minBookmakers: 2,
  maxStaleHours: 24,
};

function positiveEnvNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getTipQualityConfig(env: Partial<Env>): TipQualityConfig {
  const minConsensus = positiveEnvNumber(env.TIPS_MIN_CONSENSUS, TIP_QUALITY_DEFAULTS.minConsensus);
  const minValue = positiveEnvNumber(env.TIPS_MIN_VALUE, TIP_QUALITY_DEFAULTS.minValue);
  const minBookmakers = Math.max(1, Math.floor(positiveEnvNumber(env.TIPS_MIN_BOOKMAKERS, TIP_QUALITY_DEFAULTS.minBookmakers)));
  const maxStaleHours = positiveEnvNumber(env.TIPS_MAX_STALE_HOURS, TIP_QUALITY_DEFAULTS.maxStaleHours);
  return { minConsensus, minValue, minBookmakers, maxStaleHours };
}

/** Normalize a Sri Lankan mobile number without accepting arbitrary characters. */
export function normalizeWhatsAppNumber(raw: string | undefined): string | null {
  let digits = (raw || "").replace(/[\s()[\]{}-]/g, "").replace(/^(?:\+|00)/, "");
  if (/^07\d{8}$/.test(digits)) digits = "94" + digits.slice(1);
  return /^947\d{8}$/.test(digits) ? digits : null;
}

/** Accept stable public Facebook page URLs, never redirect/share URLs. */
export function normalizeFacebookPageUrl(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || !["facebook.com", "www.facebook.com"].includes(url.hostname) ||
        url.port || url.username || url.password) return null;
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/profile.php") {
      const id = url.searchParams.get("id");
      return id && /^\d+$/.test(id) ? "https://www.facebook.com/profile.php?id=" + id : null;
    }
    if (!/^\/[A-Za-z0-9.-]+$/.test(path) || /^\/(?:share(?:[./-]|$)|sharer)/i.test(path)) return null;
    return "https://www.facebook.com" + path;
  } catch {
    return null;
  }
}

export function getContactConfig(env: Partial<Env>) {
  const whatsappNumber = normalizeWhatsAppNumber(env.WHATSAPP_NUMBER);
  return {
    whatsappNumber,
    whatsappUrl: whatsappNumber ? "https://wa.me/" + whatsappNumber : null,
    facebookPageUrl: normalizeFacebookPageUrl(env.FACEBOOK_PAGE_URL),
  };
}

export function validateEnv(env: Partial<Env>): string[] {
  const errors: string[] = [];
  const config = getContactConfig(env);
  if (env.WHATSAPP_NUMBER?.trim() && !config.whatsappNumber) {
    const digits = env.WHATSAPP_NUMBER.replace(/\D/g, "");
    const masked = "****" + (digits.length > 3 ? digits.slice(-3) : "");
    logConfigWarning("WHATSAPP_NUMBER is invalid; ignoring (" + masked + ")");
  }
  if (env.FACEBOOK_PAGE_URL?.trim() && !config.facebookPageUrl) {
    logConfigWarning("FACEBOOK_PAGE_URL is invalid; ignoring");
  }

  for (const name of ["BOT_TOKEN", "ADMIN_IDS", "WEBHOOK_SECRET"] as const) {
    if (!nonEmpty(env[name])) errors.push(`${name} is required`);
  }

  const webhookSecret = env.WEBHOOK_SECRET?.trim() || "";
  if (webhookSecret && webhookSecret.length < MIN_SECRET_LENGTH) {
    errors.push(`WEBHOOK_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }

  if (env.ADMIN_API_SECRET && env.ADMIN_API_SECRET.trim().length < MIN_ADMIN_API_SECRET_LENGTH) {
    errors.push(`ADMIN_API_SECRET must be at least ${MIN_ADMIN_API_SECRET_LENGTH} characters`);
  }

  if (env.SECURITY_CODE_PEPPER !== undefined && env.SECURITY_CODE_PEPPER.trim().length < MIN_SECRET_LENGTH) {
    errors.push(`SECURITY_CODE_PEPPER must be at least ${MIN_SECRET_LENGTH} characters when configured`);
  }

  const adminIds = (env.ADMIN_IDS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (adminIds.length > 0 && adminIds.some((value) => !/^\d+$/.test(value) || Number(value) <= 0)) {
    errors.push("ADMIN_IDS must contain only positive Telegram numeric IDs separated by commas");
  }

  if (!nonEmpty(env.CHANNEL_USERNAME) && !nonEmpty(env.CHANNEL_URL)) {
    errors.push("CHANNEL_USERNAME or CHANNEL_URL is required");
  }

  const min = parsePositiveNumber("MIN_TRANSACTION_LKR", env.MIN_TRANSACTION_LKR, errors);
  const max = parsePositiveNumber("MAX_TRANSACTION_LKR", env.MAX_TRANSACTION_LKR, errors);
  if (min !== null && max !== null && min > max) {
    errors.push("MIN_TRANSACTION_LKR must not exceed MAX_TRANSACTION_LKR");
  }

  const tipsAutomated = nonEmpty(env.TIPS_CHANNEL_ID) && hasOddsApiKeys(env);
  if (tipsAutomated) {
    for (const name of ["TIPS_SPORTS", "TIPS_ODDS_REGIONS"] as const) {
      if (!nonEmpty(env[name])) errors.push(`${name} is required when automated tips are enabled`);
    }

    const tipMin = parsePositiveNumber("TIPS_MIN_ODDS", env.TIPS_MIN_ODDS, errors);
    const tipMax = parsePositiveNumber("TIPS_MAX_ODDS", env.TIPS_MAX_ODDS, errors);
    if (tipMin !== null && tipMax !== null && tipMin > tipMax) {
      errors.push("TIPS_MIN_ODDS must not exceed TIPS_MAX_ODDS");
    }

    parsePositiveNumber("TIPS_HOURS_AHEAD", env.TIPS_HOURS_AHEAD, errors);

    const perSlot = parsePositiveNumber("TIPS_PER_SLOT", env.TIPS_PER_SLOT || "3", errors);
    if (perSlot !== null && (!Number.isInteger(perSlot) || perSlot < 1 || perSlot > 5)) {
      errors.push("TIPS_PER_SLOT must be an integer from 1 to 5");
    }
  }

  const hasPaymentMethod =
    nonEmpty(env.BANK_DETAILS) ||
    nonEmpty(env.EZCASH_NUMBER) ||
    nonEmpty(env.MCASH_NUMBER) ||
    nonEmpty(env.FRIMI_NUMBER) ||
    nonEmpty(env.IPAY_NUMBER) ||
    config.whatsappNumber !== null ||
    nonEmpty(env.DEPOSIT_INSTRUCTIONS);
  if (!hasPaymentMethod) {
    errors.push(
      "At least one deposit payment method or contact (BANK_DETAILS, EZCASH_NUMBER, MCASH_NUMBER, FRIMI_NUMBER, IPAY_NUMBER, or WHATSAPP_NUMBER) must be configured"
    );
  }

  return errors;
}

export function getAdminIdSet(env: Partial<Env>): Set<number> {
  const ids = (env.ADMIN_IDS || "")
    .split(",")
    .map((v) => parseInt(v.trim(), 10))
    .filter((n) => Number.isInteger(n) && n > 0);
  return new Set(ids);
}

export function isConfiguredAdminId(adminId: unknown, env: Partial<Env>): boolean {
  if (typeof adminId !== "number" || !Number.isInteger(adminId) || adminId <= 0) {
    return false;
  }
  return getAdminIdSet(env).has(adminId);
}

export function assertValidEnv(env: Partial<Env>, context = "runtime"): void {
  const errors = validateEnv(env);
  if (errors.length > 0) {
    throw new Error(`Invalid ${context} configuration:\n- ${errors.join("\n- ")}`);
  }
}

/**
 * Constant-time equality check to prevent timing attacks.
 * Hashes inputs with SHA-256 to a fixed 32-byte digest first, avoiding length leakage,
 * then uses hardware-accelerated timingSafeEqual.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const aHash = createHash("sha256").update(a).digest();
  const bHash = createHash("sha256").update(b).digest();
  return timingSafeEqual(aHash, bHash);
}

export function unauthorizedResponse(): Response {
  return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
    status: 401,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "WWW-Authenticate": "Bearer",
    },
  });
}
