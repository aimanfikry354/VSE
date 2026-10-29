// Signed login tokens (same idea as a JWT): base64url(payload) + "." + HMAC-SHA256 signature.
// The secret lives in server/.env, so tokens can't be forged by the browser.
import { createHmac, timingSafeEqual } from "node:crypto";

// Customers stay signed in for a week; staff (boss/worker) for one working day
const TTL_SECONDS = { customer: 7 * 24 * 60 * 60, worker: 8 * 60 * 60, boss: 8 * 60 * 60 };

function secret() {
  const s = process.env.TOKEN_SECRET;
  if (!s || s.length < 16) throw new Error("TOKEN_SECRET in server/.env must be at least 16 characters");
  return s;
}

function sign(data) {
  return createHmac("sha256", secret()).update(data).digest("base64url");
}

export function createToken(user) {
  const payload = { id: user.id, role: user.role, name: user.name, exp: Math.floor(Date.now() / 1000) + (TTL_SECONDS[user.role] ?? TTL_SECONDS.worker) };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data)}`;
}

// Returns the payload, or null if the token is missing, tampered with or expired
export function readToken(token) {
  if (!token || !token.includes(".")) return null;
  const [data, signature] = token.split(".");
  const expected = Buffer.from(sign(data));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString());
    return payload.exp > Date.now() / 1000 ? payload : null;
  } catch {
    return null;
  }
}
