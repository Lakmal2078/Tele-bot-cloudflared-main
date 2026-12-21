# Mobile landing verification

Local Chromium against a production Worker bundle with a stub DB and dummy configuration (no live secrets). Screenshots show the initial viewport. The 360px full-page scan scrolled through sections and checked visible buttons, links and headings; all three locales had zero findings after the tips-mode wrapping fix. 932px coarse-pointer landscape also hid QR. Desktop QR opened and closed on mobile resize with focus returning to the Telegram CTA.

| Locale | Viewport | CTA bottom before → after (px) | Overflow | QR | Screenshot |
|---|---|---:|---:|---|---|
| en | 320×720 | 854 → 570 | 0 | Hidden | [en-320.png](en-320.png) |
| en | 360×800 | 724 → 528 | 0 | Hidden | [en-360.png](en-360.png) |
| en | 390×844 | 697 → 580 | 0 | Hidden | [en-390.png](en-390.png) |
| en | 414×896 | 697 → 580 | 0 | Hidden | [en-414.png](en-414.png) |
| en | 1440×900 | 761 → 761 | 0 | Visible | [en-1440.png](en-1440.png) |
| si | 320×720 | 888 → 620 | 0 | Hidden | [si-320.png](si-320.png) |
| si | 360×800 | 806 → 578 | 0 | Hidden | [si-360.png](si-360.png) |
| si | 390×844 | 753 → 609 | 0 | Hidden | [si-390.png](si-390.png) |
| si | 414×896 | 724 → 580 | 0 | Hidden | [si-414.png](si-414.png) |
| si | 1440×900 | 761 → 761 | 0 | Visible | [si-1440.png](si-1440.png) |
| ta | 320×720 | 901 → 625 | 0 | Hidden | [ta-320.png](ta-320.png) |
| ta | 360×800 | 875 → 611 | 0 | Hidden | [ta-360.png](ta-360.png) |
| ta | 390×844 | 847 → 676 | 0 | Hidden | [ta-390.png](ta-390.png) |
| ta | 414×896 | 818 → 647 | 0 | Hidden | [ta-414.png](ta-414.png) |
| ta | 1440×900 | 828 → 828 | 0 | Visible | [ta-1440.png](ta-1440.png) |

CTA measurements are local observations and can vary with font loading. All mobile CTA bottoms were above the sticky bar, and all mobile language controls measured at least 44×44 px. No live deployment or physical-device test performed.
