import type { Env } from "./types";
import { trustedPublicBaseUrl } from "./landingPage";
import { BRAND_LOGO_SVG_COMPACT, BRAND_LOGO_FAVICON_DATA_URI } from "./brandLogo";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function renderPrivacyPage(env: Env, request: Request, nonce?: string): string {
  const nonceAttr = nonce ? ` nonce="${escapeHtml(nonce)}"` : "";
  const botUsername = (env.BOT_USERNAME || "@fast_1xbetcash_bot").trim();
  const rawBot = botUsername.startsWith("@") ? botUsername.slice(1) : botUsername;
  const botUrl = env.BOT_USERNAME?.startsWith("https://") ? env.BOT_USERNAME : `https://t.me/${rawBot}`;
  const channelUrl = env.CHANNEL_URL?.trim() || "https://t.me/fast_xbet_official_tips";

  // Canonical metadata must use the configured public origin, not an untrusted Host header.
  const origin = trustedPublicBaseUrl(env, request) || new URL(request.url).origin;
  const privacyUrl = `${origin}/privacy`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Privacy Policy | Fast X Cash Telegram Bot 🇱🇰</title>
  <meta name="description" content="Official Privacy Policy and Data Protection guidelines for the Fast X Cash Telegram Bot (@${escapeHtml(rawBot)}) and 1xBet Sri Lanka Cash Desk.">
  <meta name="robots" content="index, follow">
  <link rel="icon" type="image/png" href="${BRAND_LOGO_FAVICON_DATA_URI}">
  <link rel="canonical" href="${escapeHtml(privacyUrl)}">

  <!-- OpenGraph Metadata -->
  <meta property="og:type" content="website">
  <meta property="og:title" content="Privacy Policy | Fast X Cash Telegram Bot 🇱🇰">
  <meta property="og:description" content="Official Privacy Policy and Data Protection terms for Fast X Cash Telegram Bot (@${escapeHtml(rawBot)}).">
  <meta property="og:url" content="${escapeHtml(privacyUrl)}">
  <meta property="og:image" content="${escapeHtml(origin)}/og-image.jpg">
  <meta property="og:image:secure_url" content="${escapeHtml(origin)}/og-image.jpg">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${escapeHtml(origin)}/og-image.jpg">

  <style${nonceAttr}>
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    :root {
      --bg: #070b13;
      --card-bg: #0d1522;
      --border: rgba(255, 255, 255, 0.08);
      --accent: #38bdf8;
      --green: #10b981;
      --amber: #f59e0b;
      --red: #ef4444;
      --text-main: #f1f5f9;
      --text-muted: #94a3b8;
      --font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, "Helvetica Neue", sans-serif;
    }
    body {
      background-color: var(--bg);
      color: var(--text-main);
      font-family: var(--font-family);
      font-size: 15px;
      line-height: 1.65;
      min-height: 100vh;
      padding-bottom: 60px;
    }
    a {
      color: var(--accent);
      text-decoration: none;
      transition: color 0.2s ease;
    }
    a:hover {
      text-decoration: underline;
    }
    .top-nav {
      position: sticky;
      top: 0;
      z-index: 50;
      background: rgba(7, 11, 19, 0.85);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
      padding: 12px 20px;
    }
    .nav-container {
      max-width: 960px;
      margin: 0 auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
    }
    .brand-link {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 700;
      font-size: 16px;
      color: #ffffff;
      text-decoration: none;
    }
    .brand-link svg {
      width: 28px;
      height: 28px;
      flex-shrink: 0;
    }
    .nav-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 14px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid transparent;
      transition: all 0.2s ease;
      text-decoration: none;
      white-space: nowrap;
    }
    .btn-primary {
      background: #0284c7;
      color: #ffffff;
    }
    .btn-primary:hover {
      background: #0369a1;
      text-decoration: none;
    }
    .btn-secondary {
      background: rgba(255, 255, 255, 0.06);
      color: #e2e8f0;
      border-color: rgba(255, 255, 255, 0.12);
    }
    .btn-secondary:hover {
      background: rgba(255, 255, 255, 0.1);
      border-color: rgba(255, 255, 255, 0.2);
      text-decoration: none;
    }
    .btn-copy {
      background: rgba(16, 185, 129, 0.15);
      color: #34d399;
      border-color: rgba(16, 185, 129, 0.3);
    }
    .btn-copy:hover {
      background: rgba(16, 185, 129, 0.25);
      text-decoration: none;
    }
    .main-wrap {
      max-width: 960px;
      margin: 32px auto 0;
      padding: 0 20px;
    }
    .botfather-banner {
      background: linear-gradient(135deg, rgba(2, 132, 199, 0.15), rgba(16, 185, 129, 0.1));
      border: 1px solid rgba(56, 189, 248, 0.3);
      border-radius: 12px;
      padding: 16px 20px;
      margin-bottom: 28px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .botfather-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }
    .botfather-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #38bdf8;
      background: rgba(56, 189, 248, 0.15);
      border: 1px solid rgba(56, 189, 248, 0.3);
      padding: 3px 8px;
      border-radius: 4px;
    }
    .url-copy-box {
      display: flex;
      align-items: center;
      gap: 8px;
      background: #05080f;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 8px;
      padding: 6px 10px 6px 14px;
      overflow: hidden;
    }
    .url-text {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13px;
      color: #7dd3fc;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: 1;
    }
    .header-card {
      margin-bottom: 28px;
      padding: 24px 28px;
      background: radial-gradient(circle at 85% 15%, rgba(56, 189, 248, 0.08) 0%, transparent 60%), linear-gradient(145deg, #0d1624 0%, #08101a 100%);
      border: 1px solid rgba(56, 189, 248, 0.25);
      border-radius: 16px;
      box-shadow: 0 12px 35px rgba(0, 0, 0, 0.35);
    }
    .header-title {
      font-size: 28px;
      font-weight: 800;
      color: #ffffff;
      line-height: 1.25;
      margin-bottom: 8px;
    }
    .header-meta {
      display: flex;
      align-items: center;
      gap: 14px;
      font-size: 13px;
      color: var(--text-muted);
      flex-wrap: wrap;
      margin-top: 8px;
    }
    .lang-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 24px 0 20px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 12px;
    }
    .lang-tab {
      min-height: 44px;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid var(--border);
      color: var(--text-muted);
      padding: 6px 16px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    .lang-tab.active {
      background: rgba(56, 189, 248, 0.15);
      border-color: #38bdf8;
      color: #ffffff;
    }
    .policy-card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 32px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
    }
    .section-block {
      margin-bottom: 30px;
    }
    .section-block:last-child {
      margin-bottom: 0;
    }
    .section-title {
      font-size: 18px;
      font-weight: 700;
      color: #ffffff;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 8px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      padding-bottom: 8px;
    }
    .section-block p {
      color: #cbd5e1;
      margin-bottom: 12px;
      line-height: 1.7;
    }
    .section-block p:last-child {
      margin-bottom: 0;
    }
    .section-block ul {
      list-style-type: none;
      padding-left: 0;
      margin: 10px 0 16px;
    }
    .section-block ul li {
      position: relative;
      padding-left: 22px;
      margin-bottom: 8px;
      color: #cbd5e1;
      line-height: 1.6;
    }
    .section-block ul li::before {
      content: "•";
      position: absolute;
      left: 6px;
      color: var(--accent);
      font-weight: bold;
    }
    .alert-box {
      border-radius: 8px;
      padding: 14px 18px;
      margin: 16px 0;
      font-size: 14px;
      line-height: 1.6;
    }
    .alert-warning {
      background: rgba(245, 158, 11, 0.08);
      border: 1px solid rgba(245, 158, 11, 0.25);
      color: #fbbf24;
    }
    .alert-success {
      background: rgba(16, 185, 129, 0.08);
      border: 1px solid rgba(16, 185, 129, 0.25);
      color: #34d399;
    }
    .alert-info {
      background: rgba(56, 189, 248, 0.08);
      border: 1px solid rgba(56, 189, 248, 0.25);
      color: #7dd3fc;
    }
    .footer-note {
      text-align: center;
      font-size: 13px;
      color: var(--text-muted);
      margin-top: 40px;
      padding-top: 20px;
      border-top: 1px solid var(--border);
    }
    @media (max-width: 640px) {
      .policy-card {
        padding: 20px;
      }
      .header-title {
        font-size: 22px;
      }
      .nav-container {
        flex-direction: column;
        align-items: stretch;
      }
      .nav-actions {
        justify-content: flex-start;
      }
      .url-copy-box {
        flex-direction: column;
        align-items: stretch;
      }
    }
  </style>
