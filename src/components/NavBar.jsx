import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { SERVICES } from "../constants";
import { T } from "../theme";
import Icon from "./Icon";
import { Avatar, Logo } from "./ui";
import { useShop } from "../shop/ShopContext";
import { callName, isStaff, useAuth } from "../auth/AuthContext";
import NotificationBell from "./NotificationBell";
import ThemeToggle from "./ThemeToggle";
import SignOutDialog from "./SignOutDialog";
import { useNotifications } from "./useNotifications";

// Sports-brand top bar (matches the homepage): a thin dark info strip that scrolls away, then a sticky
// white bar with uppercase links (the current page underlined) and square icon buttons.

// Also highlights "Products" on /products/:sku
function isActive(pathname, path) {
  return pathname === path || (path !== "/" && pathname.startsWith(`${path}/`));
}

const NAV_ITEMS = [
  { label: "Home", path: "/" },
  { label: "Products", path: "/products" },
  { label: "Book Service", path: "/booking" },
  { label: "Recommendation", path: "/recommendation" },
];

const STRINGING_FEE = SERVICES.find((s) => s.id === "stringing")?.fee ?? Math.min(...SERVICES.map((s) => s.fee));

export default function NavBar() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const { cartCount, openCart } = useShop();
  const { user, token, logout } = useAuth();
  const staff = isStaff(user);
  // Customers get a bell for booking updates (staff have their own in the admin area)
  const notifications = useNotifications(token, user?.role === "customer");
  const bell = user?.role === "customer" && <NotificationBell notifications={notifications} onNavigate={() => setMenuOpen(false)} />;
  const navigate = useNavigate();

  // Sign out asks first (SignOutDialog); confirmSignOut does it
  const [askSignOut, setAskSignOut] = useState(false);
  function signOut() {
    setAskSignOut(true);
  }
  function confirmSignOut() {
    setAskSignOut(false);
    logout();
    navigate("/");
  }

  // Phones: a search box in the top bar (like a shopping app) → the shop with that search. Only on the shop pages;
  // everywhere else the bar shows the logo with its name instead.
  const showSearch = location.pathname === "/products" || location.pathname.startsWith("/products/");
  const [q, setQ] = useState("");
  function submitSearch(e) {
    e.preventDefault();
    const v = q.trim();
    setMenuOpen(false);
    navigate(v ? `/products?search=${encodeURIComponent(v)}` : "/products");
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  const cartButton = (
    <button
      type="button"
      onClick={() => {
        closeMenu();
        openCart();
      }}
      aria-label={`Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}`}
      className="ui-btn ui-btn-secondary"
      style={iconButton}
    >
      <Icon name="cart" size={20} />
      {cartCount > 0 && (
        <span
          style={{
            position: "absolute",
            top: 2,
            right: 0,
            minWidth: 18,
            height: 18,
            padding: "0 5px",
            borderRadius: 999,
            background: T.brand,
            color: "#fff",
            fontSize: 11,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxSizing: "border-box",
            border: "2px solid #fff",
          }}
        >
          {cartCount}
        </span>
      )}
    </button>
  );

  return (
    <>
      {/* Info strip (scrolls away; the bar below stays) */}
      <div className="ui-topstrip" style={{ background: T.night, color: "rgba(255,255,255,0.78)" }}>
        <div style={{ ...wrap, height: 34, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 18, minWidth: 0 }}>
            <span className="ui-topstrip-place" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Icon name="pin" size={13} />
              Parit Raja, Batu Pahat
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
              <Icon name="clock" size={13} />
              Mon – Sat · 11 AM – 7 PM
            </span>
          </span>
          <Link to="/booking" className="ui-topstrip-link" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#fff", textDecoration: "none", whiteSpace: "nowrap" }}>
            Stringing from RM {STRINGING_FEE}
            <Icon name="arrowRight" size={13} />
          </Link>
        </div>
      </div>

      <nav className={`ui-topbar${showSearch ? "" : " ui-topbar-nosearch"}`} style={{ position: "sticky", top: 0, zIndex: 100, background: T.surface, borderBottom: `1px solid ${T.line}` }}>
        <div className="ui-topbar-row" style={{ ...wrap, height: 68, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
          <Link to="/" onClick={closeMenu} style={{ textDecoration: "none" }} aria-label="VSE Sport Centre home">
            <Logo />
          </Link>

          {/* Phones only: search box */}
          <form className={`ui-nav-search${showSearch ? "" : " ui-nav-search-off"}`} onSubmit={submitSearch} role="search">
            <Icon name="search" size={17} />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search rackets, strings, shoes…"
              aria-label="Search the shop"
              enterKeyHint="search"
            />
          </form>

          {/* Desktop links */}
          <div className="ui-nav-links" style={{ display: "flex", gap: 6, alignItems: "stretch", alignSelf: "stretch" }}>
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.path} item={item} active={isActive(location.pathname, item.path)} />
            ))}
          </div>

          {/* Desktop actions */}
          <div className="ui-nav-actions" style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <ThemeToggle />
            {bell}
            {!staff && cartButton}
            <span style={{ width: 1, height: 24, background: T.line, margin: "0 8px" }} />
            {user ? (
              <>
                {staff ? (
                  <Link to="/admin" className="ui-nav-action" title={`Signed in as ${user.name}`} style={actionLink}>
                    <Icon name="grid" size={17} />
                    Admin
                  </Link>
                ) : (
                  <Link to="/profile" className="ui-nav-action" title={`Signed in as ${user.name}`} style={{ ...actionLink, paddingLeft: 6 }}>
                    <Avatar user={user} size={26} />
                    {callName(user)}
                  </Link>
                )}
                <button type="button" className="ui-btn ui-btn-secondary" onClick={signOut} aria-label="Sign out" title="Sign out" style={iconButton}>
                  <Icon name="logout" size={19} />
                </button>
              </>
            ) : (
              <Link to="/account" className="ui-nav-action" style={actionLink}>
                <Icon name="user" size={17} />
                Sign in
              </Link>
            )}
          </div>

          {/* Mobile: bell, cart + menu toggle */}
          <div className="ui-nav-toggle" style={{ gap: 4, alignItems: "center" }}>
            <span className="ui-nav-theme" style={{ display: "inline-flex" }}>
              <ThemeToggle />
            </span>
            {bell}
            {!staff && cartButton}
            <button
              type="button"
              className="ui-btn ui-btn-secondary"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              style={iconButton}
            >
              <Icon name={menuOpen ? "x" : "menu"} size={22} />
            </button>
          </div>
        </div>

        {/* Mobile menu panel */}
        {menuOpen && (
          <div className="ui-fade" style={{ borderTop: `1px solid ${T.line}`, background: T.surface, boxShadow: "0 16px 28px rgba(15, 23, 42, 0.10)" }}>
            <div style={{ ...wrap, display: "flex", flexDirection: "column" }}>
              {NAV_ITEMS.map((item) => (
                <NavLink key={item.path} item={item} active={isActive(location.pathname, item.path)} onClick={closeMenu} block />
              ))}
            </div>
            <div className="ui-menu-theme">
              <span>Appearance</span>
              <ThemeToggle />
            </div>
            <div style={{ ...wrap, display: "flex", gap: 10, padding: "1rem 1.5rem 1.25rem", flexWrap: "wrap" }}>
              {user ? (
                <>
                  <Link to={staff ? "/admin" : "/profile"} onClick={closeMenu} className="ui-nav-cta" style={{ ...menuButton, background: T.night, color: "#fff", borderColor: T.night }}>
                    <Icon name={staff ? "grid" : "user"} size={17} />
                    {staff ? "Admin" : "My account"}
                  </Link>
                  <button
                    type="button"
                    className="ui-nav-cta-outline"
                    onClick={() => {
                      closeMenu();
                      signOut();
                    }}
                    style={menuButton}
                  >
                    <Icon name="logout" size={17} />
                    Sign out
                  </button>
                </>
              ) : (
                <Link to="/account" onClick={closeMenu} className="ui-nav-cta" style={{ ...menuButton, background: T.night, color: "#fff", borderColor: T.night }}>
                  <Icon name="user" size={17} />
                  Sign in
                </Link>
              )}
            </div>
          </div>
        )}
        {askSignOut && <SignOutDialog name={callName(user)} cartCount={staff ? 0 : cartCount} onConfirm={confirmSignOut} onCancel={() => setAskSignOut(false)} />}
      </nav>
    </>
  );
}

