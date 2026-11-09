-- More than one photo per product: extra photos for the product page gallery.
-- The main photo stays in products.image_url; this table holds the others, in order.
-- Fresh installs get this from schema.sql already; run this once on a database created before it, as root:
--   Workbench: File → Open SQL Script → this file → ⚡ Execute
--   Docker:    docker exec -i vse-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < database/migrations/007-product-images.sql
USE vse_sport_centre;

CREATE TABLE IF NOT EXISTS product_images (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  product_id  INT NOT NULL,
  url         VARCHAR(255) NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_product_images (product_id, sort_order),
  CONSTRAINT fk_images_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);
