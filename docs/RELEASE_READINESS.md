# Release readiness review — 2026-12-20 (Asia/Colombo)

**Decision: NO-GO — internal review only.** The compliance gate remains blocked (see COMPLIANCE_GATE.md). No production deployment, settings mutation, secret rotation, customer communication, or Git push was performed. Local review worktree: /root/Tele-bot-brand-review, branch review/fastcash-brand-compliance.

## Evidence and risk register

| Area | Observed live / existing | Review-branch mitigation | Status |
| --- | --- | --- | --- |
| Cashier | Live Worker xbet-telegram-bot has CASHIER_ENABLED=true; original worktree has separate existing edits | CASHIER_ENABLED=false; deployment workflow and shell entry point held | Critical: live state differs; authorized owner must address |
| Cloudflare exposure | workers.dev enabled; preview URLs enabled | preview_urls=false; workers_dev unchanged | High: live preview exposure not remediated |
| Observability | Live invocation logs enabled; query string redaction off; stored log sampling 0.1 and trace sampling 0.05 | Query redaction on; invocation logs off; existing sampling retained; allowlisted structured metadata | High: production history and downstream traces not verified |
| Secrets | Live sensitive token and credential bindings classified secret_text; configuration values not disclosed; original .env mode 0640 | Scanner output hides values; consent-based input masked; atomic 0600 writes; no extra plaintext backup; .dev.vars.* ignored | High: review local file access, rotate exposed credentials if needed |
| Secret history | Gitleaks: 1 generic-api-key finding, tests/oddsKeys.test.ts:223, commit e292649294e8f3f947ed1d49c82c9596c1d71c7d | No history rewrite or suppression | Blocking pending confirmation whether fixture or real credential; rotate if real |
| Raw logging | Error objects and identifiers were passed to console in multiple source modules | Static error labels, route family instead of request path, allowlisted metadata, removal of receipt key/user/channel console output | Local improvement; provider errors in other storage and historical runtime logs not exhaustively verified |
| GitHub Actions | Existing workflows used credential persistence, write privileges for PR comments, delete-all runs, external unpinned TestDriver | Checkout credentials disabled; dependency review read-only; run-deletion replaced by inspection; TestDriver disabled; production deployment job held | Local improvement; live repo policy and branch protection unverified; mutable action tags remain |
| Dependencies | npm audit --omit=dev --audit-level=high returned no usable vulnerability counts (exit 1) | No dependency upgrades claimed | Incomplete |
| Build | Local Wrangler dry run completed with exit 0 (no deployment) | Local config is buildable | Pass (local only) |

## Verification

- ESLint and TypeScript: pass.
- Vitest: 380/380 tests, 41/41 test files.
- SQL migration validation: 18/18 files.
- Wrangler local dry run: pass.
- Git diff whitespace check: pass.
- Gitleaks history scan: one finding; not clean.
- npm audit: unavailable, not a pass.
- Cloudflare settings and subdomain metadata: read-only verified; no secret values retrieved.
- No access to production user messages, receipt images, raw historical runtime logs, or secret contents was required.

## Owner actions before any reconsideration

1. Resolve legal/licensing and operator authorization; do not reopen cashier service while the compliance gate is blocked.
2. Investigate live cashier state and preview exposure with an authorized owner; restrict unnecessary production access.
3. Investigate the Gitleaks finding without publishing the credential, rotate/revoke if genuine, and review original .env access and secret rotation.
4. Review production log retention and access, traces, stored error fields and deletion policy; do not export sensitive records.
5. Verify repository branch protection, environment approval, minimal service token scopes and full-SHA action pinning; rerun dependency audit from an approved network.
6. Require separate authorization and a fresh independent release review before any deployment. A successful local test suite is not release approval.

References: https://developers.cloudflare.com/workers/observability/logs/ ; https://developers.cloudflare.com/workers/wrangler/configuration/ ; https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions
