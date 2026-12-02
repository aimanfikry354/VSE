import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, EmptyState, Field, Modal, PageHeader } from "../components/ui";
import {
  CATEGORIES,
  SPORTS,
  brandName,
  categoryName,
  discountPercent,
  finalPrice,
  hasOptions,
  totalStock,
} from "../data/catalog";
import { useCatalog } from "../data/CatalogContext";
import { cartKey, useShop } from "../shop/ShopContext";
import { PriceTag, ProductCard, ProductImage, QtyStepper, StockBadge, VariantPicker } from "../shop/ShopUI";

const SORTS = [
  { id: "featured", label: "Featured" },
  { id: "newest", label: "New arrivals" },
  { id: "price-asc", label: "Price: low to high" },
  { id: "price-desc", label: "Price: high to low" },
  { id: "discount", label: "Biggest discount" },
  { id: "name", label: "Name: A–Z" },
];

const PRICE_RANGES = [
  { id: "any", label: "Any price", test: () => true },
  { id: "u50", label: "Under RM 50", test: (p) => p < 50 },
  { id: "50-200", label: "RM 50 – RM 200", test: (p) => p >= 50 && p <= 200 },
  { id: "200-500", label: "RM 200 – RM 500", test: (p) => p > 200 && p <= 500 },
  { id: "500+", label: "Over RM 500", test: (p) => p > 500 },
];

function initialFilters(params) {
  return {
    search: params.get("search") || "",
    sport: SPORTS.includes(params.get("sport")) ? params.get("sport") : "All",
    categories: CATEGORIES.some((c) => c.id === params.get("category")) ? [params.get("category")] : [],
    brands: params.get("brand") ? [params.get("brand")] : [],
    price: "any",
    onSale: false,
    inStock: false,
  };
}

const NO_FILTERS = { search: "", sport: "All", categories: [], brands: [], price: "any", onSale: false, inStock: false };

// `skip` ignores one facet so its own counts stay meaningful (e.g. brand counts ignore the brand filter)
function matches(p, f, skip) {
  const q = f.search.trim().toLowerCase();
  if (skip !== "search" && q && !`${p.name} ${brandName(p.brand)} ${categoryName(p.category)}`.toLowerCase().includes(q)) return false;
  if (skip !== "sport" && f.sport !== "All" && p.sport !== f.sport) return false;
  if (skip !== "category" && f.categories.length && !f.categories.includes(p.category)) return false;
  if (skip !== "brand" && f.brands.length && !f.brands.includes(p.brand)) return false;
  if (skip !== "price" && !PRICE_RANGES.find((r) => r.id === f.price).test(finalPrice(p))) return false;
  if (skip !== "onSale" && f.onSale && !p.salePrice) return false;
  if (skip !== "inStock" && f.inStock && totalStock(p) === 0) return false;
  return true;
}

function countBy(products, key) {
  return products.reduce((acc, p) => ({ ...acc, [p[key]]: (acc[p[key]] || 0) + 1 }), {});
}

