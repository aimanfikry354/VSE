-- "Continue with Google": a customer's Google account id (the ID token's `sub`), set the first time they use it.
-- Keeps all data. Run once as root.
USE vse_sport_centre;

ALTER TABLE users ADD COLUMN google_id VARCHAR(64) NULL UNIQUE AFTER avatar_url;
