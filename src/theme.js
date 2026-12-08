// Shared "clean & minimal" theme for the whole site.
// Every page uses this theme (the old COLORS in constants.js are unused legacy).
export const T = {
  ink: "#0F172A",
  text: "#334155",
  muted: "#64748B",
  faint: "#94A3B8",
  line: "#E2E8F0",
  lineStrong: "#CBD5E1",
  subtle: "#F8FAFC",
  surface: "#FFFFFF",
  brand: "#2F4A56",
  brandHover: "#233841",
  brandSoft: "#EEF3F5",
  brandRing: "rgba(47, 74, 86, 0.16)",
  // Sports-brand look (homepage, top bar, footer, sign-in): dark panels and the light panel behind product photos
  night: "#14232B",
  nightHover: "#1C313B",
  panel: "#EEF2F4",
  success: "#15803D",
  successSoft: "#DCFCE7",
  warning: "#B45309",
  warningSoft: "#FFFBEB",
  warningLine: "#FDE68A",
  danger: "#B91C1C",
  dangerSoft: "#FEF2F2",
  // Chart series colour (validated: lightness band, chroma >= 0.10, >= 3:1 on white) + hover/track steps
  chart: "#2A7AA8",
  chartHover: "#1F6690",
  chartTrack: "#E4EEF5",
};

// Semantic colour sets for badges, callouts and stat tiles
export const TONES = {
  neutral: { bg: T.subtle, color: T.text, border: T.line, icon: T.muted },
  brand: { bg: T.brandSoft, color: T.brand, border: "#D5E0E5", icon: T.brand },
  success: { bg: "#F0FDF4", color: T.success, border: "#BBF7D0", icon: T.success },
  warning: { bg: T.warningSoft, color: "#92400E", border: T.warningLine, icon: T.warning },
  danger: { bg: T.dangerSoft, color: T.danger, border: "#FECACA", icon: T.danger },
  info: { bg: "#EFF6FF", color: "#1D4ED8", border: "#BFDBFE", icon: "#2563EB" },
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
  color: T.text,
  border: `1px solid ${T.line}`,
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
    background: disabled ? T.line : T.brand,
    color: disabled ? T.muted : "#fff",
    border: "none",
    borderRadius: 12,
    padding: "14px 18px",
    fontSize: 15,
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
    textDecoration: "none",
    boxSizing: "border-box",
    transition: "background .15s ease, transform .1s ease",
    boxShadow: disabled ? "none" : "0 1px 2px rgba(15, 23, 42, 0.08), 0 4px 12px rgba(47, 74, 86, 0.2)",
  };
}
