-- Stringing: an optional new grip per racket (1 per racket), from Products & stock like the string.
-- Racket 1's grip uses grip_type / grip_price / grip_variant_id (also the racket-repair grip); racket 2 gets its own.
-- Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE bookings
  ADD COLUMN grip_type_2 VARCHAR(200) NULL AFTER grip_variant_id,
  ADD COLUMN grip_price_2 DECIMAL(10, 2) NULL AFTER grip_type_2,
  ADD COLUMN grip_variant_id_2 INT NULL AFTER grip_price_2,
  ADD CONSTRAINT fk_bookings_grip_variant_2 FOREIGN KEY (grip_variant_id_2) REFERENCES product_variants(id) ON DELETE SET NULL;
