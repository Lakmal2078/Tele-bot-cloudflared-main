/* global window, document, location, URLSearchParams */
(() => {
const table = window.PREVIEW_COPY;
const supported = ["si", "en", "ta"];
function translation(lang, key) {
  const locale = lang === "en" ? table.en : lang === "ta" ? table.ta : table.si;
  return Object.hasOwn(locale, key) && typeof locale[key] === "string" ? locale[key] : "";
}
let current = new URLSearchParams(location.search).get("lang");
if (!supported.includes(current)) current = "si";
const transcript = document.querySelector("#conversation");
const messages = [];
function add(kind,key) { if(messages.length>30)messages.splice(1,2);messages.push({kind,key});renderChat(); }
function renderChat() {
  if (!transcript) return;
  transcript.replaceChildren();
  for (const m of messages) {
    const el = document.createElement("div");
    el.className = "bubble"+(m.kind==="user"?" user":"");
    el.textContent = translation(current, m.key);
    transcript.append(el);
  }
  transcript.scrollTop = transcript.scrollHeight;
}
function setLanguage(lang) {
  if (!supported.includes(lang)) return;
  current = lang;
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = translation(lang, el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-lang]")) el.setAttribute("aria-pressed", String(el.dataset.lang === lang));
  for (const el of document.querySelectorAll("a[data-page]")) {
    if (el.dataset.page === "website.html") el.href = "website.html?lang=" + lang;
    else if (el.dataset.page === "telegram.html") el.href = "telegram.html?lang=" + lang;
  }
  document.title = "FastCash LK — " + translation(lang, document.body.dataset.page === "bot" ? "botTitle" : "website");
  renderChat();
}
for (const btn of document.querySelectorAll("[data-lang]")) btn.addEventListener("click",()=>setLanguage(btn.dataset.lang));
for (const btn of document.querySelectorAll("[data-reply]")) btn.addEventListener("click",()=>{ const key=btn.dataset.reply; if(!["status","privacy","support"].includes(key))return;add("user",key);add("bot",key+"Reply"); });
document.querySelector("#reset")?.addEventListener("click",()=>{messages.splice(0,messages.length,{kind:"bot",key:"greeting"});renderChat();});
if(transcript)messages.push({kind:"bot",key:"greeting"});
setLanguage(current);
})();
