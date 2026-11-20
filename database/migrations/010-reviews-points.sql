-- Tracking numbers, "order received", product reviews and points. Keeps all data. Run once as root.
--   orders: courier + tracking number (given when staff mark it Shipped), when it was received, and the
--           points spent on it (points_discount comes off the price before SST).
--   users.points: the customer's balance; point_transactions: every change to it (unique per ref, so the
--           same points can't be given twice).
--   product_reviews + review_media: one review per product per completed order, with photos and a video.
USE vse_sport_centre;

ALTER TABLE users ADD COLUMN points INT NOT NULL DEFAULT 0 AFTER address;

ALTER TABLE orders
  ADD COLUMN courier VARCHAR(40) NULL AFTER delivery_address,
  ADD COLUMN tracking_no VARCHAR(40) NULL AFTER courier,
  ADD COLUMN shipped_at TIMESTAMP NULL AFTER tracking_no,
  ADD COLUMN received_at TIMESTAMP NULL AFTER shipped_at,
  ADD COLUMN points_used INT NOT NULL DEFAULT 0 AFTER total,
  ADD COLUMN points_discount DECIMAL(10, 2) NOT NULL DEFAULT 0 AFTER points_used;

CREATE TABLE IF NOT EXISTS point_transactions (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  points      INT NOT NULL,                   -- + earned, − spent
  reason      VARCHAR(20) NOT NULL,           -- daily, review, order, refund
  ref         VARCHAR(40) NOT NULL,           -- daily:2026-11-20, review:12, order:ORD-…, refund:ORD-…
  note        VARCHAR(255) NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_points_ref (user_id, ref),
  CONSTRAINT fk_points_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_reviews (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  order_id      INT NOT NULL,
  product_id    INT NULL,                     -- NULL once the product is deleted (the review keeps its name)
  sku           VARCHAR(40) NOT NULL,
  product_name  VARCHAR(150) NOT NULL,
  rating        TINYINT UNSIGNED NOT NULL,    -- 1–5 stars
  body          VARCHAR(1000) NULL,
  points        INT NOT NULL DEFAULT 0,       -- points it earned
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_review_order_sku (order_id, sku),
  INDEX idx_reviews_product (product_id, created_at),
  CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS review_media (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  review_id   INT NOT NULL,
  kind        ENUM('photo', 'video') NOT NULL,
  url         VARCHAR(255) NOT NULL,          -- /uploads/reviews/<random>.jpg / .mp4
  CONSTRAINT fk_rmedia_review FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE
);
