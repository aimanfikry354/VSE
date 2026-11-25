import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { T } from "../theme";
import Icon from "./Icon";
import { Avatar, Button, Logo } from "./ui";
import { useShop } from "../shop/ShopContext";
import { isStaff, useAuth } from "../auth/AuthContext";
import NotificationBell from "./NotificationBell";
import SignOutDialog from "./SignOutDialog";
import { useNotifications } from "./useNotifications";

function firstName(name) {
  return name.split(" ")[0];
}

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

  const cartButton = (
    <button
      type="button"
      onClick={() => {
        closeMenu();
        openCart();
      }}
      aria-label={`Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}`}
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
        flexShrink: 0,
      }}
    >
      <Icon name="cart" size={19} />
      {cartCount > 0 && (
        <span
          style={{
            position: "absolute",
            top: -6,
            right: -6,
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

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <nav
      style={{
        position: "sticky",
        top: 0,
        zIndex: 100,
        background: "rgba(255, 255, 255, 0.86)",
        backdropFilter: "saturate(180%) blur(12px)",
        borderBottom: `1px solid ${T.line}`,
      }}
    >
      <div
        style={{
          maxWidth: 1100,
          margin: "0 auto",
          padding: "0 1.5rem",
          height: 64,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
        }}
      >
        <Link to="/" onClick={closeMenu} style={{ textDecoration: "none" }} aria-label="VSE Sport Centre home">
          <Logo />
        </Link>

        {/* Desktop links */}
        <div className="ui-nav-links" style={{ display: "flex", gap: 4, alignItems: "center" }}>
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.path} item={item} active={isActive(location.pathname, item.path)} />
          ))}
        </div>

        {/* Desktop actions */}
        <div className="ui-nav-actions" style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {bell}
          {!staff && cartButton}
          {user ? (
            <>
              {staff ? (
                <Button to="/admin" variant="ghost" size="sm" icon="grid" title={`Signed in as ${user.name}`}>
                  Admin
                </Button>
              ) : (
                <Button to="/profile" variant="ghost" size="sm" title={`Signed in as ${user.name}`} style={{ gap: 8, paddingLeft: 6 }}>
                  <Avatar user={user} size={26} />
                  {firstName(user.name)}
                </Button>
              )}
              <Button variant="ghost" size="sm" icon="logout" onClick={signOut} aria-label="Sign out" title="Sign out" />
            </>
          ) : (
            <Button to="/account" variant="ghost" size="sm" icon="user">
              Sign In
            </Button>
          )}
        </div>

        {/* Mobile: cart + menu toggle */}
        <div className="ui-nav-toggle" style={{ gap: 8, alignItems: "center" }}>
          {bell}
          {!staff && cartButton}
          <button
            type="button"
            className="ui-btn ui-btn-secondary"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            style={{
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
            <Icon name={menuOpen ? "x" : "menu"} size={20} />
          </button>
        </div>
      </div>

      {/* Mobile menu panel */}
      {menuOpen && (
        <div
          className="ui-fade"
          style={{
            borderTop: `1px solid ${T.line}`,
            background: T.surface,
            padding: "0.75rem 1.5rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: 4,
            boxShadow: "0 12px 24px rgba(15, 23, 42, 0.06)",
          }}
        >
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.path} item={item} active={isActive(location.pathname, item.path)} onClick={closeMenu} block />
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            {user ? (
              <>
                <Button to={staff ? "/admin" : "/profile"} variant="secondary" icon={staff ? "grid" : "user"} onClick={closeMenu} style={{ flex: 1 }}>
                  {staff ? "Admin" : "My account"}
                </Button>
                <Button
                  variant="secondary"
                  icon="logout"
                  onClick={() => {
                    closeMenu();
                    signOut();
                  }}
                  style={{ flex: 1 }}
                >
                  Sign out
                </Button>
              </>
            ) : (
              <Button to="/account" variant="secondary" icon="user" onClick={closeMenu} style={{ flex: 1 }}>
                Sign In
              </Button>
            )}
          </div>
        </div>
      )}
      {askSignOut && (
        <SignOutDialog name={user?.name?.split(" ")[0]} cartCount={staff ? 0 : cartCount} onConfirm={confirmSignOut} onCancel={() => setAskSignOut(false)} />
      )}
    </nav>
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
      style={{
        display: block ? "block" : "inline-block",
        background: active ? T.brandSoft : "transparent",
        color: active ? T.brand : T.muted,
        borderRadius: 10,
        padding: block ? "10px 12px" : "8px 12px",
        fontSize: block ? 15 : 14,
        fontWeight: active ? 600 : 500,
        textDecoration: "none",
        transition: "background .15s ease, color .15s ease",
      }}
    >
      {item.label}
    </Link>
  );
}
