// Accounts for everyone — customers, workers and the boss sign in the same way.
// The role stored on the account decides what they can do afterwards.
//   POST /api/auth/register   new customer account
//   POST /api/auth/login      any role
//   GET  /api/auth/me         current account
//   PUT  /api/auth/me         update name / phone / address
//   POST /api/auth/password   change own password
import { Router } from "express";
import { logActivity, pool } from "../db.js";
import { HttpError, email, newPassword, requireAuth, route, text } from "../lib/http.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { createToken } from "../lib/token.js";

const router = Router();

const PROFILE_COLUMNS = "id, name, email, phone, role, title, address";

function session(user) {
  const profile = { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, title: user.title, address: user.address };
  return { token: createToken(profile), user: profile };
}

router.post(
  "/register",
  route(async (req, res) => {
    const name = text(req.body.name, "Name", { max: 100 });
    const mail = email(req.body.email);
    const phone = text(req.body.phone, "Phone number", { max: 30, optional: true });
    const password = newPassword(req.body.password);

    const [[exists]] = await pool.query("SELECT id FROM users WHERE email = ?", [mail]);
    if (exists) throw new HttpError(409, "An account with this email already exists. Try signing in.");

    const [result] = await pool.query(
      "INSERT INTO users (name, email, phone, password_hash, role, last_login_at) VALUES (?, ?, ?, ?, 'customer', NOW())",
      [name, mail, phone, hashPassword(password)]
    );
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`, [result.insertId]);
    res.status(201).json(session(user));
  })
);

router.post(
  "/login",
  route(async (req, res) => {
    const mail = text(req.body.email, "Email", { max: 150 }).toLowerCase();
    const password = text(req.body.password, "Password", { max: 200 });
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS}, password_hash, is_active FROM users WHERE email = ?`, [mail]);
    // Same message whether the email or the password is wrong, so emails can't be probed
    if (!user || !verifyPassword(password, user.password_hash)) throw new HttpError(401, "Incorrect email or password.");
    if (!user.is_active) throw new HttpError(403, "This account has been deactivated. Please contact the shop.");

    await pool.query("UPDATE users SET last_login_at = NOW() WHERE id = ?", [user.id]);
    if (user.role !== "customer") await logActivity(pool, user.id, "Login", `${user.name} signed in`);
    res.json(session(user));
  })
);

router.get(
  "/me",
  requireAuth,
  route(async (req, res) => {
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ? AND is_active = 1`, [req.user.id]);
    if (!user) throw new HttpError(401, "Please sign in again.");
    res.json({ user });
  })
);

router.put(
  "/me",
  requireAuth,
  route(async (req, res) => {
    const name = text(req.body.name, "Name", { max: 100 });
    const phone = text(req.body.phone, "Phone number", { max: 30, optional: true });
    const address = text(req.body.address, "Address", { max: 500, optional: true });
    await pool.query("UPDATE users SET name = ?, phone = ?, address = ? WHERE id = ?", [name, phone, address, req.user.id]);
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`, [req.user.id]);
    res.json({ user });
  })
);

router.post(
  "/password",
  requireAuth,
  route(async (req, res) => {
    const current = text(req.body.currentPassword, "Current password", { max: 200 });
    const next = newPassword(req.body.newPassword, "New password");
    const [[user]] = await pool.query("SELECT name, role, password_hash FROM users WHERE id = ?", [req.user.id]);
    if (!user || !verifyPassword(current, user.password_hash)) throw new HttpError(400, "Your current password is incorrect.");
    await pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(next), req.user.id]);
    if (user.role !== "customer") await logActivity(pool, req.user.id, "Staff", `${user.name} changed their password`);
    res.json({ ok: true });
  })
);

export default router;
