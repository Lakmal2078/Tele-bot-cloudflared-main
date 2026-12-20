import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const actionReferences = (workflow: string) => [...workflow.matchAll(/^\s*(?:-\s+)?uses:\s*([^\s#]+)/gm)].map(m => m[1]);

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
  it("detects named and unnamed workflow action declarations", () => {
    const example = "steps:\n  - uses: actions/checkout@v4\n  - name: Example\n    uses: actions/setup-node@v4";
    expect(actionReferences(example)).toEqual(["actions/checkout@v4", "actions/setup-node@v4"]);
  });
  it("pins every external workflow action to a full commit SHA", () => {
    for (const name of readdirSync(".github/workflows").filter((name) => /\.ya?ml$/.test(name))) {
      const workflow = readFileSync(`.github/workflows/${name}`, "utf8");
      const actions = actionReferences(workflow);
      for (const action of actions) {
        expect(action, name).toMatch(/^[^@]+@[0-9a-f]{40}$/);
      }
      expect(workflow, name).not.toMatch(/id-token:\s*write|permissions:\s*write-all/);
    }
  });

  it("does not expose Cloudflare credentials during dependency installation in backup workflows", () => {
    for (const name of ["d1-backup.yml", "d1-restore-test.yml"]) {
      const workflow = readFileSync(`.github/workflows/${name}`, "utf8");
      const install = workflow.indexOf("run: npm ci");
      expect(install, name).toBeGreaterThan(-1);
      expect(workflow.slice(0, install), name).not.toContain("secrets.CLOUDFLARE_API_TOKEN");
      expect(workflow.slice(install), name).toContain("secrets.CLOUDFLARE_API_TOKEN");
    }
  });

  it("keeps the retired external browser integration out of the install graph", () => {
    const manifest = JSON.parse(readFileSync("package.json", "utf8"));
    const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
    expect(manifest.devDependencies).not.toHaveProperty("testdriverai");
    expect(Object.keys(lock.packages).some((name) => name.endsWith("/testdriverai"))).toBe(false);
  });

});
