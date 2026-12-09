// Sales aggregations for the boss dashboard and sales report, from real orders.
// Revenue is reported excluding SST (SST is collected for the government, not income).
// Profit uses each order line's cost price at the time of sale (unknown costs count as 0 and are flagged).
import { brandName, categoryName } from "../data/catalog.js";
import { TODAY, isRevenue } from "./adminData.js";

const DAY = 24 * 60 * 60 * 1000;

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Orders placed in the last `days` days, shifted back by `offset` days (for "previous period")
export function ordersInRange(orders, days, offset = 0) {
  if (!days) return orders;
  const end = startOfDay(TODAY).getTime() + DAY - offset * DAY;
  const start = end - days * DAY;
  return orders.filter((o) => o.date.getTime() >= start && o.date.getTime() < end);
}

export function spanInDays(orders) {
  if (orders.length === 0) return 7;
  const oldest = Math.min(...orders.map((o) => o.date.getTime()));
  return Math.max(7, Math.ceil((startOfDay(TODAY).getTime() + DAY - oldest) / DAY));
}

// Sales excluding SST, after points discounts (points come off the price before SST)
const netSales = (o) => o.subtotal - (o.pointsDiscount || 0);

export function summary(orders, products) {
  const paid = orders.filter(isRevenue);
  const revenue = paid.reduce((s, o) => s + netSales(o), 0);
  const sales = productSales(orders, products);
  const cost = sales.reduce((s, p) => s + p.cost, 0);
  return {
    revenue,
    orders: paid.length,
    avgOrder: paid.length ? revenue / paid.length : 0,
    units: sales.reduce((s, p) => s + p.units, 0),
    cost,
    profit: revenue - cost,
    margin: revenue ? ((revenue - cost) / revenue) * 100 : 0,
    missingCost: sales.some((p) => p.missingCost),
  };
}

// One entry per day, oldest first: { label, short, value, sub }
export function dailyRevenue(orders, days) {
  const today = startOfDay(TODAY);
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(today.getTime() - (days - 1 - i) * DAY);
    const dayOrders = orders.filter((o) => isRevenue(o) && startOfDay(o.date).getTime() === day.getTime());
    return {
      label: day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }),
      short: day.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      value: dayOrders.reduce((s, o) => s + netSales(o), 0),
      sub: `${dayOrders.length} order${dayOrders.length === 1 ? "" : "s"}`,
    };
  });
}

// Units, revenue and cost per product, highest revenue first
export function productSales(orders, products = []) {
  const bySku = Object.fromEntries(products.map((p) => [p.sku, p]));
  const map = {};
  for (const o of orders.filter(isRevenue)) {
    for (const item of o.items) {
      const p = bySku[item.sku];
      const row = (map[item.sku] ||= { sku: item.sku, name: item.name, brand: p?.brand ?? "—", category: p?.category ?? "—", units: 0, revenue: 0, cost: 0, missingCost: false });
      row.units += item.qty;
      row.revenue += item.price * item.qty;
      if (item.cost == null) row.missingCost = true;
      else row.cost += item.cost * item.qty;
    }
  }
  return Object.values(map).sort((a, b) => b.revenue - a.revenue);
}

// Revenue grouped by "brand" or "category", highest first
export function revenueBy(sales, key) {
  const map = {};
  for (const s of sales) map[s[key]] = (map[s[key]] || 0) + s.revenue;
  return Object.entries(map)
    .map(([id, value]) => ({ key: id, label: key === "brand" ? brandName(id) : categoryName(id), value }))
    .sort((a, b) => b.value - a.value);
}

export function statusCounts(orders) {
  const map = {};
  for (const o of orders) map[o.status] = (map[o.status] || 0) + 1;
  return map;
}

