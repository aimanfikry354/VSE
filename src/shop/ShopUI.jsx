// Shop building blocks shared by Products, Product detail and Home.
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button } from "../components/ui";
import { brandName, categoryName, discountPercent, finalPrice, hasOptions, optionLabel, totalStock } from "../data/catalog";
import { cartKey, money, useShop } from "./ShopContext";

const LOW_STOCK = 5;

function placeholderIcon(product) {
  if (product.category === "racket") return product.sport === "Tennis" ? "tennis" : "racket";
  return { string: "string", shuttlecock: "shuttle", ball: "ball", shoes: "shoe", bag: "bag" }[product.category] || "tag";
}

// Product photo from /public/products; falls back to a branded placeholder until the file exists
export function ProductImage({ product, size = "md" }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const iconSize = { sm: 20, md: 44, lg: 88 }[size];

  if (!product.image || failedSrc === product.image) {
    return (
      <div
        role="img"
        aria-label={product.name}
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: size === "lg" ? 14 : 8,
          background: `radial-gradient(circle at 30% 20%, ${T.surface} 0%, ${T.brandSoft} 100%)`,
          color: T.brand,
        }}
      >
        <Icon name={placeholderIcon(product)} size={iconSize} strokeWidth={1.4} style={{ opacity: 0.55 }} />
        {size !== "sm" && (
          <span style={{ fontSize: size === "lg" ? 14 : 11, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: T.muted }}>
            {brandName(product.brand)}
          </span>
        )}
      </div>
    );
  }
  return (
    <img
      src={product.image}
      alt={product.name}
      onError={() => setFailedSrc(product.image)}
      className="shop-img"
      style={{ width: "100%", height: "100%", objectFit: "contain", background: "#fff", padding: "6%", boxSizing: "border-box", display: "block", transition: "transform .3s ease" }}
    />
  );
}

