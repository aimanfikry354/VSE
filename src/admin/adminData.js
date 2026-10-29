// Shared admin constants and small helpers. All admin data itself comes from MySQL via the API.

// "Now" for relative dates in the admin ("Today", "3 days ago"), fixed at page load
export const TODAY = new Date();

export const SST_RATE = 0.06;

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

// Status flows by delivery method; Cancelled is the only other state
export const ORDER_FLOWS = {
  Delivery: ["Paid", "Packed", "Shipped", "Completed"],
  Pickup: ["Paid", "Packed", "Ready for pickup", "Completed"],
};
export const ORDER_STATUSES = ["Paid", "Packed", "Shipped", "Ready for pickup", "Completed", "Cancelled"];

export function nextOrderStatus(order) {
  const flow = ORDER_FLOWS[order.delivery];
  const i = flow.indexOf(order.status);
  return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
}

// Orders that count towards revenue (paid and not cancelled/refunded)
export function isRevenue(order) {
  return order.payment === "Paid" && order.status !== "Cancelled";
}

// ---------------------------------------------------------------------------
// Suppliers & costs
// ---------------------------------------------------------------------------

// Starting supplier list (seeded into MySQL). Brands not listed here use the multi-brand distributor.
export const SUPPLIERS = ["Yonex Sunrise Malaysia", "Li-Ning Sports Malaysia", "Victor Malaysia", "Sportec Trading (multi-brand)"];

export function supplierFor(brand) {
  return { yonex: SUPPLIERS[0], "li-ning": SUPPLIERS[1], victor: SUPPLIERS[2] }[brand] || SUPPLIERS[3];
}

// Cost price entered by staff (null when unknown)
export function costPrice(p) {
  return p.costPrice ?? null;
}

// ---------------------------------------------------------------------------
// Complaints & bookings (connected to MySQL in step 2)
// ---------------------------------------------------------------------------

export const COMPLAINT_TYPES = ["Faulty product", "Late delivery", "Wrong item", "Stringing quality", "Service"];
export const COMPLAINT_STATUSES = ["Open", "In progress", "Resolved"];
export const BOOKING_STATUSES = ["Pending", "In Progress", "Ready", "Collected"];

// ---------------------------------------------------------------------------
// Staff name lookup (filled from GET /api/admin/staff)
// ---------------------------------------------------------------------------

const STAFF = new Map();

export function rememberUser(id, name, role) {
  STAFF.set(id, { id, name, role });
}

export function userInfo(id) {
  return STAFF.get(id) ?? { id, name: "—", role: null };
}

export function userName(id) {
  return userInfo(id).name;
}
