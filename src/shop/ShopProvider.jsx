// Shop state shared across pages: cart (per product option), checkout and toast. Sign-in comes from
// AuthProvider; only customer accounts can shop. Orders are saved through POST /api/orders (the server
// re-checks prices and stock and takes a simulated card payment).
// Also renders the shop overlays (cart drawer, sign-in modal, checkout modal, toast) once for the whole app.
// App.jsx remounts this provider when the signed-in account changes, so each account gets its own cart.
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import { useCatalog } from "../data/CatalogContext";
import { T } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout, Drawer, EmptyState, Field, IconBadge, Modal, Tabs } from "../components/ui";
import { brandName, finalPrice, hasOptions } from "../data/catalog";
import { ShopContext, cartKey, money } from "./ShopContext";
import { ProductImage, QtyStepper, ShopStyles } from "./ShopUI";

const SST_RATE = 0.06;

// addressId: the saved address picked for delivery ("other" = typed in here)
const EMPTY_PAYMENT = { delivery: "Delivery", address: "", addressId: "other", cardNumber: "", expiry: "", cvv: "", cardName: "" };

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

function totalsFor(items) {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const sst = subtotal * SST_RATE;
  return { subtotal, sst, total: subtotal + sst };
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
  const { user, token, login } = useAuth();
  const { reload: reloadCatalog, products: catalogProducts } = useCatalog();
  const catalogProduct = (sku) => catalogProducts.find((p) => p.sku === sku);
  const location = useLocation();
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

  // Checkout (shared by "Buy now" and the cart): { items, source: "buy" | "cart" }
  const [checkout, setCheckout] = useState(null);
  const [paymentForm, setPaymentForm] = useState(EMPTY_PAYMENT);
  const [savedAddresses, setSavedAddresses] = useState([]); // the customer's address book, offered at checkout
  const [paymentError, setPaymentError] = useState("");
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);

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
    setCheckout({ items, source });
    setPaymentForm({ ...EMPTY_PAYMENT, address: user?.address || "", cardName: user?.name || "" });
    // Offer the saved addresses and start on the default one (unless they have typed one meanwhile)
    api
      .get("/addresses", { token })
      .then(({ addresses }) => {
        setSavedAddresses(addresses);
        const def = addresses.find((a) => a.isDefault);
        if (def) setPaymentForm((f) => (f.addressId === "other" && f.address === (user?.address || "") ? { ...f, addressId: def.id, address: def.full } : f));
      })
      .catch(() => setSavedAddresses([]));
    setPaymentError("");
    setPaymentSuccess(false);
    setPlacedOrder(null);
  }

  function closeCheckout() {
    if (paymentProcessing) return;
    setCheckout(null);
    setPaymentSuccess(false);
  }

  async function handlePay() {
    setPaymentError("");

    // Quick checks here; the server validates everything again
    if (paymentForm.delivery === "Delivery" && !paymentForm.address.trim()) {
      setPaymentError("Please enter your delivery address.");
      return;
    }
    if (!paymentForm.cardName.trim()) {
      setPaymentError("Please enter the card holder name.");
      return;
    }
    if (paymentForm.cardNumber.replace(/\s/g, "").length !== 16) {
      setPaymentError("Please enter a valid 16-digit card number.");
      return;
    }
    if (!/^\d{2}\/\d{2}$/.test(paymentForm.expiry)) {
      setPaymentError("Please enter a valid expiry date (MM/YY).");
      return;
    }
    if (paymentForm.cvv.length < 3) {
      setPaymentError("Please enter a valid CVV.");
      return;
    }

    const fromCart = checkout.source === "cart";
    setPaymentProcessing(true);
    try {
      const { order } = await api.post(
        "/orders",
        {
          items: checkout.items.map((i) => ({ sku: i.sku, variant: i.variant ?? "Standard", qty: i.qty })),
          delivery: paymentForm.delivery,
          address: paymentForm.address,
          payment: { cardName: paymentForm.cardName, cardNumber: paymentForm.cardNumber, expiry: paymentForm.expiry, cvv: paymentForm.cvv },
        },
        { token }
      );
      setPlacedOrder(order);
      setPaymentSuccess(true);
      if (fromCart) setCart([]);
      reloadCatalog(); // stock has changed
    } catch (err) {
      setPaymentError(err.status === 401 ? "Your session has expired. Please sign in again." : err.message);
    }
    setPaymentProcessing(false);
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

      {/* ── Checkout (Buy now or cart) ── */}
      {checkout && (
        <Modal onClose={closeCheckout} maxWidth={520}>
          {paymentSuccess ? (
            <CheckoutSuccess order={placedOrder} onDone={closeCheckout} />
          ) : (
            <CheckoutForm
              items={checkout.items}
              form={paymentForm}
              setForm={setPaymentForm}
              addresses={savedAddresses}
              error={paymentError}
              processing={paymentProcessing}
              onPay={handlePay}
              onCancel={closeCheckout}
            />
          )}
        </Modal>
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

// ===================================================================
// Checkout pieces
// ===================================================================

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

function OrderItems({ items }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {items.map((i) => (
        <div key={i.key} style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 40, height: 40, borderRadius: 8, overflow: "hidden", flexShrink: 0, border: `1px solid ${T.line}` }}>
            <ProductImage product={i} size="sm" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: T.ink }}>{i.name}</p>
            <p style={{ margin: 0, fontSize: 12, color: T.muted }}>
              {i.variant && `${i.variant} · `}
              {i.qty} × {money(i.price)}
            </p>
          </div>
          <span style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>{money(i.price * i.qty)}</span>
        </div>
      ))}
    </div>
  );
}

