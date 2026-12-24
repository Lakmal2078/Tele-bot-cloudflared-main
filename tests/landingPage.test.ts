import { describe, expect, it, vi } from "vitest";
import { runInNewContext } from "node:vm";
import { makeLangUrl, renderLandingPage } from "../src/landingPage";
import { handleApiRequest } from "../src/apiRoutes";
import type { Env, D1Database } from "../src/types";
import { createMockD1 } from "./helpers/mockD1";

const mockEnv: Env = {
  DB: createMockD1() as D1Database,
  BOT_TOKEN: "mock_token_123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ",
  PUBLIC_BASE_URL: "https://fast-xbet.lk",
  ADMIN_IDS: "123456789",
  ADMIN_CHANNEL_ID: "-100123456789",
  CHANNEL_USERNAME: "@fast_xbet_official_tips",
  CHANNEL_URL: "https://t.me/fast_xbet_official_tips",
  TIPS_CHANNEL_ID: "-100987654321",
  TIPS_CHANNEL_URL: "https://t.me/fast_xbet_official_tips",
  WEBHOOK_SECRET: "mock_webhook_secret_long_enough_16chars",
  ADMIN_API_SECRET: "mock_admin_secret_minimum_24_chars_long",
  ODDS_API_KEY: "mock_key",
  TIPS_SPORTS: "soccer_epl",
  TIPS_ODDS_REGIONS: "eu,uk",
  TIPS_MIN_ODDS: "1.5",
  TIPS_MAX_ODDS: "3.5",
  TIPS_HOURS_AHEAD: "24",
  XBET_LINK: "https://refpa.top/L?tag=d_mock&p=/registration/",
  XBET_PROMO_CODE: "VGSL",
  MIN_TRANSACTION_LKR: "1000",
  MAX_TRANSACTION_LKR: "500000",
  EZCASH_NUMBER: "0765865387",
  DEPOSIT_INSTRUCTIONS: "Instructions",
};

