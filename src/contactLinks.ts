import { getContactConfig } from "./config";

type ContactConfig = ReturnType<typeof getContactConfig>;
type Locale = "si" | "en" | "ta";

const labels = {
  si: { whatsapp: "WhatsApp හරහා සම්බන්ධ වන්න", facebook: "Facebook පිටුව විවෘත කරන්න" },
  en: { whatsapp: "Contact us on WhatsApp", facebook: "Open our Facebook page" },
  ta: { whatsapp: "WhatsApp மூலம் தொடர்பு கொள்ளுங்கள்", facebook: "Facebook பக்கத்தைத் திறக்கவும்" },
};

const chatIcon = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.6-4.5a8.5 8.5 0 1 1 15.4-5Z"/><path d="M9 8c0 4 3 7 7 7"/></svg>';
const facebookIcon = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M14 22v-9h3l.5-4H14V7c0-1 .4-2 2-2h2V2h-3c-4 0-5 2-5 5v2H7v4h3v9z"/></svg>';

export const contactLinkStyles = ".contactLinks{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px}.contactLink{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:44px;min-height:44px;padding:6px 10px;border:1px solid #3BA9FF;border-radius:9px;color:#FFFFFF;text-decoration:none}.contactLink.whatsappContact{border-color:#7CFF2B;color:#7CFF2B}.contactLink:focus-visible{outline:3px solid #7CFF2B;outline-offset:2px}.contactLink:hover{background:#1E90FF22}";

export function renderContactLinks(config: ContactConfig, lang: Locale, facebook = true): string {
  const l = labels[lang];
  const links: string[] = [];
  if (config.whatsappUrl) links.push(`<a class="contactLink whatsappContact" href="${config.whatsappUrl}" target="_blank" rel="noopener noreferrer" aria-label="${l.whatsapp}">${chatIcon}<span>WhatsApp</span></a>`);
  if (facebook && config.facebookPageUrl) links.push(`<a class="contactLink facebookContact" href="${config.facebookPageUrl}" target="_blank" rel="noopener noreferrer" aria-label="${l.facebook}">${facebookIcon}</a>`);
  return links.length ? '<span class="contactLinks">' + links.join("") + '</span>' : "";
}
