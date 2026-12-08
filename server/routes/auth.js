// Accounts for everyone — customers, workers and the boss sign in the same way.
// The role stored on the account decides what they can do afterwards.
//   POST /api/auth/register   new customer account
//   POST /api/auth/login      any role
//   GET  /api/auth/google/config   { clientId } for the "Continue with Google" button (null when not set up)
//   POST /api/auth/google     { credential } (Google ID token) → signs in or creates a customer account
//   GET  /api/auth/me         current account
//   PUT  /api/auth/me         update name / phone / preferredName (delivery addresses: routes/addresses.js)
//   POST /api/auth/password/code   email a 6-digit code to change the password (needs the current password)
//   POST /api/auth/password   change own password: current password + new password + the emailed code
//   POST /api/auth/password/reveal/code   email a 6-digit code to see the saved password
//   POST /api/auth/password/reveal        { code } → { password } (the saved password, from its encrypted copy)
//   POST /api/auth/email/code { newEmail } → a 6-digit code to the CURRENT email (permission to change it)
//   POST /api/auth/email      { newEmail, code } → the email changes; old and new address are told
//   POST /api/auth/me/photo   upload a profile photo (multipart field "photo", JPG/PNG/WebP up to 2 MB)
//   DELETE /api/auth/me/photo remove it
//   POST /api/auth/me/cover   background picture behind the profile photo (multipart field "cover", JPG/PNG/WebP up to 5 MB)
//   DELETE /api/auth/me/cover remove it
//   POST /api/auth/forgot     email a "reset your password" link (any role; same answer whether the email exists)
//   GET  /api/auth/reset?token=   is this reset link still valid? (shows which account, partly hidden)
//   POST /api/auth/reset      set a new password with the link's token
import { createHash, randomBytes, randomInt } from "node:crypto";
import { mkdirSync, unlink } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import multer from "multer";
import { logActivity, pool, withTransaction } from "../db.js";
import { HttpError, email, newPassword, requireAuth, route, text } from "../lib/http.js";
import { mailConfigured, sendMail } from "../lib/mail.js";
import { hashPassword, openPassword, sealPassword, verifyPassword } from "../lib/password.js";
import { createToken } from "../lib/token.js";
import { googleAccount, googleClientId, verifyGoogleToken } from "../lib/google.js";

const router = Router();

const PROFILE_COLUMNS = "id, name, preferred_name AS preferredName, email, phone, role, title, address, avatar_url AS avatar, cover_url AS cover";

function session(user) {
  const profile = {
    id: user.id,
    name: user.name,
    preferredName: user.preferredName ?? null,
    email: user.email,
    phone: user.phone,
    role: user.role,
    title: user.title,
    address: user.address,
    avatar: user.avatar ?? null,
    cover: user.cover ?? null,
  };
  return { token: createToken(profile), user: profile };
}

// Profile photos: saved under random names in server/uploads/avatars/, served at /uploads/avatars/…
const avatarDir = fileURLToPath(new URL("../uploads/avatars/", import.meta.url));
mkdirSync(avatarDir, { recursive: true });
const AVATAR_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: avatarDir,
    filename: (req, file, cb) => cb(null, `${randomBytes(12).toString("hex")}${AVATAR_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => (AVATAR_TYPES[file.mimetype] ? cb(null, true) : cb(new HttpError(400, "Choose a JPG, PNG or WebP photo."))),
});

// Deletes an old photo file (only ever one of ours, by its file name)
function removeAvatarFile(url) {
  if (url && url.startsWith("/uploads/avatars/")) unlink(join(avatarDir, basename(url)), () => {});
}

// Profile background pictures (behind the profile photo): server/uploads/covers/, random names, up to 5 MB
const coverDir = fileURLToPath(new URL("../uploads/covers/", import.meta.url));
mkdirSync(coverDir, { recursive: true });
const coverUpload = multer({
  storage: multer.diskStorage({
    destination: coverDir,
    filename: (req, file, cb) => cb(null, `${randomBytes(12).toString("hex")}${AVATAR_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => (AVATAR_TYPES[file.mimetype] ? cb(null, true) : cb(new HttpError(400, "Choose a JPG, PNG or WebP picture."))),
});
function removeCoverFile(url) {
  if (url && url.startsWith("/uploads/covers/")) unlink(join(coverDir, basename(url)), () => {});
}

