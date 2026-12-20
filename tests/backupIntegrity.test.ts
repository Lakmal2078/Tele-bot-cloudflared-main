import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

function verify(mode: "valid" | "corrupt" | "manifest" | "checksum" | "prefix") {
  const dir = mkdtempSync(join(tmpdir(), "backup-integrity-"));
  const timestamp = "20261220T100000Z";
  const filename = `d1-${timestamp}.sql.gz`;
  const archive = join(dir, filename);
  const bytes = gzipSync("CREATE TABLE fixture(id INTEGER);");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  try {
    writeFileSync(archive, mode === "corrupt" ? Buffer.concat([bytes, Buffer.from("changed")]) : bytes);
    writeFileSync(archive + ".sha256", (mode === "checksum" ? "0".repeat(64) : sha256) + "  " + filename + "\n");
    writeFileSync(archive + ".json", JSON.stringify({ archive: filename, sha256,
      createdAtUtc: timestamp, database: mode === "manifest" ? "other" : "test-db", bucket: "test-bucket" }));
    return spawnSync(process.execPath, ["scripts/verify-backup-archive.mjs", archive,
      mode === "prefix" ? "../bad" : `backups/d1/${timestamp}`, "test-bucket", "test-db"], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("offline backup verification", () => {
  it("accepts a matching synthetic export bundle", () => expect(verify("valid").status).toBe(0));
  it.each(["corrupt", "manifest", "checksum", "prefix"] as const)("rejects a %s bundle", mode => expect(verify(mode).status).toBe(1));
});
