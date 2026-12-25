import { webhookCallback } from "grammy";
import { createBot, executionContextStorage } from "./bot";
import { logBotError } from "./logger";
import { cleanupOldR2Logs } from "./logCleanup";
import { runScheduledTip, runOddsApiHealthCheck, runControlledOddsRefresh, TIPS_CRONS } from "./tips";
import { settlePendingTips } from "./tipsSettlement";
import { upsertLiveScoreEvents, updateLiveScoresForActiveTips } from "./liveScores";
import { maybePostDailyPerformanceRecap } from "./tipsPerformance";
import { getPublicTips, publicTipsClientScript } from "./publicTips";
import { assertValidEnv, constantTimeEqual, validateEnv } from "./config";
import { landingPageSecurityHeaders, securityHeaders, webhookRequestAllowed } from "./security";
import { renderLandingPage, resolveLandingPath, trustedPublicBaseUrl } from "./landingPage";
import { handleApiRequest, json } from "./apiRoutes";
import { getPublicStatus } from "./publicStatus";
import { handleSeoCrawlerFiles, renderSeoContentPage, resolveSeoGuidePath } from "./seoContentPages";
import { cleanupExpiredRateLimitBuckets } from "./db";
import { logEvent, requestId, withRequestId } from "./observability";
import type { Env, ExecutionContext, ExportedHandler, ScheduledEvent } from "./types";

export const WORKER_CRONS = {
  FREE_TIPS: [TIPS_CRONS.SL_0800, TIPS_CRONS.SL_1200, TIPS_CRONS.SL_1800] as const,
  R2_CLEANUP: "0 2 * * *" as const,
  // One combined trigger stays within the Workers Free five-cron account limit.
  // Settlement runs every five minutes; health checks run at :07/:22/:37/:52.
  MAINTENANCE: "*/5,7,22,37,52 * * * *" as const,
};

let registeredCommandsToken: string | null = null;

