// Light / dark mode controls (themeMode.js): an icon button for the top bar and a Light / Dark switch for the profile.
import { T } from "../theme";
import { useThemeMode } from "../themeMode";
import Icon from "./Icon";

export default function ThemeToggle({ style }) {
  const [mode, setMode] = useThemeMode();
  const dark = mode === "dark";
  return (
    <button
      type="button"
      className="ui-btn ui-btn-secondary"
      onClick={() => setMode(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      style={{
        width: 42,
        height: 42,
        borderRadius: 2,
        border: "1px solid transparent",
        background: "transparent",
        color: T.ink,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        ...style,
      }}
    >
      <Icon name={dark ? "sun" : "moon"} size={19} />
    </button>
  );
}

// Two square options, the chosen one filled
export function ThemeSwitch() {
  const [mode, setMode] = useThemeMode();
  return (
    <div role="radiogroup" aria-label="Appearance" style={{ display: "inline-flex", border: `1px solid ${T.lineStrong}`, borderRadius: 2, overflow: "hidden" }}>
      {[
        { id: "light", label: "Light", icon: "sun" },
        { id: "dark", label: "Dark", icon: "moon" },
      ].map((o) => {
        const on = mode === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            className="ui-theme-option"
            onClick={() => setMode(o.id)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              minHeight: 40,
              padding: "0 16px",
              border: "none",
              background: on ? T.night : "transparent",
              color: on ? "#fff" : T.text,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              cursor: "pointer",
            }}
          >
            <Icon name={o.icon} size={16} />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
