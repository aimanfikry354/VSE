// Public endpoints used by the shop pages (Home, Products, Product detail, Recommendation)
import { Router } from "express";
import { pool } from "../db.js";
import { route } from "../lib/http.js";
import { loadProducts } from "../lib/products.js";

const router = Router();

// GET /api/catalog → { products: [...] } — active products only
router.get(
  "/catalog",
  route(async (req, res) => {
    res.json({ products: await loadProducts(pool) });
  })
);

export default router;
