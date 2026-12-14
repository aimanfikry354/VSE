import { ProductReviews } from "../reviews/ReviewUI";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { stepsBackPastProducts } from "../navTrail";
import { T, cardStyle, eyebrowStyle, thumbStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, EmptyState, Lightbox } from "../components/ui";
import { brandName, categoryName, discountPercent, finalPrice, getProduct, hasOptions, relatedProducts } from "../data/catalog";
import { useCatalog } from "../data/CatalogContext";
import { cartKey, money, useShop } from "../shop/ShopContext";
import { PriceTag, ProductCard, ProductImage, QtyStepper, StockBadge, VariantPicker } from "../shop/ShopUI";

const SST_RATE = 0.06;

// /products/:sku — keyed by SKU so option/quantity state resets when moving between products
export default function ProductDetailPage() {
  const { sku } = useParams();
  const { products, status } = useCatalog();
  const product = getProduct(sku, products);

  // A product added in the admin may only exist in MySQL — wait for the live catalogue before saying "not found"
  if (!product && status === "loading") return <div style={{ minHeight: "60vh" }} />;

  if (!product) {
    return (
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "3rem 1.5rem" }}>
        <div style={cardStyle}>
          <EmptyState
            icon="search"
            title="Product not found"
            text={`We couldn't find a product with code "${sku}".`}
            action={<Button to="/products" icon="arrowLeft" variant="secondary">Back to shop</Button>}
          />
        </div>
      </div>
    );
  }
  return <ProductDetail key={product.sku} product={product} products={products} />;
}

