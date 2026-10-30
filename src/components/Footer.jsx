import { Link } from "react-router-dom";
import { T } from "../theme";
import Icon from "./Icon";
import { Logo } from "./ui";

const COLUMNS = [
  {
    title: "Quick Links",
    links: [
      { label: "Products", to: "/products" },
      { label: "Book Service", to: "/booking" },
      { label: "Get Recommendation", to: "/recommendation" },
    ],
  },
  {
    title: "Customer",
    links: [
      { label: "Sign In", to: "/account" },
      { label: "My Profile", to: "/profile" },
      { label: "My Bookings", to: "/profile?tab=history" },
    ],
  },
  {
    title: "Admin",
    links: [{ label: "Admin Portal", to: "/admin" }],
  },
];

export default function Footer() {
  return (
    <footer style={{ borderTop: `1px solid ${T.line}`, background: T.surface, marginTop: "4rem" }}>
      <div
        className="ui-footer-grid"
        style={{
          maxWidth: 1100,
          margin: "0 auto",
          padding: "3rem 1.5rem 2.5rem",
          display: "grid",
          gridTemplateColumns: "1.6fr 1fr 1fr 1fr",
          gap: "2rem",
        }}
      >
        <div>
          <Logo />
          <p style={{ fontSize: 14, color: T.muted, lineHeight: 1.6, margin: "1rem 0", maxWidth: 260 }}>
            Your professional badminton equipment and racket stringing partner in Parit Raja.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13, color: T.text }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Icon name="clock" size={16} style={{ color: T.brand }} />
              Mon – Sat · 11 AM – 7 PM
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Icon name="pin" size={16} style={{ color: T.brand }} />
              Parit Raja, Batu Pahat, Johor
            </span>
          </div>
        </div>

        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h3
              style={{
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: T.ink,
                margin: "0 0 14px",
              }}
            >
              {col.title}
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {col.links.map((l) => (
                <Link
                  key={l.label}
                  to={l.to}
                  className="ui-footer-link"
                  style={{ fontSize: 14, color: T.muted, textDecoration: "none", transition: "color .15s ease" }}
                >
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div style={{ borderTop: `1px solid ${T.line}` }}>
        <div
          className="ui-footer-bottom"
          style={{
            maxWidth: 1100,
            margin: "0 auto",
            padding: "1.25rem 1.5rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            color: T.muted,
          }}
        >
          <span>© {new Date().getFullYear()} VSE Sport Centre. All rights reserved.</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Icon name="shield" size={15} style={{ color: T.success }} />
            Test payments only — no real money is taken
          </span>
        </div>
      </div>
    </footer>
  );
}
