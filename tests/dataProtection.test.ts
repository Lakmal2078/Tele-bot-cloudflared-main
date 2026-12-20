import { describe, expect, it, vi } from "vitest";
import { cleanupOldR2Logs } from "../src/logCleanup";
import type { Env } from "../src/types";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

function fixture(pages: Array<{objects: Array<{key: string; size: number; uploaded?: Date}>; truncated?: boolean; cursor?: string}>) {
  const list = vi.fn(async () => pages.shift() ?? { objects: [], truncated: false });
  const deleteObjects = vi.fn(async () => {});
  const env = { CHAT_MEDIA: { put: vi.fn(), list, delete: deleteObjects } } as unknown as Env;
  return { env, list, deleteObjects };
}
describe("review-only data retention", () => {
  it("counts only old error-log objects without deletion", async () => {
    const old = new Date(Date.now() - 40 * 86400000);
    const fresh = new Date();
    const f = fixture([{objects: [
      {key:"logs/errors/2020/01/01/old.json", size: 200, uploaded: old},
      {key:"logs/errors/2020/01/01/new.json", size: 50, uploaded: fresh},
      {key:"logs/errors/2020/01/01/unknown.json", size: 50},
      {key:"logs/transactions/2020/01/01/a.json", size: 100, uploaded: old},
      {key:"receipts/a.jpg", size: 500, uploaded: old},
    ]}]);
    const result = await cleanupOldR2Logs(f.env, 30);
    expect(result).toMatchObject({ success: true, dryRun: true, totalScanned: 5, eligibleCount: 1, eligibleBytes: 200, totalDeleted: 0, bytesFreed: 0 });
    expect(f.list).toHaveBeenCalledWith(expect.objectContaining({prefix: "logs/errors/"}));
    expect(f.deleteObjects).not.toHaveBeenCalled();
  });
  it.each([0, 0.7, 29, 30.5, -1, NaN, Infinity, 3651])("rejects unsafe retention value %s before listing", async (days) => {
    const f = fixture([]);
    expect((await cleanupOldR2Logs(f.env, days)).success).toBe(false);
    expect(f.list).not.toHaveBeenCalled();
    expect(f.deleteObjects).not.toHaveBeenCalled();
  });
  it("stops on repeated cursor and reports incomplete inventory", async () => {
    const f = fixture([{objects: [], truncated: true, cursor: "x"}, {objects: [], truncated: true, cursor: "x"}]);
    expect((await cleanupOldR2Logs(f.env)).success).toBe(false);
    expect(f.list).toHaveBeenCalledTimes(2);
    expect(f.deleteObjects).not.toHaveBeenCalled();
  });
  it("holds remote backup and restore jobs", () => {
    for (const name of ["d1-backup.yml", "d1-restore-test.yml"]) {
      expect(readFileSync(`.github/workflows/${name}`, "utf8")).toContain("if: ${{ false }}");
    }
  });
  it("passes encrypted synthetic database backup, restore and tamper drill", () => {
    const r = spawnSync(process.execPath, ["scripts/synthetic-data-protection-drill.mjs"], { encoding: "utf8", timeout: 20000 });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ migrations: 18, syntheticRowsVerified: 2, integrity: "ok", foreignKeys: "ok", authenticatedEncryption: "ok", tamperRejected: true, wrongKeyRejected: true });
  });
});
