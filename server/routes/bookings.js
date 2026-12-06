// Customer service bookings.
//   GET  /api/bookings/slots?date=YYYY-MM-DD&rackets=1|2   drop-off times you can't take: [{ time, reason }]
//                                      ("Taken" by another customer, or "Full" with your own rackets); public, the
//                                      sign-in token is optional and lets your own bookings share their hour
//   GET  /api/bookings/strings         strings for stringing, with whether each is available (public)
//   POST /api/bookings                 repair: send photos (1–MAX_REPAIR_PHOTOS) for a price; no date or payment yet
//   GET  /api/bookings/mine            the signed-in customer's bookings with their timeline
//   POST /api/bookings/:code/decline   turn a repair quote down
//   POST /api/bookings/:code/cancel    cancel while waiting for review, quoted, or booked (not yet dropped off);
//                                      a booking paid online is refunded through Stripe
//   POST /api/bookings/:code/collected confirm you collected a Ready item (only when nothing is left to pay at the counter)
// Paid online with Stripe (routes/payments.js): a stringing booking when it is made, and a repair when the
// customer accepts its price and picks a drop-off time. An extra charge added by staff is paid at the counter.
// A drop-off hour belongs to one customer and takes at most SLOT_CAPACITY rackets (stringing and repairs together).
// Staff review photos, quote, and move bookings along in routes/admin.js; every change notifies the customer.
import { randomBytes } from "node:crypto";
import { mkdirSync, unlink } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import { MAX_FRAME_CRACKS, racketRepairIssue } from "../../src/constants.js";
import multer from "multer";
import { pool, withTransaction } from "../db.js";
import { HttpError, isoDate, requireAuth, requireRole, route, text } from "../lib/http.js";
import { readToken } from "../lib/token.js";
import { loadServiceStock, pickVariant, returnBookingStock } from "../lib/serviceStock.js";
import {
  MAX_REPAIR_PHOTOS,
  SLOT_CAPACITY,
  fullSlots,
  amountDue,
  insertBooking,
  isRepairService,
  loadBookings,
  notifyCustomer,
  refundBooking,
  dropOffPassed,
  serviceById,
} from "../lib/bookings.js";

const router = Router();

// The strings (stringing) and grips (racket-repair extra) on offer: the shop's string / grip products with their
// colours and stock, from Products & stock → { strings, grips }
router.get(
  "/strings",
  route(async (req, res) => {
    res.json(await loadServiceStock(pool));
  })
);

