// A customer's address book: several delivery addresses, each entered part by part, one of them the default.
// The default is also copied into users.address as one line (checkout pre-fills it), so every change here
// re-syncs that column in the same transaction. Every route answers { addresses, address } (the default line).
//   GET    /api/addresses              the list, default first
//   POST   /api/addresses              add one (up to MAX_ADDRESSES); the first one becomes the default
//   PUT    /api/addresses/:id          edit one
//   POST   /api/addresses/:id/default  make it the default
//   DELETE /api/addresses/:id          remove it (when it was the default, the oldest other one takes over)
import { Router } from "express";
import { DEFAULT_COUNTRY, MAX_ADDRESSES, formatAddress, postcodeOk } from "../../src/constants.js";
import { pool, withTransaction } from "../db.js";
import { HttpError, requireAuth, requireRole, route, text } from "../lib/http.js";

const router = Router();
router.use(requireAuth, requireRole("customer"));

const COLUMNS = "id, label, line1, line2, postcode, city, state, country, is_default";

function shape(row) {
  const a = { id: row.id, label: row.label, line1: row.line1, line2: row.line2, postcode: row.postcode, city: row.city, state: row.state, country: row.country, isDefault: Boolean(row.is_default) };
  return { ...a, full: formatAddress(a) };
}

// body: { label, line1, line2, postcode, city, state, country } — all but line2 are needed
function addressFrom(body) {
  const a = {
    label: text(body.label, "Label", { max: 40, optional: true }) || "Home",
    line1: text(body.line1, "House / unit number and street", { max: 150, optional: true }),
    line2: text(body.line2, "Area", { max: 150, optional: true }),
    postcode: text(body.postcode, "Postcode", { max: 10, optional: true }),
    city: text(body.city, "City / town", { max: 80, optional: true }),
    state: text(body.state, "State", { max: 60, optional: true }),
    country: text(body.country, "Country", { max: 60, optional: true }),
  };
  const missing = [["line1", "the house / unit number and street"], ["postcode", "the postcode"], ["city", "the city or town"], ["state", "the state"], ["country", "the country"]].find(([k]) => !a[k]);
  if (missing) throw new HttpError(400, `Please fill in ${missing[1]}.`);
  if (!postcodeOk(a.postcode, a.country)) {
    throw new HttpError(400, a.country.toLowerCase() === DEFAULT_COUNTRY.toLowerCase() ? "A Malaysian postcode has 5 digits, e.g. 86400." : "Enter a valid postcode.");
  }
  a.postcode = a.postcode.toUpperCase();
  return a;
}

async function listFor(db, userId) {
  const [rows] = await db.query(`SELECT ${COLUMNS} FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, id`, [userId]);
  return rows.map(shape);
}

// Makes sure exactly one address is the default (the oldest when none is) and copies it into users.address
async function syncDefault(conn, userId) {
  const [rows] = await conn.query(`SELECT ${COLUMNS} FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, id FOR UPDATE`, [userId]);
  const def = rows[0];
  if (def && !def.is_default) await conn.query("UPDATE user_addresses SET is_default = 1 WHERE id = ?", [def.id]);
  await conn.query("UPDATE users SET address = ? WHERE id = ?", [def ? shape(def).full : null, userId]);
}

async function reply(res, userId) {
  const addresses = await listFor(pool, userId);
  res.json({ addresses, address: addresses.find((a) => a.isDefault)?.full ?? null });
}

// The customer's own address, locked, or 404
async function ownAddress(conn, req) {
  const [[row]] = await conn.query("SELECT id, is_default FROM user_addresses WHERE id = ? AND user_id = ? FOR UPDATE", [Number(req.params.id) || 0, req.user.id]);
  if (!row) throw new HttpError(404, "That address wasn't found.");
  return row;
}

router.get(
  "/",
  route(async (req, res) => reply(res, req.user.id))
);

router.post(
  "/",
  route(async (req, res) => {
    const a = addressFrom(req.body);
    await withTransaction(async (conn) => {
      // Lock the account row so two quick adds can't both pass the limit
      await conn.query("SELECT id FROM users WHERE id = ? FOR UPDATE", [req.user.id]);
      const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM user_addresses WHERE user_id = ?", [req.user.id]);
      if (n >= MAX_ADDRESSES) throw new HttpError(409, `You can save up to ${MAX_ADDRESSES} addresses. Remove one to add another.`);
      const makeDefault = n === 0 || req.body.isDefault === true;
      if (makeDefault) await conn.query("UPDATE user_addresses SET is_default = 0 WHERE user_id = ?", [req.user.id]);
      await conn.query(
        "INSERT INTO user_addresses (user_id, label, line1, line2, postcode, city, state, country, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [req.user.id, a.label, a.line1, a.line2, a.postcode, a.city, a.state, a.country, makeDefault ? 1 : 0]
      );
      await syncDefault(conn, req.user.id);
    });
    res.status(201);
    await reply(res, req.user.id);
  })
);

router.put(
  "/:id",
  route(async (req, res) => {
    const a = addressFrom(req.body);
    await withTransaction(async (conn) => {
      const row = await ownAddress(conn, req);
      if (req.body.isDefault === true && !row.is_default) await conn.query("UPDATE user_addresses SET is_default = 0 WHERE user_id = ?", [req.user.id]);
      await conn.query(
        "UPDATE user_addresses SET label = ?, line1 = ?, line2 = ?, postcode = ?, city = ?, state = ?, country = ?, is_default = ? WHERE id = ?",
        [a.label, a.line1, a.line2, a.postcode, a.city, a.state, a.country, row.is_default || req.body.isDefault === true ? 1 : 0, row.id]
      );
      await syncDefault(conn, req.user.id);
    });
    await reply(res, req.user.id);
  })
);

router.post(
  "/:id/default",
  route(async (req, res) => {
    await withTransaction(async (conn) => {
      const row = await ownAddress(conn, req);
      await conn.query("UPDATE user_addresses SET is_default = (id = ?) WHERE user_id = ?", [row.id, req.user.id]);
      await syncDefault(conn, req.user.id);
    });
    await reply(res, req.user.id);
  })
);

router.delete(
  "/:id",
  route(async (req, res) => {
    await withTransaction(async (conn) => {
      const row = await ownAddress(conn, req);
      await conn.query("DELETE FROM user_addresses WHERE id = ?", [row.id]);
      await syncDefault(conn, req.user.id);
    });
    await reply(res, req.user.id);
  })
);

export default router;
