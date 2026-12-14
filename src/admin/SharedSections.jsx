// Sections used by both roles: customer orders.
import { Fragment, useState } from "react";
import { T, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, EmptyState, Tabs } from "../components/ui";
import { nextOrderStatus } from "./adminData";
import { ExportButton, OrderStatus, SearchBox, SectionHeader, Table, TableWrap, Td, Th } from "./AdminUI";
import { downloadCSV, fmtDate, fmtDateTime, relativeDay, shippedNotice } from "./format";
import { paidWith } from "../payments/paymentText";

// ===================================================================
// Orders — workers pack, ship and complete orders. Sales figures (prices, totals) are boss-only:
// the API leaves them out for workers, and the boss sees them in the Sales report.
// ===================================================================

const ORDER_FILTERS = [
  { id: "all", label: "All", test: () => true },
  { id: "process", label: "To process", test: (o) => ["Paid", "Packed"].includes(o.status) },
  { id: "transit", label: "Shipped / pickup", test: (o) => ["Shipped", "Ready for pickup"].includes(o.status) },
  { id: "completed", label: "Completed", test: (o) => o.status === "Completed" },
  { id: "closed", label: "Cancelled / failed", test: (o) => ["Cancelled", "Refunded", "Payment failed"].includes(o.status) },
];

const NEXT_ACTION = {
  Packed: { label: "Mark packed", icon: "package" },
  Shipped: { label: "Mark shipped", icon: "arrowRight" },
  "Ready for pickup": { label: "Ready for pickup", icon: "bag" },
  Completed: { label: "Mark completed", icon: "check" },
};

export function OrdersSection({ store }) {
  const [filter, setFilter] = useState("process");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(null);

  const q = search.trim().toLowerCase();
  const matchesSearch = (o) => !q || `${o.id} ${o.customer} ${o.email}`.toLowerCase().includes(q);
  const tabs = ORDER_FILTERS.map((f) => ({ id: f.id, label: f.label, count: store.orders.filter((o) => f.test(o) && matchesSearch(o)).length }));
  const rows = store.orders.filter((o) => ORDER_FILTERS.find((f) => f.id === filter).test(o) && matchesSearch(o));

  function exportCSV() {
    downloadCSV(
      "vse-orders.csv",
      ["Order", "Date", "Customer", "Email", "Delivery", "Items", "Payment", "Status"],
      rows.map((o) => [
        o.id, fmtDateTime(o.date), o.customer, o.email, o.delivery,
        o.items.map((i) => `${i.name}${i.variant ? ` (${i.variant})` : ""} x${i.qty}`).join("; "),
        o.payment, o.status,
      ])
    );
  }

  return (
    <>
      <SectionHeader
        title="Orders"
        subtitle="Pack, ship and complete customer orders."
        actions={<ExportButton onClick={exportCSV} />}
      />
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: "1rem" }}>
        <Tabs tabs={tabs} active={filter} onChange={setFilter} />
        <SearchBox value={search} onChange={setSearch} placeholder="Search order or customer…" />
      </div>

      {rows.length === 0 ? (
        <TableWrap>
          <EmptyState icon="package" title="No orders here" text="Nothing matches this filter right now." />
        </TableWrap>
      ) : (
        <TableWrap maxHeight="70vh">
          <Table minWidth={760}>
            <thead>
              <tr>
                <Th>Order</Th>
                <Th>Date</Th>
                <Th>Customer</Th>
                <Th>Delivery</Th>
                <Th>Status</Th>
                <Th align="right">Action</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const next = nextOrderStatus(o);
                const expanded = open === o.id;
                return (
                  <Fragment key={o.id}>
                    <tr className="mgr-row" onClick={() => setOpen(expanded ? null : o.id)} style={{ cursor: "pointer" }}>
                      <Td>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600, color: T.ink }}>
                          <Icon name="chevronRight" size={14} style={{ transform: expanded ? "rotate(90deg)" : "none", transition: "transform .15s ease", color: T.faint }} />
                          {o.id}
                        </span>
                      </Td>
                      <Td muted>
                        {fmtDate(o.date)}
                        <div style={{ fontSize: 12, color: T.faint }}>{relativeDay(o.date)}</div>
                      </Td>
                      <Td>{o.customer}</Td>
                      <Td muted>{o.delivery}</Td>
                      <Td>
                        <OrderStatus status={o.status} />
                      </Td>
                      <Td align="right">
                        <div style={{ display: "inline-flex", gap: 6 }} onClick={(e) => e.stopPropagation()}>
                          {next && (
                            <Button size="sm" icon={NEXT_ACTION[next].icon} onClick={() => store.advanceOrder(o.id).then(shippedNotice).catch((err) => window.alert(err.message))}>
                              {NEXT_ACTION[next].label}
                            </Button>
                          )}
                        </div>
                      </Td>
                    </tr>
                    {expanded && (
                      <tr>
                        <td colSpan={6} style={{ background: T.subtle, padding: "1rem 1.25rem", borderBottom: `1px solid ${T.line}` }}>
                          <OrderDetail order={o} onCancel={() => store.cancelOrder(o.id).catch((err) => window.alert(err.message))} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </Table>
        </TableWrap>
      )}
    </>
  );
}

function OrderDetail({ order, onCancel }) {
  const canCancel = ["Paid", "Packed"].includes(order.status);
  return (
    <div className="mgr-split" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: "1.5rem" }}>
      <div>
        <p style={{ ...eyebrowStyle, marginBottom: 8 }}>Items</p>
        {order.items.map((i) => (
          <div key={i.sku + (i.variant || "")} style={{ padding: "6px 0", fontSize: 14 }}>
            <span style={{ color: T.ink }}>
              {i.name}
              {i.variant && <span style={{ color: T.muted }}> · {i.variant}</span>}
              <span style={{ color: T.muted }}> × {i.qty}</span>
            </span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
        <p style={{ ...eyebrowStyle, margin: 0 }}>Customer & delivery</p>
        <span>{order.customer} · <span style={{ color: T.muted }}>{order.email}</span></span>
        <span style={{ color: T.muted }}>{order.address}</span>
        <span>
          Payment: <Badge tone={order.payment === "Paid" ? "success" : "warning"}>{order.payment === "Paid" ? `Paid · ${paidWith(order)}` : `Refunded · ${paidWith(order)}`}</Badge>
        </span>
        {order.pointsUsed > 0 && (
          <span style={{ color: T.muted }}>
            Customer used {order.pointsUsed} points{order.pointsDiscount != null ? ` (−RM ${Number(order.pointsDiscount).toFixed(2)})` : ""}
            {order.payment === "Refunded" && ", given back"}
          </span>
        )}
        {order.courier && (
          <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Icon name="truck" size={16} style={{ color: T.brand }} />
            {order.courier} ·{" "}
            <strong style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", color: T.ink, letterSpacing: "0.03em" }}>{order.trackingNo}</strong>
          </span>
        )}
        {order.receivedAt && <span style={{ color: T.muted }}>Customer confirmed received {fmtDateTime(order.receivedAt)}</span>}
        <span style={{ color: T.muted }}>Placed {fmtDateTime(order.date)}</span>
        {canCancel && (
          <div>
            <Button
              variant="danger"
              size="sm"
              icon="x"
              onClick={() => {
                if (window.confirm(`Cancel order ${order.id}? The payment is refunded and the items go back into stock.`)) onCancel();
              }}
            >
              Cancel order
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
