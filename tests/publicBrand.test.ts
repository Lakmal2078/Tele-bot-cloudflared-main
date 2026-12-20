import { describe, expect, it, vi } from "vitest";
import { renderLandingPage } from "../src/landingPage";
import { createBot } from "../src/bot";
import { BotError } from "grammy";
import { neutralBotReply, neutralBrandingEnabled, neutralCommands, neutralLandingHeaders, renderNeutralLanding } from "../src/publicBrand";
import type { Env } from "../src/types";
import { createMockD1 } from "./helpers/mockD1";

const env = {
  DB: createMockD1(),
  BOT_TOKEN: "123456789:ABCDEF_mock_bot_token_for_tests",
  WEBHOOK_SECRET: "synthetic_secret_for_tests_only",
  CHANNEL_USERNAME: "@synthetic_test",
  DEPOSIT_INSTRUCTIONS: "synthetic fixture; no real payment destination",
  PUBLIC_BASE_URL: "https://example.test",
  MIN_TRANSACTION_LKR: "1000",
  MAX_TRANSACTION_LKR: "100000",
  ADMIN_IDS: "123456789",
  CASHIER_ENABLED: "false",
  PUBLIC_BRANDING_MODE: "neutral",
} as unknown as Env;

describe("integrated neutral customer brand", () => {
  it.each([["/", "si"], ["/en/", "en"], ["/ta/", "ta"], ["/?lang=en", "en"]])("renders %s in %s", (path, lang) => {
    const html = renderLandingPage(env, new Request("https://example.test" + path), "synthetic-nonce");
    expect(html).toContain('<html lang="' + lang + '">');
    expect(html).toContain("FastCash LK");
    expect(html).toContain('nonce="synthetic-nonce"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("<details>");
    expect(html).not.toMatch(/1xbet|refpa|https:\/\/t\.me|<script|<form|Offline preview/i);
  });

  it("serves the neutral page through the real Worker without legacy scripts or network", async () => {
    const worker = (await import("../src/worker")).default;
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network disabled"));
    try {
      const res = await worker.fetch(new Request("https://example.test/en/"), env);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Security-Policy")).toContain("connect-src 'none'");
      const html = await res.text();
      expect(html).toContain("Service currently paused.");
      expect(html).not.toContain("<script");
      expect(network).not.toHaveBeenCalled();
      const head = await worker.fetch(new Request("https://example.test/en/", { method: "HEAD" }), env);
      expect(await head.text()).toBe("");
    } finally {
      network.mockRestore();
    }
  });

  it("is explicitly enabled by the branch config and doesn't enable cashier", () => {
    expect(neutralBrandingEnabled(env)).toBe(true);
    expect(neutralBrandingEnabled({})).toBe(false);
    expect(env.CASHIER_ENABLED).toBe("false");
    expect(neutralCommands("en").map(c => c.command)).toEqual(["start", "status", "privacy", "support", "language"]);
  });

  it("offers localized informational replies and no payment actions", () => {
    const reply = neutralBotReply("en", "fc:ta:status");
    expect(reply.text).toContain("ரசீதுகளை");
    const callbacks = reply.keyboard.inline_keyboard.flat();
    expect(callbacks.every(button => "callback_data" in button && button.callback_data.startsWith("fc:"))).toBe(true);
    expect(neutralBotReply("en", "deposit").text).toContain("paused");
    expect(neutralBotReply("en", undefined, "/deposit").text).toContain("paused");
  });

  it("rejects malformed callbacks, unrecognized commands and unsafe CSP nonce values", () => {
    expect(neutralBotReply("en", "fc:__proto__:status").text).toContain("paused");
    expect(neutralBotReply("en", undefined, "/status@synthetic_bot").text).toContain("Please do not send money");
    expect(neutralBotReply("en", undefined, "/status@a@b").text).toContain("paused");
    expect(neutralBotReply("en", undefined, "/status@" + "a".repeat(2000)).text).toContain("paused");
    expect(() => neutralLandingHeaders("bad'; script-src *")).toThrow("Invalid CSP nonce");
    const markup = renderNeutralLanding(new Request("https://example.test/?lang=__proto__"), '"><script>');
    expect(markup).toContain('<html lang="si">');
    expect(markup).not.toContain("<script>");
    expect(markup).toContain("&quot;&gt;&lt;script&gt;");
  });

  it("routes a synthetic /start through the actual grammY bot without external API calls", async () => {
    const bot = createBot(env);
    bot.botInfo = { id: 1, first_name: "Synthetic", username: "synthetic_bot", is_bot: true } as typeof bot.botInfo;
    const api = vi.fn(async (_prev, _method, _payload) => ({ ok: true, result: true }) as any);
    bot.api.config.use(api);
    await bot.handleUpdate({
      update_id: 123,
      message: {
        message_id: 1, date: 1, chat: { id: 456, type: "private", first_name: "Synthetic" },
        from: { id: 456, first_name: "Synthetic", is_bot: false, language_code: "en" },
        text: "/start", entities: [{ type: "bot_command", offset: 0, length: 6 }],
      },
    });
    expect(api.mock.calls.map(call => call[1])).toEqual(["sendMessage"]);
    expect(JSON.stringify(api.mock.calls[0][2])).toContain("FastCash LK");
    expect(JSON.stringify(api.mock.calls[0][2])).not.toContain("1XBet");
  });
  it.each(["/status", "/privacy"])("supports advertised admin command %s in neutral mode", async (text) => {
    const bot = createBot(env);
    bot.botInfo = { id: 1, first_name: "Synthetic", username: "synthetic_bot", is_bot: true } as typeof bot.botInfo;
    const api = vi.fn(async (_prev, _method, _payload) => ({ ok: true, result: true }) as any);
    bot.api.config.use(api);
    await bot.handleUpdate({ update_id: 124, message: {
      message_id: 2, date: 1, chat: { id: 123456789, type: "private", first_name: "Synthetic" },
      from: { id: 123456789, first_name: "Synthetic", is_bot: false, language_code: "en" },
      text, entities: [{ type: "bot_command", offset: 0, length: text.length }],
    } });
    const sent = JSON.stringify(api.mock.calls);
    expect(sent).toContain(text === "/status" ? "Please do not send money" : "Do not share");
    expect(sent).toContain("fc:en:status");
    expect(sent).not.toContain("1XBet");
  });

  it("keeps recovery after a synthetic send error neutral", async () => {
    const bot = createBot(env);
    bot.botInfo = { id: 1, first_name: "Synthetic", username: "synthetic_bot", is_bot: true } as typeof bot.botInfo;
    const api = vi.fn(async (_prev, _method, _payload) => ({ ok: true, result: true }) as any);
    api.mockRejectedValueOnce(new Error("synthetic failure"));
    bot.api.config.use(api);
    const update = { update_id: 125, message: {
      message_id: 3, date: 1, chat: { id: 456, type: "private" as const, first_name: "Synthetic" },
      from: { id: 456, first_name: "Synthetic", is_bot: false, language_code: "en" },
      text: "/start", entities: [{ type: "bot_command" as const, offset: 0, length: 6 }],
    } };
    try {
      await bot.handleUpdate(update);
      throw new Error("expected synthetic bot error");
    } catch (err) {
      if (!(err instanceof BotError)) throw err;
      await bot.errorHandler(err);
    }
    const recovery = JSON.stringify(api.mock.calls.at(-1));
    expect(recovery).toContain("fc:en:status");
    expect(recovery).not.toContain("1XBet");
    expect(recovery).not.toContain('"callback_data":"deposit"');
  });

});
