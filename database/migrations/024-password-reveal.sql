-- "Show my password" on the profile: an encrypted copy of the password next to the hash
-- (AES-256-GCM, key derived from TOKEN_SECRET; see server/lib/password.js). Existing accounts get it
-- at their next sign-in or password change. Run once as root.
USE vse_sport_centre;
ALTER TABLE users
  ADD COLUMN password_sealed VARCHAR(512) NULL AFTER password_hash;
