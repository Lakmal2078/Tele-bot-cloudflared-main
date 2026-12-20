# FastCash LK — internal brand review (draft)

Status: private design draft only. No public relaunch, promotional assets, contact
imports, cashier enablement or deployment under this plan. The public identity and
existing transaction history remain unchanged pending approvals.

## Identity proposal

- Working name: FastCash LK (not a claim of official affiliation).
- Primary background: #080D16; panel: #121C29; accent: #00E5A0.
- Text: #F8FAFC; supporting text: #94A3B8.
- An original F/C geometric monogram is now available for internal admin review in
  src/adminBrand.ts. The public logo is unchanged; owner approval and trademark
  review are required before any public use.
- Typography: existing Sinhala-capable system font stack. Preserve numeric readability.

The internal admin page and neutral operations login use the shared palette, mark
and accessible focus colors. Amber remains distinct from the emerald action color.
Public landing page, Telegram messages, WhatsApp links and public graphics have
not been rebranded. Do not imply licensing or publish promises of instant payments.

## Internal records and controls

- Use dummy records only in the development worktree; do not copy the live .env,
  customer slips, contact lists, or database into this branch.
- Reconcile historical approved requests with actual statements. Commission estimates
  are not settled cash; verify liabilities independently.
- Verify authorization and retention policy before processing customer identifiers.
- Review access logs, secret rotation, complaint handling, and backup restoration
  using non-production fixtures.
- Keep the cashier flag disabled. The deployment script now rejects enabled or
  unreviewed config while the compliance gate remains blocked.

## Release decision

See COMPLIANCE_GATE.md. Verify operator, partner, payment provider and privacy
requirements with qualified local advice. Document approval; no automatic production
release or branch merge as part of this review.


## Offline visual review

Use the locally installed dependencies to run:
```sh
./node_modules/.bin/tsx scripts/render-admin-review.ts /tmp/fastcash-internal-preview
```

This creates standalone dashboard and login HTML using synthetic records. Scripts,
form submissions and network-loaded content are blocked in the preview. It does
not start a server or read any live credentials. Open the HTML locally for visual
review; it is not an interactive production simulation.