router.get(
  "/slots",
  route(async (req, res) => {
    const date = isoDate(req.query.date, "Date");
    const header = req.get("authorization") || "";
    const user = header.startsWith("Bearer ") ? readToken(header.slice(7)) : null;
    const rackets = Math.min(SLOT_CAPACITY, Math.max(1, parseInt(req.query.rackets, 10) || 1));
    res.json({ date, capacity: SLOT_CAPACITY, full: await fullSlots(pool, date, user?.id ?? null, rackets) });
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

// Racket repairs: cracked frames only (1 or 2 cracks) + optional new string / grip; other repairs pick an issue
function repairIssue(serviceId, body) {
  if (serviceId !== "racketRepair") return text(body.issue, "What needs repair", { max: 100 });
  const cracks = Number(body.cracks);
  if (![1, 2].includes(cracks)) throw new HttpError(400, `We repair cracked frames with up to ${MAX_FRAME_CRACKS} cracks. Choose 1 or 2 cracks.`);
  return racketRepairIssue(cracks, { string: Boolean(body.stringVariant), grip: Boolean(body.gripVariant) });
}

// Racket repairs: the new string / grip the customer chose (a colour of a string / grip product in stock).
// Their prices are added to the repair price staff send; the stock is taken when the price is paid.
async function repairExtras(db, serviceId, body) {
  if (serviceId !== "racketRepair") return {};
  const string = body.stringVariant ? await pickVariant(db, body.stringVariant, { category: "string", sport: "Badminton", label: "String" }) : null;
  const grip = body.gripVariant ? await pickVariant(db, body.gripVariant, { category: "grip", sport: "Badminton", label: "Grip" }) : null;
  return {
    string_type: string?.text ?? null,
    string_price: string?.price ?? null,
    string_variant_id: string?.variantId ?? null,
    grip_type: grip?.text ?? null,
    grip_price: grip?.price ?? null,
    grip_variant_id: grip?.variantId ?? null,
  };
}

const removeFiles = (files = []) => files.forEach((f) => unlink(join(uploadDir, f.filename), () => {}));

// body (multipart): service (a repair), issue, item?, notes? + files "photos" (no date: that comes after the quote)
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
      if (!isRepairService(service.id)) throw new HttpError(400, "Stringing is paid online when you book it. Please use the booking page.");
      if (files.length === 0) throw new HttpError(400, "Add at least one photo so we can check the damage.");
      const fields = {
        service: service.id,
        item: text(req.body.item, "Item", { max: 100, optional: true }),
        issue: repairIssue(service.id, req.body),
        notes: text(req.body.notes, "Notes", { max: 500, optional: true }),
        ...(await repairExtras(pool, service.id, req.body)),
        status: "Awaiting review",
        fee: 0,
      };

      let booking;
      let sendEmail;
      await withTransaction(async (db) => {
        const urls = files.map((f) => `/uploads/bookings/${f.filename}`);
        const made = await insertBooking(db, req.user.id, fields, urls);
        sendEmail = made.sendEmail;
        booking = (await loadBookings(db, { code: made.code }))[0];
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
    let refunded = false;
    await withTransaction(async (db) => {
      const b = await ownBooking(db, req);
      if (!["Awaiting review", "Quoted", "Booked"].includes(b.status)) {
        throw new HttpError(409, "This booking can no longer be cancelled online — your item is already with us. Please contact the shop.");
      }
      // A missed stringing drop-off is the shop's to settle: the labour is kept, the rest refunded (no-show)
      if (b.service === "stringing" && b.status === "Booked" && dropOffPassed(b)) {
        throw new HttpError(409, "Your drop-off time has passed, so this booking can't be cancelled online. The shop cancels it and refunds the string price; the stringing labour is kept.");
      }
      refunded = await refundBooking(db, b);
      await returnBookingStock(db, b, req.user.id);
      await db.query("UPDATE bookings SET status = 'Cancelled' WHERE id = ?", [b.id]);
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, 'Cancelled', ?, ?)", [
        b.id,
        refunded ? `Cancelled by customer · RM ${Number(b.paid_online).toFixed(2)} refunded` : "Cancelled by customer",
        req.user.id,
      ]);
      sendEmail = await notifyCustomer(db, b, "Cancelled");
    });
    sendEmail();
    res.json({ ok: true, refunded });
  })
);

// The customer confirms they have their item back (Ready → Collected). With money still due at the counter
// (an extra charge) the shop marks it collected once it is paid.
router.post(
  "/:code/collected",
  requireAuth,
  requireRole("customer"),
  route(async (req, res) => {
    let sendEmail;
    await withTransaction(async (db) => {
      const b = await ownBooking(db, req);
      if (b.status !== "Ready") throw new HttpError(409, "Only an item that is ready for collection can be marked as collected.");
      const due = amountDue(b);
      if (due > 0) throw new HttpError(409, `Please pay RM ${due.toFixed(2)} at the counter; the shop marks it as collected.`);
      await db.query("UPDATE bookings SET status = 'Collected', payment_status = 'Paid', paid_at = COALESCE(paid_at, NOW()) WHERE id = ?", [b.id]);
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, 'Collected', 'Confirmed by customer', ?)", [b.id, req.user.id]);
      sendEmail = await notifyCustomer(db, b, "Collected");
    });
    sendEmail();
    res.json({ ok: true });
  })
);

export default router;
