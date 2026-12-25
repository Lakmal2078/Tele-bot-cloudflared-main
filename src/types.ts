export interface D1Meta {
  changes?: number;
  last_row_id?: number;
  duration?: number;
  [key: string]: unknown;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(colName?: string): Promise<T | null>;
  run(): Promise<{ success: boolean; meta?: D1Meta }>;
  all<T = unknown>(): Promise<{ results: T[]; success: boolean; meta?: D1Meta }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  exec(query: string): unknown;
  batch(statements: D1PreparedStatement[]): Promise<Array<{ success: boolean; meta?: D1Meta; results?: Array<Record<string, unknown>> }>>;
}

export interface R2ObjectSummary {
  key: string;
  size: number;
  uploaded?: Date;
}

/** Minimal shape of a native Cloudflare R2 bucket binding. */
export interface R2BucketBinding {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string | null,
    options?: Record<string, unknown>
  ): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream | null; httpMetadata?: { contentType?: string }; size?: number } | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<{
    objects: Array<{ key: string; size?: number; uploaded?: string | Date }>;
    truncated?: boolean;
    cursor?: string;
  }>;
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
  type: string;
}

export interface ExportedHandler<TEnv = Env> {
  fetch?(request: Request, env: TEnv, ctx: ExecutionContext): Response | Promise<Response>;
  scheduled?(event: ScheduledEvent, env: TEnv, ctx: ExecutionContext): void | Promise<void>;
}

export interface Env {
  DB: D1Database;
  /** Cloudflare Workers Static Assets binding */
  ASSETS?: { fetch(request: Request | string): Promise<Response> };
  /** Native Cloudflare R2 bucket binding (preferred on Workers). */
  CHAT_MEDIA?: R2BucketBinding;
  /** Optional bucket name label when only the binding is available. */
  R2_BUCKET_NAME_BINDING?: string;
  BOT_TOKEN: string;
  /** Trusted production origin used for canonical and absolute SEO URLs. */
  PUBLIC_BASE_URL?: string;
  BOT_MODE?: string;
  /** Explicit opt-in for deposit and withdrawal flows. Missing/false means disabled. */
  CASHIER_ENABLED?: string;
  BOT_USERNAME?: string;      // Telegram Bot Username (e.g. fast_1xbetcash_bot)
  ADMIN_IDS: string;          // comma-separated Telegram numeric IDs
  ADMIN_CHANNEL_ID?: string;  // Admin / Audit log channel (e.g. -100xxx or @channel)
  /** Primary chat/group ID where deposit/withdrawal slip submissions and alerts are forwarded */
  ADMIN_CHAT_ID?: string;
  WEBHOOK_SECRET: string;     // Telegram webhook secret token
  ADMIN_API_SECRET: string;   // Dedicated secret for private operational endpoints
  /** Optional comma-separated client IPs allowed for admin API (CF-Connecting-IP). Empty = no IP gate. */
  ADMIN_IP_ALLOWLIST?: string;
  CHANNEL_USERNAME: string;
  CHANNEL_URL: string;
  /** Channel URL showcasing successful transaction proofs */
  PROOF_CHANNEL_URL?: string;
  /** Dedicated channel for automated free tips. Use @username or numeric -100... chat id. */
  TIPS_CHANNEL_ID?: string;
  /** Public channel URL shown on tip posts and join buttons. */
  TIPS_CHANNEL_URL?: string;
  /** The Odds API secret (supports single key or comma-separated keys); set with `wrangler secret put ODDS_API_KEY`. */
  ODDS_API_KEY?: string;
  /** Optional secondary The Odds API secret for automatic monthly failover; set with `wrangler secret put ODDS_API_KEY_2`. */
  ODDS_API_KEY_2?: string;
  /** Optional comma-separated pool of The Odds API keys. */
  ODDS_API_KEYS?: string;
  /** Comma-separated The Odds API sport keys, tried in parallel. */
  TIPS_SPORTS?: string;
  /** Number of best qualifying picks to publish per scheduled slot. */
  TIPS_PER_SLOT?: string;
  /** Comma-separated bookmaker regions, e.g. uk,eu. */
  TIPS_ODDS_REGIONS?: string;
  TIPS_MIN_ODDS?: string;
  TIPS_MAX_ODDS?: string;
  TIPS_HOURS_AHEAD?: string;
  TIPS_MAX_FEEDS?: string;
  TIPS_MIN_CONSENSUS?: string;
  TIPS_MIN_VALUE?: string;
  TIPS_MIN_BOOKMAKERS?: string;
  TIPS_MAX_STALE_HOURS?: string;
  XBET_LINK: string;
  XBET_PROMO_CODE: string;
  MIN_TRANSACTION_LKR: string;
  MAX_TRANSACTION_LKR: string;
  DEPOSIT_INSTRUCTIONS: string;
  WHATSAPP_NUMBER?: string;
  FACEBOOK_PAGE_URL?: string;
  // Cloudflare R2
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  R2_PUBLIC_DOMAIN?: string;
  // Custom Payment Gateways
  BANK_DETAILS?: string;
  /** Bank-specific deposit details stored as Cloudflare Secrets. */
  BOC_DETAILS?: string;
  PEOPLES_DETAILS?: string;
  SAMPATH_DETAILS?: string;
  COMMERCIAL_DETAILS?: string;
  HNB_DETAILS?: string;
  LOLC_DETAILS?: string;
  EZCASH_NUMBER?: string;
  MCASH_NUMBER?: string;
  FRIMI_NUMBER?: string;
  IPAY_NUMBER?: string;
  BINANCE_PAY_ID?: string;
  USDT_TRC20_ADDRESS?: string;
  USDT_BEP20_ADDRESS?: string;
  SECURITY_CODE_PEPPER?: string;
  // Analytics
  CF_BEACON_TOKEN?: string;
  CLOUDFLARE_ANALYTICS_TOKEN?: string;
}

