// Loads products from MySQL in the same shape as src/data/catalog.js, so the website can use either.
//   admin: true → also inactive products, cost price, variant ids, last restocked date, pending price request

export async function loadProducts(db, { admin = false, sku = null } = {}) {
  const where = [];
  const params = [];
  if (!admin) where.push("p.is_active = 1");
  if (sku) {
    where.push("p.sku = ?");
    params.push(sku);
  }

  const [rows] = await db.query(
    `SELECT p.id, p.sku, p.name, b.slug AS brand, c.slug AS category, p.sport, p.price, p.sale_price,
            p.cost_price, p.badge, p.description, p.image_url, p.is_active, b.supplier_id
       FROM products p
       JOIN brands b ON b.id = p.brand_id
       JOIN categories c ON c.id = p.category_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY p.id`,
    params
  );
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const [variants] = await db.query("SELECT id, product_id, label, stock FROM product_variants WHERE product_id IN (?) ORDER BY sort_order, id", [ids]);
  const [specs] = await db.query("SELECT product_id, label, value FROM product_specs WHERE product_id IN (?) ORDER BY sort_order, id", [ids]);
  const [fits] = await db.query("SELECT * FROM racket_fit WHERE product_id IN (?)", [ids]);
  const [photos] = await db.query("SELECT id, product_id, url FROM product_images WHERE product_id IN (?) ORDER BY sort_order, id", [ids]);

  let lastRestocked = {};
  if (admin) {
    const [restocks] = await db.query(
      `SELECT v.product_id, MAX(m.movement_date) AS last_date
         FROM stock_movements m JOIN product_variants v ON v.id = m.variant_id
        WHERE m.qty > 0 AND m.type IN ('restock', 'purchase_order') AND v.product_id IN (?)
        GROUP BY v.product_id`,
      [ids]
    );
    lastRestocked = Object.fromEntries(restocks.map((r) => [r.product_id, r.last_date]));
  }

  const group = (list) => list.reduce((acc, x) => ((acc[x.product_id] ||= []).push(x), acc), {});
  const variantsBy = group(variants);
  const specsBy = group(specs);
  const photosBy = group(photos);
  const fitBy = Object.fromEntries(fits.map((f) => [f.product_id, f]));

  return rows.map((r) => {
    const fit = fitBy[r.id];
    const product = {
      sku: r.sku,
      name: r.name,
      brand: r.brand,
      category: r.category,
      sport: r.sport,
      price: r.price,
      salePrice: r.sale_price,
      badge: r.badge,
      description: r.description,
      image: r.image_url,
      // Every photo for the gallery, main photo first
      images: [r.image_url, ...(photosBy[r.id] || []).map((x) => x.url)].filter(Boolean),
      specs: (specsBy[r.id] || []).map((s) => [s.label, s.value]),
      variants: (variantsBy[r.id] || []).map((v) => (admin ? { id: v.id, label: v.label, stock: v.stock } : { label: v.label, stock: v.stock })),
      fit: fit
        ? {
            balance: fit.balance,
            weight: fit.weight_class,
            flex: fit.flex,
            levels: fit.levels.split(","),
            strengths: { power: fit.power, control: fit.control, speed: fit.speed },
          }
        : null,
    };
    if (admin) {
      Object.assign(product, {
        id: r.id,
        costPrice: r.cost_price,
        isActive: Boolean(r.is_active),
        supplierId: r.supplier_id,
        photos: (photosBy[r.id] || []).map((x) => ({ id: x.id, url: x.url })), // extra photos, with ids to remove / make main
        lastRestocked: lastRestocked[r.id] || null,
      });
    }
    return product;
  });
}

// A short fingerprint of everything the shop shows: products (added, edited, hidden, removed), stock per
// option, and brands. The shop polls it (GET /api/catalog/version) and reloads the catalogue only when it changes.
export async function catalogVersion(db) {
  const [[p]] = await db.query("SELECT COUNT(*) AS n, COALESCE(SUM(id), 0) AS ids, COALESCE(MAX(updated_at), 0) AS changed FROM products");
  const [[v]] = await db.query("SELECT COUNT(*) AS n, COALESCE(SUM(stock), 0) AS stock FROM product_variants");
  const [[b]] = await db.query("SELECT COUNT(*) AS n FROM brands");
  const [[i]] = await db.query("SELECT COUNT(*) AS n, COALESCE(SUM(id), 0) AS ids FROM product_images");
  return [p.n, p.ids, new Date(p.changed).getTime() || 0, v.n, v.stock, b.n, i.n, i.ids].join("-");
}
