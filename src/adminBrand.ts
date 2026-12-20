// Internal operations identity. Do not reuse for public promotion without review.
export const ADMIN_BRAND = {
  name: "FastCash LK",
  heading: "FastCash LK — Internal Review",
  background: "#080D16",
  panel: "#121C29",
  accent: "#00E5A0",
  text: "#F8FAFC",
  muted: "#94A3B8",
  warning: "#FBBF24",
} as const;

// Original F/C geometric monogram for the private operations interface.
export const ADMIN_MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true"><rect x="1" y="1" width="62" height="62" rx="15" fill="${ADMIN_BRAND.panel}" stroke="${ADMIN_BRAND.accent}" stroke-opacity=".45"/><path fill="${ADMIN_BRAND.accent}" d="M14 15h22v7H21v8h12v7H21v12h-7z"/><path fill="none" stroke="${ADMIN_BRAND.text}" stroke-width="6" stroke-linecap="round" d="M50 23a12 12 0 1 0 0 22"/></svg>`;
export const ADMIN_FAVICON = "data:image/svg+xml," + encodeURIComponent(ADMIN_MARK);
