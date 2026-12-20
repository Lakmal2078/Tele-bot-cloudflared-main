import { describe, expect, it, vi } from "vitest";
import { logBotError, logTransactionAudit } from "../src/logger";
import type { Env } from "../src/types";

function fixture() {
  const records: string[] = [];
  const pending: Promise<unknown>[] = [];
  const env = { CHAT_MEDIA: { put: async (_key: string, body: string) => { records.push(body); } } } as unknown as Env;
  return { env, records, pending, waitUntil: (promise: Promise<unknown>) => { pending.push(promise); } };
}

describe("structured audit privacy", () => {
  it("does not serialize arbitrary error strings, stacks, identifiers or payloads", async () => {
    const { env, records, pending, waitUntil } = fixture();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await logBotError(env, {
        source: "SyntheticTest", message: "dummy-credential", stack: "dummy-stack",
        errorDetails: { token: "dummy-token" },
        context: { updateId: 17, userId: 999, username: "dummy-user", payload: { text: "dummy-payload" } },
      }, waitUntil);
      await Promise.all(pending);
      expect(records).toHaveLength(1);
      expect(JSON.parse(records[0]).context).toEqual({ updateId: 17 });
      expect(records[0]).not.toContain("dummy-");
      expect(JSON.stringify(spy.mock.calls)).not.toContain("dummy-credential");
    } finally { spy.mockRestore(); }
  });
  it("keeps audit transaction ID but redacts payment identifiers and freeform flags", async () => {
    const { env, records, pending, waitUntil } = fixture();
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await logTransactionAudit(env, {
        category: "DEPOSIT", action: "CREATED", transactionId: 16, userId: 77,
        username: "dummy-user", playerId: "dummy-player", amount: 100, method: "BANK", status: "PENDING",
        details: { photoFileId: "dummy-file", fraudFlags: ["dummy-player"], r2Url: "dummy-url", comment: "dummy-freeform" },
        performedBy: { adminId: 888, adminUsername: "dummy-admin" },
      }, waitUntil);
      await Promise.all(pending);
      expect(records).toHaveLength(1);
      const record = JSON.parse(records[0]);
      expect(record.transactionId).toBe(16);
      for (const field of ["userId", "playerId", "username", "amount", "method", "performedBy", "details"]) expect(record).not.toHaveProperty(field);
      expect(records[0]).not.toContain("dummy-");
      expect(JSON.stringify(spy.mock.calls)).not.toContain("dummy-player");
    } finally { spy.mockRestore(); }
  });
});
