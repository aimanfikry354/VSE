-- Profile: the name a customer wants to be called (greetings) and a background picture behind the profile photo.
-- Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE users
  ADD COLUMN preferred_name VARCHAR(50) NULL AFTER name,
  ADD COLUMN cover_url VARCHAR(255) NULL AFTER avatar_url;
