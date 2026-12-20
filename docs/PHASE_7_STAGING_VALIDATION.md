# Phase 7 — isolated synthetic staging validation (2026-12-20)

**NO-GO for production.** Scope: /root/Tele-bot-brand-review, review/fastcash-brand-compliance. No deployment, push, production credentials, customer data, remote binding, backup, payment, Telegram delivery or real Odds API call. CASHIER_ENABLED remains false.

## Environment and limitation

The intended Miniflare/workerd runtime (Wrangler 4.157.0, Miniflare 5.20261103.0-beta) failed on this device before executing any Worker request: TCMalloc could not allocate virtual address space (MmapAligned/ENOMEM then EPIPE). V4 options were converted for Miniflare v5 before the runtime failure. **Actual workerd/D1/R2 emulator integration is unverified and must be retested on a supported host.** OS-level network namespace isolation could not be independently confirmed (namespace identifiers were unchanged), so it is not claimed.

Repeatable alternative: `npm run test:staging`. The script bundles the actual Worker handler and SQLite D1 adapter with the grammY web adapter in a separate temporary output directory; the Node process uses generated random synthetic credentials, fixed .invalid origin, synthetic data, an in-memory SQLite database and R2 map, and no Wrangler configuration. All application fetch requests are intercepted: only defined fake Telegram methods are answered; anything unexpected is rejected. Node HTTP/HTTPS, socket, TLS and datagram entry points are blocked and verified via local self-tests. No HTTP listener is opened. This is process-level test isolation for trusted project code, not an OS sandbox or the real Cloudflare runtime. No real provider credentials are set. Temporary bundle is deleted; in-memory fixture dies with process.

## Results: 19 named integration checks

| Check | Result |
| --- | --- |
| 18 migrations into isolated SQLite D1 adapter and integrity check | PASS |
| Local health | PASS |
| Missing startup configuration fails closed (503) | PASS |
| Public status no credential/customer disclosure | PASS |
| Anonymous and query-string admin credential rejection | PASS |
| Admin login, HttpOnly/SameSite/Secure signed cookie | PASS |
| Authorized synthetic DB read | PASS |
| Tampered cookie rejection | PASS |
| Authenticated receipt bytes/no-store | PASS |
| HEAD body, unsafe key, unsupported MIME and missing receipt guards | PASS |
| Retention preview rejects invalid days, preserves receipt | PASS |
| Unknown API 404 | PASS |
| Invalid webhook secret rejected before outbound request | PASS |
| Disabled cashier command produces no ledger rows | PASS |
| Old approval callbacks leave both seeded synthetic pending rows unchanged | PASS |
| Synthetic provider failure returns retryable 500, omits sensitive details | PASS |
| Same synthetic update retried after mock recovery returns 200 | PASS |
| Fetch/socket deny self-tests | PASS |
| All application outbound calls intercepted | PASS |

Nine mock Telegram method calls; zero unexpected application outbound requests and zero real socket attempts (self-test counts excluded). No actual external integration or delivery, rate/latency claim, browser E2E test, live webhook or payment processing. Unit suite separately covers auth/rate-limit/compliance checks.

## Remaining release gates

- Re-run on a workerd-supported environment with local-only synthetic bindings, no real data or credentials, explicit network isolation and no remote mode.
- Review original production environment mismatch, access/scopes, backup encryption/key custody, legal retention and release compliance authorization. Do not deploy or enable cashier.
- The Node staging harness is not evidence of real D1 transaction semantics, R2 consistency or Cloudflare runtime parity.

References: https://developers.cloudflare.com/workers/testing/miniflare/ ; https://developers.cloudflare.com/workers/testing/miniflare/core/fetch/ ; https://developers.cloudflare.com/workers/testing/miniflare/storage/d1/

## Final local validation

- `npm run test:staging`: 19/19 named checks passed, exit 0.
- ESLint, TypeScript, 395/395 tests across 42 files and all 18 SQL migrations passed.
- Local Node build passed. No deployment command was executed during Phase 7.
- Existing compliance gate and deployment hold tests passed as part of unit suite; no production configuration mutation.
