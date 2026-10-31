-- Profile photos: adds users.avatar_url (files in server/uploads/avatars/). Keeps all data.
-- Fresh installs get this from schema.sql already; run once on a database created before it (as root).
USE vse_sport_centre;

ALTER TABLE users ADD COLUMN avatar_url VARCHAR(255) NULL AFTER address;
