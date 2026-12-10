-- Customers can edit or delete their own review: when it was last edited ("edited" on the product page).
-- Run once as root.
USE vse_sport_centre;
ALTER TABLE product_reviews
  ADD COLUMN edited_at DATETIME NULL AFTER replied_at;