function CheckoutForm({ items, form, setForm, addresses, error, processing, onPay, onCancel }) {
  const totals = totalsFor(items);
  return (
    <>
      <h2 style={{ fontSize: 20, fontWeight: 700, color: T.ink, margin: "0 0 4px" }}>Checkout</h2>
      <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.25rem" }}>Complete your purchase securely.</p>

      {/* Order summary */}
      <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, padding: "1rem", marginBottom: "1.25rem" }}>
        <OrderItems items={items} />
        <div style={{ borderTop: `1px dashed ${T.lineStrong}`, marginTop: 12, paddingTop: 8 }}>
          <TotalRow label="Subtotal" value={money(totals.subtotal)} />
          <TotalRow label="SST (6%)" value={money(totals.sst)} />
          <TotalRow label="Total" value={money(totals.total)} strong />
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="danger" icon="alert">{error}</Callout>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div>
          <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: T.ink, marginBottom: 8 }}>How do you want to get it?</span>
          <Tabs
            full
            tabs={[
              { id: "Delivery", label: "Delivery", icon: "package" },
              { id: "Pickup", label: "Pick up in store", icon: "pin" },
            ]}
            active={form.delivery}
            onChange={(delivery) => setForm({ ...form, delivery })}
          />
        </div>

        {form.delivery === "Delivery" ? (
          <div>
            {addresses.length > 0 && (
              <div role="radiogroup" aria-label="Deliver to" style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: form.addressId === "other" ? 12 : 0 }}>
                <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: T.ink }}>Deliver to *</span>
                {addresses.map((a) => (
                  <AddressChoice key={a.id} selected={form.addressId === a.id} onSelect={() => setForm({ ...form, addressId: a.id, address: a.full })}>
                    <strong style={{ color: T.ink }}>{a.label}</strong>
                    {a.isDefault && <span style={{ fontSize: 12, color: T.muted }}> · Default</span>}
                    <span style={{ display: "block", fontSize: 13, color: T.muted, marginTop: 2, lineHeight: 1.45 }}>{a.full}</span>
                  </AddressChoice>
                ))}
                <AddressChoice selected={form.addressId === "other"} onSelect={() => setForm({ ...form, addressId: "other", address: "" })}>
                  <strong style={{ color: T.ink }}>Another address</strong>
                  <span style={{ display: "block", fontSize: 13, color: T.muted, marginTop: 2 }}>Type it in for this order only</span>
                </AddressChoice>
              </div>
            )}
            {form.addressId === "other" && (
              <Field
                multiline
                label={addresses.length > 0 ? "Address for this order *" : "Delivery address *"}
                rows={2}
                placeholder="House number, street, area, postcode, city, state"
                autoComplete="street-address"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                hint="Deliver here often? Save it under My account → Account details → Delivery addresses."
              />
            )}
          </div>
        ) : (
          <Callout icon="pin">Collect from VSE Sport Centre, Parit Raja. We'll have it ready once it's packed.</Callout>
        )}

        <Callout tone="info" icon="info" title="Test payment">
          This shop uses a simulated payment: no real money is taken and your card number is never stored (only its last 4 digits).
          Test card: 4242 4242 4242 4242, any future expiry date, any CVV.
        </Callout>

        <Field
          label="Card holder name *"
          icon="user"
          placeholder="Name on card"
          autoComplete="cc-name"
          value={form.cardName}
          onChange={(e) => setForm({ ...form, cardName: e.target.value })}
        />
        <Field
          label="Card number *"
          icon="card"
          placeholder="1234 5678 9012 3456"
          inputMode="numeric"
          autoComplete="cc-number"
          maxLength={19}
          value={form.cardNumber}
          onChange={(e) => {
            // Auto-format with spaces every 4 digits
            const val = e.target.value.replace(/\D/g, "").slice(0, 16);
            const formatted = val.replace(/(.{4})/g, "$1 ").trim();
            setForm({ ...form, cardNumber: formatted });
          }}
          inputStyle={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", letterSpacing: "0.05em" }}
        />
        <div style={{ display: "flex", gap: 12 }}>
          <Field
            label="Expiry date *"
            placeholder="MM/YY"
            inputMode="numeric"
            autoComplete="cc-exp"
            maxLength={5}
            value={form.expiry}
            onChange={(e) => {
              let val = e.target.value.replace(/\D/g, "").slice(0, 4);
              if (val.length >= 3) val = val.slice(0, 2) + "/" + val.slice(2);
              setForm({ ...form, expiry: val });
            }}
            style={{ flex: 1 }}
          />
          <Field
            label="CVV *"
            type="password"
            placeholder="•••"
            inputMode="numeric"
            autoComplete="cc-csc"
            maxLength={3}
            value={form.cvv}
            onChange={(e) => setForm({ ...form, cvv: e.target.value.replace(/\D/g, "").slice(0, 3) })}
            style={{ flex: 1 }}
          />
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: "1.5rem" }}>
        <Button size="lg" full onClick={onPay} disabled={processing}>
          {processing ? (
            <>
              <Icon name="refresh" size={18} style={{ animation: "shop-spin 0.9s linear infinite" }} />
              Processing...
            </>
          ) : (
            <>
              <Icon name="lock" size={17} />
              Pay {money(totals.total)}
            </>
          )}
        </Button>
        <Button variant="secondary" full onClick={onCancel} disabled={processing}>
          Cancel
        </Button>
      </div>
    </>
  );
}