function NavLink({ item, active, onClick, block }) {
  return (
    <Link
      to={item.path}
      onClick={onClick}
      className="ui-nav-link"
      data-active={active}
      aria-current={active ? "page" : undefined}
      style={
        block
          ? {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "16px 1.5rem",
              borderBottom: `1px solid ${T.line}`,
              borderLeft: `3px solid ${active ? T.brand : "transparent"}`,
              fontSize: 14,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: active ? T.brand : T.ink,
              textDecoration: "none",
            }
          : {
              display: "inline-flex",
              alignItems: "center",
              padding: "0 12px",
              fontSize: 12.5,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: active ? T.ink : T.muted,
              textDecoration: "none",
              boxShadow: active ? `inset 0 -3px 0 ${T.brand}` : "none",
              transition: "color .15s ease, box-shadow .15s ease",
            }
      }
    >
      {item.label}
      {block && <Icon name="chevronRight" size={18} style={{ color: T.faint }} />}
    </Link>
  );
}

const wrap = { maxWidth: 1200, margin: "0 auto", padding: "0 1.5rem", boxSizing: "border-box", width: "100%" };

const iconButton = {
  position: "relative",
  width: 42,
  height: 42,
  borderRadius: 2,
  border: "1px solid transparent",
  background: "transparent",
  color: T.ink,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

const actionLink = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  height: 42,
  padding: "0 12px",
  borderRadius: 2,
  fontSize: 12.5,
  fontWeight: 700,
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  color: T.ink,
  textDecoration: "none",
  whiteSpace: "nowrap",
};

const menuButton = {
  flex: 1,
  minWidth: 140,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  minHeight: 46,
  padding: "0 18px",
  borderRadius: 2,
  border: `1.5px solid ${T.ink}`,
  background: T.surface,
  color: T.ink,
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  textDecoration: "none",
  cursor: "pointer",
};
