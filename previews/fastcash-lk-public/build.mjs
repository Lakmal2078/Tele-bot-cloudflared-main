import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const copy = JSON.parse(readFileSync(new URL("./copy.json",import.meta.url),"utf8"));
const css = readFileSync(new URL("./style.css",import.meta.url),"utf8");
const client = readFileSync(new URL("./client.js",import.meta.url),"utf8");
// Prevent embedded data from terminating an HTML script element.
const serialized = JSON.stringify(copy).replaceAll("<","\\u003c").replaceAll("\u2028","\\u2028").replaceAll("\u2029","\\u2029");
if (/<\/script/i.test(client) || /<\/style/i.test(css)) throw new Error("Unexpected closing tag in offline source");
const js = "window.PREVIEW_COPY="+serialized+";\n"+client;
const hash = s => createHash("sha256").update(s).digest("base64");
const policy = "default-src 'none'; script-src 'sha256-"+hash(js)+"'; style-src 'sha256-"+hash(css)+"'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; img-src data:";
const markHtml = '<svg class="mark" viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="62" height="62" rx="15" fill="#121c29" stroke="#00e5a0" stroke-opacity=".55"/><path fill="#00e5a0" d="M14 15h22v7H21v8h12v7H21v12h-7z"/><path fill="none" stroke="#f8fafc" stroke-width="6" stroke-linecap="round" d="M50 23a12 12 0 1 0 0 22"/></svg>';
const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const t = (key,tag="span",cls="") => {
 if (!Object.hasOwn(copy.si,key) || !["span","p","h1","h2","summary"].includes(tag)) throw new Error("Invalid translation markup");
 return "<"+tag+(cls?' class="'+escape(cls)+'"':"")+' data-i18n="'+escape(key)+'">'+escape(copy.si[key])+"</"+tag+">";
};
const nav = page => '<header><div class="shell top"><a class="brand" href="website.html" data-page="website.html">'+markHtml+'<div><span class="brand-name">FastCash LK</span>'+t("brandline","span","brandline")+'</div></a><div class="top-actions"><nav class="nav" aria-label="Preview pages"><a data-page="website.html" href="website.html" '+(page==="website"?'aria-current="page"':"")+'>'+t("website")+'</a><a data-page="telegram.html" href="telegram.html" '+(page==="bot"?'aria-current="page"':"")+'>'+t("bot")+'</a></nav><div class="languages" role="group" aria-label="Language"><button type="button" data-lang="si" aria-pressed="true">සිංහල</button><button type="button" data-lang="en" aria-pressed="false">EN</button><button type="button" data-lang="ta" aria-pressed="false">தமிழ்</button></div></div></div></header>';
const icons = {
info:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
privacy:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6l8-3z"/><path d="m9 12 2 2 4-5"/></svg>',
support:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 18l-2 3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3z"/><path d="M8 9h8M8 13h5"/></svg>'};
const website='<div class="introline">'+t("status","p","eyebrow")+t("preview","span","preview")+'</div><section class="hero"><div class="hero-copy">'+t("headline","h1")+t("intro","p","lead")+'</div><section class="status-panel"><div class="status-head"><span class="status-icon" aria-hidden="true">Ⅱ</span>'+t("closed","h2","status-title")+'</div><div class="status-row">'+t("deposit")+t("unavailable","span","status-label")+'</div><div class="status-row">'+t("withdraw")+t("unavailable","span","status-label")+'</div></section></section><section class="cards">'+["info","privacy","support"].map(k=>'<article class="card"><span class="symbol">'+icons[k]+'</span>'+t(k,"h2")+t(k+"Body","p")+'</article>').join("")+'</section><section class="faq">'+t("faq","h2")+[1,2].map(n=>'<details>'+t("q"+n,"summary")+t("a"+n,"p")+'</details>').join("")+'</section>';
const bot='<div class="bot-page"><div class="introline">'+t("brandline","p","eyebrow")+t("preview","span","preview")+'</div>'+t("botTitle","h1")+t("botIntro","p","lead")+'<section class="chat-card" aria-label="Simulated bot conversation"><div class="chat-head">'+markHtml+'<div>'+t("botProfile","h2")+t("botStatus","p")+'</div></div><div class="conversation" id="conversation" role="log" aria-live="polite"><div class="bubble">'+t("greeting")+'</div></div><div class="bot-controls"><div class="options">'+["status","privacy","support"].map(k=>'<button type="button" data-reply="'+k+'">'+t(k)+'</button>').join("")+'</div><div class="chat-note">'+t("noSend","p")+'<button type="button" class="reset" id="reset">'+t("reset")+'</button></div></div></section></div>';
for(const [name,page,content] of [["website.html","website",website],["telegram.html","bot",bot]]) {
 const html = '<!doctype html>\n<html lang="si"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="'+escape(policy)+'"><meta name="robots" content="noindex,nofollow"><title>FastCash LK — '+escape(copy.si[page==="bot"?"botTitle":"website"])+'</title><link rel="icon" href="data:,"><style>'+css+'</style></head><body data-page="'+page+'">'+nav(page)+'<main class="shell">'+content+'</main><footer class="footer"><div class="shell">'+t("foot","p")+'</div></footer><script>'+js+'</script></body></html>\n';
 if (name === "website.html") writeFileSync(new URL("./website.html",import.meta.url),html);
 else writeFileSync(new URL("./telegram.html",import.meta.url),html);
}
console.log("Generated offline website.html and telegram.html.");