export function PriceTag({ product, size = "md" }) {
  const big = size === "lg";
  return (
    <span style={{ display: "inline-flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
      <span style={{ fontSize: big ? 28 : 18, fontWeight: big ? 800 : 700, color: product.salePrice ? T.success : T.ink }}>
        {money(finalPrice(product))}
      </span>
      {product.salePrice && (
        <span style={{ fontSize: big ? 16 : 13, color: T.faint, textDecoration: "line-through" }}>{money(product.price)}</span>
      )}
    </span>
  );
}

export function StockBadge({ stock }) {
  if (stock <= 0) return <Badge tone="danger">Out of stock</Badge>;
  if (stock < LOW_STOCK) return <Badge tone="warning" icon="alert">Only {stock} left</Badge>;
  return <Badge tone="success" icon="check">In stock</Badge>;
}

export function VariantPicker({ product, value, onChange }) {
  const { qtyInCart } = useShop();
  return (
    <div>
      <p style={{ ...eyebrowStyle, marginBottom: 8 }}>{optionLabel(product)}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {product.variants.map((v) => {
          const available = v.stock - qtyInCart(cartKey(product.sku, v.label));
          const selected = v.label === value;
          const soldOut = v.stock <= 0;
          return (
            <button
              key={v.label}
              type="button"
              className="ui-chip"
              aria-pressed={selected}
              disabled={soldOut}
              onClick={() => onChange(v.label)}
              title={soldOut ? "Out of stock" : `${available} available`}
              style={{
                display: "inline-flex",
                flexDirection: "column",
                alignItems: "center",
                minWidth: 64,
                padding: "8px 12px",
                borderRadius: 10,
                border: `1.5px solid ${selected ? T.brand : T.line}`,
                background: selected ? T.brandSoft : soldOut ? T.subtle : T.surface,
                color: soldOut ? T.faint : T.ink,
                cursor: soldOut ? "not-allowed" : "pointer",
                boxShadow: selected ? `0 0 0 3px ${T.brandRing}` : "none",
                transition: "all .12s ease",
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 600, textDecoration: soldOut ? "line-through" : "none" }}>{v.label}</span>
              <span style={{ fontSize: 11, color: soldOut ? T.faint : v.stock < LOW_STOCK ? T.warning : T.muted }}>
                {soldOut ? "Sold out" : v.stock < LOW_STOCK ? `${v.stock} left` : "In stock"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function QtyStepper({ value, min = 1, max, onChange }) {
  const btn = (disabled) => ({
    width: 34,
    height: 34,
    border: "none",
    background: "transparent",
    color: disabled ? T.lineStrong : T.text,
    cursor: disabled ? "not-allowed" : "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  });
  return (
    <div style={{ display: "inline-flex", alignItems: "center", border: `1px solid ${T.line}`, borderRadius: 10, background: T.surface }}>
      <button type="button" aria-label="Decrease quantity" onClick={() => onChange(-1)} disabled={value <= min} style={btn(value <= min)}>
        <Icon name="minus" size={15} />
      </button>
      <span style={{ minWidth: 28, textAlign: "center", fontSize: 14, fontWeight: 600, color: T.ink }}>{value}</span>
      <button type="button" aria-label="Increase quantity" onClick={() => onChange(1)} disabled={value >= max} style={btn(value >= max)}>
        <Icon name="plus" size={15} />
      </button>
    </div>
  );
}

// Product tile used on the shop grid, homepage rows and "You may also like".
// Products with options open quick view (when provided) or the detail page instead of adding directly.
export function ProductCard({ product, onQuickView }) {
  const { addToCart, qtyInCart } = useShop();
  const navigate = useNavigate();
  const link = `/products/${product.sku}`;
  const stock = totalStock(product);
  const options = hasOptions(product);
  const maxed = !options && qtyInCart(cartKey(product.sku, "Standard")) >= stock;
  const discount = discountPercent(product);

  function handleAdd() {
    if (options) {
      if (onQuickView) onQuickView();
      else navigate(link);
    } else {
      addToCart(product, "Standard", 1);
    }
  }

  return (
    <article className="shop-card ui-lift" style={{ ...cardStyle, boxShadow: "none", overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <Link to={link} style={{ position: "relative", display: "block", aspectRatio: "1 / 1", borderBottom: `1px solid ${T.line}`, overflow: "hidden" }}>
        <ProductImage product={product} />
        <span style={{ position: "absolute", top: 10, left: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
          {discount > 0 && <Badge tone="danger">-{discount}%</Badge>}
          {product.badge === "bestseller" && <Badge tone="brand" icon="trophy">Best seller</Badge>}
          {product.badge === "new" && <Badge tone="info" icon="sparkles">New</Badge>}
        </span>
        {stock < LOW_STOCK && (
          <span style={{ position: "absolute", top: 10, right: 10 }}>
            <StockBadge stock={stock} />
          </span>
        )}
      </Link>

      <div className="shop-body" style={{ padding: "0.9rem 1rem 1rem", display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
        <p className="shop-eyebrow" style={{ ...eyebrowStyle, fontSize: 11 }}>
          {brandName(product.brand)} · {categoryName(product.category, true)}
        </p>
        <Link to={link} className="shop-name" style={{ fontSize: 15, fontWeight: 600, color: T.ink, textDecoration: "none", lineHeight: 1.35 }}>
          {product.name}
        </Link>
        <div style={{ marginTop: 4, flex: 1 }}>
          <PriceTag product={product} />
          {options && (
            <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>
              {product.variants.length} {optionLabel(product).toLowerCase()} options
            </p>
          )}
        </div>

        <div className="shop-actions" style={{ display: "flex", gap: 8, marginTop: 10 }}>
          {onQuickView && (
            <Button variant="secondary" onClick={onQuickView} aria-label={`Quick view ${product.name}`} title="Quick view" style={{ padding: "11px 13px" }}>
              <Icon name="search" size={17} />
            </Button>
          )}
          <Button
            onClick={handleAdd}
            disabled={stock <= 0 || maxed}
            icon={options ? undefined : maxed ? "check" : "cart"}
            style={{ flex: 1 }}
          >
            {stock <= 0 ? "Out of stock" : options ? "Choose options" : maxed ? "All in cart" : "Add to cart"}
          </Button>
        </div>
      </div>
    </article>
  );
}

// Hover rules for the shop pieces above (inline styles can't express these)
export function ShopStyles() {
  return (
    <style>{`
      .shop-card:hover .shop-img { transform: scale(1.04); }
      .shop-name:hover { color: ${T.brand} !important; }
    `}</style>
  );
}