// What to call someone: optional, at most 50 characters; empty means "use the first word of the full name"
const preferredName = (value) => text(value, "Preferred name", { max: 50, optional: true }) || null;

router.post(
  "/register",
  route(async (req, res) => {
    const name = text(req.body.name, "Name", { max: 100 });
    const mail = email(req.body.email);
    const phone = text(req.body.phone, "Phone number", { max: 30, optional: true });
    const called = preferredName(req.body.preferredName);
    const password = newPassword(req.body.password);

    const [[exists]] = await pool.query("SELECT id FROM users WHERE email = ?", [mail]);
    if (exists) throw new HttpError(409, "An account with this email already exists. Try signing in.");

    const [result] = await pool.query(
      "INSERT INTO users (name, preferred_name, email, phone, password_hash, password_sealed, role, last_login_at) VALUES (?, ?, ?, ?, ?, ?, 'customer', NOW())",
      [name, called, mail, phone, hashPassword(password), sealPassword(password)]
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
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS}, password_hash, password_sealed, is_active FROM users WHERE email = ?`, [mail]);
    // Same message whether the email or the password is wrong, so emails can't be probed
    if (!user || !verifyPassword(password, user.password_hash)) throw new HttpError(401, "Incorrect email or password.");
    if (!user.is_active) throw new HttpError(403, "This account has been deactivated. Please contact the shop.");

    await pool.query("UPDATE users SET last_login_at = NOW() WHERE id = ?", [user.id]);
    // Accounts from before "show my password" (or after a TOKEN_SECRET change) get their encrypted copy now
    if (openPassword(user.password_sealed) !== password) await pool.query("UPDATE users SET password_sealed = ? WHERE id = ?", [sealPassword(password), user.id]);
    if (user.role !== "customer") await logActivity(pool, user.id, "Login", `${user.name} signed in`);
    res.json(session(user));
  })
);

// ---------------------------------------------------------------------------
// Continue with Google (customers): see lib/google.js
// ---------------------------------------------------------------------------

router.get(
  "/google/config",
  route(async (req, res) => {
    res.json({ clientId: googleClientId() });
  })
);

router.post(
  "/google",
  route(async (req, res) => {
    const profile = await verifyGoogleToken(req.body.credential);
    let account;
    await withTransaction(async (db) => {
      account = await googleAccount(db, profile);
    });
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`, [account.id]);
    res.status(account.created ? 201 : 200).json({ ...session(user), created: account.created });
  })
);

// ---------------------------------------------------------------------------
// Forgot password: the link in the email holds a random token; only its SHA-256 hash is stored, so the
// database alone can't be used to reset anyone's password. A link works once, for RESET_MINUTES.
// ---------------------------------------------------------------------------

const RESET_MINUTES = 30;
const RESETS_PER_15_MIN = 3; // per account, so nobody can flood someone's inbox
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const appUrl = () => (process.env.APP_URL || "http://localhost:5173").replace(/\/+$/, "");
const roleName = (role) => (role === "boss" ? "Admin 1" : role === "worker" ? "staff" : "customer");

// "aiman@gmail.com" → "ai***@gmail.com"
function maskEmail(mail) {
  const [name, domain] = mail.split("@");
  return `${name.slice(0, 2)}${"*".repeat(Math.min(Math.max(name.length - 2, 3), 6))}@${domain}`;
}

// The reset row for a token that is unused, not expired, and belongs to an active account
async function validReset(db, token, lock = false) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ""))) return null;
  const [[row]] = await db.query(
    `SELECT r.id, r.user_id, u.name, u.email, u.role
       FROM password_resets r JOIN users u ON u.id = r.user_id
      WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > NOW() AND u.is_active = 1${lock ? " FOR UPDATE" : ""}`,
    [sha256(token)]
  );
  return row || null;
}

