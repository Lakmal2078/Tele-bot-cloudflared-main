# Phase 5 — Security hardening (2026-12-20)

Scope: review/fastcash-brand-compliance only. NO-GO for production; compliance hold remains.
No production deployment, GitHub settings mutation, Cloudflare settings mutation, token rotation, remote backup, or push was performed. No secret values were printed.

## Changes

- All external `uses:` references in workflow YAML are pinned to 40-character commits. Existing Gitleaks SHA was retained. Tags were resolved via upstream Git refs, with the annotated CodeQL tag peeled to the commit; dependency-review v4 was resolved via GitHub commit API to v4.9.0.
- CodeQL security-events write and actions read permissions are restricted to the analysis job.
- Cloudflare credentials in manual backup/restore workflows are scoped to the operational step, not checkout or npm installation. This reduces exposure but does not isolate the execution of installed binaries from secrets; dedicated scoped Cloudflare credentials are still recommended.
- Regression tests enforce workflow SHA pins, no blanket write/OIDC grants, and backup credential placement.
- One fingerprint-specific Gitleaks exception added for e292649294e8f3f947ed1d49c82c9596c1d71c7d:tests/oddsKeys.test.ts:generic-api-key:223. The matched value is a non-credential sports catalog identifier: both mocked response and implementation sports list contain the same identifier. No broad path/rule exclusion and no history rewrite.

## Scan results

Gitleaks history scan before triage: 1 finding. After narrow exception: 0 findings, exit 0 **with 9 configured historical fingerprint exceptions (8 previously existing, not revalidated in this phase)**. This is not a proof of absence of secrets. No rotation based solely on this false positive; review past credential exposure/rotation separately.

npm audit failed with EALLOWSCRIPTS (npm 11.19.1), including with --ignore-scripts and --package-lock-only. No policy bypass attempted. OSV Scanner v2.5.1 scanned package-lock.json without dependency resolution: 884 package records; 13 affected package/version records; exit 1. All affected versions matched entries marked dev-only in the lockfile; no affected production/shared lockfile entries were identified in this scan. Dev-only findings still matter because build/CI dependencies run code and may influence artifacts. No dependency upgrades claimed.

| Affected package/version | Advisory IDs |
| --- | --- |
| @opentelemetry/core 1.30.1 | GHSA-8988-4f7v-96qf |
| @opentelemetry/instrumentation-knex 0.44.1; mongoose 0.46.1; mysql 0.45.1; mysql2 0.45.2; pg 0.51.1; tedious 0.18.1 | GHSA-qqmp-wf37-98f9 |
| cross-spawn 7.0.6 | GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f |
| file-type 16.5.4 | GHSA-5v7r-6r5c-r473 |
| minimatch 10.2.6 and 9.0.9 | GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249 |
| ws 8.21.0 | GHSA-37g9-w4hg-h9qr |
| zod 3.25.76 | GHSA-mrhx-c7xc-m3w5 |

## Live GitHub settings — read-only

- Default workflow permissions: read; Actions cannot approve PRs. Actions enabled, all actions allowed, SHA pinning not required at repository level.
- Production environment: no protection rules or branch policy returned.
- Production-backup environment: required reviewers configured; no deployment branch policy returned.
- Main branch protection endpoint unavailable; no conclusion about main protection/rulesets.
- No live settings changed. Review branch changes do not change workflows on main.
- Cloudflare token scopes, actual credential age/rotation and previous log retention not verified.

## Remaining blockers

1. Retain compliance hold and production disabled in this branch; reconcile actual production cashier and preview settings with authorized owner.
2. Upgrade/remove vulnerable development dependencies in a separate reviewed lockfile change; rerun OSV and npm audit after resolving npm policy issue; validate a clean install with approved package scripts.
3. Require production environment reviewer and branch restrictions; verify branch rules, action allowlist/SHA enforcement and minimal scoped Cloudflare tokens.
4. Verify prior eight Gitleaks exceptions and original environment-file permissions; rotate any credential established as exposed.
5. Audit stored logs, retention, backups, and staging separately. No production release approval.

Reference: https://docs.github.com/en/actions/reference/security/secure-use

## Local validation

- ESLint and TypeScript passed.
- 382/382 tests passed (41 test files); 18/18 migrations passed.
- Git diff whitespace check passed. The test suite used the existing installed dependency tree, not a fresh npm ci. No production workflow was executed.
