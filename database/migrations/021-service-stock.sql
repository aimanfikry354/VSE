-- Strings and grips for the workshop come from the shop's inventory (Products & stock), one option per colour.
-- Adds the "Grips" category (and moves the grips that were under Accessories), links bookings to the product
-- options they use (stock is taken when paid and returned when cancelled) and retires the separate string list.
-- Keeps all bookings and products. Run once as root.
USE vse_sport_centre;

INSERT INTO categories (slug, name) SELECT 'grip', 'Grips' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM categories WHERE slug = 'grip');
UPDATE products p
  JOIN categories c ON c.id = p.category_id AND c.slug = 'accessory'
  SET p.category_id = (SELECT id FROM (SELECT id FROM categories WHERE slug = 'grip') g)
  WHERE p.name LIKE '%grip%' OR p.name LIKE '%grap%';

ALTER TABLE bookings
  MODIFY string_type VARCHAR(200) NULL,
  MODIFY string_type_2 VARCHAR(200) NULL,
  ADD COLUMN string_variant_id INT NULL AFTER string_price,
  ADD COLUMN string_variant_id_2 INT NULL AFTER string_price_2,
  ADD COLUMN grip_type VARCHAR(200) NULL AFTER tension_2,
  ADD COLUMN grip_price DECIMAL(10, 2) NULL AFTER grip_type,
  ADD COLUMN grip_variant_id INT NULL AFTER grip_price,
  ADD COLUMN stock_taken TINYINT(1) NOT NULL DEFAULT 0 AFTER grip_variant_id,
  ADD CONSTRAINT fk_bookings_string_variant FOREIGN KEY (string_variant_id) REFERENCES product_variants(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_bookings_string_variant_2 FOREIGN KEY (string_variant_id_2) REFERENCES product_variants(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_bookings_grip_variant FOREIGN KEY (grip_variant_id) REFERENCES product_variants(id) ON DELETE SET NULL;

DROP TABLE IF EXISTS string_options;