// body: { email }
router.post(
  "/forgot",
  route(async (req, res) => {
    const mail = email(req.body.email);
    const [[user]] = await pool.query("SELECT id, name, email, role FROM users WHERE email = ? AND is_active = 1", [mail]);
    if (user) {
      const [[recent]] = await pool.query("SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ? AND created_at > NOW() - INTERVAL 15 MINUTE", [user.id]);
      if (recent.n < RESETS_PER_15_MIN) {
        const token = randomBytes(32).toString("hex");
        // Only the newest link works
        await pool.query("UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL", [user.id]);
        await pool.query("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL ? MINUTE)", [user.id, sha256(token), RESET_MINUTES]);
        const link = `${appUrl()}/reset-password?token=${token}`;
        sendMail({
          to: user.email,
          subject: "Reset your password · VSE Sport Centre",
          heading: `Hi ${user.name.split(" ")[0]}, reset your password`,
          lines: [
            `Someone asked to reset the password of your VSE Sport Centre ${roleName(user.role)} account (${user.email}).`,
            `The link works once, for ${RESET_MINUTES} minutes. If it wasn't you, ignore this email: your password stays the same.`,
          ],
          action: { label: "Choose a new password", url: link },
        });
        // Development without email set up: the link goes to the API's terminal instead, so the flow can be tried
        if (!mailConfigured() && process.env.NODE_ENV !== "production") {
          console.log(`ℹ  Email isn't set up (SMTP_* in server/.env), so here is the reset link for ${user.email}, valid ${RESET_MINUTES} min:\n   ${link}`);
        }
        if (user.role !== "customer") await logActivity(pool, user.id, "Staff", `Password reset email requested for ${user.name}`);
      }
    }
    // Same answer either way, so this can't be used to find out who has an account
    res.json({ ok: true, minutes: RESET_MINUTES });
  })
);

router.get(
  "/reset",
  route(async (req, res) => {
    const row = await validReset(pool, req.query.token);
    if (!row) throw new HttpError(400, "This reset link has expired or has already been used. Ask for a new one.");
    res.json({ email: maskEmail(row.email) });
  })
);

// body: { token, password }
router.post(
  "/reset",
  route(async (req, res) => {
    const password = newPassword(req.body.password, "New password");
    let account;
    await withTransaction(async (db) => {
      const row = await validReset(db, req.body.token, true);
      if (!row) throw new HttpError(400, "This reset link has expired or has already been used. Ask for a new one.");
      await db.query("UPDATE users SET password_hash = ?, password_sealed = ? WHERE id = ?", [hashPassword(password), sealPassword(password), row.user_id]);
      // This link and any older ones stop working
      await db.query("UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL", [row.user_id]);
      if (row.role !== "customer") await logActivity(db, row.user_id, "Staff", `${row.name} reset their password by email`);
      account = row;
    });
    sendMail({
      to: account.email,
      subject: "Your password was changed · VSE Sport Centre",
      heading: `Hi ${account.name.split(" ")[0]}, your password was changed`,
      lines: ["Your VSE Sport Centre password was just reset using the link we emailed you.", "If this wasn't you, contact the shop straight away."],
    });
    res.json({ ok: true, email: account.email });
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
    if ("preferredName" in req.body) {
      await pool.query("UPDATE users SET name = ?, phone = ?, preferred_name = ? WHERE id = ?", [name, phone, preferredName(req.body.preferredName), req.user.id]);
    } else {
      await pool.query("UPDATE users SET name = ?, phone = ? WHERE id = ?", [name, phone, req.user.id]);
    }
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`, [req.user.id]);
    res.json({ user });
  })
);

router.post(
  "/me/photo",
  requireAuth,
  avatarUpload.single("photo"),
  route(async (req, res) => {
    if (!req.file) throw new HttpError(400, "Choose a photo to upload.");
    const [[old]] = await pool.query("SELECT avatar_url FROM users WHERE id = ?", [req.user.id]);
    await pool.query("UPDATE users SET avatar_url = ? WHERE id = ?", [`/uploads/avatars/${req.file.filename}`, req.user.id]);
    removeAvatarFile(old?.avatar_url);
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`, [req.user.id]);
    res.json({ user });
  })
);