const publicCommands = [
  { command: "start", description: "Start the bot" }, { command: "menu", description: "Open the main menu" },
  { command: "tips", description: "View latest free betting tips" }, { command: "scores", description: "Live match scores & results" },
  { command: "odds", description: "Best odds finder across bookmakers" }, { command: "roi", description: "View tip win rate & ROI" },
  { command: "deposit", description: "Start a cash deposit" },
  { command: "confirm_deposit", description: "Confirm a deposit" }, { command: "withdraw", description: "Start a cash withdrawal" },
  { command: "register", description: "Open 1xBet registration" }, { command: "referrals", description: "Open referral dashboard" },
  { command: "history", description: "View transaction history" }, { command: "dashboard", description: "Open your user dashboard" },
  { command: "ticket", description: "Create a support ticket" }, { command: "safety", description: "Responsible gaming settings" },
  { command: "id", description: "View your Telegram ID" }, { command: "language", description: "Change language" },
  { command: "help", description: "Open help and support" }, { command: "cancel", description: "Cancel current operation" },
];
const sinhalaCommands = [
  { command: "start", description: "Bot එක ආරම්භ කරන්න" }, { command: "menu", description: "ප්‍රධාන මෙනුව විවෘත කරන්න" },
  { command: "tips", description: "නවතම Free Betting Tips බලන්න" }, { command: "scores", description: "සජීවී තරග ලකුණු (Live Scores) බලන්න" },
  { command: "odds", description: "හොඳම Odds සසඳා බලන්න (Best Odds)" }, { command: "roi", description: "Tips ජයග්‍රහණ හා ROI බලන්න" },
  { command: "deposit", description: "මුදල් තැන්පතුවක් ආරම්භ කරන්න" },
  { command: "confirm_deposit", description: "තැන්පතුව තහවුරු කරන්න" }, { command: "withdraw", description: "මුදල් ලබාගැනීම ආරම්භ කරන්න" },
  { command: "register", description: "1xBet ලියාපදිංචිය විවෘත කරන්න" }, { command: "referrals", description: "Referral Dashboard විවෘත කරන්න" },
  { command: "history", description: "ගනුදෙනු ඉතිහාසය බලන්න" }, { command: "dashboard", description: "ඔබේ Dashboard එක බලන්න" },
  { command: "ticket", description: "Support ticket එකක් සාදන්න" }, { command: "safety", description: "වගකීම් සහගත ක්‍රීඩා" },
  { command: "id", description: "ඔබේ Telegram ID බලන්න" }, { command: "language", description: "භාෂාව වෙනස් කරන්න" },
  { command: "help", description: "උදව් සහ Support විවෘත කරන්න" }, { command: "cancel", description: "දැනට ඇති ක්‍රියාව අවලංගු කරන්න" },
];
const tamilCommands = [
  { command: "start", description: "போட்டை தொடங்கவும்" }, { command: "menu", description: "முதன்மை மெனுவைத் திறக்கவும்" },
  { command: "tips", description: "சமீபத்திய இலவச குறிப்புகளைப் பார்க்கவும்" }, { command: "scores", description: "நேரடி போட்டி முடிவுகள் (Live Scores)" },
  { command: "odds", description: "சிறந்த Odds ஒப்பீடு (Best Odds)" }, { command: "roi", description: "வெற்றி விகிதம் மற்றும் ROI பார்க்கவும்" },
  { command: "deposit", description: "பண வைப்பு தொடங்கவும்" },
  { command: "confirm_deposit", description: "வைப்பை உறுதிப்படுத்தவும்" }, { command: "withdraw", description: "பணம் பெறும் செயல்முறையை தொடங்கவும்" },
  { command: "register", description: "1xBet பதிவு திறக்கவும்" }, { command: "referrals", description: "Referral Dashboard திறக்கவும்" },
  { command: "history", description: "பரிவர்த்தனை வரலாற்றைப் பார்க்கவும்" }, { command: "dashboard", description: "உங்கள் Dashboard பார்க்கவும்" },
  { command: "ticket", description: "Support ticket உருவாக்கவும்" }, { command: "safety", description: "பொறுப்பான விளையாட்டு" },
  { command: "id", description: "உங்கள் Telegram ID பார்க்கவும்" }, { command: "language", description: "மொழியை மாற்றவும்" },
  { command: "help", description: "உதவி மற்றும் Support திறக்கவும்" }, { command: "cancel", description: "தற்போதைய செயல்முறையை ரத்து செய்யவும்" },
];

const CASHIER_COMMAND_NAMES = new Set(["deposit", "confirm_deposit", "withdraw"]);

async function registerBotCommands(bot: ReturnType<typeof createBot>, env: Env): Promise<void> {
  const cashierEnabled = env.CASHIER_ENABLED?.trim().toLowerCase() === "true";
  const filterCmds = (cmds: typeof publicCommands) =>
    cashierEnabled ? cmds : cmds.filter((c) => !CASHIER_COMMAND_NAMES.has(c.command));
  await Promise.all([
    bot.api.setMyCommands(filterCmds(publicCommands)),
    bot.api.setMyCommands(filterCmds(sinhalaCommands), { language_code: "si" }),
    bot.api.setMyCommands(filterCmds(tamilCommands), { language_code: "ta" }),
  ]);
}

/**
 * Validates critical environment variables at startup before processing requests.
 * Throws a descriptive configuration error if mandatory keys or bindings are missing.
 */