export interface UserRow {
  user_id: number;
  username: string | null;
  first_name: string | null;
  referred_by: number | null;
  language: "si" | "en" | "ta";
  created_at: string;
}

export interface DepositRow {
  id: number;
  user_id: number;
  username: string | null;
  player_id: string;
  amount: number;
  payment_method: string;
  photo_file_id: string | null;
  r2_url: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  idempotency_key?: string | null;
  operator_id?: number | null;
  action_note?: string | null;
  created_at: string;
  deleted_at?: string | null;
}

export interface WithdrawalRow {
  id: number;
  user_id: number;
  username: string | null;
  player_id: string;
  amount: number;
  payment_method: string;
  destination_account: string | null;
  security_code: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  idempotency_key?: string | null;
  operator_id?: number | null;
  action_note?: string | null;
  created_at: string;
  deleted_at?: string | null;
}

export interface AnalyticsEventInput {
  eventName: string;
  sessionId?: string | null;
  source?: string | null;
  campaign?: string | null;
  subId?: string | null;
  landingPath?: string | null;
  language?: string | null;
  telegramPayload?: string | null;
  userId?: number | null;
  details?: string | null;
  ipHash?: string | null;
  userAgent?: string | null;
}

export interface AttributionFunnelStats {
  ctaClicks: number;
  botStarts: number;
  registrationViews: number;
  newUsers: number;
  depositsCount: number;
  bySource: Array<{ source: string; count: number }>;
}

export interface SystemStats {
  totalUsers: number;
  todayUsers: number;
  pendingDeposits: number;
  approvedDepositsCount: number;
  approvedDepositsVolume: number;
  rejectedDepositsCount: number;
  pendingWithdrawals: number;
  approvedWithdrawalsCount: number;
  approvedWithdrawalsVolume: number;
  rejectedWithdrawalsCount: number;
  todayDepositsVolume: number;
  todayWithdrawalsVolume: number;
}

/** Permanent audit-trail record of an admin approve/reject decision. */
export interface AdminActionRow {
  id: number;
  admin_id: number;
  admin_username: string | null;
  action: string;
  target_type: "DEPOSIT" | "WITHDRAWAL";
  target_id: number;
  target_user_id: number | null;
  amount: number | null;
  details: string | null;
  created_at: string;
}

export interface ReferralItem {
  referred_id: number;
  username: string | null;
  first_name: string | null;
  created_at: string;
  deposit_count: number;
  total_deposited: number;
}

export interface DailyTrendItem {
  date: string; // YYYY-MM-DD
  label: string; // e.g. "Sep 15"
  depositCount: number;
  depositVolume: number; // LKR
  approvedDepositCount: number;
  approvedDepositVolume: number; // LKR
  withdrawalCount: number;
  withdrawalVolume: number; // LKR
  approvedWithdrawalCount: number;
  approvedWithdrawalVolume: number; // LKR
  netVolume: number; // approvedDepositVolume - approvedWithdrawalVolume
  totalTransactions: number;
}
