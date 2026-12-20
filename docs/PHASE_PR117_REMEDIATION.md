# PR #117 review remediation (development only)

Original head 9411161. GitHub reported 2 critical / 42 high Codacy findings. Both critical annotations were on the same dynamic regular-expression constructor in the standalone test, not production request handling. The full CI run passed 410 Vitest tests but failed suite discovery for the Node native test.

## Remediation and assessment

- Retain native offline tests in a non-Vitest-discovered `preview.check.mjs`; run them explicitly after Vitest in `npm test`. The four original assertions remain. Fixed literal style/script patterns remove the dynamic constructor (two critical and one high annotation on the original line).
- Offline generator uses fixed project-relative source and destination URLs; embeds translation JSON with script-safe escaping, rejects closing script/style tags in sources and escapes translated text and attribute values. Its HTML, icons, and tags are repository-owned, not user-supplied. Remaining raw-HTML storage/return/write annotations in this build utility are expected template construction, not evidence of an exposed input path.
- Offline client resolves only three locales, checks own translation keys, uses textContent, and allows only the two known local destinations. Dataset translation keys select text only; no HTML insertion. Browser global declaration is needed by the repository ESLint config; Codacy's duplicate-global warning reflects different lint environments.
- Runtime neutral renderer narrows locales and copy keys to explicit string types; fixed route paths, fixed SVG markup, escaped translated copy and nonce attribute. Request language cannot select arbitrary object properties. Command parsing bounds and validates the first token and optional mention; neutral callbacks have a fixed allowlist. CSP header nonce is validated before use. Added adversarial synthetic cases.
- Remaining raw HTML annotations in `src/publicBrand.ts` and the Worker response path require context-sensitive review: the renderer intentionally returns HTML with escaped text and trusted static markup; the existing legacy script insertion is not run in neutral mode. Do not mark scanner output resolved solely because an annotation looks similar to a false positive.
- Original annotation types involving test assertions and local fixture reads are not reachable through application requests. Security review still depends on updated analyzer results.
- The branch changes the default Worker configuration by setting `PUBLIC_BRANDING_MODE = "neutral"`; the cashier flag and deployment gate are unchanged. No live production configuration, database, or Telegram settings were modified or released. This change does not authorize deployment.

## Validation

Run `npm test`, `npm run lint`, and the refreshed GitHub checks using lockfile dependencies. No safety controls or scanner rules have been disabled. Verify Codacy and CodeRabbit results on the new head before merge; do not treat historical results as approval.

Local validation: lockfile install (lifecycle scripts disabled), lint/typecheck passed, 411 Vitest tests across 44 suites and four Node tests passed, all 18 migration files validated, deploy script syntax passed. Production hold unchanged.

Follow-up on 9688169: GitHub Quality gates passed; Codacy reduced original 44 annotations to 38 (none flagged as critical in the annotation response). A new CodeQL test-only alert flagged the literal script regex as case-sensitive HTML filtering. Fixture extraction now uses exact generated delimiters with index and length assertions instead of regex filtering. The command parser now uses shift() to model an optional mention explicitly and address Codacy's unnecessary-conditional diagnostic. Remaining annotations are still subject to review on the next head; no suppression or check bypass was added.

CodeRabbit manual review (previous head 9688169) identified three minor items: corrected the configuration statement above; neutral-mode recovery now returns only neutral information buttons for non-admin private chats; the advertised status/privacy commands and neutral callbacks now work for administrators without changing their existing legacy tools.
