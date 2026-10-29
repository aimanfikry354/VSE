// Worker (staff) sections: today's tasks, inventory with dates, price change requests,
// supplier purchase orders and service bookings (the last two are connected in steps 2–3).
import { useEffect, useState } from "react";
import { T, eyebrowStyle } from "../theme";
import { Badge, Button, Callout, Drawer, Field, Modal, Tabs } from "../components/ui";
import { CATEGORIES, brandName, categoryName, finalPrice, hasOptions } from "../data/catalog";
import { TODAY, costPrice, nextOrderStatus, supplierFor } from "./adminData";
import {
  BookingStatus,
  ExportButton,
  NotConnectedYet,
  OrderStatus,
  Panel,
  RequestStatus,
  SearchBox,
  SectionHeader,
  Select,
  StatTile,
  StockLevel,
  Table,
  TableWrap,
  Td,
  Th,
} from "./AdminUI";
import { ComplaintCard } from "./BossSections";
import { ComplaintDrawer } from "./SharedSections";
import { downloadCSV, fmtDate, relativeDay, rm } from "./format";
import { LOW_STOCK } from "./useAdminStore";

function isoDate(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fromIsoDate(s) {
  return new Date(`${s}T12:00:00`);
}

function optionText(variant) {
  return variant && variant !== "Standard" ? ` (${variant})` : "";
}

// ===================================================================
// Tasks — the worker's home screen
// ===================================================================

export function TasksSection({ store, user, go }) {
  const [openId, setOpenId] = useState(null);
  const toPack = store.orders.filter((o) => o.status === "Paid");
  const toSend = store.orders.filter((o) => o.status === "Packed");
  const waiting = [...toPack, ...toSend].sort((a, b) => a.date - b.date);
  const myComplaints = store.complaints.filter((c) => c.assignedTo === user.id && c.status !== "Resolved");
  const upcoming = store.bookings.filter((b) => ["Pending", "In Progress"].includes(b.status)).sort((a, b) => a.date - b.date);
  const myRequests = store.priceRequests.filter((r) => r.requestedBy === user.id && r.status === "Pending");
  const selected = store.complaints.find((c) => c.id === openId);

  return (
    <>
      <SectionHeader title={`Hi ${user.name}`} subtitle={`Here's what needs doing today, ${TODAY.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}.`} />

      <div style={tilesGrid}>
        <StatTile label="Orders to pack" value={toPack.length} icon="package" tone={toPack.length ? "warning" : "success"} />
        <StatTile label="Ready to ship / hand over" value={toSend.length} icon="arrowRight" tone="info" />
        <StatTile label="Bookings in queue" value={upcoming.length} icon="calendar" />
        <StatTile label="Low-stock products" value={store.lowStock.length} icon="alert" tone={store.lowStock.length ? "warning" : "success"} />
        <StatTile label="My open complaints" value={myComplaints.length} icon="user" tone={myComplaints.length ? "danger" : "success"} />
      </div>

      <div className="ad-grid" style={twoCol}>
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
                  <Button size="sm" onClick={() => store.advanceOrder(o.id).catch((err) => window.alert(err.message))}>
                    {next === "Packed" ? "Pack" : next === "Shipped" ? "Ship" : "Ready"}
                  </Button>
                </div>
              );
            })
          )}
        </Panel>

        <Panel title="Complaints assigned to you">
          {myComplaints.length === 0 ? (
            <p style={mutedText}>No open complaints assigned to you.</p>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {myComplaints.map((c) => (
                <ComplaintCard key={c.id} complaint={c} onOpen={() => setOpenId(c.id)} />
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="ad-grid" style={twoCol}>
        <Panel title="Low stock" subtitle={`Options with fewer than ${LOW_STOCK} units`} action={<Button variant="ghost" size="sm" onClick={() => go("inventory")}>Inventory</Button>}>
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
            <div key={b.id} style={{ ...listRow, borderBottom: i < Math.min(5, upcoming.length) - 1 ? `1px solid ${T.line}` : "none" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={rowTitle}>{b.customer} · {b.service}</p>
                <p style={rowSub}>{b.detail} · {relativeDay(b.date)}, {b.date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</p>
              </div>
              <BookingStatus status={b.status} />
            </div>
          ))}
          {upcoming.length === 0 && <p style={mutedText}>No bookings in the queue.</p>}
        </Panel>
      </div>

      {myRequests.length > 0 && (
        <Callout tone="info" icon="hourglass" title="Waiting for the boss">
          {myRequests.length} of your price change request{myRequests.length > 1 ? "s are" : " is"} waiting for approval.
        </Callout>
      )}

      {selected && <ComplaintDrawer key={selected.id} complaint={selected} store={store} user={user} canAssign={false} onClose={() => setOpenId(null)} />}
    </>
  );
}

// ===================================================================
// Inventory — stock per option, last restocked date, restock & history
// ===================================================================

export function InventorySection({ store }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [level, setLevel] = useState("all");
  const [restocking, setRestocking] = useState(null);
  const [history, setHistory] = useState(null);

  const q = search.trim().toLowerCase();
  const base = store.products.filter(
    (p) => (category === "all" || p.category === category) && (!q || `${p.name} ${p.sku} ${brandName(p.brand)}`.toLowerCase().includes(q))
  );
  const isOut = (p) => p.variants.some((v) => v.stock <= 0);
  const isLow = (p) => p.variants.some((v) => v.stock < LOW_STOCK);
  const levelTabs = [
    { id: "all", label: "All", count: base.length },
    { id: "low", label: "Low stock", count: base.filter(isLow).length },
    { id: "out", label: "Out of stock", count: base.filter(isOut).length },
  ];
  const rows = base.filter((p) => level === "all" || (level === "low" ? isLow(p) : isOut(p)));

  function exportCSV() {
    downloadCSV(
      "vse-inventory.csv",
      ["SKU", "Product", "Brand", "Category", "Option", "Stock", "Last restocked", "Cost price (RM)", "Selling price (RM)"],
      store.products.flatMap((p) =>
        p.variants.map((v) => [p.sku, p.name, brandName(p.brand), categoryName(p.category, true), v.label, v.stock, fmtDate(store.lastRestocked(p.sku)), costPrice(p)?.toFixed(2) ?? "", finalPrice(p).toFixed(2)])
      )
    );
  }

  return (
    <>
      <SectionHeader title="Inventory" subtitle="Stock per size, grip or colour, with the date each product was last restocked." actions={<ExportButton onClick={exportCSV} />} />

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: "1rem" }}>
        <SearchBox value={search} onChange={setSearch} placeholder="Search product, SKU or brand…" />
        <Select
          value={category}
          onChange={setCategory}
          label="Category"
          options={[{ value: "all", label: "All categories" }, ...CATEGORIES.map((c) => ({ value: c.id, label: c.name }))]}
        />
        <Tabs tabs={levelTabs} active={level} onChange={setLevel} />
      </div>

      <TableWrap maxHeight="70vh">
        <Table minWidth={880}>
          <thead>
            <tr>
              <Th>Product</Th>
              <Th>Options & stock</Th>
              <Th>Total</Th>
              <Th>Last restocked</Th>
              <Th align="right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <Td colSpan={5} muted style={{ textAlign: "center", padding: "2rem" }}>No products match these filters.</Td>
              </tr>
            )}
            {rows.map((p) => {
              const last = store.lastRestocked(p.sku);
              return (
                <tr key={p.sku} className="ad-row">
                  <Td>
                    <span style={{ fontWeight: 600, color: T.ink }}>{p.name}</span>
                    {p.isActive === false && (
                      <span style={{ marginLeft: 8 }}>
                        <Badge tone="neutral">Hidden</Badge>
                      </span>
                    )}
                    <div style={{ fontSize: 12, color: T.faint }}>
                      {p.sku} · {brandName(p.brand)} · {categoryName(p.category, true)}
                    </div>
                  </Td>
                  <Td>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxWidth: 360 }}>
                      {p.variants.map((v) => (
                        <span
                          key={v.label}
                          style={{
                            fontSize: 12,
                            padding: "2px 8px",
                            borderRadius: 6,
                            border: `1px solid ${v.stock <= 0 ? "#FECACA" : v.stock < LOW_STOCK ? T.warningLine : T.line}`,
                            background: v.stock <= 0 ? T.dangerSoft : v.stock < LOW_STOCK ? T.warningSoft : T.subtle,
                            color: v.stock <= 0 ? T.danger : v.stock < LOW_STOCK ? "#92400E" : T.text,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {v.label === "Standard" ? "Stock" : v.label}: <strong>{v.stock}</strong>
                        </span>
                      ))}
                    </div>
                  </Td>
                  <Td>
                    <StockLevel stock={store.totalStockOf(p)} low={LOW_STOCK} />
                  </Td>
                  <Td muted>
                    {fmtDate(last)}
                    {last && <div style={{ fontSize: 12, color: T.faint }}>{relativeDay(last)}</div>}
                  </Td>
                  <Td align="right">
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      <Button size="sm" variant="secondary" onClick={() => setHistory(p)}>
                        History
                      </Button>
                      <Button size="sm" icon="plus" onClick={() => setRestocking(p)}>
                        Restock
                      </Button>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableWrap>

      {restocking && <RestockModal key={restocking.sku} product={restocking} store={store} onClose={() => setRestocking(null)} />}
      {history && <StockHistoryDrawer product={history} store={store} onClose={() => setHistory(null)} />}
    </>
  );
}

function RestockModal({ product, store, onClose }) {
  const current = store.products.find((p) => p.sku === product.sku);
  const [variant, setVariant] = useState(current.variants[0].label);
  const [qty, setQty] = useState("");
  const [date, setDate] = useState(isoDate(TODAY));
  const [supplier, setSupplier] = useState(supplierFor(product.brand));
  const [unitCost, setUnitCost] = useState(costPrice(product) == null ? "" : String(costPrice(product)));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const stockNow = current.variants.find((v) => v.label === variant).stock;

  async function submit(e) {
    e.preventDefault();
    const n = parseInt(qty, 10);
    if (!n || n <= 0) return setError("Enter how many units arrived.");
    if (!date) return setError("Choose the date the stock arrived.");
    if (!(parseFloat(unitCost) >= 0)) return setError("Enter the cost price per unit.");
    setSaving(true);
    try {
      await store.restock({ sku: product.sku, variant, qty: n, date: fromIsoDate(date), supplier, unitCost: parseFloat(unitCost) });
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal onClose={onClose} maxWidth={480}>
      <h2 style={modalTitle}>Restock</h2>
      <p style={{ fontSize: 14, color: T.muted, margin: "4px 0 1.25rem" }}>
        {product.name} · {product.sku}
      </p>
      {error && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="danger" icon="alert">{error}</Callout>
        </div>
      )}
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {hasOptions(current) && (
          <label style={labelText}>
            Option
            <Select
              value={variant}
              onChange={setVariant}
              label="Option"
              options={current.variants.map((v) => ({ value: v.label, label: `${v.label} — ${v.stock} in stock` }))}
              style={{ width: "100%", marginTop: 6 }}
            />
          </label>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Quantity received" type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} hint={`Now: ${stockNow} in stock`} />
          <Field label="Date received" type="date" value={date} max={isoDate(TODAY)} onChange={(e) => setDate(e.target.value)} />
        </div>
        <label style={labelText}>
          Supplier
          <Select value={supplier} onChange={setSupplier} label="Supplier" options={store.suppliers.map((s) => s.name)} style={{ width: "100%", marginTop: 6 }} />
        </label>
        <Field label="Cost price per unit (RM)" type="number" min="0" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} hint={`Selling price ${rm(finalPrice(current))}`} />
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <Button variant="secondary" onClick={onClose} style={{ flex: 1 }}>Cancel</Button>
          <Button type="submit" icon="plus" disabled={saving} style={{ flex: 1 }}>{saving ? "Saving…" : "Add stock"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function StockHistoryDrawer({ product, store, onClose }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState("");

  // Loads the stock movements and price changes from MySQL
  useEffect(() => {
    let cancelled = false;
    store
      .loadHistory(product.sku)
      .then((h) => !cancelled && setHistory(h))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
    // Reload only when a different product is opened (store is a new object every render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.sku]);

  return (
    <Drawer onClose={onClose} title={product.name} subtitle={`${product.sku} · stock & price history`}>
      {error && <Callout tone="danger" icon="alert">{error}</Callout>}
      {!history && !error && <p style={mutedText}>Loading…</p>}
      {history && (
        <>
          <p style={{ ...eyebrowStyle, margin: "0.5rem 0 8px" }}>Stock received</p>
          {history.movements.length === 0 && <p style={mutedText}>No stock movements recorded.</p>}
          {history.movements.map((m) => (
            <div key={m.id} style={{ ...listRow, borderBottom: `1px solid ${T.line}` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={rowTitle}>
                  {m.qty > 0 ? "+" : ""}
                  {m.qty}
                  {optionText(m.variant)}
                </p>
                <p style={rowSub}>
                  {m.type} · {m.supplier}
                  {m.unitCost != null && ` · ${rm(m.unitCost)} each`} · by {m.byName}
                </p>
              </div>
              <span style={{ fontSize: 13, color: T.muted, whiteSpace: "nowrap" }}>{fmtDate(m.date)}</span>
            </div>
          ))}
          <p style={{ ...eyebrowStyle, margin: "1.5rem 0 8px" }}>Price changes</p>
          {history.prices.length === 0 && <p style={mutedText}>No price changes recorded.</p>}
          {history.prices.map((h, i) => (
            <div key={i} style={{ ...listRow, borderBottom: `1px solid ${T.line}` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={rowTitle}>
                  {rm(h.oldSale ?? h.oldPrice)} → {rm(h.newSale ?? h.newPrice)}
                  {h.newSale && <span style={{ color: T.danger }}> (sale)</span>}
                </p>
                <p style={rowSub}>Requested by {h.byName || "—"} · approved by {h.approvedByName || "—"}</p>
              </div>
              <span style={{ fontSize: 13, color: T.muted, whiteSpace: "nowrap" }}>{fmtDate(h.date)}</span>
            </div>
          ))}
        </>
      )}
    </Drawer>
  );
}

// ===================================================================
// Prices — workers propose changes; the boss approves them
// ===================================================================

export function PricesSection({ store, user }) {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const q = search.trim().toLowerCase();
  const pendingFor = (sku) => store.priceRequests.find((r) => r.sku === sku && r.status === "Pending");
  const rows = store.products.filter((p) => !q || `${p.name} ${p.sku} ${brandName(p.brand)}`.toLowerCase().includes(q));
  const myRequests = store.priceRequests.filter((r) => r.requestedBy === user.id);

  return (
    <>
      <SectionHeader title="Prices" subtitle="Propose a new selling price or sale price. Changes apply after the boss approves them." />

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: "1rem" }}>
        <SearchBox value={search} onChange={setSearch} placeholder="Search product, SKU or brand…" />
      </div>

      <TableWrap maxHeight="60vh">
        <Table minWidth={760}>
          <thead>
            <tr>
              <Th>Product</Th>
              <Th align="right">Cost</Th>
              <Th align="right">Selling price</Th>
              <Th align="right">Margin</Th>
              <Th>Status</Th>
              <Th align="right">Action</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const pending = pendingFor(p.sku);
              const sell = finalPrice(p);
              const margin = costPrice(p) == null ? null : ((sell - costPrice(p)) / sell) * 100;
              return (
                <tr key={p.sku} className="ad-row">
                  <Td>
                    <span style={{ fontWeight: 600, color: T.ink }}>{p.name}</span>
                    <div style={{ fontSize: 12, color: T.faint }}>{p.sku} · {brandName(p.brand)}</div>
                  </Td>
                  <Td align="right" num muted>{costPrice(p) == null ? "—" : rm(costPrice(p))}</Td>
                  <Td align="right" num>
                    {p.salePrice ? (
                      <>
                        <strong style={{ color: T.danger }}>{rm(p.salePrice)}</strong>
                        <div style={{ fontSize: 12, color: T.faint, textDecoration: "line-through" }}>{rm(p.price)}</div>
                      </>
                    ) : (
                      <strong style={{ color: T.ink }}>{rm(p.price)}</strong>
                    )}
                  </Td>
                  <Td align="right" num muted>{margin == null ? "—" : `${margin.toFixed(0)}%`}</Td>
                  <Td>{pending ? <RequestStatus status="Pending" /> : p.salePrice ? <Badge tone="danger">On sale</Badge> : <span style={{ color: T.faint }}>—</span>}</Td>
                  <Td align="right">
                    <Button size="sm" variant="secondary" icon="tag" disabled={Boolean(pending)} onClick={() => setEditing(p)}>
                      {pending ? "Awaiting approval" : "Request change"}
                    </Button>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableWrap>

      <h2 style={{ fontSize: 16, fontWeight: 700, color: T.ink, margin: "2rem 0 0.75rem" }}>My requests</h2>
      <TableWrap>
        <Table minWidth={680}>
          <thead>
            <tr>
              <Th>Request</Th>
              <Th>Product</Th>
              <Th>Proposed</Th>
              <Th>Sent</Th>
              <Th>Status</Th>
              <Th>Boss's note</Th>
            </tr>
          </thead>
          <tbody>
            {myRequests.length === 0 && (
              <tr>
                <Td colSpan={6} muted style={{ textAlign: "center", padding: "1.5rem" }}>You haven't requested any price changes yet.</Td>
              </tr>
            )}
            {myRequests.map((r) => (
              <tr key={r.id} className="ad-row">
                <Td muted>{r.id}</Td>
                <Td>{store.products.find((p) => p.sku === r.sku)?.name ?? r.productName}</Td>
                <Td num>{r.newSale ? `${rm(r.newSale)} sale (from ${rm(r.newPrice)})` : rm(r.newPrice)}</Td>
                <Td muted>{fmtDate(r.requestedAt)}</Td>
                <Td><RequestStatus status={r.status} /></Td>
                <Td muted>{r.reviewNote || "—"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableWrap>

      {editing && <PriceRequestModal key={editing.sku} product={editing} store={store} onClose={() => setEditing(null)} />}
    </>
  );
}

function PriceRequestModal({ product, store, onClose }) {
  const [price, setPrice] = useState(String(product.price));
  const [sale, setSale] = useState(product.salePrice ? String(product.salePrice) : "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const cost = costPrice(product);
  const newPrice = parseFloat(price);
  const newSale = sale === "" ? null : parseFloat(sale);
  const effective = newSale ?? newPrice;
  const margin = effective > 0 && cost != null ? ((effective - cost) / effective) * 100 : null;

  async function submit(e) {
    e.preventDefault();
    if (!(newPrice > 0)) return setError("Enter a valid selling price.");
    if (newSale !== null && !(newSale > 0 && newSale < newPrice)) return setError("The sale price must be lower than the selling price.");
    if (newPrice === product.price && newSale === (product.salePrice ?? null)) return setError("The new price is the same as the current price.");
    if (!reason.trim()) return setError("Give the boss a short reason for the change.");
    setSaving(true);
    try {
      await store.requestPriceChange({ sku: product.sku, newPrice, newSale, reason: reason.trim() });
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal onClose={onClose} maxWidth={480}>
      <h2 style={modalTitle}>Request a price change</h2>
      <p style={{ fontSize: 14, color: T.muted, margin: "4px 0 1.25rem" }}>
        {product.name} · current {product.salePrice ? `${rm(product.salePrice)} (sale, was ${rm(product.price)})` : rm(product.price)}{cost != null && ` · cost ${rm(cost)}`}
      </p>
      {error && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="danger" icon="alert">{error}</Callout>
        </div>
      )}
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Selling price (RM)" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
          <Field label="Sale price (RM)" type="number" min="0" step="0.01" placeholder="No sale" value={sale} onChange={(e) => setSale(e.target.value)} hint="Leave empty for no sale" />
        </div>
        {margin !== null && (
          <Callout tone={margin < 15 ? "warning" : "neutral"} icon={margin < 15 ? "alert" : "info"}>
            Customers would pay <strong>{rm(effective)}</strong> · margin {margin.toFixed(0)}%{margin < 15 && " — below the 15% guideline"}
          </Callout>
        )}
        <Field multiline rows={3} label="Reason" placeholder="e.g. Supplier price increase, slow-moving stock, competitor price…" value={reason} onChange={(e) => setReason(e.target.value)} />
        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="secondary" onClick={onClose} style={{ flex: 1 }}>Cancel</Button>
          <Button type="submit" iconRight="arrowRight" disabled={saving} style={{ flex: 1 }}>{saving ? "Sending…" : "Send for approval"}</Button>
        </div>
      </form>
    </Modal>
  );
}

// ===================================================================
// Supplier purchases — order stock from suppliers, then receive it
// ===================================================================


export function PurchasesSection() {
  return (
    <NotConnectedYet
      title="Supplier purchases"
      subtitle="Stock ordered from suppliers. For now, record deliveries with Inventory → Restock."
      icon="cart"
      step={3}
      what="Purchase orders to suppliers"
    />
  );
}


// ===================================================================
// Service bookings — stringing & repairs
// ===================================================================

export function BookingsSection() {
  return (
    <NotConnectedYet
      title="Service bookings"
      subtitle="Stringing and repair jobs booked by customers."
      icon="calendar"
      step={2}
      what="Stringing and repair bookings made on the Book Service page"
    />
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
const labelText = { fontSize: 13, fontWeight: 600, color: T.ink };
const modalTitle = { fontSize: 20, fontWeight: 700, color: T.ink, margin: 0 };
