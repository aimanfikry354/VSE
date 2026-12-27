// Admin area for shop staff. There's no separate admin login: staff sign in on /account like
// customers, and the account's role decides what they see here:
//   Boss ("Boss section") — overview, sales report, complaints, activity log, my account (incl. the
//                      shared staff account's password). "Do staff work" switches the boss to the staff menu in
//                      the same session, so they can help in the shop without signing out. Staff can't switch up.
//   Worker ("Staff") — today, orders, inventory, products, prices, service bookings. Day-to-day
//                      shop work, without sales figures (the API leaves prices and totals out of their order list).
// Everything comes from MySQL through the API (complaints, bookings and supplier POs are connected in steps 2–3).
import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { T, cardStyle } from "../theme";
import Icon from "../components/Icon";
import { Avatar, Button, Callout } from "../components/ui";
import { callName, isStaff, useAuth } from "../auth/AuthContext";
import { useCatalog } from "../data/CatalogContext";
import { useAdminStore } from "../admin/useAdminStore";
import { TODAY } from "../admin/adminData";
import { RoleBadge } from "../admin/AdminUI";
import { ActivitySection, OverviewSection, SalesSection } from "../admin/BossSections";
import { ComplaintsSection } from "../admin/ComplaintsSection";
import { ReviewsSection } from "../admin/ReviewsSection";
import { TasksSection } from "../admin/WorkerSections";
import { BookingsSection } from "../admin/BookingsSection";
import { ProductsSection } from "../admin/ProductsSection";
import { OrdersSection } from "../admin/SharedSections";
import { MyAccountSection } from "../admin/StaffSection";
import { WithdrawalsSection } from "../admin/WithdrawalsSection";
import { fmtDateTime } from "../admin/format";
import { usePaymentsEnabled } from "../payments/usePayments";
import SignOutDialog from "../components/SignOutDialog";

const NAV = {
  boss: [
    { id: "overview", label: "Overview", icon: "grid" },
    { id: "sales", label: "Sales report", icon: "wallet" },
    { id: "complaints", label: "Complaints", icon: "message" },
    { id: "withdrawals", label: "Withdrawals", icon: "wallet" },
    { id: "activity", label: "Activity log", icon: "clock" },
    { id: "account", label: "My account", icon: "lock" },
  ],
  // The boss helping out: the staff menu, without My account
  bossAsStaff: [
    { id: "tasks", label: "Today", icon: "check" },
    { id: "orders", label: "Orders", icon: "package" },
    { id: "products", label: "Products & stock", icon: "bag" },
    { id: "bookings", label: "Service bookings", icon: "calendar" },
    { id: "reviews", label: "Reviews", icon: "star" },
    { id: "complaints", label: "Complaints", icon: "message" },
  ],
  worker: [
    { id: "tasks", label: "Today", icon: "check" },
    { id: "orders", label: "Orders", icon: "package" },
    { id: "products", label: "Products & stock", icon: "bag" },
    { id: "bookings", label: "Service bookings", icon: "calendar" },
    { id: "reviews", label: "Reviews", icon: "star" },
    { id: "complaints", label: "Complaints", icon: "message" },
    { id: "account", label: "My account", icon: "lock" },
  ],
};

export default function AdminPage() {
  const { user, token, status, logout, setUser } = useAuth();

  if (status === "checking") return <p style={{ maxWidth: 1100, margin: "3rem auto", padding: "0 1.5rem", color: T.muted }}>Loading…</p>;
  if (!user) return <Navigate to="/account?next=/admin" replace />;
  if (!isStaff(user)) return <Navigate to="/" replace />; // customers have no business here
  return <AdminDashboard key={user.id} user={user} token={token} logout={logout} setUser={setUser} />;
}

