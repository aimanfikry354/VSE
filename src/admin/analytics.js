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
