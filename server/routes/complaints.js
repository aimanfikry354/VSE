// Customer complaints (profile → Complaints), e.g. about a staff member. Only the boss reads them first;
// the boss may share one with the staff section (without the customer's name or contact details) and closes it
// with a reply to the customer (routes/admin.js).
//   GET  /api/complaints   customers: their own complaints, newest first (staff answers are never included)
//   POST /api/complaints   customers: { topic, subject, message, staffName?, ref?, happenedOn? } → { complaint }
//                          up to MAX_COMPLAINTS_PER_DAY in 24 hours; ref must be one of their own orders / bookings
import { randomBytes } from "node:crypto";
import { Router } from "express";
import { COMPLAINT_TOPICS, MAX_COMPLAINTS_PER_DAY } from "../../src/constants.js";
import { logActivity, pool } from "../db.js";
import { HttpError, isoDate, requireAuth, requireRole, route, text } from "../lib/http.js";

const router = Router();
router.use(requireAuth, requireRole("customer"));

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
// Today in the server's time zone (the shop's), as YYYY-MM-DD
const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const newCode = () => `CMP-${[...randomBytes(6)].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join("")}`;

// The customer's view of a complaint (no staff response, no boss note)
export function customerComplaint(c) {
  return {
    code: c.complaint_code,
    topic: c.topic,
    staffName: c.staff_name,
    ref: c.ref,
    happenedOn: c.happened_on,
    subject: c.subject,
    message: c.message,
    status: c.status,
    reply: c.reply,
    resolvedAt: c.resolved_at,
    createdAt: c.created_at,
  };
}

router.get(
  "/",
  route(async (req, res) => {
    const [rows] = await pool.query("SELECT * FROM complaints WHERE user_id = ? ORDER BY created_at DESC, id DESC", [req.user.id]);
    res.json({ complaints: rows.map(customerComplaint) });
  })
);

router.post(
  "/",
  route(async (req, res) => {
    const topic = text(req.body.topic, "Topic", { max: 40 });
    if (!COMPLAINT_TOPICS.includes(topic)) throw new HttpError(400, "Choose what the complaint is about.");
    const subject = text(req.body.subject, "Subject", { max: 120 });
    const message = text(req.body.message, "Message", { max: 2000 });
    if (message.length < 10) throw new HttpError(400, "Tell us a little more (at least 10 characters).");
    const staffName = text(req.body.staffName, "Staff member", { max: 80, optional: true });
    const ref = text(req.body.ref, "Order or booking", { max: 20, optional: true });
    const happenedOn = req.body.happenedOn ? isoDate(req.body.happenedOn, "Date") : null;
    if (happenedOn && happenedOn > localToday()) throw new HttpError(400, "The date can't be in the future.");

    if (ref) {
      const [[own]] = await pool.query(
        "SELECT 1 FROM orders WHERE order_no = ? AND user_id = ? UNION SELECT 1 FROM bookings WHERE booking_code = ? AND user_id = ? LIMIT 1",
        [ref, req.user.id, ref, req.user.id]
      );
      if (!own) throw new HttpError(400, "Choose one of your own orders or bookings.");
    }
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM complaints WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 DAY", [req.user.id]);
    if (n >= MAX_COMPLAINTS_PER_DAY) throw new HttpError(429, `You can send up to ${MAX_COMPLAINTS_PER_DAY} complaints a day. We're reading the ones you sent.`);

    let code;
    for (let tries = 0; ; tries++) {
      code = newCode();
      try {
        await pool.query(
          "INSERT INTO complaints (complaint_code, user_id, topic, staff_name, ref, happened_on, subject, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [code, req.user.id, topic, staffName, ref, happenedOn, subject, message]
        );
        break;
      } catch (err) {
        if (err.code !== "ER_DUP_ENTRY" || tries > 4) throw err;
      }
    }
    await logActivity(pool, req.user.id, "Complaint", `New complaint ${code}: ${subject}`.slice(0, 255));
    const [[row]] = await pool.query("SELECT * FROM complaints WHERE complaint_code = ?", [code]);
    res.status(201).json({ complaint: customerComplaint(row) });
  })
);

export default router;
