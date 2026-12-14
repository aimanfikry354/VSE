// Shared UI building blocks for the "clean & minimal" theme.
// Hover/focus/animation rules for the ui-* classes live in GlobalStyles.jsx.
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { T, TONES, cardStyle, eyebrowStyle, thumbStyle } from "../theme";
import Icon from "./Icon";

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

const BUTTON_SIZES = {
  sm: { padding: "8px 14px", fontSize: 13, borderRadius: 10 },
  md: { padding: "11px 18px", fontSize: 14, borderRadius: 12 },
  lg: { padding: "14px 22px", fontSize: 15, borderRadius: 12 },
};

function variantStyle(variant, disabled) {
  if (variant === "primary") {
    return {
      background: disabled ? T.line : T.btn,
      color: disabled ? T.muted : "#fff",
      border: disabled ? "1px solid transparent" : `1px solid ${T.btnLine}`,
      boxShadow: disabled ? "none" : "0 1px 2px rgba(15, 23, 42, 0.08), 0 4px 12px rgba(0, 0, 0, 0.2)",
    };
  }
  if (variant === "danger") return { background: T.dangerSoft, color: T.danger, border: `1px solid ${T.dangerLine}` };
  if (variant === "ghost") return { background: "transparent", color: T.brand, border: "1px solid transparent" };
  if (variant === "light") return { background: "#fff", color: "#000", border: "1px solid transparent" };
  return { background: T.surface, color: T.ink, border: `1px solid ${T.ink}` };
}

// Renders a react-router <Link> when `to` is given, otherwise a <button>
export function Button({ variant = "primary", size = "md", full, to, icon, iconRight, style, className: extraClass, children, ...props }) {
  const s = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    width: full ? "100%" : "auto",
    fontWeight: variant === "secondary" ? 500 : 600,
    textDecoration: "none",
    whiteSpace: "nowrap",
    boxSizing: "border-box",
    cursor: props.disabled ? "not-allowed" : "pointer",
    transition: "background .15s ease, border-color .15s ease, color .15s ease, transform .1s ease",
    ...BUTTON_SIZES[size],
    ...variantStyle(variant, props.disabled),
    ...style,
  };
  const content = (
    <>
      {icon && <Icon name={icon} size={size === "sm" ? 15 : 17} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === "sm" ? 15 : 17} />}
    </>
  );
  const className = `ui-btn ui-btn-${variant}${extraClass ? ` ${extraClass}` : ""}`;

  if (to) {
    return (
      <Link to={to} className={className} style={s} {...props}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" className={className} style={s} {...props}>
      {content}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------

const labelStyle = {
  display: "block",
  fontSize: 13,
  fontWeight: 600,
  color: T.ink,
  marginBottom: 8,
};

const inputStyle = {
  width: "100%",
  padding: "11px 14px",
  borderRadius: 10,
  border: `1px solid ${T.lineStrong}`,
  fontSize: 14,
  color: T.ink,
  background: T.surface,
  boxSizing: "border-box",
  fontFamily: "inherit",
  transition: "border-color .15s ease, box-shadow .15s ease",
};

// A dropdown with the same look as Field. options: [{ value, label, disabled? }]
export function Select({ label, hint, options, value, onChange, style, ...selectProps }) {
  return (
    <label style={{ display: "block", ...style }}>
      {label && <span style={labelStyle}>{label}</span>}
      <select
        className="ui-input"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        {...selectProps}
        style={{ ...inputStyle, cursor: "pointer", appearance: "auto" }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && <span style={{ display: "block", fontSize: 12, color: T.muted, marginTop: 6 }}>{hint}</span>}
    </label>
  );
}

// Password fields get a show/hide button on the right
export function Field({ label, icon, hint, multiline, style, inputStyle: inputOverride, ...inputProps }) {
  const Tag = multiline ? "textarea" : "input";
  const showIcon = icon && !multiline;
  const isPassword = inputProps.type === "password" && !multiline;
  const [visible, setVisible] = useState(false);
  return (
    <label style={{ display: "block", ...style }}>
      {label && <span style={labelStyle}>{label}</span>}
      <div style={{ position: "relative" }}>
        {showIcon && (
          <span
            style={{
              position: "absolute",
              left: 12,
              top: "50%",
              transform: "translateY(-50%)",
              color: T.faint,
              display: "flex",
              pointerEvents: "none",
            }}
          >
            <Icon name={icon} size={18} />
          </span>
        )}
        <Tag
          className="ui-input"
          {...inputProps}
          type={isPassword && visible ? "text" : inputProps.type}
          style={{
            ...inputStyle,
            paddingLeft: showIcon ? 40 : 14,
            ...(isPassword ? { paddingRight: 44 } : {}),
            ...(multiline ? { resize: "vertical", lineHeight: 1.5 } : {}),
            ...inputOverride,
          }}
        />
        {isPassword && (
          <button
            type="button"
            className="ui-pw-toggle"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            title={visible ? "Hide password" : "Show password"}
            style={{
              position: "absolute",
              right: 6,
              top: "50%",
              transform: "translateY(-50%)",
              width: 34,
              height: 34,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "none",
              borderRadius: 8,
              background: "transparent",
              color: T.muted,
              cursor: "pointer",
            }}
          >
            <Icon name={visible ? "eyeOff" : "eye"} size={18} />
          </button>
        )}
      </div>
      {hint && <span style={{ display: "block", fontSize: 12, color: T.muted, marginTop: 6 }}>{hint}</span>}
    </label>
  );
}

export function Chip({ selected, onClick, disabled, children }) {
  return (
    <button
      type="button"
      className="ui-chip"
      aria-pressed={selected}
      onClick={onClick}
      disabled={disabled}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "8px 14px",
        borderRadius: 999,
        border: `1.5px solid ${selected ? T.brand : T.line}`,
        background: selected ? T.brand : disabled ? T.subtle : T.surface,
        color: selected ? "#fff" : disabled ? T.faint : T.text,
        fontSize: 13,
        fontWeight: selected ? 600 : 500,
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all .12s ease",
      }}
    >
      {selected && <Icon name="check" size={14} strokeWidth={2.5} />}
      {children}
    </button>
  );
}

