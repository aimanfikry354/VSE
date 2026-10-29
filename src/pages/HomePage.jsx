import { Link } from "react-router-dom";
import { SERVICES } from "../constants";
import { T, cardStyle, eyebrowStyle, primaryButton, secondaryButton } from "../theme";
import Icon from "../components/Icon";
import { IconBadge } from "../components/ui";
import { useCatalog } from "../data/CatalogContext";
import { ProductCard } from "../shop/ShopUI";

const HOW_IT_WORKS = [
  {
    title: "Choose a service",
    desc: "Stringing or repair for rackets and shoes. Pick your string and tension online.",
  },
  {
    title: "Pick a slot",
    desc: "Choose a date and time that suits you, Monday to Saturday.",
  },
  {
    title: "Drop off & collect",
    desc: "Bring your racket or shoes along with your booking code. We handle the rest.",
  },
];

const FEATURES = [
  {
    icon: "calendar",
    title: "Online Booking",
    desc: "Reserve your stringing slot at your preferred time — no more queuing.",
    link: "/booking",
  },
  {
    icon: "bag",
    title: "Shop Online",
    desc: "Browse rackets, strings & accessories with real-time stock.",
    link: "/products",
  },
  {
    icon: "shield",
    title: "Order Tracking",
    desc: "Pay at checkout and follow every order's status from your account.",
    link: "/booking",
  },
  {
    icon: "sparkles",
    title: "Smart Recommendation",
    desc: "Answer 5 quick questions and get your ideal racket setup.",
    link: "/recommendation",
  },
];

const BADGE_TONES = {
  brand: { bg: T.brandSoft, color: T.brand },
  warning: { bg: T.warningSoft, color: T.warning },
};

const MIN_FEE = Math.min(...SERVICES.map((s) => s.fee));

