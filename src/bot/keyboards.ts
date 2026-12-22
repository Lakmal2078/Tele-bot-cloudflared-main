import { InlineKeyboard } from "grammy";
import { getContactConfig } from "../config";
import { Language, PAYMENT_METHOD_NAMES, t } from "../i18n";
import { normalizeChannelUrl } from "../tips";
import type { Env } from "../types";

export function cancelKeyboard(lang: Language = "si") {
  const dict = t(lang);
  return new InlineKeyboard().text(dict.cancelBtn, "cancel_flow");
}

export function quickAmountKeyboard(
  prefix: "dep_amt" | "wd_amt",
  lang: Language = "si",
  min = 1000,
  max = 100000
) {
  const dict = t(lang);
  const presets = [1000, 2000, 5000, 10000, 25000, 50000];
  const validPresets = presets.filter((amt) => amt >= min && amt <= max);

  const kb = new InlineKeyboard();
  let rowCount = 0;
  for (let i = 0; i < validPresets.length; i++) {
    const amt = validPresets[i];
    kb.text(amt.toLocaleString(), `${prefix}:${amt}`);
    rowCount++;
    if (rowCount === 3 && i !== validPresets.length - 1) {
      kb.row();
      rowCount = 0;
    }
  }
  if (validPresets.length > 0) {
    kb.row();
  }
  kb.text(dict.cancelBtn, "cancel_flow");
  return kb;
}

export function languageKeyboard() {
  return new InlineKeyboard()
    .text("🇱🇰 සිංහල (Sinhala)", "lang:si")
    .row()
    .text("🇬🇧 English", "lang:en")
    .row()
    .text("🇮🇳 தமிழ் (Tamil)", "lang:ta")
    .row()
    .text("⬅️ Back / ආපසු", "back");
}

export function paymentMethodKeyboard(prefix: "pay_dep" | "pay_wd", lang: Language = "si") {
  const kb = new InlineKeyboard();
  kb.text(PAYMENT_METHOD_NAMES.BOC[lang], `${prefix}:BOC`).row();
  kb.text(PAYMENT_METHOD_NAMES.PEOPLES[lang], `${prefix}:PEOPLES`).row();
  kb.text(PAYMENT_METHOD_NAMES.SAMPATH[lang], `${prefix}:SAMPATH`).row();
  kb.text(PAYMENT_METHOD_NAMES.LOLC[lang], `${prefix}:LOLC`).row();
  kb.text(PAYMENT_METHOD_NAMES.IPAY[lang], `${prefix}:IPAY`).row();
  kb.text(PAYMENT_METHOD_NAMES.EZCASH[lang], `${prefix}:EZCASH`).row();
  if (prefix === "pay_wd") {
    kb.text(PAYMENT_METHOD_NAMES.BANK[lang], `${prefix}:BANK`).row();
  }
  kb.text(t(lang).cancelBtn, "cancel_flow");
  return kb;
}

export function depositStepKeyboard(lang: Language = "si") {
  const dict = t(lang);
  const changeMethodText =
    lang === "en"
      ? "🔄 Change Payment Method"
      : lang === "ta"
      ? "🔄 கணக்கு முறையை மாற்றவும்"
      : "🔄 වෙනත් ගිණුමක් තෝරන්න";
  return new InlineKeyboard()
    .text(changeMethodText, "deposit")
    .row()
    .text(dict.cancelBtn, "cancel_flow");
}

export function confirmDepositKeyboard(lang: Language = "si") {
  const dict = t(lang);
  const kb = new InlineKeyboard();
  kb.text(PAYMENT_METHOD_NAMES.BOC[lang], "conf_dep:BOC").row();
  kb.text(PAYMENT_METHOD_NAMES.PEOPLES[lang], "conf_dep:PEOPLES").row();
  kb.text(PAYMENT_METHOD_NAMES.SAMPATH[lang], "conf_dep:SAMPATH").row();
  kb.text(PAYMENT_METHOD_NAMES.LOLC[lang], "conf_dep:LOLC").row();
  kb.text(PAYMENT_METHOD_NAMES.IPAY[lang], "conf_dep:IPAY").row();
  kb.text(PAYMENT_METHOD_NAMES.EZCASH[lang], "conf_dep:EZCASH").row();
  kb.text(dict.cancelBtn, "cancel_flow");
  return kb;
}

type ContactConfig = ReturnType<typeof getContactConfig>;

export function appendContactButtons(kb: InlineKeyboard, lang: Language, config: ContactConfig, facebook = false): InlineKeyboard {
  const dict = t(lang);
  if (config.whatsappUrl) {
    if (kb.inline_keyboard.at(-1)?.length) kb.row();
    kb.url(dict.faqBtnContactSupport, config.whatsappUrl);
  }
  if (facebook && config.facebookPageUrl) {
    if (kb.inline_keyboard.at(-1)?.length) kb.row();
    kb.url(dict.facebookBtn, config.facebookPageUrl);
  }
  return kb;
}

export function faqMenuKeyboard(lang: Language, env: Env, config: ContactConfig): InlineKeyboard {
  const dict = t(lang);
  const kb = new InlineKeyboard()
    .text(dict.faqBtnRegister, "faq:register")
    .row()
    .text(dict.faqBtnLimits, "faq:limits")
    .row()
    .text(dict.faqBtnDeposit, "faq:deposit")
    .row()
    .text(dict.faqBtnWithdraw, "faq:withdraw")
    .row()
    .text(dict.faqBtnPlayerId, "faq:playerid")
    .row()
    .text(dict.faqBtnProcessingTime, "faq:time");

  appendContactButtons(kb, lang, config, true);
  const officialFaqChannel = normalizeChannelUrl(env.CHANNEL_URL, env.CHANNEL_USERNAME);
  if (officialFaqChannel) {
    kb.row().url(dict.btnOfficialChannel, officialFaqChannel);
  }
  kb.row().text(dict.btnBack, "back");
  return kb;
}

export function createMainMenu(env: Env, adminIds: Set<number>, config: ContactConfig) {
  const mainMenuChannelUrl = normalizeChannelUrl(env.CHANNEL_URL, env.CHANNEL_USERNAME) || "";
  return function mainMenu(userId: number, lang: Language) {
    const dict = t(lang);
    // Clean, focused main menu — only primary actions
    const kb = new InlineKeyboard()
      .text(dict.btnDeposit, "deposit")
      .text(dict.btnWithdraw, "withdraw")
      .row()
      .text(dict.btnConfirmDeposit, "confirm_deposit")
      .text(dict.btnHistory, "history")
      .row()
      .text(dict.btnFreeTips, "view_free_tips")
      .text(dict.btnRegistration, "xbet")
      .row()
      .text(dict.btnReferral, "referral")
      .text(dict.btnLanguage, "choose_lang")
      .row()
      .text(dict.btnHelp, "help")
      .row()
      .text(dict.btnDashboard, "user_dashboard")
      .text(dict.btnMyId, "id_info");

    if (mainMenuChannelUrl.startsWith("http")) {
      kb.row().url(dict.btnOfficialChannel, mainMenuChannelUrl);
    }

    appendContactButtons(kb, lang, config, true);

    if (adminIds.has(userId)) {
      kb.row().text(dict.btnAdminPanel, "admin_panel");
    }
    return kb;
  };
}
