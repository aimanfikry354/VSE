-- Service bookings, their status timeline and customer notifications.
-- Adds 4 tables to an existing vse_sport_centre database without touching any data.
-- Fresh installs get these from schema.sql already; run this only on a database created before them:
--   Workbench: File → Open SQL Script → this file → ⚡ Execute (as root)
USE vse_sport_centre;

-- A stringing / repair job booked by a customer. Paid at the counter on collection.
CREATE TABLE IF NOT EXISTS bookings (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  booking_code  VARCHAR(12)  NOT NULL UNIQUE,
  user_id       INT          NOT NULL,
  service       ENUM('stringing', 'racketRepair', 'shoesRepair', 'tennisRepair') NOT NULL,
  item          VARCHAR(100) NULL,             -- racket / shoe brand and model, as the customer typed it
  string_type   VARCHAR(60)  NULL,
  tension       VARCHAR(10)  NULL,
  issue         VARCHAR(100) NULL,
  notes         VARCHAR(500) NULL,
  slot_date     DATE         NOT NULL,
  slot_time     VARCHAR(10)  NOT NULL,         -- "11:00 AM" … "7:00 PM"
  fee           DECIMAL(10, 2) NOT NULL,       -- service fee at booking time
  extra_charge  DECIMAL(10, 2) NOT NULL DEFAULT 0, -- e.g. extra grommets, added by staff
  status        ENUM('Booked', 'Received', 'In progress', 'Ready', 'Collected', 'Cancelled') NOT NULL DEFAULT 'Booked',
  payment_status ENUM('Unpaid', 'Paid') NOT NULL DEFAULT 'Unpaid',
  paid_at       TIMESTAMP NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Up to 3 photos per repair booking (files in server/uploads/bookings/)
CREATE TABLE IF NOT EXISTS booking_photos (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  booking_id  INT NOT NULL,
  url         VARCHAR(255) NOT NULL,
  CONSTRAINT fk_bphotos_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

-- Every status change: what, when, who, and the note shown to the customer
CREATE TABLE IF NOT EXISTS booking_status_history (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  booking_id  INT NOT NULL,
  status      VARCHAR(20)  NOT NULL,
  note        VARCHAR(255) NULL,
  changed_by  INT NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bhist_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
  CONSTRAINT fk_bhist_user    FOREIGN KEY (changed_by) REFERENCES users(id)
);

-- Messages for the customer's notification bell
CREATE TABLE IF NOT EXISTS notifications (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  title       VARCHAR(120) NOT NULL,
  message     VARCHAR(255) NOT NULL,
  link        VARCHAR(120) NULL,
  is_read     TINYINT(1) NOT NULL DEFAULT 0,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_bookings_slot ON bookings (slot_date, slot_time);
CREATE INDEX idx_bookings_user ON bookings (user_id);
CREATE INDEX idx_notif_user ON notifications (user_id, is_read);
