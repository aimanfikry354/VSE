// Checkout as a full page (/checkout), opened by "Buy now" or the cart. Left: 1 Delivery (pick-up, or a saved
// address / one typed for this order) → "Continue to payment", where the server checks stock and fixes the
// total (POST /api/payments/intent); then 2 Payment with Stripe's Payment Element. Right: the order summary.
// Once Stripe has taken the money the server writes the order and the page shows it (step 3, Done).
// The order being checked out comes from ShopProvider (kept in sessionStorage, so a refresh keeps it).
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api } from "../api";
import { isStaff, useAuth } from "../auth/AuthContext";
import { useCatalog } from "../data/CatalogContext";
import { finalPrice } from "../data/catalog";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout, EmptyState, Field, PageHeader, Stepper, Tabs } from "../components/ui";
import { money, totalsFor, useShop } from "../shop/ShopContext";
import { ProductImage } from "../shop/ShopUI";
import StripePayment from "../payments/StripePayment";
import { startPayment } from "../payments/stripeClient";
import { paidWith } from "../payments/paymentText";
import { usePaymentsEnabled } from "../payments/usePayments";
import { loadPoints, pointsValue } from "../points/pointsApi";
import { MIN_CARD_PAYMENT, POINT_VALUE_RM, pointsForOrder, walletForOrder } from "../constants";

const STEPS = ["Delivery", "Payment", "Done"];

export default function CheckoutPage() {
  const { user, status } = useAuth();
  const { checkout } = useShop();

  if (status === "checking") return <p style={{ maxWidth: 1100, margin: "3rem auto", padding: "0 1.5rem", color: T.muted }}>Loading…</p>;
  if (!user) return <Navigate to="/account?next=/checkout" replace />;
  if (isStaff(user)) return <Navigate to="/admin" replace />;

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1.5rem 3rem" }}>
      {checkout ? (
        <CheckoutFlow key={checkout.id} checkout={checkout} />
      ) : (
        <>
          <PageHeader eyebrow="Checkout" title="Nothing to check out" />
          <div style={cardStyle}>
            <EmptyState
              icon="cart"
              title="Your checkout is empty"
              text="Add something to your cart, or press Buy now on a product."
              action={<Button to="/products">Browse products</Button>}
            />
          </div>
        </>
      )}
      <style>{CHECKOUT_CSS}</style>
    </div>
  );
}

