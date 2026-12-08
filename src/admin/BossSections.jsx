// Boss (owner) sections: overview dashboard, sales report, complaints, activity log.
import { useState } from "react";
import { T } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Tabs } from "../components/ui";
import { brandName, categoryName } from "../data/catalog";
import { userName } from "./adminData";
import { dailyRevenue, ordersInRange, productSales, revenueBy, spanInDays, statusCounts, summary } from "./analytics";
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
import { downloadCSV, fmtDate, fmtDateTime, pctChange, relativeDay, rm, rmCompact } from "./format";

// ===================================================================
// Overview — last 30 days vs the 30 days before
// ===================================================================

export function OverviewSection({ store, go }) {
  const current = ordersInRange(store.orders, 30);
  const previous = ordersInRange(store.orders, 30, 30);
  const now = summary(current, store.products);
  const before = summary(previous, store.products);
  const sales = productSales(current, store.products);
  const counts = statusCounts(current);
  const openComplaints = store.complaints.filter((c) => c.status !== "Resolved");
  const unassigned = openComplaints.filter((c) => !c.assignedTo);
  const biggest = [...current].sort((a, b) => b.total - a.total).slice(0, 5);

  return (
    <>
      <SectionHeader title="Overview" subtitle="Last 30 days, compared with the 30 days before." />

      <div className="ad-tiles" style={tilesGrid}>
        <StatTile label="Revenue (excl. SST)" value={rmCompact(now.revenue)} delta={pctChange(now.revenue, before.revenue)} sub="vs previous 30 days" icon="wallet" />
        <StatTile label="Paid orders" value={now.orders} delta={pctChange(now.orders, before.orders)} sub="vs previous 30 days" icon="package" />
        <StatTile label="Average order" value={rm(now.avgOrder)} delta={pctChange(now.avgOrder, before.avgOrder)} sub="vs previous 30 days" icon="tag" />
        <StatTile label="Gross profit" value={rmCompact(now.profit)} sub={now.missingCost ? "some cost prices missing" : `${now.margin.toFixed(0)}% margin`} icon="trophy" tone="success" />
        <StatTile label="Open complaints" value={openComplaints.length} sub={`${unassigned.length} unassigned`} icon="alert" tone={openComplaints.length ? "danger" : "success"} />
        <StatTile label="Low-stock products" value={store.lowStock.length} sub="an option below 5 units" icon="hourglass" tone={store.lowStock.length ? "warning" : "success"} />
      </div>

      {/* Needs attention */}
      {unassigned.length > 0 && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: "1.25rem" }}>
          {unassigned.length > 0 && (
            <AttentionChip icon="alert" text={`${unassigned.length} complaint${unassigned.length > 1 ? "s" : ""} not assigned yet`} onClick={() => go("complaints")} />
          )}
        </div>
      )}

      <div className="ad-grid" style={{ ...twoCol, gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)" }}>
        <Panel title="Revenue per day" subtitle="Excluding SST · hover a day for its total">
          <ColumnChart data={dailyRevenue(store.orders, 30)} />
        </Panel>
        <Panel title="Purchase status" subtitle={`${current.length} orders in the last 30 days`} action={<Button variant="ghost" size="sm" onClick={() => go("sales")}>Sales report</Button>}>
          <BarList
            items={Object.entries(counts)
              .sort((a, b) => b[1] - a[1])
              .map(([status, n]) => ({ key: status, label: <OrderStatus status={status} />, value: n }))}
            format={(n) => `${n}`}
          />
        </Panel>
      </div>

      <div className="ad-grid" style={twoCol}>
        <Panel title="Top products by revenue" subtitle="Highest-value products, last 30 days">
          <BarList items={sales.slice(0, 6).map((s) => ({ key: s.sku, label: s.name, sub: `${s.units} sold`, value: s.revenue }))} />
        </Panel>
        <Panel title="Highest-value orders" subtitle="Last 30 days">
          {biggest.map((o, i) => (
            <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: i < biggest.length - 1 ? `1px solid ${T.line}` : "none" }}>
              <span style={{ width: 24, fontSize: 13, fontWeight: 700, color: T.muted }}>#{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{o.customer}</p>
                <p style={{ margin: 0, fontSize: 12, color: T.muted }}>
                  {o.id} · {fmtDate(o.date)} · {o.items.length} item{o.items.length > 1 ? "s" : ""}
                </p>
              </div>
              <OrderStatus status={o.status} />
              <span style={{ fontSize: 14, fontWeight: 700, color: T.ink, fontVariantNumeric: "tabular-nums", minWidth: 92, textAlign: "right" }}>{rm(o.total)}</span>
            </div>
          ))}
        </Panel>
      </div>

      <div className="ad-grid" style={twoCol}>
        <Panel title="Revenue by category">
          <BarList items={revenueBy(sales, "category")} />
        </Panel>
        <Panel title="Recent complaints" action={<Button variant="ghost" size="sm" onClick={() => go("complaints")}>View all</Button>}>
          {openComplaints.length === 0 ? (
            <p style={{ fontSize: 14, color: T.muted, margin: 0 }}>No open complaints.</p>
          ) : (
            openComplaints.slice(0, 4).map((c, i) => (
              <div key={c.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 0", borderBottom: i < Math.min(4, openComplaints.length) - 1 ? `1px solid ${T.line}` : "none" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{c.subject}</p>
                  <p style={{ margin: 0, fontSize: 12, color: T.muted }}>
                    {c.customer} · {relativeDay(c.createdAt)} · {c.assignedTo ? userName(c.assignedTo) : "Unassigned"}
                  </p>
                </div>
                <ComplaintStatus status={c.status} />
              </div>
            ))
          )}
        </Panel>
      </div>
    </>
  );
}

