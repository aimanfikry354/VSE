// Edit a profile background picture before it is saved: drag to choose the part that shows, zoom, make it
// darker or lighter. The frame has the same shape as the profile header (`aspect` = width / height), with the
// header's dark shading on top, so what you see is what the header shows. Saving draws the frame onto a
// canvas (OUTPUT_WIDTH wide, JPEG) and hands the file to onSave(file) → POST /api/auth/me/cover.
import { useEffect, useRef, useState } from "react";
import { T } from "../theme";
import Icon from "./Icon";
import { Button, Callout, Modal } from "./ui";

const OUTPUT_WIDTH = 1800;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;
const MOVE_STEP = 0.02; // arrow keys move the picture by 2 % of its size
const HEADER_SHADE = "linear-gradient(90deg, rgba(9,16,20,0.82) 0%, rgba(9,16,20,0.45) 60%, rgba(9,16,20,0.25) 100%)";
const START = { zoom: 1, cx: 0.5, cy: 0.5, light: 0 };

// Where the picture sits in a W × H frame. cx / cy: the point of the picture (0–1) at the frame's centre,
// kept inside the limits so the picture always covers the whole frame.
function layout(frame, img, view) {
  const scale = Math.max(frame.w / img.w, frame.h / img.h) * view.zoom;
  const w = img.w * scale;
  const h = img.h * scale;
  const cx = Math.min(Math.max(view.cx, frame.w / (2 * w)), 1 - frame.w / (2 * w));
  const cy = Math.min(Math.max(view.cy, frame.h / (2 * h)), 1 - frame.h / (2 * h));
  return { x: frame.w / 2 - cx * w, y: frame.h / 2 - cy * h, w, h, cx, cy };
}

// Darker (black) or lighter (white) wash, light from -40 to 40
const wash = (light) => (light < 0 ? `rgba(0,0,0,${-light / 100})` : `rgba(255,255,255,${light / 100})`);

