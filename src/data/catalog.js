// Reference data and helpers for products. Products themselves live in MySQL (loaded with useCatalog()).
// BRANDS / CATEGORIES are also seeded into MySQL by scripts/export-catalog.mjs — keep them in sync.
// BRANDS is only the starting list: staff can add more by typing a new brand on a product, so the live list
// comes from GET /api/catalog (useCatalog().brands) and registerBrands() teaches brandName() about them.

export const BRANDS = [
  { id: "yonex", name: "Yonex", country: "Japan" },
  { id: "li-ning", name: "Li-Ning", country: "China" },
  { id: "victor", name: "Victor", country: "Taiwan" },
  { id: "apacs", name: "Apacs", country: "Malaysia" },
  { id: "rsl", name: "RSL", country: "Australia" },
  { id: "asics", name: "Asics", country: "Japan" },
  { id: "mizuno", name: "Mizuno", country: "Japan" },
  { id: "wilson", name: "Wilson", country: "USA" },
  { id: "babolat", name: "Babolat", country: "France" },
  { id: "head", name: "Head", country: "Austria" },
  { id: "luxilon", name: "Luxilon", country: "Belgium" },
  { id: "dunlop", name: "Dunlop", country: "United Kingdom" },
  { id: "adidas", name: "Adidas", country: "Germany" },
  { id: "venson", name: "Venson", country: "Malaysia" },
];

// `single` is the label used on a single product (e.g. a "Racket" badge)
export const CATEGORIES = [
  { id: "racket", name: "Rackets", single: "Racket" },
  { id: "string", name: "Strings", single: "String" },
  { id: "shuttlecock", name: "Shuttlecocks", single: "Shuttlecock" },
  { id: "ball", name: "Tennis Balls", single: "Ball" },
  { id: "shoes", name: "Shoes", single: "Shoes" },
  { id: "bag", name: "Bags", single: "Bag" },
  { id: "accessory", name: "Accessories", single: "Accessory" },
  { id: "grip", name: "Grips", single: "Grip" }, // also the racket-repair "new grip" choices
];

export const SPORTS = ["Badminton", "Tennis"];

// ---------------------------------------------------------------------------
// Lookups & helpers
// ---------------------------------------------------------------------------

const BRAND_BY_ID = Object.fromEntries(BRANDS.map((b) => [b.id, b]));
const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

export function brandName(id) {
  return BRAND_BY_ID[id]?.name ?? id;
}

// Brands loaded from MySQL (including ones staff added), so brandName() knows their names too
export function registerBrands(list = []) {
  for (const b of list) BRAND_BY_ID[b.id] = b;
}

// "Kawasaki Pro" → "kawasaki-pro"; used for new brands typed by staff (the server does the same)
export function brandSlug(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function categoryName(id, single = false) {
  const c = CATEGORY_BY_ID[id];
  return c ? (single ? c.single : c.name) : id;
}

// Pages pass the live product list from useCatalog()
export function getProduct(sku, list) {
  return list.find((p) => p.sku === sku) || null;
}

export function finalPrice(p) {
  return p.salePrice ?? p.price;
}

export function discountPercent(p) {
  return p.salePrice ? Math.round((1 - p.salePrice / p.price) * 100) : 0;
}

export function totalStock(p) {
  return p.variants.reduce((s, v) => s + v.stock, 0);
}

// True when the product has real options (size, grip, colour…) rather than one "Standard" variant
export function hasOptions(p) {
  return !(p.variants.length === 1 && p.variants[0].label === "Standard");
}

// Heading for the option picker, by product type
export function optionLabel(p) {
  if (p.category === "shoes") return "Size";
  if (p.category === "racket") return p.sport === "Tennis" ? "Grip size" : "Weight / grip";
  return "Option";
}

// Same category & sport first, then same brand
export function relatedProducts(p, count, list) {
  return list.filter((x) => x.sku !== p.sku)
    .map((x) => ({ x, score: (x.category === p.category ? 2 : 0) + (x.sport === p.sport ? 1 : 0) + (x.brand === p.brand ? 1 : 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((r) => r.x);
}