// Segmented pill switcher. `tabs` items: "Label" or { id, label, icon, count }
export function Tabs({ tabs, active, onChange, full }) {
  return (
    <div
      role="tablist"
      style={{
        display: full ? "flex" : "inline-flex",
        gap: 4,
        padding: 4,
        maxWidth: "100%",
        overflowX: "auto",
        background: T.track,
        border: `1px solid ${T.line}`,
        borderRadius: 12,
        boxSizing: "border-box",
      }}
    >
      {tabs.map((t) => {
        const tab = typeof t === "string" ? { id: t, label: t } : t;
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className="ui-tab"
            onClick={() => onChange(tab.id)}
            style={{
              flex: full ? 1 : "0 0 auto",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "8px 14px",
              borderRadius: 9,
              border: "none",
              background: selected ? T.surface : "transparent",
              color: selected ? T.ink : T.muted,
              fontSize: 14,
              fontWeight: selected ? 600 : 500,
              cursor: "pointer",
              whiteSpace: "nowrap",
              boxShadow: selected ? "0 1px 2px rgba(15, 23, 42, 0.08), 0 1px 1px rgba(15, 23, 42, 0.04)" : "none",
              transition: "background .15s ease, color .15s ease",
            }}
          >
            {tab.icon && <Icon name={tab.icon} size={16} />}
            {tab.label}
            {tab.count != null && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "1px 7px",
                  borderRadius: 999,
                  background: selected ? T.brandSoft : T.line,
                  color: selected ? T.brand : T.muted,
                }}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// Numbered progress steps. Steps before `current` show a check; on phones only the
// active step keeps its label (see .ui-step-label in GlobalStyles).
export function Stepper({ steps, current }) {
  return (
    <ol style={{ display: "flex", alignItems: "center", listStyle: "none", padding: 0, margin: 0 }}>
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        const isLast = i === steps.length - 1;
        return (
          <li
            key={label}
            aria-current={active ? "step" : undefined}
            style={{ display: "flex", alignItems: "center", flex: isLast ? "0 0 auto" : 1, minWidth: 0 }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  background: done ? T.brand : T.surface,
                  color: done ? "#fff" : active ? T.brand : T.faint,
                  border: `2px solid ${done || active ? T.brand : T.line}`,
                  boxShadow: active ? `0 0 0 4px ${T.brandRing}` : "none",
                  transition: "all .2s ease",
                }}
              >
                {done ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}
              </span>
              <span
                className="ui-step-label"
                data-active={active}
                style={{
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  color: active ? T.ink : done ? T.text : T.faint,
                  whiteSpace: "nowrap",
                }}
              >
                {label}
              </span>
            </div>
            {!isLast && (
              <span
                style={{
                  flex: 1,
                  height: 2,
                  minWidth: 12,
                  margin: "0 12px",
                  borderRadius: 2,
                  background: done ? T.brand : T.line,
                  transition: "background .2s ease",
                }}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

// The shop's logo (public/logo.png, black on transparent) painted in any colour, so it works on light and dark
export function LogoMark({ height = 40, color = T.ink }) {
  const mask = "url(/logo.png) center / contain no-repeat";
  return (
    <span
      role="img"
      aria-label="VSE"
      style={{ display: "block", height, width: Math.round((height * 294) / 256), flexShrink: 0, background: color, mask, WebkitMask: mask }}
    />
  );
}

export function Logo({ light, showName = true }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <LogoMark height={42} color={light ? "#fff" : T.ink} />
      {showName && (
        <span className="ui-logo-name" style={{ fontWeight: 700, fontSize: 16, color: light ? "#fff" : T.ink, letterSpacing: "-0.01em" }}>
          VSE Sport Centre
        </span>
      )}
    </span>
  );
}

// A person's profile photo, or the first letter of their name on a coloured circle
export function Avatar({ user, size = 40, color = T.brand }) {
  const initial = (user?.name || "?").trim().charAt(0).toUpperCase();
  const box = { width: size, height: size, borderRadius: "50%", flexShrink: 0, display: "block" };
  if (user?.avatar) return <img src={user.avatar} alt="" style={{ ...box, objectFit: "cover", background: T.subtle }} />;
  return (
    <span
      aria-hidden="true"
      style={{ ...box, display: "flex", alignItems: "center", justifyContent: "center", background: color, color: "#fff", fontWeight: 700, fontSize: Math.round(size * 0.42) }}
    >
      {initial}
    </span>
  );
}

export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <header
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-end",
        gap: "1rem",
        flexWrap: "wrap",
        marginBottom: "1.75rem",
      }}
    >
      <div style={{ minWidth: 0 }}>
        {eyebrow && <p style={{ ...eyebrowStyle, color: T.brand }}>{eyebrow}</p>}
        <h1 style={{ fontSize: 30, fontWeight: 700, color: T.ink, margin: "6px 0 6px", letterSpacing: "-0.02em" }}>
          {title}
        </h1>
        {subtitle && <p style={{ color: T.muted, fontSize: 15, margin: 0 }}>{subtitle}</p>}
      </div>
      {actions && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>{actions}</div>}
    </header>
  );
}

export function Card({ padding = "1.5rem", style, children, ...props }) {
  return (
    <div style={{ ...cardStyle, padding, ...style }} {...props}>
      {children}
    </div>
  );
}

export function IconBadge({ icon, size = 40, solid, light, tone }) {
  const t = tone ? TONES[tone] : null;
  let background = T.brandSoft;
  let color = T.brand;
  if (solid) { background = T.brand; color = "#fff"; }
  if (light) { background = "rgba(255, 255, 255, 0.14)"; color = "#fff"; }
  if (t) { background = t.bg; color = t.icon; }
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: size >= 48 ? 14 : 10,
        flexShrink: 0,
        background,
        color,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} />
    </span>
  );
}

export function Badge({ tone = "neutral", icon, children }) {
  const t = TONES[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "3px 10px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: "nowrap",
        background: t.bg,
        color: t.color,
        border: `1px solid ${t.border}`,
      }}
    >
      {icon && <Icon name={icon} size={13} strokeWidth={2.25} />}
      {children}
    </span>
  );
}

