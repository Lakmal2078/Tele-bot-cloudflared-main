import { describe, expect, it } from "vitest";
import { renderLandingPage } from "../src/landingPage";
import type { Env, D1Database } from "../src/types";
import { createMockD1 } from "./helpers/mockD1";

// Minimal fixture: only the bindings the landing page reads during render.
const env = {
  DB: createMockD1() as D1Database,
  BOT_TOKEN: "mock_token_123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ",
  PUBLIC_BASE_URL: "https://fast-xbet.lk",
  ADMIN_IDS: "123456789",
  CHANNEL_USERNAME: "@fast_xbet_official_tips",
  CHANNEL_URL: "https://t.me/fast_xbet_official_tips",
  WEBHOOK_SECRET: "mock_webhook_secret_long_enough_16chars",
  XBET_LINK: "https://refpa.top/L?tag=d_mock&p=/registration/",
  XBET_PROMO_CODE: "VGSL",
  MIN_TRANSACTION_LKR: "1000",
  MAX_TRANSACTION_LKR: "500000",
} as unknown as Env;

function renderHtml(): string {
  return renderLandingPage(env, new Request("https://fast-xbet.lk/si/"), "testnonce");
}

describe("landing page accessibility markup", () => {
  it("mode and sport tabs use valid tablist/tab ARIA roles and aria-selected", () => {
    const html = renderHtml();
    expect(html).toContain('<div class="tipModeTabs" role="tablist"');
    expect(html).toContain('role="tab" class="tipModeTab active" data-mode="tips" aria-selected="true" aria-controls="tipCardGrid"');
    expect(html).toContain('role="tab" class="tipModeTab" data-mode="odds" aria-selected="false" aria-controls="tipCardGrid"');
    expect(html).toContain('<div class="tipTabs" id="tipTabs" role="tablist" aria-label="ක්‍රීඩාව අනුව Tips පෙරහන් කරන්න">');
    expect(html).toContain('role="tab" data-sport="all" class="tipTab active" aria-selected="true" aria-controls="tipCardGrid"');
    expect(html).toContain('role="tab" data-sport="football" class="tipTab" aria-selected="false" aria-controls="tipCardGrid"');
  });

  it("security section uses h2 for its primary heading and chatTitle stacks b/span", () => {
    const html = renderHtml();
    expect(html).toContain('id="security"');
    expect(html).toMatch(/id="security"[\s\S]*?<div class="securityHead">[\s\S]*?<h2>/);
    expect(html).toContain(".chatTitle b, .chatTitle span { display: block;");
  });

  it("promoCopyBtn aria-label includes visible button text for label-content-name-mismatch", () => {
    const htmlEn = renderLandingPage(env, new Request("https://fast-xbet.lk/"), "testnonce");
    expect(htmlEn).toContain('id="promoCopyBtn" aria-label="Copy Code — VGSL"');
    const htmlSi = renderHtml();
    expect(htmlSi).toContain('id="promoCopyBtn" aria-label="කේතය පිටපත් කරන්න — VGSL"');
  });

  it("bot status widget is a native button, not a focusable status div", () => {
    const html = renderHtml();
    expect(html).toMatch(/<button type="button" class="botStatusWidget" id="botStatusWidget"/);
    expect(html).toContain('<span class="botStatusLabel" id="botStatusLabel" role="status" aria-live="polite">');
  });

  it("ticker is a labelled region with a pause control", () => {
    const html = renderHtml();
    expect(html).toContain('role="region" aria-label="Bot යාවත්කාලීන');
    expect(html).toContain('class="tickerPause" aria-pressed="false"');
    expect(html).toContain(".tickerBar.paused .tickerItems");
  });

  it("ticker uses a seamless, faster loop and respects reduced-motion preferences", () => {
    const html = renderHtml();
    expect(html).toContain("animation: ticker-scroll 24s linear infinite;");
    expect(html).toContain('<div class="tickerGroup" aria-hidden="true">');
    expect(html).toContain("@media (prefers-reduced-motion: reduce)");
    expect(html).toContain(".tickerItems { animation: none; transform: none; }");
  });

  it("Sinhala hero heading reads as one continuous phrase without a forced line break", () => {
    const html = renderLandingPage(env, new Request("https://fast-xbet.lk/?lang=si"), "testnonce");
    expect(html).toContain('class="heroHeading heroHeading--si"');
    expect(html).toContain("ඔබේ සේවාවන්ට <span class=\"hl-gradient hl-tips\">එක්</span> <span class=\"hl-gradient hl-cash\">Telegram</span> මධ්‍යස්ථානයක්.");
    expect(html).toContain(".heroHeading--si .hero-line { display: inline; }");
  });

  it("footer legal controls share the same inline link alignment", () => {
    const html = renderHtml();
    expect(html).toContain(".footerLinks { display: flex; flex-wrap: wrap; align-items: center;");
    expect(html).toContain(".footerLinkBtn {\ndisplay: inline-flex; align-items: center;");
  });

  it("team crest images no longer carry abbreviation alt text", () => {
    const html = renderHtml();
    expect(html).not.toMatch(/crests\.football-data\.org\/\d+\.png" alt="[A-Z]{2}"/);
  });

  it("chat mockup container is a region landmark", () => {
    expect(renderHtml()).toContain('<div class="phone" role="region" aria-label="Telegram bot සංවාද පෙරදසුන">');
  });

  it("secondary text colour is raised to meet 4.5:1 contrast on the card surface", () => {
    expect(renderHtml()).toContain("--faint:#7d8fa6;");
  });

  it("dialogs keep Tab focus inside while open", () => {
    const html = renderHtml();
    const tabHandlers = html.split('e.key === "Tab"').length - 1;
    expect(tabHandlers).toBeGreaterThanOrEqual(2);
  });
});

it("renders accessible contact links with nonce and no inline handlers", () => {
  for (const path of ["/", "/si/", "/ta/"]) {
    const html = renderLandingPage({ ...env, WHATSAPP_NUMBER: "94770000000", FACEBOOK_PAGE_URL: "https://facebook.com/fastxcash" }, new Request("https://fast-xbet.lk" + path), "contact-nonce");
    const links = html.match(/<a class="contactLink[^>]+>/g) || [];
    expect(links.length).toBeGreaterThanOrEqual(4);
    for (const link of links) {
      expect(link).toContain('target="_blank" rel="noopener noreferrer"');
      expect(link).toMatch(/aria-label="[^"]+"/);
      expect(link).not.toMatch(/\son\w+=/i);
    }
    expect(html).toContain('nonce="contact-nonce"');
    expect(html).toContain(".contactLink:focus-visible");
    expect(html).toContain("min-width:44px;min-height:44px");
  }
});

it("keeps the calculator and support link accessible by their visible labels in every locale", () => {
  for (const [path, sliderLabel] of [["/", "Deposit amount slider"], ["/si/", "තැන්පතු මුදල තෝරන්න"], ["/ta/", "வைப்புத் தொகையைத் தேர்ந்தெடுக்கவும்"]]) {
    const html = renderLandingPage(env, new Request("https://fast-xbet.lk" + path), "testnonce");
    expect(html).toContain('class="calcSlider" aria-label="' + sliderLabel + '"');
    expect(html.match(/<a[^>]*id="calcCtaBtn"[^>]*>/)?.[0]).not.toContain("aria-label");
    expect(html).toContain('aria-label="BeGambleAware.org — ');
    expect(html).not.toContain('href="/privacy" target="_blank"');
  }
});

it("localizes landmark and control aria-labels in Sinhala and Tamil without mixed scripts", () => {
  const htmlSi = renderLandingPage(env, new Request("https://fast-xbet.lk/si/"), "testnonce");
  expect(htmlSi).toContain("Cloudflare Edge සහ SSL");
  expect(htmlSi).not.toContain("Cloudflare Edge மற்றும் SSL");
  expect(htmlSi).toContain('aria-label="ප්‍රධාන මෙනුව"');
  expect(htmlSi).toContain('aria-label="භාෂාව"');

  const htmlTa = renderLandingPage(env, new Request("https://fast-xbet.lk/ta/"), "testnonce");
  expect(htmlTa).toContain('aria-label="முதன்மை வழிசெலுத்தல்"');
  expect(htmlTa).toContain('aria-label="மொழி"');
  expect(htmlTa).toContain("🌐 சிங்களம் / ஆங்கிலம் / தமிழ்");

  expect(htmlSi).toContain('data-pause-label="නවත්වන්න" data-play-label="ධාවනය කරන්න"');
  expect(htmlSi).toContain('data-pause-aria="යාවත්කාලීන ගමන නවත්වන්න" data-play-aria="යාවත්කාලීන ගමන ධාවනය කරන්න"');
  expect(htmlTa).toContain('data-pause-label="நிறுத்து" data-play-label="இயக்கு"');
  expect(htmlTa).toContain('data-pause-aria="செய்தி நகர்வை நிறுத்தவும்" data-play-aria="செய்தி நகர்வை இயக்கவும்"');
});
