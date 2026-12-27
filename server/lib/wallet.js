// Customer wallet: the balance lives in users.wallet (RM) and every change is a wallet_transactions row with a ref
// that is unique per customer (refund:VSE-…, order:ORD-…, withdraw:WD-…), so money can never be added twice.
// Always call these inside the caller's transaction.
import { HttpError } from "./http.js";

const round2 = (n) => Math.round(n * 100) / 100;

export async function walletBalance(db, userId) {
  const [[u]] = await db.query("SELECT wallet FROM users WHERE id = ?", [userId]);
  return Number(u?.wallet ?? 0);
}

// Puts money in, once per ref. Returns true when it was added (false: that ref was already used).
export async function creditWallet(db, userId, amount, reason, ref, note = null) {
  amount = round2(amount);
  if (!(amount > 0)) return false;
  const [r] = await db.query("INSERT IGNORE INTO wallet_transactions (user_id, amount, reason, ref, note) VALUES (?, ?, ?, ?, ?)", [userId, amount, reason, ref, note]);
  if (r.affectedRows === 0) return false;
  await db.query("UPDATE users SET wallet = wallet + ? WHERE id = ?", [amount, userId]);
  return true;
}

// Takes money out (locks the customer's row so two payments can't spend the same money)
export async function debitWallet(db, userId, amount, reason, ref, note = null) {
  amount = round2(amount);
  if (!(amount > 0)) return;
  const [[u]] = await db.query("SELECT wallet FROM users WHERE id = ? FOR UPDATE", [userId]);
  if (!u || Number(u.wallet) < amount) throw new HttpError(409, "You don't have enough in your wallet for this any more.");
  await db.query("INSERT INTO wallet_transactions (user_id, amount, reason, ref, note) VALUES (?, ?, ?, ?, ?)", [userId, -amount, reason, ref, note]);
  await db.query("UPDATE users SET wallet = wallet - ? WHERE id = ?", [amount, userId]);
}