function toggle(list, id) {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export default function ProductsPage() {
  // ?search= / ?sport= / ?category= / ?brand= pre-fill the filters (e.g. links from Home or Recommendation)
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => initialFilters(searchParams));
  const [sort, setSort] = useState("featured");
  const [showFilters, setShowFilters] = useState(false); // phones: the panel opens above the results
  const [sideOpen, setSideOpen] = useState(loadSideOpen); // wider screens: the side panel is shown or hidden
  // One button for both: on phones it opens/closes the panel, on wider screens it shows/hides the side panel
  const toggleFilters = () => {
    if (window.matchMedia(PHONE_QUERY).matches) return setShowFilters((v) => !v);
    setSideOpen((v) => {
      saveSideOpen(!v);
      return !v;
    });
  };
  const [quickView, setQuickView] = useState(null);
  const { status: catalogStatus } = useCatalog();
  const { products: PRODUCTS, brands: BRAND_LIST } = useCatalog();
  const BRANDS_BY_NAME = [...BRAND_LIST].sort((a, b) => a.name.localeCompare(b.name));

  function update(patch) {
    setFilters((f) => ({ ...f, ...patch }));
  }

  const results = PRODUCTS.filter((p) => matches(p, filters)).sort((a, b) => {
    if (sort === "price-asc") return finalPrice(a) - finalPrice(b);
    if (sort === "price-desc") return finalPrice(b) - finalPrice(a);
    if (sort === "name") return a.name.localeCompare(b.name);
    if (sort === "discount") return discountPercent(b) - discountPercent(a);
    if (sort === "newest") return (b.badge === "new") - (a.badge === "new");
    return 0;
  });

  // Facet counts
  const counts = {
    sport: countBy(PRODUCTS.filter((p) => matches(p, filters, "sport")), "sport"),
    category: countBy(PRODUCTS.filter((p) => matches(p, filters, "category")), "category"),
    brand: countBy(PRODUCTS.filter((p) => matches(p, filters, "brand")), "brand"),
    sportTotal: PRODUCTS.filter((p) => matches(p, filters, "sport")).length,
  };

  // Active filter chips
  const chips = [
    filters.search.trim() && { label: `"${filters.search.trim()}"`, clear: () => update({ search: "" }) },
    filters.sport !== "All" && { label: filters.sport, clear: () => update({ sport: "All" }) },
    ...filters.categories.map((c) => ({ label: categoryName(c), clear: () => update({ categories: toggle(filters.categories, c) }) })),
    ...filters.brands.map((b) => ({ label: brandName(b), clear: () => update({ brands: toggle(filters.brands, b) }) })),
    filters.price !== "any" && { label: PRICE_RANGES.find((r) => r.id === filters.price).label, clear: () => update({ price: "any" }) },
    filters.onSale && { label: "On sale", clear: () => update({ onSale: false }) },
    filters.inStock && { label: "In stock", clear: () => update({ inStock: false }) },
  ].filter(Boolean);

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", padding: "2rem 1.5rem 3rem" }}>
      <PageHeader
        eyebrow="Shop"
        title="Badminton & tennis equipment"
        subtitle={PRODUCTS.length ? `${PRODUCTS.length} product${PRODUCTS.length === 1 ? "" : "s"} — rackets, strings, shoes, bags and more.` : "Rackets, strings, shoes, bags and more."}
      />

      <div
        className="pr-layout"
        data-side={sideOpen}
        style={{ display: "grid", gridTemplateColumns: sideOpen ? "250px minmax(0, 1fr)" : "minmax(0, 1fr)", gap: "1.5rem", alignItems: "start" }}
      >
        {/* ── Filters sidebar (can be hidden) ── */}
        <aside
          id="pr-filters"
          className="pr-filters"
          data-open={showFilters}
          data-side={sideOpen}
          style={{ ...cardStyle, padding: "1.25rem", position: "sticky", top: 84, maxHeight: "calc(100vh - 100px)", overflowY: "auto" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: "1rem" }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: T.ink, margin: 0, flex: 1 }}>Filters</h2>
            {chips.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setFilters(NO_FILTERS)}>
                Clear all
              </Button>
            )}
            <button type="button" className="pr-hide-side" onClick={toggleFilters} aria-controls="pr-filters" aria-label="Hide filters" title="Hide filters" style={hideBtn}>
              <Icon name="chevronLeft" size={16} />
            </button>
          </div>

          <FilterSection title="Sport" summary={filters.sport === "All" ? "All sports" : filters.sport}>
            {["All", ...SPORTS].map((s) => (
              <label key={s} style={rowStyle}>
                <input type="radio" name="sport" checked={filters.sport === s} onChange={() => update({ sport: s })} style={{ accentColor: T.brand, margin: 0 }} />
                <span style={{ flex: 1 }}>{s === "All" ? "All sports" : s}</span>
              </label>
            ))}
          </FilterSection>

          <FilterSection title="Category" summary={pickedText(filters.categories, (id) => CATEGORIES.find((c) => c.id === id)?.name, "All categories")}>
            {CATEGORIES.map((c) => (
              <CheckRow
                key={c.id}
                label={c.name}
                count={counts.category[c.id] || 0}
                checked={filters.categories.includes(c.id)}
                onChange={() => update({ categories: toggle(filters.categories, c.id) })}
              />
            ))}
          </FilterSection>

          <FilterSection title="Brand" summary={pickedText(filters.brands, (id) => BRANDS_BY_NAME.find((b) => b.id === id)?.name, "All brands")}>
            {BRANDS_BY_NAME.map((b) => (
              <CheckRow
                key={b.id}
                label={b.name}
                count={counts.brand[b.id] || 0}
                checked={filters.brands.includes(b.id)}
                onChange={() => update({ brands: toggle(filters.brands, b.id) })}
              />
            ))}
          </FilterSection>

          <FilterSection title="Price" summary={PRICE_RANGES.find((r) => r.id === filters.price)?.label}>
            {PRICE_RANGES.map((r) => (
              <label key={r.id} style={rowStyle}>
                <input
                  type="radio"
                  name="price"
                  checked={filters.price === r.id}
                  onChange={() => update({ price: r.id })}
                  style={{ accentColor: T.brand, margin: 0 }}
                />
                <span style={{ flex: 1 }}>{r.label}</span>
              </label>
            ))}
          </FilterSection>

          <FilterSection title="Availability" last summary={[filters.onSale && "On sale", filters.inStock && "In stock"].filter(Boolean).join(", ") || "Any"}>
            <CheckRow label="On sale" checked={filters.onSale} onChange={() => update({ onSale: !filters.onSale })} />
            <CheckRow label="In stock only" checked={filters.inStock} onChange={() => update({ inStock: !filters.inStock })} />
          </FilterSection>
        </aside>

        {/* ── Results ── */}
        <div style={{ minWidth: 0 }}>
          <div style={{ ...cardStyle, padding: "0.85rem 1rem", marginBottom: "1rem", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ position: "relative", flex: "1 1 240px" }}>
              <Field
                icon="search"
                type="search"
                aria-label="Search products"
                placeholder="Search by product or brand…"
                value={filters.search}
                onChange={(e) => update({ search: e.target.value })}
                inputStyle={{ paddingRight: 40 }}
              />
              {filters.search && (
                <button type="button" onClick={() => update({ search: "" })} aria-label="Clear search" style={clearBtn}>
                  <Icon name="x" size={14} />
                </button>
              )}
            </div>
            <Button
              variant="secondary"
              icon="filter"
              className="pr-filter-toggle"
              onClick={toggleFilters}
              aria-controls="pr-filters"
              aria-expanded={showFilters}
              title="Show filters"
            >
              Filters
              {chips.length > 0 && <CountPill n={chips.length} />}
            </Button>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: T.muted, whiteSpace: "nowrap" }}>
              Sort
              <select className="ui-input" value={sort} onChange={(e) => setSort(e.target.value)} style={selectStyle}>
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Result count + active filter chips */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: "1rem" }}>
            <span style={{ fontSize: 14, color: T.muted, marginRight: 4 }}>
              <strong style={{ color: T.ink }}>{results.length}</strong> product{results.length === 1 ? "" : "s"}
            </span>
            {chips.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={c.clear}
                className="pr-chip"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 8px 4px 12px",
                  borderRadius: 999,
                  border: `1px solid ${T.line}`,
                  background: T.surface,
                  color: T.text,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                {c.label}
                <Icon name="x" size={13} style={{ color: T.muted }} />
              </button>
            ))}
          </div>

          {catalogStatus === "loading" ? (
            <p style={{ fontSize: 14, color: T.muted, padding: "2rem 0" }}>Loading products…</p>
          ) : PRODUCTS.length === 0 ? (
            <div style={cardStyle}>
              <EmptyState
                icon="bag"
                title={catalogStatus === "error" ? "Products can't be loaded right now" : "No products yet"}
                text={catalogStatus === "error" ? "Please try again in a moment." : "New stock is on its way — check back soon."}
              />
            </div>
          ) : results.length === 0 ? (
            <div style={cardStyle}>
              <EmptyState
                icon="search"
                title="No products match your filters"
                text="Try removing a filter or searching for something else."
                action={
                  <Button variant="secondary" onClick={() => setFilters(NO_FILTERS)}>
                    Clear all filters
                  </Button>
                }
              />
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1.25rem" }}>
              {results.map((p) => (
                <ProductCard key={p.sku} product={p} onQuickView={() => setQuickView(p)} />
              ))}
            </div>
          )}
        </div>
      </div>

      {quickView && (
        <Modal onClose={() => setQuickView(null)} maxWidth={780}>
          <QuickView key={quickView.sku} product={quickView} onDone={() => setQuickView(null)} />
        </Modal>
      )}

      <style>{PRODUCTS_CSS}</style>
    </div>
  );
}