function AdminDashboard({ user, token, logout, setUser }) {
  const isBoss = user.role === "boss";
  const [staffMode, setStaffMode] = useState(false); // boss only: working from the staff menu
  const [section, setSection] = useState(NAV[user.role][0].id);
  const catalog = useCatalog();
  const paymentsEnabled = usePaymentsEnabled();
  const navigate = useNavigate();
  const store = useAdminStore(user, { token, onCatalogChange: catalog.reload });

  const nav = isBoss && staffMode ? NAV.bossAsStaff : NAV[user.role];
  const active = nav.some((n) => n.id === section) ? section : nav[0].id;

  // A link to a section of the other menu (e.g. a low-stock notification) switches the boss over
  function go(id) {
    if (isBoss && !nav.some((n) => n.id === id)) {
      const other = staffMode ? NAV.boss : NAV.bossAsStaff;
      if (other.some((n) => n.id === id)) {
        setStaffMode(!staffMode);
        setSection(id);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
    }
    setSection(nav.some((n) => n.id === id) ? id : nav[0].id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function switchMode() {
    const next = !staffMode;
    setStaffMode(next);
    setSection((next ? NAV.bossAsStaff : NAV.boss)[0].id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Sign out asks first (SignOutDialog); "Sign in again" after a loading error doesn't
  const [askSignOut, setAskSignOut] = useState(false);
  function confirmSignOut() {
    setAskSignOut(false);
    logout();
    navigate("/account");
  }

  // Sidebar counters
  const bossView = isBoss && !staffMode;
  const counts = {
    withdrawals: store.withdrawals.filter((w) => w.status === "Pending").length,
    reviews: bossView ? 0 : store.reviews.filter((r) => !r.reply).length,
    complaints: bossView
      ? store.complaints.filter((c) => c.status === "Open" && (!c.shared || c.staffResponse)).length
      : store.complaints.filter((c) => c.shared && c.status === "Open" && !c.staffResponse).length,
    orders: !isBoss || staffMode ? store.orders.filter((o) => ["Paid", "Packed"].includes(o.status)).length : 0,
    bookings: !isBoss || staffMode ? store.bookings.filter((b) => b.status === "Awaiting review" || (b.status === "Booked" && b.slot?.toDateString() === TODAY.toDateString())).length : 0,
  };

  const props = { store, user, go };
  const content = {
    overview: <OverviewSection {...props} />,
    sales: <SalesSection {...props} />,
    orders: <OrdersSection {...props} />,
    complaints: <ComplaintsSection {...props} mode={bossView ? "boss" : "staff"} />,
    reviews: <ReviewsSection {...props} />,
    products: <ProductsSection {...props} />,
    activity: <ActivitySection {...props} />,
    withdrawals: <WithdrawalsSection {...props} />,
    account: <MyAccountSection user={user} token={token} store={store} setUser={setUser} />,
    tasks: <TasksSection {...props} />,
    bookings: <BookingsSection {...props} />,
  }[active];

  return (
    <div style={{ maxWidth: 1320, margin: "0 auto", padding: "1.5rem 1.5rem 3rem" }}>
      <div className="mgr-shell" style={{ display: "grid", gridTemplateColumns: "240px minmax(0, 1fr)", gap: "1.5rem", alignItems: "start" }}>
        {/* ── Sidebar ── */}
        <aside className="mgr-sidebar" style={{ ...cardStyle, padding: "1rem", position: "sticky", top: 84 }}>
          <div className="mgr-sidebar-extra" style={{ display: "flex", alignItems: "center", gap: 10, padding: "0.25rem 0.25rem 1rem", borderBottom: `1px solid ${T.line}`, marginBottom: "0.75rem" }}>
            <Avatar user={user} size={38} color={user.role === "boss" ? T.brand : T.chart} />
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{user.name}</p>
              <div style={{ marginTop: 3 }}>
                <RoleBadge role={staffMode ? "worker" : user.role} />
              </div>
              {staffMode && <p style={{ margin: "4px 0 0", fontSize: 12, color: T.muted }}>Doing staff work</p>}
            </div>
          </div>

          <nav className="mgr-nav" aria-label="Admin sections" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {nav.map((n) => {
              const selected = n.id === active;
              const count = counts[n.id];
              return (
                <button
                  key={n.id}
                  type="button"
                  className="mgr-nav-item"
                  aria-current={selected ? "page" : undefined}
                  onClick={() => go(n.id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "9px 10px",
                    borderRadius: 10,
                    border: "none",
                    background: selected ? T.brandSoft : "transparent",
                    color: selected ? T.brand : T.text,
                    fontSize: 14,
                    fontWeight: selected ? 600 : 500,
                    cursor: "pointer",
                    textAlign: "left",
                    whiteSpace: "nowrap",
                  }}
                >
                  <Icon name={n.icon} size={18} />
                  <span style={{ flex: 1 }}>{n.label}</span>
                  {count > 0 && (
                    <span
                      style={{
                        minWidth: 20,
                        height: 20,
                        padding: "0 6px",
                        borderRadius: 999,
                        background: n.id === "complaints" || n.id === "tasks" ? T.danger : T.brand,
                        color: "#fff",
                        fontSize: 11,
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        boxSizing: "border-box",
                      }}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {isBoss && (
            <div style={{ borderTop: `1px solid ${T.line}`, marginTop: "0.75rem", paddingTop: "0.75rem" }}>
              <Button variant={staffMode ? "primary" : "secondary"} size="sm" icon={staffMode ? "arrowLeft" : "package"} full onClick={switchMode}>
                {staffMode ? "Back to Boss section" : "Do staff work"}
              </Button>
            </div>
          )}

          <div className="mgr-sidebar-extra" style={{ borderTop: `1px solid ${T.line}`, marginTop: "0.75rem", paddingTop: "0.75rem" }}>
            <Button variant="ghost" size="sm" icon="logout" full onClick={() => setAskSignOut(true)} style={{ justifyContent: "flex-start" }}>
              Sign out
            </Button>
          </div>
        </aside>

        {/* ── Main ── */}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: "1rem" }}>
            <NotificationBell store={store} role={bossView ? "boss" : "worker"} go={go} />
            <Button variant="secondary" size="sm" icon="logout" className="mgr-mobile-only" onClick={() => setAskSignOut(true)}>
              Sign out
            </Button>
          </div>

          {store.error && (
            <div style={{ marginBottom: "1rem" }}>
              <Callout tone="danger" icon="alert" title="Couldn't load data from the database">
                {store.error}{" "}
                <span style={{ display: "inline-flex", gap: 8, marginLeft: 4 }}>
                  <Button size="sm" variant="secondary" icon="refresh" onClick={store.refresh}>Retry</Button>
                  <Button size="sm" variant="secondary" icon="logout" onClick={confirmSignOut}>Sign in again</Button>
                </span>
              </Callout>
            </div>
          )}

          {staffMode && (
            <div style={{ marginBottom: "1rem" }}>
              <Callout icon="info">
                You're doing staff work from your boss account — everything you do is logged under your name. Products, stock and prices are under Products & stock.{" "}
                <Button size="sm" variant="secondary" icon="arrowLeft" onClick={switchMode} style={{ marginLeft: 4 }}>
                  Back to Boss section
                </Button>
              </Callout>
            </div>
          )}

          {paymentsEnabled === false && (
            <div style={{ marginBottom: "1rem" }}>
              <Callout tone="warning" icon="alert" title="Online payments aren't set up">
                Customers can't check out or book stringing until the Stripe keys (STRIPE_PUBLISHABLE_KEY and STRIPE_SECRET_KEY) are in server/.env and the API is
                restarted. Repair photo requests still work.
              </Callout>
            </div>
          )}

          {store.loading ? (
            <p style={{ fontSize: 14, color: T.muted, padding: "2rem 0" }}>Loading from the database…</p>
          ) : (
            <div key={`${user.id}-${staffMode}-${active}`} className="ui-fade">
              {content}
            </div>
          )}
        </div>
      </div>
      <style>{ADMIN_CSS}</style>
      {askSignOut && <SignOutDialog name={callName(user)} onConfirm={confirmSignOut} onCancel={() => setAskSignOut(false)} />}
    </div>
  );
}

// ===================================================================
// Notifications bell
// ===================================================================

function NotificationBell({ store, role, go }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const events = store.notifications.filter((n) => n.to === role);
  const unread = events.filter((n) => !n.read).length;
  const lowStock = store.lowStock.length;

  function openItem(n) {
    if (n.id) store.markRead(n.id);
    setOpen(false);
    if (n.href) navigate(n.href);
    else go(n.section);
  }

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open}
        className="ui-btn ui-btn-secondary"
        style={{
          position: "relative",
          width: 40,
          height: 40,
          borderRadius: 10,
          border: `1px solid ${T.line}`,
          background: T.surface,
          color: T.ink,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="bell" size={19} />
        {unread > 0 && (
          <span
            style={{
              position: "absolute",
              top: -6,
              right: -6,
              minWidth: 18,
              height: 18,
              padding: "0 5px",
              borderRadius: 999,
              background: T.danger,
              color: "#fff",
              fontSize: 11,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: `2px solid ${T.surface}`,
              boxSizing: "border-box",
            }}
          >
            {unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 150 }} />
          <div
            className="ui-pop-in"
            style={{
              ...cardStyle,
              position: "absolute",
              right: 0,
              top: 48,
              zIndex: 151,
              width: "min(360px, calc(100vw - 32px))",
              padding: 0,
              overflow: "hidden",
              boxShadow: "0 20px 48px rgba(15, 23, 42, 0.18)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.85rem 1rem", borderBottom: `1px solid ${T.line}` }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: T.ink }}>Notifications</span>
              {unread > 0 && (
                <Button variant="ghost" size="sm" onClick={() => store.markAllRead(role)}>
                  Mark all read
                </Button>
              )}
            </div>
            <div style={{ maxHeight: 380, overflowY: "auto" }}>
              {lowStock > 0 && (
                <NotificationItem
                  icon="alert"
                  tone={T.warning}
                  text={`${lowStock} products have an option below 5 units`}
                  meta="Stock alert"
                  onClick={() => openItem({ section: role === "boss" ? "overview" : "products" })}
                />
              )}
              {events.length === 0 && lowStock === 0 && <p style={{ fontSize: 14, color: T.muted, padding: "1rem", margin: 0 }}>You're all caught up.</p>}
              {events.map((n) => (
                <NotificationItem
                  key={n.id}
                  icon={n.section === "reviews" ? "star" : n.section === "complaints" ? "message" : "bell"}
                  tone={n.read ? T.faint : T.brand}
                  text={n.text}
                  meta={fmtDateTime(n.at)}
                  unread={!n.read}
                  action={n.action}
                  onClick={() => openItem(n)}
                  // a second shortcut: the list, when the main one opens a single product page
                  extra={n.href ? { label: "All reviews", onClick: () => openItem({ ...n, href: null }) } : null}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function NotificationItem({ icon, tone, text, meta, unread, action, extra, onClick }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.target === e.currentTarget && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
      className="mgr-notif"
      style={{
        boxSizing: "border-box",
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        width: "100%",
        padding: "0.75rem 1rem",
        border: "none",
        borderBottom: `1px solid ${T.line}`,
        background: unread ? T.brandSoft : T.surface,
        textAlign: "left",
        cursor: "pointer",
      }}
    >
      <Icon name={icon} size={17} style={{ color: tone, marginTop: 2 }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 13, color: T.ink, fontWeight: unread ? 600 : 400, lineHeight: 1.45 }}>{text}</span>
        <span style={{ display: "block", fontSize: 12, color: T.muted, marginTop: 2 }}>{meta}</span>
        {(action || extra) && (
          <span style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
            {action && (
              <Button size="sm" iconRight="arrowRight" onClick={(e) => (e.stopPropagation(), onClick())}>
                {action}
              </Button>
            )}
            {extra && (
              <Button size="sm" variant="secondary" onClick={(e) => (e.stopPropagation(), extra.onClick())}>
                {extra.label}
              </Button>
            )}
          </span>
        )}
      </span>
    </div>
  );
}

// Hover states and responsive rules (inline styles can't express these)
const ADMIN_CSS = `
  .mgr-jobrow { transition: background .12s ease; }
  .mgr-jobrow:hover { background: ${T.subtle} !important; }
  .mgr-jobrow:focus-visible { outline: 3px solid ${T.brandRing}; outline-offset: -3px; }
  .mgr-stage:hover { color: ${T.ink} !important; }
  @media (max-width: 720px) {
    .mgr-jobrow { grid-template-columns: 26px minmax(0, 1fr) auto !important; grid-template-areas: "check who action" "check job job" !important; row-gap: 4px !important; }
    .mgr-jr-check { grid-area: check; align-self: start; padding-top: 2px; }
    .mgr-jr-who { grid-area: who; }
    .mgr-jr-job { grid-area: job; }
    .mgr-jr-action { grid-area: action; }
    .mgr-jr-time, .mgr-jr-extra { display: none !important; }
    .mgr-jr-ptime { display: inline !important; }
    .mgr-jr-job > span:first-child { white-space: normal !important; }
  }
  .mgr-decide-card { transition: box-shadow .15s ease, transform .15s ease; }
  .mgr-decide-card:hover { box-shadow: 0 6px 18px rgba(15, 23, 42, 0.1); transform: translateY(-1px); }
  .mgr-decide-card:focus-visible { outline: 3px solid ${T.brandRing}; outline-offset: 2px; }
  @media (max-width: 400px) { .mgr-decide { grid-template-columns: 1fr !important; } }
  .mgr-row:hover > td { background: ${T.subtle}; }
  .mgr-nav-item:not([aria-current="page"]):hover { background: ${T.subtle} !important; color: ${T.ink} !important; }
  .mgr-demo:hover, .mgr-notif:hover { background: ${T.subtle} !important; }
  .mgr-attention:hover { filter: brightness(0.97); }
  .mgr-job { transition: box-shadow .15s ease, transform .15s ease; }
  .mgr-job:hover, .mgr-job:focus-visible { box-shadow: 0 6px 18px rgba(15, 23, 42, 0.10) !important; transform: translateY(-1px); }
  .mgr-job:focus-visible { outline: 2px solid ${T.brand} !important; outline-offset: 2px; }
  .mgr-icon-btn:not(:disabled):hover { background: ${T.subtle} !important; border-color: ${T.lineStrong} !important; }
  .mgr-add-photo:not(:has(input:disabled)):hover { border-color: ${T.brand} !important; color: ${T.brand} !important; background: ${T.brandSoft} !important; }
  .mgr-mobile-only { display: none !important; }

  @media (max-width: 1000px) {
    .mgr-shell { grid-template-columns: 1fr !important; }
    .mgr-sidebar { position: static !important; padding: 0.5rem !important; min-width: 0; }
    .mgr-sidebar-extra { display: none !important; }
    .mgr-nav { flex-direction: row !important; overflow-x: auto; }
    .mgr-mobile-only { display: inline-flex !important; }
  }
  @media (max-width: 860px) {
    .mgr-grid { grid-template-columns: 1fr !important; }
    .mgr-split { grid-template-columns: 1fr !important; }
    .mgr-approval { grid-template-columns: 1fr 1fr !important; }
    .mgr-po-line { grid-template-columns: 1fr 1fr !important; }
    .mgr-headline { grid-template-columns: 1fr 1fr !important; }
    .mgr-headline > :first-child { grid-column: 1 / -1; }
  }
  @media (max-width: 560px) {
    .mgr-period > div { margin-left: 0 !important; width: 100%; justify-content: space-between; }
    .mgr-period > div > span { min-width: 0 !important; flex: 1; font-size: 14px !important; }
    .mgr-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 10px !important; }
    .mgr-tile-value { font-size: 20px !important; }
  }
  .mgr-period-btn:not(:disabled):hover { background: ${T.subtle} !important; }
`;
