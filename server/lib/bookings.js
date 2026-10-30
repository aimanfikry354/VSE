// Service bookings: loading them in the shape the website uses, the status rules, and telling the
// customer (notification bell + email) whenever a booking changes.
import { BOOKING_FLOW, BOOKING_SLOTS, SERVICES, SLOT_CAPACITY } from "../../src/constants.js";
import { sendMail } from "./mail.js";

export { BOOKING_FLOW, BOOKING_SLOTS, SERVICES, SLOT_CAPACITY };

export const serviceById = (id) => SERVICES.find((s) => s.id === id);

// The status a booking moves to next, or null at the end
export function nextStatus(status) {
  const i = BOOKING_FLOW.indexOf(status);
  return i >= 0 && i < BOOKING_FLOW.length - 1 ? BOOKING_FLOW[i + 1] : null;
}

export const isFinished = (status) => status === "Collected" || status === "Cancelled";

// "Yonex Astrox 77" if the customer named it, otherwise "racket" / "shoes"
export function itemName(b) {
  if (b.item) return b.item;
  return serviceById(b.service)?.unit === "pair" ? "shoes" : "racket";
}

const fmtSlot = (date, time) =>
  `${new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} at ${time}`;
const rm = (n) => `RM ${Number(n).toFixed(2)}`;

// What the customer is told for each status. `b` is a booking row (snake_case from MySQL).
function messageFor(status, b) {
  const item = itemName(b);
  const total = Number(b.fee) + Number(b.extra_charge || 0);
  switch (status) {
    case "Booked":
      return {
        title: "Booking confirmed",
        message: `${serviceById(b.service).label} on ${fmtSlot(b.slot_date, b.slot_time)}. Bring your ${item} with code ${b.booking_code}. You pay at the counter when you collect.`,
      };
    case "Received":
      return { title: `We've received your ${item}`, message: `Your ${item} (${b.booking_code}) is in our workshop queue.` };
    case "In progress":
      return { title: `Work has started on your ${item}`, message: `Our stringer is working on your ${item} (${b.booking_code}) now.` };
    case "Ready":
      return {
        title: `Your ${item} is ready for collection`,
        message: `Collect it Mon – Sat, 11 AM – 7 PM with code ${b.booking_code}. Amount to pay: ${rm(total)}.`,
      };
    case "Collected":
      return { title: "Collected — thank you!", message: `You collected your ${item} (${b.booking_code}) and paid ${rm(total)}. See you on court!` };
    case "Cancelled":
      return { title: "Booking cancelled", message: `Your booking ${b.booking_code} for ${fmtSlot(b.slot_date, b.slot_time)} has been cancelled.` };
    default:
      return { title: `Booking ${b.booking_code} updated`, message: `Status: ${status}.` };
  }
}

// Adds a bell notification inside the current transaction and returns the email to send after commit
export async function notifyCustomer(db, booking, status, note) {
  const { title, message } = messageFor(status, booking);
  const full = note ? `${message} Note from the shop: ${note}` : message;
  await db.query("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)", [
    booking.user_id,
    title,
    full.slice(0, 255),
    `/profile?tab=history&booking=${booking.booking_code}`,
  ]);
  const [[u]] = await db.query("SELECT name, email FROM users WHERE id = ?", [booking.user_id]);
  return () =>
    sendMail({
      to: u?.email,
      subject: `${title} · ${booking.booking_code}`,
      heading: `Hi ${u?.name?.split(" ")[0] || "there"}, ${title.charAt(0).toLowerCase()}${title.slice(1)}`,
      lines: [message, ...(note ? [`Note from the shop: ${note}`] : []), "You can follow this booking under My Profile → History on our website."],
    });
}

// All bookings (staff) or one customer's, newest slot first, with photos and the status timeline
export async function loadBookings(db, { userId = null, code = null } = {}) {
  const where = [];
  const params = [];
  if (userId) {
    where.push("b.user_id = ?");
    params.push(userId);
  }
  if (code) {
    where.push("b.booking_code = ?");
    params.push(code);
  }
  const [rows] = await db.query(
    `SELECT b.*, u.name AS customer, u.email, u.phone
       FROM bookings b JOIN users u ON u.id = b.user_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY b.slot_date DESC, b.id DESC`,
    params
  );
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [photos] = await db.query("SELECT booking_id, url FROM booking_photos WHERE booking_id IN (?) ORDER BY id", [ids]);
  const [history] = await db.query(
    `SELECT h.booking_id, h.status, h.note, h.created_at, u.name AS by_name, u.role AS by_role
       FROM booking_status_history h LEFT JOIN users u ON u.id = h.changed_by
      WHERE h.booking_id IN (?) ORDER BY h.created_at, h.id`,
    [ids]
  );
  const group = (list) => list.reduce((acc, x) => ((acc[x.booking_id] ||= []).push(x), acc), {});
  const photosBy = group(photos);
  const historyBy = group(history);

  return rows.map((b) => ({
    code: b.booking_code,
    customerId: b.user_id,
    customer: b.customer,
    email: b.email,
    phone: b.phone,
    service: b.service,
    serviceLabel: serviceById(b.service)?.label ?? b.service,
    item: b.item,
    itemName: itemName(b),
    stringType: b.string_type,
    tension: b.tension,
    issue: b.issue,
    notes: b.notes,
    date: b.slot_date,
    time: b.slot_time,
    fee: b.fee,
    extraCharge: b.extra_charge,
    total: Number(b.fee) + Number(b.extra_charge),
    status: b.status,
    paymentStatus: b.payment_status,
    paidAt: b.paid_at,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
    photos: (photosBy[b.id] || []).map((p) => p.url),
    history: (historyBy[b.id] || []).map((h) => ({
      status: h.status,
      note: h.note,
      at: h.created_at,
      byName: h.by_name,
      byRole: h.by_role, // "customer" when the customer did it (booked / cancelled)
    })),
  }));
}