</head>
<body>
  <!-- Top Navigation -->
  <header class="top-nav">
    <div class="nav-container">
      <a href="/" class="brand-link">
        ${BRAND_LOGO_SVG_COMPACT}
        <span>Fast <span>X</span> Cash 🇱🇰</span>
      </a>
      <div class="nav-actions">
        <a href="/" class="btn btn-secondary">🏠 Home</a>
        <a href="${escapeHtml(botUrl)}" target="_blank" rel="noopener" class="btn btn-primary">✈ Open Bot</a>
      </div>
    </div>
  </header>

  <main class="main-wrap">
    <!-- Telegram @BotFather Quick Integration Banner -->
    <div class="botfather-banner" id="botfather-banner">
      <div class="botfather-top">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span class="botfather-badge">Telegram @BotFather Ready</span>
          <span style="font-size: 13px; font-weight: 600; color: #f1f5f9;">Official Privacy Policy URL for /setprivacy</span>
        </div>
        <span style="font-size: 12px; color: #94a3b8;">Copy &amp; send this link to @BotFather</span>
      </div>
      <div class="url-copy-box">
        <span class="url-text" id="privacy-url-text">${escapeHtml(privacyUrl)}</span>
        <button type="button" id="copy-url-btn" class="btn btn-copy" style="padding: 5px 12px; font-size: 12px;">
          📋 Copy Link
        </button>
      </div>
      <div style="font-size: 12px; color: #94a3b8; line-height: 1.5;">
        💡 <strong>How to set in @BotFather:</strong> Open <a href="https://t.me/BotFather" target="_blank" rel="noopener">@BotFather</a> on Telegram &rarr; Send <code>/setprivacy</code> &rarr; Select your bot <strong>@${escapeHtml(rawBot)}</strong> &rarr; Paste this public URL. Or send <code>/empty</code> if you wish to use Telegram's standard default template.
      </div>
    </div>

    <!-- Header info -->
    <div class="header-card">
      <h1 class="header-title">Privacy Policy &amp; Data Protection</h1>
      <p style="color: var(--text-muted); font-size: 15px;">
        Fast X Cash Telegram Bot (<strong>@${escapeHtml(rawBot)}</strong>) &amp; Sri Lanka Cash Desk.
      </p>
      <div class="header-meta">
        <span>📅 Effective Date: September 2026</span>
        <span>🛡️ GDPR &amp; Telegram Compliant</span>
        <span>🇱🇰 Sri Lanka Operations</span>
        <span style="color: #ef4444; font-weight: 700;">🔞 18+ Only</span>
      </div>

      <!-- Language selector tabs -->
      <div class="lang-tabs" role="tablist">
        <button type="button" class="lang-tab active" id="tab-en" lang="en" role="tab" aria-selected="true" aria-controls="content-en">
          🇬🇧 English Policy (Full)
        </button>
        <button type="button" class="lang-tab" id="tab-si" lang="si" role="tab" tabindex="-1" aria-selected="false" aria-controls="content-si">
          🇱🇰 සිංහල ප්‍රතිපත්තිය (Sinhala)
        </button>
        <button type="button" class="lang-tab" id="tab-ta" lang="ta" role="tab" aria-selected="false" aria-controls="content-ta" tabindex="-1">🇱🇰 தமிழ் கொள்கை (Tamil)</button>
      </div>
    </div>

    <!-- English Policy Section -->
    <article class="policy-card" id="content-en" lang="en" role="tabpanel" aria-labelledby="tab-en">
      <div class="section-block">
        <h2 class="section-title">1. Introduction &amp; Scope</h2>
        <p>
          This Privacy Policy outlines how Fast X Cash (operated via the Telegram Bot <strong>@${escapeHtml(rawBot)}</strong> and associated web services) collects, uses, protects, and handles your information. By utilizing our Telegram Bot, Web Cash Desk, or VIP channel previews, you acknowledge and agree to the practices described in this document.
        </p>
        <p>
          We operate strictly as an independent intermediary cash desk and sports preview provider for adult clients in Sri Lanka. We take the privacy and confidentiality of our community with the highest standard of technical and operational diligence.
        </p>
      </div>

      <div class="section-block">
        <h2 class="section-title">2. Information We Collect</h2>
        <p>To provide transactional routing, sports tips, and customer support, we collect minimal operational information:</p>
        <ul>
          <li><strong>Telegram Account Identifier:</strong> Your Telegram User ID, first name, and username (if set). This is required to identify your session, route payment instructions, and communicate status updates.</li>
          <li><strong>1xBet Player Account Number:</strong> Your numerical 1xBet user ID provided during deposit or withdrawal requests to ensure funds are credited or debited to the intended gaming wallet.</li>
          <li><strong>Transaction Metadata:</strong> The requested transaction amount in Sri Lankan Rupees (LKR), chosen payment channel (eZ Cash, mCash, FriMi, Bank Transfer), and user-provided bank account or mobile wallet numbers for withdrawal payouts.</li>
          <li><strong>Payment Confirmation Receipts:</strong> User-uploaded deposit payment slips or transfer screenshots submitted to verify genuine payment before manual balance credit.</li>
          <li><strong>Customer Support Correspondence:</strong> Messages, feedback, or dispute details submitted when opening a support ticket via <code>/support</code>.</li>
          <li><strong>Landing page button analytics:</strong> We count clicks using a predefined button identifier. These click records contain the event type, button identifier and server-generated record time, not the destination URL, selected deposit amount, visitor language, session ID, IP hash or browser user-agent. Other analytics events and Cloudflare/Telegram infrastructure may process technical information separately.</li>
        </ul>
      </div>

      <div class="section-block">
        <h2 class="section-title">3. Sensitive Information We NEVER Collect</h2>
        <div class="alert-box alert-warning">
          <strong>⚠️ Zero-Credential Policy:</strong> We never request, capture, or store banking PINs, ATM passwords, online banking credentials, one-time passwords (OTPs), or credit/debit card numbers (CVVs).
        </div>
        <ul>
          <li>We will <strong>NEVER</strong> ask for your personal bank account login password or SMS OTP codes.</li>
          <li>We will <strong>NEVER</strong> ask for your 1xBet account password.</li>
          <li>Any individual claiming to represent Fast X Cash who requests your account passwords, OTP codes, or card PINs is fraudulent and should be immediately reported to our administration.</li>
        </ul>
      </div>

      <div class="section-block">
        <h2 class="section-title">4. How We Use Your Information</h2>
        <p>Information gathered is processed exclusively for the following legitimate purposes:</p>
        <ul>
          <li>To verify, approve, and execute 1xBet deposits and withdrawals.</li>
          <li>To transmit automated real-time status alerts (Deposit Approved, Withdrawal Completed, Verification Updates) directly to your Telegram chat.</li>
          <li>To distribute daily consensus betting previews, sports odds, and analytical fixtures.</li>
          <li>To maintain internal auditing, reconcile financial ledgers, and prevent duplicate transfer abuse or fraud.</li>
          <li>To provide 24/7 dedicated dispute resolution and customer assistance.</li>
        </ul>
      </div>

      <div class="section-block">
        <h2 class="section-title">5. Data Storage, Security &amp; Infrastructure</h2>
        <div class="alert-box alert-success">
          <strong>🔒 Cloudflare Edge Architecture:</strong> All user records, financial logs, and transactional receipts are isolated within Cloudflare D1 SQL databases and Cloudflare R2 encrypted object storage.
        </div>
        <p>
          Our services run on Cloudflare Workers edge architecture across isolated regional containers. Transaction receipt images are stored with private access permissions in Cloudflare R2 buckets, safeguarded by cryptographic access tokens. Database records are protected by stringent role-based access control (RBAC), and administrative endpoints require signed HMAC tokens and multi-tier authentication.
        </p>
      </div>

      <div class="section-block">
        <h2 class="section-title">6. Data Retention &amp; Auto-Purging</h2>
        <p>
          We retain transactional history for accounting, dispute resolution and fraud prevention. A fixed retention period for transaction records and receipts has not been specified in this policy; contact Telegram support for details about retention or deletion requests.
        </p>
        <ul>
          <li><strong>Transaction Records:</strong> Kept for standard financial reconciliation and dispute investigation purposes.</li>
          <li><strong>Audit &amp; Error Logs:</strong> Ephemeral system execution logs are automatically rotated and purged periodically via our automated cleanup jobs.</li>
          <li><strong>Receipt Images:</strong> Stored securely in private R2 storage and archived only for the duration of the operational audit cycle.</li>
        </ul>
      </div>

      <div class="section-block">
        <h2 class="section-title">7. Third-Party Sharing</h2>
        <p>
          We do not sell, rent, monetize, or trade your personal data with any third-party advertisers or external marketing networks. Data is only communicated through:
        </p>
        <ul>
          <li><strong>Telegram Bot API:</strong> Facilitating end-to-end messaging and bot command handling within the Telegram ecosystem.</li>
          <li><strong>Cloudflare Infrastructure:</strong> Cloud hosting, DNS routing, D1 relational database, and R2 storage services.</li>
          <li><strong>Transaction processing:</strong> Verified player account numbers may be sent to the system processing the deposit or withdrawal request. Fast X Cash operates independently and is not an official 1xBet partner. Contact Telegram support to confirm the recipient before providing information.</li>
        </ul>
      </div>

      <div class="section-block">
        <h2 class="section-title">8. User Rights &amp; Data Deletion</h2>
        <p>
          Under international data protection standards, you maintain the following rights regarding your personal records:
        </p>
        <ul>
          <li><strong>Right to Cease Interaction:</strong> You may stop using the bot or block it in Telegram at any time. Blocking the bot does not by itself delete existing records.</li>
          <li><strong>Right to Data Erasure:</strong> You may request the deletion of your user account profile and support history by contacting the administrator via Telegram support.</li>
          <li><strong>Right to Rectification:</strong> If your 1xBet account ID or contact information was erroneously recorded, you may update it at any time via the bot menu or through customer support.</li>
        </ul>
      </div>

      <div class="section-block">
        <h2 class="section-title">9. Age Restriction &amp; Responsible Gaming (18+)</h2>
        <div class="alert-box alert-warning">
          <strong>🔞 Strictly 18+ Only:</strong> All services provided by Fast X Cash are strictly intended for individuals who are at least eighteen (18) years of age or the legal age of majority in their jurisdiction.
        </div>
        <p>
          We do not knowingly collect data from or conduct business with minors. If we discover that a user under 18 years of age has registered or initiated transactions, their account will be terminated immediately and all associated records permanently purged.
        </p>
      </div>

      <div class="section-block">
        <h2 class="section-title">10. Contact &amp; Grievance Redressal</h2>
        <p>For any privacy inquiries, data deletion requests, or technical concerns, please contact our team:</p>
        <ul>
          <li><strong>Official Telegram Bot:</strong> <a href="${escapeHtml(botUrl)}" target="_blank" rel="noopener">@${escapeHtml(rawBot)}</a> (Support Menu: <code>/support</code>)</li>
          <li><strong>Official Tips Channel:</strong> <a href="${escapeHtml(channelUrl)}" target="_blank" rel="noopener">${escapeHtml(channelUrl)}</a></li>
          <li><strong>Web Cash Desk:</strong> <a href="${escapeHtml(origin)}">${escapeHtml(origin)}</a></li>
        </ul>
      </div>
    </article>

    <article class="policy-card" id="content-si" lang="si" role="tabpanel" aria-labelledby="tab-si" style="display: none;">
      <div class="section-block"><h2 class="section-title">1. හැඳින්වීම සහ අරමුණ</h2><p>Fast X Cash යනු ශ්‍රී ලංකාවේ වැඩිහිටියන් සඳහා ස්වාධීන cash desk සහ ක්‍රීඩා පෙරදසුන් සේවාවකි. Telegram bot සහ වෙබ් සේවාව මඟින් දත්ත රැස් කිරීම, භාවිතය, ආරක්ෂාව සහ හුවමාරුව මෙම ප්‍රතිපත්තියෙන් පැහැදිලි කෙරේ.</p></div>
      <div class="section-block"><h2 class="section-title">2. අප රැස් කරන තොරතුරු</h2><p>Telegram User ID, පළමු නම, username, 1xBet Player ID, ගනුදෙනු මුදල (LKR), ගෙවීම් ක්‍රමය, ආපසු ගෙවීම් සඳහා ලබාදුන් බැංකු හෝ wallet අංක, තැන්පතු රිසිට්පත් සහ /support හරහා ලබාදුන් පණිවිඩ හා පැමිණිලි රැස් කරනු ලැබේ. මුල් පිටුවේ බොත්තම් ක්ලික් ගණනය කිරීමට පෙර නියම කළ බොත්තම් හැඳුනුම, සිදුවීම් වර්ගය සහ server වාර්තා කාලය පමණක් භාවිත වේ. එහි ගමනාන්ත URL, තෝරාගත් මුදල, භාෂාව, session ID, IP hash හෝ browser user-agent රඳවා නොගනී. වෙනත් analytics සිදුවීම් සහ Cloudflare/Telegram යටිතල පද්ධති වෙනම තාක්ෂණික තොරතුරු සැකසිය හැක.</p></div>
      <div class="section-block"><h2 class="section-title">3. කිසිවෙකුට ලබා නොදිය යුතු තොරතුරු</h2><p>බැංකු හෝ 1xBet මුරපද, ATM/බැංකු/wallet PIN, OTP, card අංක හෝ CVV ඉල්ලා සිටීම අපගේ ප්‍රතිපත්තියට පටහැනිය. ඒවා කිසිවෙකුට ලබා නොදෙන්න. එවැනි ඉල්ලීමක් support හරහා වාර්තා කරන්න.</p></div>
      <div class="section-block"><h2 class="section-title">4. දත්ත භාවිතය</h2><p>තැන්පතු සහ ආපසු ගෙවීම් සත්‍යාපනය හා සැකසීම, Telegram තත්ත්ව දැනුම්දීම්, ක්‍රීඩා පෙරදසුන්, ගිණුම් සැසඳීම, වංචා වැළැක්වීම සහ පැමිණිලි විසඳීම සඳහා තොරතුරු භාවිත වේ.</p></div>
      <div class="section-block"><h2 class="section-title">5. ගබඩා කිරීම සහ ආරක්ෂාව</h2><p>ගනුදෙනු වාර්තා Cloudflare D1 සහ රිසිට්පත් Cloudflare R2 ගබඩාව තුළ තබාගනී. රිසිට්පත් සඳහා පුද්ගලික ප්‍රවේශ අවසර සහ පරිපාලන ප්‍රවේශ පාලන භාවිත වේ. Cloudflare Workers මඟින් සේවාව ක්‍රියාත්මක වේ.</p></div>
      <div class="section-block"><h2 class="section-title">6. දත්ත රඳවාගැනීම</h2><p>ගිණුම් සැසඳීම, පැමිණිලි විසඳීම සහ වංචා වැළැක්වීම සඳහා ගනුදෙනු වාර්තා තබාගනී. ගනුදෙනු වාර්තා සහ රිසිට්පත් සඳහා නිශ්චිත කාලයක් මෙම ප්‍රතිපත්තියේ සඳහන් කර නැත. විස්තර හෝ මකාදැමීමේ ඉල්ලීම් සඳහා Telegram support අමතන්න. Audit සහ error logs වරින් වර ඉවත් කරන බව ප්‍රතිපත්තිය සඳහන් කරයි.</p></div>
      <div class="section-block"><h2 class="section-title">7. තෙවන පාර්ශ්වයන්</h2><p>පුද්ගලික දත්ත විකිණීම, කුලියට දීම හෝ වෙළඳ දැන්වීම් ජාල සමඟ හුවමාරු කිරීම සිදු නොකරන බව ප්‍රතිපත්තිය සඳහන් කරයි. Telegram Bot API සහ Cloudflare යටිතල පහසුකම් සේවාව සඳහා භාවිත වේ. ගනුදෙනු සැකසීමේ පද්ධතියට සත්‍යාපිත Player ID යැවිය හැක. Fast X Cash ස්වාධීන සේවාවක් වන අතර නිල 1xBet හවුල්කරුවෙක් නොවේ. දත්ත ලබාදීමට පෙර ලබන්නා support හරහා තහවුරු කරන්න.</p></div>
      <div class="section-block"><h2 class="section-title">8. ඔබේ දත්ත සහ ඉල්ලීම්</h2><p>Bot එක භාවිත කිරීම නැවැත්වීමට හෝ Telegram තුළ block කිරීමට හැක. Block කිරීමෙන් පමණක් කලින් ගබඩා වූ වාර්තා මකා නොදමයි. ගිණුම් විස්තර සහ support ඉතිහාසය මකාදැමීම ඉල්ලා සිටීමට හෝ වැරදි දත්ත නිවැරදි කිරීමට Telegram support අමතන්න.</p></div>
      <div class="section-block"><h2 class="section-title">9. වයස් සීමාව සහ වගකීම (18+)</h2><p>වයස අවුරුදු 18 සම්පූර්ණ හෝ අදාළ නීත්‍යානුකූල වැඩිහිටි වයසට පැමිණි අයට පමණි. බාලවයස්කරුවන්ගෙන් දැනුවත්ව දත්ත රැස් නොකෙරේ. බාලවයස්කරුවෙකු හඳුනාගතහොත් ගිණුම අත්හිටුවීම සහ දත්ත ඉවත් කිරීම ප්‍රතිපත්තියේ සඳහන් වේ. වගකීමෙන් ක්‍රීඩා කරන්න.</p></div>
      <div class="section-block"><h2 class="section-title">10. සම්බන්ධතා සහ පැමිණිලි</h2><p>රහස්‍යතා ප්‍රශ්න, දත්ත නිවැරදි කිරීම හෝ මකාදැමීමේ ඉල්ලීම් සහ පැමිණිලි සඳහා Telegram bot එකේ /support භාවිත කරන්න.</p></div>
      <ul><li><a href="${escapeHtml(botUrl)}" target="_blank" rel="noopener">@${escapeHtml(rawBot)}</a> · <code>/support</code></li><li><a href="${escapeHtml(channelUrl)}" target="_blank" rel="noopener">${escapeHtml(channelUrl)}</a></li><li><a href="${escapeHtml(origin)}">${escapeHtml(origin)}</a></li></ul>
    </article>

    <article class="policy-card" id="content-ta" lang="ta" role="tabpanel" aria-labelledby="tab-ta" style="display: none;">
      <div class="section-block"><h2 class="section-title">1. அறிமுகம் மற்றும் நோக்கம்</h2><p>Fast X Cash என்பது இலங்கையில் வயது வந்தோருக்கான சுயாதீன cash desk மற்றும் விளையாட்டு முன்னோட்ட சேவை. Telegram bot மற்றும் இணைய சேவைகள் தகவல்களைச் சேகரித்தல், பயன்படுத்துதல், பாதுகாத்தல் மற்றும் பகிர்தல் ஆகியவற்றை இக்கொள்கை விளக்குகிறது.</p></div>
      <div class="section-block"><h2 class="section-title">2. சேகரிக்கப்படும் தகவல்கள்</h2><p>Telegram User ID, முதல் பெயர், username, 1xBet Player ID, பரிவர்த்தனை தொகை (LKR), கட்டண முறை, பணம் பெற வழங்கிய வங்கி அல்லது wallet எண்கள், ரசீதுகள் மற்றும் /support மூலம் அனுப்பிய செய்திகள், புகார்கள் சேகரிக்கப்படுகின்றன. முகப்புப் பக்க பொத்தான் கிளிக்குகளுக்கு முன்கூட்டியே வரையறுக்கப்பட்ட பொத்தான் அடையாளம், நிகழ்வு வகை மற்றும் server பதிவு நேரம் மட்டும் சேமிக்கப்படுகிறது. இலக்கு URL, தேர்ந்தெடுத்த தொகை, மொழி, session ID, IP hash அல்லது browser user-agent சேமிக்கப்படுவதில்லை. பிற analytics நிகழ்வுகள் மற்றும் Cloudflare/Telegram கட்டமைப்பு தனியாக தொழில்நுட்ப தகவல்களைச் செயலாக்கலாம்.</p></div>
      <div class="section-block"><h2 class="section-title">3. பகிரக்கூடாத ரகசிய தகவல்கள்</h2><p>வங்கி அல்லது 1xBet கடவுச்சொல், ATM/வங்கி/wallet PIN, OTP, card எண் அல்லது CVV ஆகியவற்றைக் கேட்பது எங்கள் கொள்கைக்கு எதிரானது. இவற்றை யாரிடமும் பகிர வேண்டாம். இத்தகைய கோரிக்கையை support மூலம் புகாரளிக்கவும்.</p></div>
      <div class="section-block"><h2 class="section-title">4. தகவல் பயன்பாடு</h2><p>வைப்பு மற்றும் பணம் பெறும் கோரிக்கைகளைச் சரிபார்த்துச் செயலாக்குதல், Telegram நிலை அறிவிப்புகள், விளையாட்டு முன்னோட்டங்கள், கணக்குச் சமநிலை, மோசடி தடுப்பு மற்றும் புகார் தீர்வு ஆகியவற்றுக்கு தகவல் பயன்படுத்தப்படுகிறது.</p></div>
      <div class="section-block"><h2 class="section-title">5. சேமிப்பு மற்றும் பாதுகாப்பு</h2><p>பரிவர்த்தனை பதிவுகள் Cloudflare D1 மற்றும் ரசீதுகள் Cloudflare R2 சேமிப்பில் வைக்கப்படுகின்றன. ரசீதுகளுக்குத் தனிப்பட்ட அணுகல் அனுமதிகளும் நிர்வாக அணுகல் கட்டுப்பாடுகளும் பயன்படுத்தப்படுகின்றன. Cloudflare Workers மூலம் சேவை இயங்குகிறது.</p></div>
      <div class="section-block"><h2 class="section-title">6. தகவல் வைத்திருக்கும் காலம்</h2><p>கணக்குச் சமநிலை, புகார் தீர்வு மற்றும் மோசடி தடுப்புக்காக பரிவர்த்தனை பதிவுகள் வைக்கப்படுகின்றன. பதிவுகள் மற்றும் ரசீதுகளுக்கான நிர்ணயிக்கப்பட்ட காலம் இக்கொள்கையில் குறிப்பிடப்படவில்லை. தகவல் அல்லது நீக்கக் கோரிக்கைக்கு Telegram support-ஐ அணுகவும். Audit மற்றும் error logs அவ்வப்போது நீக்கப்படுவதாக கொள்கை குறிப்பிடுகிறது.</p></div>
      <div class="section-block"><h2 class="section-title">7. மூன்றாம் தரப்பினருடன் பகிர்வு</h2><p>தனிப்பட்ட தரவு விற்கப்படுவதில்லை, வாடகைக்கு விடப்படுவதில்லை அல்லது விளம்பர நெட்வொர்க்குகளுடன் பரிமாறப்படுவதில்லை என கொள்கை குறிப்பிடுகிறது. சேவைக்கு Telegram Bot API மற்றும் Cloudflare கட்டமைப்பு பயன்படுத்தப்படுகின்றன. சரிபார்க்கப்பட்ட Player ID பரிவர்த்தனையைச் செயலாக்கும் அமைப்புக்கு அனுப்பப்படலாம். Fast X Cash சுயாதீன சேவை; அதிகாரப்பூர்வ 1xBet கூட்டாளர் அல்ல. தகவலை அளிப்பதற்கு முன் பெறுநரை support மூலம் உறுதிசெய்யவும்.</p></div>
      <div class="section-block"><h2 class="section-title">8. உங்கள் தகவல் மற்றும் கோரிக்கைகள்</h2><p>Bot-ஐப் பயன்படுத்துவதை நிறுத்தலாம் அல்லது Telegram-இல் தடுக்கலாம். தடுப்பதால் மட்டும் ஏற்கெனவே சேமிக்கப்பட்ட பதிவுகள் நீக்கப்படுவதில்லை. கணக்கு மற்றும் support வரலாற்றை நீக்கக் கோர அல்லது தவறான விவரங்களைத் திருத்த Telegram support-ஐ அணுகவும்.</p></div>
      <div class="section-block"><h2 class="section-title">9. வயது வரம்பு மற்றும் பொறுப்பான விளையாட்டு (18+)</h2><p>18 வயது அல்லது பொருந்தும் சட்டபூர்வ வயது வந்தவர்களுக்கு மட்டுமே. சிறார்களிடமிருந்து தெரிந்தே தகவல் சேகரிக்கப்படுவதில்லை. சிறார் கண்டறியப்பட்டால் கணக்கை நிறுத்துதல் மற்றும் தகவல் நீக்கம் கொள்கையில் குறிப்பிடப்பட்டுள்ளது. பொறுப்புடன் விளையாடுங்கள்.</p></div>
      <div class="section-block"><h2 class="section-title">10. தொடர்பு மற்றும் புகார்கள்</h2><p>தனியுரிமை கேள்விகள், தகவல் திருத்தம் அல்லது நீக்கக் கோரிக்கைகள் மற்றும் புகார்களுக்கு Telegram bot-இல் /support-ஐ பயன்படுத்தவும்.</p></div>
      <ul><li><a href="${escapeHtml(botUrl)}" target="_blank" rel="noopener">@${escapeHtml(rawBot)}</a> · <code>/support</code></li><li><a href="${escapeHtml(channelUrl)}" target="_blank" rel="noopener">${escapeHtml(channelUrl)}</a></li><li><a href="${escapeHtml(origin)}">${escapeHtml(origin)}</a></li></ul>
    </article>

    <div class="footer-note">
      <p>© ${new Date().getFullYear()} Fast X Cash 🇱🇰 | Official Telegram Bot Cash Desk &amp; Sports Previews.</p>
      <p style="margin-top: 4px; font-size: 12px;">All rights reserved. Strictly 18+ only. Gamble responsibly.</p>
    </div>
  </main>

  <script${nonceAttr}>
    (function() {
      // Copy URL Button Handler
      var copyBtn = document.getElementById("copy-url-btn");
      var urlText = document.getElementById("privacy-url-text");
      if (copyBtn && urlText) {
        copyBtn.addEventListener("click", function() {
          var textToCopy = urlText.textContent || window.location.href;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(textToCopy).then(function() {
              copyBtn.textContent = "✓ Link Copied!";
              copyBtn.style.background = "rgba(16, 185, 129, 0.35)";
              setTimeout(function() {
                copyBtn.textContent = "📋 Copy Link";
                copyBtn.style.background = "";
              }, 2500);
            }).catch(function() {
              fallbackCopy(textToCopy);
            });
          } else {
            fallbackCopy(textToCopy);
          }
        });
      }

      function fallbackCopy(text) {
        var textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-9999px";
        document.body.appendChild(textArea);
        textArea.select();
        try {
          document.execCommand("copy");
          if (copyBtn) {
            copyBtn.textContent = "✓ Link Copied!";
            setTimeout(function() { copyBtn.textContent = "📋 Copy Link"; }, 2500);
          }
        } catch(e) {
          alert("Copy failed. Please copy manually: " + text);
        }
        document.body.removeChild(textArea);
      }

      // Language tabs: click and keyboard activation, with language-tagged panels.
      var tabs = Array.from(document.querySelectorAll('.lang-tab[role="tab"]'));
      function selectTab(tab, focus) {
        tabs.forEach(function(item) {
          var active = item === tab;
          item.classList.toggle("active", active);
          item.setAttribute("aria-selected", String(active));
          item.tabIndex = active ? 0 : -1;
          var panel = document.getElementById(item.getAttribute("aria-controls"));
          if (panel) panel.style.display = active ? "block" : "none";
        });
        if (focus) tab.focus();
      }
      tabs.forEach(function(tab, index) {
        tab.addEventListener("click", function(){ selectTab(tab, false); });
        tab.addEventListener("keydown", function(e){
          var next = e.key === "ArrowRight" ? (index + 1) % tabs.length : e.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
          if (next !== -1) { e.preventDefault(); selectTab(tabs[next], true); }
        });
      });
    })();
  </script>
</body>
</html>`;
}
