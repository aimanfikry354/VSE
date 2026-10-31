-- Repair quotes and pick-up dates.
-- Repairs now start as photos ("Awaiting review"); staff send a price ("Quoted") or answer "Not repairable",
-- and the customer accepts ("Booked", with a drop-off time + pick-up date) or declines ("Declined").
-- Stringing bookings get a sport (badminton / tennis) and a pick-up date too.
-- Fresh installs get this from schema.sql already; run this once on a database created before it, as root:
--   Workbench: File → Open SQL Script → this file → ⚡ Execute
--   Docker:    docker exec -i vse-mysql mysql -uroot -p vse_sport_centre < database/migrations/004-repair-quotes.sql
USE vse_sport_centre;

ALTER TABLE bookings
  MODIFY slot_date DATE NULL,
  MODIFY slot_time VARCHAR(10) NULL,
  MODIFY status ENUM('Awaiting review', 'Quoted', 'Not repairable', 'Declined', 'Booked', 'Received', 'In progress', 'Ready', 'Collected', 'Cancelled') NOT NULL DEFAULT 'Booked',
  ADD COLUMN sport VARCHAR(10) NULL AFTER service,
  ADD COLUMN pickup_date DATE NULL AFTER slot_time,
  ADD COLUMN quote_amount DECIMAL(10, 2) NULL AFTER pickup_date,
  ADD COLUMN quote_days TINYINT UNSIGNED NULL AFTER quote_amount,
  ADD COLUMN quote_note VARCHAR(255) NULL AFTER quote_days,
  ADD COLUMN quoted_at TIMESTAMP NULL AFTER quote_note,
  ADD COLUMN quoted_by INT NULL AFTER quoted_at,
  ADD CONSTRAINT fk_bookings_quoted_by FOREIGN KEY (quoted_by) REFERENCES users(id);

-- Bookings made before this: stringing was badminton, and pick-up is taken as the drop-off day
UPDATE bookings SET sport = 'Badminton' WHERE service = 'stringing' AND sport IS NULL;
UPDATE bookings SET pickup_date = slot_date WHERE pickup_date IS NULL AND slot_date IS NOT NULL;
