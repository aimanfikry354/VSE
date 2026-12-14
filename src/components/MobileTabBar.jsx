import { Link, useLocation } from "react-router-dom";
import { T } from "../theme";
import Icon from "./Icon";
import { isStaff, useAuth } from "../auth/AuthContext";

// Phones only (CSS in GlobalStyles hides it on wider screens): a bottom tab bar like a shopping app, so the main
// pages are one tap away without opening the menu. Left out of the admin (its own menu) and checkout (stay focused).
const HIDE_ON = ["/admin", "/checkout"];

const isOn = (pathname, path) => (path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`));

export default function MobileTabBar() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  if (HIDE_ON.some((p) => isOn(pathname, p))) return null;

  const me = !user ? { label: "Sign in", path: "/account", match: ["/account", "/reset-password"] } : isStaff(user) ? { label: "Admin", path: "/admin", match: ["/admin"] } : { label: "Me", path: "/profile", match: ["/profile"] };
  const tabs = [
    { label: "Home", path: "/", icon: "home", match: ["/"] },
    { label: "Shop", path: "/products", icon: "bag", match: ["/products"] },
    { label: "Book", path: "/booking", icon: "calendar", match: ["/booking"] },
    { label: "Finder", path: "/recommendation", icon: "sparkles", match: ["/recommendation"] },
    { ...me, icon: "user" },
  ];

  return (
    <>
      <nav
        className="ui-tabbar"
        aria-label="Main"
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 90,
          gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
          background: T.surface,
          borderTop: `1px solid ${T.line}`,
          boxShadow: "0 -4px 16px rgba(15, 23, 42, 0.06)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        {tabs.map((t) => {
          const active = t.match.some((p) => isOn(pathname, p));
          return (
            <Link
              key={t.label}
              to={t.path}
              aria-current={active ? "page" : undefined}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
                height: 54,
                color: active ? T.brand : T.muted,
                fontSize: 11,
                fontWeight: active ? 700 : 600,
                textDecoration: "none",
              }}
            >
              <Icon name={t.icon} size={22} strokeWidth={active ? 2.1 : 1.75} />
              {t.label}
            </Link>
          );
        })}
      </nav>
      {/* Room under the page so the bar never covers the last lines (phones only) */}
      <style>{`@media (max-width: 640px) { .ui-root { padding-bottom: calc(54px + env(safe-area-inset-bottom)); } }`}</style>
    </>
  );
}
