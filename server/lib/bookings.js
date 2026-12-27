// Service bookings: loading them in the shape the website uses, the status rules, and telling the
// customer (notification bell + email) whenever a booking changes.
// Stringing is booked straight away; a repair starts as photos ("Awaiting review"), gets a price from staff
// ("Quoted"), and only becomes a dated booking ("Booked") once the customer accepts that price.
import {
  BOOKING_ENDED,
  BOOKING_FLOW,
  BOOKING_SLOTS,
  MAX_REPAIR_PHOTOS,
  QUOTE_VALID_DAYS,
  REPAIR_FLOW,
  SERVICES,
  SLOT_CAPACITY,
  STRING_SPORTS,
  fixedRepairTime,
  isRepairService,
  noShowKept,
  noShowRefund,
  pickupFee,
  repairTimeText,
  sameDayPickupTime,
  slotMinutes,
} from "../../src/constants.js";
import { randomBytes } from "node:crypto";
import { HttpError, isoDate, text } from "./http.js";
import { sendMail } from "./mail.js";
import { refundPayment } from "./stripe.js";
import { creditWallet } from "./wallet.js";
import { pickVariant, returnBookingStock, takeBookingStock } from "./serviceStock.js";

export { BOOKING_FLOW, BOOKING_SLOTS, MAX_REPAIR_PHOTOS, QUOTE_VALID_DAYS, REPAIR_FLOW, SERVICES, SLOT_CAPACITY, STRING_SPORTS, isRepairService };

export const serviceById = (id) => SERVICES.find((s) => s.id === id);

const MAX_DAYS_AHEAD = 60;
const MAX_PICKUP_AFTER = 30; // days between drop-off and pick-up

export function bookingCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return "VSE-" + Array.from(randomBytes(6), (b) => chars[b % chars.length]).join("");
}

// Today's date and minutes since midnight on the server (the shop's local time)
function localNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, minutes: d.getHours() * 60 + d.getMinutes() };
}

const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const isSunday = (date) => new Date(`${date}T12:00:00`).getDay() === 0;

// Bookings that still hold their drop-off hour
const HOLDS_SLOT = "status NOT IN ('Cancelled', 'Declined', 'Not repairable')";
// Rackets a booking brings: a stringing booking says how many, a repair is one item
const units = (b) => (b.service === "stringing" ? Number(b.rackets) || 1 : 1);

// Why `userId` can't drop off `rackets` more at an hour with these bookings: "Taken" (another customer has it),
// "Full" (their own bookings there already bring SLOT_CAPACITY rackets) or null. userId null = signed out.
function slotProblem(list, userId, rackets) {
  if (list.some((b) => b.user_id !== userId)) return "Taken";
  return list.reduce((n, b) => n + units(b), 0) + rackets > SLOT_CAPACITY ? "Full" : null;
}

const bySlot = (rows) => rows.reduce((acc, b) => ((acc[b.slot_time] ||= []).push(b), acc), {});

// The drop-off times of a day that `userId` can't book for `rackets` rackets: [{ time, reason }]
export async function fullSlots(db, date, userId = null, rackets = 1) {
  const [rows] = await db.query(`SELECT user_id, service, rackets, slot_time FROM bookings WHERE slot_date = ? AND ${HOLDS_SLOT}`, [date]);
  return Object.entries(bySlot(rows))
    .map(([time, list]) => ({ time, reason: slotProblem(list, userId, rackets) }))
    .filter((s) => s.reason);
}

