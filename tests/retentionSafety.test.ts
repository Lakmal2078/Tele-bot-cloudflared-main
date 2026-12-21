import { describe, expect, it } from "vitest";
import { createD1Database } from "../src/sqlite-d1";
import { addDeposit, addWithdrawal, findDuplicateReceipt, getPlayerIdOwners } from "../src/db";
import { generateIdempotencyKey } from "../src/cashier";

describe("retention migration blockers (current behaviour, synthetic only)", () => {
  it("demonstrates hard-deleting a deposit loses receipt replay and idempotency protection", async () => {
    const db = createD1Database(":memory:");
    await db.prepare("INSERT INTO users (user_id) VALUES (1), (2)").run();
    const key = generateIdempotencyKey("dep", 1, "test-player", 1000, "test-photo");
    const old = await addDeposit(db, 1, "synthetic-user", "test-player", 1000, "test-photo", "BANK", null, key);
    expect(await addDeposit(db, 1, "synthetic-user", "test-player", 1000, "test-photo", "BANK", null, key)).toBe(old);
    expect((await findDuplicateReceipt(db, "test-photo", 2)).length).toBe(1);
    expect(await getPlayerIdOwners(db, "test-player", 2)).toEqual([1]);
    await expect(db.prepare("INSERT INTO deposits (user_id, player_id, amount, photo_file_id) VALUES (2, 'test-player', 1000, 'test-photo')").run()).rejects.toThrow("DUPLICATE_RECEIPT");

    // Isolated synthetic demonstration ONLY: this is why an application
    // transaction purge must not be wired before replacing the protections.
    await db.prepare("DELETE FROM deposits WHERE id = ?").bind(old).run();
    expect(await findDuplicateReceipt(db, "test-photo", 2)).toEqual([]);
    expect(await getPlayerIdOwners(db, "test-player", 2)).toEqual([]);
    const replay = await addDeposit(db, 1, "synthetic-user", "test-player", 1000, "test-photo", "BANK", null, key);
    expect(replay).not.toBe(old);
  });

  it("demonstrates a payout identifier is still present after clearing destination_account", async () => {
    const db = createD1Database(":memory:");
    await db.prepare("INSERT INTO users (user_id) VALUES (1)").run();
    const destination = "synthetic-destination";
    const key = generateIdempotencyKey("wd", 1, "test-player", 1000, "BANK", destination);
    const id = await addWithdrawal(db, 1, "synthetic-user", "test-player", 1000, null, "BANK", destination, key);
    await db.prepare("UPDATE withdrawals SET status='APPROVED', destination_account=NULL WHERE id=?").bind(id).run();
    const row = await db.prepare("SELECT destination_account,idempotency_key FROM withdrawals WHERE id=?").bind(id).first<{ destination_account: string | null; idempotency_key: string }>();
    expect(row?.destination_account).toBeNull();
    expect(row?.idempotency_key).toContain(destination);
    expect(await addWithdrawal(db, 1, "synthetic-user", "test-player", 1000, null, "BANK", destination, key)).toBe(id);
  });
});
