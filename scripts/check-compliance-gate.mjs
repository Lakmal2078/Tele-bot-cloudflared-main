// Fail closed while docs/COMPLIANCE_GATE.md records a blocked launch.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parse } from "smol-toml";
try {
  const [file = "wrangler.toml", environment = "", ...extra] = process.argv.slice(2);
  if (basename(file) !== "wrangler.toml" || environment || extra.length) throw new Error("unreviewed config");
  const config = parse(readFileSync(file, "utf8"));
  if (config.vars?.CASHIER_ENABLED !== "false" || Object.hasOwn(config, "env")) throw new Error("unreviewed binding");
  console.log("Compliance configuration check passed; launch approval is still pending.");
} catch {
  console.error("Compliance gate: invalid or unreviewed configuration.");
  process.exitCode = 1;
}
