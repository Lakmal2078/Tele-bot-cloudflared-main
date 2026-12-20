import { expect, it } from "vitest";
import { staticPreview } from "../scripts/static-preview";
import { parse } from "parse5";

it("removes executable markup and disables navigation in synthetic previews", () => {
  const output = staticPreview(`<!doctype html><html><head><script>fixture</script ></head><body><ScRiPt>fixture</ScRiPt><a HREF='https://fixture.invalid' onclick='fixture()'>Link</a><form action='/fixture'><button formaction='/fixture'>Button</button></form><template><script>fixture</script></template></body></html>`);
  expect(output).not.toMatch(/<script\b|\bhref=|\bonclick=|\baction=|\bformaction=|<template\b/i);
  expect(output).toContain("Content-Security-Policy");
  expect(output).toContain("OFFLINE · SYNTHETIC DATA");
  expect(parse(output).childNodes.length).toBeGreaterThan(0);
});
