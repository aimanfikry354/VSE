-- Creates a dedicated MySQL account for the website's API, so it never uses root.
-- Run this in MySQL Workbench while connected as root, AFTER schema.sql and seed.sql.
--
-- 1. Replace  CHOOSE-A-PASSWORD  below with your own password.
-- 2. Put the same password in server/.env as DB_PASSWORD.

CREATE USER IF NOT EXISTS 'vse_app'@'localhost' IDENTIFIED BY 'CHOOSE-A-PASSWORD';

-- Only what the API needs on this one database: read and change data. No DROP/CREATE/ALTER.
GRANT SELECT, INSERT, UPDATE, DELETE ON vse_sport_centre.* TO 'vse_app'@'localhost';
FLUSH PRIVILEGES;

-- Check it worked (should list the grant above):
SHOW GRANTS FOR 'vse_app'@'localhost';
