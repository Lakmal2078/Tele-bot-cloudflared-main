import { Bot, Context, InlineKeyboard } from "grammy";
import { AsyncLocalStorage } from "node:async_hooks";
import { getContactConfig } from "../config";
import * as db from "../db";
import { Language } from "../i18n";
import type { Env } from "../types";

export const executionContextStorage = new AsyncLocalStorage<{
  waitUntil?: (promise: Promise<unknown>) => void;
  env?: Env;
}>();

export type MyContext = Context & {
  env: Env;
  waitUntil: (promise: Promise<unknown>) => void;
};

export interface BotRuntime {
  bot: Bot<MyContext>;
  env: Env;
  config: ReturnType<typeof getContactConfig>;
  adminIds: Set<number>;
  mainMenu: (userId: number, lang: Language) => InlineKeyboard;
}

export interface CallbackInput {
  ctx: import("grammy").Filter<MyContext, "callback_query:data">;
  lang: Language;
}

export async function getUserLang(database: import("../types").D1Database, userId: number): Promise<Language> {
  const user = await db.getUser(database, userId);
  return (user?.language as Language) || "si";
}
