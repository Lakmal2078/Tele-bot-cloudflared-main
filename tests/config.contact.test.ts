import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getContactConfig, normalizeFacebookPageUrl, normalizeWhatsAppNumber, validateEnv } from "../src/config";

describe("contact configuration", () => {
  it.each(["+94770000000", "0094770000000", "94 77 000 0000", "077-000-0000"])("normalizes %s", (raw) => {
    expect(normalizeWhatsAppNumber(raw)).toBe("94770000000");
  });
  it.each(["", undefined, "12345", "+447700900000", "94110000000", "9477000000a"])("rejects %s", (raw) => {
    expect(normalizeWhatsAppNumber(raw)).toBeNull();
  });
  it.each([
    ["https://www.facebook.com/profile.php?id=61500000000000", "https://www.facebook.com/profile.php?id=61500000000000"],
    ["https://facebook.com/profile.php?id=61500000000000&rdid=abc", "https://www.facebook.com/profile.php?id=61500000000000"],
    ["https://www.facebook.com/fastxcash/", "https://www.facebook.com/fastxcash"],
  ])("normalizes %s", (raw, expected) => {
    expect(normalizeFacebookPageUrl(raw)).toBe(expected);
  });
  it.each(["https://www.facebook.com/share/a", "https://www.facebook.com/sharer.php", "http://facebook.com/x", "https://m.facebook.com/x", "https://l.facebook.com/x", "https://fb.me/x", "https://evil.com/x", "https://www.facebook.com.evil.com/x", "javascript:alert(1)"])("rejects %s", (raw) => {
    expect(normalizeFacebookPageUrl(raw)).toBeNull();
  });
  it("masks invalid WhatsApp digits and excludes the invalid number from payment validation", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const raw = "94110000000";
      const errors = validateEnv({ WHATSAPP_NUMBER: raw });
      expect(errors.join(" ")).toContain("At least one deposit payment method");
      expect(warn.mock.calls.flat().join(" ")).toContain("****000");
      expect(warn.mock.calls.flat().join(" ")).not.toContain(raw);
      expect(getContactConfig({ WHATSAPP_NUMBER: raw }).whatsappUrl).toBeNull();
    } finally {
      warn.mockRestore();
    }
  });

  it("does not contain the production phone suffix in tracked source areas", () => {
    const forbidden = ["7603", "18462"].join("");
    function check(path: string): void {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const child = join(path, entry.name);
        if (entry.isDirectory()) check(child);
        else if (entry.isFile()) expect(readFileSync(child).includes(forbidden), child).toBe(false);
      }
    }
    for (const dir of ["src", "tests", "docs"]) check(dir);
    for (const file of ["wrangler.toml", ".env.example", "README.md"]) expect(readFileSync(file).includes(forbidden), file).toBe(false);
  });
});