export function Callout({ tone = "neutral", icon, title, children }) {
  const t = TONES[tone];
  return (
    <div
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        background: t.bg,
        border: `1px solid ${t.border}`,
        borderRadius: 10,
        padding: "10px 12px",
        fontSize: 13,
        lineHeight: 1.5,
        color: t.color,
      }}
    >
      {icon && <Icon name={icon} size={17} style={{ color: t.icon, marginTop: 1 }} />}
      <div style={{ minWidth: 0 }}>
        {title && <p style={{ margin: "0 0 2px", fontWeight: 600 }}>{title}</p>}
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, text, action }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "3rem 1rem" }}>
      <IconBadge icon={icon} size={56} />
      {title && <p style={{ fontSize: 16, fontWeight: 600, color: T.ink, margin: "1rem 0 4px" }}>{title}</p>}
      {text && <p style={{ fontSize: 14, color: T.muted, margin: title ? 0 : "1rem 0 0", maxWidth: 320 }}>{text}</p>}
      {action && <div style={{ marginTop: "1.25rem" }}>{action}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Overlays
// ---------------------------------------------------------------------------

function useEscape(onClose) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}

function CloseButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close"
      className="ui-btn ui-btn-secondary"
      style={{
        width: 34,
        height: 34,
        borderRadius: 10,
        border: `1px solid ${T.line}`,
        background: T.surface,
        color: T.muted,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Icon name="x" size={16} />
    </button>
  );
}

