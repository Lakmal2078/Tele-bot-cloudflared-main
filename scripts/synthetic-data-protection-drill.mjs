import { DatabaseSync, backup } from "node:sqlite";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

const aad = Buffer.from("synthetic-d1-backup-drill:v1");
function seal(bytes, key) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
  cipher.setAAD(aad);
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]);
}
function open(bytes, key) {
  if (bytes.length < 29) throw new Error("Invalid synthetic archive");
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(aad);
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
}

if (process.argv.length !== 2) throw new Error("Synthetic drill accepts no external input");
const dir = mkdtempSync(join(tmpdir(), "synthetic-d1-drill-"));
const key = randomBytes(32);
let source, restored;
try {
  source = new DatabaseSync(":memory:");
  source.exec("PRAGMA foreign_keys=ON");
  const migrations = readdirSync("migrations").filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  for (const file of migrations) source.exec(readFileSync(join("migrations", file), "utf8"));
  assert.equal(source.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
  source.prepare("INSERT INTO users(user_id, username, first_name) VALUES (?, ?, ?)").run(999001, "synthetic-user", "Synthetic");
  source.prepare("INSERT INTO deposits(user_id, player_id, amount) VALUES (?, ?, ?)").run(999001, "synthetic-player", 100);
  assert.throws(() => source.prepare("INSERT INTO deposits(user_id, player_id, amount) VALUES (?, ?, ?)").run(999002, "orphan-fixture", 100));
  const sourcePath = join(dir, "source.sqlite");
  await backup(source, sourcePath);
  const raw = readFileSync(sourcePath);
  const sealed = seal(raw, key);
  assert.equal(sealed.includes(Buffer.from("synthetic-player")), false);
  const encryptedPath = join(dir, "synthetic.enc");
  writeFileSync(encryptedPath, sealed, { mode: 0o600, flag: "wx" });
  const cipherBytes = readFileSync(encryptedPath);
  assert.deepEqual(open(cipherBytes, key), raw);
  const changed = Buffer.from(cipherBytes); changed[changed.length - 1] ^= 1;
  assert.throws(() => open(changed, key));
  const wrongKey = randomBytes(32);
  assert.throws(() => open(cipherBytes, wrongKey));
  wrongKey.fill(0);
  const restoredPath = join(dir, "restore.sqlite");
  // Authentication is checked by open() before any restored plaintext is written.
  writeFileSync(restoredPath, open(cipherBytes, key), { mode: 0o600, flag: "wx" });
  restored = new DatabaseSync(restoredPath, { readOnly: true });
  assert.equal(restored.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.equal(restored.prepare("PRAGMA foreign_key_check").all().length, 0);
  const user = restored.prepare("SELECT username, first_name FROM users WHERE user_id = ?").get(999001);
  assert.equal(user.username, "synthetic-user"); assert.equal(user.first_name, "Synthetic");
  const row = restored.prepare("SELECT player_id, amount FROM deposits WHERE user_id = ?").get(999001);
  assert.equal(row.player_id, "synthetic-player"); assert.equal(row.amount, 100);
  console.log(JSON.stringify({ migrations: migrations.length, syntheticRowsVerified: 2, integrity: "ok", foreignKeys: "ok", authenticatedEncryption: "ok", tamperRejected: true, wrongKeyRejected: true }));
} finally {
  restored?.close(); source?.close(); key.fill(0);
  rmSync(dir, { recursive: true, force: true });
}
