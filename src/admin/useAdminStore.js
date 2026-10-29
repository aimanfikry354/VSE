// All admin data and actions, loaded from and saved to MySQL through the API.
// Complaints, service bookings and supplier purchase orders are connected in steps 2–3 (empty until then).
// Notifications are derived from the data (pending approvals, orders to pack, low stock…).
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { finalPrice } from "../data/catalog.js";
import { TODAY, nextOrderStatus, rememberUser } from "./adminData.js";

export const LOW_STOCK = 5;

const DAY = 24 * 60 * 60 * 1000;

function toDate(v) {
  return v ? new Date(v) : null;
}

function isoDay(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Everything the admin needs, normalised to the shapes the sections use
async function fetchAdminData(token, role) {
  const auth = { token };
  const [{ staff }, { products }, { requests }, { suppliers }, { orders }] = await Promise.all([
    api.get("/admin/staff", auth),
    api.get("/admin/products", auth),
    api.get("/admin/price-requests", auth),
    api.get("/admin/suppliers", auth),
    api.get("/admin/orders", auth),
  ]);
  for (const s of staff) rememberUser(s.id, s.name, s.role);
  const activity = role === "boss" ? (await api.get("/admin/activity", auth)).activity : [];

  return {
    staff: staff.map((s) => ({ ...s, createdAt: toDate(s.createdAt), lastLoginAt: toDate(s.lastLoginAt) })),
    products: products.map((p) => ({ ...p, lastRestocked: toDate(p.lastRestocked) })),
    suppliers,
    requests: requests.map((r) => ({ ...r, requestedAt: toDate(r.requestedAt), reviewedAt: toDate(r.reviewedAt) })),
    orders: orders.map((o) => ({ ...o, date: toDate(o.date), updatedAt: toDate(o.updatedAt) })),
    activity: activity.map((a) => ({ at: toDate(a.at), by: a.userId, name: a.name, role: a.role, type: a.type, text: a.text })),
  };
}

export function useAdminStore(user, { token, onCatalogChange } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [readIds, setReadIds] = useState(() => new Set());
  const opts = { token };

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      setData(await fetchAdminData(token, user.role));
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, [token, user.role]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetchAdminData(token, user.role)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [token, user.role]);

  // After a change the shop should see (stock, prices, products), refresh both
  async function afterChange({ catalog = false } = {}) {
    await refresh();
    if (catalog) onCatalogChange?.();
  }

  const products = data?.products ?? [];
  const orders = data?.orders ?? [];
  const requests = data?.requests ?? [];
  const staff = data?.staff ?? [];
  const product = (sku) => products.find((p) => p.sku === sku);

  // --- Orders ---
  async function advanceOrder(id) {
    const order = orders.find((o) => o.id === id);
    const next = nextOrderStatus(order);
    if (!next) return;
    await api.post(`/admin/orders/${encodeURIComponent(id)}/status`, { status: next }, opts);
    await afterChange();
  }

  async function cancelOrder(id) {
    await api.post(`/admin/orders/${encodeURIComponent(id)}/status`, { status: "Cancelled" }, opts);
    await afterChange({ catalog: true }); // stock was returned
  }

  // --- Inventory ---
  async function restock({ sku, variant, qty, date, supplier, unitCost, type = "restock", note = null }) {
    const supplierId = (data?.suppliers ?? []).find((s) => s.name === supplier)?.id ?? null;
    await api.post("/admin/restock", { sku, variant, qty, date: isoDay(date), supplierId, unitCost, type, note }, opts);
    await afterChange({ catalog: true });
  }

  async function loadHistory(sku) {
    const res = await api.get(`/admin/products/${encodeURIComponent(sku)}/history`, opts);
    const TYPE = { initial: "Opening stock", restock: "Restock", purchase_order: "Purchase order", adjustment: "Adjustment", sale: "Sale", return: "Returned (cancelled order)" };
    return {
      movements: res.movements.map((m) => ({
        id: m.id,
        variant: m.variant,
        qty: m.qty,
        date: toDate(m.date),
        type: TYPE[m.type] + (m.note && !["initial", "sale", "return"].includes(m.type) ? ` · ${m.note}` : ""),
        supplier: m.supplier || (m.type === "sale" || m.type === "return" ? m.note : "—"),
        unitCost: m.unitCost,
        byName: m.byName || "—",
      })),
      prices: res.prices.map((h) => ({ ...h, date: toDate(h.date) })),
    };
  }

  // --- Prices: workers request, boss approves ---
  async function requestPriceChange({ sku, newPrice, newSale, reason }) {
    await api.post("/admin/price-requests", { sku, newPrice, newSale, reason }, opts);
    await afterChange();
  }

  async function reviewPriceRequest(id, approve, note) {
    await api.post(`/admin/price-requests/${id}/review`, { approve, note }, opts);
    await afterChange({ catalog: true });
  }

  // --- Products ---
  async function saveProduct(payload, isNew) {
    if (isNew) await api.post("/admin/products", payload, opts);
    else await api.put(`/admin/products/${encodeURIComponent(payload.sku)}`, payload, opts);
    await afterChange({ catalog: true });
  }

  async function uploadImage(sku, file) {
    const form = new FormData();
    form.append("image", file);
    await api.upload(`/admin/products/${encodeURIComponent(sku)}/image`, form, opts);
    await afterChange({ catalog: true });
  }

  // --- Staff account (boss) ---
  async function updateStaff(id, patch) {
    await api.put(`/admin/staff/${id}`, patch, opts);
    await afterChange();
  }

  // --- Derived ---
  const totalStockOf = (p) => p.variants.reduce((s, v) => s + v.stock, 0);
  const lowStock = products.filter((p) => p.isActive !== false && p.variants.some((v) => v.stock < LOW_STOCK));
  const lastRestocked = (sku) => product(sku)?.lastRestocked ?? null;

  // Notifications from the current data, for this user's role
  const notifications = [];
  if (user.role === "boss") {
    for (const r of requests.filter((x) => x.status === "Pending")) {
      notifications.push({ id: `pcr-${r.id}`, text: `${r.requestedByName} asks to change the price of ${r.productName}`, section: "approvals", at: r.requestedAt });
    }
    const today = orders.filter((o) => o.date >= new Date(TODAY.getTime() - DAY));
    if (today.length) notifications.push({ id: `orders-${today.length}`, text: `${today.length} new order${today.length > 1 ? "s" : ""} in the last 24 hours`, section: "overview", at: today[0].date });
  } else {
    const toPack = orders.filter((o) => o.status === "Paid");
    if (toPack.length) notifications.push({ id: `pack-${toPack.map((o) => o.id).join()}`, text: `${toPack.length} order${toPack.length > 1 ? "s" : ""} waiting to be packed`, section: "orders", at: toPack[0].date });
    for (const r of requests.filter((x) => x.requestedBy === user.id && x.status !== "Pending" && x.reviewedAt > new Date(TODAY.getTime() - 7 * DAY))) {
      notifications.push({ id: `pcr-${r.id}-${r.status}`, text: `${r.reviewedByName} ${r.status.toLowerCase()} your price change for ${r.productName}`, section: "prices", at: r.reviewedAt });
    }
  }
  const notificationList = notifications.map((n) => ({ ...n, to: user.role, read: readIds.has(n.id) }));

  function markRead(id) {
    setReadIds((prev) => new Set(prev).add(id));
  }

  function markAllRead() {
    setReadIds((prev) => new Set([...prev, ...notifications.map((n) => n.id)]));
  }

  return {
    loading: !data && !error,
    error,
    refresh,
    products,
    suppliers: data?.suppliers ?? [],
    staff,
    orders,
    priceRequests: requests,
    activity: data?.activity ?? [],
    notifications: notificationList,
    // Connected in steps 2–3
    complaints: [],
    bookings: [],
    purchaseOrders: [],
    lowStock,
    totalStockOf,
    lastRestocked,
    finalPriceOf: finalPrice,
    advanceOrder,
    cancelOrder,
    restock,
    loadHistory,
    requestPriceChange,
    reviewPriceRequest,
    saveProduct,
    uploadImage,
    updateStaff,
    markRead,
    markAllRead,
  };
}
