// Customer service bookings (stringing & repairs). Paid at the counter on collection.
//   GET  /api/bookings/slots?date=YYYY-MM-DD   which drop-off times are full (public)
//   POST /api/bookings                         book a job (customers only); multipart, field "photos" (up to 3)
//   GET  /api/bookings/mine                    the signed-in customer's bookings with their timeline
//   POST /api/bookings/:code/cancel            cancel while still "Booked"
// Staff move bookings along in routes/admin.js; every change notifies the customer (lib/bookings.js).
import { randomBytes } from "node:crypto";
import { mkdirSync, unlink } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import multer from "multer";
import { pool, withTransaction } from "../db.js";
import { HttpError, isoDate, requireAuth, requireRole, route, text } from "../lib/http.js";
import { BOOKING_SLOTS, SLOT_CAPACITY, loadBookings, notifyCustomer, serviceById } from "../lib/bookings.js";

const router = Router();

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

async function fullSlots(db, date, lock = false) {
  const [rows] = await db.query(
    `SELECT slot_time, COUNT(*) AS n FROM bookings WHERE slot_date = ? AND status <> 'Cancelled' GROUP BY slot_time${lock ? " FOR UPDATE" : ""}`,
    [date]
  );
  return rows.filter((r) => r.n >= SLOT_CAPACITY).map((r) => r.slot_time);
}

router.get(
  "/slots",
  route(async (req, res) => {
    const date = isoDate(req.query.date, "Date");
    res.json({ date, capacity: SLOT_CAPACITY, full: await fullSlots(pool, date) });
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
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
  fileFilter: (req, file, cb) => (IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(new HttpError(400, "Photos must be JPG, PNG or WebP images."))),
});

const removeFiles = (files = []) => files.forEach((f) => unlink(join(uploadDir, f.filename), () => {}));

// body (multipart): service, item?, stringType?, tension?, issue?, notes?, date, time; files: photos
router.post(
  "/",
  requireAuth,
  requireRole("customer"),
  upload.array("photos", 3),
  route(async (req, res) => {
    const files = req.files || [];
    try {
      const service = serviceById(req.body.service);
      if (!service) throw new HttpError(400, "Choose a service.");
      const isStringing = service.id === "stringing";
      const item = text(req.body.item, "Racket or shoe model", { max: 100, optional: true });
      const stringType = isStringing ? text(req.body.stringType, "String type", { max: 60 }) : null;
      const tension = isStringing ? text(req.body.tension, "Tension", { max: 10 }) : null;
      const issue = isStringing ? null : text(req.body.issue, "What needs repair", { max: 100 });
      const notes = text(req.body.notes, "Notes", { max: 500, optional: true });
      if (!isStringing && files.length === 0) throw new HttpError(400, "Add at least one photo so we can check the damage.");

      const date = isoDate(req.body.date, "Date");
      const time = text(req.body.time, "Time", { max: 10 });
      if (!BOOKING_SLOTS.includes(time)) throw new HttpError(400, "Choose one of the listed drop-off times.");
      const now = localNow();
      if (new Date(`${date}T12:00:00`).getDay() === 0) throw new HttpError(400, "We're closed on Sundays.");
      if (date < now.date || (date === now.date && slotMinutes(time) <= now.minutes)) throw new HttpError(400, "That time has already passed. Choose a later slot.");
      if ((Date.parse(date) - Date.parse(now.date)) / 86400000 > 60) throw new HttpError(400, "Bookings can be made up to 60 days ahead.");

      let booking;
      let sendEmail;
      await withTransaction(async (db) => {
        // Lock the slot's bookings so two customers can't take the last place at the same time
        const [taken] = await db.query("SELECT id FROM bookings WHERE slot_date = ? AND slot_time = ? AND status <> 'Cancelled' FOR UPDATE", [date, time]);
        if (taken.length >= SLOT_CAPACITY) throw new HttpError(409, `${time} on that day has just filled up. Please choose another time.`);

        let code = bookingCode();
        for (let i = 0; i < 5; i++) {
          const [[dup]] = await db.query("SELECT id FROM bookings WHERE booking_code = ?", [code]);
          if (!dup) break;
          code = bookingCode();
        }
        const [r] = await db.query(
          `INSERT INTO bookings (booking_code, user_id, service, item, string_type, tension, issue, notes, slot_date, slot_time, fee)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [code, req.user.id, service.id, item, stringType, tension, issue, notes, date, time, service.fee]
        );
        for (const f of files) await db.query("INSERT INTO booking_photos (booking_id, url) VALUES (?, ?)", [r.insertId, `/uploads/bookings/${f.filename}`]);
        await db.query("INSERT INTO booking_status_history (booking_id, status, changed_by) VALUES (?, 'Booked', ?)", [r.insertId, req.user.id]);
        const [[row]] = await db.query("SELECT * FROM bookings WHERE id = ?", [r.insertId]);
        sendEmail = await notifyCustomer(db, row, "Booked");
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

router.post(
  "/:code/cancel",
  requireAuth,
  requireRole("customer"),
  route(async (req, res) => {
    let sendEmail;
    await withTransaction(async (db) => {
      const [[b]] = await db.query("SELECT * FROM bookings WHERE booking_code = ? AND user_id = ? FOR UPDATE", [req.params.code, req.user.id]);
      if (!b) throw new HttpError(404, "Booking not found.");
      if (b.status !== "Booked") throw new HttpError(409, "This booking can no longer be cancelled online — your item is already with us. Please contact the shop.");
      await db.query("UPDATE bookings SET status = 'Cancelled' WHERE id = ?", [b.id]);
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, 'Cancelled', 'Cancelled by customer', ?)", [b.id, req.user.id]);
      sendEmail = await notifyCustomer(db, b, "Cancelled");
    });
    sendEmail();
    res.json({ ok: true });
  })
);

export default router;
