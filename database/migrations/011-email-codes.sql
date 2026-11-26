-- Email verification codes: changing a password (customers and staff) needs a 6-digit code sent to the
-- account's email. Only a SHA-256 hash of the code is stored; a code works once, for 10 minutes, with up to
-- 5 tries. Keeps all data. Run once as root.
USE vse_sport_centre;

CREATE TABLE IF NOT EXISTS email_codes (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  purpose     VARCHAR(20) NOT NULL,           -- 'password'
  code_hash   CHAR(64) NOT NULL,
  expires_at  DATETIME NOT NULL,
  attempts    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  used_at     DATETIME NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email_codes_user (user_id, purpose, created_at),
  CONSTRAINT fk_email_codes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
