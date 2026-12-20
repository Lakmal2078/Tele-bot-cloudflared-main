import { describe, expect, it } from "vitest";
import { handleApiRequest, hashClientIp } from "../src/apiRoutes";
import type { Env } from "../src/types";

function createMockD1(): any {
  const createStmt = () => {
    const stmt: any = {
      bind: (..._args: any[]) => stmt,
      first: async <T = unknown>(): Promise<T | null> => ({ c: 0 } as any),
      all: async <T = unknown>(): Promise<{ results: T[] }> => ({ results: [{ bucket_key: "mock", count: 1, reset_at: Date.now() + 60_000 } as any] }),
      run: async () => ({ success: true, meta: { changes: 1 } }),
    };
    return stmt;
  };

  return {
    prepare: (_sql: string) => createStmt(),
    batch: async (statements: any[]) => statements.map((_: any, index: number) => ({
      success: true,
      meta: { changes: index === statements.length - 1 ? statements.length - 1 : 1 },
    })),
    exec: async () => ({ count: 0, duration: 0 }),
  };
}

const mockEnv: Env = {
  DB: createMockD1(),
  BOT_TOKEN: "mock_token",
  ADMIN_IDS: "123456789,987654321",
  ADMIN_CHANNEL_ID: "-100123456789",
  WEBHOOK_SECRET: "mock_secret_webhook",
  ADMIN_API_SECRET: "super_secret_admin_token_12345",
  CHANNEL_USERNAME: "xbet_test",
  CHANNEL_URL: "https://t.me/xbet_test",
  TIPS_CHANNEL_ID: "-100987654321",
  TIPS_CHANNEL_URL: "https://t.me/tips_test",
  ODDS_API_KEY: "mock_odds_key",
  // Required when automated tips are enabled (TIPS_CHANNEL_ID + ODDS_API_KEY).
  TIPS_SPORTS: "soccer_epl",
  TIPS_ODDS_REGIONS: "eu",
  TIPS_MIN_ODDS: "1.30",
  TIPS_MAX_ODDS: "3.00",
  TIPS_HOURS_AHEAD: "72",
  TIPS_PER_SLOT: "3",
  PUBLIC_BASE_URL: "https://example.workers.dev",
  XBET_LINK: "https://example.com",
  XBET_PROMO_CODE: "TEST",
  MIN_TRANSACTION_LKR: "100",
  MAX_TRANSACTION_LKR: "100000",
  DEPOSIT_INSTRUCTIONS: "Instructions",
};

