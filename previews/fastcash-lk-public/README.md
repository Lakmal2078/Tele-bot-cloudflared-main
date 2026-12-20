# FastCash LK — offline public branding review

**Internal design fixture only. Not a public service or deployment.** The standalone HTML files are outside `public/`, so the Worker does not serve them. The standalone fixtures do not invoke production routes, bot handlers, bindings, or credentials.

- Open `website.html` locally for service-status website design.
- Open `telegram.html` locally for a **simulated**, visually distinct bot conversation; no messages are sent to Telegram.
- Select Sinhala, English, or Tamil. The bot preview's status/privacy/support controls simulate responses; no input or collection of personal data, contact links, or payments.
- Transactions are represented only as unavailable. This is synthetic copy, not a claim about current live service availability.
- Uses the existing original monogram and internal palette for review only. Public use is subject to separately documented compliance and brand approval.
- Inline CSS and client JavaScript are generated with hashed CSP, no remote assets, and blocked network connections/form actions. This is an offline static fixture, not a security boundary for untrusted HTML.

Regenerate: `node previews/fastcash-lk-public/build.mjs`

Validate: `node --test previews/fastcash-lk-public/preview.check.mjs`

Never publish or deploy these previews automatically. Production hold remains in force.

## Integrated development mode

The existing landing renderer and grammY customer bot now support `PUBLIC_BRANDING_MODE=neutral` (set in this development branch's Wrangler config). It displays the FC monogram, responsive status page, SI/EN/TA locales and neutral status/privacy/support bot replies. No external resources, financial forms, referral links or legacy client scripts are included in the neutral homepage. Existing administrator handlers and cashier guards remain in place. Customer callbacks select a locale for that menu; no new language preference is persisted.

This is a scoped customer-entry-point integration, not a replacement of existing legacy SEO guides, public feed endpoints, scheduled tasks, admin branding, Telegram profile image/display name, or static asset routes. The standalone previews above remain offline design fixtures. The actual customer bot is tested with a synthetic update and a mocked Telegram API. No production deployment or live profile update is authorized by this branch. The compliance gate remains unchanged.

Run the focused synthetic regression tests with `npx --no-install vitest run tests/publicBrand.test.ts tests/bot.test.ts tests/landingPage.test.ts tests/landingPage.a11y.test.ts tests/publicStatus.test.ts` using installed lockfile dependencies.