function CheckoutFlow({ checkout }) {
  const { user, token } = useAuth();
  const { products } = useCatalog();
  const { cart, openCart, finishCheckout } = useShop();
  const paymentsOff = usePaymentsEnabled() === false;
  const [intent, setIntent] = useState(null); // set once the order is checked: step 2
  const [paidItems, setPaidItems] = useState(null); // the lines the payment is for (fixed at step 2)

  // From the cart: follow edits made with "Edit cart" until paying (after a refresh the cart is empty, so
  // the saved lines are used). Prices from the live catalogue; the server re-prices them anyway.
  const lines = paidItems ?? (checkout.source === "cart" && cart.length ? cart : checkout.items);
  const items = lines.map((i) => {
    const p = products.find((x) => x.sku === i.sku);
    return p ? { ...i, price: finalPrice(p) } : i;
  });
  const totals = totalsFor(items);
  // "Use my points": the same calculation the server makes (points off before SST, see pointsForOrder)
  const [balance, setBalance] = useState(0);
  const [usePoints, setUsePoints] = useState(false);
  const withPoints = usePoints && balance > 0 ? pointsForOrder(totals.subtotal, balance) : null;
  const finalTotal = withPoints ? withPoints.total : totals.total;
  // "Use my wallet": pays what it can of the total after points (all of it, or leaves at least MIN_CARD_PAYMENT for the card)
  const [walletBalance, setWalletBalance] = useState(0);
  const [useWallet, setUseWallet] = useState(false);
  const withWallet = useWallet && walletBalance > 0 ? walletForOrder(finalTotal, walletBalance) : 0;
  const cardTotal = Math.round((finalTotal - withWallet) * 100) / 100;
  const freeOrder = cardTotal === 0;
  const count = items.reduce((s, i) => s + i.qty, 0);

  const [form, setForm] = useState({ delivery: "Delivery", address: user.address || "", addressId: "other" }); // addressId: a saved one, or "other"
  const [addresses, setAddresses] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const order = checkout.placedOrder ?? null; // step 3

  // Offer the saved addresses and start on the default one (unless they've typed one meanwhile)
  useEffect(() => {
    let live = true;
    api
      .get("/addresses", { token })
      .then(({ addresses: list }) => {
        if (!live) return;
        setAddresses(list);
        const def = list.find((a) => a.isDefault);
        if (def) setForm((f) => (f.addressId === "other" && f.address === (user.address || "") ? { ...f, addressId: def.id, address: def.full } : f));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [token, user.address]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [intent, order]);

  useEffect(() => {
    let live = true;
    loadPoints(token)
      .then((p) => live && setBalance(p.points))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [token]);

  useEffect(() => {
    let live = true;
    api
      .get("/wallet", { token })
      .then((w) => live && setWalletBalance(w.balance))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [token]);

  // Step 1 → 2: the server checks stock and the address, fixes the total and starts the Stripe payment
  async function continueToPayment() {
    setError("");
    // Quick check here; the server validates everything again
    if (form.delivery === "Delivery" && !form.address.trim()) return setError("Please enter your delivery address.");
    setBusy(true);
    try {
      setPaidItems(items);
      const started = await startPayment(
        {
          purpose: "order",
          items: items.map((i) => ({ sku: i.sku, variant: i.variant ?? "Standard", qty: i.qty })),
          delivery: form.delivery,
          address: form.address,
          usePoints: Boolean(withPoints),
          useWallet: Boolean(withWallet),
        },
        token
      );
      // Points paid for everything: the order is already placed
      if (started.completed) return finishCheckout(started.completed.order);
      setIntent(started);
    } catch (err) {
      setPaidItems(null);
      setError(err.status === 401 ? "Your session has expired. Please sign in again." : err.message);
    }
    setBusy(false);
  }

  function backToDelivery() {
    setIntent(null);
    setPaidItems(null);
  }

  const step = order ? 3 : intent ? 2 : 1;

  if (order) return <OrderPlaced order={order} />;
  if (items.length === 0) {
    return (
      <div style={cardStyle}>
        <EmptyState icon="cart" title="Your cart is empty" text="Add something to your cart to check out." action={<Button to="/products">Browse products</Button>} />
      </div>
    );
  }

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: "1.25rem" }}>
        <div>
          <p style={{ ...eyebrowStyle, color: T.brand }}>Checkout</p>
          <h1 style={{ fontSize: 30, fontWeight: 700, color: T.ink, margin: "6px 0 0", letterSpacing: "-0.02em" }}>Complete your order</h1>
        </div>
        <Link to={checkout.source === "cart" ? "/products" : `/products/${items[0]?.sku ?? ""}`} style={{ fontSize: 14, fontWeight: 600, color: T.brand, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Icon name="arrowLeft" size={16} /> Continue shopping
        </Link>
      </div>
      <div style={{ ...cardStyle, padding: "1rem 1.25rem", marginBottom: "1.5rem" }}>
        <Stepper steps={STEPS} current={step - 1} />
      </div>

      <div className="co-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.45fr) minmax(0, 1fr)", gap: "1.5rem", alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", minWidth: 0 }}>
          {paymentsOff && (
            <Callout tone="warning" icon="alert" title="Payments are offline">
              Online payment isn&apos;t set up yet, so orders can&apos;t be paid right now. Please try again later or contact the shop.
            </Callout>
          )}

          {/* 1 · Delivery */}
          <section style={{ ...cardStyle, padding: "1.5rem" }}>
            <StepTitle n={1} title="Delivery" done={step > 1} action={step > 1 && <Button size="sm" variant="ghost" icon="pencil" onClick={backToDelivery}>Change</Button>} />
            {step > 1 ? (
              <p style={{ display: "flex", alignItems: "flex-start", gap: 10, margin: "12px 0 0", fontSize: 14, color: T.text, lineHeight: 1.5 }}>
                <Icon name={form.delivery === "Pickup" ? "pin" : "package"} size={18} style={{ color: T.brand, flexShrink: 0, marginTop: 1 }} />
                {form.delivery === "Pickup" ? "Collect from VSE Sport Centre, Parit Raja" : `Deliver to ${form.address}`}
              </p>
            ) : (
              <DeliveryForm
                form={form}
                setForm={setForm}
                addresses={addresses}
                error={error}
                busy={busy}
                disabled={paymentsOff && !freeOrder}
                freeOrder={freeOrder}
                onContinue={continueToPayment}
              />
            )}
          </section>

          {/* 2 · Payment */}
          <section style={{ ...cardStyle, padding: "1.5rem", opacity: step < 2 ? 0.7 : 1 }}>
            <StepTitle n={2} title="Payment" />
            {intent ? (
              <div style={{ marginTop: 14 }}>
                <StripePayment intent={intent} onPaid={(result) => finishCheckout(result.order)} onBack={backToDelivery} backLabel="Back to delivery" />
              </div>
            ) : (
              <p style={{ margin: "10px 0 0", fontSize: 14, color: T.muted }}>Card or FPX online banking, handled securely by Stripe. Choose how you get your order first.</p>
            )}
          </section>
        </div>

        {/* Summary */}
        <aside className="co-summary" style={{ ...cardStyle, padding: "1.5rem", position: "sticky", top: 84 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <p style={{ ...eyebrowStyle, margin: 0 }}>
              Your order · {count} item{count === 1 ? "" : "s"}
            </p>
            {checkout.source === "cart" && step === 1 && (
              <button type="button" onClick={openCart} style={linkButton}>
                Edit cart
              </button>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {items.map((i) => (
              <div key={i.key} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ position: "relative", width: 52, height: 52, borderRadius: 10, overflow: "hidden", flexShrink: 0, border: `1px solid ${T.line}` }}>
                  <ProductImage product={i} size="sm" />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{i.name}</p>
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>
                    {i.variant && `${i.variant} · `}
                    {i.qty} × {money(i.price)}
                  </p>
                </div>
                <span style={{ fontSize: 14, fontWeight: 600, color: T.ink }}>{money(i.price * i.qty)}</span>
              </div>
            ))}
          </div>
          <div style={{ borderTop: `1px dashed ${T.lineStrong}`, marginTop: 16, paddingTop: 10 }}>
            <TotalRow label="Subtotal" value={money(totals.subtotal)} />
            {withPoints && <TotalRow label={`Points (${withPoints.pointsUsed})`} value={`−${money(withPoints.discount)}`} />}
            <TotalRow label="SST (6%)" value={money(withPoints ? withPoints.sst : totals.sst)} />
            {withWallet > 0 && <TotalRow label="Total" value={money(finalTotal)} />}
            {withWallet > 0 && <TotalRow label="Wallet" value={`−${money(withWallet)}`} />}
            <TotalRow label={withWallet > 0 ? "To pay by card" : "Total"} value={money(intent ? Number(intent.amount) : cardTotal)} strong />
          </div>

          {/* Points: 1 point = RM 0.10, off the price before SST */}
          <div style={{ marginTop: 14 }}>
            {balance > 0 ? (
              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 12,
                  border: `1.5px solid ${usePoints ? T.brand : T.line}`,
                  background: usePoints ? T.brandSoft : T.surface,
                  cursor: step === 1 ? "pointer" : "default",
                  opacity: step === 1 || usePoints ? 1 : 0.6,
                }}
              >
                <input
                  type="checkbox"
                  checked={usePoints}
                  disabled={step !== 1}
                  onChange={(e) => setUsePoints(e.target.checked)}
                  style={{ width: 17, height: 17, marginTop: 1, accentColor: T.brand }}
                />
                <span style={{ fontSize: 13, color: T.text, lineHeight: 1.5 }}>
                  <strong style={{ color: T.ink }}>Use my points</strong> · you have {balance} ({pointsValue(balance)})
                  {withPoints && (
                    <span style={{ display: "block", color: T.muted }}>
                      {withPoints.total === 0
                        ? `${withPoints.pointsUsed} points pay for the whole order: no card needed.`
                        : withPoints.pointsUsed < balance
                          ? `Using ${withPoints.pointsUsed}: at least ${money(MIN_CARD_PAYMENT)} is left for the card.`
                          : `Saves ${money(withPoints.discount)}.`}
                    </span>
                  )}
                </span>
              </label>
            ) : (
              <p style={{ display: "flex", alignItems: "center", gap: 6, margin: 0, fontSize: 12, color: T.muted }}>
                <Icon name="gift" size={14} /> Earn points by reviewing your orders and visiting daily. 1 point = {money(POINT_VALUE_RM)} off.
              </p>
            )}
          </div>
          {walletBalance > 0 && (
            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                marginTop: 10,
                padding: "10px 12px",
                borderRadius: 12,
                border: `1.5px solid ${useWallet ? T.brand : T.line}`,
                background: useWallet ? T.brandSoft : T.surface,
                cursor: step === 1 ? "pointer" : "default",
                opacity: step === 1 || useWallet ? 1 : 0.6,
              }}
            >
              <input type="checkbox" checked={useWallet} disabled={step !== 1} onChange={(e) => setUseWallet(e.target.checked)} style={{ width: 17, height: 17, marginTop: 1, accentColor: T.brand }} />
              <span style={{ fontSize: 13, color: T.text, lineHeight: 1.5 }}>
                <strong style={{ color: T.ink }}>Use my wallet</strong> · you have {money(walletBalance)}
                {withWallet > 0 && (
                  <span style={{ display: "block", color: T.muted }}>
                    {freeOrder ? `${money(withWallet)} pays for the whole order: no card needed.` : `Using ${money(withWallet)}: at least ${money(MIN_CARD_PAYMENT)} is left for the card.`}
                  </span>
                )}
              </span>
            </label>
          )}
          <p style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.muted, margin: "14px 0 0" }}>
            <Icon name="lock" size={14} /> Secure payment by Stripe · we never see your card number
          </p>
        </aside>
      </div>
    </>
  );
}

