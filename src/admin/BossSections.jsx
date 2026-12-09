// Boss (owner) sections: overview dashboard, sales report, complaints, activity log.
import { useState } from "react";
import { T } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Tabs } from "../components/ui";
import { brandName, categoryName } from "../data/catalog";
import { SERVICES } from "../constants";
import { TODAY, isRevenue, userName } from "./adminData";
import {
  BUCKET_TEXT,
  CURRENT_TEXT,
  PERIODS,
  PREVIOUS_TEXT,
  dailyRevenue,
  isCurrentPeriod,
  ordersInPeriod,
  periodBounds,
  periodLabel,
  periodReport,
  productSales,
  revenueBy,
  shiftPeriod,
  spanInDays,
  summary,
} from "./analytics";
import {
  BarList,
  ColumnChart,
  ComplaintStatus,
  ExportButton,
  NotConnectedYet,
  OrderStatus,
  Panel,
  PriorityBadge,
  RoleBadge,
  SectionHeader,
  Select,
  StatTile,
  Table,
  TableWrap,
  Td,
  Th,
} from "./AdminUI";
import { downloadCSV, fmtDate, fmtDateTime, pctChange, relativeDay, rm } from "./format";

// ===================================================================
// Business overview — one day, month or year at a time, compared with the one before
// ===================================================================

const SERVICE_NAMES = { ...Object.fromEntries(SERVICES.map((x) => [x.id, x.label])), tennisRepair: "Tennis repair" };