export default function HomePage() {
  // Homepage rows are driven by the catalogue `badge` field (set by admins)
  const { products } = useCatalog();
  const BEST_SELLERS = products.filter((p) => p.badge === "bestseller").slice(0, 4);
  const NEW_ARRIVALS = products.filter((p) => p.badge === "new").slice(0, 4);
  // Until the boss marks products as best sellers / new, show the latest products added
  const LATEST = BEST_SELLERS.length || NEW_ARRIVALS.length ? [] : products.slice(-4).reverse();

  return (
    <div className="hm-root">
      {/* ── Hero: pitch on the left, services & prices card on the right ── */}
      <section
        style={{
          background: `radial-gradient(900px 400px at 85% 0%, ${T.brandSoft} 0%, transparent 70%), linear-gradient(180deg, ${T.surface} 0%, transparent 100%)`,
          borderBottom: `1px solid ${T.line}`,
        }}
      >
        <div
          className="hm-hero-grid"
          style={{
            maxWidth: 1100,
            margin: "0 auto",
            padding: "4.5rem 1.5rem 4rem",
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.15fr) minmax(300px, 0.85fr)",
            gap: "3rem",
            alignItems: "center",
          }}
        >
          <div className="hm-fade-up">
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: 999,
                background: T.surface,
                border: `1px solid ${T.line}`,
                fontSize: 13,
                color: T.text,
              }}
            >
              <Icon name="pin" size={15} style={{ color: T.brand }} />
              Parit Raja, Batu Pahat, Johor
            </span>

            <h1
              style={{
                fontSize: "clamp(34px, 5vw, 52px)",
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: "-0.03em",
                color: T.ink,
                margin: "1.25rem 0 1rem",
              }}
            >
              Your badminton partner,{" "}
              <span style={{ color: T.brand }}>now online.</span>
            </h1>

            <p style={{ fontSize: 18, lineHeight: 1.6, color: T.muted, maxWidth: 500, margin: "0 0 2rem" }}>
              Shop rackets & strings, book stringing services, and get personalised
              equipment recommendations — all without leaving home.
            </p>

            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Link to="/booking" className="hm-btn-primary" style={{ ...primaryButton(false), width: "auto", padding: "14px 24px" }}>
                Book a service
                <Icon name="arrowRight" size={18} />
              </Link>
              <Link to="/products" className="hm-btn-secondary" style={{ ...secondaryButton, width: "auto", padding: "14px 24px", fontSize: 15 }}>
                Shop products
              </Link>
            </div>

            <div style={{ display: "flex", gap: "1.25rem", flexWrap: "wrap", marginTop: "2rem", fontSize: 13, color: T.muted }}>
              <HeroFact icon="clock">Mon – Sat · 11 AM – 7 PM</HeroFact>
              <HeroFact icon="tag">Services from RM {MIN_FEE.toFixed(0)}</HeroFact>
              <HeroFact icon="shield">Track every order online</HeroFact>
            </div>
          </div>

          {/* Services & prices card */}
          <div
            className="hm-fade-up"
            style={{
              ...cardStyle,
              padding: 0,
              overflow: "hidden",
              boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04), 0 20px 48px rgba(15, 23, 42, 0.10)",
              animationDelay: "0.08s",
            }}
          >
            <div style={{ padding: "1.25rem 1.5rem", background: T.subtle, borderBottom: `1px solid ${T.line}` }}>
              <p style={eyebrowStyle}>Book a service</p>
              <p style={{ margin: "4px 0 0", fontSize: 17, fontWeight: 700, color: T.ink }}>
                Stringing & repairs
              </p>
            </div>

            <div style={{ padding: "0.5rem" }}>
              {SERVICES.map((s) => (
                <Link
                  key={s.id}
                  to="/booking"
                  className="hm-service-row"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "0.75rem 1rem",
                    borderRadius: 12,
                    textDecoration: "none",
                    transition: "background .15s ease",
                  }}
                >
                  <IconBadge icon={s.icon} size={40} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{s.label}</p>
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>{s.desc}</p>
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 700, color: T.ink, whiteSpace: "nowrap" }}>
                    RM {s.fee.toFixed(2)}
                  </span>
                  <Icon name="chevronRight" size={16} style={{ color: T.faint }} />
                </Link>
              ))}
            </div>

            <div style={{ padding: "0.5rem 1.5rem 1.5rem" }}>
              <Link to="/booking" className="hm-btn-primary" style={primaryButton(false)}>
                Pick a time slot
                <Icon name="arrowRight" size={18} />
              </Link>
              <p style={{ fontSize: 12, color: T.muted, textAlign: "center", margin: "10px 0 0" }}>
                Booking fee secures your slot · Max 2 items per hour
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── How it works ── */}
      <section style={sectionStyle}>
        <SectionHeader
          eyebrow="How it works"
          title="Book in three simple steps"
          subtitle="No queues, no phone calls — reserve your slot in under a minute."
        />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1rem" }}>
          {HOW_IT_WORKS.map((step, i) => (
            <div key={step.title} style={{ ...cardStyle, padding: "1.5rem" }}>
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: T.brand,
                  color: "#fff",
                  fontSize: 15,
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: "1rem",
                }}
              >
                {i + 1}
              </span>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: T.ink, margin: "0 0 6px" }}>{step.title}</h3>
              <p style={{ fontSize: 14, color: T.muted, margin: 0, lineHeight: 1.6 }}>{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Why VSE Sport Centre ── */}
      <section style={{ background: T.surface, borderTop: `1px solid ${T.line}`, borderBottom: `1px solid ${T.line}` }}>
        <div style={sectionStyle}>
          <SectionHeader
            eyebrow="Why VSE Sport Centre"
            title="Everything you need for badminton"
            subtitle="Handled professionally, from equipment to stringing."
          />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
            {FEATURES.map((f) => (
              <Link
                key={f.title}
                to={f.link}
                className="hm-card"
                style={{
                  ...cardStyle,
                  boxShadow: "none",
                  padding: "1.5rem",
                  textDecoration: "none",
                  display: "flex",
                  flexDirection: "column",
                  transition: "transform .15s ease, box-shadow .15s ease, border-color .15s ease",
                }}
              >
                <IconBadge icon={f.icon} size={44} />
                <h3 style={{ fontSize: 16, fontWeight: 700, color: T.ink, margin: "1rem 0 6px" }}>{f.title}</h3>
                <p style={{ fontSize: 14, color: T.muted, margin: 0, lineHeight: 1.6, flex: 1 }}>{f.desc}</p>
                <span
                  className="hm-link"
                  style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: "1rem", fontSize: 13, fontWeight: 600, color: T.brand }}
                >
                  Learn more
                  <Icon name="arrowRight" size={15} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── Product rows (only the rows that have products) ── */}
      {products.length > 0 && (
        <section style={{ ...sectionStyle, display: "flex", flexDirection: "column", gap: "3rem" }}>
          {BEST_SELLERS.length > 0 && <ProductRow title="Best Sellers" badge="Most popular" tone="brand" products={BEST_SELLERS} />}
          {NEW_ARRIVALS.length > 0 && <ProductRow title="New Arrivals" badge="Just added" tone="warning" products={NEW_ARRIVALS} />}
          {LATEST.length > 0 && <ProductRow title="Latest products" badge="In the shop" tone="brand" products={LATEST} />}
        </section>
      )}

      {/* ── Recommendation teaser ── */}
      <section style={{ ...sectionStyle, paddingTop: 0 }}>
        <div
          className="hm-teaser"
          style={{
            ...cardStyle,
            padding: "1.5rem 1.75rem",
            display: "flex",
            alignItems: "center",
            gap: "1.25rem",
            background: `linear-gradient(90deg, ${T.brandSoft} 0%, ${T.surface} 100%)`,
          }}
        >
          <IconBadge icon="sparkles" size={52} solid />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: T.ink, margin: "0 0 4px" }}>
              Not sure which racket suits you?
            </h3>
            <p style={{ fontSize: 14, color: T.muted, margin: 0, lineHeight: 1.6 }}>
              Answer 5 quick questions and get a personalised racket and string setup.
            </p>
          </div>
          <Link to="/recommendation" className="hm-btn-secondary" style={{ ...secondaryButton, width: "auto", whiteSpace: "nowrap" }}>
            Get my recommendation
            <Icon name="arrowRight" size={16} />
          </Link>
        </div>
      </section>

      {/* ── Closing CTA ── */}
      <section style={{ ...sectionStyle, paddingTop: 0, paddingBottom: 0 }}>
        <div
          className="hm-cta"
          style={{
            borderRadius: 24,
            padding: "3.5rem 2rem",
            textAlign: "center",
            color: "#fff",
            background: `radial-gradient(600px 240px at 50% 0%, rgba(255,255,255,0.12) 0%, transparent 70%), linear-gradient(135deg, ${T.brand} 0%, ${T.ink} 100%)`,
          }}
        >
          <h2 style={{ fontSize: "clamp(24px, 3.5vw, 32px)", fontWeight: 800, letterSpacing: "-0.02em", margin: "0 0 10px" }}>
            Ready to book your racket stringing?
          </h2>
          <p style={{ fontSize: 16, color: "rgba(255,255,255,0.75)", margin: "0 auto 1.75rem", maxWidth: 460 }}>
            Choose your string and tension, pick a slot, and drop your racket off at the counter.
          </p>
          <Link
            to="/booking"
            className="hm-btn-light"
            style={{ ...primaryButton(false), width: "auto", padding: "14px 28px", background: "#fff", color: T.brand, boxShadow: "none" }}
          >
            Book a service
            <Icon name="arrowRight" size={18} />
          </Link>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: "1.5rem",
              flexWrap: "wrap",
              marginTop: "1.75rem",
              fontSize: 13,
              color: "rgba(255,255,255,0.75)",
            }}
          >
            <HeroFact icon="clock" light>Mon – Sat · 11 AM – 7 PM</HeroFact>
            <HeroFact icon="pin" light>Parit Raja, Batu Pahat</HeroFact>
          </div>
        </div>
      </section>

      <style>{HOME_CSS}</style>
    </div>
  );
}

