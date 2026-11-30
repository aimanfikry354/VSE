// "Continue with Google" for customers. The browser gets an ID token from Google (Google Identity Services);
// verifyGoogleToken() checks it with Google's keys (signature, expiry, and that it was issued for our
// GOOGLE_CLIENT_ID), and googleAccount() turns the verified profile into one of our customer accounts.
import { randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { HttpError } from "./http.js";
import { hashPassword } from "./password.js";

export const googleClientId = () => (process.env.GOOGLE_CLIENT_ID || "").trim() || null;

let client = null;

// The verified Google profile: { sub, email, email_verified, name, ... }
export async function verifyGoogleToken(idToken) {
  const clientId = googleClientId();
  if (!clientId) throw new HttpError(503, "Google sign-in isn't set up yet.");
  if (typeof idToken !== "string" || idToken.length < 20 || idToken.length > 4096) throw new HttpError(400, "Google sign-in failed. Please try again.");
  client ||= new OAuth2Client(clientId);
  try {
    const ticket = await client.verifyIdToken({ idToken, audience: clientId });
    return ticket.getPayload();
  } catch {
    throw new HttpError(401, "Google sign-in failed. Please try again.");
  }
}

// The customer account for a verified Google profile, in the caller's transaction: found by its Google id, else
// by the (verified) email, which links Google to an existing customer; otherwise a new customer account is made.
// New accounts get a random password nobody knows: "Forgot password?" sets a real one if they want it.
// Staff (worker / boss) accounts can't use Google: they keep signing in with their password.
// Returns { id, created }.
export async function googleAccount(db, profile) {
  const email = String(profile?.email || "").toLowerCase();
  if (!profile?.sub || !email) throw new HttpError(400, "Google didn't share an email address.");
  if (profile.email_verified !== true && profile.email_verified !== "true") {
    throw new HttpError(403, "Verify your email address with Google first, then try again.");
  }
  const [[byGoogle]] = await db.query("SELECT id, role, is_active FROM users WHERE google_id = ? FOR UPDATE", [profile.sub]);
  const [[byEmail]] = byGoogle ? [[null]] : await db.query("SELECT id, role, is_active, google_id FROM users WHERE email = ? FOR UPDATE", [email]);
  const user = byGoogle || byEmail;

  if (user) {
    if (user.role !== "customer") throw new HttpError(403, "Staff accounts sign in with their email and password.");
    if (!user.is_active) throw new HttpError(403, "This account has been deactivated. Please contact the shop.");
    if (byEmail && byEmail.google_id && byEmail.google_id !== profile.sub) throw new HttpError(409, "This email is linked to a different Google account.");
    await db.query("UPDATE users SET google_id = ?, last_login_at = NOW() WHERE id = ?", [profile.sub, user.id]);
    return { id: user.id, created: false };
  }

  const name = String(profile.name || profile.given_name || email.split("@")[0]).trim().slice(0, 100);
  const [r] = await db.query(
    "INSERT INTO users (name, email, password_hash, role, google_id, last_login_at) VALUES (?, ?, ?, 'customer', ?, NOW())",
    [name, email, hashPassword(randomBytes(32).toString("hex")), profile.sub]
  );
  return { id: r.insertId, created: true };
}