function ProductDetail({ product, products }) {
  const { addToCart, buyNow, qtyInCart } = useShop();
  const firstInStock = product.variants.find((v) => v.stock > 0) || product.variants[0];
  const [variant, setVariant] = useState(firstInStock.label);
  const [qty, setQty] = useState(1);

  const selected = product.variants.find((v) => v.label === variant);
  const inCart = qtyInCart(cartKey(product.sku, variant));
  const available = selected.stock - inCart;
  const discount = discountPercent(product);
  const isBadmintonRacket = product.category === "racket" && product.sport === "Badminton";
  // All photos, main photo first (older API responses only have `image`). Photos that don't load (e.g. the default
  // /products/<SKU>.webp of a product nobody uploaded a photo for) are left out, so there's nothing broken to enlarge.
  const allImages = product.images?.length ? product.images : product.image ? [product.image] : [];
  const [broken, setBroken] = useState(() => new Set());
  const imagesKey = allImages.join("\n"); // re-check only when the list of photos changes
  useEffect(() => {
    for (const src of imagesKey ? imagesKey.split("\n") : []) {
      const probe = new Image();
      probe.onerror = () => setBroken((prev) => new Set(prev).add(src));
      probe.src = src;
    }
  }, [imagesKey]);
  const images = allImages.filter((src) => !broken.has(src));
  const [picked, setShown] = useState(0);
  const shown = Math.min(picked, Math.max(images.length - 1, 0)); // stays valid if photos are removed meanwhile
  const [viewerOpen, setViewerOpen] = useState(false);
  const closeViewer = useCallback(() => setViewerOpen(false), []);

  function pickVariant(label) {
    setVariant(label);
    setQty(1);
  }

  const shopLink = (params) => `/products?${new URLSearchParams(params)}`;

  // Back to the page the customer came from before looking at products: a run of product pages (product A → a related
  // product B…) is skipped, so they land on the shop / search / homepage they started from. Opened straight from a link
  // (no such page on this site) → the shop.
  const navigate = useNavigate();
  const goBack = () => {
    const steps = stepsBackPastProducts();
    if (steps) navigate(-steps);
    else navigate("/products");
  };

  return (
    <div className="pd-page" style={{ maxWidth: 1100, margin: "0 auto", padding: "1.5rem 1.5rem 3rem" }}>
      {/* Breadcrumb, with a Back button on the right */}
      <div className="pd-top" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: "1.25rem" }}>
        <nav aria-label="Breadcrumb" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 13, color: T.muted, minWidth: 0 }}>
          <Link to="/products" className="pd-crumb" style={crumbStyle}>Shop</Link>
          <Icon name="chevronRight" size={14} />
          <Link to={shopLink({ sport: product.sport })} className="pd-crumb" style={crumbStyle}>{product.sport}</Link>
          <Icon name="chevronRight" size={14} />
          <Link to={shopLink({ sport: product.sport, category: product.category })} className="pd-crumb" style={crumbStyle}>
            {categoryName(product.category)}
          </Link>
          {/* the name is repeated in the heading, so phones leave it out of the breadcrumb */}
          <span className="pd-crumb-last" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Icon name="chevronRight" size={14} />
            <span style={{ color: T.ink, fontWeight: 500 }}>{product.name}</span>
          </span>
        </nav>
        <Button variant="secondary" size="sm" icon="arrowLeft" onClick={goBack} style={{ flexShrink: 0 }}>
          Back
        </Button>
      </div>

      <div className="pd-grid ui-fade" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "2.5rem", alignItems: "start" }}>
        {/* Photos: click to enlarge; thumbnails when there is more than one */}
        <div className="pd-image" style={{ position: "sticky", top: 84, display: "flex", flexDirection: "column", gap: 10 }}>
          <div
            role={images.length ? "button" : undefined}
            tabIndex={images.length ? 0 : undefined}
            aria-label={images.length ? `Enlarge photo of ${product.name}` : undefined}
            onClick={() => images.length && setViewerOpen(true)}
            onKeyDown={(e) => images.length && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setViewerOpen(true))}
            className={images.length ? "pd-photo" : undefined}
            style={{ ...cardStyle, position: "relative", aspectRatio: "1 / 1", overflow: "hidden", padding: 0, cursor: images.length ? "zoom-in" : "default" }}
          >
            <ProductImage product={{ ...product, image: images[shown] ?? null }} size="lg" />
            <span style={{ position: "absolute", top: 16, left: 16, display: "flex", gap: 6 }}>
              {discount > 0 && <Badge tone="danger">-{discount}%</Badge>}
              {product.badge === "bestseller" && <Badge tone="brand" icon="trophy">Best seller</Badge>}
              {product.badge === "new" && <Badge tone="info" icon="sparkles">New</Badge>}
            </span>
            {images.length > 0 && (
              <span className="pd-zoom-hint" style={zoomHint}>
                <Icon name="zoomIn" size={14} strokeWidth={2.25} />
                <span className="pd-zoom-click">Click to enlarge</span>
                <span className="pd-zoom-tap">Tap to enlarge</span>
              </span>
            )}
          </div>
          {images.length > 1 && (
            <div className="pd-thumbs" style={{ display: "flex", gap: 10, flexWrap: "wrap", padding: "2px 0 0 2px" }} role="group" aria-label="Product photos">
              {images.map((img, i) => (
                <button
                  key={img + i}
                  type="button"
                  className="pd-thumb"
                  onClick={() => setShown(i)}
                  onMouseEnter={() => setShown(i)}
                  aria-label={`Show photo ${i + 1}`}
                  aria-current={i === shown}
                  style={thumbStyle(i === shown)}
                >
                  <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", padding: 4, boxSizing: "border-box", display: "block" }} />
                </button>
              ))}
            </div>
          )}
          {viewerOpen && <Lightbox images={images} index={shown} onIndex={setShown} alt={product.name} eyebrow={brandName(product.brand)} onClose={closeViewer} />}
        </div>

        {/* Buy box */}
        <div className="pd-buy" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div>
            <Link to={shopLink({ brand: product.brand })} className="pd-crumb" style={{ ...eyebrowStyle, color: T.brand, textDecoration: "none" }}>
              {brandName(product.brand)}
            </Link>
            <h1 className="pd-title" style={{ fontSize: "clamp(26px, 3.5vw, 34px)", fontWeight: 800, color: T.ink, letterSpacing: "-0.02em", margin: "6px 0 10px", lineHeight: 1.15 }}>
              {product.name}
            </h1>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Badge tone="neutral">{product.sport}</Badge>
              <Badge tone="neutral">{categoryName(product.category, true)}</Badge>
              <Badge tone="neutral">SKU {product.sku}</Badge>
            </div>
          </div>

          <div>
            <PriceTag product={product} size="lg" />
            <p style={{ fontSize: 13, color: T.muted, margin: "4px 0 0" }}>
              {money(finalPrice(product) * (1 + SST_RATE))} incl. 6% SST
              {discount > 0 && <span style={{ color: T.success, fontWeight: 600 }}> · You save {money(product.price - product.salePrice)}</span>}
            </p>
          </div>

          <p className="pd-desc" style={{ fontSize: 15, color: T.text, lineHeight: 1.7, margin: 0 }}>{product.description}</p>

          <div className="pd-box" style={{ ...cardStyle, padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
            {hasOptions(product) && <VariantPicker product={product} value={variant} onChange={pickVariant} />}

            <div>
              <p style={{ ...eyebrowStyle, marginBottom: 8 }}>Quantity</p>
              {available > 0 ? (
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <QtyStepper value={qty} max={available} onChange={(d) => setQty((q) => Math.min(available, Math.max(1, q + d)))} />
                  <StockBadge stock={selected.stock} />
                  {inCart > 0 && <span style={{ fontSize: 13, color: T.muted }}>{inCart} already in your cart</span>}
                </div>
              ) : (
                <Callout tone="warning" icon="alert">
                  {selected.stock <= 0 ? "This option is out of stock — try another option." : "All available stock of this option is already in your cart."}
                </Callout>
              )}
            </div>

            <div className="pd-actions" style={{ display: "flex", gap: 10 }}>
              <Button size="lg" variant="secondary" icon="cart" disabled={available <= 0} style={{ flex: 1 }} onClick={() => addToCart(product, variant, qty)}>
                Add to cart
              </Button>
              <Button size="lg" disabled={available <= 0} style={{ flex: 1 }} onClick={() => buyNow(product, variant, qty)}>
                Buy now
              </Button>
            </div>
          </div>

          {/* Trust & service links */}
          <div style={{ display: "grid", gap: 10 }}>
            <InfoRow icon="shield">Pay at checkout and follow the order status in My account</InfoRow>
            <InfoRow icon="pin">Collect in store at Parit Raja or have it delivered</InfoRow>
            {isBadmintonRacket && (
              <InfoRow icon="string">
                Need it strung?{" "}
                <Link to="/booking" style={linkStyle}>Book a stringing service</Link>
                {" · "}Not sure it suits you?{" "}
                <Link to="/recommendation" style={linkStyle}>Take the racket quiz</Link>
              </InfoRow>
            )}
          </div>
        </div>
      </div>

      {/* Specifications */}
      {product.specs.length > 0 && (
        <section className="pd-section" style={{ ...cardStyle, padding: "1.5rem", marginTop: "2.5rem" }}>
          <h2 style={sectionTitle}>Specifications</h2>
          <dl className="pd-specs" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", columnGap: "2rem", margin: 0 }}>
            {[["Brand", brandName(product.brand)], ["Sport", product.sport], ["Category", categoryName(product.category, true)], ...product.specs].map(([label, value]) => (
              <div key={label} className="pd-spec" style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: `1px solid ${T.line}`, fontSize: 14 }}>
                <dt style={{ color: T.muted }}>{label}</dt>
                <dd style={{ margin: 0, color: T.ink, fontWeight: 500, textAlign: "right" }}>{value}</dd>
              </div>
            ))}
            {hasOptions(product) && (
              <div className="pd-spec" style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: `1px solid ${T.line}`, fontSize: 14 }}>
                <dt style={{ color: T.muted }}>Options</dt>
                <dd style={{ margin: 0, color: T.ink, fontWeight: 500, textAlign: "right" }}>{product.variants.map((v) => v.label).join(", ")}</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {/* Reviews from customers who bought it (written after "Order received") */}
      {/* id="reviews": staff shortcuts link here with ?review=ID */}
      <section id="reviews" className="pd-section" style={{ ...cardStyle, padding: "1.5rem", marginTop: "2.5rem", scrollMarginTop: 90 }}>
        <ProductReviews key={product.sku} sku={product.sku} name={product.name} />
      </section>

      {/* Related products */}
      <section className="pd-related-wrap" style={{ marginTop: "2.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: "1rem" }}>
          <h2 style={{ ...sectionTitle, margin: 0 }}>You may also like</h2>
          <Button to={shopLink({ sport: product.sport, category: product.category })} variant="ghost" size="sm" iconRight="arrowRight">
            More {categoryName(product.category).toLowerCase()}
          </Button>
        </div>
        <div className="pd-related" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1.25rem" }}>
          {relatedProducts(product, 4, products).map((p) => (
            <ProductCard key={p.sku} product={p} />
          ))}
        </div>
      </section>

      <style>{DETAIL_CSS}</style>
    </div>
  );
}

function InfoRow({ icon, children }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 14, color: T.text, lineHeight: 1.5 }}>
      <Icon name={icon} size={18} style={{ color: T.brand, marginTop: 1 }} />
      <span>{children}</span>
    </div>
  );
}

