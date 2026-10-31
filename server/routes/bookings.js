// Customer service bookings. Paid at the counter on collection.
//   GET  /api/bookings/slots?date=YYYY-MM-DD&kind=stringing|repair   which drop-off times are full (public)
//   GET  /api/bookings/strings         strings for stringing, with whether each is available (public)
//   POST /api/bookings                 stringing: book a drop-off time + pick-up date straight away
//                                      repair: send photos (1–MAX_REPAIR_PHOTOS) for a price; no date yet
//   GET  /api/bookings/mine            the signed-in customer's bookings with their timeline
//   POST /api/bookings/:code/accept    accept a repair quote and choose drop-off time + pick-up date
//   POST /api/bookings/:code/decline   turn a repair quote down
//   POST /api/bookings/:code/cancel    cancel while waiting for review, quoted, or booked (not yet dropped off)
// Stringing and repairs have separate drop-off capacity (SLOT_CAPACITY each), as they're different work.
// Staff review photos, quote, and move bookings along in routes/admin.js; every change notifies the customer.
import { randomBytes } from "node:crypto";
import { mkdirSync, unlink } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import multer from "multer";
import { pool, withTransaction } from "../db.js";
import { HttpError, isoDate, requireAuth, requireRole, route, text } from "../lib/http.js";
import {
  BOOKING_SLOTS,
  MAX_REPAIR_PHOTOS,
  SLOT_CAPACITY,
  STRING_SPORTS,
  isRepairService,
  loadBookings,
  loadStrings,
  notifyCustomer,
  quoteExpired,
  serviceById,
} from "../lib/bookings.js";

const router = Router();

const SPORTS = STRING_SPORTS;
const MAX_DAYS_AHEAD = 60;
const MAX_PICKUP_AFTER = 30; // days between drop-off and pick-up

function bookingCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return "VSE-" + Array.from(randomBytes(6), (b) => chars[b % chars.length]).join("");
}

// Today's date and minutes since midnight on the server (the shop's local time)
function localNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, minutes: d.getHours() * 60 + d.getMinutes() };
}

function slotMinutes(slot) {
  const [hm, ampm] = slot.split(" ");
  let [h, m] = hm.split(":").map(Number);
  if (ampm === "PM" && h !== 12) h += 12;
  return h * 60 + m;
}

const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const isSunday = (date) => new Date(`${date}T12:00:00`).getDay() === 0;

// Stringing and repair drop-offs are counted separately
const kindFilter = (repair) => (repair ? "service <> 'stringing'" : "service = 'stringing'");

async function fullSlots(db, date, repair) {
  const [rows] = await db.query(
    `SELECT slot_time, COUNT(*) AS n FROM bookings WHERE slot_date = ? AND ${kindFilter(repair)} AND status <> 'Cancelled' GROUP BY slot_time`,
    [date]
  );
  return rows.filter((r) => r.n >= SLOT_CAPACITY).map((r) => r.slot_time);
}

// Checks the drop-off time and pick-up date the customer chose; `minDays` is how long the job takes
function checkSchedule(body, minDays) {
  const date = isoDate(body.date, "Drop-off date");
  const time = text(body.time, "Drop-off time", { max: 10 });
  const pickup = isoDate(body.pickupDate, "Pick-up date");
  if (!BOOKING_SLOTS.includes(time)) throw new HttpError(400, "Choose one of the listed drop-off times.");
  const now = localNow();
  if (isSunday(date)) throw new HttpError(400, "We're closed on Sundays. Choose another drop-off day.");
  if (date < now.date || (date === now.date && slotMinutes(time) <= now.minutes)) throw new HttpError(400, "That time has already passed. Choose a later slot.");
  if (daysBetween(now.date, date) > MAX_DAYS_AHEAD) throw new HttpError(400, `Bookings can be made up to ${MAX_DAYS_AHEAD} days ahead.`);
  if (isSunday(pickup)) throw new HttpError(400, "We're closed on Sundays. Choose another pick-up day.");
  if (daysBetween(date, pickup) < minDays) {
    throw new HttpError(400, minDays === 0 ? "Pick-up can't be before drop-off." : `This repair takes about ${minDays} day${minDays === 1 ? "" : "s"}, so pick up on or after that.`);
  }
  if (daysBetween(date, pickup) > MAX_PICKUP_AFTER) throw new HttpError(400, `Choose a pick-up date within ${MAX_PICKUP_AFTER} days of drop-off.`);
  return { date, time, pickup };
}

