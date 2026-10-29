// Shared admin building blocks: stat tiles, charts, status badges and table cells.
import { useEffect, useRef, useState } from "react";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, EmptyState, IconBadge } from "../components/ui";
import { rm, rmCompact } from "./format";

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export function SectionHeader({ title, subtitle, actions }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: "1.25rem" }}>
      <div style={{ minWidth: 0 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: T.ink, margin: 0, letterSpacing: "-0.01em" }}>{title}</h1>
        {subtitle && <p style={{ fontSize: 14, color: T.muted, margin: "4px 0 0" }}>{subtitle}</p>}
      </div>
      {actions && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>{actions}</div>}
    </div>
  );
}

export function Panel({ title, subtitle, action, padding = "1.25rem", children, style }) {
  return (
    <section style={{ ...cardStyle, padding, minWidth: 0, ...style }}>
      {(title || action) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: "1rem" }}>
          <div>
            {title && <h2 style={{ fontSize: 16, fontWeight: 700, color: T.ink, margin: 0 }}>{title}</h2>}
            {subtitle && <p style={{ fontSize: 13, color: T.muted, margin: "2px 0 0" }}>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

// Placeholder for sections whose data is connected to MySQL in a later step
export function NotConnectedYet({ title, subtitle, icon, step, what }) {
  return (
    <>
      <SectionHeader title={title} subtitle={subtitle} />
      <div style={{ ...cardStyle }}>
        <EmptyState icon={icon} title={`Connected in step ${step}`} text={`${what} will be saved in the database and appear here once step ${step} is built.`} />
      </div>
    </>
  );
}

export function ExportButton({ onClick, label = "Export CSV" }) {
  return (
    <Button variant="secondary" size="sm" icon="upload" onClick={onClick}>
      {label}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Stat tile: label · value · delta vs previous period
// ---------------------------------------------------------------------------

export function StatTile({ label, value, delta, upIsGood = true, sub, icon, tone }) {
  const hasDelta = delta !== null && delta !== undefined && Number.isFinite(delta);
  const good = hasDelta && (delta >= 0) === upIsGood;
  return (
    <div style={{ ...cardStyle, padding: "1.1rem 1.25rem", display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 13, color: T.muted, fontWeight: 500 }}>{label}</span>
        {icon && <IconBadge icon={icon} size={30} tone={tone} />}
      </div>
      <span style={{ fontSize: 26, fontWeight: 700, color: T.ink, letterSpacing: "-0.01em" }}>{value}</span>
      <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.muted, minHeight: 18 }}>
        {hasDelta && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 2, fontWeight: 600, color: good ? T.success : T.danger }}>
            <span aria-hidden="true">{delta >= 0 ? "▲" : "▼"}</span>
            {Math.abs(delta).toFixed(0)}%
          </span>
        )}
        {sub}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------

// Rounds the axis maximum up to a clean number so ticks read 0 / 500 / 1K / 1.5K…
function niceMax(value, ticks = 4) {
  if (value <= 0) return ticks;
  const raw = value / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw);
  return step * ticks;
}

function roundedTopBar(x, y, w, h, r = 4) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

