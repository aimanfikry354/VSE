-- Strings for the stringing service, managed by staff (Admin → Service bookings → Strings).
-- Fresh installs get this from schema.sql + seed.sql already; run this once on a database created before it, as root:
--   Workbench: File → Open SQL Script → this file → ⚡ Execute
--   Docker:    docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/005-string-options.sql
USE vse_sport_centre;

CREATE TABLE IF NOT EXISTS string_options (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  sport         ENUM('Badminton', 'Tennis') NOT NULL,
  name          VARCHAR(60)  NOT NULL,          -- brand and model, e.g. "Yonex BG80"
  is_available  TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_string_sport_name (sport, name)
);

-- The strings the booking page offered before (kept if they're already there)
INSERT IGNORE INTO string_options (sport, name) VALUES
  ('Badminton', 'Yonex BG65 Titanium'),
  ('Badminton', 'Yonex BG80'),
  ('Badminton', 'Ashaway Zymax 69'),
  ('Badminton', 'Victor VBS-70'),
  ('Badminton', 'Yonex BG 66 Ultimax'),
  ('Tennis', 'Luxilon ALU Power'),
  ('Tennis', 'Babolat RPM Blast'),
  ('Tennis', 'Yonex Poly Tour Pro'),
  ('Tennis', 'Wilson Sensation'),
  ('Tennis', 'Head Lynx Tour');
