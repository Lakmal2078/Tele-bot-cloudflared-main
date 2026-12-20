import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { financePanel, getFinanceReview } from "../src/financeReview";
import { createD1Database } from "../src/sqlite-d1";

describe("finance review", () => {
  it("includes open requests across months and approved requests by Sri Lanka creation month", async () => {
    const db = createD1Database(":memory:", false);
    for (const table of ["deposits","withdrawals"]) {
      await db.exec(`CREATE TABLE ${table}(amount INTEGER,status TEXT,created_at TEXT,deleted_at TEXT)`);
      await db.exec(`INSERT INTO ${table} VALUES
        (100,'PENDING','2026-02-01',NULL),
        (200,'APPROVED','2026-02-28 18:29:59',NULL),
        (300,'REJECTED','2026-03-01',NULL),
        (400,'APPROVED','2026-03-01','deleted'),
        (500,'PENDING','2026-03-01','deleted')`);
    }
    await db.exec("INSERT INTO deposits VALUES (1000000,'APPROVED','2026-02-28 18:30:00',NULL)");
    await db.exec("INSERT INTO withdrawals VALUES (600000,'APPROVED','2026-03-01',NULL)");
    const review = await getFinanceReview(db, new Date("2026-02-28T18:30:00Z"));
    expect(review).toEqual({month:"2026-03", deposits:{approved:1000000,pending:100},
      withdrawals:{approved:600000,pending:100}, estimate:62000});
    expect(financePanel(review, '')).toContain("LKR 620.00");
    await db.exec("INSERT INTO deposits VALUES (-1,'APPROVED','2026-03-01',NULL)");
    await expect(getFinanceReview(db, new Date("2026-03-05"))).rejects.toThrow();
    await db.exec("DELETE FROM deposits WHERE amount = -1");
    await db.exec("UPDATE deposits SET amount = -1 WHERE status = 'APPROVED'");
    await expect(getFinanceReview(db, new Date("2026-03-05"))).rejects.toThrow();
    expect(financePanel(undefined, '')).toContain("unavailable");
  });
});

it("keeps bank and agent shortfalls independent and rejects incomplete inputs", () => {
  const panel = financePanel({
    month: "2026-03", deposits: {approved: 0, pending: 50000},
    withdrawals: {approved: 0, pending: 10000}, estimate: 0,
  }, ' nonce="test"');
  const script = panel.split('<script nonce="test">')[1].split("</script>")[0];
  let check = () => {};
  const input = (valueAsNumber: number) => ({
    valueAsNumber, validity: { valid: true },
    addEventListener: (_name: string, fn: () => void) => { check = fn; },
  });
  const agent = input(999);
  const bank = input(NaN);
  const status = { textContent: "" };
  const fields: Record<string,unknown> = {"agent-funds":agent, "bank-funds":bank, coverage:status};
  runInNewContext(script, {document: {getElementById: (id: string) => fields[id]}});
  check();
  expect(status.textContent).toContain("Enter both");
  bank.valueAsNumber = 50.25;
  check();
  expect(status.textContent).toContain("Bank LKR 49.75");
  bank.valueAsNumber = 100;
  check();
  expect(status.textContent).toContain("cover the displayed");
});
