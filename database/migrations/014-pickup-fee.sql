-- Pick-up fee: choosing a pick-up costs extra (same day RM 5 as a priority job, a chosen day + time RM 3,
-- "when it's ready" is free; PICKUP_FEES in src/constants.js). The fee is already included in `fee`;
-- this column keeps the pick-up part of it. Older bookings get 0. Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE bookings ADD COLUMN pickup_fee DECIMAL(10, 2) NOT NULL DEFAULT 0 AFTER fee;
