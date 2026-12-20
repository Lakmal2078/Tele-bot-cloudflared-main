import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "smol-toml";

describe("Cloudflare Worker observability configuration", () => {
  it("enables persisted logs, sampled traces, and source-map uploads", () => {
    const config = parse(readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8"));
    expect(config).toMatchObject({
      upload_source_maps: true, preview_urls: false,
      observability: {
        enabled: true, redact_query_string: true,
        logs: { enabled: true, invocation_logs: false, head_sampling_rate: 0.1 },
        traces: { enabled: true, head_sampling_rate: 0.05 },
      },
    });
  });
});
