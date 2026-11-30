-- Pick-up time: customers now choose a collection time as well as a day (same hourly times as drop-off).
-- Older bookings keep NULL ("any time in opening hours"). Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE bookings ADD COLUMN pickup_time VARCHAR(10) NULL AFTER pickup_date;