// Checks the drop-off and the optional pick-up the customer chose; `minDays` is how long the job takes.
// Pick-up is left out (we tell them when it's ready), the same day (a priority job, ready SAME_DAY_MINUTES after
// drop-off, see sameDayPickupTime; only when minDays is 0) or a later day + time.
export function checkSchedule(body, minDays) {
  const date = isoDate(body.date, "Drop-off date");
  const time = text(body.time, "Drop-off time", { max: 10 });
  if (!BOOKING_SLOTS.includes(time)) throw new HttpError(400, "Choose one of the listed drop-off times.");
  const now = localNow();
  if (isSunday(date)) throw new HttpError(400, "We're closed on Sundays. Choose another drop-off day.");
  if (date < now.date || (date === now.date && slotMinutes(time) <= now.minutes)) throw new HttpError(400, "That time has already passed. Choose a later slot.");
  if (daysBetween(now.date, date) > MAX_DAYS_AHEAD) throw new HttpError(400, `Bookings can be made up to ${MAX_DAYS_AHEAD} days ahead.`);
  if (!body.pickupDate && !body.pickupTime) return { date, time, pickup: null, pickupTime: null };
  const pickup = isoDate(body.pickupDate, "Pick-up date");
  const pickupTime = text(body.pickupTime, "Pick-up time", { max: 10 });
  if (!BOOKING_SLOTS.includes(pickupTime)) throw new HttpError(400, "Choose one of the listed pick-up times.");
  if (isSunday(pickup)) throw new HttpError(400, "We're closed on Sundays. Choose another pick-up day.");
  if (daysBetween(date, pickup) < minDays) {
    throw new HttpError(400, minDays === 0 ? "Pick-up can't be before drop-off." : `This repair takes about ${minDays} day${minDays === 1 ? "" : "s"}, so pick up on or after that.`);
  }
  if (daysBetween(date, pickup) > MAX_PICKUP_AFTER) throw new HttpError(400, `Choose a pick-up date within ${MAX_PICKUP_AFTER} days of drop-off.`);
  if (pickup === date) {
    const ready = sameDayPickupTime(time);
    if (!ready) throw new HttpError(400, `Same-day pick-up isn't possible for a ${time} drop-off. Choose another day.`);
    if (slotMinutes(pickupTime) < slotMinutes(ready)) throw new HttpError(400, `A same-day pick-up is ready 1 hour after drop-off, from ${ready}.`);
  }
  return { date, time, pickup, pickupTime };
}

// Can `userId` drop off `rackets` rackets at that time? lock: lock the hour's bookings so two customers can't
// take it at the same time (used when the booking is written).
export async function checkSlot(db, date, time, userId, rackets = 1, { lock = true } = {}) {
  const [list] = await db.query(
    `SELECT user_id, service, rackets FROM bookings WHERE slot_date = ? AND slot_time = ? AND ${HOLDS_SLOT}${lock ? " FOR UPDATE" : ""}`,
    [date, time]
  );
  const problem = slotProblem(list, userId, rackets);
  if (problem === "Taken") throw new HttpError(409, `${time} on that day has just been booked by another customer. Please choose another time.`);
  if (problem === "Full") throw new HttpError(409, `You already drop off rackets at ${time} that day, and one hour takes at most ${SLOT_CAPACITY}. Please choose another time.`);
}

