// Password hashing with Node's built-in scrypt (memory-hard, like bcrypt). Stored format:
//   scrypt$<salt hex>$<hash hex>
// Shared by the API (login) and scripts/export-catalog.mjs (seeded admin accounts).
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, KEY_LENGTH).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  const [scheme, salt, hash] = String(stored).split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// ---------------------------------------------------------------------------
// "Show my password" (profile → Password → eye button): next to the hash we keep an encrypted copy
// (users.password_sealed), AES-256-GCM with a key derived from TOKEN_SECRET. Sign-in still only checks the
// hash. Format: v1.<iv>.<tag>.<ciphertext> (base64url). Changing TOKEN_SECRET makes old copies unreadable
// (openPassword gives null; they are written again at the next sign-in or password change).
// ---------------------------------------------------------------------------
function revealKey() {
  const secret = process.env.TOKEN_SECRET;
  if (!secret) return null;
  return Buffer.from(hkdfSync("sha256", secret, "vse-sport-centre", "password-reveal-v1", 32));
}

export function sealPassword(password) {
  const key = revealKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(String(password), "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function openPassword(sealed) {
  const key = revealKey();
  const [v, iv, tag, data] = String(sealed ?? "").split(".");
  if (!key || v !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
