// Shop state shared across pages: cart (per product option), the order being checked out, and toast.
// Sign-in comes from AuthProvider; only customer accounts can shop. "Buy now" and the cart open the /checkout
// page (pages/CheckoutPage.jsx), which takes the payment with Stripe and calls finishCheckout().
// Also renders the shop overlays (cart drawer, sign-in modal, toast) once for the whole app.
// App.jsx remounts this provider when the signed-in account changes, so each account gets its own cart.
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useCatalog } from "../data/CatalogContext";
import { T } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout, Drawer, EmptyState, Field, IconBadge, Modal } from "../components/ui";
import { brandName, finalPrice, hasOptions } from "../data/catalog";
import { ShopContext, cartKey, loadCheckout, money, saveCheckout, totalsFor } from "./ShopContext";
import { ProductImage, QtyStepper, ShopStyles } from "./ShopUI";

// What the customer was doing when asked to sign in: { type: "cart" | "buy" | "openCart", sku?, variant?, qty? }
const PENDING_KEY = "vse_pending_action";

function rememberPendingAction(action) {
  try {
    if (action) {
      const { type, product, variant, qty } = action;
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ type, sku: product?.sku, variant, qty }));
    } else {
      sessionStorage.removeItem(PENDING_KEY);
    }
  } catch {
    // Storage unavailable — the customer just repeats the click after signing in
  }
}

function takePendingAction() {
  try {
    const a = JSON.parse(sessionStorage.getItem(PENDING_KEY));
    sessionStorage.removeItem(PENDING_KEY);
    return a;
  } catch {
    return null;
  }
}

// Cart/checkout line for one product option
function makeLine(product, variantLabel, qty) {
  const variant = product.variants.find((v) => v.label === variantLabel);
  return {
    key: cartKey(product.sku, variantLabel),
    sku: product.sku,
    name: product.name,
    brand: product.brand,
    category: product.category,
    sport: product.sport,
    image: product.image,
    variant: hasOptions(product) ? variantLabel : null,
    price: finalPrice(product),
    stock: variant.stock,
    qty,
  };
}

