import * as db from "../db";
import { PaymentMethod, t } from "../i18n";
import { getTransactionLimits, validateTransactionAmount } from "../utils";
import type { BotRuntime, CallbackInput } from "./context";
import { cancelKeyboard, confirmDepositKeyboard, depositStepKeyboard, paymentMethodKeyboard } from "./keyboards";
import { getMethodDisplayName, getPaymentMethodInstructions } from "./payments";
import type { Transactions } from "./transactions";

export function createCashierCallbacks(runtime: BotRuntime, transactions: Transactions) {
  const { env } = runtime;

  const { handleDepositExecution } = transactions;

  return async ({ ctx, lang }: CallbackInput) => {
    const data = ctx.callbackQuery.data;
    const user = ctx.from;
    const dict = t(lang);

    // Deposit start -> Choose Payment Method
    if (data === "deposit") {
      await db.clearUserState(env.DB, user.id);
      await ctx.editMessageText(dict.selectDepositMethod, {
        parse_mode: "Markdown",
        reply_markup: paymentMethodKeyboard("pay_dep", lang),
      });
      return;
    }

    // Selected Deposit Payment Method
    if (data.startsWith("pay_dep:")) {
      const method = data.split(":")[1] as PaymentMethod;
      await db.setUserState(env.DB, user.id, "deposit_photo", { method });
      const methodName = getMethodDisplayName(method, lang);
      const instructions = getPaymentMethodInstructions(method, env, lang);
      await ctx.editMessageText(dict.depositStepPhoto(methodName, instructions), {
        parse_mode: "Markdown",
        reply_markup: depositStepKeyboard(lang),
      });
      return;
    }

    // Confirm Deposit start -> Show prompt and bank selection
    if (data === "confirm_deposit") {
      await db.setUserState(env.DB, user.id, "confirm_deposit_photo", {
        method: "BOC",
        isConfirmationWorkflow: true,
      });
      await ctx.editMessageText(dict.confirmDepositPrompt, {
        parse_mode: "Markdown",
        reply_markup: confirmDepositKeyboard(lang),
      });
      return;
    }

    // Selected Bank / Wallet in Confirm Deposit flow
    if (data.startsWith("conf_dep:")) {
      const method = data.split(":")[1] as PaymentMethod;
      await db.setUserState(env.DB, user.id, "confirm_deposit_photo", {
        method,
        isConfirmationWorkflow: true,
      });
      const methodName = getMethodDisplayName(method, lang);
      const promptText =
        lang === "en"
          ? `📸 *CONFIRM DEPOSIT — ${methodName}*\n\nPlease upload the screenshot or photo of your transaction receipt/slip.`
          : lang === "ta"
          ? `📸 *வைப்புத்தொகை உறுதிப்படுத்தல் — ${methodName}*\n\nஉங்கள் பரிவர்த்தனை ரசீது அல்லது Screenshot-ஐ அனுப்பவும்.`
          : `📸 *තැන්පතු තහවුරු කිරීම — ${methodName}*\n\nකරුණාකර ඔබ මුදල් ගෙවූ Slip එකෙහි හෝ Transaction Screenshot එකෙහි ඡායාරූපයක් (Photo) මෙහි එවන්න.`;
      await ctx.editMessageText(promptText, {
        parse_mode: "Markdown",
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    // Withdraw start -> Choose Payment Method
    if (data === "withdraw") {
      await db.clearUserState(env.DB, user.id);
      await ctx.editMessageText(dict.selectWithdrawMethod, {
        parse_mode: "Markdown",
        reply_markup: paymentMethodKeyboard("pay_wd", lang),
      });
      return;
    }

    // Selected Withdraw Payment Method
    if (data.startsWith("pay_wd:")) {
      const method = data.split(":")[1] as PaymentMethod;
      await db.setUserState(env.DB, user.id, "withdraw_details", { method });
      const methodName = getMethodDisplayName(method, lang);
      await ctx.editMessageText(dict.withdrawStepDetails(methodName), {
        parse_mode: "Markdown",
        reply_markup: cancelKeyboard(lang),
      });
      return;
    }

    // Quick Amount selection for Deposit
    if (data.startsWith("dep_amt:")) {
      const state = await db.getUserState(env.DB, user.id);
      if (state && (state.state === "deposit_amount" || state.state === "confirm_deposit_amount")) {
        const rawAmount = data.split(":")[1];
        const { min, max } = getTransactionLimits(env);
        const validation = validateTransactionAmount(rawAmount, min, max);

        if (!validation.valid) {
          if (validation.error === "BELOW_MIN") {
            await ctx.reply(dict.amountBelowMin(min), {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          } else if (validation.error === "ABOVE_MAX") {
            await ctx.reply(dict.amountAboveMax(max), {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          } else {
            await ctx.reply(dict.invalidAmount, {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          }
          return;
        }

        const amount = validation.amount;
        await handleDepositExecution(ctx, user, state.data, amount, lang);
        return;
      }
    }

    // Quick Amount selection for Withdrawal
    if (data.startsWith("wd_amt:")) {
      const state = await db.getUserState(env.DB, user.id);
      if (state && state.state === "withdraw_amount") {
        const rawAmount = data.split(":")[1];
        const { min, max } = getTransactionLimits(env);
        const validation = validateTransactionAmount(rawAmount, min, max);

        if (!validation.valid) {
          if (validation.error === "BELOW_MIN") {
            await ctx.reply(dict.amountBelowMin(min), {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          } else if (validation.error === "ABOVE_MAX") {
            await ctx.reply(dict.amountAboveMax(max), {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          } else {
            await ctx.reply(dict.invalidAmount, {
              parse_mode: "Markdown",
              reply_markup: cancelKeyboard(lang),
            });
          }
          return;
        }

        const amount = validation.amount;
        await db.setUserState(env.DB, user.id, "withdraw_code", { ...state.data, amount });
        await ctx.reply(dict.withdrawStepCode(amount), {
          parse_mode: "Markdown",
          reply_markup: cancelKeyboard(lang),
        });
        return;
      }
    }

    return "unhandled" as const;
  };
}
