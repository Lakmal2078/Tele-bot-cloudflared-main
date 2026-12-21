import { describe, expect, it } from "vitest";
import { createD1Database } from "../src/sqlite-d1";
import { reviewRetention } from "../src/retentionReview";

describe("90-day retention dry-run (synthetic only)", () => {
  it("protects pending and disputed users, recent updates, unknown receipts and all stored rows", async () => {
    const db = createD1Database(":memory:");
    const now = new Date("2026-12-21T00:00:00Z");
    const old = "2026-09-01 00:00:00";
    const edge = "2026-09-22 00:00:00";
    const recent = "2026-10-01 00:00:00";
    const key = (id: number, when = old) => `receipts/deposit_${id}_${Date.parse(when.replace(" ", "T") + "Z")}_${"a".repeat(32)}.png`;
    for (const id of [1, 2, 3, 4, 5, 6]) {
      await db.prepare("INSERT INTO users (user_id) VALUES (?)").bind(id).run();
    }
    for (const [id, user, status, created, updated] of [
      [1, 1, "APPROVED", old, edge],
      [2, 2, "PENDING", old, old],
      [3, 3, "REJECTED", old, old],
      [4, 4, "APPROVED", old, recent],
      [5, 5, "APPROVED", old, "not-a-date"],
      [6, 6, "APPROVED", old, old],
    ]) {
      await db.prepare("INSERT INTO deposits (id,user_id,player_id,amount,status,created_at,updated_at,r2_url) VALUES (?,?,'test',1000,?,?,?,?)")
        .bind(id, user, status, created, updated, "/api/admin/receipts?key=" + encodeURIComponent(key(Number(id)))).run();
    }
    await db.prepare("INSERT INTO support_tickets (user_id,subject,category,message,status) VALUES (3,'dispute','GENERAL','Synthetic','OPEN')").run();
    await db.prepare("INSERT INTO withdrawals (user_id,player_id,amount,status,created_at,updated_at) VALUES (6,'test',1000,'PENDING',?,?), (1,'test',1000,'APPROVED',?,?), (3,'test',1000,'APPROVED',?,?)")
      .bind(old, old, old, old, old, old).run();
    await db.prepare("UPDATE withdrawals SET destination_account='synthetic-payout', idempotency_key='legacy_synthetic-payout' WHERE user_id=1").run();
    await db.prepare("UPDATE withdrawals SET destination_account='held-payout', idempotency_key='legacy_held-payout' WHERE user_id=3").run();
    for (const user of [1, 2, 3, 6, null]) {
      await db.prepare("INSERT INTO analytics_events (event_name,user_id,created_at) VALUES ('test',?,?)").bind(user, old).run();
    }
    await db.prepare("INSERT INTO analytics_events (event_name,created_at) VALUES ('recent',?)").bind(recent).run();
    await db.prepare("INSERT INTO channel_member_events (update_id,chat_id,user_id,event_type,occurred_at) VALUES (1,'test',3,'join',?), (2,'test',1,'join',?)").bind(old, old).run();
    await db.prepare("INSERT INTO financial_audit (entity_type,entity_id,user_id,event_type,amount,created_at) VALUES ('DEPOSIT',1,1,'CREATED',1000,?), ('DEPOSIT',3,3,'CREATED',1000,?)").bind(old, old).run();
    await db.prepare("INSERT INTO admin_actions (admin_id,action,target_type,target_id,target_user_id,amount,created_at) VALUES (99,'APPROVE','DEPOSIT',1,1,1000,?)").bind(old).run();
    const inventory = [1, 2, 3, 4, 5, 6, 99].map(id => ({ key: key(id), size: 1, uploaded: new Date("2026-09-01T00:00:00Z") }));
    inventory.push({ key: key(1, recent), size: 1, uploaded: new Date("2026-10-01T00:00:00Z") });
    inventory.push({ ...inventory[0] }); // duplicate listing
    inventory.push({ key: "logs/test", size: 1, uploaded: new Date("2026-09-01T00:00:00Z") });
    const report = await reviewRetention(db, inventory, now);
    expect(report).toMatchObject({
      mode: "dry-run", retentionDays: 90, cutoff: "2026-09-22T00:00:00.000Z",
      deposits: { eligible: 1, held: 2 }, payouts: { eligible: 1, held: 1 },
      analytics: { eligible: 2, held: 3 }, channelEvents: { eligible: 1, held: 1 },
      receipts: { eligible: 1, held: 3, recent: 3, manualReview: 2 },
      durableAuditReview: { financialAudit: { eligible: 1, held: 1 }, adminActions: { eligible: 1, held: 0 } },
      payoutKeyReview: { eligible: 1, held: 1 },
    });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM deposits").first()).toMatchObject({ n: 6 });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM withdrawals").first()).toMatchObject({ n: 3 });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM analytics_events").first()).toMatchObject({ n: 6 });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM financial_audit").first()).toMatchObject({ n: 2 });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM admin_actions").first()).toMatchObject({ n: 1 });
    expect(JSON.stringify(report)).not.toContain("receipts/deposit_");
    expect(JSON.stringify(report)).not.toContain("synthetic-payout");
  });

  it("rejects invalid dates and oversized inventory pages without reading data", async () => {
    const db = createD1Database(":memory:");
    await expect(reviewRetention(db, [], new Date(NaN))).rejects.toThrow("Invalid retention");
    await expect(reviewRetention(db, Array(1001).fill({ key: "synthetic", size: 0 }))).rejects.toThrow("one receipt inventory page");
  });
});
