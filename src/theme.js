// Shared theme for the whole site, in a light and a dark mode.
// Every page uses this theme (the old COLORS in constants.js are unused legacy).
//
// T's values are CSS variables (`var(--vse-ink)`…), defined for both modes in THEME_CSS (GlobalStyles), so inline
// styles follow the mode (<html data-theme="dark">, see themeMode.js) without re-rendering. Anything that needs a
// real colour (a canvas, Stripe's payment box) reads LIGHT / DARK, or palette(mode).
export const LIGHT = {
  ink: "#0F172A",
  text: "#334155",
  muted: "#64748B",
  faint: "#94A3B8",
  line: "#E2E8F0",
  lineStrong: "#CBD5E1",
  subtle: "#F8FAFC",
  surface: "#FFFFFF",
  track: "#EEF2F6", // tab bars and other recessed tracks
  brand: "#000000",
  brandHover: "#262626",
  brandSoft: "#F1F2F4",
  brandLine: "#D9DCE1",
  brandRing: "rgba(0, 0, 0, 0.14)",
  // Filled action buttons: black in both modes (the line keeps them visible on the dark background)
  btn: "#000000",
  btnHover: "#262626",
  btnLine: "#000000",
  // Sports-brand look (homepage, top bar, footer, sign-in): dark panels and the light panel behind product photos
  night: "#000000",
  nightHover: "#222222",
  panel: "#EEF2F4",
  success: "#15803D",
  successSoft: "#DCFCE7",
  successBg: "#F0FDF4",
  successLine: "#BBF7D0",
  warning: "#B45309",
  warningText: "#92400E",
  warningSoft: "#FFFBEB",
  warningLine: "#FDE68A",
  danger: "#B91C1C",
  dangerSoft: "#FEF2F2",
  dangerHover: "#FEE2E2",
  dangerLine: "#FECACA",
  info: "#1D4ED8",
  infoIcon: "#2563EB",
  infoBg: "#EFF6FF",
  infoLine: "#BFDBFE",
  // Chart series colour (validated: lightness band, chroma >= 0.10, >= 3:1 on white) + hover/track steps
  chart: "#2A7AA8",
  chartHover: "#1F6690",
  chartTrack: "#E4EEF5",
};

export const DARK = {
  // Three greys: onyx #0F0F0F (page), obsidian #1A1A1A (cards and dark bands), coal #2B2B2B (borders, highlights)
  ink: "#F4F4F5",
  text: "#D4D4D8",
  muted: "#A1A1AA",
  faint: "#71717A",
  line: "#2B2B2B",
  lineStrong: "#3D3D3D",
  subtle: "#0F0F0F",
  surface: "#1A1A1A",
  track: "#0F0F0F",
  brand: "#76767E",
  brandHover: "#85858D",
  brandSoft: "#2B2B2B",
  brandLine: "#3D3D3D",
  brandRing: "rgba(161, 161, 170, 0.3)",
  btn: "#000000",
  btnHover: "#1A1A1A",
  btnLine: "#6E6E76",
  night: "#1A1A1A",
  nightHover: "#2B2B2B",
  panel: "#E2E2E4", // stays light: product photos are blended onto it
  success: "#4ADE80",
  successSoft: "#14321F",
  successBg: "#0F2618",
  successLine: "#1F5132",
  warning: "#FBBF24",
  warningText: "#FCD34D",
  warningSoft: "#2A2210",
  warningLine: "#5C4A1A",
  danger: "#F87171",
  dangerSoft: "#2E1717",
  dangerHover: "#3D1D1D",
  dangerLine: "#5B2626",
  info: "#93C5FD",
  infoIcon: "#60A5FA",
  infoBg: "#132238",
  infoLine: "#1E3A5F",
  chart: "#5AA9D6",
  chartHover: "#7BBBE0",
  chartTrack: "#2B2B2B",
};

export const palette = (mode) => (mode === "dark" ? DARK : LIGHT);

export const T = Object.fromEntries(Object.keys(LIGHT).map((k) => [k, `var(--vse-${k})`]));

const vars = (p) => Object.entries(p).map(([k, v]) => `--vse-${k}: ${v};`).join(" ");
export const THEME_CSS = `
  :root { ${vars(LIGHT)} color-scheme: light; }
  :root[data-theme="dark"] { ${vars(DARK)} color-scheme: dark; }
  html, body { background: ${T.subtle}; }
`;

// Semantic colour sets for badges, callouts and stat tiles
export const TONES = {
  neutral: { bg: T.subtle, color: T.text, border: T.line, icon: T.muted },
  brand: { bg: T.brandSoft, color: T.brand, border: T.brandLine, icon: T.brand },
  success: { bg: T.successBg, color: T.success, border: T.successLine, icon: T.success },
  warning: { bg: T.warningSoft, color: T.warningText, border: T.warningLine, icon: T.warning },
  danger: { bg: T.dangerSoft, color: T.danger, border: T.dangerLine, icon: T.danger },
  info: { bg: T.infoBg, color: T.info, border: T.infoLine, icon: T.infoIcon },
};

export const cardStyle = {
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 16,
  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 16px rgba(15, 23, 42, 0.04)",
};

// Photo thumbnail button: grey border; teal border + soft ring when selected (like the site's selected chips)
export function thumbStyle(selected, size = 64) {
  return {
    flexShrink: 0,
    width: size,
    height: size,
    padding: 0,
    borderRadius: 10,
    overflow: "hidden",
    background: T.surface,
    border: `1.5px solid ${selected ? T.brand : T.line}`,
    boxShadow: selected ? `0 0 0 3px ${T.brandRing}` : "none",
    cursor: "pointer",
    transition: "border-color .15s ease, box-shadow .15s ease",
  };
}

export const eyebrowStyle = {
  margin: 0,
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: T.muted,
};

export const secondaryButton = {
  width: "100%",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  background: T.surface,
  color: T.ink,
  border: `1px solid ${T.ink}`,
  borderRadius: 12,
  padding: "12px 18px",
  fontSize: 14,
  fontWeight: 500,
  cursor: "pointer",
  textDecoration: "none",
  boxSizing: "border-box",
  transition: "background .15s ease",
};

export function primaryButton(disabled) {
  return {
    width: "100%",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    background: disabled ? T.line : T.btn,
    color: disabled ? T.muted : "#fff",
    border: disabled ? "1px solid transparent" : `1px solid ${T.btnLine}`,
    borderRadius: 12,
    padding: "14px 18px",
    fontSize: 15,
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
    textDecoration: "none",
    boxSizing: "border-box",
    transition: "background .15s ease, transform .1s ease",
    boxShadow: disabled ? "none" : "0 1px 2px rgba(15, 23, 42, 0.08), 0 4px 12px rgba(0, 0, 0, 0.2)",
  };
}