router.delete(
  "/me/photo",
  requireAuth,
  route(async (req, res) => {
    const [[old]] = await pool.query("SELECT avatar_url FROM users WHERE id = ?", [req.user.id]);
    await pool.query("UPDATE users SET avatar_url = NULL WHERE id = ?", [req.user.id]);
    removeAvatarFile(old?.avatar_url);
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`, [req.user.id]);
    res.json({ user });
  })
);

router.post(
  "/me/cover",
  requireAuth,
  coverUpload.single("cover"),
  route(async (req, res) => {
    if (!req.file) throw new HttpError(400, "Choose a picture to upload.");
    const [[old]] = await pool.query("SELECT cover_url FROM users WHERE id = ?", [req.user.id]);
    await pool.query("UPDATE users SET cover_url = ? WHERE id = ?", [`/uploads/covers/${req.file.filename}`, req.user.id]);
    removeCoverFile(old?.cover_url);
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`, [req.user.id]);
    res.json({ user });
  })
);

router.delete(
  "/me/cover",
  requireAuth,
  route(async (req, res) => {
    const [[old]] = await pool.query("SELECT cover_url FROM users WHERE id = ?", [req.user.id]);
    await pool.query("UPDATE users SET cover_url = NULL WHERE id = ?", [req.user.id]);
    removeCoverFile(old?.cover_url);
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`, [req.user.id]);
    res.json({ user });
  })
);

// ---------------------------------------------------------------------------
// Changing your password needs your current password AND a 6-digit code emailed to you (table email_codes:
// only a hash is stored; one code works once, for CODE_MINUTES, with up to CODE_TRIES tries; asking again
// cancels the older code; at most CODES_PER_15_MIN per account). Without email set up (development) the
// code is printed in the API terminal instead.
// ---------------------------------------------------------------------------
const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const CODES_PER_15_MIN = 3;
const codeHash = (userId, code) => sha256(`${userId}:${code}`);

// body: { currentPassword } → emails the code → { sentTo (masked email), minutes }
router.post(
  "/password/code",
  requireAuth,
  route(async (req, res) => {
    const current = text(req.body.currentPassword, "Current password", { max: 200 });
    const [[user]] = await pool.query("SELECT id, name, email, role, password_hash FROM users WHERE id = ? AND is_active = 1", [req.user.id]);
    if (!user || !verifyPassword(current, user.password_hash)) throw new HttpError(400, "Your current password is incorrect.");
    const [[recent]] = await pool.query(
      "SELECT COUNT(*) AS n FROM email_codes WHERE user_id = ? AND purpose = 'password' AND created_at > NOW() - INTERVAL 15 MINUTE",
      [user.id]
    );
    if (recent.n >= CODES_PER_15_MIN) throw new HttpError(429, "Too many codes asked for. Please wait 15 minutes and try again.");

    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    await pool.query("UPDATE email_codes SET used_at = NOW() WHERE user_id = ? AND purpose = 'password' AND used_at IS NULL", [user.id]);
    await pool.query("INSERT INTO email_codes (user_id, purpose, code_hash, expires_at) VALUES (?, 'password', ?, NOW() + INTERVAL ? MINUTE)", [
      user.id,
      codeHash(user.id, code),
      CODE_MINUTES,
    ]);
    sendMail({
      to: user.email,
      subject: `${code} is your verification code · VSE Sport Centre`,
      heading: `Hi ${user.name.split(" ")[0]}, here is your code`,
      lines: [
        `Your code to change the password of your VSE Sport Centre account is: ${code}`,
        `It works once, for ${CODE_MINUTES} minutes. If you didn't ask to change your password, ignore this email and consider changing it: someone may know your current one.`,
      ],
    });
    if (!mailConfigured() && process.env.NODE_ENV !== "production") {
      console.log(`ℹ  Email isn't set up (SMTP_* in server/.env), so here is the password code for ${user.email}, valid ${CODE_MINUTES} min: ${code}`);
    }
    res.json({ sentTo: maskEmail(user.email), minutes: CODE_MINUTES });
  })
);

