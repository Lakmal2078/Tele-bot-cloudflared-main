import { InlineKeyboard } from "grammy";
import type { Env } from "./types";
import { securityHeaders } from "./security";
import copy from "./publicBrandCopy.json";
import { PUBLIC_BRAND_STYLE } from "./publicBrandStyle";

type Lang = "si" | "en" | "ta";
type CopyKey = keyof typeof copy.en;
const localeList = [
  { lang: "si", name: "සිංහල", path: "/" },
  { lang: "en", name: "EN", path: "/en/" },
  { lang: "ta", name: "தமிழ்", path: "/ta/" },
] as const;
function localeCopy(lang: Lang) {
  return lang === "en" ? copy.en : lang === "ta" ? copy.ta : copy.si;
}
function localePath(lang: Lang) {
  return lang === "en" ? "/en/" : lang === "ta" ? "/ta/" : "/";
}

export function neutralBrandingEnabled(env: Pick<Env, "PUBLIC_BRANDING_MODE">): boolean {
  return env.PUBLIC_BRANDING_MODE?.trim().toLowerCase() === "neutral";
}

function language(value?: string): Lang {
  const code = value?.toLowerCase().split("-")[0];
  return code === "en" || code === "ta" ? code : "si";
}

const escape = (value: string): string => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const markHtml = '<svg class="mark" viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="62" height="62" rx="15" fill="#121c29" stroke="#00e5a0" stroke-opacity=".55"/><path fill="#00e5a0" d="M14 15h22v7H21v8h12v7H21v12h-7z"/><path fill="none" stroke="#f8fafc" stroke-width="6" stroke-linecap="round" d="M50 23a12 12 0 1 0 0 22"/></svg>';
const icons = {
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  privacy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6l8-3z"/><path d="m9 12 2 2 4-5"/></svg>',
  support: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 18l-2 3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3z"/><path d="M8 9h8M8 13h5"/></svg>',
};

export function renderNeutralLanding(request: Request, nonce?: string): string {
  const url = new URL(request.url);
  const lang = language(url.pathname.match(/^\/(si|en|ta)\/?$/i)?.[1] || url.searchParams.get("lang") || undefined);
  const c = localeCopy(lang);
  const tx = (key: CopyKey) => escape(c[key]);
  const navHtml = localeList.map(l => '<a class="locale-link" href="' + l.path + '" lang="' + l.lang + '"'
    + (l.lang === lang ? ' aria-current="page"' : '') + '>' + l.name + '</a>').join("");
  const cards = (["info", "privacy", "support"] as const).map(key =>
    '<article class="card"><span class="symbol">' + icons[key] + '</span><h2>' + tx(key)
    + '</h2><p>' + tx(`${key}Body`) + '</p></article>').join("");
  const favicon = "data:image/svg+xml," + encodeURIComponent(markHtml);
  const nonceAttr = nonce ? ' nonce="' + escape(nonce) + '"' : '';
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#080d16"><title>FastCash LK — ${tx("brandline")}</title>
<meta name="description" content="${tx("intro")}"><link rel="icon" href="${favicon}">
<style${nonceAttr}>${PUBLIC_BRAND_STYLE}
.locale-link{padding:7px 10px;border-radius:8px;text-decoration:none;white-space:nowrap}.locale-link[aria-current=page]{background:var(--accent);color:var(--bg);font-weight:700}.languages{flex-wrap:wrap}
</style></head><body>
<header><div class="shell top"><a class="brand" href="${localePath(lang)}">${markHtml}<div><span class="brand-name">FastCash LK</span><span class="brandline">${tx("brandline")}</span></div></a><nav class="languages" aria-label="${tx("language")}">${navHtml}</nav></div></header>
<main class="shell"><div class="introline"><p class="eyebrow">${tx("status")}</p></div>
<section class="hero"><div class="hero-copy"><h1>${tx("headline")}</h1><p class="lead">${tx("intro")}</p></div>
<section class="status-panel"><div class="status-head"><span class="status-icon" aria-hidden="true">Ⅱ</span><h2 class="status-title">${tx("closed")}</h2></div>
<div class="status-row"><span>${tx("deposit")}</span><span class="status-label">${tx("unavailable")}</span></div>
<div class="status-row"><span>${tx("withdraw")}</span><span class="status-label">${tx("unavailable")}</span></div></section></section>
<section class="cards">${cards}</section><section class="faq"><h2>${tx("faq")}</h2>
<details><summary>${tx("q1")}</summary><p>${tx("a1")}</p></details><details><summary>${tx("q2")}</summary><p>${tx("a2")}</p></details></section></main>
<footer class="footer"><div class="shell"><p>${tx("foot")}</p></div></footer></body></html>`;
}

export function neutralCommands(lang: Lang) {
  const c = localeCopy(lang);
  return [
    { command: "start", description: c.brandline },
    { command: "status", description: c.status },
    { command: "privacy", description: c.privacy },
    { command: "support", description: c.support },
    { command: "language", description: c.language },
  ];
}

export function neutralBotReply(userLang?: string, callback?: string, message?: string) {
  const action = callback?.match(/^fc:(si|en|ta):(menu|status|privacy|support)$/);
  const lang = action ? language(action[1]) : language(userLang);
  const c = localeCopy(lang);
  // Split the first command token and validate a bounded optional bot mention.
  const token = message?.trimStart().slice(0, 128).split(/\s/, 1)[0] ?? "";
  const parts = token.toLowerCase().split("@");
  const rawCommand = parts.shift() ?? "";
  const mention = parts.shift();
  const command = !parts.length && (mention === undefined || /^[a-z0-9_]{1,32}$/.test(mention))
    && ["/start", "/menu", "/status", "/privacy", "/support", "/language", "/help"].includes(rawCommand)
    ? rawCommand.slice(1) : undefined;
  const key = action?.[2] ?? command;
  const text = key === "status" ? c.statusReply : key === "privacy" ? c.privacyReply
    : key === "support" || key === "help" ? c.supportBody : c.greeting;
  const keyboard = new InlineKeyboard()
    .text(c.status, `fc:${lang}:status`).row()
    .text(c.privacy, `fc:${lang}:privacy`).text(c.support, `fc:${lang}:support`).row();
  for (const l of localeList) keyboard.text(l.name, `fc:${l.lang}:menu`);
  return { text, keyboard };
}

/** Neutral landing pages require no scripts, remote assets, forms or fetches. */
export function neutralLandingHeaders(nonce: string): Record<string, string> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(nonce)) throw new Error("Invalid CSP nonce");
  return {
    ...securityHeaders(),
    "Content-Security-Policy": "default-src 'none'; style-src 'nonce-" + nonce
      + "'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
  };
}