export default function ShopProvider({ children }) {
  const { user, login } = useAuth();
  const { reload: reloadCatalog, products: catalogProducts } = useCatalog();
  const catalogProduct = (sku) => catalogProducts.find((p) => p.sku === sku);
  const location = useLocation();
  const navigate = useNavigate();
  const isCustomer = user?.role === "customer";
  const isLoggedIn = isCustomer;

  // Cart lines: see makeLine()
  const [cart, setCart] = useState([]);
  const [showCart, setShowCart] = useState(false);

  // Toast
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const toastCount = useRef(0); // remounts the toast so its entry animation replays

  // Login gate. pendingAction runs after a successful login:
  // { type: "cart" | "buy", product, variant, qty } or { type: "openCart" }
  const [showLoginGate, setShowLoginGate] = useState(false);
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);

  // The order on the /checkout page (shared by "Buy now" and the cart): { id, items, source: "buy" | "cart",
  // placedOrder? }. Kept in sessionStorage so a refresh on /checkout keeps it.
  const [checkout, setCheckout] = useState(() => (isCustomer ? loadCheckout() : null));

  const cartCount = cart.reduce((s, i) => s + i.qty, 0);
  const cartTotals = totalsFor(cart);

  function qtyInCart(key) {
    return cart.find((i) => i.key === key)?.qty || 0;
  }

  // --- Toast ---
  function showToast(message, tone = "success") {
    clearTimeout(toastTimer.current);
    toastCount.current += 1;
    setToast({ message, tone, id: toastCount.current });
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }

  // --- Login logic ---
  function requireLogin(action) {
    // Staff accounts are for running the shop, not buying
    if (user && !isCustomer) {
      showToast("You're signed in as staff. Sign in with a customer account to shop.", "warning");
      return;
    }
    setPendingAction(action);
    setLoginError("");
    setShowLoginGate(true);
  }

  function closeLoginGate() {
    setShowLoginGate(false);
    setPendingAction(null);
  }

  // Signing in changes the account, which remounts this provider (fresh cart). The pending action is
  // handed over through sessionStorage so it still runs after the remount.
  async function handleLogin(e) {
    e.preventDefault();
    setLoginError("");
    if (!loginForm.email || !loginForm.password) {
      setLoginError("Please enter your email and password.");
      return;
    }
    setLoginBusy(true);
    try {
      rememberPendingAction(pendingAction);
      const signedIn = await login(loginForm.email, loginForm.password);
      if (signedIn.role !== "customer") rememberPendingAction(null);
    } catch (err) {
      rememberPendingAction(null);
      setLoginError(err.message);
      setLoginBusy(false);
    }
  }

  // --- Cart logic (quantities are capped at each option's stock) ---
  function addLineToCart(product, variantLabel, qty) {
    const line = makeLine(product, variantLabel, qty);
    const label = line.variant ? `${product.name} (${line.variant})` : product.name;
    const addable = Math.min(qty, line.stock - qtyInCart(line.key));
    if (addable <= 0) {
      showToast(`Only ${line.stock} of ${label} in stock — all are in your cart.`, "warning");
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.key === line.key);
      if (existing) return prev.map((i) => (i.key === line.key ? { ...i, qty: i.qty + addable } : i));
      return [...prev, { ...line, qty: addable }];
    });
    showToast(
      addable < qty ? `Added ${addable} — only ${line.stock} of ${label} in stock.` : `${label}${addable > 1 ? ` × ${addable}` : ""} added to your cart.`,
      addable < qty ? "warning" : "success"
    );
  }

  function addToCart(product, variantLabel, qty = 1) {
    if (!isLoggedIn) requireLogin({ type: "cart", product, variant: variantLabel, qty });
    else addLineToCart(product, variantLabel, qty);
  }

  function updateQty(key, delta) {
    setCart((prev) =>
      prev.map((i) => (i.key === key ? { ...i, qty: Math.min(i.stock, i.qty + delta) } : i)).filter((i) => i.qty > 0)
    );
  }

  function removeFromCart(key) {
    setCart((prev) => prev.filter((i) => i.key !== key));
  }

  function openCart() {
    if (!isLoggedIn) requireLogin({ type: "openCart" });
    else setShowCart(true);
  }

  // --- Buy Now / checkout logic ---
  function buyNow(product, variantLabel, qty = 1) {
    if (!isLoggedIn) requireLogin({ type: "buy", product, variant: variantLabel, qty });
    else startCheckout([makeLine(product, variantLabel, qty)], "buy");
  }

  function startCheckout(items, source) {
    setShowCart(false);
    const next = { id: Date.now(), items, source };
    setCheckout(next);
    saveCheckout(next);
    navigate("/checkout");
  }

  // Stripe took the money and the server wrote the order: show it on the checkout page
  function finishCheckout(order) {
    if (checkout?.source === "cart") setCart([]);
    setCheckout((c) => (c ? { ...c, placedOrder: order } : c));
    saveCheckout(null);
    reloadCatalog(); // stock has changed
  }

  // After signing in this provider remounts; run the action the customer started before signing in
  useEffect(() => {
    if (!isCustomer) return;
    const a = takePendingAction();
    if (a) Promise.resolve().then(() => resumeAction(a));
    // Runs once per mount (= once per signed-in account)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resumeAction(a) {
    const product = a.sku ? catalogProduct(a.sku) : null;
    if (a.type === "cart" && product) addLineToCart(product, a.variant, a.qty);
    if (a.type === "buy" && product) startCheckout([makeLine(product, a.variant, a.qty)], "buy");
    if (a.type === "openCart") setShowCart(true);
  }

  const value = {
    isLoggedIn,
    user,
    requireLogin,
    cart,
    cartCount,
    qtyInCart,
    addToCart,
    buyNow,
    openCart,
    checkout,
    finishCheckout,
  };

  return (
    <ShopContext.Provider value={value}>
      {children}
      <ShopStyles />

      {/* ── Login gate ── */}
      {showLoginGate && (
        <Modal onClose={closeLoginGate} maxWidth={420}>
          <div style={{ textAlign: "center" }}>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <IconBadge icon="lock" size={52} />
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: T.ink, margin: "1rem 0 6px" }}>Sign in required</h2>
            <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.25rem", lineHeight: 1.6 }}>
              {pendingAction?.type === "cart"
                ? `Sign in to add "${pendingAction.product.name}" to your cart.`
                : pendingAction?.type === "buy"
                ? "Sign in to continue to checkout."
                : pendingAction?.type === "openCart"
                ? "Sign in to view your cart."
                : "Sign in to shop with your account."}
            </p>
          </div>

          {loginError && (
            <div style={{ marginBottom: "1rem" }}>
              <Callout tone="danger" icon="alert">{loginError}</Callout>
            </div>
          )}

          <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Field
              label="Email"
              icon="mail"
              type="email"
              placeholder="email@example.com"
              autoComplete="email"
              value={loginForm.email}
              onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
            />
            <Field
              label="Password"
              icon="lock"
              type="password"
              placeholder="••••••••"
              autoComplete="current-password"
              value={loginForm.password}
              onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
            />
            <Button type="submit" size="lg" full iconRight="arrowRight" disabled={loginBusy} style={{ marginTop: 4 }}>
              {loginBusy ? "Signing in…" : "Sign in & continue"}
            </Button>
            <Button variant="secondary" full onClick={closeLoginGate}>
              Cancel
            </Button>
          </form>
          <p style={{ fontSize: 13, color: T.muted, textAlign: "center", margin: "1rem 0 0" }}>
            You can browse without signing in. New here?{" "}
            <Link to={`/account?mode=register&next=${encodeURIComponent(location.pathname + location.search)}`} onClick={closeLoginGate} style={{ color: T.brand, fontWeight: 600 }}>
              Create an account
            </Link>
          </p>
        </Modal>
      )}

      {/* ── Cart drawer ── */}
      {showCart && (
        <Drawer
          onClose={() => setShowCart(false)}
          title="Your cart"
          subtitle={`${cartCount} item${cartCount === 1 ? "" : "s"}${user ? ` · ${user.name}` : ""}`}
          footer={
            cart.length > 0 && (
              <>
                <TotalRow label="Subtotal" value={money(cartTotals.subtotal)} />
                <TotalRow label="SST (6%)" value={money(cartTotals.sst)} />
                <TotalRow label="Total" value={money(cartTotals.total)} strong />
                <Button size="lg" full iconRight="arrowRight" style={{ marginTop: 12 }} onClick={() => startCheckout(cart, "cart")}>
                  Checkout · {money(cartTotals.total)}
                </Button>
                <p style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 12, color: T.muted, margin: "10px 0 0" }}>
                  <Icon name="lock" size={13} /> Test payment — no real money is taken
                </p>
              </>
            )
          }
        >
          {cart.length === 0 ? (
            <EmptyState
              icon="cart"
              title="Your cart is empty"
              text="Add rackets, shoes, bags or accessories to get started."
              action={
                <Button to="/products" variant="secondary" onClick={() => setShowCart(false)}>
                  Browse products
                </Button>
              }
            />
          ) : (
            cart.map((item) => (
              <div key={item.key} style={{ display: "flex", gap: 12, padding: "14px 0", borderBottom: `1px solid ${T.line}` }}>
                <Link
                  to={`/products/${item.sku}`}
                  onClick={() => setShowCart(false)}
                  style={{ width: 64, height: 64, borderRadius: 10, overflow: "hidden", flexShrink: 0, border: `1px solid ${T.line}` }}
                >
                  <ProductImage product={item} size="sm" />
                </Link>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{item.name}</p>
                      <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>
                        {brandName(item.brand)}
                        {item.variant && ` · ${item.variant}`} · {money(item.price)} each
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.key)}
                      aria-label={`Remove ${item.name}`}
                      className="ui-btn ui-btn-ghost"
                      style={{ border: "none", background: "transparent", color: T.muted, cursor: "pointer", padding: 4, borderRadius: 8, display: "flex", alignSelf: "flex-start" }}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 10 }}>
                    <QtyStepper value={item.qty} min={0} max={item.stock} onChange={(d) => updateQty(item.key, d)} />
                    <span style={{ fontSize: 14, fontWeight: 700, color: T.ink }}>{money(item.price * item.qty)}</span>
                  </div>
                  {item.qty >= item.stock && (
                    <p style={{ margin: "6px 0 0", fontSize: 12, color: T.warning }}>Maximum available stock ({item.stock})</p>
                  )}
                </div>
              </div>
            ))
          )}
        </Drawer>
      )}

      {/* ── Toast ── */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className="shop-toast"
          style={{
            position: "fixed",
            left: "50%",
            bottom: 24,
            transform: "translateX(-50%)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            gap: 12,
            maxWidth: "calc(100vw - 32px)",
            padding: "12px 12px 12px 16px",
            borderRadius: 14,
            background: T.ink,
            color: "#fff",
            fontSize: 14,
            boxShadow: "0 12px 32px rgba(15, 23, 42, 0.3)",
          }}
        >
          <Icon name={toast.tone === "warning" ? "alert" : "check"} size={18} style={{ color: toast.tone === "warning" ? "#FCD34D" : "#86EFAC" }} />
          <span style={{ minWidth: 0 }}>{toast.message}</span>
          <button
            type="button"
            onClick={() => {
              setToast(null);
              setShowCart(true);
            }}
            style={{
              background: "rgba(255,255,255,0.12)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              padding: "6px 10px",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            View cart
          </button>
        </div>
      )}

      <style>{SHOP_CSS}</style>
    </ShopContext.Provider>
  );
}

// A subtotal / SST / total line in the cart drawer
function TotalRow({ label, value, strong }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: strong ? "10px 0 0" : "3px 0",
        marginTop: strong ? 6 : 0,
        borderTop: strong ? `1px solid ${T.line}` : "none",
        fontSize: strong ? 16 : 14,
        fontWeight: strong ? 700 : 400,
        color: strong ? T.ink : T.muted,
      }}
    >
      <span>{label}</span>
      <span style={{ color: T.ink, fontWeight: strong ? 700 : 500 }}>{value}</span>
    </div>
  );
}

// Toast + spinner animations (inline styles can't express these)
const SHOP_CSS = `
  .shop-toast { animation: shop-toast 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.1) both; }
  @keyframes shop-toast { from { opacity: 0; transform: translate(-50%, 12px); } to { opacity: 1; transform: translate(-50%, 0); } }
  @keyframes shop-spin { to { transform: rotate(360deg); } }
`;