// Pop-ups are drawn straight onto <body>, outside the page. Otherwise a parent with an animation or
// transform (e.g. the .ui-fade section transitions) would trap them: the backdrop would only cover that
// section and the dialog could slide under the sticky navigation bar.
// The wrapper re-applies the site font and the ui-root focus styles, which <body> doesn't have.
function Overlay({ children }) {
  return createPortal(
    <div className="ui-root" style={{ fontFamily: "system-ui, -apple-system, sans-serif", color: T.text }}>
      {children}
    </div>,
    document.body
  );
}

const backdropStyle = {
  position: "fixed",
  inset: 0,
  background: "rgba(15, 23, 42, 0.5)",
  backdropFilter: "blur(2px)",
  zIndex: 999,
};

export function Modal({ onClose, maxWidth = 460, children }) {
  useEscape(onClose);
  return (
    <Overlay>
      <div
        className="ui-backdrop"
        onClick={onClose}
        style={{ ...backdropStyle, display: "flex", alignItems: "center", justifyContent: "center", padding: "1.5rem 1rem" }}
      >
        <div
          role="dialog"
          aria-modal="true"
          className="ui-pop-in"
          onClick={(e) => e.stopPropagation()}
          style={{
            ...cardStyle,
            position: "relative",
            padding: "1.75rem",
            width: "100%",
            maxWidth,
            maxHeight: "calc(100vh - 3rem)",
            overflowY: "auto",
            boxSizing: "border-box",
            boxShadow: "0 24px 64px rgba(15, 23, 42, 0.24)",
          }}
        >
          <div style={{ position: "absolute", top: 14, right: 14 }}>
            <CloseButton onClick={onClose} />
          </div>
          {children}
        </div>
      </div>
    </Overlay>
  );
}

export function Drawer({ onClose, title, subtitle, footer, children }) {
  useEscape(onClose);
  return (
    <Overlay>
      <div className="ui-backdrop" onClick={onClose} style={backdropStyle}>
        <aside
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="ui-drawer"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            width: "min(420px, 100vw)",
            background: T.surface,
            boxShadow: "-12px 0 40px rgba(15, 23, 42, 0.18)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 12,
              padding: "1.25rem 1.5rem",
              borderBottom: `1px solid ${T.line}`,
            }}
          >
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: T.ink, margin: 0 }}>{title}</h2>
              {subtitle && <p style={{ fontSize: 13, color: T.muted, margin: "2px 0 0" }}>{subtitle}</p>}
            </div>
            <CloseButton onClick={onClose} />
          </div>
          <div style={{ flex: 1, overflowY: "auto", padding: "1rem 1.5rem" }}>{children}</div>
          {footer && (
            <div style={{ padding: "1.25rem 1.5rem", borderTop: `1px solid ${T.line}`, background: T.subtle }}>{footer}</div>
          )}
        </aside>
      </div>
    </Overlay>
  );
}

// Photo viewer in the site's pop-up style: a large white card over the dimmed page, with the product name,
// a "2 / 5" badge and the usual close button. Arrows / ← → keys / thumbnails switch photo; click the photo
// (or + / −) to zoom in, move the mouse to look around; Esc, × or the backdrop closes it.
// `index` / `onIndex` are controlled so the page keeps showing the same photo afterwards.
const ZOOM_STEPS = [1, 1.5, 2, 3];

