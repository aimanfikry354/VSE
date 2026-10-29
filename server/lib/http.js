// Small Express helpers: async error handling, HTTP errors, auth & role checks.
import { readToken } from "./token.js";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Lets route handlers be async; errors go to the error middleware
export function route(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

// Requires "Authorization: Bearer <token>"; sets req.user = { id, role, name }
export function requireAuth(req, res, next) {
  const header = req.get("authorization") || "";
  const user = readToken(header.startsWith("Bearer ") ? header.slice(7) : null);
  if (!user) return next(new HttpError(401, "Please sign in again."));
  req.user = user;
  next();
}

// Role check enforced on the server — hiding a button in the UI is not security
export function requireRole(...roles) {
  return (req, res, next) => (roles.includes(req.user.role) ? next() : next(new HttpError(403, "Your role isn't allowed to do this.")));
}

// --- Input validation ---

export function money(value, field, { optional = false } = {}) {
  if (optional && (value === null || value === undefined || value === "")) return null;
  const n = Number(value);
  // At most 2 decimal places (tolerance for floating point, e.g. 19.99 * 100)
  if (!Number.isFinite(n) || n < 0 || Math.abs(Math.round(n * 100) - n * 100) > 1e-6) throw new HttpError(400, `${field} must be a valid amount in RM.`);
  return Math.round(n * 100) / 100;
}

export function positiveInt(value, field) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${field} must be a whole number above 0.`);
  return n;
}

export function text(value, field, { max = 255, optional = false } = {}) {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s && !optional) throw new HttpError(400, `${field} is required.`);
  if (s.length > max) throw new HttpError(400, `${field} must be ${max} characters or fewer.`);
  return s || null;
}

export function email(value) {
  const s = text(value, "Email", { max: 150 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new HttpError(400, "Enter a valid email address.");
  return s;
}

// At least 8 characters with a letter and a number
export function newPassword(value, field = "Password") {
  const s = typeof value === "string" ? value : "";
  if (s.length < 8 || !/[A-Za-z]/.test(s) || !/\d/.test(s)) {
    throw new HttpError(400, `${field} must be at least 8 characters and include a letter and a number.`);
  }
  if (s.length > 200) throw new HttpError(400, `${field} is too long.`);
  return s;
}

export function isoDate(value, field) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || Number.isNaN(Date.parse(value))) throw new HttpError(400, `${field} must be a date (YYYY-MM-DD).`);
  return value;
}