function DeliveryForm({ form, setForm, addresses, error, busy, disabled, freeOrder, onContinue }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 14 }}>
      {error && <Callout tone="danger" icon="alert">{error}</Callout>}
      <Tabs
        full
        tabs={[
          { id: "Delivery", label: "Delivery", icon: "package" },
          { id: "Pickup", label: "Pick up in store", icon: "pin" },
        ]}
        active={form.delivery}
        onChange={(delivery) => setForm({ ...form, delivery })}
      />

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
              hint={
                <>
                  Deliver here often?{" "}
                  <Link to="/profile" style={{ color: T.brand, fontWeight: 600 }}>
                    Save it in your account
                  </Link>
                </>
              }
            />
          )}
        </div>
      ) : (
        <Callout icon="pin">Collect from VSE Sport Centre, Parit Raja. We&apos;ll have it ready once it&apos;s packed.</Callout>
      )}

      <Button size="lg" full onClick={onContinue} disabled={busy || disabled} iconRight={busy ? undefined : "arrowRight"}>
        {busy ? "Checking your order…" : freeOrder ? "Place order (no card needed)" : "Continue to payment"}
      </Button>
    </div>
  );
}

// Step 3: the order as saved by the server (its totals, not the browser's)
function OrderPlaced({ order }) {
  const count = order.items.reduce((s, i) => s + i.qty, 0);
  return (
    <div style={{ maxWidth: 560, margin: "1rem auto 0" }}>
      <div style={{ ...cardStyle, padding: "2rem 1.75rem", textAlign: "center" }}>
        <div
          className="ui-pop"
          style={{ width: 64, height: 64, borderRadius: "50%", background: T.successSoft, color: T.success, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1rem" }}
        >
          <Icon name="check" size={32} strokeWidth={2.5} />
        </div>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: T.ink, margin: "0 0 6px" }}>Order placed</h1>
        <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.5rem" }}>
          Thank you! You can follow its status in <strong style={{ color: T.text }}>My account → Orders</strong>.
        </p>
        <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, padding: "0.5rem 1rem", textAlign: "left", marginBottom: "1.25rem" }}>
          <SummaryLine label="Order number">
            <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontWeight: 700, color: T.brand }}>{order.id}</span>
          </SummaryLine>
          <SummaryLine label="Items">{count === 1 ? order.items[0].name : `${count} items`}</SummaryLine>
          <SummaryLine label="Amount paid">
            <strong style={{ color: T.ink }}>{money(Number(order.total))}</strong> · {paidWith(order)}
          </SummaryLine>
          <SummaryLine label={order.delivery === "Pickup" ? "Collect from" : "Deliver to"} last>
            {order.address}
          </SummaryLine>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button variant="secondary" to="/profile?tab=orders" style={{ flex: 1 }}>
            View my orders
          </Button>
          <Button to="/products" style={{ flex: 1 }}>
            Continue shopping
          </Button>
        </div>
      </div>
    </div>
  );
}

