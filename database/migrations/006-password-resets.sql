-- "Forgot password" links, for every account (customers, staff and the boss).
-- Only a SHA-256 hash of the emailed token is stored; a link works once, for 30 minutes.
-- Fresh installs get this from schema.sql already; run this once on a database created before it, as root:
--   Workbench: File → Open SQL Script → this file → ⚡ Execute
--   Docker:    docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/006-password-resets.sql
USE vse_sport_centre;

CREATE TABLE IF NOT EXISTS password_resets (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT          NOT NULL,
  token_hash  CHAR(64)     NOT NULL UNIQUE,
  expires_at  DATETIME     NOT NULL,
  used_at     DATETIME     NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_preset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