export function Lightbox({ images, index, onIndex, alt = "", eyebrow, onClose }) {
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState({ x: 50, y: 50 }); // % of the photo the zoom centres on
  const [failed, setFailed] = useState(null);
  const count = images.length;
  const src = images[index];
  const broken = failed === src;
  useEscape(onClose);

  const show = useCallback(
    (i) => {
      setZoom(1);
      setOrigin({ x: 50, y: 50 });
      onIndex(i);
    },
    [onIndex]
  );

  useEffect(() => {
    function onKey(e) {
      if (count < 2) return;
      if (e.key === "ArrowLeft") show((index - 1 + count) % count);
      if (e.key === "ArrowRight") show((index + 1) % count);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, index, show]);

  // The page behind doesn't scroll while the viewer is open
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  function pointer(e) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  }

  function step(dir) {
    const i = ZOOM_STEPS.indexOf(zoom);
    setZoom(ZOOM_STEPS[Math.min(Math.max(i + dir, 0), ZOOM_STEPS.length - 1)]);
  }

  const maxZoom = ZOOM_STEPS[ZOOM_STEPS.length - 1];

  return (
    <Overlay>
      <div className="ui-backdrop" onClick={onClose} style={{ ...backdropStyle, display: "flex", alignItems: "center", justifyContent: "center", padding: "1.5rem 1rem" }}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${alt} photos`}
          className="ui-pop-in ui-lightbox"
          onClick={(e) => e.stopPropagation()}
          style={{
            ...cardStyle,
            width: "100%",
            maxWidth: 1000,
            height: "100%",
            maxHeight: 820,
            padding: "1.25rem",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            gap: 14,
            boxShadow: "0 24px 64px rgba(15, 23, 42, 0.24)",
          }}
        >
          {/* Header: brand + name, photo count, close */}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              {eyebrow && <p style={{ ...eyebrowStyle, color: T.brand }}>{eyebrow}</p>}
              <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 700, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{alt}</h2>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
              {count > 1 && (
                <Badge>
                  {index + 1} / {count}
                </Badge>
              )}
              <CloseButton onClick={onClose} />
            </div>
          </div>

          {/* Photo on the light grey panel */}
          <div style={{ position: "relative", flex: 1, minHeight: 0, background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, overflow: "hidden" }}>
            <div
              onClick={(e) => {
                if (broken) return;
                if (zoom > 1) setZoom(1);
                else {
                  setOrigin(pointer(e));
                  setZoom(2);
                }
              }}
              onMouseMove={(e) => zoom > 1 && setOrigin(pointer(e))}
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: broken ? "default" : zoom > 1 ? "zoom-out" : "zoom-in",
              }}
            >
              {broken ? (
                <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, color: T.muted, fontSize: 14 }}>
                  <Icon name="camera" size={28} />
                  This photo isn&apos;t available.
                </span>
              ) : (
                <img
                  key={src}
                  src={src}
                  alt={`${alt} — photo ${index + 1}`}
                  onError={() => setFailed(src)}
                  draggable={false}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    padding: "4%",
                    boxSizing: "border-box",
                    mixBlendMode: "multiply", // white photo backgrounds blend into the grey panel
                    transform: `scale(${zoom})`,
                    transformOrigin: `${origin.x}% ${origin.y}%`,
                    transition: "transform .2s ease",
                    userSelect: "none",
                  }}
                />
              )}
            </div>
            {count > 1 && (
              <>
                <LightboxArrow dir="left" onClick={() => show((index - 1 + count) % count)} />
                <LightboxArrow dir="right" onClick={() => show((index + 1) % count)} />
              </>
            )}
          </div>

          {/* Zoom controls */}
          {!broken && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => step(-1)} disabled={zoom === 1} aria-label="Zoom out" style={zoomButton(zoom === 1)}>
                <Icon name="minus" size={16} />
              </button>
              <button
                type="button"
                className="ui-btn ui-btn-secondary"
                onClick={() => setZoom(1)}
                aria-label="Reset zoom"
                style={{ ...zoomButton(false), width: "auto", minWidth: 64, padding: "0 12px", fontSize: 13, fontWeight: 600 }}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => step(1)} disabled={zoom === maxZoom} aria-label="Zoom in" style={zoomButton(zoom === maxZoom)}>
                <Icon name="plus" size={16} />
              </button>
            </div>
          )}

          {/* Thumbnails */}
          {count > 1 && (
            <div style={{ display: "flex", gap: 8, overflowX: "auto", padding: 4, margin: -4, justifyContent: "safe center" }}>
              {images.map((img, i) => (
                <button key={img + i} type="button" onClick={() => show(i)} aria-label={`Photo ${i + 1}`} aria-current={i === index} className="ui-thumb" style={thumbStyle(i === index, 60)}>
                  <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", padding: 4, boxSizing: "border-box", display: "block" }} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}

function LightboxArrow({ dir, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir === "left" ? "Previous photo" : "Next photo"}
      className="ui-lightbox-arrow"
      style={{
        position: "absolute",
        top: "50%",
        [dir === "left" ? "left" : "right"]: 12,
        transform: "translateY(-50%)",
        width: 42,
        height: 42,
        borderRadius: 999,
        border: `1px solid ${T.line}`,
        background: T.surface,
        color: T.text,
        boxShadow: "0 2px 8px rgba(15, 23, 42, 0.12)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        padding: 0,
      }}
    >
      <Icon name={dir === "left" ? "chevronLeft" : "chevronRight"} size={20} />
    </button>
  );
}

const zoomButton = (disabled) => ({
  width: 36,
  height: 36,
  borderRadius: 10,
  border: `1px solid ${T.line}`,
  background: T.surface,
  color: disabled ? T.faint : T.text,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: disabled ? "not-allowed" : "pointer",
  padding: 0,
});