describe("handleApiRequest", () => {
  it("responds to /health with 200 ok", async () => {
    const req = new Request("http://localhost/health");
    const res = await handleApiRequest(req, mockEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    const data = (await res?.json()) as any;
    expect(data.status).toBe("ok");
    expect(data.service).toBe("telegram-bot");
    expect(data.configuration?.healthy).toBe(true);
  });

  it("responds to /api/health with HEAD 200", async () => {
    const req = new Request("http://localhost/api/health", { method: "HEAD" });
    const res = await handleApiRequest(req, mockEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
  });

  it("responds to /health with 503 when configuration is invalid", async () => {
    const brokenEnv = { ...mockEnv, BOT_TOKEN: "" };
    const req = new Request("http://localhost/health");
    const res = await handleApiRequest(req, brokenEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(503);
    const data = (await res?.json()) as any;
    expect(data.status).toBe("error");
    expect(data.configuration?.healthy).toBe(false);
    expect(data.configuration).not.toHaveProperty("issues");
    expect(data).not.toHaveProperty("errors");
    expect(data).not.toHaveProperty("details");
    expect(JSON.stringify(data)).not.toContain("BOT_TOKEN");
    expect(JSON.stringify(data)).not.toContain("mock_token");
  });

  it("responds to /api/health with HEAD 503 when configuration is invalid", async () => {
    const brokenEnv = { ...mockEnv, WEBHOOK_SECRET: "" };
    const req = new Request("http://localhost/api/health", { method: "HEAD" });
    const res = await handleApiRequest(req, brokenEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(503);
  });

  it("rejects unauthenticated access to webhook management endpoints", async () => {
    for (const path of ["/api/setup-webhook", "/api/telegram/webhook"]) {
      const getRes = await handleApiRequest(new Request(`http://localhost${path}`), mockEnv);
      expect(getRes?.status).toBe(401);

      const setRes = await handleApiRequest(
        new Request(`http://localhost${path}?action=set`, { method: "POST" }),
        mockEnv
      );
      expect(setRes?.status).toBe(401);
    }
  });

  it("rejects unauthorized access to /api/admin/status", async () => {
    const req = new Request("http://localhost/api/admin/status");
    const res = await handleApiRequest(req, mockEnv);
    expect(res?.status).toBe(401);
  });

  it("authorizes valid secret on /api/admin/status via Bearer token", async () => {
    const req = new Request("http://localhost/api/admin/status", {
      headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_SECRET}` },
    });
    const res = await handleApiRequest(req, mockEnv, { runtime: "cf-worker" });
    expect(res?.status).toBe(200);
    const data = (await res?.json()) as any;
    expect(data.status).toBe("ok");
    expect(data.runtime).toBe("cf-worker");
  });

  it("authorizes valid secret on /api/admin/status via x-admin-secret header", async () => {
    const req = new Request("http://localhost/api/admin/status", {
      headers: { "x-admin-secret": mockEnv.ADMIN_API_SECRET },
    });
    const res = await handleApiRequest(req, mockEnv, { runtime: "node", isPolling: true });
    expect(res?.status).toBe(200);
    const data = (await res?.json()) as any;
    expect(data.status).toBe("ok");
    expect(data.mode).toBe("polling");
  });

  it("protects /api/receipts/get from unauthorized requests", async () => {
    const req = new Request("http://localhost/api/receipts/get?key=receipts/2026-09/test.jpg");
    const res = await handleApiRequest(req, mockEnv);
    expect(res?.status).toBe(401);
  });

  it("validates safe storage key for /api/receipts/get", async () => {
    const req = new Request("http://localhost/api/receipts/get?key=../etc/passwd", {
      headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_SECRET}` },
    });
    const res = await handleApiRequest(req, mockEnv);
    expect(res?.status).toBe(400);
    const data = (await res?.json()) as any;
    expect(data.error).toContain("Invalid or unsafe storage key");
  });

  it("ignores caller-supplied actor identity on /api/admin/schedule", async () => {
    const req = new Request("http://localhost/api/admin/schedule", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mockEnv.ADMIN_API_SECRET}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Test",
        body: "Test body",
        scheduledFor: "2026-09-15T12:00:00Z",
        createdBy: 999999999, // not an admin ID
      }),
    });
    const res = await handleApiRequest(req, mockEnv);
    expect(res?.status).toBe(201);
    const data = (await res?.json()) as any;
    expect(data.status).toBe("DRAFT");
    expect(data.note).toContain("draft-only");
  });

  it("ignores caller-supplied actor identity on /api/admin/tickets PATCH", async () => {
    const req = new Request("http://localhost/api/admin/tickets", {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${mockEnv.ADMIN_API_SECRET}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: 1,
        status: "CLOSED",
        adminId: 999999999, // not in ADMIN_IDS
      }),
    });
    const res = await handleApiRequest(req, mockEnv);
    expect(res?.status).toBe(200);
    const data = (await res?.json()) as any;
    expect(data.ok).toBe(true);
  });
  it("rejects insecure custom tip redirect URLs and falls back to the configured HTTPS URL", async () => {
    const req = new Request("https://worker.test/go/tip/42?url=http%3A%2F%2F1xbet.com%2Foffer");
    const res = await handleApiRequest(req, mockEnv);
    expect(res?.status).toBe(302);
    expect(res?.headers.get("Location")).toContain("https://example.com/");
  });

  it("rejects an insecure configured default tip destination", async () => {
    const insecureEnv = { ...mockEnv, XBET_LINK: "http://example.com" };
    const req = new Request("https://worker.test/go/tip/42");
    const res = await handleApiRequest(req, insecureEnv);
    expect(res?.status).toBe(503);
    expect(res?.headers.get("Cache-Control")).toBe("no-store");
  });

  it("registers click persistence with the Cloudflare execution context", async () => {
    const scheduled: Promise<unknown>[] = [];
    const executionContext = { waitUntil: (promise: Promise<unknown>) => scheduled.push(promise) };
    const req = new Request("https://worker.test/go/tip/42");
    const res = await handleApiRequest(req, mockEnv, { runtime: "cf-worker", executionContext });
    expect(res?.status).toBe(302);
    expect(scheduled).toHaveLength(1);
    await Promise.all(scheduled);
  });

  it("rejects active document types and downloads PDFs rather than serving inline", async () => {
    for (const [contentType, expected] of [["text/html", 415], ["image/svg+xml", 415], ["application/pdf", 200]] as const) {
      const receiptEnv = { ...mockEnv, CHAT_MEDIA: {
        put: async () => ({}), get: async () => ({
          body: new Uint8Array([1,2,3]), httpMetadata: { contentType },
        }),
      }} as unknown as Env;
      const response = await handleApiRequest(new Request("https://worker.test/api/admin/receipts?key=receipts/test", {
        headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_SECRET}` },
      }), receiptEnv);
      expect(response?.status).toBe(expected);
      expect(response?.headers.get("Cache-Control")).toBe("no-store");
      if (expected === 200) {
        expect(response?.headers.get("Content-Disposition")).toBe("attachment");
        expect(response?.headers.get("X-Frame-Options")).toBe("DENY");
      }
    }
  });
  it("marks receipt responses as non-cacheable for GET and HEAD", async () => {
    const receiptEnv = {
      ...mockEnv,
      CHAT_MEDIA: {
        put: async () => ({}),
        get: async () => ({
          body: new Uint8Array([1, 2, 3]),
          size: 3,
          httpMetadata: { contentType: "image/jpeg" },
        }),
      },
    } as unknown as Env;
    const headers = { Authorization: `Bearer ${mockEnv.ADMIN_API_SECRET}` };

    for (const method of ["GET", "HEAD"]) {
      const req = new Request("https://worker.test/api/admin/receipts?key=receipts/test.jpg", { method, headers });
      const res = await handleApiRequest(req, receiptEnv);
      expect(res?.status).toBe(200);
      expect(res?.headers.get("Cache-Control")).toBe("no-store");
    }
  });
});


describe("client IP HMAC privacy", () => {
  const rawIp = "203.0.113.77";

  it("returns stable HMAC output for the same key and IP", async () => {
    const env = { ...mockEnv, ADMIN_API_SECRET: "stable-admin-secret-0123456789" };
    const first = await hashClientIp(rawIp, env);
    const second = await hashClientIp(rawIp, env);
    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{32}$/);
  });

  it("changes the HMAC output when the configured key rotates", async () => {
    const first = await hashClientIp(rawIp, { ...mockEnv, ADMIN_API_SECRET: "old-admin-secret-0123456789" });
    const rotated = await hashClientIp(rawIp, { ...mockEnv, ADMIN_API_SECRET: "new-admin-secret-0123456789" });
    expect(first).not.toBe(rotated);
  });

  it("returns null when no HMAC secret is configured", async () => {
    await expect(hashClientIp(rawIp, { ...mockEnv, ADMIN_API_SECRET: "", WEBHOOK_SECRET: "" })).resolves.toBeNull();
  });

  it("never includes the raw IP in the returned identifier", async () => {
    const hash = await hashClientIp(rawIp, mockEnv);
    expect(hash).toBeTruthy();
    expect(hash).not.toContain(rawIp);
    expect(hash).not.toContain("203.0.113");
  });
});
