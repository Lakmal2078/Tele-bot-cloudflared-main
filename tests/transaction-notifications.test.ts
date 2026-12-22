import { afterEach, describe, expect, it, vi } from "vitest";
import { InlineKeyboard } from "grammy";
import { createBot, type MyContext } from "../src/bot";
import { createTransactions } from "../src/bot/transactions";
import * as cashier from "../src/cashier";
import { getContactConfig } from "../src/config";
import { createD1Database } from "../src/sqlite-d1";
import type { Env } from "../src/types";

afterEach(() => vi.restoreAllMocks());

function setup(target?: string) {
  const env: Env = {
    DB: createD1Database(":memory:"),
    BOT_TOKEN: "123:fake",
    ADMIN_IDS: "777",
    CHANNEL_USERNAME: "@public_tips",
    ADMIN_CHANNEL_ID: target,
  } as Env;
  const transactions = createTransactions({
    env, bot: createBot(env), adminIds: new Set([777]),
    config: getContactConfig(env), mainMenu: () => new InlineKeyboard(),
  });
  const api = { getChat: vi.fn(), sendMessage: vi.fn(), sendPhoto: vi.fn() };
  const ctx = { api, reply: vi.fn() } as unknown as MyContext;
  const user = { id: 42 };
  const receipt = () => transactions.notifyR2ScreenshotUploadToAdminChannel(ctx, user, {
    r2Url: "https://example.org/receipt", r2Key: "receipt", fileSize: 1024,
    bucket: "test", mimeType: "image/jpeg", uploadedAt: "2026-01-01",
  }, { photoFileId: "receipt-photo" });
  const deposit = () => transactions.handleDepositExecution(ctx, user,
    { playerId: "12345", photo: "receipt-photo" }, 2000, "en");
  vi.spyOn(cashier, "processDepositSubmission").mockResolvedValue({
    depositId: 1, fraudFlags: [], r2Meta: null, r2Url: null,
  });
  return { api, receipt, deposit };
}

describe("Private transaction notifications", () => {
  it.each([undefined, " ", "id: "])("never falls back to public tips for %s", async target => {
    const { api, receipt, deposit } = setup(target);
    await receipt();
    await deposit();
    expect(api.getChat).not.toHaveBeenCalled();
    expect(api.sendMessage).not.toHaveBeenCalled();
    expect(api.sendPhoto.mock.calls.map(([id]) => id)).toEqual([777]);
  });

  it("rejects public channels and lookup errors without logging sensitive values", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { api, receipt, deposit } = setup("-100987654");
    api.getChat.mockResolvedValueOnce({ type: "channel", id: -100987654, username: "public_tips" })
      .mockRejectedValueOnce(new Error("sensitive error"));
    await receipt();
    await deposit();
    expect(api.sendPhoto.mock.calls.map(([id]) => id)).toEqual([777]);
    expect(api.sendMessage).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/sensitive error|100987654|public_tips/);
  });

  it("sends only to the verified private channel and individual admins", async () => {
    const { api, receipt, deposit } = setup("id: -100987654");
    api.getChat.mockResolvedValue({ type: "channel", id: -100987654 });
    await receipt();
    await deposit();
    expect(api.getChat).toHaveBeenCalledWith("-100987654");
    expect(api.sendPhoto.mock.calls.map(([id]) => id)).toEqual([-100987654, -100987654, 777]);
  });
});
