import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const read = name => readFileSync(new URL(name,import.meta.url),"utf8");
const copies=JSON.parse(read("copy.json"));
test("all three locales include the same nonempty copy keys",()=>{
 assert.deepEqual(Object.keys(copies).sort(),["en","si","ta"]);
 const keys=Object.keys(copies.si).sort();
 for(const c of Object.values(copies)){assert.deepEqual(Object.keys(c).sort(),keys);assert.ok(Object.values(c).every(v=>typeof v==="string"&&v.trim()));}
});
for(const page of ["website.html","telegram.html"]){
 test(page+" is a self-contained offline fixture",()=>{
  const html=read(page);
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(html.includes("connect-src 'none'"));
  assert.ok(html.includes("form-action 'none'"));
  assert.ok(html.includes("noindex,nofollow"));
  for(const type of ["style","script"]){
    const content=html.match(new RegExp("<"+type+">([\\s\\S]*?)</"+type+">"))?.[1];
    assert.ok(content);
    const h=createHash("sha256").update(content).digest("base64");
    assert.ok(html.includes(type+"-src 'sha256-"+h+"'"));
  }
  assert.doesNotMatch(html, /(?:src|href|action)\s*=\s*["'](?:https?:|\/\/)/i);
  assert.doesNotMatch(html, /<(?:form|input|textarea|iframe)\b/i);
  for(const match of html.matchAll(/data-i18n="([^"]+)"/g))assert.ok(match[1] in copies.si,match[1]);
  assert.ok(html.includes(copies.si.preview));
 });
}
test("bot interactions are limited to neutral informational replies",()=>{
 const html=read("telegram.html");
 assert.deepEqual([...html.matchAll(/data-reply="([^"]+)"/g)].map(m=>m[1]),["status","privacy","support"]);
 assert.doesNotMatch(read("client.js"),/\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage)\b/);
});
