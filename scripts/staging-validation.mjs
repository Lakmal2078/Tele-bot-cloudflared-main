// Offline, synthetic integration checks. No Wrangler config, credentials, or remote bindings are loaded.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { syncBuiltinESMExports } from "node:module";
import net from "node:net";
import tls from "node:tls";
import http from "node:http";
import https from "node:https";
import dgram from "node:dgram";
import { build } from "esbuild";

if (process.argv.length !== 2) throw new Error("Staging validation accepts no external inputs.");
const tmp = mkdtempSync(join(tmpdir(), "synthetic-worker-staging-"));
const savedFetch = globalThis.fetch;
const savedHooks = [];
let blockedSocketCalls = 0;
function denySocket() { blockedSocketCalls++; throw new Error("Real network disabled in synthetic staging"); }
function disableSocket(object, key) { savedHooks.push([object,key,object[key]]); object[key] = denySocket; }
const secret = randomBytes(32).toString("hex");
const webhook = randomBytes(24).toString("hex");
const botToken = "999001:" + randomBytes(24).toString("hex");
const origin = "https://staging.invalid";
const results = [];
let mf;
let unexpectedOutbound = 0;
let telegramCalls = [];
let failSend = false;
const botInfo = { id: 999001, is_bot: true, first_name: "Synthetic", username: "synthetic_staging_bot" };
const migrationFiles = readdirSync("migrations").filter(f => /^\d{4}_.+\.sql$/.test(f)).sort();
const bindings = {
  BOT_TOKEN: botToken, BOT_USERNAME: "synthetic_staging_bot", BOT_MODE: "production",
  WEBHOOK_SECRET: webhook, ADMIN_API_SECRET: secret, ADMIN_IDS: "999001",
  CHANNEL_USERNAME: "synthetic_staging", CHANNEL_URL: "https://staging.invalid/channel",
  PUBLIC_BASE_URL: origin, MIN_TRANSACTION_LKR: "100", MAX_TRANSACTION_LKR: "1000",
  DEPOSIT_INSTRUCTIONS: "SYNTHETIC ONLY - NO PAYMENT", CASHIER_ENABLED: "false",
};
function passed(name) { results.push(name); }
async function response(path, status, init = {}) {
  const res = await mf.dispatchFetch(origin + path, { redirect: "manual", ...init });
  assert.equal(res.status, status, path + " returned unexpected status");
  assert.ok(res.headers.get("x-request-id"), path + " missing request ID");
  return res;
}
const auth = { "x-admin-secret": secret };
const jsonHeaders = { ...auth, "content-type": "application/json" };
const fixtureKey = "receipts/synthetic.jpg";
try {
  // The runtime could not start on this device. Use a separate Node process
  // with the Worker handler and web grammY adapter; all network paths are mocked/blocked.
  const scriptPath = join(tmp, "worker.cjs");
  await build({
    stdin: { contents: 'export {default as worker} from "./src/worker.ts"; export {createD1Database} from "./src/sqlite-d1.ts";', resolveDir: resolve("."), sourcefile: "local-staging-entry.ts" },
    outfile: scriptPath, bundle: true, platform: "node", format: "cjs", target: "node22",
    alias: { grammy: "grammy/web" }, logLevel: "warning",
  });
  for (const [obj, key] of [[net.Socket.prototype,"connect"],[net,"connect"],[net,"createConnection"],[tls,"connect"],[http,"request"],[http,"get"],[https,"request"],[https,"get"],[dgram,"createSocket"]]) disableSocket(obj,key);
  syncBuiltinESMExports();
  globalThis.fetch = async (input, init) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      const prefix = "/bot" + botToken + "/";
      if (url.origin !== "https://api.telegram.org" || !url.pathname.startsWith(prefix)) {
        unexpectedOutbound++;
        return new Response("Blocked by synthetic staging", { status: 503 });
      }
      const method = url.pathname.slice(prefix.length);
      telegramCalls.push(method);
      const data = method === "getMe" ? botInfo
        : method === "setMyCommands" || method === "answerCallbackQuery" ? true
        : method === "sendMessage" ? { message_id: 1, date: 1, chat: {id: 999001, type:"private"}, text:"synthetic response" }
        : undefined;
      if (data === undefined) {
        unexpectedOutbound++;
        return new Response("Unrecognized synthetic operation", { status: 503 });
      }
      if (method === "sendMessage" && failSend) return Response.json({ok:false,error_code:400,description:"Synthetic failure"}, {status:400});
      return Response.json({ ok: true, result: data });
  };
  const { default: local } = await import(pathToFileURL(scriptPath).href);
  const db = local.createD1Database(":memory:", true);
  const applied = await db.prepare("SELECT COUNT(*) AS count FROM d1_migrations").first();
  assert.equal(applied.count,migrationFiles.length);
  assert.equal((await db.prepare("PRAGMA integrity_check").first()).integrity_check,"ok");
  passed("18 migrations applied to isolated SQLite D1 adapter");
  await db.prepare("INSERT INTO users(user_id,username,language) VALUES (?,?,?)").bind(999001,"synthetic_user","en").run();
  const objects = new Map();
  const r2 = {
    async put(key, body, options) { objects.set(key, {body, size:body.byteLength ?? Buffer.byteLength(body), httpMetadata:options?.httpMetadata, uploaded:new Date()}); },
    async get(key) { return objects.get(key) ?? null; },
    async list({prefix = ""} = {}) { return { objects:[...objects].filter(([k])=>k.startsWith(prefix)).map(([key,v])=>({key,size:v.size,uploaded:v.uploaded})),truncated:false}; },
    async delete() { throw new Error("Synthetic staging prohibits deletion"); }
  };
  mf = {
    dispatchFetch: async (url, init) => {
      const background = [];
      const req = new Request(url,init);
      const res = await local.worker.fetch(req,{...bindings, DB:db, CHAT_MEDIA:r2},{ waitUntil(p) { background.push(p); }, passThroughOnException(){} });
      await Promise.allSettled(background);
      return res;
    }
  };
  await r2.put(fixtureKey, new Uint8Array([255,216,255,217]), {httpMetadata:{contentType:"image/jpeg"}});
  await r2.put("receipts/synthetic.html", "<script>synthetic</script>", {httpMetadata:{contentType:"text/html"}});
  const health = await response("/health", 200);
  assert.equal((await health.json()).configuration.healthy,true);
  passed("local health");
  const invalid = await local.worker.fetch(new Request(origin+"/health"),{...bindings, BOT_TOKEN:"", DB:db, CHAT_MEDIA:r2});
  assert.equal(invalid.status,503);
  assert.ok(!(await invalid.text()).includes(secret));
  passed("invalid startup configuration fails closed");
  const status = await response("/api/status",200);
  const statusBody = await status.text();
  assert.ok(!statusBody.includes(secret) && !statusBody.includes(botToken) && !statusBody.includes("synthetic_user"));
  passed("public status data minimization");
  await response("/api/admin/status",401);
  await response("/api/admin/status?secret="+encodeURIComponent(secret),401);
  passed("anonymous and query credential rejection");
  const login = await response("/admin/login",303,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({secret}).toString()});
  const cookie = login.headers.get("set-cookie");
  assert.ok(cookie.includes("HttpOnly") && cookie.includes("SameSite=Strict") && cookie.includes("Secure") && !cookie.includes(secret));
  const session = cookie.split(";")[0];
  passed("secure admin session login");
  const admin = await response("/api/admin/status",200,{headers:{cookie:session}});
  assert.equal((await admin.json()).stats.totalUsers,1);
  passed("authorized local synthetic database read");
  await response("/api/admin/status",401,{headers:{cookie:session+"x"}});
  passed("tampered session rejected");
  await response("/api/admin/receipts?key="+fixtureKey,401);
  const receipt = await response("/api/admin/receipts?key="+fixtureKey,200,{headers:auth});
  assert.equal(receipt.headers.get("cache-control"),"no-store");
  assert.deepEqual([...new Uint8Array(await receipt.arrayBuffer())],[255,216,255,217]);
  passed("receipt access and no-store");
  const head = await response("/api/admin/receipts?key="+fixtureKey,200,{method:"HEAD",headers:auth});
  assert.equal((await head.arrayBuffer()).byteLength,0);
  await response("/api/admin/receipts?key=receipts/synthetic.html",415,{headers:auth});
  await response("/api/admin/receipts?key=../anything",400,{headers:auth});
  await response("/api/admin/receipts?key=receipts/missing.jpg",404,{headers:auth});
  passed("receipt HEAD, content-type, key and missing object guards");
  await response("/api/cleanup/logs",400,{method:"POST",headers:jsonHeaders,body:JSON.stringify(null)});
  await response("/api/cleanup/logs",400,{method:"POST",headers:jsonHeaders,body:JSON.stringify({retentionDays:1})});
  const preview = await response("/api/cleanup/logs",200,{method:"POST",headers:jsonHeaders,body:JSON.stringify({retentionDays:30})});
  assert.equal((await preview.json()).summary.dryRun,true);
  assert.ok(await r2.get(fixtureKey));
  passed("retention preview preserves synthetic receipt");
  await response("/api/unknown",404);
  passed("unknown API recovery");
  const payload = JSON.stringify({update_id:1,message:{message_id:1,date:1,chat:{id:999001,type:"private"},from:{id:999001,is_bot:false,first_name:"Synthetic"},text:"/deposit"}});
  const wrongHeaders = {"content-type":"application/json","content-length":String(Buffer.byteLength(payload)),"x-telegram-bot-api-secret-token":"wrong"};
  await response("/webhook",401,{method:"POST",headers:wrongHeaders,body:payload});
  assert.equal(telegramCalls.length,0);
  passed("invalid webhook secret rejected before outbound");
  const hookHeaders = {...wrongHeaders,"x-telegram-bot-api-secret-token":webhook};
  await response("/webhook",200,{method:"POST",headers:hookHeaders,body:payload});
  assert.ok(telegramCalls.includes("sendMessage"));
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM deposits").first()).c,0);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM withdrawals").first()).c,0);
  passed("closed cashier command leaves ledger unchanged");
  await db.prepare("INSERT INTO deposits(id,user_id,player_id,amount) VALUES (?,?,?,?)").bind(12,999001,"synthetic-player",100).run();
  await db.prepare("INSERT INTO withdrawals(id,user_id,player_id,amount) VALUES (?,?,?,?)").bind(34,999001,"synthetic-player",100).run();
  for (const [updateId,data] of [[10,"dep:approve:12"],[11,"wd:approve:34"]]) {
    const callback = JSON.stringify({update_id:updateId,callback_query:{id:"synthetic-"+updateId,chat_instance:"synthetic",data,from:{id:999001,is_bot:false,first_name:"Synthetic"}}});
    await response("/webhook",200,{method:"POST",headers:{...hookHeaders,"content-length":String(Buffer.byteLength(callback))},body:callback});
  }
  assert.equal((await db.prepare("SELECT status FROM deposits WHERE id=12").first()).status,"PENDING");
  assert.equal((await db.prepare("SELECT status FROM withdrawals WHERE id=34").first()).status,"PENDING");
  assert.ok(telegramCalls.includes("answerCallbackQuery"));
  passed("closed cashier rejects historical approval callbacks; synthetic ledger unchanged");
  // Simulated Telegram failure on the same closed-cashier path, never a real provider request.
  failSend = true;
  const failedPayload = JSON.stringify({...JSON.parse(payload),update_id:2});
  const failure = await response("/webhook",500,{method:"POST",headers:{...hookHeaders,"content-length":String(Buffer.byteLength(failedPayload))},body:failedPayload});
  const failureBody = await failure.text();
  assert.ok(!failureBody.includes(secret) && !failureBody.includes(botToken) && !failureBody.includes("Synthetic failure"));
  passed("generic webhook failure, retryable status");
  failSend = false;
  const retryPayload = failedPayload;
  await response("/webhook",200,{method:"POST",headers:{...hookHeaders,"content-length":String(Buffer.byteLength(retryPayload))},body:retryPayload});
  passed("mock provider recovery");
  assert.equal(unexpectedOutbound,0);
  assert.equal(blockedSocketCalls,0);
  // Verify the guards themselves locally without opening a socket.
  assert.equal((await globalThis.fetch("https://blocked.invalid/")).status,503);
  assert.throws(() => net.connect(1,"127.0.0.1"), /Real network disabled/);
  assert.equal(unexpectedOutbound,1);
  assert.equal(blockedSocketCalls,1);
  unexpectedOutbound = 0;
  blockedSocketCalls = 0;
  passed("outbound and socket deny guard self-tests");
  passed("all application outbound requests intercepted; no real sockets attempted");
  console.log(JSON.stringify({passed:results.length,checks:results,migrations:migrationFiles.length,unexpectedOutbound,blockedSocketCalls,telegramMockCalls:telegramCalls.length, runtime:"node-handler-with-sqlite-and-mocked-r2"}));
} catch (error) {
  // Only locally generated fixture diagnostics, never request bodies or credentials.
  console.error("Synthetic staging check failed:", error?.message?.replaceAll(secret,"[omitted]").replaceAll(webhook,"[omitted]").replaceAll(botToken,"[omitted]"));
  console.error("Completed checks:", JSON.stringify(results));
  process.exitCode = 1;
} finally {
  globalThis.fetch = savedFetch;
  for (const [object,key,value] of savedHooks.reverse()) object[key] = value;
  syncBuiltinESMExports();
  rmSync(tmp,{recursive:true,force:true});
}