// ===================================================================
// Filter pieces
// ===================================================================

// "All brands", "Yonex" or "Yonex +2" for a dropdown button
function pickedText(ids, nameOf, none) {
  if (!ids.length) return none;
  return ids.length === 1 ? nameOf(ids[0]) || none : `${nameOf(ids[0])} +${ids.length - 1}`;
}

// A filter group as a dropdown button: the title and what's picked; click to show or hide its options
function FilterSection({ title, summary, last, children }) {
  const [open, setOpen] = useState(false);
  const id = `pr-filter-${title.toLowerCase()}`;
  return (
    <section style={{ padding: "0.5rem 0", ...(last ? { paddingBottom: 0 } : {}) }}>
      <button
        type="button"
        className="pr-dropdown"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 12px",
          borderRadius: 10,
          border: `1px solid ${open ? T.brand : T.lineStrong}`,
          background: T.surface,
          cursor: "pointer",
          font: "inherit",
          textAlign: "left",
          boxShadow: open ? `0 0 0 3px ${T.brandRing}` : "none",
          transition: "border-color .15s ease, box-shadow .15s ease",
        }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ ...eyebrowStyle, display: "block", marginBottom: 2 }}>{title}</span>
          <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{summary}</span>
        </span>
        <Icon name="chevronDown" size={18} style={{ color: T.muted, flexShrink: 0, transform: open ? "rotate(180deg)" : "none", transition: "transform .15s ease" }} />
      </button>
      {open && (
        <div id={id} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "6px 2px 2px" }}>
          {children}
        </div>
      )}
    </section>
  );
}