const crumbStyle = { color: T.muted, textDecoration: "none" };
const linkStyle = { color: T.brand, fontWeight: 600 };
const sectionTitle = { fontSize: 20, fontWeight: 700, color: T.ink, margin: "0 0 1rem", letterSpacing: "-0.01em" };
const zoomHint = {
  position: "absolute",
  right: 14,
  bottom: 14,
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "5px 11px",
  borderRadius: 999,
  background: T.surface,
  border: `1px solid ${T.line}`,
  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.06)",
  color: T.text,
  fontSize: 12,
  fontWeight: 600,
  pointerEvents: "none",
  transition: "border-color .15s ease, color .15s ease",
};

// Hover and responsive rules (inline styles can't express these)
const DETAIL_CSS = `
  .pd-crumb:hover { color: ${T.brand} !important; }
  .pd-photo:hover .pd-zoom-hint, .pd-photo:focus-visible .pd-zoom-hint { border-color: ${T.brand} !important; color: ${T.brand} !important; }
  .pd-zoom-tap { display: none; }
  .pd-photo:hover .shop-img { transform: scale(1.03); }
  .pd-photo:focus-visible { outline: 2px solid ${T.brand}; outline-offset: 3px; }
  .pd-thumb:hover { border-color: ${T.brand} !important; }
  @media (hover: none) {
    .pd-zoom-click { display: none; }
    .pd-zoom-tap { display: inline; }
  }
  @media (max-width: 860px) {
    .pd-grid { grid-template-columns: minmax(0, 1fr) !important; gap: 1.5rem !important; }
    .pd-image, .pd-buy { min-width: 0; }
    .pd-image { position: relative !important; top: 0 !important; }
  }
  @media (max-width: 560px) {
    .pd-specs { grid-template-columns: 1fr !important; }
    /* Phones: everything a size smaller, so more of the page fits on the screen (like the laptop view) */
    .pd-page { padding: 0.75rem 0.85rem 2rem !important; }
    .pd-top { margin-bottom: 0.7rem !important; }
    .pd-top nav { font-size: 12px !important; gap: 4px !important; }
    .pd-crumb-last { display: none !important; }
    .pd-grid { gap: 0.9rem !important; }
    .pd-image { gap: 8px !important; }
    .pd-photo { aspect-ratio: 4 / 3 !important; }
    .pd-zoom-hint { right: 8px !important; bottom: 8px !important; padding: 3px 9px !important; font-size: 11px !important; }
    .pd-thumbs { flex-wrap: nowrap !important; overflow-x: auto; gap: 8px !important; padding-bottom: 4px !important; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
    .pd-thumbs::-webkit-scrollbar { display: none; }
    .pd-thumb { width: 48px !important; height: 48px !important; border-radius: 8px !important; }
    .pd-buy { gap: 0.85rem !important; }
    .pd-title { font-size: 20px !important; margin: 4px 0 8px !important; }
    .pd-desc { font-size: 13.5px !important; line-height: 1.55 !important; }
    .pd-box { padding: 0.9rem !important; gap: 0.8rem !important; }
    .pd-actions { gap: 8px !important; }
    .pd-actions button { padding-left: 10px !important; padding-right: 10px !important; font-size: 14px !important; min-height: 44px; }
    .pd-section { padding: 1rem !important; margin-top: 1.5rem !important; }
    .pd-spec { padding: 7px 0 !important; font-size: 13px !important; }
    .pd-related-wrap { margin-top: 1.5rem !important; }
    .pd-related { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 0.7rem !important; }
  }
`;
