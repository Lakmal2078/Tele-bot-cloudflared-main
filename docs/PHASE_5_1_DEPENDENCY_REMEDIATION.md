# Phase 5.1 — Dependency vulnerability remediation (2026-12-20)

Scope: review/fastcash-brand-compliance only. Compliance and production deployment hold remain. No deployment, push, customer contact, production workflow, or live credentials operation.

## Changes

- Removed the paused external TestDriver.ai dev dependency, dedicated config and two obsolete browser tests targeting the live landing page; retained the paused workflow and Git history. Standard test configuration no longer needs to exclude the deleted test.
- Set exact parent-scoped npm overrides: eslint -> cross-spawn 7.1.1; @typescript-eslint/typescript-estree -> minimatch 11.0.10; miniflare -> ws 8.23.0. These are compatible candidates selected from registry metadata and advisory fixed versions, with minimatch requiring a major-version override for the affected parent. Do not blindly expand the overrides to other consumers.
- Regenerated package-lock.json using npm 11.19.1 with --package-lock-only --ignore-scripts --no-audit --no-fund.
- Preserved package.json allowScripts policy. The environment was injecting npm_config_allow_scripts, which npm 11 rejects for project-scoped commands (EALLOWSCRIPTS). For the specific read-only audit and script-disabled installation commands only, unset that environment variable; project policy remained and all lifecycle scripts were disabled. No global config was edited.
- Added a regression test excluding the retired TestDriver dependency from the lockfile graph.

## Evidence

| Measurement | Previous | Current |
| --- | ---: | ---: |
| Lockfile package entries (excluding root) | 991 | 294 |
| OSV scanner package records | 884 | 293 |
| OSV affected package/version records | 13 | 0 |
| npm audit production findings | unavailable | 0 |
| npm audit complete graph findings | unavailable | 0 |

OSV Scanner 2.5.1 completed with exit 0 on the new lockfile. Both npm audit scans completed with exit 0, zero known vulnerabilities reported. Direct production dependency declarations and all locked production package versions/paths are unchanged; only three same-path package versions changed. Lockfile graph count and OSV count measure different things.

Known advisory coverage is time-dependent; zero findings is not a security guarantee. The scoped overrides require routine review as upstream dependencies are updated. No application or production feature changes were made. The production release remains NO-GO for earlier compliance, live configuration and other unresolved security blockers.

References: https://github.com/advisories/GHSA-c859-jr93-m5j4 ; https://github.com/advisories/GHSA-g3hv-75wg-m249

## Final validation

- Fresh isolated `npm ci --ignore-scripts --no-audit --no-fund` completed with exit 0 (209 installed packages); confirmed actual installed cross-spawn, minimatch, and ws patched versions.
- ESLint and TypeScript passed; 383/383 tests passed across 41 files; 18/18 SQL migration files validated.
- Local Node build and local Wrangler dry-run bundle completed with exit 0; the latter ran with Cloudflare API token/account environment variables unset and metrics disabled. No Worker deployment or real-service end-to-end test was performed.
- The isolated ignored node_modules directory and local ignored build output remain in the review worktree to support further development. Original worktree was not changed.
