-- Customer wallet: money returned when a booking is cancelled (the shop's choice), spent at checkout or
-- withdrawn by a request the boss pays out. Run once as root.
USE vse_sport_centre;
ALTER TABLE users ADD COLUMN wallet DECIMAL(10, 2) NOT NULL DEFAULT 0 AFTER points;
ALTER TABLE orders ADD COLUMN wallet_used DECIMAL(10, 2) NOT NULL DEFAULT 0 AFTER points_discount;
CREATE TABLE wallet_transactions (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  amount      DECIMAL(10, 2) NOT NULL,        -- + money in, − money out
  reason      VARCHAR(20) NOT NULL,           -- refund, order, withdraw, withdraw_back
  ref         VARCHAR(40) NOT NULL,
  note        VARCHAR(255) NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wallet_ref (user_id, ref),
  CONSTRAINT fk_wallet_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE wallet_withdrawals (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  code          VARCHAR(12) NOT NULL UNIQUE,   -- WD-XXXXXX
  user_id       INT NOT NULL,
  amount        DECIMAL(10, 2) NOT NULL,
  bank_name     VARCHAR(60) NOT NULL,
  account_name  VARCHAR(100) NOT NULL,
  account_no    VARCHAR(30) NOT NULL,
  status        ENUM('Pending', 'Paid', 'Rejected') NOT NULL DEFAULT 'Pending',
  note          VARCHAR(255) NULL,             -- the boss's note to the customer
  processed_by  INT NULL,
  processed_at  DATETIME NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_withdrawals_user (user_id),
  INDEX idx_withdrawals_status (status),
  CONSTRAINT fk_withdrawals_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
