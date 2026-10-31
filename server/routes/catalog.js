// Public endpoints used by the shop pages (Home, Products, Product detail, Recommendation)
import { Router } from "express";
import { pool } from "../db.js";
import { route } from "../lib/http.js";
import { catalogVersion, loadProducts } from "../lib/products.js";

const router = Router();

// GET /api/catalog → { products: [...], brands: [...] } — active products only; every brand (incl. ones staff added)
router.get(
  "/catalog",
  route(async (req, res) => {
    const [brands] = await pool.query("SELECT slug AS id, name, country FROM brands ORDER BY name");
    res.json({ products: await loadProducts(pool), brands, version: await catalogVersion(pool) });
  })
);

// GET /api/catalog/version → { version } — tiny; the shop checks it every few seconds to stay up to date
router.get(
  "/catalog/version",
  route(async (req, res) => {
    res.json({ version: await catalogVersion(pool) });
  })
);

export default router;
