export type LogEventName =
  | "request"
  | "error"
  | "cron"
  | "bot"
  | "security"
  | "storage"
  | "fsm";

export interface RequestLog {
  event: LogEventName;
  requestId?: string;
  method?: string;
  route?: string;
  status?: number;
  durationMs?: number;
  cron?: string;
  message?: string;
  error?: string;
  /** Non-PII structured fields only (ids as opaque numbers, never tokens). */
  meta?: Record<string, string | number | boolean | null>;
}

/** Collapse caller-supplied paths to non-identifying route families. */
function routeFamily(route?: string): string | undefined {
  if (!route) return undefined;
  if (route === "/" || route === "/en/" || route === "/ta/") return "public";
  if (route === "/webhook") return "webhook";
  if (route === "/health" || route === "/api/health") return "health";
  if (route.startsWith("/api/admin/") || route.startsWith("/api/receipts/") || route.startsWith("/admin") || route.startsWith("/panel")) return "admin";
  if (route.startsWith("/api/")) return "api";
  if (route.startsWith("/go/")) return "redirect";
  return "other";
}

/** Allowlist telemetry fields: never serialize arbitrary request or error text. */
export function logEvent(record: RequestLog): void {
  const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
  console.log(JSON.stringify({
    ts: new Date().toISOString(),
    service: "xbet-telegram-worker",
    level: record.event === "error" ? "error" : "info",
    event: record.event,
    requestId: record.requestId && /^[a-f0-9-]{36}$/i.test(record.requestId) ? record.requestId : undefined,
    method: record.method && methods.includes(record.method) ? record.method : undefined,
    route: routeFamily(record.route),
    status: Number.isInteger(record.status) ? record.status : undefined,
    durationMs: Number.isFinite(record.durationMs) ? record.durationMs : undefined,
    cron: record.cron && /^[0-9*,/ -]{1,80}$/.test(record.cron) ? record.cron : undefined,
    error: record.event === "error" ? "Operation failed; details omitted" : undefined,
  }));
}

export function requestId(): string {
  return crypto.randomUUID();
}

export function withRequestId(response: Response, id: string): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Request-ID", id);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
