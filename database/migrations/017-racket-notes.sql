-- Notes per racket: with 2 rackets in one stringing booking, racket 2 has its own notes (racket 1 keeps `notes`).
-- Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE bookings ADD COLUMN notes_2 VARCHAR(500) NULL AFTER notes;
