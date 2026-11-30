-- Rackets per stringing booking: a drop-off hour belongs to one customer and takes at most 2 rackets
-- (SLOT_CAPACITY), so a customer can bring 1 or 2 rackets in one booking (the fee is per racket).
-- Older bookings count as 1. Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE bookings ADD COLUMN rackets TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER tension;
