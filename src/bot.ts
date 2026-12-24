import { Bot } from "grammy";
import { getContactConfig } from "./config";
import type { Env } from "./types";
import type { MyContext } from "./bot/context";
import { createMainMenu } from "./bot/keyboards";
import { registerMiddleware } from "./bot/middleware";
import { registerOnboarding } from "./bot/onboarding";
import { createTipsViews } from "./bot/tipsViews";
import { createTransactions } from "./bot/transactions";
import { createFaqMenu } from "./bot/faq";
import { registerCommands } from "./bot/commands";
import { registerAdminCommands } from "./bot/adminCommands";
import { registerCallbacks } from "./bot/callbacks";
import { registerMessages } from "./bot/messages";
import { registerErrorHandler } from "./bot/errors";

export { executionContextStorage, type MyContext } from "./bot/context";
export { getPaymentMethodInstructions } from "./bot/payments";

function parseAdminIds(raw: string): Set<number> {
  return new Set(
    raw
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n))
  );
}

export function createBot(env: Env) {
  const bot = new Bot<MyContext>(env.BOT_TOKEN);
  const config = getContactConfig(env);
  const adminIds = parseAdminIds(env.ADMIN_IDS || "");
  const mainMenu = createMainMenu(env, adminIds, config);
  const runtime = { bot, env, adminIds, config, mainMenu };
  const views = createTipsViews(runtime);
  const transactions = createTransactions(runtime);
  const showFaqMenu = createFaqMenu(runtime);

  // Register guards before commands and keep the generic message handler last.
  const rateLimiter = registerMiddleware(runtime);
  registerOnboarding(runtime);
  registerCommands(runtime, views, transactions, showFaqMenu);
  registerAdminCommands(runtime);
  registerCallbacks(runtime, views, transactions, showFaqMenu, rateLimiter);
  registerMessages(runtime, transactions, showFaqMenu);
  registerErrorHandler(runtime);
  return bot;
}