export default function CoverEditor({ src, aspect, onSave, onClose }) {
  const frameRef = useRef(null);
  const imgRef = useRef(null);
  const drag = useRef(null);
  const [frameW, setFrameW] = useState(0);
  const [img, setImg] = useState(null); // { w, h } once loaded
  const [view, setView] = useState(START);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Follow the frame's width (the window can be resized while editing)
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setFrameW(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const frame = { w: frameW, h: frameW / aspect };
  const pos = img && frameW ? layout(frame, img, view) : null;

  // Keep cx / cy inside the limits after a zoom or move, so zooming out never leaves an empty edge
  const update = (next) => setView((v) => {
    const n = { ...v, ...(typeof next === "function" ? next(v) : next) };
    if (!img || !frameW) return n;
    const p = layout(frame, img, n);
    return { ...n, cx: p.cx, cy: p.cy };
  });
  const zoomBy = (d) => update((v) => ({ zoom: Math.min(MAX_ZOOM, Math.max(1, +(v.zoom + d).toFixed(2))) }));

  function onPointerDown(e) {
    if (!pos) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, cx: pos.cx, cy: pos.cy, w: pos.w, h: pos.h };
  }
  function onPointerMove(e) {
    const d = drag.current;
    if (!d) return;
    update({ cx: d.cx - (e.clientX - d.x) / d.w, cy: d.cy - (e.clientY - d.y) / d.h });
  }
  const endDrag = () => (drag.current = null);

  function onKeyDown(e) {
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      // The arrow moves the picture, so the visible point goes the other way
      update((v) => ({ cx: v.cx - dx * MOVE_STEP, cy: v.cy - dy * MOVE_STEP }));
    } else if (e.key === "+" || e.key === "=") zoomBy(ZOOM_STEP);
    else if (e.key === "-") zoomBy(-ZOOM_STEP);
  }

  async function save() {
    if (!pos) return;
    setError("");
    setBusy(true);
    try {
      const f = OUTPUT_WIDTH / frame.w;
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_WIDTH;
      canvas.height = Math.round(OUTPUT_WIDTH / aspect);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(imgRef.current, pos.x * f, pos.y * f, pos.w * f, pos.h * f);
      if (view.light) {
        ctx.fillStyle = wash(view.light);
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
      if (!blob) throw new Error("This picture couldn't be prepared. Try another one.");
      await onSave(new File([blob], "cover.jpg", { type: "image/jpeg" }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal onClose={busy ? () => {} : onClose} maxWidth={860}>
      <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: T.brand }}>Profile</p>
      <h2 style={{ margin: "6px 0 4px", fontSize: 22, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.02em", color: T.ink }}>Edit background</h2>
      <p style={{ margin: "0 0 1rem", fontSize: 14, color: T.muted }}>Drag the picture to choose the part that shows. Zoom in and make it darker or lighter.</p>

      {error && (
        <div style={{ marginBottom: 12 }}>
          <Callout tone="danger" icon="alert">
            {error}
          </Callout>
        </div>
      )}

      <div
        ref={frameRef}
        className="cv-frame"
        tabIndex={0}
        role="img"
        aria-label="Background picture preview. Drag, or use the arrow keys to move it and + or − to zoom."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: String(aspect),
          overflow: "hidden",
          borderRadius: 2,
          background: T.night,
          cursor: pos ? "grab" : "progress",
          touchAction: "none",
          userSelect: "none",
        }}
      >
        <img
          ref={imgRef}
          src={src}
          alt=""
          draggable={false}
          onLoad={(e) => setImg({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={() => setError("This picture couldn't be opened. Choose a JPG, PNG or WebP picture.")}
          style={pos ? { position: "absolute", left: pos.x, top: pos.y, width: pos.w, height: pos.h, maxWidth: "none" } : { position: "absolute", opacity: 0, width: 1 }}
        />
        {view.light !== 0 && <div style={{ position: "absolute", inset: 0, background: wash(view.light), pointerEvents: "none" }} />}
        {/* The header's own shading and a hint of where the photo and name sit */}
        <div style={{ position: "absolute", inset: 0, background: HEADER_SHADE, pointerEvents: "none" }} />
        <div style={{ position: "absolute", left: "6%", bottom: "14%", display: "flex", alignItems: "center", gap: 10, pointerEvents: "none", opacity: 0.85 }}>
          <span style={{ width: 34, height: 34, borderRadius: "50%", background: "rgba(255,255,255,0.35)", boxShadow: "0 0 0 2px rgba(255,255,255,0.35)" }} />
          <span style={{ display: "grid", gap: 5 }}>
            <span style={{ width: 90, height: 9, borderRadius: 2, background: "rgba(255,255,255,0.75)" }} />
            <span style={{ width: 60, height: 6, borderRadius: 2, background: "rgba(255,255,255,0.45)" }} />
          </span>
        </div>
        {pos && (
          <span style={{ position: "absolute", top: 10, right: 10, display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 9px", borderRadius: 2, background: "rgba(9,16,20,0.6)", color: "#fff", fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", pointerEvents: "none" }}>
            <Icon name="hand" size={13} /> Drag to move
          </span>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "0.75rem 1.5rem", marginTop: "1.1rem" }}>
        <Slider label="Zoom" value={view.zoom} min={1} max={MAX_ZOOM} step={0.01} text={`${Math.round(view.zoom * 100)}%`} disabled={!pos} onChange={(z) => update({ zoom: z })}>
          <StepButton icon="minus" label="Zoom out" disabled={!pos || view.zoom <= 1} onClick={() => zoomBy(-ZOOM_STEP)} />
          <StepButton icon="plus" label="Zoom in" disabled={!pos || view.zoom >= MAX_ZOOM} onClick={() => zoomBy(ZOOM_STEP)} />
        </Slider>
        <Slider
          label="Brightness"
          value={view.light}
          min={-40}
          max={40}
          step={1}
          text={view.light === 0 ? "Normal" : view.light < 0 ? `Darker ${-view.light}%` : `Lighter ${view.light}%`}
          disabled={!pos}
          onChange={(l) => update({ light: l })}
        />
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: "1.4rem" }}>
        <Button icon="check" onClick={save} disabled={!pos || busy} style={squareButton}>
          {busy ? "Saving…" : "Save background"}
        </Button>
        <Button variant="secondary" onClick={onClose} disabled={busy} style={squareButton}>
          Cancel
        </Button>
        <button type="button" className="cv-reset" onClick={() => setView(START)} disabled={!pos || busy} style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, padding: 0, border: "none", background: "none", color: T.brand, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          <Icon name="refresh" size={15} /> Reset
        </button>
      </div>

      <style>{`.cv-frame:focus-visible { outline: 3px solid ${T.brand}; outline-offset: 2px; }
.cv-frame:active { cursor: grabbing !important; }
.cv-reset:hover:not(:disabled) { text-decoration: underline; }
.cv-range { accent-color: ${T.brand}; }`}</style>
    </Modal>
  );
}

function Slider({ label, value, min, max, step, text, disabled, onChange, children }) {
  return (
    <label style={{ display: "grid", gap: 6 }}>
      <span style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: T.muted }}>
        {label}
        <span style={{ letterSpacing: 0, textTransform: "none", color: T.ink }}>{text}</span>
      </span>
      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {children?.[0]}
        <input className="cv-range" type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} style={{ flex: 1, minWidth: 0 }} />
        {children?.[1]}
      </span>
    </label>
  );
}

function StepButton({ icon, label, disabled, onClick }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      style={{ width: 32, height: 32, flexShrink: 0, display: "grid", placeItems: "center", border: `1.5px solid ${T.line}`, borderRadius: 2, background: T.surface, color: T.ink, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.45 : 1 }}
    >
      <Icon name={icon} size={15} />
    </button>
  );
}

const squareButton = { borderRadius: 2, fontSize: 12.5, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" };