function ProductRow({ title, badge, tone, products }) {
  const badgeTone = BADGE_TONES[tone];
  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          marginBottom: "1.25rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h2 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.01em", margin: 0, color: T.ink }}>
            {title}
          </h2>
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              padding: "4px 10px",
              borderRadius: 999,
              background: badgeTone.bg,
              color: badgeTone.color,
            }}
          >
            {badge}
          </span>
        </div>
        <Link
          to="/products"
          className="hm-link"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            fontSize: 14,
            fontWeight: 600,
            color: T.brand,
            textDecoration: "none",
            whiteSpace: "nowrap",
          }}
        >
          View all
          <Icon name="arrowRight" size={16} />
        </Link>
      </div>

      <div className="hm-products" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "1rem" }}>
        {products.map((p) => (
          <ProductCard key={p.sku} product={p} />
        ))}
      </div>
    </div>
  );
}

function SectionHeader({ eyebrow, title, subtitle }) {
  return (
    <div style={{ marginBottom: "1.75rem", maxWidth: 620 }}>
      <p style={{ ...eyebrowStyle, color: T.brand }}>{eyebrow}</p>
      <h2 style={{ fontSize: "clamp(24px, 3vw, 30px)", fontWeight: 700, letterSpacing: "-0.02em", color: T.ink, margin: "8px 0 6px" }}>
        {title}
      </h2>
      {subtitle && <p style={{ fontSize: 15, color: T.muted, margin: 0, lineHeight: 1.6 }}>{subtitle}</p>}
    </div>
  );
}

