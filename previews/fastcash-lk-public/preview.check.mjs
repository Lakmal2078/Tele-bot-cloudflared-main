import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const copies=JSON.parse(readFileSync(new URL("./copy.json",import.meta.url),"utf8"));
const websiteHtml=readFileSync(new URL("./website.html",import.meta.url),"utf8");
const telegramHtml=readFileSync(new URL("./telegram.html",import.meta.url),"utf8");
const clientJs=readFileSync(new URL("./client.js",import.meta.url),"utf8");
test("all three locales include the same nonempty copy keys",()=>{
 assert.deepEqual(Object.keys(copies).sort(),["en","si","ta"]);
 const keys=Object.keys(copies.si).sort();
 for(const c of Object.values(copies)){assert.deepEqual(Object.keys(c).sort(),keys);assert.ok(Object.values(c).every(v=>typeof v==="string"&&v.trim()));}
});
for(const [page,html] of [["website.html",websiteHtml],["telegram.html",telegramHtml]]){
 test(page+" is a self-contained offline fixture",()=>{
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(html.includes("connect-src 'none'"));
  assert.ok(html.includes("form-action 'none'"));
  assert.ok(html.includes("noindex,nofollow"));
  // Exact generated fixture markers, not a general HTML filter or sanitizer.
  for(const [type,open,close] of [["style","<style>","</style>"],["script","<script>","</script>"]]){
    const start=html.indexOf(open);
    const end=html.indexOf(close,start+open.length);
    assert.ok(start>=0 && end>start+open.length);
    const content=html.slice(start+open.length,end);
    assert.ok(content);
    const h=createHash("sha256").update(content).digest("base64");
    assert.ok(html.includes(type+"-src 'sha256-"+h+"'"));
  }
  assert.doesNotMatch(html, /(?:src|href|action)\s*=\s*["'](?:https?:|\/\/)/i);
  assert.doesNotMatch(html, /<(?:form|input|textarea|iframe)\b/i);
  for(const match of html.matchAll(/data-i18n="([^"]+)"/g))assert.ok(Object.hasOwn(copies.si, match[1]),match[1]);
  assert.ok(html.includes(copies.si.preview));
 });
}
test("bot interactions are limited to neutral informational replies",()=>{
 const html=telegramHtml;
 assert.deepEqual([...html.matchAll(/data-reply="([^"]+)"/g)].map(m=>m[1]),["status","privacy","support"]);
 assert.doesNotMatch(clientJs,/\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage)\b/);
});
