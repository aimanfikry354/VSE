-- Racket name per racket: with 2 rackets in one stringing booking, racket 2 has its own (optional) model name
-- (racket 1 keeps `item`). Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE bookings ADD COLUMN item_2 VARCHAR(100) NULL AFTER item;