// Locks the slot's bookings so two customers can't take the last place at the same time
async function claimSlot(db, date, time, repair) {
  const [taken] = await db.query(
    `SELECT id FROM bookings WHERE slot_date = ? AND slot_time = ? AND ${kindFilter(repair)} AND status <> 'Cancelled' FOR UPDATE`,
    [date, time]
  );
  if (taken.length >= SLOT_CAPACITY) throw new HttpError(409, `${time} on that day has just filled up. Please choose another time.`);
}

router.get(
  "/strings",
  route(async (req, res) => {
    res.json({ strings: await loadStrings(pool) });
  })
);

router.get(
  "/slots",
  route(async (req, res) => {
    const date = isoDate(req.query.date, "Date");
    const repair = req.query.kind === "repair";
    res.json({ date, capacity: SLOT_CAPACITY, full: await fullSlots(pool, date, repair) });
  })
);

// Photos: JPG / PNG / WebP up to 5 MB each, saved under random names in server/uploads/bookings/
const uploadDir = fileURLToPath(new URL("../uploads/bookings/", import.meta.url));
mkdirSync(uploadDir, { recursive: true });
const IMAGE_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => cb(null, `${randomBytes(12).toString("hex")}${IMAGE_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: MAX_REPAIR_PHOTOS },
  fileFilter: (req, file, cb) => (IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(new HttpError(400, "Photos must be JPG, PNG or WebP images."))),
});

const removeFiles = (files = []) => files.forEach((f) => unlink(join(uploadDir, f.filename), () => {}));

// body (multipart): service, item?, notes?
//   stringing: sport, stringType, tension, date, time, pickupDate
//   repair:    issue + files "photos" (no date: that comes after the quote)
router.post(
  "/",
  requireAuth,
  requireRole("customer"),
  upload.array("photos", MAX_REPAIR_PHOTOS),
  route(async (req, res) => {
    const files = req.files || [];
    try {
      const service = serviceById(req.body.service);
      if (!service) throw new HttpError(400, "Choose a service.");
      const repair = isRepairService(service.id);
      const item = text(req.body.item, repair ? "Item" : "Racket model", { max: 100, optional: true });
      const notes = text(req.body.notes, "Notes", { max: 500, optional: true });

      let fields;
      if (repair) {
        if (files.length === 0) throw new HttpError(400, "Add at least one photo so we can check the damage.");
        const issue = text(req.body.issue, "What needs repair", { max: 100 });
        fields = { service: service.id, item, issue, notes, status: "Awaiting review", fee: 0 };
      } else {
        if (files.length) throw new HttpError(400, "Photos are only for repairs.");
        const sport = SPORTS.includes(req.body.sport) ? req.body.sport : null;
        if (!sport) throw new HttpError(400, "Choose badminton or tennis.");
        const { date, time, pickup } = checkSchedule(req.body, 0);
        const stringType = text(req.body.stringType, "String type", { max: 60 });
        const [[offered]] = await pool.query("SELECT is_available FROM string_options WHERE sport = ? AND name = ?", [sport, stringType]);
        if (!offered) throw new HttpError(400, "Choose one of the listed strings.");
        if (!offered.is_available) throw new HttpError(409, `${stringType} is out of stock right now. Please choose another string.`);
        fields = {
          service: service.id,
          sport,
          item,
          string_type: stringType,
          tension: text(req.body.tension, "Tension", { max: 10 }),
          notes,
          slot_date: date,
          slot_time: time,
          pickup_date: pickup,
          status: "Booked",
          fee: service.fee,
        };
      }

      let booking;
      let sendEmail;
      await withTransaction(async (db) => {
        if (!repair) await claimSlot(db, fields.slot_date, fields.slot_time, false);
        let code = bookingCode();
        for (let i = 0; i < 5; i++) {
          const [[dup]] = await db.query("SELECT id FROM bookings WHERE booking_code = ?", [code]);
          if (!dup) break;
          code = bookingCode();
        }
        const row = { booking_code: code, user_id: req.user.id, ...fields };
        const [r] = await db.query("INSERT INTO bookings SET ?", [row]);
        for (const f of files) await db.query("INSERT INTO booking_photos (booking_id, url) VALUES (?, ?)", [r.insertId, `/uploads/bookings/${f.filename}`]);
        await db.query("INSERT INTO booking_status_history (booking_id, status, changed_by) VALUES (?, ?, ?)", [r.insertId, fields.status, req.user.id]);
        const [[saved]] = await db.query("SELECT * FROM bookings WHERE id = ?", [r.insertId]);
        sendEmail = await notifyCustomer(db, saved, fields.status);
        booking = (await loadBookings(db, { code }))[0];
      });
      sendEmail();
      res.status(201).json({ booking });
    } catch (err) {
      removeFiles(files); // don't keep photos of a booking that wasn't saved
      throw err;
    }
  })
);

router.get(
  "/mine",
  requireAuth,
  route(async (req, res) => {
    res.json({ bookings: await loadBookings(pool, { userId: req.user.id }) });
  })
);

// Loads one of the customer's own bookings, locked for the change
async function ownBooking(db, req) {
  const [[b]] = await db.query("SELECT * FROM bookings WHERE booking_code = ? AND user_id = ? FOR UPDATE", [req.params.code, req.user.id]);
  if (!b) throw new HttpError(404, "Booking not found.");
  return b;
}

// body: { date, time, pickupDate } — accepts the quoted price and books the drop-off
router.post(
  "/:code/accept",
  requireAuth,
  requireRole("customer"),
  route(async (req, res) => {
    let sendEmail;
    let booking;
    await withTransaction(async (db) => {
      const b = await ownBooking(db, req);
      if (b.status !== "Quoted") throw new HttpError(409, "This repair has no price waiting for you.");
      if (quoteExpired(b)) throw new HttpError(409, "This price has expired. Ask the shop to send a new one.");
      const { date, time, pickup } = checkSchedule(req.body, b.quote_days || 0);
      await claimSlot(db, date, time, true);
      await db.query("UPDATE bookings SET status = 'Booked', slot_date = ?, slot_time = ?, pickup_date = ? WHERE id = ?", [date, time, pickup, b.id]);
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, 'Booked', ?, ?)", [
        b.id,
        `Accepted RM ${Number(b.fee).toFixed(2)}`,
        req.user.id,
      ]);
      sendEmail = await notifyCustomer(db, { ...b, slot_date: date, slot_time: time, pickup_date: pickup }, "Booked");
      booking = (await loadBookings(db, { code: b.booking_code }))[0];
    });
    sendEmail();
    res.json({ booking });
  })
);

// body: { reason? }
router.post(
  "/:code/decline",
  requireAuth,
  requireRole("customer"),
  route(async (req, res) => {
    const reason = text(req.body.reason, "Reason", { max: 255, optional: true });
    let sendEmail;
    await withTransaction(async (db) => {
      const b = await ownBooking(db, req);
      if (b.status !== "Quoted") throw new HttpError(409, "This repair has no price waiting for you.");
      await db.query("UPDATE bookings SET status = 'Declined' WHERE id = ?", [b.id]);
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, 'Declined', ?, ?)", [b.id, reason, req.user.id]);
      sendEmail = await notifyCustomer(db, b, "Declined");
    });
    sendEmail();
    res.json({ ok: true });
  })
);

router.post(
  "/:code/cancel",
  requireAuth,
  requireRole("customer"),
  route(async (req, res) => {
    let sendEmail;
    await withTransaction(async (db) => {
      const b = await ownBooking(db, req);
      if (!["Awaiting review", "Quoted", "Booked"].includes(b.status)) {
        throw new HttpError(409, "This booking can no longer be cancelled online — your item is already with us. Please contact the shop.");
      }
      await db.query("UPDATE bookings SET status = 'Cancelled' WHERE id = ?", [b.id]);
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, 'Cancelled', 'Cancelled by customer', ?)", [b.id, req.user.id]);
      sendEmail = await notifyCustomer(db, b, "Cancelled");
    });
    sendEmail();
    res.json({ ok: true });
  })
);

export default router;
