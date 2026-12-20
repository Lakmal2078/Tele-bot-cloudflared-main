import { describe, it, expect, vi } from "vitest";
import { logEvent } from "../src/observability";

describe("Workers event log privacy", () => {
  it("records route family and status without arbitrary text or identifiers", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      logEvent({ event: "error", method: "GET", route: "/api/admin/receipts/dummy-id",
        status: 500, error: "dummy-token", message: "dummy-message", meta: { user: "dummy-user" } });
      const record = JSON.parse(spy.mock.calls[0][0]);
      expect(record.route).toBe("admin");
      expect(record.status).toBe(500);
      expect(record.error).toBe("Operation failed; details omitted");
      expect(JSON.stringify(record)).not.toContain("dummy-");
    } finally { spy.mockRestore(); }
  });
});