export function validateWorkerStartupEnv(env: Partial<Env>): void {
  const criticalErrors: string[] = [];

  if (!env || typeof env !== "object") {
    throw new Error("[Worker Startup Validation Error] Worker environment bindings object is missing or invalid.");
  }

  // 1. Mandatory Telegram Bot & Webhook secrets
  if (!env.BOT_TOKEN || typeof env.BOT_TOKEN !== "string" || !env.BOT_TOKEN.trim()) {
    criticalErrors.push("BOT_TOKEN is missing or empty. Please set it via `wrangler secret put BOT_TOKEN` or environment variables.");
  }
  if (!env.WEBHOOK_SECRET || typeof env.WEBHOOK_SECRET !== "string" || !env.WEBHOOK_SECRET.trim()) {
    criticalErrors.push("WEBHOOK_SECRET is missing or empty. Please set it via `wrangler secret put WEBHOOK_SECRET` (min 16 characters).");
  } else if (env.WEBHOOK_SECRET.trim().length < 16) {
    criticalErrors.push(`WEBHOOK_SECRET must be at least 16 characters long (current length: ${env.WEBHOOK_SECRET.trim().length}).`);
  }

  // 2. Mandatory Admin configuration
  if (!env.ADMIN_IDS || typeof env.ADMIN_IDS !== "string" || !env.ADMIN_IDS.trim()) {
    criticalErrors.push("ADMIN_IDS is missing or empty. Provide comma-separated numeric Telegram admin user IDs.");
  }

  // 3. Mandatory D1 Database binding
  if (!env.DB || typeof env.DB.prepare !== "function") {
    criticalErrors.push("DB (Cloudflare D1 Database binding) is missing or unconfigured. Verify `[[d1_databases]]` in wrangler.toml.");
  }

  // 4. Run general environment validation for formatting & dependencies
  const generalValidationErrors = validateEnv(env);
  for (const err of generalValidationErrors) {
    if (!criticalErrors.includes(err)) {
      criticalErrors.push(err);
    }
  }

  if (criticalErrors.length > 0) {
    const formattedErrors = criticalErrors.map((err) => `  • ${err}`).join("\n");
    throw new Error(`[Worker Startup Validation Error] Critical configuration missing or invalid:\n${formattedErrors}`);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const id = requestId();
    const started = Date.now();
    const finish = (response: Response): Response => {
      logEvent({ event: "request", requestId: id, method: request.method, route: new URL(request.url).pathname, status: response.status, durationMs: Date.now() - started });
      return withRequestId(response, id);
    };

    try {
      // Perform worker startup validation check before dispatching routes
      validateWorkerStartupEnv(env);
    } catch (startupErr) {
      logEvent({
        event: "error",
        requestId: id,
        method: request.method,
        route: new URL(request.url).pathname,
        message: "worker_startup_failure",
        error: startupErr instanceof Error ? startupErr.message : String(startupErr),
      });
      return finish(json({
        ok: false,
        error: "Worker Startup Configuration Error",
        message: startupErr instanceof Error ? startupErr.message : "Required environment variables or bindings are missing.",
        requestId: id,
      }, 503));
    }

    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method.toUpperCase();

      // Enforce HTTPS on public GET/HEAD requests when a trusted HTTPS origin is configured.
      const isLocalHost = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
      if (url.protocol === "http:" && !isLocalHost && (method === "GET" || method === "HEAD")) {
        const trustedBase = trustedPublicBaseUrl(env, request);
        if (trustedBase?.startsWith("https://")) {
          const canonicalPath = resolveLandingPath(path) ?? resolveSeoGuidePath(path)?.canonicalPath ?? path;
          const httpsUrl = new URL(canonicalPath + url.search, trustedBase);
          return finish(new Response(null, {
            status: 301,
            headers: { Location: httpsUrl.toString(), "Cache-Control": "public, max-age=86400" },
          }));
        }
      }

      // Normalize locale aliases while preserving query parameters.
      const canonicalLandingPath = resolveLandingPath(path);
      if ((method === "GET" || method === "HEAD") && canonicalLandingPath && path !== canonicalLandingPath) {
        url.pathname = canonicalLandingPath;
        return finish(new Response(null, {
          status: 301,
          headers: { Location: url.toString(), "Cache-Control": "public, max-age=86400" },
        }));
      }

      // Serve localized, server-rendered SEO guides before static-asset fallback.
      if (method === "GET" || method === "HEAD") {
        const guideRoute = resolveSeoGuidePath(path);
        if (guideRoute && path !== guideRoute.canonicalPath) {
          url.pathname = guideRoute.canonicalPath;
          return finish(new Response(null, {
            status: 301,
            headers: { Location: url.toString(), "Cache-Control": "public, max-age=86400" },
          }));
        }
        if (guideRoute) {
          if (env.BOT_MODE === "production" && !trustedPublicBaseUrl(env, request)) {
            return finish(new Response("Service configuration error", { status: 503, headers: securityHeaders() }));
          }
          const nonce = crypto.randomUUID().replace(/-/g, "");
          const html = renderSeoContentPage(env, request, nonce);
          if (html) {
            const headers = { "Content-Type": "text/html; charset=utf-8", ...landingPageSecurityHeaders(nonce, { isHttps: url.protocol === "https:" }) };
            return finish(new Response(method === "HEAD" ? null : html, { status: 200, headers }));
          }
        }
      }

      if (path === "/api/status" && (method === "GET" || method === "HEAD")) {
        const headers = { "Cache-Control": "no-store", ...securityHeaders() };
        if (method === "HEAD") return finish(new Response(null, { status: 200, headers }));
        return finish(json(getPublicStatus(env, "cf-worker"), 200, headers));
      }

      // Robots directive (/robots.txt) and XML Sitemap (/sitemap.xml)
      const crawlerResponse = handleSeoCrawlerFiles(request, env);
      if (crawlerResponse) return finish(crawlerResponse);

      // Public read-only landing-page feed. Only sanitized tip fields and a 7-day
      // settlement summary are exposed; no Telegram IDs, payment data, or secrets.
      if (path === "/api/tips/preview" && (method === "GET" || method === "HEAD")) {
        const headers = { "Cache-Control": "no-store", ...securityHeaders() };
        if (method === "HEAD") return finish(new Response(null, { status: 200, headers }));
        const requestedLimit = Number.parseInt(url.searchParams.get("limit") || "12", 10);
        const limit = Number.isFinite(requestedLimit) ? Math.max(1, Math.min(requestedLimit, 20)) : 12;
        return finish(json(await getPublicTips(env, limit), 200, headers));
      }

      const apiResponse = await handleApiRequest(request, env, { runtime: "cf-worker", ...(ctx ? { executionContext: ctx } : {}) });
      if (apiResponse) return finish(apiResponse);

      if (method === "GET" || method === "HEAD") {
        if (!canonicalLandingPath) {
          if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
            try {
              const assetRes = await env.ASSETS.fetch(request);
              if (assetRes && assetRes.status !== 404) {
                const headers = new Headers(assetRes.headers);
                const currentCache = headers.get("Cache-Control");
                if (!currentCache || currentCache.includes("max-age=0") || currentCache.includes("no-cache")) {
                  headers.set("Cache-Control", "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400");
                }
                return finish(new Response(assetRes.body, { status: assetRes.status, headers }));
              }
            } catch {}
          }
          const headers = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...securityHeaders() };
          return finish(new Response(method === "HEAD" ? null : "Not Found", { status: 404, headers }));
        }
        if (env.BOT_MODE === "production" && !trustedPublicBaseUrl(env, request)) {
          return finish(new Response("Service configuration error", { status: 503, headers: securityHeaders() }));
        }
        const nonce = crypto.randomUUID().replace(/-/g, "");
        const html = renderLandingPage(env, request, nonce).replace(
          "</body>",
          publicTipsClientScript(nonce) + "</body>"
        );
        return finish(new Response(method === "HEAD" ? null : html, {
          headers: { "Content-Type": "text/html; charset=utf-8", ...landingPageSecurityHeaders(nonce, { isHttps: new URL(request.url).protocol === "https:", landing: true }) },
        }));
      }

      try {
        assertValidEnv(env, "Cloudflare Worker");
      } catch (err) {
        logEvent({
          event: "error",
          requestId: id,
          method: request.method,
          route: path,
          message: "worker_config_error",
          error: err instanceof Error ? err.message : String(err),
        });
        return finish(json({ ok: false, error: "Service configuration error" }, 503));
      }

      if (!webhookRequestAllowed(request)) return finish(new Response("bad request", { status: 400, headers: securityHeaders() }));

      const incomingSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
      const expectedSecret = env.WEBHOOK_SECRET?.trim() || "";
      if (!incomingSecret || !constantTimeEqual(incomingSecret, expectedSecret)) {
        return finish(new Response("unauthorized", { status: 401, headers: securityHeaders() }));
      }

      // Instantiate per request so runtime closures never capture a prior request's env bindings.
      const bot = createBot(env);
      const handleWebhook = webhookCallback(bot, "cloudflare-mod", { timeoutMilliseconds: 25000 }) as (request: Request) => Promise<Response>;
      if (registeredCommandsToken !== env.BOT_TOKEN) {
        registeredCommandsToken = env.BOT_TOKEN;
        const commandRegistration = registerBotCommands(bot, env).catch((err) => {
          registeredCommandsToken = null;
          logEvent({
            event: "error",
            requestId: id,
            message: "telegram_commands_registration_failed",
            error: err instanceof Error ? err.message : String(err),
          });
        });
        if (ctx?.waitUntil) ctx.waitUntil(commandRegistration);
      }

      try {
        const store = { ...(ctx ?? {}), env };
        return finish(await executionContextStorage.run(store, async () => await handleWebhook(request)));
      } catch (err) {
        logEvent({
          event: "error",
          requestId: id,
          method: request.method,
          route: path,
          message: "worker_webhook_error",
          error: err instanceof Error ? err.message : String(err),
        });
        logBotError(env, { source: "WorkerWebhookFetch", message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined, context: { flow: "worker_webhook_fetch" } }, ctx?.waitUntil?.bind(ctx));
        // Telegram retries webhook updates when it receives a 5xx response.
        // Acknowledge only successful processing; returning 200 here silently drops failed updates.
        return finish(json({ ok: false, error: "Webhook processing failed", requestId: id }, 500));
      }
    } catch (err) {
      logEvent({ event: "error", requestId: id, method: request.method, route: new URL(request.url).pathname, status: 500, durationMs: Date.now() - started, error: err instanceof Error ? err.message : String(err) });
      return finish(json({ ok: false, error: "Internal server error", requestId: id }, 500));
    }
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx?: ExecutionContext): Promise<void> {
    assertValidEnv(env, "Cloudflare Worker cron");
    const cron = String(event?.cron || "").trim();
    logEvent({ event: "cron", cron });

    const tasks: Promise<unknown>[] = [];
    if ((WORKER_CRONS.FREE_TIPS as readonly string[]).includes(cron)) {
      tasks.push(runScheduledTip(env, cron)
        .then((result) => logEvent({ event: "cron", cron, message: "free_tip_completed", meta: { status: result.status, slot: result.slot } }))
        .catch((err) => logEvent({ event: "cron", level: "error", cron, message: "free_tip_failed", error: err instanceof Error ? err.message : String(err) })));
    } else if (cron === WORKER_CRONS.MAINTENANCE) {
      const minute = new Date(event.scheduledTime).getUTCMinutes();
      // Run Odds API score settlement once per hour (:37) with a 95-minute kickoff maturity gate
      // so live matches aren't polled every 5 minutes and free-plan credits aren't burned.
      if (minute === 37) {
        tasks.push(
          settlePendingTips(env, { minMatchAgeMinutes: 95, maxMatchAgeHours: 76 })
            .then(async (summary) => {
              logEvent({
                event: "cron",
                cron,
                message: "tips_settlement_completed",
                meta: {
                  settledPosts: summary.settledPosts,
                  checkedPosts: summary.checkedPosts,
                  wonPicks: summary.wonPicks,
                  lostPicks: summary.lostPicks,
                  voidPicks: summary.voidPicks,
                  editedTelegramMessages: summary.editedTelegramMessages,
                  requeuedBackoff: summary.requeuedBackoff ?? 0,
                },
              });
              if (summary.fetchedScoreEvents && summary.fetchedScoreEvents.length > 0) {
                await upsertLiveScoreEvents(env, summary.fetchedScoreEvents)
                  .catch((err) => logEvent({ event: "cron", level: "warn", cron, message: "live_scores_cache_upsert_warning", error: err instanceof Error ? err.message : String(err) }));
              }
              await updateLiveScoresForActiveTips(env, new Set(summary.fetchedSports || []))
                .then((res) => logEvent({ event: "cron", cron, message: "hourly_live_scores_completed", meta: { trackedMatches: res.trackedMatches, sportsFetched: res.sportsFetched, channelNotifications: res.channelNotifications } }))
                .catch((err) => logEvent({ event: "cron", level: "warn", cron, message: "hourly_live_scores_warning", error: err instanceof Error ? err.message : String(err) }));
              await maybePostDailyPerformanceRecap(env)
                .then((recap) => { if (recap.posted) logEvent({ event: "cron", cron, message: "daily_performance_recap_posted", meta: { date: recap.date ?? null } }); })
                .catch((err) => logEvent({ event: "cron", level: "warn", cron, message: "daily_performance_recap_warning", error: err instanceof Error ? err.message : String(err) }));
              await runControlledOddsRefresh(env)
                .then((ref) => { if (ref.refreshed) logEvent({ event: "cron", cron, message: "controlled_odds_refresh_completed", meta: { snapshotsSaved: ref.snapshotsSaved ?? 0, alertsSent: ref.alertsSent ?? 0 } }); })
                .catch((err) => logEvent({ event: "cron", level: "warn", cron, message: "controlled_odds_refresh_warning", error: err instanceof Error ? err.message : String(err) }));
            })
            .catch((err) => logEvent({ event: "cron", level: "error", cron, message: "tips_settlement_failed", error: err instanceof Error ? err.message : String(err) }))
        );
      }

      if ([7, 22, 37, 52].includes(minute)) {
        tasks.push(runOddsApiHealthCheck(env)
          .then(() => logEvent({ event: "cron", cron, message: "odds_api_health_check_completed" }))
          .catch((err) => logEvent({ event: "cron", level: "error", cron, message: "odds_api_health_check_failed", error: err instanceof Error ? err.message : String(err) })));
      }
    } else if (cron === WORKER_CRONS.R2_CLEANUP) {
      tasks.push(cleanupOldR2Logs(env, 30)
        .then((res) => logEvent({ event: "cron", cron, message: "r2_cleanup_completed", meta: { totalScanned: res.totalScanned, totalDeleted: res.totalDeleted, bytesFreed: res.bytesFreed, durationMs: res.durationMs } }))
        .catch((err) => logEvent({ event: "cron", level: "error", cron, message: "r2_cleanup_failed", error: err instanceof Error ? err.message : String(err) })));
      tasks.push(cleanupExpiredRateLimitBuckets(env.DB)
        .then((deleted) => logEvent({ event: "cron", cron, message: "rate_limit_bucket_cleanup_completed", meta: { deleted } }))
        .catch((err) => logEvent({ event: "cron", level: "error", cron, message: "rate_limit_bucket_cleanup_failed", error: err instanceof Error ? err.message : String(err) })));
    } else {
      logEvent({ event: "cron", level: "warn", cron, message: "unmapped_cron_trigger" });
    }
    if (tasks.length === 0) return;
    const task = Promise.all(tasks).then(() => undefined);
    if (ctx?.waitUntil) ctx.waitUntil(task); else await task;
  },
} satisfies ExportedHandler<Env>;
