// Product reviews, written after "Order received". One per product per order; they earn points
// (text +1, at least 2 photos +3, a video +5: reviewPoints() in src/constants.js) and show on the product page.
//   GET  /api/reviews/product/:sku   public: { average, count, reviews: [{ id, name, rating, body, photos, video, date, reply: { body, date } | null }] }
//   (the shop's reply is written by staff in routes/admin.js: PUT /api/admin/reviews/:id/reply)
//   POST /api/reviews                customers, multipart: orderNo, sku, rating (1–5), body?, photos (0–5), video (0–1)
//                                    → { review, earned, points (new balance) }
// Files go to server/uploads/reviews/ under random names; photos up to 5 MB, a video up to 30 MB.
import { randomBytes } from "node:crypto";
import { mkdirSync, statSync, unlink } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import multer from "multer";
import { MAX_REVIEW_PHOTOS, POINT_VALUE_RM, reviewPoints } from "../../src/constants.js";
import { pool, withTransaction } from "../db.js";
import { HttpError, requireAuth, requireRole, route, text } from "../lib/http.js";
import { awardPoints, pointsBalance } from "../lib/points.js";
import { notifyOrderCustomer } from "../lib/orders.js";

const router = Router();

const uploadDir = fileURLToPath(new URL("../uploads/reviews/", import.meta.url));
mkdirSync(uploadDir, { recursive: true });
const PHOTO_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const VIDEO_TYPES = { "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov" };
const MAX_PHOTO_MB = 5;
const MAX_VIDEO_MB = 30;
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => cb(null, `${randomBytes(12).toString("hex")}${PHOTO_TYPES[file.mimetype] || VIDEO_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: MAX_VIDEO_MB * 1024 * 1024, files: MAX_REVIEW_PHOTOS + 1 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === "photos" && PHOTO_TYPES[file.mimetype]) return cb(null, true);
    if (file.fieldname === "video" && VIDEO_TYPES[file.mimetype]) return cb(null, true);
    cb(new HttpError(400, file.fieldname === "video" ? "The video must be MP4, WebM or MOV." : "Photos must be JPG, PNG or WebP images."));
  },
});
const fields = upload.fields([
  { name: "photos", maxCount: MAX_REVIEW_PHOTOS },
  { name: "video", maxCount: 1 },
]);
const removeFiles = (files) => files.forEach((f) => unlink(join(uploadDir, f.filename), () => {}));

// "Nurul A." — first name and the first letter of the last
export function shortName(name) {
  const parts = String(name || "Customer").trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts.at(-1)[0].toUpperCase()}.` : parts[0];
}

router.get(
  "/product/:sku",
  route(async (req, res) => {
    const [rows] = await pool.query(
      `SELECT r.id, r.rating, r.body, r.reply, r.replied_at, r.created_at, u.name
         FROM product_reviews r JOIN products p ON p.id = r.product_id JOIN users u ON u.id = r.user_id
        WHERE p.sku = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 100`,
      [req.params.sku]
    );
    const [media] = rows.length ? await pool.query("SELECT review_id, kind, url FROM review_media WHERE review_id IN (?) ORDER BY id", [rows.map((r) => r.id)]) : [[]];
    const reviews = rows.map((r) => ({
      id: r.id,
      name: shortName(r.name),
      rating: r.rating,
      body: r.body,
      date: r.created_at,
      photos: media.filter((m) => m.review_id === r.id && m.kind === "photo").map((m) => m.url),
      video: media.find((m) => m.review_id === r.id && m.kind === "video")?.url ?? null,
      reply: r.reply ? { body: r.reply, date: r.replied_at } : null,
    }));
    const average = reviews.length ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10 : null;
    res.json({ average, count: reviews.length, reviews });
  })
);

router.post(
  "/",
  requireAuth,
  requireRole("customer"),
  fields,
  route(async (req, res) => {
    const photos = req.files?.photos ?? [];
    const video = req.files?.video?.[0] ?? null;
    const files = [...photos, ...(video ? [video] : [])];
    try {
      for (const p of photos) if (statSync(p.path).size > MAX_PHOTO_MB * 1024 * 1024) throw new HttpError(400, `Each photo must be under ${MAX_PHOTO_MB} MB.`);
      const orderNo = text(req.body.orderNo, "Order", { max: 20 });
      const sku = text(req.body.sku, "Product", { max: 40 });
      const rating = Number(req.body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, "Choose 1 to 5 stars.");
      const body = text(req.body.body, "Review", { max: 1000, optional: true });
      if (!body && photos.length === 0 && !video) throw new HttpError(400, "Write a few words, or add photos or a video.");
      const points = reviewPoints({ text: body, photos: photos.length, video: Boolean(video) });

      let reviewId;
      let sendEmail = () => {};
      await withTransaction(async (db) => {
        const [[o]] = await db.query("SELECT id, status FROM orders WHERE order_no = ? AND user_id = ? FOR UPDATE", [orderNo, req.user.id]);
        if (!o) throw new HttpError(404, "Order not found.");
        if (o.status !== "Completed") throw new HttpError(409, "Press \"Order received\" first, then review the products.");
        const [[item]] = await db.query("SELECT product_id, product_name FROM order_items WHERE order_id = ? AND sku = ? LIMIT 1", [o.id, sku]);
        if (!item) throw new HttpError(404, "That product isn't in this order.");
        let r;
        try {
          [r] = await db.query("INSERT INTO product_reviews (user_id, order_id, product_id, sku, product_name, rating, body, points) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [
            req.user.id,
            o.id,
            item.product_id,
            sku,
            item.product_name,
            rating,
            body,
            points,
          ]);
        } catch (err) {
          if (err.code === "ER_DUP_ENTRY") throw new HttpError(409, "You've already reviewed this product for this order.");
          throw err;
        }
        reviewId = r.insertId;
        for (const p of photos) await db.query("INSERT INTO review_media (review_id, kind, url) VALUES (?, 'photo', ?)", [reviewId, `/uploads/reviews/${p.filename}`]);
        if (video) await db.query("INSERT INTO review_media (review_id, kind, url) VALUES (?, 'video', ?)", [reviewId, `/uploads/reviews/${video.filename}`]);
        await awardPoints(db, req.user.id, points, "review", `review:${reviewId}`, `Review of ${item.product_name}`);
        if (points > 0) {
          const [[u]] = await db.query("SELECT points FROM users WHERE id = ?", [req.user.id]);
          sendEmail = await notifyOrderCustomer(
            db,
            { order_no: orderNo, user_id: req.user.id },
            `You earned ${points} point${points === 1 ? "" : "s"}`,
            `Thanks for reviewing ${item.product_name}! You now have ${u.points} points, worth RM ${(u.points * POINT_VALUE_RM).toFixed(2)} off your next order.`
          );
        }
      });
      sendEmail();
      const balance = await pointsBalance(pool, req.user.id);
      res.status(201).json({
        review: { id: reviewId, rating, points },
        earned: points,
        points: balance,
        value: Math.round(balance * POINT_VALUE_RM * 100) / 100,
      });
    } catch (err) {
      removeFiles(files); // don't keep files of a review that wasn't saved
      throw err;
    }
  })
);

export default router;
