// Customer points: the balance lives in users.points and every change is a point_transactions row.
// Each row has a ref that is unique per customer (daily:2026-11-20, review:12, order:ORD-…, refund:ORD-…),
// so the same points can never be given or spent twice. Always call these inside the caller's transaction.
import { HttpError } from "./http.js";

// Today's date on the server (the shop's local time), e.g. "2026-11-20"
export function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Adds points once per ref. Returns true when they were added (false: that ref was already used).
export async function awardPoints(db, userId, points, reason, ref, note = null) {
  if (!(points > 0)) return false;
  const [r] = await db.query("INSERT IGNORE INTO point_transactions (user_id, points, reason, ref, note) VALUES (?, ?, ?, ?, ?)", [
    userId,
    points,
    reason,
    ref,
    note,
  ]);
  if (r.affectedRows === 0) return false;
  await db.query("UPDATE users SET points = points + ? WHERE id = ?", [points, userId]);
  return true;
}

// Takes points off (locks the customer's row so two payments can't spend the same points)
export async function spendPoints(db, userId, points, ref, note = null) {
  if (!(points > 0)) return;
  const [[u]] = await db.query("SELECT points FROM users WHERE id = ? FOR UPDATE", [userId]);
  if (!u || u.points < points) throw new HttpError(409, "You don't have enough points for this any more.");
  await db.query("INSERT INTO point_transactions (user_id, points, reason, ref, note) VALUES (?, ?, 'order', ?, ?)", [userId, -points, ref, note]);
  await db.query("UPDATE users SET points = points - ? WHERE id = ?", [points, userId]);
}

// Takes back points a review earned (the review was edited down or deleted). Refused when they're already spent.
export async function takeBackPoints(db, userId, points, ref, note = null) {
  if (!(points > 0)) return;
  const [[u]] = await db.query("SELECT points FROM users WHERE id = ? FOR UPDATE", [userId]);
  if (!u || u.points < points)
    throw new HttpError(409, `This would take back ${points} point${points === 1 ? "" : "s"} from this review, but you've already spent them. Keep the review as it is, or keep at least as much in it.`);
  await db.query("INSERT INTO point_transactions (user_id, points, reason, ref, note) VALUES (?, ?, 'review', ?, ?)", [userId, -points, ref, note]);
  await db.query("UPDATE users SET points = points - ? WHERE id = ?", [points, userId]);
}

export async function pointsBalance(db, userId) {
  const [[u]] = await db.query("SELECT points FROM users WHERE id = ?", [userId]);
  return u?.points ?? 0;
}
