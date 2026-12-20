import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

describe("release review guards", () => {
  it("blocks the production deployment command before any Wrangler action", () => {
    const result = spawnSync("bash", ["deploy.sh"], { encoding: "utf8", timeout: 5000 });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Production release is on hold");
  });
  it("has read-only run inventory and no external test credentials", () => {
    const inventory = readFileSync(".github/workflows/delete-runs.yml", "utf8");
    const external = readFileSync(".github/workflows/testdriver.yml", "utf8");
    expect(inventory).toContain("actions: read");
    expect(inventory).not.toMatch(/actions: write|-X DELETE/);
    expect(external).not.toMatch(/id-token: write|secrets\.|@canary/);
    expect(readFileSync(".github/workflows/ci-cd.yml", "utf8")).toContain("if: ${{ false }}");
  });
});
