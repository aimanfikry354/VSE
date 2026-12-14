// Worker (staff) home screen: today's tasks. Products & stock live in ProductsSection.jsx and the
// service bookings board in BookingsSection.jsx.
import { T } from "../theme";
import { Button } from "../components/ui";
import { TODAY, nextOrderStatus } from "./adminData";
import { BookingStatus, OrderStatus, Panel, SectionHeader, StatTile } from "./AdminUI";
import { Stars } from "../reviews/ReviewUI";
import { relativeDay, shippedNotice } from "./format";
import { LOW_STOCK } from "./useAdminStore";

// ===================================================================
// Tasks — the worker's home screen
// ===================================================================

export function TasksSection({ store, user, go }) {
  const toPack = store.orders.filter((o) => o.status === "Paid");
  const toSend = store.orders.filter((o) => o.status === "Packed");
  const waiting = [...toPack, ...toSend].sort((a, b) => a.date - b.date);
  const complaints = store.complaints.filter((c) => c.shared && c.status === "Open" && !c.staffResponse).sort((a, b) => b.sharedAt - a.sharedAt);
  const reviews = store.reviews.filter((r) => !r.reply).sort((a, b) => b.createdAt - a.createdAt);
  const upcoming = store.bookings.filter((b) => ["Booked", "Received", "In progress", "Ready"].includes(b.status)).sort((a, b) => a.slot - b.slot);
  const toReview = store.bookings.filter((b) => b.status === "Awaiting review");

  return (
    <>
      <SectionHeader title={`Hi ${user.name}`} subtitle={`Here's what needs doing today, ${TODAY.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}.`} />

      <div style={tilesGrid}>
        <StatTile label="Orders to pack" value={toPack.length} icon="package" tone={toPack.length ? "warning" : "success"} />
        <StatTile label="Ready to ship / hand over" value={toSend.length} icon="arrowRight" tone="info" />
        <StatTile label="Service jobs open" value={upcoming.length} icon="calendar" />
        <StatTile label="Repair photos to price" value={toReview.length} icon="camera" tone={toReview.length ? "warning" : "success"} />
        <StatTile label="Low-stock products" value={store.lowStock.length} icon="alert" tone={store.lowStock.length ? "warning" : "success"} />
        <StatTile label="Reviews to reply to" value={reviews.length} icon="star" tone={reviews.length ? "info" : "success"} />
        <StatTile label="Complaints to review" value={complaints.length} icon="message" tone={complaints.length ? "danger" : "success"} />
      </div>

      <div className="mgr-grid" style={twoCol}>
        <Panel title="Orders waiting" subtitle="Oldest first" action={<Button variant="ghost" size="sm" onClick={() => go("orders")}>All orders</Button>}>
          {waiting.length === 0 ? (
            <p style={mutedText}>No orders waiting. Nice work!</p>
          ) : (
            waiting.slice(0, 6).map((o, i) => {
              const next = nextOrderStatus(o);
              return (
                <div key={o.id} style={{ ...listRow, borderBottom: i < Math.min(6, waiting.length) - 1 ? `1px solid ${T.line}` : "none" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={rowTitle}>{o.id} · {o.customer}</p>
                    <p style={rowSub}>{o.items.reduce((n, x) => n + x.qty, 0)} items · {o.delivery} · {relativeDay(o.date)}</p>
                  </div>
                  <OrderStatus status={o.status} />
                  <Button size="sm" onClick={() => store.advanceOrder(o.id).then(shippedNotice).catch((err) => window.alert(err.message))}>
                    {next === "Packed" ? "Pack" : next === "Shipped" ? "Ship" : "Ready"}
                  </Button>
                </div>
              );
            })
          )}
        </Panel>

        <Panel title="New reviews" subtitle="Newest first: reply on the product page" action={<Button variant="ghost" size="sm" onClick={() => go("reviews")}>All reviews</Button>}>
          {reviews.length === 0 ? (
            <p style={mutedText}>Every review has a reply.</p>
          ) : (
            reviews.slice(0, 5).map((r, i) => (
              <div key={r.id} style={{ ...listRow, borderBottom: i < Math.min(5, reviews.length) - 1 ? `1px solid ${T.line}` : "none" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ ...rowTitle, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.product}</p>
                  <p style={{ ...rowSub, display: "flex", alignItems: "center", gap: 6 }}>
                    <Stars value={r.rating} size={12} /> {r.customer} · {relativeDay(r.createdAt)}
                  </p>
                </div>
                <Button size="sm" iconRight="arrowRight" to={`/products/${encodeURIComponent(r.sku)}?review=${r.id}#reviews`}>
                  Reply
                </Button>
              </div>
            ))
          )}
        </Panel>
      </div>

      <div className="mgr-grid" style={twoCol}>
        <Panel title="Low stock" subtitle={`Options with fewer than ${LOW_STOCK} units`} action={<Button variant="ghost" size="sm" onClick={() => go("products")}>Products & stock</Button>}>
          {store.lowStock.slice(0, 6).map((p, i) => (
            <div key={p.sku} style={{ ...listRow, borderBottom: i < Math.min(6, store.lowStock.length) - 1 ? `1px solid ${T.line}` : "none" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={rowTitle}>{p.name}</p>
                <p style={rowSub}>
                  {p.variants.filter((v) => v.stock < LOW_STOCK).map((v) => `${v.label === "Standard" ? "" : `${v.label}: `}${v.stock} left`).join(" · ")}
                </p>
              </div>
            </div>
          ))}
          {store.lowStock.length === 0 && <p style={mutedText}>Everything is well stocked.</p>}
        </Panel>

        <Panel title="Upcoming service bookings" action={<Button variant="ghost" size="sm" onClick={() => go("bookings")}>All bookings</Button>}>
          {upcoming.slice(0, 5).map((b, i) => (
            <div key={b.code} style={{ ...listRow, borderBottom: i < Math.min(5, upcoming.length) - 1 ? `1px solid ${T.line}` : "none" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={rowTitle}>{b.customer} · {b.serviceLabel}</p>
                <p style={rowSub}>{b.itemName} · {relativeDay(b.slot)}, {b.time}</p>
              </div>
              <BookingStatus status={b.status} />
            </div>
          ))}
          {upcoming.length === 0 && <p style={mutedText}>No bookings in the queue.</p>}
        </Panel>
      </div>

      {complaints.length > 0 && (
        <Panel title="Complaints from the boss" subtitle="Read them and write your side" action={<Button variant="ghost" size="sm" onClick={() => go("complaints")}>All complaints</Button>}>
          {complaints.slice(0, 5).map((c, i) => (
            <div key={c.code} style={{ ...listRow, borderBottom: i < Math.min(5, complaints.length) - 1 ? `1px solid ${T.line}` : "none" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={rowTitle}>{c.subject}</p>
                <p style={rowSub}>
                  {c.topic}
                  {c.staffName ? ` · about ${c.staffName}` : ""} · shared {relativeDay(c.sharedAt).toLowerCase()}
                </p>
              </div>
              <Button size="sm" iconRight="arrowRight" onClick={() => go("complaints")}>
                Review
              </Button>
            </div>
          ))}
        </Panel>
      )}
    </>
  );
}

// ===================================================================
// Shared layout
// ===================================================================

const tilesGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: "1.25rem" };
const twoCol = { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "1.25rem", marginBottom: "1.25rem" };
const listRow = { display: "flex", alignItems: "center", gap: 10, padding: "10px 0" };
const rowTitle = { margin: 0, fontSize: 14, fontWeight: 600, color: T.ink };
const rowSub = { margin: "2px 0 0", fontSize: 12, color: T.muted };
const mutedText = { fontSize: 14, color: T.muted, margin: 0 };
