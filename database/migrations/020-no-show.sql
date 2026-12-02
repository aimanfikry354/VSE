-- Missed drop-off (stringing): staff cancel the booking as a no-show, keep the labour and refund the rest.
-- refund_amount: what was refunded (full or part); no_show: cancelled because the customer didn't come.
-- Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE bookings
  ADD COLUMN refund_amount DECIMAL(10, 2) NULL AFTER refunded_at,
  ADD COLUMN no_show TINYINT(1) NOT NULL DEFAULT 0 AFTER refund_amount;
