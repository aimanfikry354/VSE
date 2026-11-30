-- String prices: stringing is now RM 15 labour per racket + the chosen string's price (per set). Strings get a
-- brand and a price that staff edit in Admin 2 → Service bookings → Strings; a booking keeps the string price it
-- was sold at. Starting prices below (RM): Luxilon from Wilson Malaysia's official store, the rest estimated from
-- Malaysian retail and the brands' list prices. Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE string_options
  ADD COLUMN brand VARCHAR(40) NOT NULL DEFAULT '' AFTER sport,
  ADD COLUMN price DECIMAL(10, 2) NOT NULL DEFAULT 0 AFTER name;
ALTER TABLE bookings ADD COLUMN string_price DECIMAL(10, 2) NULL AFTER string_type;

-- Brand = the first word of the name for strings already in the list
UPDATE string_options SET brand = SUBSTRING_INDEX(name, ' ', 1) WHERE brand = '';
UPDATE string_options SET price = 42.00 WHERE sport = 'Badminton' AND name = 'Yonex BG65 Titanium';
UPDATE string_options SET price = 45.00 WHERE sport = 'Badminton' AND name = 'Yonex BG80';
UPDATE string_options SET price = 30.00 WHERE sport = 'Badminton' AND name = 'Ashaway Zymax 69';
UPDATE string_options SET price = 45.00 WHERE sport = 'Badminton' AND name = 'Victor VBS-70';
UPDATE string_options SET price = 45.00 WHERE sport = 'Badminton' AND name = 'Yonex BG 66 Ultimax';
UPDATE string_options SET price = 109.00 WHERE sport = 'Tennis' AND name = 'Luxilon ALU Power';
UPDATE string_options SET price = 95.00 WHERE sport = 'Tennis' AND name = 'Babolat RPM Blast';
UPDATE string_options SET price = 60.00 WHERE sport = 'Tennis' AND name = 'Yonex Poly Tour Pro';
UPDATE string_options SET price = 60.00 WHERE sport = 'Tennis' AND name = 'Wilson Sensation';
UPDATE string_options SET price = 60.00 WHERE sport = 'Tennis' AND name = 'Head Lynx Tour';