function HeroFact({ icon, light, children }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <Icon name={icon} size={16} style={{ color: light ? "#fff" : T.brand }} />
      {children}
    </span>
  );
}

const sectionStyle = {
  maxWidth: 1100,
  margin: "0 auto",
  padding: "4rem 1.5rem",
};

// Hover/focus states, animations and responsive rules (inline styles can't express these)
const HOME_CSS = `
  .hm-root a:focus-visible { outline: 2px solid ${T.brand}; outline-offset: 2px; }

  .hm-btn-primary:hover { background: ${T.brandHover} !important; }
  .hm-btn-primary:active, .hm-btn-light:active { transform: translateY(1px); }
  .hm-btn-secondary:hover { background: ${T.subtle} !important; border-color: ${T.lineStrong} !important; color: ${T.ink} !important; }
  .hm-btn-light:hover { background: ${T.brandSoft} !important; }

  .hm-service-row:hover { background: ${T.subtle}; }
  .hm-card:hover {
    transform: translateY(-3px);
    border-color: ${T.lineStrong} !important;
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08) !important;
  }
  .hm-product:hover .hm-product-img { transform: scale(1.05); }
  .hm-product:hover .hm-product-arrow { color: ${T.brand} !important; transform: translateX(3px); }
  .hm-link svg { transition: transform .15s ease; }
  .hm-link:hover svg, .hm-card:hover .hm-link svg { transform: translateX(3px); }

  .hm-fade-up { animation: hm-fade-up 0.5s ease both; }
  @keyframes hm-fade-up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }

  @media (prefers-reduced-motion: reduce) {
    .hm-root *, .hm-root *::before, .hm-root *::after { animation: none !important; transition: none !important; }
  }

  @media (max-width: 860px) {
    .hm-hero-grid { grid-template-columns: 1fr !important; padding-top: 3rem !important; }
    .hm-products { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
  }
  @media (max-width: 640px) {
    .hm-teaser { flex-direction: column; align-items: flex-start !important; }
    .hm-cta { padding: 2.5rem 1.25rem !important; border-radius: 18px !important; }
  }
`;