// ---------------------------------------------------------------------------
// Business overview per day / month / year (boss Overview + Sales report).
// A period is { kind: "day" | "month" | "year", anchor: Date inside it }. Income = shop sales (excl. SST, after
// points) + service income (stringing / repairs: paid online minus refunds, dated when paid, plus extra charges
// paid at the counter, dated when collected).
// ---------------------------------------------------------------------------
export const PERIODS = [
  { id: "day", label: "Day" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
];

export const PREVIOUS_TEXT = { day: "the day before", month: "the month before", year: "the year before" };
export const CURRENT_TEXT = { day: "Today", month: "This month", year: "This year" };
export const BUCKET_TEXT = { day: "hour", month: "day", year: "month" };

export function periodBounds(kind, anchor) {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  if (kind === "year") return { start: new Date(y, 0, 1), end: new Date(y + 1, 0, 1) };
  if (kind === "month") return { start: new Date(y, m, 1), end: new Date(y, m + 1, 1) };
  return { start: new Date(y, m, anchor.getDate()), end: new Date(y, m, anchor.getDate() + 1) };
}

// The same kind of period, n steps away (n = -1: the one before)
export function shiftPeriod(kind, anchor, n) {
  if (kind === "year") return new Date(anchor.getFullYear() + n, 0, 1);
  if (kind === "month") return new Date(anchor.getFullYear(), anchor.getMonth() + n, 1);
  return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + n);
}

export function isCurrentPeriod(kind, anchor) {
  return periodBounds(kind, anchor).start.getTime() === periodBounds(kind, TODAY).start.getTime();
}

export function periodLabel(kind, anchor) {
  if (kind === "year") return String(anchor.getFullYear());
  if (kind === "month") return anchor.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  return anchor.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

const within = (d, { start, end }) => d >= start && d < end;
export const ordersInPeriod = (orders, bounds) => orders.filter((o) => within(o.date, bounds));

// Money received for service bookings, as dated entries: { date, amount, booking }
export function serviceEntries(bookings) {
  const out = [];
  for (const b of bookings) {
    const online = (b.paidOnline || 0) - (b.refundAmount || 0);
    if (online > 0) out.push({ date: new Date(b.paidAt ?? b.createdAt), amount: online, booking: b });
    const extra = Number(b.extraCharge || 0);
    if (b.status === "Collected" && extra > 0) out.push({ date: b.updatedAt, amount: extra, booking: b });
  }
  return out;
}

// Everything the overview shows for one period
export function periodReport(kind, anchor, orders, bookings, products) {
  const bounds = periodBounds(kind, anchor);
  const periodOrders = ordersInPeriod(orders, bounds);
  const shop = summary(periodOrders, products);
  const services = serviceEntries(bookings).filter((e) => within(e.date, bounds));
  const serviceIncome = services.reduce((s, e) => s + e.amount, 0);
  const jobs = new Set(services.map((e) => e.booking.code)).size;
  const byService = {};
  for (const e of services) byService[e.booking.service] = (byService[e.booking.service] || 0) + e.amount;
  return {
    bounds,
    orders: periodOrders,
    shop,
    serviceIncome,
    jobs,
    byService,
    income: shop.revenue + serviceIncome,
    sales: productSales(periodOrders, products),
    buckets: periodBuckets(kind, bounds, periodOrders, services),
  };
}

// Chart columns: hours of a day, days of a month, months of a year → { label, short, value, sub }
function periodBuckets(kind, { start }, periodOrders, services) {
  const slots =
    kind === "day"
      ? Array.from({ length: 24 }, (_, h) => new Date(start.getFullYear(), start.getMonth(), start.getDate(), h))
      : kind === "month"
        ? Array.from({ length: new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate() }, (_, i) => new Date(start.getFullYear(), start.getMonth(), i + 1))
        : Array.from({ length: 12 }, (_, i) => new Date(start.getFullYear(), i, 1));
  const keyOf = (d) => (kind === "day" ? d.getHours() : kind === "month" ? d.getDate() : d.getMonth());
  return slots.map((slot) => {
    const k = keyOf(slot);
    const os = periodOrders.filter((o) => isRevenue(o) && keyOf(o.date) === k);
    const shop = os.reduce((s, o) => s + netSales(o), 0);
    const svc = services.filter((e) => keyOf(e.date) === k).reduce((s, e) => s + e.amount, 0);
    const h = slot.getHours();
    const hourText = (x) => `${x % 12 || 12}${x < 12 ? "am" : "pm"}`;
    return {
      label:
        kind === "day"
          ? `${hourText(h)} – ${hourText((h + 1) % 24)}`
          : kind === "month"
            ? slot.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
            : slot.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
      short: kind === "day" ? hourText(h) : kind === "month" ? String(slot.getDate()) : slot.toLocaleDateString("en-GB", { month: "short" }),
      value: shop + svc,
      sub: `${os.length} order${os.length === 1 ? "" : "s"} · shop RM ${shop.toFixed(2)} · services RM ${svc.toFixed(2)}`,
    };
  });
}
