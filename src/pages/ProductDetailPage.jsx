import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, EmptyState } from "../components/ui";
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

  function pickVariant(label) {
    setVariant(label);
    setQty(1);
  }

  const shopLink = (params) => `/products?${new URLSearchParams(params)}`;

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "1.5rem 1.5rem 3rem" }}>
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 13, color: T.muted, marginBottom: "1.25rem" }}>
        <Link to="/products" className="pd-crumb" style={crumbStyle}>Shop</Link>
        <Icon name="chevronRight" size={14} />
        <Link to={shopLink({ sport: product.sport })} className="pd-crumb" style={crumbStyle}>{product.sport}</Link>
        <Icon name="chevronRight" size={14} />
        <Link to={shopLink({ sport: product.sport, category: product.category })} className="pd-crumb" style={crumbStyle}>
          {categoryName(product.category)}
        </Link>
        <Icon name="chevronRight" size={14} />
        <span style={{ color: T.ink, fontWeight: 500 }}>{product.name}</span>
      </nav>

      <div className="pd-grid ui-fade" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "2.5rem", alignItems: "start" }}>
        {/* Image */}
        <div className="pd-image" style={{ ...cardStyle, position: "sticky", top: 84, aspectRatio: "1 / 1", overflow: "hidden", padding: 0 }}>
          <ProductImage product={product} size="lg" />
          <span style={{ position: "absolute", top: 16, left: 16, display: "flex", gap: 6 }}>
            {discount > 0 && <Badge tone="danger">-{discount}%</Badge>}
            {product.badge === "bestseller" && <Badge tone="brand" icon="trophy">Best seller</Badge>}
            {product.badge === "new" && <Badge tone="info" icon="sparkles">New</Badge>}
          </span>
        </div>

        {/* Buy box */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div>
            <Link to={shopLink({ brand: product.brand })} className="pd-crumb" style={{ ...eyebrowStyle, color: T.brand, textDecoration: "none" }}>
              {brandName(product.brand)}
            </Link>
            <h1 style={{ fontSize: "clamp(26px, 3.5vw, 34px)", fontWeight: 800, color: T.ink, letterSpacing: "-0.02em", margin: "6px 0 10px", lineHeight: 1.15 }}>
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

          <p style={{ fontSize: 15, color: T.text, lineHeight: 1.7, margin: 0 }}>{product.description}</p>

          <div style={{ ...cardStyle, padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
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
        <section style={{ ...cardStyle, padding: "1.5rem", marginTop: "2.5rem" }}>
          <h2 style={sectionTitle}>Specifications</h2>
          <dl className="pd-specs" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", columnGap: "2rem", margin: 0 }}>
            {[["Brand", brandName(product.brand)], ["Sport", product.sport], ["Category", categoryName(product.category, true)], ...product.specs].map(([label, value]) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: `1px solid ${T.line}`, fontSize: 14 }}>
                <dt style={{ color: T.muted }}>{label}</dt>
                <dd style={{ margin: 0, color: T.ink, fontWeight: 500, textAlign: "right" }}>{value}</dd>
              </div>
            ))}
            {hasOptions(product) && (
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: `1px solid ${T.line}`, fontSize: 14 }}>
                <dt style={{ color: T.muted }}>Options</dt>
                <dd style={{ margin: 0, color: T.ink, fontWeight: 500, textAlign: "right" }}>{product.variants.map((v) => v.label).join(", ")}</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {/* Related products */}
      <section style={{ marginTop: "2.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: "1rem" }}>
          <h2 style={{ ...sectionTitle, margin: 0 }}>You may also like</h2>
          <Button to={shopLink({ sport: product.sport, category: product.category })} variant="ghost" size="sm" iconRight="arrowRight">
            More {categoryName(product.category).toLowerCase()}
          </Button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1.25rem" }}>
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

// Hover and responsive rules (inline styles can't express these)
const DETAIL_CSS = `
  .pd-crumb:hover { color: ${T.brand} !important; }
  @media (max-width: 860px) {
    .pd-grid { grid-template-columns: 1fr !important; gap: 1.5rem !important; }
    .pd-image { position: relative !important; top: 0 !important; }
  }
  @media (max-width: 560px) {
    .pd-specs { grid-template-columns: 1fr !important; }
    .pd-actions { flex-direction: column; }
  }
`;