// A stringing booking from the form, checked (sport, available string, schedule, slot) and priced per racket.
// body: { sport, stringVariant (the string product's colour option, Products & stock), tension, rackets (1–SLOT_CAPACITY),
// stringVariant2 + tension2 (required for 2 rackets: each racket's string is chosen on its own), item?, item2? (racket 2's
// model), notes?, notes2? (racket 2's notes), gripVariant?, gripVariant2? (an optional new grip per racket, a grip
// product's colour for this sport), date, time, pickupDate?, pickupTime? }
export async function stringingRequest(db, body, userId) {
  const service = serviceById("stringing");
  const sport = STRING_SPORTS.includes(body.sport) ? body.sport : null;
  if (!sport) throw new HttpError(400, "Choose badminton or tennis.");
  const { date, time, pickup, pickupTime } = checkSchedule(body, 0);
  // Each racket's string is a colour of a string product for this sport that is in stock; its price is the shop price now
  const offeredString = async (id, label) => {
    if (!id) throw new HttpError(400, label === "String" ? "Choose a string and its colour." : "Choose a string for racket 2.");
    const v = await pickVariant(db, id, { category: "string", sport, label });
    return { stringType: v.text, price: v.price, variantId: v.variantId };
  };
  const first = await offeredString(body.stringVariant, "String");
  const stringType = first.stringType;
  const offered = { price: first.price };
  const tension = text(body.tension, "Tension", { max: 10 });
  const rackets = Number(body.rackets ?? 1);
  if (!Number.isInteger(rackets) || rackets < 1 || rackets > SLOT_CAPACITY) {
    throw new HttpError(400, `One drop-off takes up to ${SLOT_CAPACITY} rackets. For more, book another hour.`);
  }
  await checkSlot(db, date, time, userId, rackets, { lock: false });
  // Racket 2: its own string and tension, or the same as racket 1
  // Racket 2: its own string and tension, both required
  if (rackets === 2 && !body.stringVariant2) throw new HttpError(400, "Choose a string for racket 2.");
  if (rackets === 2 && !body.tension2) throw new HttpError(400, "Choose a tension for racket 2.");
  const second = rackets === 2 ? await offeredString(body.stringVariant2, "Racket 2 string") : null;
  // Both rackets with the same colour need 2 sets in stock
  if (second && second.variantId === first.variantId) {
    const [[v]] = await db.query("SELECT stock FROM product_variants WHERE id = ?", [first.variantId]);
    if (v.stock < 2) throw new HttpError(409, `Only 1 set of ${first.stringType} is left. Choose another string or colour for racket 2.`);
  }
  const tension2 = rackets === 2 ? text(body.tension2, "Racket 2 tension", { max: 10 }) : null;
  // One optional grip per racket (Products & stock, grips for this sport)
  const grip = body.gripVariant ? await pickVariant(db, body.gripVariant, { category: "grip", sport, label: "Grip" }) : null;
  const grip2 = rackets === 2 && body.gripVariant2 ? await pickVariant(db, body.gripVariant2, { category: "grip", sport, label: "Racket 2 grip" }) : null;
  if (grip && grip2 && grip.variantId === grip2.variantId) {
    const [[v]] = await db.query("SELECT stock FROM product_variants WHERE id = ?", [grip.variantId]);
    if (v.stock < 2) throw new HttpError(409, `Only 1 ${grip.text} is left. Choose another grip or colour for racket 2.`);
  }
  const strings = Number(offered.price) + (second ? second.price : 0) + (grip ? grip.price : 0) + (grip2 ? grip2.price : 0);
  return {
    service: service.id,
    sport,
    item: text(body.item, "Racket model", { max: 100, optional: true }),
    item_2: rackets === 2 ? text(body.item2, "Racket 2 model", { max: 100, optional: true }) : null,
    string_type: stringType,
    string_price: Number(offered.price),
    string_variant_id: first.variantId,
    tension,
    string_type_2: second?.stringType ?? null,
    string_price_2: second?.price ?? null,
    string_variant_id_2: second?.variantId ?? null,
    grip_type: grip?.text ?? null,
    grip_price: grip?.price ?? null,
    grip_variant_id: grip?.variantId ?? null,
    grip_type_2: grip2?.text ?? null,
    grip_price_2: grip2?.price ?? null,
    grip_variant_id_2: grip2?.variantId ?? null,
    tension_2: tension2,
    rackets,
    notes: text(body.notes, "Notes", { max: 500, optional: true }),
    notes_2: rackets === 2 ? text(body.notes2, "Racket 2 notes", { max: 500, optional: true }) : null,
    slot_date: date,
    slot_time: time,
    pickup_date: pickup,
    pickup_time: pickupTime,
    status: "Booked",
    pickup_fee: pickupFee(date, pickup),
    // labour per racket + each racket's string (and grip), then the pick-up fee once
    fee: Math.round((service.fee * rackets + strings + pickupFee(date, pickup)) * 100) / 100,
  };
}

// The booking columns for a payment taken with Stripe. payment: { ref, method, last4, amount }
export const paidColumns = (payment) => ({
  payment_status: "Paid",
  paid_online: payment.amount,
  payment_ref: payment.ref,
  payment_method: payment.method,
  card_last4: payment.last4,
  paid_at: new Date(),
});