export function OverviewSection({ store, go }) {
  const [kind, setKind] = useState("day");
  const [anchor, setAnchor] = useState(TODAY);
  const r = periodReport(kind, anchor, store.orders, store.bookings, store.products);
  const prev = periodReport(kind, shiftPeriod(kind, anchor, -1), store.orders, store.bookings, store.products);
  const vs = `vs ${PREVIOUS_TEXT[kind]}`;
  const paidOrders = r.orders.filter(isRevenue);
  const recent = [...r.orders].sort((x, y) => y.date - x.date).slice(0, 6);
  const services = Object.entries(r.byService)
    .sort((x, y) => y[1] - x[1])
    .map(([id, value]) => ({ key: id, label: SERVICE_NAMES[id] || id, value }));

  // Things to act on today (not tied to the period)
  const toPack = store.orders.filter((o) => o.status === "Paid").length;
  const toPrice = store.bookings.filter((b) => b.status === "Awaiting review").length;
  const openComplaints = store.complaints.filter((c) => c.status !== "Resolved");
  const attention = [
    toPack && { icon: "package", text: `${toPack} order${toPack > 1 ? "s" : ""} to pack`, to: "orders" },
    toPrice && { icon: "camera", text: `${toPrice} repair${toPrice > 1 ? "s" : ""} waiting for a price`, to: "bookings" },
    store.lowStock.length && { icon: "hourglass", text: `${store.lowStock.length} product${store.lowStock.length > 1 ? "s" : ""} low on stock`, to: "products" },
    openComplaints.length && { icon: "alert", text: `${openComplaints.length} open complaint${openComplaints.length > 1 ? "s" : ""}`, to: "complaints" },
  ].filter(Boolean);

  return (
    <>
      <SectionHeader title="Business overview" subtitle="How the shop is doing. Pick a day, a month or a year; every number compares with the one before." />

      <PeriodBar kind={kind} anchor={anchor} onKind={(k) => (setKind(k), setAnchor(TODAY))} onAnchor={setAnchor} />

      {/* Headline: total income */}
      <section className="ad-headline" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr)", gap: 1, background: T.line, border: `1px solid ${T.line}`, borderRadius: 14, overflow: "hidden", marginBottom: "1.25rem" }}>
        <div style={{ background: T.night, color: "#fff", padding: "1.35rem 1.5rem" }}>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.7)" }}>Total income</p>
          <p style={{ margin: "8px 0 6px", fontSize: 34, fontWeight: 800, letterSpacing: "-0.01em", fontVariantNumeric: "tabular-nums" }}>{rm(r.income)}</p>
          <Delta now={r.income} before={prev.income} text={vs} light />
        </div>
        <HeadlinePart label="Shop sales" hint="Products, excl. SST" value={r.shop.revenue} before={prev.shop.revenue} vs={vs} />
        <HeadlinePart label="Services" hint="Stringing & repairs" value={r.serviceIncome} before={prev.serviceIncome} vs={vs} />
      </section>

      <div className="ad-tiles" style={tilesGrid}>
        <StatTile label="Paid orders" value={r.shop.orders} delta={pctChange(r.shop.orders, prev.shop.orders)} sub={vs} icon="package" />
        <StatTile label="Items sold" value={r.shop.units} delta={pctChange(r.shop.units, prev.shop.units)} sub={vs} icon="bag" />
        <StatTile label="Average order" value={rm(r.shop.avgOrder)} delta={pctChange(r.shop.avgOrder, prev.shop.avgOrder)} sub={vs} icon="tag" />
        <StatTile label="Shop profit" value={rm(r.shop.profit)} sub={r.shop.missingCost ? "some cost prices missing" : r.shop.revenue ? `${r.shop.margin.toFixed(0)}% margin` : "no sales"} icon="trophy" tone="success" />
        <StatTile label="Service jobs paid" value={r.jobs} delta={pctChange(r.jobs, prev.jobs)} sub={vs} icon="string" />
      </div>

      <Panel title={`Income per ${BUCKET_TEXT[kind]}`} subtitle={`${periodLabel(kind, anchor)} · shop sales + services · hover a column for details`} style={{ marginBottom: "1.25rem" }}>
        {r.income > 0 ? <ColumnChart data={r.buckets} valueLabel="Income" /> : <Empty text={`No income ${kind === "day" ? "on this day" : `in this ${kind}`}.`} />}
      </Panel>

      <div className="ad-grid" style={twoCol}>
        <Panel title="Best-selling products" subtitle={periodLabel(kind, anchor)}>
          {r.sales.length ? <BarList items={r.sales.slice(0, 6).map((x) => ({ key: x.sku, label: x.name, sub: `${x.units} sold`, value: x.revenue }))} /> : <Empty text="No products sold." />}
        </Panel>
        <Panel title="Where the money came from" subtitle="Product categories and services">
          {r.income > 0 ? <BarList items={[...revenueBy(r.sales, "category"), ...services].sort((x, y) => y.value - x.value)} /> : <Empty text="Nothing yet." />}
        </Panel>
      </div>

      <div className="ad-grid" style={twoCol}>
        <Panel
          title="Orders"
          subtitle={`${paidOrders.length} paid · ${r.orders.length} in total`}
          action={
            <Button variant="ghost" size="sm" onClick={() => go("sales")}>
              Sales report
            </Button>
          }
        >
          {recent.length === 0 ? (
            <Empty text="No orders." />
          ) : (
            recent.map((o, i) => (
              <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", borderBottom: i < recent.length - 1 ? `1px solid ${T.line}` : "none" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{o.customer}</p>
                  <p style={{ margin: 0, fontSize: 12, color: T.muted }}>
                    {o.id} · {kind === "day" ? o.date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : fmtDate(o.date)}
                  </p>
                </div>
                <OrderStatus status={o.status} />
                <span style={{ fontSize: 14, fontWeight: 700, color: T.ink, fontVariantNumeric: "tabular-nums", minWidth: 86, textAlign: "right" }}>{rm(o.total)}</span>
              </div>
            ))
          )}
        </Panel>
        <Panel title="Needs attention" subtitle="Right now">
          {attention.length === 0 ? (
            <p style={{ display: "flex", alignItems: "center", gap: 8, margin: 0, fontSize: 14, color: T.success, fontWeight: 600 }}>
              <Icon name="check" size={17} /> All clear.
            </p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {attention.map((x) => (
                <AttentionChip key={x.text} icon={x.icon} text={x.text} onClick={() => go(x.to)} />
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}

// Day / Month / Year + ‹ period › + "Today"; the future can't be picked. allowAll adds an "All time" choice.
function PeriodBar({ kind, anchor, onKind, onAnchor, allowAll = false }) {
  const atNow = kind === "all" || isCurrentPeriod(kind, anchor);
  const kinds = allowAll ? [...PERIODS, { id: "all", label: "All time" }] : PERIODS;
  return (
    <div className="ad-period" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: "1.25rem" }}>
      <Tabs tabs={kinds} active={kind} onChange={onKind} />
      {kind !== "all" && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
          <button type="button" className="ad-period-btn" aria-label={`Previous ${kind}`} onClick={() => onAnchor(shiftPeriod(kind, anchor, -1))} style={arrowBtn}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <span aria-live="polite" style={{ minWidth: kind === "day" ? 230 : 140, textAlign: "center", fontSize: 15, fontWeight: 700, color: T.ink }}>
            {periodLabel(kind, anchor)}
          </span>
          <button type="button" className="ad-period-btn" aria-label={`Next ${kind}`} disabled={atNow} onClick={() => onAnchor(shiftPeriod(kind, anchor, 1))} style={{ ...arrowBtn, opacity: atNow ? 0.35 : 1, cursor: atNow ? "default" : "pointer" }}>
            <Icon name="chevronRight" size={18} />
          </button>
          {!atNow && (
            <Button variant="secondary" size="sm" onClick={() => onAnchor(TODAY)}>
              {CURRENT_TEXT[kind]}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function HeadlinePart({ label, hint, value, before, vs }) {
  return (
    <div style={{ background: T.surface, padding: "1.35rem 1.5rem" }}>
      <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: T.muted }}>{label}</p>
      <p style={{ margin: "8px 0 2px", fontSize: 24, fontWeight: 800, color: T.ink, fontVariantNumeric: "tabular-nums" }}>{rm(value)}</p>
      <p style={{ margin: "0 0 6px", fontSize: 12, color: T.faint }}>{hint}</p>
      <Delta now={value} before={before} text={vs} />
    </div>
  );
}

// ▲ 12% vs the day before (or "RM 0 the day before" when there is nothing to compare with)
function Delta({ now, before, text, light }) {
  const change = pctChange(now, before);
  const muted = light ? "rgba(255,255,255,0.7)" : T.muted;
  if (change === null) return <p style={{ margin: 0, fontSize: 12.5, color: muted }}>{now > 0 ? `Nothing ${text.replace("vs ", "")}` : `Same as ${text.replace("vs ", "")}`}</p>;
  const up = change >= 0;
  const color = light ? (up ? "#BBF7D0" : "#FECACA") : up ? T.success : T.danger;
  return (
    <p style={{ margin: 0, fontSize: 12.5, color: muted }}>
      <strong style={{ color }}>
        {up ? "▲" : "▼"} {Math.abs(change).toFixed(0)}%
      </strong>{" "}
      {text} ({rm(before)})
    </p>
  );
}

function Empty({ text }) {
  return <p style={{ margin: 0, padding: "1.5rem 0", textAlign: "center", fontSize: 14, color: T.muted }}>{text}</p>;
}

function AttentionChip({ icon, text, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="ad-attention"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        padding: "10px 14px",
        borderRadius: 10,
        border: `1px solid ${T.warningLine}`,
        background: T.warningSoft,
        color: T.warningText,
        fontSize: 14,
        fontWeight: 600,
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <Icon name={icon} size={16} />
      <span style={{ flex: 1 }}>{text}</span>
      <Icon name="arrowRight" size={15} />
    </button>
  );
}

// ===================================================================
// Sales report — the same day / month / year picker (plus all time) scopes every number on the page
// ===================================================================

export function SalesSection({ store }) {
  const [kind, setKind] = useState("month");
  const [anchor, setAnchor] = useState(TODAY);
  const all = kind === "all";
  const orders = all ? store.orders : ordersInPeriod(store.orders, periodBounds(kind, anchor));
  const s = summary(orders, store.products);
  const sales = productSales(orders, store.products);
  const label = all ? "all time" : periodLabel(kind, anchor);
  // file name part in local time: 2026 / 2026-12 / 2026-12-10
  const pad = (n) => String(n).padStart(2, "0");
  const fileTag = all ? "all-time" : [anchor.getFullYear(), kind !== "year" && pad(anchor.getMonth() + 1), kind === "day" && pad(anchor.getDate())].filter(Boolean).join("-");
  const chart = all ? dailyRevenue(store.orders, spanInDays(store.orders)) : periodReport(kind, anchor, orders, [], store.products).buckets;

  function exportOrders() {
    downloadCSV(
      `vse-sales-orders-${fileTag}.csv`,
      ["Order", "Date", "Customer", "Items", "Subtotal (RM)", "SST (RM)", "Total (RM)", "Payment", "Status"],
      orders.map((o) => [o.id, fmtDateTime(o.date), o.customer, o.items.reduce((n, i) => n + i.qty, 0), o.subtotal.toFixed(2), o.sst.toFixed(2), o.total.toFixed(2), o.payment, o.status])
    );
  }

  function exportProducts() {
    downloadCSV(
      `vse-sales-products-${fileTag}.csv`,
      ["SKU", "Product", "Brand", "Category", "Units sold", "Revenue (RM)", "Est. cost (RM)", "Est. profit (RM)"],
      sales.map((p) => [p.sku, p.name, brandName(p.brand), categoryName(p.category, true), p.units, p.revenue.toFixed(2), p.cost.toFixed(2), (p.revenue - p.cost).toFixed(2)])
    );
  }

  return (
    <>
      <SectionHeader
        title="Sales report"
        subtitle={`Shop sales only · revenue excludes SST · profit uses the cost price recorded at the time of each sale · ${label}`}
        actions={
          <>
            <ExportButton onClick={exportOrders} label="Orders CSV" />
            <ExportButton onClick={exportProducts} label="Products CSV" />
          </>
        }
      />

      <PeriodBar kind={kind} anchor={anchor} onKind={(k) => (setKind(k), setAnchor(TODAY))} onAnchor={setAnchor} allowAll />

      <div className="ad-tiles" style={tilesGrid}>
        <StatTile label="Revenue" value={rm(s.revenue)} icon="wallet" />
        <StatTile label="Paid orders" value={s.orders} icon="package" />
        <StatTile label="Items sold" value={s.units} icon="bag" />
        <StatTile label="Average order" value={rm(s.avgOrder)} icon="tag" />
        <StatTile label="Gross profit" value={rm(s.profit)} sub={s.missingCost ? "some cost prices missing" : `${s.margin.toFixed(1)}% margin`} icon="trophy" tone="success" />
      </div>

      <Panel title={all ? "Revenue per day" : `Revenue per ${BUCKET_TEXT[kind]}`} subtitle={`Excluding SST · ${label}`} style={{ marginBottom: "1.25rem" }}>
        <ColumnChart data={chart} />
      </Panel>

      <div className="ad-grid" style={twoCol}>
        <Panel title="Revenue by brand">
          <BarList items={revenueBy(sales, "brand").slice(0, 8)} />
        </Panel>
        <Panel title="Revenue by category">
          <BarList items={revenueBy(sales, "category")} />
        </Panel>
      </div>

      <Panel title="Product performance" subtitle="Sorted by revenue" padding="1.25rem 1.25rem 0.5rem">
        {sales.length === 0 ? (
          <p style={{ fontSize: 14, color: T.muted }}>No sales in this period.</p>
        ) : (
          <div style={{ overflowX: "auto", maxHeight: 420, margin: "0 -1.25rem" }}>
            <Table minWidth={720}>
              <thead>
                <tr>
                  <Th>Product</Th>
                  <Th>Brand</Th>
                  <Th align="right">Units</Th>
                  <Th align="right">Revenue</Th>
                  <Th align="right">Est. cost</Th>
                  <Th align="right">Est. profit</Th>
                  <Th align="right">Margin</Th>
                </tr>
              </thead>
              <tbody>
                {sales.map((p) => (
                  <tr key={p.sku} className="ad-row">
                    <Td>
                      <span style={{ fontWeight: 600, color: T.ink }}>{p.name}</span>
                      <div style={{ fontSize: 12, color: T.faint }}>{p.sku}</div>
                    </Td>
                    <Td muted>{brandName(p.brand)}</Td>
                    <Td align="right" num>{p.units}</Td>
                    <Td align="right" num><strong style={{ color: T.ink }}>{rm(p.revenue)}</strong></Td>
                    <Td align="right" num muted>{rm(p.cost)}</Td>
                    <Td align="right" num>{rm(p.revenue - p.cost)}</Td>
                    <Td align="right" num muted>{(((p.revenue - p.cost) / p.revenue) * 100).toFixed(0)}%</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Panel>
    </>
  );
}

// ===================================================================
// Complaints — boss assigns them to workers and tracks resolution
// ===================================================================

export function ComplaintsSection() {
  return (
    <NotConnectedYet
      title="Complaints"
      subtitle="Customer complaints about products, deliveries and services."
      icon="alert"
      step={2}
      what="Complaints submitted by customers from their account"
    />
  );
}

export function ComplaintCard({ complaint: c, onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="ui-lift"
      style={{
        textAlign: "left",
        width: "100%",
        background: T.surface,
        border: `1px solid ${T.line}`,
        borderLeft: `4px solid ${c.status === "Open" ? T.danger : c.status === "In progress" ? T.warning : T.success}`,
        borderRadius: 14,
        padding: "1rem 1.25rem",
        cursor: "pointer",
        display: "flex",
        gap: 16,
        alignItems: "flex-start",
        flexWrap: "wrap",
      }}
    >
      <div style={{ flex: "1 1 280px", minWidth: 0 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
          <ComplaintStatus status={c.status} />
          <PriorityBadge priority={c.priority} />
          <Badge tone="neutral">{c.type}</Badge>
        </div>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: T.ink }}>{c.subject}</p>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: T.muted, lineHeight: 1.5 }}>
          {c.message.length > 120 ? `${c.message.slice(0, 120)}…` : c.message}
        </p>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, fontSize: 13, color: T.muted, minWidth: 150 }}>
        <span style={{ color: T.ink, fontWeight: 600 }}>{c.customer}</span>
        <span>{c.id}{c.ref && ` · ${c.ref}`}</span>
        <span>{relativeDay(c.createdAt)}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Icon name="user" size={13} />
          {c.assignedTo ? userName(c.assignedTo) : <span style={{ color: T.danger, fontWeight: 600 }}>Unassigned</span>}
        </span>
      </div>
    </button>
  );
}

// ===================================================================
// Activity log — every change, by whom and when
// ===================================================================

const ACTIVITY_TYPES = ["All", "Order", "Booking", "Stock", "Price", "Product", "Staff", "Login", "System"];

export function ActivitySection({ store }) {
  const [who, setWho] = useState("all");
  const [type, setType] = useState("All");
  const rows = store.activity.filter((a) => (who === "all" || a.by === Number(who)) && (type === "All" || a.type === type));

  function exportCSV() {
    downloadCSV(
      "vse-activity-log.csv",
      ["Time", "User", "Role", "Type", "Action"],
      rows.map((a) => {
        const u = { name: a.name || "System", role: a.role || "—" };
        return [fmtDateTime(a.at), u.name, u.role, a.type, a.text];
      })
    );
  }

  return (
    <>
      <SectionHeader title="Activity log" subtitle="Every stock, price, order, booking and complaint change — who did it and when." actions={<ExportButton onClick={exportCSV} />} />

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: "1rem" }}>
        <Select
          value={who}
          onChange={setWho}
          label="Filter by user"
          options={[{ value: "all", label: "Everyone" }, ...store.staff.map((u) => ({ value: u.id, label: `${u.name} (${u.title || u.role})` }))]}
        />
        <Select value={type} onChange={setType} label="Filter by type" options={ACTIVITY_TYPES.map((t) => ({ value: t, label: t === "All" ? "All types" : t }))} />
      </div>

      <TableWrap maxHeight="70vh">
        <Table minWidth={720}>
          <thead>
            <tr>
              <Th>When</Th>
              <Th>Who</Th>
              <Th>Type</Th>
              <Th>What happened</Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <Td muted colSpan={4} style={{ textAlign: "center", padding: "2rem" }}>
                  No activity matches these filters.
                </Td>
              </tr>
            ) : (
              rows.map((a, i) => {
                const u = { name: a.name || "System", role: a.role };
                return (
                  <tr key={i} className="ad-row">
                    <Td muted num>
                      {fmtDateTime(a.at)}
                    </Td>
                    <Td>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontWeight: 600, color: T.ink }}>{u.name}</span>
                        {u.role && <RoleBadge role={u.role} />}
                      </span>
                    </Td>
                    <Td><Badge tone="neutral">{a.type}</Badge></Td>
                    <Td>{a.text}</Td>
                  </tr>
                );
              })
            )}
          </tbody>
        </Table>
      </TableWrap>
    </>
  );
}

// ===================================================================
// Shared layout
// ===================================================================

const tilesGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: "1.25rem" };
const arrowBtn = { width: 34, height: 34, display: "grid", placeItems: "center", border: `1px solid ${T.line}`, borderRadius: 8, background: T.surface, color: T.ink, cursor: "pointer" };
const twoCol = { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "1.25rem", marginBottom: "1.25rem" };