function CheckRow({ label, count, checked, onChange }) {
  const empty = count === 0 && !checked;
  return (
    <label style={{ ...rowStyle, color: empty ? T.faint : T.text }}>
      <input type="checkbox" checked={checked} onChange={onChange} style={{ accentColor: T.brand, margin: 0, width: 15, height: 15 }} />
      <span style={{ flex: 1 }}>{label}</span>
      {count != null && <span style={{ fontSize: 12, color: T.faint }}>{count}</span>}
    </label>
  );
}

function CountPill({ n }) {
  return (
    <span
      style={{
        minWidth: 20,
        height: 20,
        padding: "0 6px",
        borderRadius: 999,
        background: T.brand,
        color: "#fff",
        fontSize: 12,
        fontWeight: 700,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        boxSizing: "border-box",
      }}
    >
      {n}
    </span>
  );
}

// ===================================================================
// Quick view
// ===================================================================

function QuickView({ product, onDone }) {
  const { addToCart, buyNow, qtyInCart } = useShop();
  const firstInStock = product.variants.find((v) => v.stock > 0) || product.variants[0];
  const [variant, setVariant] = useState(firstInStock.label);
  const [qty, setQty] = useState(1);

  const selected = product.variants.find((v) => v.label === variant);
  const available = selected.stock - qtyInCart(cartKey(product.sku, variant));

  function pickVariant(label) {
    setVariant(label);
    setQty(1);
  }

  return (
    <div className="pr-qv-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.1fr)", gap: "1.75rem" }}>
      <div style={{ aspectRatio: "1 / 1", borderRadius: 14, overflow: "hidden", border: `1px solid ${T.line}` }}>
        <ProductImage product={product} size="lg" />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingRight: 28 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <Badge tone="neutral">{product.sport}</Badge>
          <Badge tone="neutral">{categoryName(product.category, true)}</Badge>
          {discountPercent(product) > 0 && <Badge tone="danger">-{discountPercent(product)}%</Badge>}
        </div>
        <div>
          <p style={{ ...eyebrowStyle, color: T.brand }}>{brandName(product.brand)}</p>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: T.ink, margin: "4px 0 0", letterSpacing: "-0.01em" }}>{product.name}</h2>
        </div>
        <PriceTag product={product} size="lg" />
        <p style={{ fontSize: 14, color: T.text, lineHeight: 1.6, margin: 0 }}>{product.description}</p>

        {hasOptions(product) && <VariantPicker product={product} value={variant} onChange={pickVariant} />}

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          {available > 0 ? (
            <>
              <QtyStepper value={qty} max={available} onChange={(d) => setQty((q) => Math.min(available, Math.max(1, q + d)))} />
              <StockBadge stock={selected.stock} />
            </>
          ) : (
            <Callout tone="warning" icon="alert">
              {selected.stock <= 0 ? "This option is out of stock." : "All available stock of this option is in your cart."}
            </Callout>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
          <Button
            variant="secondary"
            icon="cart"
            disabled={available <= 0}
            style={{ flex: 1 }}
            onClick={() => {
              addToCart(product, variant, qty);
              onDone();
            }}
          >
            Add to cart
          </Button>
          <Button
            disabled={available <= 0}
            style={{ flex: 1 }}
            onClick={() => {
              buyNow(product, variant, qty);
              onDone();
            }}
          >
            Buy now
          </Button>
        </div>
        <Link to={`/products/${product.sku}`} onClick={onDone} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 14, fontWeight: 600, color: T.brand, textDecoration: "none" }}>
          View full details & specs <Icon name="arrowRight" size={15} />
        </Link>
      </div>
    </div>
  );
}

