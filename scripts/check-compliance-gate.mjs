// Fail closed while docs/COMPLIANCE_GATE.md records a blocked launch.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

try {
  const [file = "wrangler.toml", environment = ""] = process.argv.slice(2);
  if (basename(file) !== "wrangler.toml" || environment) {
    throw new Error("Alternative deployment configurations require a new compliance review.");
  }
  const contents = readFileSync(file, "utf8");
  let section = "";
  const declarations = [];
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("[")) section = trimmed;
    if (line.includes("CASHIER_ENABLED")) declarations.push({ line, section });
  }
  if (declarations.length !== 1 || declarations[0].section !== "[vars]" ||
      !/^\s*CASHIER_ENABLED\s*=\s*"false"\s*(?:#.*)?$/.test(declarations[0].line)) {
    throw new Error('Blocked launch requires exactly one CASHIER_ENABLED = "false" setting.');
  }
  console.log("Compliance configuration check passed; launch approval is still pending.");
} catch (error) {
  console.error("Compliance gate: " + error.message);
  process.exitCode = 1;
}
