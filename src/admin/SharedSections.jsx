// Sections used by both roles: customer orders and the complaint detail drawer.
import { Fragment, useState } from "react";
import { T, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Drawer, EmptyState, Field, Tabs } from "../components/ui";
import { COMPLAINT_STATUSES, nextOrderStatus, userName } from "./adminData";
import { ComplaintStatus, ExportButton, OrderStatus, PriorityBadge, SearchBox, SectionHeader, Select, Table, TableWrap, Td, Th } from "./AdminUI";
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
                    <tr className="ad-row" onClick={() => setOpen(expanded ? null : o.id)} style={{ cursor: "pointer" }}>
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
    <div className="ad-split" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: "1.5rem" }}>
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

// ===================================================================
// Complaint drawer — boss assigns; workers update status and add notes
// ===================================================================

export function ComplaintDrawer({ complaint, store, user, canAssign, onClose }) {
  const [status, setStatus] = useState(complaint.status);
  const [assignedTo, setAssignedTo] = useState(complaint.assignedTo || "");
  const [note, setNote] = useState("");

  const changed = status !== complaint.status || (assignedTo || null) !== complaint.assignedTo || note.trim();

  function save() {
    const patch = {};
    if (status !== complaint.status) patch.status = status;
    if (canAssign && (assignedTo || null) !== complaint.assignedTo) patch.assignedTo = assignedTo || null;
    store.updateComplaint(complaint.id, patch, note.trim() || null);
    onClose();
  }

  return (
    <Drawer
      onClose={onClose}
      title={complaint.subject}
      subtitle={`${complaint.id} · ${complaint.customer}`}
      footer={
        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="secondary" onClick={onClose} style={{ flex: 1 }}>
            Close
          </Button>
          <Button onClick={save} disabled={!changed} style={{ flex: 1 }}>
            Save changes
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: "1rem" }}>
        <ComplaintStatus status={complaint.status} />
        <PriorityBadge priority={complaint.priority} />
        <Badge tone="neutral">{complaint.type}</Badge>
      </div>

      <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, padding: "0.9rem 1rem", marginBottom: "1rem" }}>
        <p style={{ margin: 0, fontSize: 14, color: T.text, lineHeight: 1.6 }}>"{complaint.message}"</p>
        <p style={{ margin: "8px 0 0", fontSize: 12, color: T.muted }}>
          {complaint.customer} · {complaint.email} · {fmtDateTime(complaint.createdAt)}
          {complaint.ref && ` · Ref ${complaint.ref}`}
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: "1rem" }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>
          Status
          <Select value={status} onChange={setStatus} options={COMPLAINT_STATUSES} label="Status" style={{ width: "100%", marginTop: 6 }} />
        </label>
        <label style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>
          Assigned to
          {canAssign ? (
            <Select
              value={assignedTo}
              onChange={setAssignedTo}
              options={[{ value: "", label: "Unassigned" }, ...store.staff.filter((w) => w.role === "worker" && w.isActive).map((w) => ({ value: w.id, label: `${w.name}${w.title ? ` (${w.title})` : ""}` }))]}
              label="Assigned to"
              style={{ width: "100%", marginTop: 6 }}
            />
          ) : (
            <span style={{ display: "block", marginTop: 14, fontWeight: 500, color: T.text }}>{userName(complaint.assignedTo)}</span>
          )}
        </label>
      </div>

      <p style={{ ...eyebrowStyle, marginBottom: 8 }}>Notes & history</p>
      {complaint.notes.length === 0 ? (
        <p style={{ fontSize: 13, color: T.muted, margin: "0 0 1rem" }}>No notes yet.</p>
      ) : (
        <ol style={{ listStyle: "none", padding: 0, margin: "0 0 1rem", display: "flex", flexDirection: "column", gap: 10 }}>
          {complaint.notes.map((n, i) => (
            <li key={i} style={{ borderLeft: `2px solid ${T.line}`, paddingLeft: 12 }}>
              <p style={{ margin: 0, fontSize: 14, color: T.text }}>{n.text}</p>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>
                {userName(n.by)} · {fmtDateTime(n.at)}
              </p>
            </li>
          ))}
        </ol>
      )}

      <Field
        multiline
        rows={3}
        label={`Add a note as ${user.name}`}
        placeholder="What was done, or what happens next…"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </Drawer>
  );
}