// ===================================================================
// Page styles
// ===================================================================

const rowStyle = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "6px 4px",
  borderRadius: 8,
  fontSize: 14,
  color: T.text,
  cursor: "pointer",
};

const selectStyle = {
  padding: "10px 12px",
  borderRadius: 10,
  border: `1px solid ${T.lineStrong}`,
  background: T.surface,
  color: T.ink,
  fontSize: 14,
  fontFamily: "inherit",
  cursor: "pointer",
};

const clearBtn = {
  position: "absolute",
  right: 8,
  top: "50%",
  transform: "translateY(-50%)",
  width: 28,
  height: 28,
  borderRadius: 8,
  border: "none",
  background: T.subtle,
  color: T.muted,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

// The side panel's shown/hidden choice is remembered in this browser (a convenience; it works without storage too)
const PHONE_QUERY = "(max-width: 900px)";
const SIDE_KEY = "vse_shop_filters_open";
function loadSideOpen() {
  try {
    return localStorage.getItem(SIDE_KEY) !== "0";
  } catch {
    return true;
  }
}
function saveSideOpen(open) {
  try {
    localStorage.setItem(SIDE_KEY, open ? "1" : "0");
  } catch {
    // storage blocked: the choice just isn't remembered
  }
}

const hideBtn = {
  width: 30,
  height: 30,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  border: `1px solid ${T.line}`,
  borderRadius: 8,
  background: T.surface,
  color: T.muted,
  cursor: "pointer",
  flexShrink: 0,
};

// Hover states and responsive rules (inline styles can't express these)
const PRODUCTS_CSS = `
  .pr-filters label:hover { background: ${T.subtle}; }
  .pr-dropdown:hover { border-color: ${T.brand} !important; }
  .pr-dropdown:focus-visible { outline: 2px solid ${T.brand}; outline-offset: 2px; }
  .pr-chip:hover { border-color: ${T.lineStrong} !important; background: ${T.subtle} !important; }
  .pr-filter-toggle { display: none !important; }
  .pr-hide-side:hover { background: ${T.subtle} !important; color: ${T.ink} !important; }
  .pr-hide-side:focus-visible { outline: 2px solid ${T.brand}; outline-offset: 2px; }
  /* Wider screens: the side panel is hidden with its button; "Filters" in the toolbar brings it back */
  .pr-filters[data-side="false"] { display: none; }
  .pr-layout[data-side="false"] .pr-filter-toggle { display: inline-flex !important; }
  @media (prefers-reduced-motion: no-preference) {
    .pr-filters[data-side="true"] { animation: pr-side-in .18s ease; }
    @keyframes pr-side-in { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: none; } }
  }

  @media (max-width: 900px) {
    .pr-layout { grid-template-columns: 1fr !important; }
    .pr-filters, .pr-filters[data-side] { display: none; position: static !important; max-height: none !important; animation: none !important; }
    .pr-filters[data-open="true"] { display: block; }
    .pr-filter-toggle { display: inline-flex !important; }
  }
  @media (max-width: 640px) {
    .pr-qv-grid { grid-template-columns: 1fr !important; }
    .pr-qv-grid > div:last-child { padding-right: 0 !important; }
  }
`;
