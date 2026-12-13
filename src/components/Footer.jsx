import { Link, useLocation } from "react-router-dom";
import { T } from "../theme";
import Icon from "./Icon";
import { Logo } from "./ui";

// Sports-brand footer (matches the homepage): a dark band with a booking call-to-action on top,
// uppercase column headings, the shop's details and a thin bottom bar.

const COLUMNS = [
  {
    title: "Shop",
    links: [
      { label: "Badminton", to: "/products?sport=Badminton" },
      { label: "Tennis", to: "/products?sport=Tennis" },
      { label: "Rackets", to: "/products?category=racket" },
      { label: "Strings", to: "/products?category=string" },
      { label: "All products", to: "/products" },
    ],
  },
  {
    title: "Services",
    links: [
      { label: "Racket stringing", to: "/booking?service=stringing" },
      { label: "Racket repair", to: "/booking?service=racketRepair" },
      { label: "Shoes repair", to: "/booking?service=shoesRepair" },
      { label: "Racket finder", to: "/recommendation" },
    ],
  },
  {
    title: "My account",
    links: [
      { label: "Sign in", to: "/account" },
      { label: "My profile", to: "/profile" },
      { label: "My orders", to: "/profile?tab=orders" },
      { label: "My bookings", to: "/profile?tab=history" },
      { label: "Staff portal", to: "/admin" },
    ],
  },
];

// Pages where the "Restring before your next game" band is left out
const NO_CTA = ["/profile", "/booking"];
// Pages with no footer at all (the boss / staff admin is a work tool, not a shop page)
const NO_FOOTER = ["/admin"];

export default function Footer() {
  const { pathname } = useLocation();
  if (NO_FOOTER.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return (
    <footer style={{ background: T.night, color: "rgba(255,255,255,0.72)", marginTop: "4rem" }}>
      {/* Call to action (not on NO_CTA pages) */}
      {!NO_CTA.includes(pathname) && (
        <div style={{ borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
          <div className="ui-footer-cta" style={{ ...wrap, padding: "2.25rem 1.5rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1.5rem", flexWrap: "wrap" }}>
            <div>
              <p style={eyebrow}>Workshop</p>
              <p style={{ margin: "8px 0 0", fontSize: "clamp(20px, 2.6vw, 28px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.01em", color: "#fff", lineHeight: 1.15 }}>
                Restring before your next game
              </p>
            </div>
            <Link to="/booking" className="ui-footer-btn" style={ctaButton}>
              Book stringing
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        </div>
      )}

      <div className="ui-footer-grid" style={{ ...wrap, padding: "3rem 1.5rem 2.75rem", display: "grid", gridTemplateColumns: "1.5fr 1fr 1fr 1fr", gap: "2.25rem" }}>
        <div>
          <Logo light />
          <p style={{ fontSize: 14, lineHeight: 1.7, margin: "1.1rem 0 1.25rem", maxWidth: 280 }}>
            Badminton and tennis equipment, racket stringing and repairs in Parit Raja.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
            <Detail icon="pin">Parit Raja, Batu Pahat, Johor</Detail>
            <Detail icon="clock">Mon – Sat · 11 AM – 7 PM</Detail>
            <Detail icon="shield">Pay online · track every order</Detail>
          </div>
        </div>

        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h3 style={{ ...eyebrow, color: "#fff", margin: "0 0 16px" }}>{col.title}</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
              {col.links.map((l) => (
                <Link key={l.label} to={l.to} className="ui-footer-link" style={{ fontSize: 14, color: "rgba(255,255,255,0.68)", textDecoration: "none", transition: "color .15s ease" }}>
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }}>
        <div
          className="ui-footer-bottom"
          style={{ ...wrap, padding: "1.1rem 1.5rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, letterSpacing: "0.04em", color: "rgba(255,255,255,0.55)" }}
        >
          <span>© {new Date().getFullYear()} VSE Sport Centre. All rights reserved.</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Icon name="shield" size={14} style={{ color: "#86EFAC" }} />
            Test payments only — no real money is taken
          </span>
        </div>
      </div>
    </footer>
  );
}

function Detail({ icon, children }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <Icon name={icon} size={16} style={{ color: "rgba(255,255,255,0.55)" }} />
      {children}
    </span>
  );
}

const wrap = { maxWidth: 1200, margin: "0 auto", boxSizing: "border-box" };

const eyebrow = { margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", color: "rgba(255,255,255,0.6)" };

const ctaButton = {
  display: "inline-flex",
  alignItems: "center",
  gap: 10,
  minHeight: 46,
  padding: "0 26px",
  borderRadius: 2,
  border: "1.5px solid #fff",
  background: "#fff",
  color: T.night,
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  textDecoration: "none",
  transition: "background .15s ease, color .15s ease",
};
