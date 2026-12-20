# Phase 8 — PR #114 security remediation

Baseline: 3a91ebb520a88e45e8a85959725eb61f00d08298; Codacy check 156233352622 (33 annotations, 4 critical, 21 high, 8 medium), CodeQL check 156233542594 (2 alerts), CodeRabbit five inline findings.

## Remediated
- CodeQL #22/#23 and Codacy HTML replacement: parse offline fixture markup with parse5; remove scripts/active elements and link actions and install restrictive CSP. Never use this fixture helper to sanitize arbitrary production HTML.
- Compliance gate: parse actual TOML, reject alternate environments and duplicate keys; no raw regex declaration scan. Generic errors avoid echoing config values.
- CodeRabbit: all five comments addressed: pipefail for inventory; actual parsed compliance and observability values; detect named/unnamed action declarations; clarify remote backup/restore holds.
- Environment writer: atomically create private temp directory in project, exclusively write mode 0600, rename to fixed .env, remove temp directory. Preview writes are exclusive owner-only, default private temp directory.
- Cleanup request body: reject non-object JSON. Worker logging callbacks: explicit void blocks, no behavioral change.

## Contextual false positives / residual analyzer findings
Original line numbers below refer to baseline. These are source review judgments, not dismissals or scanner passes.
| Baseline file/lines | Count | Assessment |
| --- | ---: | --- |
| check-compliance-gate.mjs:10 | 1 | Operator/CI-selected local TOML, basename checked, no request path/secret output. |
| render-admin-review.ts:43,44,48 | 3 | Local offline CLI output directory, no remote input. Fixed filenames, private default directory and exclusive writes added; explicit output must be trusted. |
| scan-env.mjs:648,649,652 | 6 | Three critical path-construction annotations plus three generic filesystem warnings. Only fixed project .env and OS-created temporary path; no user-supplied filename. Private temporary directory strengthens the existing atomic write. Dynamic paths remain necessary; no suppression. |
| staging-validation.mjs:22,201 | 2 | Computed properties target hardcoded built-in hooks; restored in finally, no external key. |
| staging-validation.mjs:83 | 1 | Critical dynamic import: generated fixture bundle from fixed local source, in private mkdtemp directory, no CLI input or remote module; contextual false positive under trusted checkout. |
| staging-validation.mjs:107 | 1 | Deliberately invalid HTML in mock R2, to verify refusal; not served to a browser. |
| synthetic-data-protection-drill.mjs:32,39,43,44,53 | 5 | Fixed checked-in migration directory and private generated temp paths; synthetic data only; explicit input prohibited. |
| verify-backup-archive.mjs:12,13,19 | 3 | File paths chosen by local operator or held restore workflow; basename, timestamp and manifest matched; callers must use a trusted private directory. No HTTP input. |

The above 22 annotations are contextual or hardened but may remain reported. Other 11 annotations (regex, HTML replace, cleanup optional chain, eight logging callback style annotations) are addressed in source. No Codacy rule disabled or alert dismissed. Four original critical annotations are the three environment writer path annotations and one synthetic dynamic import. All original annotations examined; final scanner clearance is separate from source assessment.

## Constraints
Review branch only. Production deployment, remote backup/restore and cashier remain held. Synthetic fixtures only; Node handler/SQLite/mock R2 staging is not a real workerd runtime test. No remote database, real payments or credentials used.
