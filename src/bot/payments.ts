import { Language, PAYMENT_METHOD_NAMES, PaymentMethod } from "../i18n";
import type { Env } from "../types";

export function getMethodDisplayName(method: string | null | undefined, lang: Language): string {
  if (!method) return "BANK";
  const m = method as PaymentMethod;
  if (PAYMENT_METHOD_NAMES[m] && PAYMENT_METHOD_NAMES[m][lang]) {
    return PAYMENT_METHOD_NAMES[m][lang];
  }
  return method;
}

export function getPaymentMethodInstructions(method: PaymentMethod, env: Env, lang: Language): string {
  const bankDetails: Partial<Record<PaymentMethod, string | undefined>> = {
    BOC: env.BOC_DETAILS,
    PEOPLES: env.PEOPLES_DETAILS,
    SAMPATH: env.SAMPATH_DETAILS,
    LOLC: env.LOLC_DETAILS,
  };

  if (method === "BOC" || method === "PEOPLES" || method === "SAMPATH" || method === "LOLC") {
    const details = bankDetails[method]?.trim();
    if (!details) {
      if (lang === "en") return "🏦 *Bank Transfer:*\nThis payment method is temporarily unavailable.";
      if (lang === "ta") return "🏦 *வங்கி பரிமாற்றம்:*\nஇந்த கட்டண முறை தற்காலிகமாக கிடைக்கவில்லை.";
      return "🏦 *බැංකු තැන්පතු:*\nමෙම ගෙවීම් ක්‍රමය තාවකාලිකව ලබා ගත නොහැක.";
    }
    const labels: Record<Language, string> = {
      si: method === "BOC" ? "🏦 *BOC Bank (ලංකා බැංකුව)*" : method === "PEOPLES" ? "🏦 *People's Bank (මහජන බැංකුව)*" : method === "SAMPATH" ? "🏦 *Sampath Bank (සම්පත් බැංකුව)*" : "🏦 *LOLC Bank / Finance*",
      en: method === "BOC" ? "🏦 *Bank of Ceylon (BOC)*" : method === "PEOPLES" ? "🏦 *People's Bank*" : method === "SAMPATH" ? "🏦 *Sampath Bank*" : "🏦 *LOLC Bank / Finance*",
      ta: method === "BOC" ? "🏦 *BOC வங்கி (Bank of Ceylon)*" : method === "PEOPLES" ? "🏦 *மக்கள் வங்கி (People's Bank)*" : method === "SAMPATH" ? "🏦 *சம்பத் வங்கி (Sampath Bank)*" : "🏦 *LOLC வங்கி (LOLC Bank)*",
    };
    return `${labels[lang]}\n━━━━━━━━━━━━━━━━━━━━━━━━━\n\n${details}`;
  }

  if (method === "IPAY") {
    const ipayNumber = env.IPAY_NUMBER?.trim();
    if (!ipayNumber) {
      if (lang === "en") return "📱 *iPay:*\nThis payment method is temporarily unavailable.";
      if (lang === "ta") return "📱 *iPay:*\nஇந்த கட்டண முறை தற்காலிகமாக கிடைக்கவில்லை.";
      return "📱 *iPay:*\nමෙම ගෙවීම් ක්‍රමය තාවකාලිකව ලබා ගත නොහැක.";
    }
    return `📱 *iPay Mobile:*\n\`${ipayNumber}\``;
  }

  if (method === "EZCASH") {
    const ezNumber = env.EZCASH_NUMBER?.trim();
    if (!ezNumber) {
      if (lang === "en") return "📱 *eZ Cash:*\nThis payment method is temporarily unavailable.";
      if (lang === "ta") return "📱 *eZ Cash:*\nஇந்த கட்டண முறை தற்காலிகமாக கிடைக்கவில்லை.";
      return "📱 *eZ Cash:*\nමෙම ගෙවීම් ක්‍රමය තාවකாலிகமாக ලබා ගත නොහැක.";
    }
    return `📱 *eZ Cash Mobile:*\n\`${ezNumber}\``;
  }

  if (method === "BANK") {
    if (env.BANK_DETAILS?.trim()) return `🏦 *Bank Account Details:*\n\`${env.BANK_DETAILS.trim()}\``;
    if (lang === "en") return "🏦 *Bank Transfer:*\nPlease transfer to active official bank account details.";
    if (lang === "ta") return "🏦 *வங்கி பரிமாற்றம்:*\nசெயலில் உள்ள வங்கி விவரங்களுக்கு தொகையை மாற்றவும்.";
    return "🏦 *බැංකු තැන්පතු:*\nකරුණාකර නිල බැංකු ගිණුම් විස්තර වෙත මුදල් තැන්පත් කරන්න.";
  }

  if (method === "MCASH") {
    if (env.MCASH_NUMBER?.trim()) return `📲 *mCash Number:*\n\`${env.MCASH_NUMBER.trim()}\``;
    if (lang === "en") return "📲 *mCash:*\nSend funds to the official cashier mCash wallet number.";
    if (lang === "ta") return "📲 *mCash:*\nஅதிகாரப்பூர்வ mCash எண்ணிற்கு பணம் அனுப்பவும்.";
    return "📲 *mCash (Mobitel):*\nනිල cashier mCash අංකයට මුදල් transfer කරන්න.";
  }

  if (method === "FRIMI") {
    if (env.FRIMI_NUMBER?.trim()) return `💳 *FriMi Number / ID:*\n\`${env.FRIMI_NUMBER.trim()}\``;
    if (lang === "en") return "💳 *FriMi:*\nSend funds via FriMi app to the official cashier account.";
    if (lang === "ta") return "💳 *FriMi:*\nFriMi செயலி மூலம் பணம் அனுப்பவும்.";
    return "💳 *FriMi (NTB):*\nFriMi app එක හරහා නිල cashier ගිණුමට මුදල් transfer කරන්න.";
  }

  return env.DEPOSIT_INSTRUCTIONS || "කරුණාකර payment receipt screenshot එක එවන්න.";
}
