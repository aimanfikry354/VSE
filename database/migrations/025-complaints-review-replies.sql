-- Complaints (customer → boss → optionally shared with staff) and the shop's reply under a product review.
-- Run once as root.
USE vse_sport_centre;
CREATE TABLE complaints (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  complaint_code     VARCHAR(12) NOT NULL UNIQUE,
  user_id            INT NOT NULL,
  topic              VARCHAR(40) NOT NULL,
  staff_name         VARCHAR(80) NULL,
  ref                VARCHAR(20) NULL,
  happened_on        DATE NULL,
  subject            VARCHAR(120) NOT NULL,
  message            VARCHAR(2000) NOT NULL,
  status             ENUM('Open', 'Resolved') NOT NULL DEFAULT 'Open',
  shared             TINYINT(1) NOT NULL DEFAULT 0,
  shared_at          DATETIME NULL,
  boss_note          VARCHAR(1000) NULL,
  staff_response     VARCHAR(1000) NULL,
  staff_response_at  DATETIME NULL,
  reply              VARCHAR(1000) NULL,
  resolved_at        DATETIME NULL,
  created_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_complaints_user (user_id),
  INDEX idx_complaints_created (created_at),
  CONSTRAINT fk_complaints_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
ALTER TABLE product_reviews
  ADD COLUMN reply      VARCHAR(1000) NULL AFTER points,
  ADD COLUMN reply_by   INT NULL AFTER reply,
  ADD COLUMN replied_at DATETIME NULL AFTER reply_by,
  ADD CONSTRAINT fk_reviews_reply_by FOREIGN KEY (reply_by) REFERENCES users(id) ON DELETE SET NULL;