// Shows the order as saved by the server (its totals, not the browser's)
// One saved address (or "Another address") in the checkout's "Deliver to" list
function AddressChoice({ selected, onSelect, children }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        width: "100%",
        textAlign: "left",
        padding: "10px 12px",
        borderRadius: 12,
        border: `1.5px solid ${selected ? T.brand : T.line}`,
        background: selected ? T.brandSoft : T.surface,
        font: "inherit",
        fontSize: 14,
        cursor: "pointer",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 16,
          height: 16,
          marginTop: 2,
          borderRadius: "50%",
          flexShrink: 0,
          border: `1.5px solid ${selected ? T.brand : T.lineStrong}`,
          boxShadow: selected ? `inset 0 0 0 3px ${T.surface}` : "none",
          background: selected ? T.brand : T.surface,
        }}
      />
      <span style={{ minWidth: 0 }}>{children}</span>
    </button>
  );
}

function CheckoutSuccess({ order, onDone }) {
  const count = order.items.reduce((s, i) => s + i.qty, 0);
  return (
    <div style={{ textAlign: "center" }}>
      <div
        className="ui-pop"
        style={{
          width: 64,
          height: 64,
          borderRadius: "50%",
          background: T.successSoft,
          color: T.success,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          margin: "0.5rem auto 1rem",
        }}
      >
        <Icon name="check" size={32} strokeWidth={2.5} />
      </div>
      <h2 style={{ fontSize: 22, fontWeight: 700, color: T.ink, margin: "0 0 6px" }}>Order placed</h2>
      <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.5rem" }}>
        Thank you! You can follow its status in <strong style={{ color: T.text }}>My account → Orders</strong>.
      </p>

      <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, padding: "1rem", textAlign: "left", marginBottom: "1.25rem" }}>
        <SummaryLine label="Order number">
          <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontWeight: 700, color: T.brand }}>{order.id}</span>
        </SummaryLine>
        <SummaryLine label="Items">{count === 1 ? order.items[0].name : `${count} items`}</SummaryLine>
        <SummaryLine label="Amount paid">
          <strong style={{ color: T.ink }}>{money(order.total)}</strong> (test payment, card ending {order.cardLast4})
        </SummaryLine>
        <SummaryLine label={order.delivery === "Pickup" ? "Collect from" : "Deliver to"} last>
          {order.address}
        </SummaryLine>
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        <Button variant="secondary" to="/profile?tab=orders" onClick={onDone} style={{ flex: 1 }}>
          View my orders
        </Button>
        <Button onClick={onDone} style={{ flex: 1 }}>
          Continue shopping
        </Button>
      </div>
    </div>
  );
}

function SummaryLine({ label, last, children }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: last ? "none" : `1px solid ${T.line}`, fontSize: 13 }}>
      <span style={{ color: T.muted, flexShrink: 0 }}>{label}</span>
      <span style={{ color: T.text, textAlign: "right", wordBreak: "break-word" }}>{children}</span>
    </div>
  );
}

// Toast + spinner animations (inline styles can't express these)
const SHOP_CSS = `
  .shop-toast { animation: shop-toast 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.1) both; }
  @keyframes shop-toast { from { opacity: 0; transform: translate(-50%, 12px); } to { opacity: 1; transform: translate(-50%, 0); } }
  @keyframes shop-spin { to { transform: rotate(360deg); } }
`;