// Writes a new booking in the caller's transaction (claiming the slot for a dated one) with its photos and
// first history line. Returns { code, sendEmail } — call sendEmail() after the commit.
export async function insertBooking(db, userId, fields, photoUrls = []) {
  if (fields.slot_date) await checkSlot(db, fields.slot_date, fields.slot_time, userId, units(fields));
  let code = bookingCode();
  for (let i = 0; i < 5; i++) {
    const [[dup]] = await db.query("SELECT id FROM bookings WHERE booking_code = ?", [code]);
    if (!dup) break;
    code = bookingCode();
  }
  const [r] = await db.query("INSERT INTO bookings SET ?", [{ booking_code: code, user_id: userId, ...fields }]);
  for (const url of photoUrls) await db.query("INSERT INTO booking_photos (booking_id, url) VALUES (?, ?)", [r.insertId, url]);
  await db.query("INSERT INTO booking_status_history (booking_id, status, changed_by) VALUES (?, ?, ?)", [r.insertId, fields.status, userId]);
  const [[saved]] = await db.query("SELECT * FROM bookings WHERE id = ?", [r.insertId]);
  // Paid (stringing): its strings leave the stock now
  if (saved.payment_status === "Paid") await takeBookingStock(db, saved, userId);
  return { code, id: r.insertId, sendEmail: await notifyCustomer(db, saved, fields.status) };
}

// A customer's quoted repair, locked, that can still be accepted; throws otherwise
export async function quotedRepair(db, code, userId, { lock = true } = {}) {
  const [[b]] = await db.query(`SELECT * FROM bookings WHERE booking_code = ? AND user_id = ?${lock ? " FOR UPDATE" : ""}`, [code, userId]);
  if (!b) throw new HttpError(404, "Booking not found.");
  if (b.status !== "Quoted") throw new HttpError(409, "This repair has no price waiting for you.");
  if (quoteExpired(b)) throw new HttpError(409, "This price has expired. Ask the shop to send a new one.");
  return b;
}

// Accepting a repair price, in the caller's transaction: books the drop-off and pick-up and records the
// payment. schedule: { date, time, pickup?, pickupTime? }. Returns { sendEmail }.
export async function acceptQuote(db, b, schedule, payment, userId) {
  await checkSlot(db, schedule.date, schedule.time, b.user_id, 1);
  const paid = paidColumns(payment);
  const extra = pickupFee(schedule.date, schedule.pickup ?? null);
  const fee = Math.round((Number(b.fee) + extra) * 100) / 100; // the repair price + the pick-up fee
  await db.query("UPDATE bookings SET status = 'Booked', slot_date = ?, slot_time = ?, pickup_date = ?, pickup_time = ?, fee = ?, pickup_fee = ?, ? WHERE id = ?", [
    schedule.date,
    schedule.time,
    schedule.pickup ?? null,
    schedule.pickupTime ?? null,
    fee,
    extra,
    paid,
    b.id,
  ]);
  await takeBookingStock(db, b, userId); // the new string / grip the customer asked for
  await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, 'Booked', ?, ?)", [
    b.id,
    `Accepted and paid RM ${fee.toFixed(2)} online${extra ? ` (incl. RM ${extra.toFixed(2)} pick-up)` : ""}`,
    userId,
  ]);
  const sendEmail = await notifyCustomer(db, { ...b, ...paid, fee, pickup_fee: extra, slot_date: schedule.date, slot_time: schedule.time, pickup_date: schedule.pickup ?? null, pickup_time: schedule.pickupTime ?? null }, "Booked");
  return { sendEmail };
}

// Cancelling a booking that was paid online refunds it in full, inside the caller's transaction: through Stripe
// (back to the card; if Stripe refuses, the cancellation rolls back too) or, when staff choose to = "wallet", into
// the customer's wallet. Returns true when money was refunded.
export async function refundBooking(db, b, to = "card") {
  if (!(Number(b.paid_online) > 0) || b.payment_status === "Refunded") return false;
  if (to === "wallet") await creditWallet(db, b.user_id, Number(b.paid_online), "refund", `refund:${b.booking_code}`, `Refund for cancelled booking ${b.booking_code}`);
  else await refundPayment(b.payment_ref, `refund-booking-${b.id}`);
  await db.query("UPDATE bookings SET payment_status = 'Refunded', refunded_at = NOW(), refund_amount = paid_online WHERE id = ?", [b.id]);
  return true;
}

