// Verify the three-file export bundle before any restore. Never prints data.
import { readFileSync, createReadStream } from "node:fs";
import { basename } from "node:path";
import { createHash } from "node:crypto";

try {
  const [archive, key, expectedBucket, expectedDatabase] = process.argv.slice(2);
  const match = /^backups\/d1\/(\d{8}T\d{6}Z)$/.exec(key ?? "");
  if (!archive || !match || !expectedBucket || !expectedDatabase) throw new Error("Invalid backup identity");
  const filename = `d1-${match[1]}.sql.gz`;
  if (basename(archive) !== filename) throw new Error("Unexpected archive name");
  const manifest = JSON.parse(readFileSync(archive + ".json", "utf8"));
  const checksum = readFileSync(archive + ".sha256", "utf8").trim();
  if (!/^[a-f0-9]{64}$/.test(manifest.sha256 ?? "") ||
      manifest.archive !== filename || manifest.createdAtUtc !== match[1] ||
      manifest.bucket !== expectedBucket || manifest.database !== expectedDatabase ||
      checksum !== `${manifest.sha256}  ${filename}`) throw new Error("Backup manifest/checksum identity mismatch");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  if (hash.digest("hex") !== manifest.sha256) throw new Error("Archive checksum mismatch");
  console.log("Backup bundle identity and SHA-256 verified.");
} catch {
  console.error("Backup verification failed; do not restore this bundle.");
  process.exitCode = 1;
}
