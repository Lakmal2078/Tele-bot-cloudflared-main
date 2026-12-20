import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function check(config: string, environment = "", name = "wrangler.toml") {
  const dir = mkdtempSync(join(tmpdir(), "compliance-gate-"));
  try {
    const file = join(dir, name);
    writeFileSync(file, config);
    return spawnSync(process.execPath, ["scripts/check-compliance-gate.mjs", file, environment], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("blocked launch deployment configuration", () => {
  it("accepts disabled default config", () => {
    expect(check('[vars]\nCASHIER_ENABLED = "false"').status).toBe(0);
  });
  it.each([
    '[vars]\nCASHIER_ENABLED = "true"',
    '[vars]',
    '[vars]\nCASHIER_ENABLED = "false"\n[env.live.vars]\n"CASHIER_ENABLED" = "true"',
    '[other]\nCASHIER_ENABLED = "false"',
    '[vars]\nNOTICE = """\nCASHIER_ENABLED = "false"\n"""\n"CASHIER\\u005fENABLED" = "true"',
    '[vars]\nCASHIER_ENABLED = "true" # CASHIER_ENABLED = "false"',
    '[vars]\nCASHIER_ENABLED = "false"\nCASHIER_ENABLED = "true"',
    '[vars]\nCASHIER_ENABLED = "false"\n[env.live]',
  ])("rejects unsafe or ambiguous config: %s", (config) => {
    expect(check(config).status).toBe(1);
  });
  it("rejects an unreviewed environment or configuration format", () => {
    expect(check('[vars]\nCASHIER_ENABLED = "false"', "live").status).toBe(1);
    expect(check('{}', "", "wrangler.json").status).toBe(1);
  });
});