// Has the booked drop-off time gone by? (a missed drop-off can then be marked as a no-show)
export function dropOffPassed(b) {
  if (!b.slot_date || !b.slot_time) return false;
  const now = localNow();
  return b.slot_date < now.date || (b.slot_date === now.date && slotMinutes(b.slot_time) <= now.minutes);
}

// The customer didn't bring their stringing in (status Booked, drop-off time passed): cancel it as a no-show,
// keep the labour (noShowKept) and refund the rest through Stripe, in the caller's transaction (rolled back if
// Stripe refuses). Returns { kept, refunded }.
export async function noShowBooking(db, b) {
  if (b.service !== "stringing") throw new HttpError(400, "Only stringing bookings can be marked as a no-show.");
  if (b.status !== "Booked") throw new HttpError(409, `This booking is ${b.status.toLowerCase()}, so it isn't a no-show.`);
  if (!dropOffPassed(b)) throw new HttpError(409, "The drop-off time hasn't passed yet.");
  const paid = b.payment_status === "Paid" ? Number(b.paid_online || 0) : 0;
  const kept = noShowKept(units(b), paid);
  const refunded = noShowRefund(units(b), paid);
  if (refunded > 0) await refundPayment(b.payment_ref, `noshow-booking-${b.id}`, refunded);
  await returnBookingStock(db, b, null); // the strings were never used
  await db.query(
    `UPDATE bookings SET status = 'Cancelled', no_show = 1${refunded > 0 ? ", payment_status = 'Refunded', refunded_at = NOW(), refund_amount = ?" : ""} WHERE id = ?`,
    refunded > 0 ? [refunded, b.id] : [b.id]
  );
  Object.assign(b, { no_show: 1, refund_amount: refunded });
  return { kept, refunded };
}

// What is still owed at the counter (an extra charge, or everything for a booking not paid online)
export const amountDue = (b) => Math.max(0, Math.round((Number(b.fee) + Number(b.extra_charge || 0) - Number(b.paid_online || 0)) * 100) / 100);

// The workshop status a booking moves to next, or null (at the end, or still waiting for a quote)
export function nextStatus(status) {
  const i = BOOKING_FLOW.indexOf(status);
  return i >= 0 && i < BOOKING_FLOW.length - 1 ? BOOKING_FLOW[i + 1] : null;
}

export const isFinished = (status) => BOOKING_ENDED.includes(status);

// A quote can be accepted for QUOTE_VALID_DAYS days; after that staff send a new one
export function quoteExpiresAt(b) {
  if (!b.quoted_at) return null;
  return new Date(new Date(b.quoted_at).getTime() + QUOTE_VALID_DAYS * 24 * 60 * 60 * 1000);
}
export const quoteExpired = (b) => b.status === "Quoted" && quoteExpiresAt(b) < new Date();

// "Yonex Astrox 77" if the customer named it, otherwise "racket" / "2 rackets" / "shoes"
export function itemName(b) {
  if (b.item) return b.item;
  if (serviceById(b.service)?.unit === "pair") return "shoes";
  return units(b) > 1 ? `${units(b)} rackets` : "racket";
}

// A same-day pick-up makes the job a priority for the workshop
export const isPriority = (b) => Boolean(b.pickup_date && b.slot_date && String(b.pickup_date) === String(b.slot_date));

const fmtDay = (date) => new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const fmtSlot = (date, time) => `${fmtDay(date)} at ${time}`;
// "Wednesday 2 December at 3:00 PM", or "from Wednesday 2 December" for older bookings without a time
const fmtPickup = (b) => (b.pickup_time ? fmtSlot(b.pickup_date, b.pickup_time) : `from ${fmtDay(b.pickup_date)}`);
const rm = (n) => `RM ${Number(n).toFixed(2)}`;

