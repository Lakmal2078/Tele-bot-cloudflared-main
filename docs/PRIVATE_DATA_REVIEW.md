# Phase 3 — private data, historical ledger and backup review

Status: internal branch only, synthetic data. No customer contacts imported,
no remote D1/R2 reads, no live backup, restore, payout or public launch.

## Data inventory and review decisions

| Data | Location | Review action |
|---|---|---|
| User ID, username, language | D1 users and related records | Document purpose, access, retention and deletion procedure |
| Player ID and transaction history | D1 deposits/withdrawals | Preserve authorized historical records; reconcile separately |
| Payment slip | private R2 receipts | Restrict access; no public URLs or active document MIME types |
| Error/transaction metadata | private R2 logs | Minimize duplicated identifiers and remove arbitrary error payloads |
| Contact exports | outside this repo, if any | Do not import; verify source, permission, purpose and retention first |
| Database exports | private backup bucket | Verify archive identity/hash before restore; restrict write access |

Do not promise an erasure or retention interval before it is approved and actually
implemented. The live privacy policy contains language about receipt retention,
RBAC and end-to-end messaging that needs factual and legal review. Some upstream
console error calls still emit raw errors; this phase narrows the structured R2
logger but does not establish complete system-wide redaction. Existing R2 objects
and backups are not rewritten by this change.

## Historical reconciliation

- The finance review now refuses nonpositive, noninteger or undated active ledger
  rows even where their aggregate would otherwise look normal.
- Use separately verified operator statements and bank credits; approved request
  volumes and claimed commission are not evidence of cash settlement.
- No historical balance, receipt, transaction or outstanding obligation was checked
  against real data in this branch. Do not alter or delete source records to make
  totals match; record exceptions and have the operator review them.
- Retain the disabled cashier and compliance gate; do not treat financial
  reconciliation as authorization to restart.

## Access and backup controls

- Receipt GET/HEAD remain subject to the admin gate; nonapproved MIME types are
  rejected; PDF receipts download rather than display as active documents.
- D1 backup is manual-only to match the documented maintenance-window policy.
- Restore requires matching archive, checksum and manifest and only cleans up
  a temporary database after successful creation. If creation fails partway,
  investigate possible orphaned resources manually.
- Review actual GitHub environment required reviewers, Cloudflare token scope,
  R2 public access, retention/legal holds and restore isolation before any remote
  workflow. Offline tests use synthetic gzip fixtures only. A real restore drill
  and read-back verification of source records are still required.
