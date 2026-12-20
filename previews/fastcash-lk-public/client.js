/* global window, document, location, URLSearchParams */
(() => {
const table = window.PREVIEW_COPY;
const supported = ["si", "en", "ta"];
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
    el.textContent = table[current][m.key];
    transcript.append(el);
  }
  transcript.scrollTop = transcript.scrollHeight;
}
function setLanguage(lang) {
  if (!supported.includes(lang)) return;
  current = lang;
  const t = table[lang];
  document.documentElement.lang = t.lang;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t[el.dataset.i18n];
  for (const el of document.querySelectorAll("[data-lang]")) el.setAttribute("aria-pressed", String(el.dataset.lang === lang));
  for (const el of document.querySelectorAll("a[data-page]")) el.href = el.dataset.page + "?lang=" + lang;
  document.title = "FastCash LK — " + t[document.body.dataset.page === "bot"?"botTitle":"website"];
  renderChat();
}
for (const btn of document.querySelectorAll("[data-lang]")) btn.addEventListener("click",()=>setLanguage(btn.dataset.lang));
for (const btn of document.querySelectorAll("[data-reply]")) btn.addEventListener("click",()=>{ const key=btn.dataset.reply; if(!["status","privacy","support"].includes(key))return;add("user",key);add("bot",key+"Reply"); });
document.querySelector("#reset")?.addEventListener("click",()=>{messages.splice(0,messages.length,{kind:"bot",key:"greeting"});renderChat();});
if(transcript)messages.push({kind:"bot",key:"greeting"});
setLanguage(current);
})();