function AttentionChip({ icon, text, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="ad-attention"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "8px 14px",
        borderRadius: 999,
        border: `1px solid ${T.warningLine}`,
        background: T.warningSoft,
        color: T.warningText,
        fontSize: 13,
        fontWeight: 600,
        cursor: "pointer",
      }}
    >
      <Icon name={icon} size={15} />
      {text}
      <Icon name="arrowRight" size={14} />
    </button>
  );
}

// ===================================================================
// Sales report — date range presets scope every number on the page
// ===================================================================

const RANGES = [
  { id: "7", label: "7 days", days: 7 },
  { id: "30", label: "30 days", days: 30 },
  { id: "90", label: "90 days", days: 90 },
  { id: "all", label: "All time", days: null },
];

export function SalesSection({ store }) {
  const [range, setRange] = useState("30");
  const days = RANGES.find((r) => r.id === range).days;
  const orders = ordersInRange(store.orders, days);
  const s = summary(orders, store.products);
  const sales = productSales(orders, store.products);
  const chartDays = days ?? spanInDays(store.orders);
  const label = days ? `last ${days} days` : "all time";

  function exportOrders() {
    downloadCSV(
      `vse-sales-orders-${range}.csv`,
      ["Order", "Date", "Customer", "Items", "Subtotal (RM)", "SST (RM)", "Total (RM)", "Payment", "Status"],
      orders.map((o) => [o.id, fmtDateTime(o.date), o.customer, o.items.reduce((n, i) => n + i.qty, 0), o.subtotal.toFixed(2), o.sst.toFixed(2), o.total.toFixed(2), o.payment, o.status])
    );
  }

  function exportProducts() {
    downloadCSV(
      `vse-sales-products-${range}.csv`,
      ["SKU", "Product", "Brand", "Category", "Units sold", "Revenue (RM)", "Est. cost (RM)", "Est. profit (RM)"],
      sales.map((p) => [p.sku, p.name, brandName(p.brand), categoryName(p.category, true), p.units, p.revenue.toFixed(2), p.cost.toFixed(2), (p.revenue - p.cost).toFixed(2)])
    );
  }

  return (
    <>
      <SectionHeader
        title="Sales report"
        subtitle={`Revenue excludes SST · profit uses the cost price recorded at the time of each sale · ${label}`}
        actions={
          <>
            <ExportButton onClick={exportOrders} label="Orders CSV" />
            <ExportButton onClick={exportProducts} label="Products CSV" />
          </>
        }
      />

      {/* Filter row above everything it scopes */}
      <div style={{ marginBottom: "1.25rem" }}>
        <Tabs tabs={RANGES.map((r) => ({ id: r.id, label: r.label }))} active={range} onChange={setRange} />
      </div>

      <div className="ad-tiles" style={tilesGrid}>
        <StatTile label="Revenue" value={rm(s.revenue)} icon="wallet" />
        <StatTile label="Paid orders" value={s.orders} icon="package" />
        <StatTile label="Items sold" value={s.units} icon="bag" />
        <StatTile label="Average order" value={rm(s.avgOrder)} icon="tag" />
        <StatTile label="Gross profit" value={rm(s.profit)} sub={s.missingCost ? "some cost prices missing" : `${s.margin.toFixed(1)}% margin`} icon="trophy" tone="success" />
      </div>

      <Panel title="Revenue per day" subtitle={`Excluding SST · ${label}`} style={{ marginBottom: "1.25rem" }}>
        <ColumnChart data={dailyRevenue(store.orders, chartDays)} />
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
const twoCol = { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "1.25rem", marginBottom: "1.25rem" };
