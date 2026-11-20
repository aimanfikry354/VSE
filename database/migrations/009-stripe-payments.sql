-- Stripe payments: shop orders, stringing bookings and accepted repair prices are paid online.
--   payments: one row per payment in progress (what it is for, the amount, the Stripe PaymentIntent). The
--             order or booking is only created once Stripe says the money was taken.
--   orders / bookings: the Stripe reference, how it was paid, and when it was refunded.
-- Keeps all data (older orders keep their simulated PAY-… reference). Run once as root.
USE vse_sport_centre;

CREATE TABLE IF NOT EXISTS payments (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  user_id        INT NOT NULL,
  purpose        ENUM('order', 'stringing', 'repair') NOT NULL,
  amount         DECIMAL(10, 2) NOT NULL,          -- RM charged
  stripe_intent  VARCHAR(64) NULL UNIQUE,          -- pi_…
  status         ENUM('pending', 'completed', 'refunded') NOT NULL DEFAULT 'pending',
  payload        JSON NOT NULL,                    -- the checked order / booking, created after payment
  result_ref     VARCHAR(20) NULL,                 -- order_no or booking_code once completed
  error          VARCHAR(255) NULL,                -- why it was refunded instead (e.g. sold out meanwhile)
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_payments_user (user_id),
  CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

ALTER TABLE orders
  MODIFY payment_ref VARCHAR(64) NOT NULL,
  ADD COLUMN payment_method VARCHAR(20) NULL AFTER card_last4,
  ADD COLUMN refunded_at TIMESTAMP NULL AFTER payment_method;

ALTER TABLE bookings
  MODIFY payment_status ENUM('Unpaid', 'Paid', 'Refunded') NOT NULL DEFAULT 'Unpaid',
  ADD COLUMN paid_online DECIMAL(10, 2) NOT NULL DEFAULT 0 AFTER payment_status,
  ADD COLUMN payment_ref VARCHAR(64) NULL AFTER paid_online,
  ADD COLUMN payment_method VARCHAR(20) NULL AFTER payment_ref,
  ADD COLUMN card_last4 CHAR(4) NULL AFTER payment_method,
  ADD COLUMN refunded_at TIMESTAMP NULL AFTER paid_at;
