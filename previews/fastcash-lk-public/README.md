# FastCash LK — offline public branding review

**Internal design fixture only. Not a public service or deployment.** The standalone HTML files are outside `public/`, so the Worker does not serve them. No production routes, bot handlers, bindings, or credentials have been changed.

- Open `website.html` locally for service-status website design.
- Open `telegram.html` locally for a **simulated**, visually distinct bot conversation; no messages are sent to Telegram.
- Select Sinhala, English, or Tamil. The bot preview's status/privacy/support controls simulate responses; no input or collection of personal data, contact links, or payments.
- Transactions are represented only as unavailable. This is synthetic copy, not a claim about current live service availability.
- Uses the existing original monogram and internal palette for review only. Public use is subject to separately documented compliance and brand approval.
- Inline CSS and client JavaScript are generated with hashed CSP, no remote assets, and blocked network connections/form actions. This is an offline static fixture, not a security boundary for untrusted HTML.

Regenerate: `node previews/fastcash-lk-public/build.mjs`

Validate: `node --test previews/fastcash-lk-public/preview.test.mjs`

Never publish or deploy these previews automatically. Production hold remains in force.
