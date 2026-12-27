// All admin data and actions, loaded from and saved to MySQL through the API.
// Notifications are derived from the data (new orders, orders to pack, new complaints, reviews to answer…); each has a
// section to open and an action label for its shortcut button.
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

// A booking's drop-off time as a Date ("2026-10-30" + "2:00 PM"; null while a repair waits for its quote),
// its pick-up day, plus Date objects for its timeline and quote
function normaliseBooking(b) {
  let slot = null;
  if (b.date && b.time) {
    const [hm, ampm] = b.time.split(" ");
    let [h, m] = hm.split(":").map(Number);
    if (ampm === "PM" && h !== 12) h += 12;
    slot = new Date(`${b.date}T00:00:00`);
    slot.setHours(h, m, 0, 0);
  }
  return {
    ...b,
    slot,
    pickup: b.pickupDate ? new Date(`${b.pickupDate}T12:00:00`) : null,
    quote: b.quote && { ...b.quote, at: toDate(b.quote.at), expiresAt: toDate(b.quote.expiresAt) },
    history: b.history.map((x) => ({ ...x, at: toDate(x.at) })),
    updatedAt: toDate(b.updatedAt),
    createdAt: toDate(b.createdAt),
  };
}

// Everything the admin needs, normalised to the shapes the sections use
async function fetchAdminData(token, role) {
  const auth = { token };
  const [{ staff }, { products }, { suppliers }, { orders }, { bookings }, { complaints }, { reviews }] = await Promise.all([
    api.get("/admin/staff", auth),
    api.get("/admin/products", auth),
    api.get("/admin/suppliers", auth),
    api.get("/admin/orders", auth),
    api.get("/admin/bookings", auth),
    api.get("/admin/complaints", auth),
    api.get("/admin/reviews", auth),
  ]);
  for (const s of staff) rememberUser(s.id, s.name, s.role);
  const activity = role === "boss" ? (await api.get("/admin/activity", auth)).activity : [];
  const withdrawals = role === "boss" ? (await api.get("/admin/withdrawals", auth)).withdrawals : [];

  return {
    staff: staff.map((s) => ({ ...s, createdAt: toDate(s.createdAt), lastLoginAt: toDate(s.lastLoginAt) })),
    products: products.map((p) => ({ ...p, lastRestocked: toDate(p.lastRestocked) })),
    suppliers,
    orders: orders.map((o) => ({ ...o, date: toDate(o.date), updatedAt: toDate(o.updatedAt) })),
    bookings: bookings.map(normaliseBooking),
    complaints: complaints.map((c) => ({ ...c, createdAt: toDate(c.createdAt), sharedAt: toDate(c.sharedAt), staffResponseAt: toDate(c.staffResponseAt), resolvedAt: toDate(c.resolvedAt) })),
    reviews: reviews.map((r) => ({ ...r, createdAt: toDate(r.createdAt), repliedAt: toDate(r.repliedAt), editedAt: toDate(r.editedAt) })),
    withdrawals: withdrawals.map((w) => ({ ...w, createdAt: toDate(w.createdAt), processedAt: toDate(w.processedAt) })),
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
  const staff = data?.staff ?? [];
  const product = (sku) => products.find((p) => p.sku === sku);

  // --- Orders ---
  async function advanceOrder(id) {
    const order = orders.find((o) => o.id === id);
    const next = nextOrderStatus(order);
    if (!next) return;
    // Shipped: the answer says which courier and tracking number were given → { courier, trackingNo }
    const result = await api.post(`/admin/orders/${encodeURIComponent(id)}/status`, { status: next }, opts);
    await afterChange();
    return result;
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

  // --- Products ---
  async function saveProduct(payload, isNew) {
    if (isNew) await api.post("/admin/products", payload, opts);
    else await api.put(`/admin/products/${encodeURIComponent(payload.sku)}`, payload, opts);
    await afterChange({ catalog: true });
  }

  // --- Service bookings ---
  async function updateBooking(code, { status, note, extraCharge, refundTo }) {
    await api.post(`/admin/bookings/${encodeURIComponent(code)}/status`, { status, note, extraCharge, refundTo }, opts);
    await afterChange();
  }

  // Several jobs at once (the job list's "Move to next step"): [{ code, status }], one refresh at the end.
  // Stops at the first error; the ones before it stay moved. → number moved
  async function moveBookings(moves) {
    let done = 0;
    try {
      for (const m of moves) {
        await api.post(`/admin/bookings/${encodeURIComponent(m.code)}/status`, { status: m.status }, opts);
        done++;
      }
    } finally {
      if (done) await afterChange();
    }
    return done;
  }

  // Missed stringing drop-off: cancel as a no-show (labour kept, the rest refunded) → { kept, refunded }
  async function markNoShow(code, note) {
    const result = await api.post(`/admin/bookings/${encodeURIComponent(code)}/no-show`, { note }, opts);
    await afterChange();
    return result;
  }

  // Repairs: { amount, days, note } sends a price; { repairable: false, note } says it can't be fixed
  async function quoteBooking(code, body) {
    await api.post(`/admin/bookings/${encodeURIComponent(code)}/quote`, body, opts);
    await afterChange();
  }

  async function changePickup(code, pickupDate, pickupTime, note) {
    await api.post(`/admin/bookings/${encodeURIComponent(code)}/pickup`, { pickupDate: isoDay(pickupDate), pickupTime, note }, opts);
    await afterChange();
  }

  async function deleteProduct(sku) {
    await api.del(`/admin/products/${encodeURIComponent(sku)}`, opts);
    await afterChange({ catalog: true });
  }

  async function uploadImage(sku, file) {
    const form = new FormData();
    form.append("image", file);
    await api.upload(`/admin/products/${encodeURIComponent(sku)}/image`, form, opts);
    await afterChange({ catalog: true });
  }

  // Gallery photos: add several at once (the first becomes the main photo if there is none yet),
  // make one the main photo, or remove one. photoId null = the main photo.
  async function uploadImages(sku, files) {
    const form = new FormData();
    for (const f of files) form.append("images", f);
    await api.upload(`/admin/products/${encodeURIComponent(sku)}/images`, form, opts);
    await afterChange({ catalog: true });
  }

  async function makeMainImage(sku, photoId) {
    await api.post(`/admin/products/${encodeURIComponent(sku)}/images/${photoId}/main`, {}, opts);
    await afterChange({ catalog: true });
  }

  async function removeImage(sku, photoId) {
    const path = photoId == null ? "image" : `images/${photoId}`;
    await api.del(`/admin/products/${encodeURIComponent(sku)}/${path}`, opts);
    await afterChange({ catalog: true });
  }

  // --- Reviews: the shop's reply under a review ("" removes it) ---
  async function replyReview(id, reply) {
    await api.put(`/admin/reviews/${id}/reply`, { reply }, opts);
    await afterChange();
  }

  // --- Complaints ---
  // Boss: share with the staff section (with a note for staff) or take it back
  async function shareComplaint(code, shared, note) {
    await api.post(`/admin/complaints/${encodeURIComponent(code)}/share`, { shared, note }, opts);
    await afterChange();
  }

  // Boss: answer the customer and close it
  async function replyComplaint(code, reply) {
    await api.post(`/admin/complaints/${encodeURIComponent(code)}/reply`, { reply }, opts);
    await afterChange();
  }

  // Staff: their side of a shared complaint, for the boss
  async function respondComplaint(code, response) {
    await api.post(`/admin/complaints/${encodeURIComponent(code)}/response`, { response }, opts);
    await afterChange();
  }

  // --- Wallet withdrawals (boss) ---
  async function payWithdrawal(code, note) {
    await api.post(`/admin/withdrawals/${encodeURIComponent(code)}/paid`, { note }, opts);
    await afterChange();
  }
  async function rejectWithdrawal(code, note) {
    await api.post(`/admin/withdrawals/${encodeURIComponent(code)}/reject`, { note }, opts);
    await afterChange();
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

  // Notifications from the current data, for this user's role. The boss gets the staff ones too while doing staff
  // work (AdminPage shows the ones for the current menu: to "boss" or "worker").
  const complaints = data?.complaints ?? [];
  const reviews = data?.reviews ?? [];
  const notifications = [];
  const newComplaints = complaints.filter((c) => c.status === "Open" && !c.shared);
  const answered = complaints.filter((c) => c.status === "Open" && c.staffResponse);
  const toAnswer = complaints.filter((c) => c.shared && c.status === "Open" && !c.staffResponse);
  const unanswered = reviews.filter((r) => !r.reply);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const toPay = (data?.withdrawals ?? []).filter((w) => w.status === "Pending");
  if (user.role === "boss") {
    if (toPay.length)
      notifications.push({ id: `withdrawals-${toPay.map((w) => w.code).join()}`, to: "boss", text: `${plural(toPay.length, "wallet withdrawal")} to pay`, section: "withdrawals", action: "Open", at: toPay[0].createdAt });
    if (newComplaints.length)
      notifications.push({ id: `complaints-${newComplaints.map((c) => c.code).join()}`, to: "boss", text: `${plural(newComplaints.length, "new complaint")} from customers`, section: "complaints", action: "Read now", at: newComplaints[0].createdAt });
    if (answered.length)
      notifications.push({ id: `answered-${answered.map((c) => c.code + c.staffResponseAt?.getTime()).join()}`, to: "boss", text: `Staff answered ${plural(answered.length, "complaint")}`, section: "complaints", action: "See answers", at: answered[0].staffResponseAt });
  }
  if (toAnswer.length)
    notifications.push({ id: `shared-${toAnswer.map((c) => c.code).join()}`, to: "worker", text: `The boss shared ${plural(toAnswer.length, "complaint")} for you to review`, section: "complaints", action: "Review", at: toAnswer[0].sharedAt });
  if (unanswered.length)
    notifications.push({
      id: `reviews-${unanswered.map((r) => r.id).join()}`,
      to: "worker",
      text: unanswered.length === 1 ? `New ${unanswered[0].rating}-star review of ${unanswered[0].product}` : `${unanswered.length} new product reviews to reply to`,
      section: "reviews",
      action: "Reply",
      // one review: straight to its product page
      href: unanswered.length === 1 ? `/products/${encodeURIComponent(unanswered[0].sku)}?review=${unanswered[0].id}#reviews` : null,
      at: unanswered[0].createdAt,
    });
  if (user.role === "boss") {
    const today = orders.filter((o) => o.date >= new Date(TODAY.getTime() - DAY));
    if (today.length) notifications.push({ id: `orders-${today.length}`, text: `${today.length} new order${today.length > 1 ? "s" : ""} in the last 24 hours`, section: "overview", at: today[0].date });
  } else {
    const toReview = (data?.bookings ?? []).filter((b) => b.status === "Awaiting review");
    if (toReview.length) notifications.push({ id: `review-${toReview.map((b) => b.code).join()}`, text: `${toReview.length} repair request${toReview.length > 1 ? "s" : ""} waiting for a price`, section: "bookings", at: toReview[0].createdAt });
    const dropOffs = (data?.bookings ?? []).filter((b) => b.status === "Booked" && b.slot?.toDateString() === TODAY.toDateString());
    if (dropOffs.length) notifications.push({ id: `dropoffs-${dropOffs.map((b) => b.code).join()}`, text: `${dropOffs.length} service drop-off${dropOffs.length > 1 ? "s" : ""} booked for today`, section: "bookings", at: dropOffs[0].createdAt });
    const toPack = orders.filter((o) => o.status === "Paid");
    if (toPack.length) notifications.push({ id: `pack-${toPack.map((o) => o.id).join()}`, text: `${toPack.length} order${toPack.length > 1 ? "s" : ""} waiting to be packed`, section: "orders", at: toPack[0].date });
  }
  const notificationList = notifications.map((n) => ({ to: user.role, ...n, read: readIds.has(n.id) }));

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
    activity: data?.activity ?? [],
    notifications: notificationList,
    bookings: data?.bookings ?? [],
    complaints,
    reviews,
    withdrawals: data?.withdrawals ?? [],
    lowStock,
    totalStockOf,
    lastRestocked,
    finalPriceOf: finalPrice,
    advanceOrder,
    cancelOrder,
    restock,
    loadHistory,
    saveProduct,
    deleteProduct,
    updateBooking,
    moveBookings,
    markNoShow,
    quoteBooking,
    changePickup,
    uploadImage,
    uploadImages,
    makeMainImage,
    removeImage,
    updateStaff,
    payWithdrawal,
    rejectWithdrawal,
    replyReview,
    shareComplaint,
    replyComplaint,
    respondComplaint,
    markRead,
    markAllRead,
  };
}
