-- Address book: a customer can save several delivery addresses (up to MAX_ADDRESSES in src/constants.js),
-- each asked for part by part, with one default. users.address stays and holds the default address joined
-- into one line, which checkout pre-fills. Keeps all data.
-- Fresh installs get this from schema.sql already; run once on a database created before it (as root).
USE vse_sport_centre;

CREATE TABLE IF NOT EXISTS user_addresses (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  label       VARCHAR(40)  NOT NULL,          -- "Home", "Office", ...
  line1       VARCHAR(150) NOT NULL,          -- house / unit number and street
  line2       VARCHAR(150) NULL,              -- area / taman / building
  postcode    VARCHAR(10)  NOT NULL,
  city        VARCHAR(80)  NOT NULL,
  state       VARCHAR(60)  NOT NULL,
  country     VARCHAR(60)  NOT NULL,
  is_default  TINYINT(1) NOT NULL DEFAULT 0,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_addresses (user_id),
  CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