function useWidth(initial) {
  const ref = useRef(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

// Single-series column chart (e.g. revenue per day). data: [{ label, short, value }]
// Hover/focus a column for its value; the max column is labelled; "Table" shows every value.
export function ColumnChart({ data, height = 230, format = rm, axisFormat = rmCompact, valueLabel = "Revenue" }) {
  const [ref, width] = useWidth(720);
  const [hover, setHover] = useState(null);
  const [showTable, setShowTable] = useState(false);

  const pad = { top: 24, right: 8, bottom: 26, left: 58 };
  const plotW = Math.max(100, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  const slot = plotW / data.length;
  const barW = Math.max(2, Math.min(24, slot - 2));
  const y = (v) => pad.top + plotH - (v / max) * plotH;
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const labelEvery = Math.ceil(data.length / Math.max(2, Math.floor(plotW / 70)));
  const hovered = hover !== null ? data[hover] : null;

  return (
    <div>
      <div ref={ref} style={{ position: "relative", width: "100%" }}>
        <svg width={width} height={height} role="img" aria-label={`${valueLabel} column chart`} style={{ display: "block", overflow: "visible" }}>
          {/* Gridlines + y-axis */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={pad.left + plotW} y1={y(t)} y2={y(t)} stroke={T.line} strokeWidth="1" />
              <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill={T.muted} style={{ fontVariantNumeric: "tabular-nums" }}>
                {axisFormat(t)}
              </text>
            </g>
          ))}

          {data.map((d, i) => {
            const x = pad.left + i * slot + (slot - barW) / 2;
            const h = (d.value / max) * plotH;
            const active = hover === i;
            return (
              <g
                key={d.label}
                tabIndex={0}
                role="button"
                aria-label={`${d.label}: ${format(d.value)}`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                style={{ outline: "none", cursor: "default" }}
              >
                {/* Hit area: the whole slot, not just the painted bar */}
                <rect x={pad.left + i * slot} y={pad.top} width={slot} height={plotH} fill={active ? T.subtle : "transparent"} />
                {h > 0 && <path d={roundedTopBar(x, y(d.value), barW, h)} fill={active ? T.chartHover : T.chart} />}
                {i === peak && d.value > 0 && (
                  <text x={x + barW / 2} y={y(d.value) - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill={T.ink}>
                    {axisFormat(d.value)}
                  </text>
                )}
                {i % labelEvery === 0 && (
                  <text x={x + barW / 2} y={height - 8} textAnchor="middle" fontSize="11" fill={T.muted}>
                    {d.short ?? d.label}
                  </text>
                )}
              </g>
            );
          })}
          <line x1={pad.left} x2={pad.left + plotW} y1={pad.top + plotH} y2={pad.top + plotH} stroke={T.lineStrong} strokeWidth="1" />
        </svg>

        {hovered && (
          <div
            role="status"
            style={{
              position: "absolute",
              left: Math.min(Math.max(pad.left + hover * slot + slot / 2, 70), width - 70),
              top: Math.max(0, y(hovered.value) - 58),
              transform: "translateX(-50%)",
              pointerEvents: "none",
              background: T.ink,
              color: "#fff",
              borderRadius: 8,
              padding: "6px 10px",
              fontSize: 12,
              whiteSpace: "nowrap",
              boxShadow: "0 6px 16px rgba(15, 23, 42, 0.2)",
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 700 }}>{format(hovered.value)}</div>
            <div style={{ color: "rgba(255,255,255,0.75)" }}>
              {hovered.label}
              {hovered.sub ? ` · ${hovered.sub}` : ""}
            </div>
          </div>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
        <Button variant="ghost" size="sm" onClick={() => setShowTable((v) => !v)}>
          {showTable ? "Hide table" : "Show as table"}
        </Button>
      </div>
      {showTable && (
        <div style={{ maxHeight: 220, overflowY: "auto", border: `1px solid ${T.line}`, borderRadius: 10, marginTop: 6 }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th align="right">{valueLabel}</Th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.label}>
                  <Td>{d.label}</Td>
                  <Td align="right" num>{format(d.value)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// Ranked horizontal bars with the value at the tip. items: [{ key, label, value, sub }]
export function BarList({ items, format = rm, empty = "No data for this period." }) {
  if (items.length === 0) return <p style={{ fontSize: 14, color: T.muted, margin: 0 }}>{empty}</p>;
  const max = Math.max(...items.map((i) => i.value)) || 1;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {items.map((item) => (
        <div key={item.key ?? item.label} title={`${typeof item.label === "string" ? item.label : ""} ${format(item.value)}`}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginBottom: 5 }}>
            <span style={{ fontSize: 13, color: T.ink, minWidth: 0 }}>
              {item.label}
              {item.sub && <span style={{ color: T.muted }}> · {item.sub}</span>}
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{format(item.value)}</span>
          </div>
          <div style={{ height: 8, background: T.chartTrack, borderRadius: 4 }}>
            <div style={{ width: `${Math.max(2, (item.value / max) * 100)}%`, height: "100%", background: T.chart, borderRadius: 4 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Status badges (status colours always come with an icon + label)
// ---------------------------------------------------------------------------

const ORDER_TONE = {
  Paid: ["info", "wallet"],
  Packed: ["brand", "package"],
  Shipped: ["brand", "arrowRight"],
  "Ready for pickup": ["brand", "bag"],
  Completed: ["success", "check"],
  Cancelled: ["neutral", "x"],
  Refunded: ["warning", "refresh"],
  "Payment failed": ["danger", "alert"],
};

export function OrderStatus({ status }) {
  const [tone, icon] = ORDER_TONE[status] || ["neutral", null];
  return <Badge tone={tone} icon={icon}>{status}</Badge>;
}

const COMPLAINT_TONE = { Open: ["danger", "alert"], "In progress": ["warning", "hourglass"], Resolved: ["success", "check"] };

export function ComplaintStatus({ status }) {
  const [tone, icon] = COMPLAINT_TONE[status];
  return <Badge tone={tone} icon={icon}>{status}</Badge>;
}

export function PriorityBadge({ priority }) {
  const tone = { High: "danger", Medium: "warning", Low: "neutral" }[priority];
  return <Badge tone={tone}>{priority} priority</Badge>;
}

const PO_TONE = { Ordered: ["info", "hourglass"], Received: ["success", "check"], Cancelled: ["neutral", "x"] };

export function PurchaseStatus({ status }) {
  const [tone, icon] = PO_TONE[status];
  return <Badge tone={tone} icon={icon}>{status}</Badge>;
}

const REQUEST_TONE = { Pending: ["warning", "hourglass"], Approved: ["success", "check"], Rejected: ["danger", "x"] };

export function RequestStatus({ status }) {
  const [tone, icon] = REQUEST_TONE[status];
  return <Badge tone={tone} icon={icon}>{status}</Badge>;
}

const BOOKING_TONE = { Pending: ["warning", "hourglass"], "In Progress": ["info", "refresh"], Ready: ["success", "check"], Collected: ["neutral", "bag"] };

export function BookingStatus({ status }) {
  const [tone, icon] = BOOKING_TONE[status];
  return <Badge tone={tone} icon={icon}>{status}</Badge>;
}

export function StockLevel({ stock, low = 5 }) {
  if (stock <= 0) return <Badge tone="danger" icon="alert">Out of stock</Badge>;
  if (stock < low) return <Badge tone="warning" icon="alert">Low · {stock}</Badge>;
  return <Badge tone="success">{stock} in stock</Badge>;
}

export function RoleBadge({ role }) {
  return role === "boss" ? <Badge tone="brand" icon="trophy">Admin 1</Badge> : <Badge tone="info" icon="user">Admin 2 · Staff</Badge>;
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

const tableStyle = { width: "100%", borderCollapse: "collapse", fontSize: 14 };

export function Table({ minWidth = 640, children }) {
  return <table style={{ ...tableStyle, minWidth }}>{children}</table>;
}

export function Th({ children, align = "left", style }) {
  return (
    <th
      style={{
        ...eyebrowStyle,
        textAlign: align,
        padding: "10px 12px",
        background: T.subtle,
        borderBottom: `1px solid ${T.line}`,
        whiteSpace: "nowrap",
        position: "sticky",
        top: 0,
        zIndex: 1,
        ...style,
      }}
    >
      {children}
    </th>
  );
}

export function Td({ children, align = "left", num, muted, colSpan, style }) {
  return (
    <td
      colSpan={colSpan}
      style={{
        padding: "11px 12px",
        borderBottom: `1px solid ${T.line}`,
        textAlign: align,
        verticalAlign: "middle",
        color: muted ? T.muted : T.text,
        fontVariantNumeric: num ? "tabular-nums" : undefined,
        whiteSpace: num ? "nowrap" : undefined,
        ...style,
      }}
    >
      {children}
    </td>
  );
}

export function TableWrap({ children, maxHeight }) {
  return (
    <div style={{ ...cardStyle, padding: 0, overflow: "auto", maxHeight }}>
      {children}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder = "Search…" }) {
  return (
    <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 360 }}>
      <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.faint, display: "flex", pointerEvents: "none" }}>
        <Icon name="search" size={17} />
      </span>
      <input
        className="ui-input"
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        style={{
          width: "100%",
          padding: "9px 12px 9px 38px",
          borderRadius: 10,
          border: `1px solid ${T.lineStrong}`,
          fontSize: 14,
          fontFamily: "inherit",
          color: T.ink,
          background: T.surface,
          boxSizing: "border-box",
        }}
      />
    </div>
  );
}

export function Select({ value, onChange, options, label, style }) {
  return (
    <select
      className="ui-input"
      value={value}
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
      style={{
        padding: "9px 12px",
        borderRadius: 10,
        border: `1px solid ${T.lineStrong}`,
        background: T.surface,
        color: T.ink,
        fontSize: 14,
        fontFamily: "inherit",
        cursor: "pointer",
        ...style,
      }}
    >
      {options.map((o) => {
        const opt = typeof o === "string" ? { value: o, label: o } : o;
        return (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        );
      })}
    </select>
  );
}