// body: { currentPassword, newPassword, code }
router.post(
  "/password",
  requireAuth,
  route(async (req, res) => {
    const current = text(req.body.currentPassword, "Current password", { max: 200 });
    const next = newPassword(req.body.newPassword, "New password");
    const code = String(req.body.code ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) throw new HttpError(400, "Enter the 6-digit code we emailed you.");
    let account;
    await withTransaction(async (db) => {
      const [[user]] = await db.query("SELECT id, name, email, role, password_hash FROM users WHERE id = ? FOR UPDATE", [req.user.id]);
      if (!user || !verifyPassword(current, user.password_hash)) throw new HttpError(400, "Your current password is incorrect.");
      const [[row]] = await db.query(
        `SELECT id, code_hash, attempts FROM email_codes
          WHERE user_id = ? AND purpose = 'password' AND used_at IS NULL AND expires_at > NOW()
          ORDER BY id DESC LIMIT 1 FOR UPDATE`,
        [user.id]
      );
      if (!row) throw new HttpError(400, "This code has expired or was already used. Ask for a new one.");
      if (row.attempts >= CODE_TRIES) throw new HttpError(400, "Too many wrong tries. Ask for a new code.");
      if (row.code_hash !== codeHash(user.id, code)) {
        await db.query("UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?", [row.id]);
        const left = CODE_TRIES - row.attempts - 1;
        // Commit the counted try, then answer
        account = { wrong: left };
        return;
      }
      await db.query("UPDATE email_codes SET used_at = NOW() WHERE id = ?", [row.id]);
      await db.query("UPDATE users SET password_hash = ?, password_sealed = ? WHERE id = ?", [hashPassword(next), sealPassword(next), user.id]);
      if (user.role !== "customer") await logActivity(db, user.id, "Staff", `${user.name} changed their password (verified by email)`);
      account = user;
    });
    if (account.wrong !== undefined) {
      throw new HttpError(400, account.wrong > 0 ? `That code isn't right. ${account.wrong} tr${account.wrong === 1 ? "y" : "ies"} left.` : "Too many wrong tries. Ask for a new code.");
    }
    sendMail({
      to: account.email,
      subject: "Your password was changed · VSE Sport Centre",
      heading: `Hi ${account.name.split(" ")[0]}, your password was changed`,
      lines: ["Your VSE Sport Centre password was just changed from your account page, verified with a code sent to this email.", "If this wasn't you, contact the shop straight away."],
    });
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------------------
// "Show my password" (profile → Password → eye): a 6-digit code to the account's email first (purpose 'reveal',
// same limits as above), then the saved password is decrypted from users.password_sealed. Google-only
// accounts and accounts not signed in since this was added have no copy yet (409, nothing is sent).
// ---------------------------------------------------------------------------
const revealHash = (userId, code) => sha256(`${userId}:reveal:${code}`);
const NO_COPY = "Your password can't be shown yet. Sign out and sign in again with your password (or change it), then try again.";

router.post(
  "/password/reveal/code",
  requireAuth,
  route(async (req, res) => {
    const [[user]] = await pool.query("SELECT id, name, email, password_sealed FROM users WHERE id = ? AND is_active = 1", [req.user.id]);
    if (!user) throw new HttpError(404, "Account not found.");
    if (!openPassword(user.password_sealed)) throw new HttpError(409, NO_COPY);
    const [[recent]] = await pool.query(
      "SELECT COUNT(*) AS n FROM email_codes WHERE user_id = ? AND purpose = 'reveal' AND created_at > NOW() - INTERVAL 15 MINUTE",
      [user.id]
    );
    if (recent.n >= CODES_PER_15_MIN) throw new HttpError(429, "Too many codes asked for. Please wait 15 minutes and try again.");

    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    await pool.query("UPDATE email_codes SET used_at = NOW() WHERE user_id = ? AND purpose = 'reveal' AND used_at IS NULL", [user.id]);
    await pool.query("INSERT INTO email_codes (user_id, purpose, code_hash, expires_at) VALUES (?, 'reveal', ?, NOW() + INTERVAL ? MINUTE)", [
      user.id,
      revealHash(user.id, code),
      CODE_MINUTES,
    ]);
    sendMail({
      to: user.email,
      subject: `${code} is your verification code · VSE Sport Centre`,
      heading: `Hi ${user.name.split(" ")[0]}, here is your code`,
      lines: [
        `Your code to show the password of your VSE Sport Centre account on your profile page is: ${code}`,
        `It works once, for ${CODE_MINUTES} minutes. If you didn't ask for it, someone may be signed in to your account: change your password.`,
      ],
    });
    if (!mailConfigured() && process.env.NODE_ENV !== "production") {
      console.log(`ℹ  Email isn't set up (SMTP_* in server/.env), so here is the show-password code for ${user.email}, valid ${CODE_MINUTES} min: ${code}`);
    }
    res.json({ sentTo: maskEmail(user.email), minutes: CODE_MINUTES });
  })
);

// body: { code } → { password }
router.post(
  "/password/reveal",
  requireAuth,
  route(async (req, res) => {
    const code = String(req.body.code ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) throw new HttpError(400, "Enter the 6-digit code we emailed you.");
    let result;
    await withTransaction(async (db) => {
      const [[user]] = await db.query("SELECT id, name, role, password_sealed FROM users WHERE id = ? AND is_active = 1", [req.user.id]);
      if (!user) throw new HttpError(404, "Account not found.");
      const [[row]] = await db.query(
        `SELECT id, code_hash, attempts FROM email_codes
          WHERE user_id = ? AND purpose = 'reveal' AND used_at IS NULL AND expires_at > NOW()
          ORDER BY id DESC LIMIT 1 FOR UPDATE`,
        [user.id]
      );
      if (!row) throw new HttpError(400, "This code has expired or was already used. Ask for a new one.");
      if (row.attempts >= CODE_TRIES) throw new HttpError(400, "Too many wrong tries. Ask for a new code.");
      if (row.code_hash !== revealHash(user.id, code)) {
        await db.query("UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?", [row.id]);
        result = { wrong: CODE_TRIES - row.attempts - 1 };
        return;
      }
      await db.query("UPDATE email_codes SET used_at = NOW() WHERE id = ?", [row.id]);
      result = { password: openPassword(user.password_sealed) };
      if (result.password && user.role !== "customer") await logActivity(db, user.id, "Staff", `${user.name} viewed their saved password (verified by email)`);
    });
    if (result.wrong !== undefined) {
      throw new HttpError(400, result.wrong > 0 ? `That code isn't right. ${result.wrong} tr${result.wrong === 1 ? "y" : "ies"} left.` : "Too many wrong tries. Ask for a new code.");
    }
    if (!result.password) throw new HttpError(409, NO_COPY);
    res.set("Cache-Control", "no-store").json({ password: result.password });
  })
);

// ---------------------------------------------------------------------------
// Changing your email needs permission from the email you have now: a 6-digit code is sent there (same rules as the
// password code: table email_codes, purpose 'email', CODE_MINUTES, CODE_TRIES, CODES_PER_15_MIN). The code is tied
// to the new address (it is part of the hash), so it can't be used for a different one. Afterwards both the old
// and the new address get a notice. Google sign-in keeps working (it matches by google_id).
// ---------------------------------------------------------------------------
const emailCodeHash = (userId, newEmail, code) => sha256(`${userId}:email:${newEmail}:${code}`);

async function emailTaken(db, mail, userId) {
  const [[row]] = await db.query("SELECT id FROM users WHERE email = ? AND id <> ?", [mail, userId]);
  return Boolean(row);
}

// body: { newEmail } → emails the code to the CURRENT address → { sentTo (masked), minutes }
router.post(
  "/email/code",
  requireAuth,
  route(async (req, res) => {
    const next = email(req.body.newEmail);
    const [[user]] = await pool.query("SELECT id, name, email FROM users WHERE id = ? AND is_active = 1", [req.user.id]);
    if (!user) throw new HttpError(401, "Please sign in again.");
    if (next === user.email.toLowerCase()) throw new HttpError(400, "That is already your email.");
    if (await emailTaken(pool, next, user.id)) throw new HttpError(409, "Another account already uses that email.");
    const [[recent]] = await pool.query(
      "SELECT COUNT(*) AS n FROM email_codes WHERE user_id = ? AND purpose = 'email' AND created_at > NOW() - INTERVAL 15 MINUTE",
      [user.id]
    );
    if (recent.n >= CODES_PER_15_MIN) throw new HttpError(429, "Too many codes asked for. Please wait 15 minutes and try again.");

    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    await pool.query("UPDATE email_codes SET used_at = NOW() WHERE user_id = ? AND purpose = 'email' AND used_at IS NULL", [user.id]);
    await pool.query("INSERT INTO email_codes (user_id, purpose, code_hash, expires_at) VALUES (?, 'email', ?, NOW() + INTERVAL ? MINUTE)", [
      user.id,
      emailCodeHash(user.id, next, code),
      CODE_MINUTES,
    ]);
    sendMail({
      to: user.email,
      subject: `${code} is your verification code · VSE Sport Centre`,
      heading: `Hi ${user.name.split(" ")[0]}, here is your code`,
      lines: [
        `Someone asked to change the email of your VSE Sport Centre account to ${next}. To allow it, enter this code: ${code}`,
        `It works once, for ${CODE_MINUTES} minutes. If you didn't ask for this, ignore this email: your email stays the same.`,
      ],
    });
    if (!mailConfigured() && process.env.NODE_ENV !== "production") {
      console.log(`ℹ  Email isn't set up (SMTP_* in server/.env), so here is the email-change code for ${user.email}, valid ${CODE_MINUTES} min: ${code}`);
    }
    res.json({ sentTo: maskEmail(user.email), minutes: CODE_MINUTES });
  })
);

// body: { newEmail, code } → { user }
router.post(
  "/email",
  requireAuth,
  route(async (req, res) => {
    const next = email(req.body.newEmail);
    const code = String(req.body.code ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) throw new HttpError(400, "Enter the 6-digit code we emailed you.");
    let result;
    await withTransaction(async (db) => {
      const [[user]] = await db.query("SELECT id, name, email, role FROM users WHERE id = ? AND is_active = 1 FOR UPDATE", [req.user.id]);
      if (!user) throw new HttpError(401, "Please sign in again.");
      const [[row]] = await db.query(
        `SELECT id, code_hash, attempts FROM email_codes
          WHERE user_id = ? AND purpose = 'email' AND used_at IS NULL AND expires_at > NOW()
          ORDER BY id DESC LIMIT 1 FOR UPDATE`,
        [user.id]
      );
      if (!row) throw new HttpError(400, "This code has expired or was already used. Ask for a new one.");
      if (row.attempts >= CODE_TRIES) throw new HttpError(400, "Too many wrong tries. Ask for a new code.");
      if (row.code_hash !== emailCodeHash(user.id, next, code)) {
        await db.query("UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?", [row.id]);
        result = { wrong: CODE_TRIES - row.attempts - 1 }; // commit the counted try, then answer
        return;
      }
      if (await emailTaken(db, next, user.id)) throw new HttpError(409, "Another account already uses that email.");
      await db.query("UPDATE email_codes SET used_at = NOW() WHERE id = ?", [row.id]);
      try {
        await db.query("UPDATE users SET email = ? WHERE id = ?", [next, user.id]);
      } catch (err) {
        if (err.code === "ER_DUP_ENTRY") throw new HttpError(409, "Another account already uses that email.");
        throw err;
      }
      if (user.role !== "customer") await logActivity(db, user.id, "Staff", `${user.name} changed their email (verified by email)`);
      result = { user, oldEmail: user.email };
    });
    if (result.wrong !== undefined) {
      throw new HttpError(400, result.wrong > 0 ? `That code isn't right. ${result.wrong} tr${result.wrong === 1 ? "y" : "ies"} left.` : "Too many wrong tries. Ask for a new code.");
    }
    const first = result.user.name.split(" ")[0];
    sendMail({
      to: result.oldEmail,
      subject: "Your email was changed · VSE Sport Centre",
      heading: `Hi ${first}, your email was changed`,
      lines: [`Your VSE Sport Centre account now uses ${next}, approved with a code sent to this address.`, "If this wasn't you, contact the shop straight away."],
    });
    sendMail({
      to: next,
      subject: "This is now your VSE Sport Centre email",
      heading: `Hi ${first}, welcome to your new email`,
      lines: ["Sign in to VSE Sport Centre with this address from now on. Order and booking updates will come here."],
    });
    const [[user]] = await pool.query(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`, [req.user.id]);
    res.json({ user });
  })
);

export default router;