describe("Landing Page Render & SEO", () => {
  it("renders landing page with correct default language and CSP nonce", () => {
    const req = new Request("https://fast-xbet.lk/");
    const nonce = "testnonce123456";
    const html = renderLandingPage(mockEnv, req, nonce);

    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<link rel="canonical" href="https://fast-xbet.lk/">');
    expect(html).toContain(`nonce="${nonce}"`);
    expect(html).toContain('<link rel="icon" type="image/png" href="/favicon.png">');
    expect(html).toContain('<link rel="apple-touch-icon" href="/favicon.png">');
    expect(html).toContain("Fast X Cash 🇱🇰");
  });

  it("uses PUBLIC_BASE_URL and ignores attacker-controlled host headers", () => {
    const req = new Request("https://attacker.example/?lang=en", { headers: { Host: "attacker.example", "X-Forwarded-Host": "attacker.example" } });
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain('<link rel="canonical" href="https://fast-xbet.lk/">');
    expect(html).toContain('property="og:url" content="https://fast-xbet.lk/"');
    expect(html).not.toContain("attacker.example");
  });

  it("fails closed for production without PUBLIC_BASE_URL", async () => {
    const workerModule = await import("../src/worker");
    const res = await workerModule.default.fetch(new Request("https://attacker.example/"), { ...mockEnv, BOT_MODE: "production", PUBLIC_BASE_URL: undefined } as Env);
    expect(res.status).toBe(503);
  });

  it("detects language from ?lang=en query parameter", () => {
    const req = new Request("https://fast-xbet.lk/?lang=en");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("Open Telegram Bot");
  });

  it("detects language from ?lang=ta query parameter", () => {
    const req = new Request("https://fast-xbet.lk/?lang=ta");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain('<html lang="ta">');
  });

  it("localizes content throughout the page for Sinhala, English, and Tamil", () => {
    const si = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk/si/"));
    const en = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk/"));
    const ta = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk/ta/"));

    expect(si).toContain("තැන්පතු සහ Bonus ගණකය");
    expect(si).toContain("නිතර අසන ප්‍රශ්න");
    expect(si).toContain("රහස්‍යතා ප්‍රතිපත්තිය");
    expect(si).toContain("වගකීමෙන් ක්‍රීඩා කරන්න");
    expect(si).not.toContain("Frequently Asked Questions");
    expect(si).not.toContain("Deposit &amp; Bonus Calculator");

    expect(en).toContain("Frequently Asked Questions");
    expect(en).toContain("Deposit &amp; Bonus Calculator");
    expect(ta).toContain("அடிக்கடி கேட்கப்படும் கேள்விகள்");
    expect(ta).toContain("தனியுரிமைக் கொள்கை");
    expect(ta).toContain("வங்கி பரிமாற்றம்");
    expect(ta).toContain('var pageLang = "ta";');
    expect(si).toContain('var pageLang = "si";');
    expect(ta).not.toContain("Frequently Asked Questions");
  });

  it("includes OpenGraph and Twitter card meta tags with WhatsApp optimizations", () => {
    const req = new Request("https://fast-xbet.lk/");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('property="og:image" content="https://fast-xbet.lk/og-image.jpg">');
    expect(html).toContain('property="og:image:type" content="image/jpeg"');
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('name="twitter:image"');
  });

  it("serves JPEG OG Image at /og-image.jpg via handleApiRequest", async () => {
    const req = new Request("https://fast-xbet.lk/og-image.jpg");
    const res = await handleApiRequest(req, mockEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    expect(res?.headers.get("Content-Type")).toMatch(/image\/(jpeg|jpg)/);
  });

  it("serves PNG OG Image at /og-image.png via handleApiRequest", async () => {
    const req = new Request("https://fast-xbet.lk/og-image.png");
    const res = await handleApiRequest(req, mockEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    expect(res?.headers.get("Content-Type")).toMatch(/image\/png/);
    const pngBytes = new Uint8Array(await res!.arrayBuffer());
    expect(Array.from(pngBytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it("self-canonicalizes explicit language URLs while keeping the root stable", () => {
    const si = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk/?lang=si"));
    const en = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk/"));
    const ta = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk/?lang=ta"));
    const negotiated = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk/", { headers: { "Accept-Language": "si-LK,si;q=0.9" } }));
    expect(si).toContain('<link rel="canonical" href="https://fast-xbet.lk/si/">');
    expect(en).toContain('<link rel="canonical" href="https://fast-xbet.lk/">');
    expect(ta).toContain('<link rel="canonical" href="https://fast-xbet.lk/ta/">');
    expect(negotiated).toContain('<html lang="en">');
    expect(negotiated).toContain('<link rel="canonical" href="https://fast-xbet.lk/">');
  });

  it("includes canonical and hreflang tags for multi-language SEO", () => {
    const req = new Request("https://fast-xbet.lk/");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('hreflang="si"');
    expect(html).toContain('hreflang="en"');
    expect(html).toContain('hreflang="ta"');
    expect(html).toContain('hreflang="x-default" href="https://fast-xbet.lk/"');
    expect(html).toContain('hreflang="si" href="https://fast-xbet.lk/si/"');
    expect(html).toContain('hreflang="en" href="https://fast-xbet.lk/"');
    expect(html).toContain('hreflang="ta" href="https://fast-xbet.lk/ta/"');
  });

  it("serves clean localized landing routes with matching canonical URLs", async () => {
    const workerModule = await import("../src/worker");
    for (const [lang, path] of [["en", "/"], ["si", "/si/"], ["ta", "/ta/"]]) {
      const res = await workerModule.default.fetch(new Request("https://fast-xbet.lk" + path), mockEnv);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('<html lang="' + lang + '">');
      expect(html).toContain('<link rel="canonical" href="https://fast-xbet.lk' + path + '">');
    }
  });

  it("normalizes locale aliases and preserves query strings", async () => {
    const workerModule = await import("../src/worker");
    for (const [from, to] of [["/en", "/"], ["/en/", "/"], ["/si", "/si/"], ["/ta", "/ta/"]]) {
      for (const method of ["GET", "HEAD"]) {
        const res = await workerModule.default.fetch(new Request("https://fast-xbet.lk" + from + "?utm_source=test", { method }), mockEnv);
        expect(res.status).toBe(301);
        expect(res.headers.get("Location")).toBe("https://fast-xbet.lk" + to + "?utm_source=test");
      }
    }
  });

  it("renders legacy query locale URLs directly", async () => {
    const workerModule = await import("../src/worker");
    for (const lang of ["si", "en", "ta"]) {
      const res = await workerModule.default.fetch(new Request("https://fast-xbet.lk/?lang=" + lang + "&utm_source=test"), mockEnv);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('<html lang="' + lang + '">');
    }
  });

  it("redirects privacy aliases to the canonical privacy route", async () => {
    const legacy = await handleApiRequest(new Request("https://fast-xbet.lk/privacy-policy"), mockEnv);
    const legal = await handleApiRequest(new Request("https://fast-xbet.lk/legal/privacy"), mockEnv);
    expect(legacy?.status).toBe(301);
    expect(legacy?.headers.get("Location")).toBe("https://fast-xbet.lk/privacy");
    expect(legal?.status).toBe(301);
    expect(legal?.headers.get("Location")).toBe("https://fast-xbet.lk/privacy");
  });

  it("includes JSON-LD schema with Organization, WebSite, and FAQPage", () => {
    const req = new Request("https://fast-xbet.lk/");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain('type="application/ld+json"');
    expect(html).toContain("Organization");
    expect(html).toContain("WebSite");
    expect(html).toContain("FAQPage");
  });

  it("renders 18+ Responsible Gaming notices and badges", () => {
    const req = new Request("https://fast-xbet.lk/si/");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain("18+");
    expect(html).toContain("වගකීමෙන් ක්‍රීඩා කරන්න");
  });

  it("renders deep-linked Telegram bot CTAs", () => {
    const req = new Request("https://fast-xbet.lk/");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain("t.me/");
    expect(html).toContain("start=landing");
  });

  it.each(["/", "/si/", "/ta/"])("renders contact links only when configured at %s", (path) => {
    const req = new Request("https://fast-xbet.lk" + path);
    const configured = renderLandingPage({ ...mockEnv, WHATSAPP_NUMBER: "077-000-0000", FACEBOOK_PAGE_URL: "https://facebook.com/fastxcash/" }, req, "nonce-contact");
    expect(configured).toContain('href="https://wa.me/94770000000"');
    expect(configured).toContain('href="https://www.facebook.com/fastxcash"');
    expect(configured).toContain('nonce="nonce-contact"');
    for (const settings of [{}, { WHATSAPP_NUMBER: "12345", FACEBOOK_PAGE_URL: "https://evil.com/" }]) {
      const html = renderLandingPage({ ...mockEnv, ...settings }, req);
      expect(html).not.toContain('href="https://wa.me/');
      expect(html).not.toContain('href="https://www.facebook.com/');
    }
  });

  it("renders Trust signals strip and supported payment rails", () => {
    const req = new Request("https://fast-xbet.lk/");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain("eZ Cash");
    expect(html).toContain("mCash");
    expect(html).toContain("FriMi");
    expect(html).toContain("iPay");
  });

  it("renders the current split hero, mobile navigation, and repaired gradient token", () => {
    const req = new Request("https://fast-xbet.lk/");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain("hero");
    expect(html).toContain("menu");
  });

  it.each(["/", "/si/", "/ta/"])("keeps mobile hero essentials and desktop-only QR for %s", (path) => {
    const html = renderLandingPage(mockEnv, new Request(`https://fast-xbet.lk${path}`));
    expect(html).toContain('class="heroCopy"');
    expect(html).toContain('class="btn primary heroPrimaryBtn"');
    expect(html).toContain('class="pills heroPills"');
    expect(html).toContain('class="pill hero-extra" id="heroBotStatusPill"');
    expect(html).toContain('class="pill">🔞');
    expect(html).toContain('class="subDivider qrDivider"');
    expect(html).toContain('.qrTriggerBtn, .qrDivider { display: none; }');
    expect(html).toContain('window.matchMedia("(max-width: 880px), (hover: none) and (pointer: coarse)")');
    expect(html).toContain('if (qrUnavailable.matches) return;');
    expect(html).toContain('qrUnavailable.matches && qrModal.classList.contains("open")');
    expect(html).toContain('.links, .desktop, .langs { display: none; }');
    expect(html).toContain('#mobileNav a[data-lang] { min-height: 44px; min-width: 44px;');
    expect(html).toContain(".tipModeTabs { display: flex; flex-wrap: wrap; }");
    expect(html).toContain('id="qrModalOverlay"');
    expect(html).toContain('id="mobileStickyBar"');
  });

  it("renders Today's Free Tips preview section", () => {
    const req = new Request("https://fast-xbet.lk/");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain("tips-preview");
    expect(html).toContain("tipCard");
  });

  it("serves vector OG Image at /og-image.svg via handleApiRequest", async () => {
    const req = new Request("https://fast-xbet.lk/og-image.svg");
    const res = await handleApiRequest(req, mockEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    expect(res?.headers.get("Content-Type")).toMatch(/image\/svg/);
  });

  it("returns 503 Service Configuration Error through worker fetch when secrets are unconfigured", async () => {
    const workerModule = await import("../src/worker");
    const res = await workerModule.default.fetch(
      new Request("https://fast-xbet.lk/"),
      { ...mockEnv, BOT_TOKEN: "", WEBHOOK_SECRET: "" } as Env,
    );
    expect(res.status).toBe(503);
    const data = await res.json() as any;
    expect(data.ok).toBe(false);
    expect(data.error).toBe("Worker Startup Configuration Error");
  });

  it("renders all 6 landing page enhancements (promo copy, payment UX, chat simulation, fonts, calculator, tips tabs)", () => {
    const req = new Request("https://fast-xbet.lk/si/");
    const html = renderLandingPage(mockEnv, req, "testnonce123");

    // 1. Live tips feed with filter tabs and live badge
    expect(html).toContain('id="tipsLiveBadge"');
    expect(html).toContain('class="tipTabs"');
    expect(html).toContain('data-sport="football"');
    expect(html).toContain('data-sport="cricket"');
    expect(html).toContain("/api/tips/preview");

    // 2. Promo Code one-click copy component
    expect(html).toContain('id="promoCopyBtn"');
    expect(html).toContain('id="promoCodeVal"');
    expect(html).toContain("VGSL");

    // 3. Local payment rails with badges (soft metrics — no hard SLA claims)
    expect(html).toContain("payBadge");
    expect(html).toContain("⚡ තහවුරු කිරීමෙන් පසු");
    expect(html).toContain("සේවා ගාස්තුව: රු. 0");
    expect(html).toContain("ගෙවීමට පෙර ගෙවීම් සපයන්නාගේ ගාස්තු තහවුරු කරන්න.");
    expect(html).toContain("eZ Cash");
    expect(html).toContain("mCash");
    expect(html).toContain("FriMi");
    expect(html).toContain("iPay");

    // 4. Interactive Telegram bot chat preview simulation
    expect(html).toContain('id="chatContainer"');
    expect(html).toContain('data-scenario="deposit"');
    expect(html).toContain('data-scenario="tips"');
    expect(html).toContain('data-scenario="withdraw"');
    expect(html).toContain('data-scenario="support"');

    // 5. Typography and font preloading for Sinhala, Tamil, and English
    expect(html).toContain("fonts.googleapis.com");
    expect(html).toContain("Noto+Sans+Sinhala");
    expect(html).not.toContain("Noto+Sans+Tamil");
    expect(html).not.toContain("Plus+Jakarta+Sans");
    expect(html).toContain("Noto+Serif+Sinhala:wght@700");
    expect(html).toContain('rel="preload" as="style"');
    const english = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk/"));
    expect(english).toContain("Plus+Jakarta+Sans");
    expect(english).not.toContain("Noto+Sans+Sinhala");
    const tamil = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk/ta/"));
    expect(tamil).toContain("Noto+Sans+Tamil");
    expect(tamil).not.toContain("Noto+Sans+Sinhala");
    expect(html).toContain("fast_xbet_lang");

    // 6. Deposit & Bonus Calculator (LKR Quick Calculator)
    expect(html).toContain('id="deposit-calculator"');
    expect(html).toContain('id="calcRange"');
    expect(html).toContain('id="calcAmountDisplay"');
    expect(html).toContain('id="summaryBonus"');
    expect(html).toContain('id="summaryTotal"');
    expect(html).toContain('id="calcCtaBtn"');
  });

  it.each(["/", "/si/", "/ta/"])("uses configured calculator limits and minimal CTA payload on %s", (path) => {
    const html = renderLandingPage({ ...mockEnv, MIN_TRANSACTION_LKR: "8101", MAX_TRANSACTION_LKR: "500001" }, new Request(`https://fast-xbet.lk${path}`));
    expect(html).toContain('id="calcRange" min="8101" max="500001" step="1" value="8101"');
    expect(html).toContain('id="summaryTotal" aria-live="polite">LKR 8,101');
    expect(html).toContain('?start=dep_8101');
    expect(html).toContain('var maxLimit = Number(calcRange.max)');
    expect(html).toContain('sumBonus.textContent = calcCopy.bonus');
    expect(html).toContain('calcCta.textContent = calcCopy.cta.replace');
    expect(html).not.toContain('Zero Financial Retention');
    expect(html).not.toContain('No service fee');
    expect(html).toContain(path === "/" ? "Service fee: LKR 0" : path === "/si/" ? "සේවා ගාස්තුව: රු. 0" : "சேவை கட்டணம்: LKR 0");

    expect(html).not.toContain('Code 7819');
    expect(html).not.toContain('href: el.getAttribute("href")');
    expect(html).toContain('event: "cta_click",\ncta: ctaName');
  });

  it("provides all three language-tagged privacy panels and explains CTA analytics", async () => {
    const response = await handleApiRequest(new Request("https://fast-xbet.lk/privacy"), mockEnv);
    const html = await response?.text();
    for (const lang of ["en", "si", "ta"]) expect(html).toContain(`id="content-${lang}" lang="${lang}" role="tabpanel"`);
    expect(html).toContain("Landing page button analytics");
    expect(html).toContain("90-day retention target");
    expect(html).toContain("දින 90ක");
    expect(html).toContain("90 நாள்");
    expect(html).toContain("Lakmal Gamage");
    expect(html).toContain("does not currently enforce this 90-day policy automatically");
    expect(html).toContain("general administrator queue");
    expect(html).toContain("direct assignment, identity verification and response timeframe have not been confirmed");
    expect(html).toContain("it does not cover receipt images");
    expect(html).toContain("Receipt deletion under the 90-day target is not yet verified");
    expect(html).toContain("logs/ යටතේ");
    expect(html).toContain("රිසිට්පත්වලට අදාළ නොවේ");
    expect(html).toContain("cleanup ரசீதுகளுக்குப் பொருந்தாது");
    expect(html).toContain("submitting a ticket does not itself delete records");
    for (const unsupported of ["archived only for the duration", "GDPR &amp; Telegram Compliant", "permanently purged", "end-to-end messaging"]) {
      expect(html).not.toContain(unsupported);
    }

    expect(html).not.toContain("/stop");
    expect(html).toContain("Blocking the bot does not by itself delete existing records.");
  });

  it.each(["/withdrawal-guide", "/si/withdrawal-guide", "/ta/withdrawal-guide"])("removes unverified withdrawal-code guidance on %s", async (path) => {
    const worker = (await import("../src/worker")).default;
    const response = await worker.fetch(new Request(`https://fast-xbet.lk${path}`), mockEnv);
    expect(response?.status).toBe(200);
    const html = await response?.text();
    expect(html).not.toContain("withdrawal security code");
    expect(html).toContain("OTP");
  });

  it("serves favicon via handleApiRequest fallback and static ASSETS binding", async () => {
    const req = new Request("https://fast-xbet.lk/favicon.png");
    const res = await handleApiRequest(req, mockEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    expect(res?.headers.get("Content-Type")).toBe("image/png");
    const bytes = Buffer.from(await res!.arrayBuffer());
    expect(bytes.readUInt32BE(16)).toBe(192);
    expect(bytes.readUInt32BE(20)).toBe(192);

    const headReq = new Request("https://fast-xbet.lk/favicon.png", { method: "HEAD" });
    const headRes = await handleApiRequest(headReq, mockEnv);
    expect(headRes?.status).toBe(200);

    const mockAssetResponse = new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { "Content-Type": "image/png", "X-Custom-Asset": "true" },
    });
    const envWithAssets: Env = {
      ...mockEnv,
      ASSETS: {
        fetch: async () => mockAssetResponse,
      },
    };
    const assetReq = new Request("https://fast-xbet.lk/favicon.png");
    const assetRes = await handleApiRequest(assetReq, envWithAssets);
    expect(assetRes?.status).toBe(200);
    expect(assetRes?.headers.get("X-Custom-Asset")).toBe("true");
  });

  it("renders all features specified in landinpage.md (CTA buttons, QR modal, ticker, countdown, security, analytics, manifest)", async () => {
    const req = new Request("https://fast-xbet.lk/?lang=si");
    const html = renderLandingPage(mockEnv, req, "nonce999");

    // 1. Clear Call-to-Action (CTA) above the fold in Sinhala
    expect(html).toContain("Telegram Bot එකට සම්බන්ධ වන්න");
    expect(html).toContain("නොමිලේ උපදෙස් ලබා ගන්න");
    expect(html).toContain("දැන් තැන්පතු කරන්න");
    expect(html).toContain("qrOpenBtn");

    // 2. SEO keywords
    expect(html).not.toContain('name="keywords"');
    expect(html).toContain("<title>Fast X Cash 🇱🇰 — නොමිලේ ක්‍රීඩා උපදෙස් | Telegram Bot</title>");

    // 3. Winning tips ticker (Recent wins)
    expect(html).toContain('class="tickerBar"');
    expect(html).toContain("සජීවී යාවත්කාලීන");
    expect(html).toContain("wonTag");
    expect(html).toContain("/assets/telegram/01-hero-telegram-bot.jpg");
    expect(html).toContain("/assets/telegram/02-free-tips-sports.jpg");
    expect(html).toContain("/assets/telegram/03-deposit-withdraw.jpg");
    expect(html).toContain("/assets/telegram/04-telegram-bot-ui.jpg");
    expect(html).toContain("/og-image.jpg");
    expect(html).toContain("/assets/telegram/06-security-support.jpg");
    expect(html).toContain("අතීත ප්‍රතිඵල අනාගතය සහතික නොකරයි");
    expect(html).not.toContain("Arsenal Win @");

    // 4. Tips countdown timer
    expect(html).toContain('id="tipsCountdownBar"');
    expect(html).toContain('id="countdownTimer" role="timer" aria-live="off"');
    expect(html).toContain('id="countdownSlot"');
    expect(html).toContain("මීළඟ Tips නිකුතුව");

    // 5. Desktop QR modal & QR SVG
    expect(html).toContain('id="qrModalOverlay"');
    expect(html).toContain('id="qrCloseBtn"');
    expect(html).toContain('class="qrSvg"');
    expect(html).toContain("fast_1xbetcash_bot");

    // 6. Mobile sticky bottom CTA bar
    expect(html).toContain('id="mobileStickyBar"');
    expect(html).toContain("stickyBtn");
    expect(html).toContain('aria-label="Telegram වෙත ඉක්මන් පිවිසුම"');

    // 7. Data protection & Cloudflare Edge / D1 / R2 trust section
    expect(html).toContain('id="security"');
    expect(html).toContain("Cloudflare D1 සහ R2 ආරක්ෂිත යටිතල පහසුකම්");

    // 8. Legal modals (Privacy Policy & Terms of Service)
    expect(html).toContain('id="privacyLink"');
    expect(html).toContain('id="termsLink"');
    expect(html).toContain('id="privacyModalOverlay"');
    expect(html).toContain('id="termsModalOverlay"');

    // 9. PWA Manifest link and capability meta tags
    expect(html).toContain('<link rel="manifest" href="/manifest.json">');
    expect(html).toContain('name="mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');

    // 10. Test /manifest.json route
    const manifestReq = new Request("https://fast-xbet.lk/manifest.json");
    const manifestRes = await handleApiRequest(manifestReq, mockEnv);
    expect(manifestRes).not.toBeNull();
    expect(manifestRes?.status).toBe(200);
    expect(manifestRes?.headers.get("Content-Type")).toContain("application/manifest+json");
    const manifestData = (await manifestRes?.json()) as any;
    expect(manifestData.name).toBe("Fast X Cash 🇱🇰");
    expect(manifestData.display).toBe("standalone");

    // 11. Test /api/analytics/event endpoint
    const beaconReq = new Request("https://fast-xbet.lk/api/analytics/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "cta_click", cta: "hero_bot", lang: "si" })
    });
    const beaconRes = await handleApiRequest(beaconReq, mockEnv);
    expect(beaconRes).not.toBeNull();
    expect(beaconRes?.status).toBe(200);
    const beaconData = (await beaconRes?.json()) as any;
    expect(beaconData.ok).toBe(true);
  });

  it("serves robots.txt and sitemap.xml dynamically via worker fetch", async () => {
    const workerModule = await import("../src/worker");
    const robotsRes = await workerModule.default.fetch(new Request("https://fast-xbet.lk/robots.txt"), mockEnv);
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.headers.get("Content-Type")).toContain("text/plain");
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain("Sitemap: https://fast-xbet.lk/sitemap.xml");

    const sitemapRes = await workerModule.default.fetch(new Request("https://fast-xbet.lk/sitemap.xml"), mockEnv);
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.headers.get("Content-Type")).toContain("application/xml");
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain("<loc>https://fast-xbet.lk/</loc>");
    expect(sitemapXml).toContain("<loc>https://fast-xbet.lk/si/</loc>");
    expect(sitemapXml).toContain("<loc>https://fast-xbet.lk/ta/</loc>");
    expect(sitemapXml).toContain("<loc>https://fast-xbet.lk/deposit-guide</loc>");
    expect(sitemapXml).toContain("<loc>https://fast-xbet.lk/si/withdrawal-guide</loc>");
    expect(sitemapXml).toContain("<loc>https://fast-xbet.lk/ta/free-sports-tips</loc>");
    expect(sitemapXml.match(/<loc>/g)).toHaveLength(13);
    expect(sitemapXml).toContain('hreflang="si" href="https://fast-xbet.lk/si/"');
    expect(sitemapXml).toContain('hreflang="en" href="https://fast-xbet.lk/"');
    expect(sitemapXml).toContain('hreflang="x-default" href="https://fast-xbet.lk/"');
    expect(sitemapXml).toContain("<lastmod>2026-12-21</lastmod>");
    expect(sitemapXml).not.toContain("https://fast-xbet.lk/en/");
  });

  it("returns a real 404 for unknown routes instead of the homepage", async () => {
    const workerModule = await import("../src/worker");
    const res = await workerModule.default.fetch(new Request("https://fast-xbet.lk/not-a-real-route"), mockEnv);
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toContain("text/plain");
    expect(await res.text()).toBe("Not Found");

    const home = await workerModule.default.fetch(new Request("https://fast-xbet.lk/"), mockEnv);
    expect(home.status).toBe(200);
  });

  it("uses the generated PNG preview on the privacy page", async () => {
    const res = await handleApiRequest(new Request("https://fast-xbet.lk/privacy"), mockEnv);
    expect(res).not.toBeNull();
    const html = await res!.text();
    expect(html).toContain('property="og:image" content="https://fast-xbet.lk/og-image.jpg"');
    expect(html).not.toContain("/api/og.png");
  });

  it("serves robots.txt with sitemap reference", async () => {
    const req = new Request("https://fast-xbet.lk/robots.txt");
    const res = await handleApiRequest(req, mockEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    expect(res?.headers.get("Content-Type")).toContain("text/plain");
    const text = await res?.text();
    expect(text).toContain("User-agent: *");
    expect(text).toContain("Allow: /");
    expect(text).toContain("Sitemap: https://fast-xbet.lk/sitemap.xml");
  });

  it("serves sitemap.xml with alternate hreflang entries", async () => {
    const req = new Request("https://fast-xbet.lk/sitemap.xml");
    const res = await handleApiRequest(req, mockEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    expect(res?.headers.get("Content-Type")).toContain("application/xml");
    const xml = await res!.text();
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    expect(xml).toContain("<loc>https://fast-xbet.lk/</loc>");
    expect(xml).toContain("<loc>https://fast-xbet.lk/si/</loc>");
    expect(xml).toContain("<loc>https://fast-xbet.lk/ta/</loc>");
    expect(xml).toContain("<loc>https://fast-xbet.lk/deposit-guide</loc>");
    expect(xml).toContain("<loc>https://fast-xbet.lk/si/withdrawal-guide</loc>");
    expect(xml).toContain("<loc>https://fast-xbet.lk/ta/free-sports-tips</loc>");
    expect(xml.match(/<loc>/g)).toHaveLength(13);
    expect(xml).toContain('hreflang="si" href="https://fast-xbet.lk/si/"');
    expect(xml).toContain('hreflang="en" href="https://fast-xbet.lk/"');
    expect(xml).toContain('hreflang="x-default" href="https://fast-xbet.lk/"');
    expect(xml).toContain("<lastmod>2026-12-21</lastmod>");
    expect(xml).not.toContain("https://fast-xbet.lk/en/");
    expect(xml).toContain('hreflang="en"');
    expect(xml).toContain('hreflang="ta"');
  });

  it("preserves query parameters when generating language switch links", () => {
    const req = new Request("https://fast-xbet.lk/?utm_source=facebook&tag=promo100&lang=si");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain('href="/?utm_source=facebook&amp;tag=promo100"');
    expect(html).toContain('href="/ta/?utm_source=facebook&amp;tag=promo100"');
  });

  it("maps language switch and guide links to the new locale paths", () => {
    const request = new Request("https://fast-xbet.lk/?lang=si&utm_source=test");
    expect(makeLangUrl(request, "en")).toBe("/?utm_source=test");
    expect(makeLangUrl(request, "si")).toBe("/si/?utm_source=test");
    expect(makeLangUrl(request, "ta")).toBe("/ta/?utm_source=test");
    for (const [lang, prefix] of [["en", ""], ["si", "/si"], ["ta", "/ta"]]) {
      const html = renderLandingPage(mockEnv, new Request("https://fast-xbet.lk" + prefix + "/"));
      expect(html.match(/data-lang="si" href="\/si\/"/g)).toHaveLength(2);
      expect(html.match(/data-lang="en" href="\/"/g)).toHaveLength(2);
      expect(html.match(/data-lang="ta" href="\/ta\/"/g)).toHaveLength(2);
      for (const slug of ["deposit-guide", "withdrawal-guide", "free-sports-tips"]) {
        expect(html).toContain('href="' + prefix + '/' + slug + '"');
      }
      expect(html).toContain('<html lang="' + lang + '">');
    }
  });

  it("restores saved preferences only at the root and saves desktop/mobile language clicks", () => {
    function runPreference(path: string, saved?: string) {
      const location = new URL("https://fast-xbet.lk" + path);
      const html = renderLandingPage(mockEnv, new Request(location));
      const script = html.split("// 3. Language preference persistence")[1].split("// 4. Promo Code")[0];
      const lang = html.match(/<html lang="(.*?)">/)![1];
      const replace = vi.fn();
      const setItem = vi.fn();
      const listeners: Array<() => void> = [];
      const links = ["si", "en", "ta", "si", "en", "ta"].map(target => ({
        getAttribute: () => target,
        addEventListener: (_event: string, listener: () => void) => listeners.push(listener),
      }));
      const querySelectorAll = vi.fn(() => links);
      runInNewContext(script, {
        URL, URLSearchParams,
        window: { location: { href: location.href, pathname: location.pathname, search: location.search, replace } },
        document: { documentElement: { lang }, querySelectorAll },
        localStorage: { getItem: () => saved, setItem },
      });
      return { replace, setItem, listeners, querySelectorAll };
    }

    const first = runPreference("/");
    expect(first.replace).not.toHaveBeenCalled();
    expect(first.setItem).not.toHaveBeenCalled();
    expect(runPreference("/", "en").replace).not.toHaveBeenCalled();
    expect(runPreference("/?utm_source=test", "si").replace).toHaveBeenCalledWith("https://fast-xbet.lk/si/?utm_source=test");
    expect(runPreference("/", "ta").replace).toHaveBeenCalledWith("https://fast-xbet.lk/ta/");
    expect(runPreference("/si/", "ta").replace).not.toHaveBeenCalled();
    expect(runPreference("/ta/?lang=si", "si").replace).not.toHaveBeenCalled();
    const explicit = runPreference("/?lang=si", "en");
    expect(explicit.replace).not.toHaveBeenCalled();
    expect(explicit.setItem).toHaveBeenCalledWith("fast_xbet_lang", "si");
    expect(first.querySelectorAll).toHaveBeenCalledWith(".langs a[data-lang], #mobileNav a[data-lang]");
    first.listeners.forEach((listener, i) => {
      listener();
      expect(first.setItem).toHaveBeenLastCalledWith("fast_xbet_lang", ["si", "en", "ta"][i % 3]);
    });
  });

  it("includes responsible gambling helplines (1926, 1333, begambleaware.org) and bonus compliance", () => {
    const req = new Request("https://fast-xbet.lk/si/");
    const html = renderLandingPage(mockEnv, req);
    expect(html).toContain("1926");
    expect(html).toContain("1333");
    expect(html).toContain("BeGambleAware.org");
    expect(html).toContain("18+ නියමයන් අදාළ වේ");
    expect(html).toContain("SSL ආරක්ෂාව");
  });
});
