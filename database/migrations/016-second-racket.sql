-- Two rackets in one stringing booking can each have their own string and tension: racket 1 uses string_type /
-- string_price / tension, racket 2 these new columns (NULL for 1 racket; older 2-racket bookings used the same string
-- for both). Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE bookings
  ADD COLUMN string_type_2 VARCHAR(60) NULL AFTER tension,
  ADD COLUMN string_price_2 DECIMAL(10, 2) NULL AFTER string_type_2,
  ADD COLUMN tension_2 VARCHAR(10) NULL AFTER string_price_2;
