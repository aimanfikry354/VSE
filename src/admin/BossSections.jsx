// Boss (owner) sections: overview dashboard, sales report, complaints, price approvals, activity log.
import { useState } from "react";
import { T, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, EmptyState, Field, Tabs } from "../components/ui";
import { brandName, categoryName } from "../data/catalog";
import { costPrice, userName } from "./adminData";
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
  RequestStatus,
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
  const pendingRequests = store.priceRequests.filter((r) => r.status === "Pending");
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
      {(pendingRequests.length > 0 || unassigned.length > 0) && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: "1.25rem" }}>
          {pendingRequests.length > 0 && (
            <AttentionChip icon="tag" text={`${pendingRequests.length} price change${pendingRequests.length > 1 ? "s" : ""} waiting for approval`} onClick={() => go("approvals")} />
          )}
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
        color: "#92400E",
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
// Price approvals — workers propose, the boss approves or rejects
// ===================================================================

function priceLabel(price, sale) {
  return sale ? (
    <>
      <span style={{ color: T.danger, fontWeight: 700 }}>{rm(sale)}</span> <s style={{ color: T.faint }}>{rm(price)}</s>
    </>
  ) : (
    <span style={{ fontWeight: 700, color: T.ink }}>{rm(price)}</span>
  );
}

export function ApprovalsSection({ store }) {
  const pending = store.priceRequests.filter((r) => r.status === "Pending");
  const reviewed = store.priceRequests.filter((r) => r.status !== "Pending");

  return (
    <>
      <SectionHeader title="Price approvals" subtitle="Workers can propose price and sale-price changes. Nothing changes until you approve it." />

      {pending.length === 0 ? (
        <TableWrap>
          <EmptyState icon="check" title="All caught up" text="There are no price changes waiting for approval." />
        </TableWrap>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {pending.map((r) => (
            <ApprovalCard key={r.id} request={r} store={store} />
          ))}
        </div>
      )}

      <h2 style={{ fontSize: 16, fontWeight: 700, color: T.ink, margin: "2rem 0 0.75rem" }}>Reviewed requests</h2>
      <TableWrap>
        <Table minWidth={760}>
          <thead>
            <tr>
              <Th>Request</Th>
              <Th>Product</Th>
              <Th>Change</Th>
              <Th>Requested by</Th>
              <Th>Decision</Th>
              <Th>Note</Th>
            </tr>
          </thead>
          <tbody>
            {reviewed.map((r) => {
              const p = store.products.find((x) => x.sku === r.sku) ?? { name: r.productName };
              return (
                <tr key={r.id} className="ad-row">
                  <Td muted>{r.id}</Td>
                  <Td><span style={{ fontWeight: 600, color: T.ink }}>{p.name}</span></Td>
                  <Td>{priceLabel(r.currentPrice, r.currentSale)} → {priceLabel(r.newPrice, r.newSale)}</Td>
                  <Td muted>{r.requestedByName}</Td>
                  <Td>
                    <RequestStatus status={r.status} />
                    <div style={{ fontSize: 12, color: T.faint, marginTop: 2 }}>{fmtDate(r.reviewedAt)}</div>
                  </Td>
                  <Td muted>{r.reviewNote || "—"}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableWrap>
    </>
  );
}

function ApprovalCard({ request: r, store }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const p = store.products.find((x) => x.sku === r.sku) ?? { name: r.productName, brand: "", price: r.currentPrice, category: "" };
  const cost = costPrice(p);

  async function review(approve) {
    setBusy(true);
    setError("");
    try {
      await store.reviewPriceRequest(r.id, approve, note.trim());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  const before = r.currentSale ?? r.currentPrice;
  const after = r.newSale ?? r.newPrice;
  const change = ((after - before) / before) * 100;
  const margin = cost == null ? null : ((after - cost) / after) * 100;

  return (
    <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderLeft: `4px solid ${T.warning}`, borderRadius: 14, padding: "1.25rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <p style={{ ...eyebrowStyle, color: T.brand }}>{brandName(p.brand)} · {r.id}</p>
          <p style={{ margin: "4px 0 0", fontSize: 16, fontWeight: 700, color: T.ink }}>{p.name}</p>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: T.muted }}>
            Requested by {r.requestedByName} · {fmtDateTime(r.requestedAt)}
          </p>
        </div>
        <RequestStatus status={r.status} />
      </div>

      <div className="ad-approval" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12, margin: "1rem 0" }}>
        <Figure label="Current price">{priceLabel(r.currentPrice, r.currentSale)}</Figure>
        <Figure label="Proposed price">{priceLabel(r.newPrice, r.newSale)}</Figure>
        <Figure label="Change">
          <span style={{ fontWeight: 700, color: change >= 0 ? T.success : T.danger }}>
            {change >= 0 ? "+" : ""}
            {change.toFixed(1)}%
          </span>
        </Figure>
        <Figure label="Margin after change">
          {margin == null ? (
            <span style={{ fontSize: 13, color: T.muted }}>Cost price not set</span>
          ) : (
            <>
              <span style={{ fontWeight: 700, color: margin < 15 ? T.danger : T.ink }}>{margin.toFixed(0)}%</span>
              <span style={{ fontSize: 12, color: T.muted }}> · cost {rm(cost)}</span>
            </>
          )}
        </Figure>
      </div>

      <Callout icon="info" title="Reason">{r.reason}</Callout>
      {margin != null && margin < 15 && (
        <div style={{ marginTop: 8 }}>
          <Callout tone="warning" icon="alert">Margin would drop below 15% of the selling price.</Callout>
        </div>
      )}

      {error && (
        <div style={{ marginTop: 8 }}>
          <Callout tone="danger" icon="alert">{error}</Callout>
        </div>
      )}

      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginTop: "1rem" }}>
        <Field label="Note to worker (optional)" placeholder="e.g. Approved until end of month" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: "1 1 260px" }} />
        <Button variant="danger" icon="x" disabled={busy} onClick={() => review(false)}>
          Reject
        </Button>
        <Button icon="check" disabled={busy} onClick={() => review(true)}>
          {busy ? "Saving…" : "Approve & apply"}
        </Button>
      </div>
    </div>
  );
}

function Figure({ label, children }) {
  return (
    <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 10, padding: "0.7rem 0.85rem" }}>
      <p style={{ ...eyebrowStyle, marginBottom: 4 }}>{label}</p>
      <div style={{ fontSize: 15 }}>{children}</div>
    </div>
  );
}

// ===================================================================
// Activity log — every change, by whom and when
// ===================================================================

const ACTIVITY_TYPES = ["All", "Order", "Stock", "Price", "Product", "Staff", "Login", "System"];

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