function StepTitle({ n, title, done, action }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span
        style={{
          width: 26,
          height: 26,
          borderRadius: "50%",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 13,
          fontWeight: 700,
          background: done ? T.brand : T.brandSoft,
          color: done ? "#fff" : T.brand,
          flexShrink: 0,
        }}
      >
        {done ? <Icon name="check" size={14} strokeWidth={3} /> : n}
      </span>
      <h2 style={{ fontSize: 17, fontWeight: 700, color: T.ink, margin: 0, flex: 1 }}>{title}</h2>
      {action}
    </div>
  );
}

function TotalRow({ label, value, strong }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: strong ? "10px 0 0" : "4px 0",
        marginTop: strong ? 6 : 0,
        borderTop: strong ? `1px solid ${T.line}` : "none",
        fontSize: strong ? 17 : 14,
        fontWeight: strong ? 700 : 400,
        color: strong ? T.ink : T.muted,
      }}
    >
      <span>{label}</span>
      <span style={{ color: T.ink, fontWeight: strong ? 700 : 500 }}>{value}</span>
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

// One saved address (or "Another address") in the "Deliver to" list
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

const linkButton = { padding: 0, border: "none", background: "none", color: T.brand, fontSize: 13, fontWeight: 600, cursor: "pointer" };

// Phones: one column with the order summary first
const CHECKOUT_CSS = `
  @media (max-width: 860px) {
    .co-grid { grid-template-columns: 1fr !important; }
    .co-summary { position: static !important; order: -1; }
  }
`;