// What the customer is told for each status. `b` is a booking row (snake_case from MySQL).
function messageFor(status, b) {
  const item = itemName(b);
  const total = Number(b.fee) + Number(b.extra_charge || 0);
  const paid = Number(b.paid_online || 0);
  const due = amountDue(b);
  const pickup = b.pickup_date
    ? ` Pick-up ${fmtPickup(b)}${isPriority(b) ? " (same-day priority)" : ""}.`
    : fixedRepairTime(b.service)
      ? ` The repair takes ${fixedRepairTime(b.service)}; we'll tell you as soon as it's ready to collect.`
      : " We'll tell you as soon as it's ready to collect.";
  switch (status) {
    case "Awaiting review":
      return {
        title: "Repair request received",
        message: `We'll check the photos of your ${item} (${b.booking_code}) and send you a price. You choose a drop-off time after you accept it.`,
      };
    case "Quoted":
      return {
        title: `Price for your ${item}: ${rm(b.fee)}`,
        message: `Repair ${b.booking_code} costs ${rm(b.fee)} and takes ${repairTimeText(b.service, b.quote_days)}${fixedRepairTime(b.service) ? "; we'll notify you when it's ready to collect" : ""}. Accept it and pick a drop-off time within ${QUOTE_VALID_DAYS} days.`,
      };
    case "Not repairable":
      return { title: `We can't repair your ${item}`, message: `After checking the photos for ${b.booking_code}, we're unable to repair it. Nothing to pay.` };
    case "Declined":
      return { title: "Quote declined", message: `You declined the price for ${b.booking_code}. Nothing to pay. You can send a new request any time.` };
    case "Booked":
      return {
        title: "Booking confirmed",
        message: `${serviceById(b.service).label} on ${fmtSlot(b.slot_date, b.slot_time)}.${pickup} Bring your ${item} with code ${b.booking_code}. ${
          paid > 0 ? `Paid ${rm(paid)} online, so there's nothing more to pay unless extra work is needed.` : `You pay ${rm(total)} at the counter when you collect.`
        }`,
      };
    case "Pick-up changed":
      return { title: "New pick-up time", message: `Your ${item} (${b.booking_code}) will be ready to collect ${fmtPickup(b)}.` };
    case "Received":
      return { title: `We've received your ${item}`, message: `Your ${item} (${b.booking_code}) is in our workshop queue.${pickup}` };
    case "In progress":
      return { title: `Work has started on your ${item}`, message: `We're working on your ${item} (${b.booking_code}) now.` };
    case "Ready":
      return {
        title: `Your ${item} is ready for collection`,
        message: `Collect it Mon – Sat, 11 AM – 7 PM with code ${b.booking_code}. ${
          due > 0 ? `Amount to pay at the counter: ${rm(due)}${paid > 0 ? ` (extra work; ${rm(paid)} already paid online)` : ""}.` : `Already paid online (${rm(paid)}).`
        }`,
      };
    case "Collected":
      return {
        title: "Collected — thank you!",
        message: `You collected your ${item} (${b.booking_code})${paid > 0 ? "" : ` and paid ${rm(total)}`}. See you on court!`,
      };
    case "Cancelled": {
      if (b.no_show) {
        const back = Number(b.refund_amount || 0);
        return {
          title: "Missed drop-off: booking cancelled",
          message: `You didn't bring your ${item} in for ${b.booking_code} on ${fmtSlot(b.slot_date, b.slot_time)}, so it's cancelled. The ${rm(paid - back)} labour is kept (the hour was held for you)${back > 0 ? `; ${rm(back)} for the strings${Number(b.pickup_fee) > 0 ? " and pick-up" : ""} is being refunded (5-10 working days)` : ""}.`,
        };
      }
      const refund = paid > 0 ? ` Your ${rm(paid)} payment is being refunded; it usually reaches your card or bank within 5–10 working days.` : "";
      return {
        title: "Booking cancelled",
        message: b.slot_date
          ? `Your booking ${b.booking_code} for ${fmtSlot(b.slot_date, b.slot_time)} has been cancelled.${refund}`
          : `Your repair request ${b.booking_code} has been cancelled.${refund}`,
      };
    }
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

// All bookings (staff) or one customer's, newest first, with photos and the status timeline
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
      ORDER BY COALESCE(b.slot_date, DATE(b.created_at)) DESC, b.id DESC`,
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
    isRepair: isRepairService(b.service),
    sport: b.sport, // stringing only: "Badminton" / "Tennis"
    item: b.item,
    itemName: itemName(b),
    stringType: b.string_type,
    stringPrice: b.string_price === null ? null : Number(b.string_price), // racket 1's string, when booked
    // Each racket's string + tension (racket 2 may differ; older 2-racket bookings used the same for both)
    stringSets:
      b.service !== "stringing"
        ? []
        : [
            {
              stringType: b.string_type,
              stringPrice: b.string_price === null ? null : Number(b.string_price),
              tension: b.tension,
              notes: b.notes,
              item: b.item,
              gripType: b.grip_type,
              gripPrice: b.grip_price === null ? null : Number(b.grip_price),
            },
            ...(units(b) > 1
              ? [
                  {
                    stringType: b.string_type_2 ?? b.string_type,
                    stringPrice: b.string_price_2 === null ? (b.string_price === null ? null : Number(b.string_price)) : Number(b.string_price_2),
                    tension: b.tension_2 ?? b.tension,
                    notes: b.notes_2,
                    item: b.item_2,
                    gripType: b.grip_type_2,
                    gripPrice: b.grip_price_2 === null ? null : Number(b.grip_price_2),
                  },
                ]
              : []),
          ],
    tension: b.tension,
    // Racket repair extras (from Products & stock): a new string and / or grip, priced into the repair
    gripType: b.grip_type,
    gripPrice: b.grip_price === null ? null : Number(b.grip_price),
    addonsTotal: b.service === "stringing" ? 0 : Number(b.string_price || 0) + Number(b.grip_price || 0),
    rackets: units(b), // rackets in this drop-off (stringing; 1 for repairs)
    issue: b.issue,
    notes: b.notes,
    date: b.slot_date, // drop-off; null while a repair waits for its quote
    time: b.slot_time,
    pickupDate: b.pickup_date,
    pickupTime: b.pickup_time, // null when no pick-up time was chosen (or on older bookings)
    priority: isPriority(b), // same-day pick-up: staff do it first
    quote: b.quoted_at
      ? { amount: b.quote_amount, days: b.quote_days, time: repairTimeText(b.service, b.quote_days), note: b.quote_note, at: b.quoted_at, expiresAt: quoteExpiresAt(b), expired: quoteExpired(b) }
      : null,
    fee: b.fee, // incl. pickupFee
    pickupFee: Number(b.pickup_fee || 0),
    extraCharge: b.extra_charge,
    total: Number(b.fee) + Number(b.extra_charge),
    status: b.status,
    paymentStatus: b.payment_status,
    paidOnline: Number(b.paid_online || 0),
    paymentMethod: b.payment_method,
    cardLast4: b.card_last4,
    amountDue: b.status === "Collected" || b.status === "Cancelled" ? 0 : amountDue(b),
    paidAt: b.paid_at,
    refundedAt: b.refunded_at,
    refundAmount: b.refund_amount === null || b.refund_amount === undefined ? null : Number(b.refund_amount),
    noShow: Boolean(b.no_show),
    dropOffPassed: dropOffPassed(b), // stringing still Booked after this → staff can mark a no-show
    createdAt: b.created_at,
    updatedAt: b.updated_at,
    photos: (photosBy[b.id] || []).map((p) => p.url),
    history: (historyBy[b.id] || []).map((h) => ({
      status: h.status,
      note: h.note,
      at: h.created_at,
      byName: h.by_name,
      byRole: h.by_role, // "customer" when the customer did it (booked / accepted / declined / cancelled)
    })),
  }));
}
