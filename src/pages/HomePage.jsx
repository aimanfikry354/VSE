import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SERVICES } from "../constants";
import { T } from "../theme";
import Icon from "../components/Icon";
import { useCatalog } from "../data/CatalogContext";
import { CATEGORIES } from "../data/catalog";
import { ProductCard } from "../shop/ShopUI";
import { HomePoints } from "../points/PointsUI";

// Image-led layout: a full-width hero slider, uppercase eyebrows over big headings, sport tiles,
// alternating product feature blocks on a shaped background, and product grids on light grey.
// Everything comes from the live catalogue, so it fills itself as staff add products.

const MIN_FEE = Math.min(...SERVICES.map((s) => s.fee));
const SLIDE_MS = 6500;
const PANEL = "#EEF2F4"; // light grey-blue panel behind product photos (photos are blended onto it)
const DARK = "#14232B"; // hero / band background, a deeper shade of the brand colour

const HOW_IT_WORKS = [
  { title: "Choose a service", desc: "Stringing or repair. Pick your string and tension online." },
  { title: "Pick a slot", desc: "A drop-off day and time that suits you, Monday to Saturday." },
  { title: "Drop off & collect", desc: "Bring your racket with your booking code. We handle the rest." },
];

// Product photos are blended onto a light panel, so the homepage wants one on a plain white background.
// The first photo is usually a poster, so photos 2, 3… are tried first; a photo counts as "clean" when its four
// corners are near-white (checked once per URL on a small canvas; the photos are served from this site).
const cleanCache = new Map();
function isCleanPhoto(url) {
  if (!cleanCache.has(url)) {
    cleanCache.set(
      url,
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const n = 48;
            const c = document.createElement("canvas");
            c.width = n;
            c.height = n;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, n, n);
            const white = [[1, 1], [n - 4, 1], [1, n - 4], [n - 4, n - 4]].every(([x, y]) => {
              const d = ctx.getImageData(x, y, 3, 3).data;
              for (let i = 0; i < d.length; i += 4) if (d[i] < 249 || d[i + 1] < 249 || d[i + 2] < 249) return false;
              return true;
            });
            resolve(white);
          } catch {
            resolve(false);
          }
        };
        img.onerror = () => resolve(false);
        img.src = url;
      })
    );
  }
  return cleanCache.get(url);
}

// Photo 2, 3, then 1 (a poster is the last resort): the first clean one, or null when none is
async function firstCleanPhoto(p) {
  const list = p.images?.length ? p.images : [p.image].filter(Boolean);
  for (const u of [...new Set([list[1], list[2], list[0]].filter(Boolean))]) if (await isCleanPhoto(u)) return u;
  return null;
}

// { sku: url | null } for the given products, or null while the photos are being checked
function useCleanPhotos(list) {
  const key = list.map((p) => p.sku).join(",");
  const [state, setState] = useState({ key: null, map: null });
  useEffect(() => {
    let alive = true;
    Promise.all(list.map(async (p) => [p.sku, await firstCleanPhoto(p)])).then((pairs) => {
      if (alive) setState({ key, map: Object.fromEntries(pairs) });
    });
    return () => {
      alive = false;
    };
    // the list is rebuilt every render; its SKUs are what matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state.map : null;
}

function Shot({ url, className = "hm-tile-img", style }) {
  if (!url) return null;
  return <img src={url} alt="" className={className} style={{ position: "absolute", objectFit: "contain", mixBlendMode: "multiply", ...style }} />;
}

const firstSentence = (text = "") => {
  const s = text.split(/(?<=\.)\s/)[0];
  return s.length > 170 ? `${s.slice(0, 167).trimEnd()}…` : s;
};
const priceOf = (p) => p.salePrice ?? p.price;
const inStock = (p) => p.variants.some((v) => v.stock > 0);

// Best sellers first, then new, then the rest; only products with photos and stock
function featured(products, filter) {
  const rank = { bestseller: 0, new: 1 };
  return products
    .filter((p) => filter(p) && p.image && inStock(p))
    .map((p, i) => ({ p, i }))
    .sort((a, b) => (rank[a.p.badge] ?? 2) - (rank[b.p.badge] ?? 2) || (b.p.images?.length || 0) - (a.p.images?.length || 0) || a.i - b.i)
    .map((x) => x.p);
}

export default function HomePage() {
  const { products } = useCatalog();
  // Only products with a clean photo are shown in the image blocks (checked in the browser, a few per group)
  const candidates = [
    ...featured(products, (p) => p.category === "racket" && p.sport === "Badminton").slice(0, 10),
    ...featured(products, (p) => p.category === "racket" && p.sport === "Tennis").slice(0, 6),
    ...CATEGORIES.filter((c) => c.id !== "racket").flatMap((c) => featured(products, (p) => p.category === c.id).slice(0, 4)),
  ];
  const clean = useCleanPhotos(candidates);
  const photo = (p) => clean?.[p.sku] || null;
  const pick = (filter) => candidates.filter((p) => filter(p) && photo(p));
  const badmintonRackets = pick((p) => p.category === "racket" && p.sport === "Badminton");
  const tennisRackets = pick((p) => p.category === "racket" && p.sport === "Tennis");

  // Hero: the shop slide, then up to 3 badminton rackets and 1 tennis racket
  const slides = [{ kind: "shop", product: badmintonRackets[0] }, ...badmintonRackets.slice(0, 3).map((p) => ({ kind: "product", product: p })), ...tennisRackets.slice(0, 1).map((p) => ({ kind: "product", product: p }))];
  const used = new Set(slides.filter((s) => s.kind === "product").map((s) => s.product.sku));
  const featureBadminton = badmintonRackets.find((p) => !used.has(p.sku)) || badmintonRackets[0];
  const featureTennis = tennisRackets.find((p) => !used.has(p.sku)) || tennisRackets[0];

  const BEST_SELLERS = products.filter((p) => p.badge === "bestseller").slice(0, 4);
  const NEW_ARRIVALS = products.filter((p) => p.badge === "new" && p.category !== "racket").slice(0, 4);
  const LATEST = BEST_SELLERS.length || NEW_ARRIVALS.length ? [] : products.slice(-4).reverse();

  return (
    <div className="hm-root">
      <HeroSlider slides={slides} photo={photo} />

      {/* Shop facts strip */}
      <div style={{ background: T.surface, borderBottom: `1px solid ${T.line}` }}>
        <div className="hm-facts" style={{ ...wrap, display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap", padding: "14px 1.5rem" }}>
          <Fact icon="pin">Parit Raja, Batu Pahat, Johor</Fact>
          <Fact icon="clock">Mon – Sat · 11 AM – 7 PM</Fact>
          <Fact icon="tag">Stringing from RM {MIN_FEE.toFixed(0)}</Fact>
          <Fact icon="shield">Pay online · track every order</Fact>
        </div>
      </div>

      {/* Signed-in customers: points balance (and the daily +1 pop-up) */}
      <HomePoints />

      {products.length > 0 && <BrowseBySport products={products} pics={{ Badminton: badmintonRackets[2] || badmintonRackets[0], Tennis: tennisRackets[1] || tennisRackets[0] }} photo={photo} />}

      {products.length > 0 && <ShopByCategory products={products} pick={pick} photo={photo} />}

      {/* Product feature blocks, alternating sides */}
      {featureBadminton && <FeatureBlock eyebrow="New badminton" product={featureBadminton} photo={photo} />}
      {featureTennis && <FeatureBlock eyebrow="New tennis" product={featureTennis} photo={photo} flip />}

      {/* Product grids */}
      {products.length > 0 && (
        <section style={{ ...wrap, padding: "4.5rem 1.5rem", display: "flex", flexDirection: "column", gap: "4rem" }}>
          {BEST_SELLERS.length > 0 && <ProductGrid eyebrow="Most popular" title="Best sellers" products={BEST_SELLERS} />}
          {NEW_ARRIVALS.length > 0 && <ProductGrid eyebrow="Just added" title="New arrivals" products={NEW_ARRIVALS} />}
          {LATEST.length > 0 && <ProductGrid eyebrow="In the shop" title="Latest products" products={LATEST} />}
        </section>
      )}

      <ServicesBand />

      <RacketFinder product={badmintonRackets[1] || badmintonRackets[0]} photo={photo} />

      <style>{HOME_CSS}</style>
    </div>
  );
}

// ── Hero: full-width slides, text on a dark panel, the racket on a light angled panel ──
function HeroSlider({ slides, photo }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const at = count ? index % count : 0;

  useEffect(() => {
    if (count < 2 || paused) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    const t = setTimeout(() => setIndex((i) => (i + 1) % count), SLIDE_MS);
    return () => clearTimeout(t);
  }, [index, count, paused]);

  const go = (n) => setIndex((n + count) % count);

  return (
    <section
      className="hm-hero"
      aria-roledescription="carousel"
      aria-label="Featured"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      style={{ position: "relative", background: DARK, color: "#fff", overflow: "hidden" }}
    >
      {slides.map((s, i) => (
        <Slide key={s.kind + i} slide={s} url={s.product ? photo(s.product) : null} active={i === at} position={`${i + 1} of ${count}`} />
      ))}

      {count > 1 && (
        <div className="hm-hero-controls" style={{ position: "absolute", left: 0, right: 0, bottom: 22, pointerEvents: "none" }}>
          <div style={{ ...wrap, display: "flex", alignItems: "center", gap: 14, padding: "0 1.5rem" }}>
            <button type="button" className="hm-hero-arrow" onClick={() => go(at - 1)} aria-label="Previous slide" style={arrowStyle}>
              <Icon name="chevronLeft" size={18} />
            </button>
            <div style={{ display: "flex", gap: 8, pointerEvents: "auto" }}>
              {slides.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => go(i)}
                  aria-label={`Slide ${i + 1}`}
                  aria-current={i === at}
                  className="hm-dot"
                  style={{ width: i === at ? 34 : 14, height: 3, padding: 0, border: 0, background: i === at ? "#fff" : "rgba(255,255,255,0.35)", cursor: "pointer", transition: "width .3s ease, background .3s ease" }}
                />
              ))}
            </div>
            <button type="button" className="hm-hero-arrow" onClick={() => go(at + 1)} aria-label="Next slide" style={arrowStyle}>
              <Icon name="chevronRight" size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function Slide({ slide, url, active, position }) {
  const p = slide.product;
  const shop = slide.kind === "shop";
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={position}
      aria-hidden={!active}
      className={`hm-slide${active ? " hm-slide-on" : ""}`}
      style={{ position: active ? "relative" : "absolute", inset: 0, opacity: active ? 1 : 0, visibility: active ? "visible" : "hidden", transition: "opacity .6s ease, visibility .6s" }}
    >
      {/* light angled panel with the racket */}
      <div className="hm-slide-panel" style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: "52%", background: PANEL, clipPath: "polygon(18% 0, 100% 0, 100% 100%, 0 100%)" }}>
        <Shot url={url} className="hm-slide-img" style={{ inset: "8% 6% 12% 22%", width: "72%", height: "80%" }} />
      </div>
      <div className="hm-slide-inner" style={{ ...wrap, position: "relative", minHeight: "clamp(440px, 46vw, 560px)", display: "flex", alignItems: "center", padding: "3.5rem 1.5rem 4.5rem" }}>
        <div className="hm-slide-text" style={{ maxWidth: 480 }}>
          <p style={{ ...eyebrow, color: "rgba(255,255,255,0.7)" }}>{shop ? "VSE Sport Centre · Parit Raja" : `${p.badge === "bestseller" ? "Best seller" : "New"} ${p.sport}`}</p>
          {shop ? (
            <h1 style={heroTitle}>
              Gear up.
              <br />
              String up.
              <br />
              Play on.
            </h1>
          ) : (
            <h2 style={heroTitle}>{p.name}</h2>
          )}
          <p style={{ fontSize: 16, lineHeight: 1.65, color: "rgba(255,255,255,0.78)", margin: "0 0 2rem" }}>
            {shop ? "Badminton and tennis rackets, strings and accessories, plus same-day racket stringing in Parit Raja. Shop online or book your stringing slot." : firstSentence(p.description)}
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            {shop ? (
              <>
                <Link to="/products" className="hm-btn-light" style={lightButton} tabIndex={active ? 0 : -1}>
                  Shop now
                </Link>
                <Link to="/booking" className="hm-btn-outline" style={outlineButton} tabIndex={active ? 0 : -1}>
                  Book stringing
                </Link>
              </>
            ) : (
              <>
                <Link to={`/products/${p.sku}`} className="hm-btn-light" style={lightButton} tabIndex={active ? 0 : -1}>
                  Learn more
                </Link>
                <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.02em" }}>RM {priceOf(p).toFixed(2)}</span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Browse by sport: two big image tiles ──
function BrowseBySport({ products, pics, photo }) {
  const sports = ["Badminton", "Tennis"]
    .map((sport) => ({ sport, count: products.filter((p) => p.sport === sport).length, pic: pics[sport] }))
    .filter((s) => s.count > 0);
  return (
    <section style={{ ...wrap, padding: "4.5rem 1.5rem 0" }}>
      <Heading eyebrow="Find your game" title="Browse by sport" />
      <div className="hm-sports" style={{ display: "grid", gridTemplateColumns: `repeat(${sports.length}, minmax(0, 1fr))`, gap: "1rem" }}>
        {sports.map((s) => (
          <Link key={s.sport} to={`/products?sport=${s.sport}`} className="hm-tile" style={{ position: "relative", display: "block", aspectRatio: "16 / 9", background: PANEL, overflow: "hidden", textDecoration: "none" }}>
            {s.pic && <Shot url={photo(s.pic)} style={{ inset: "6% 4% 6% 40%", width: "56%", height: "88%" }} />}
            <span style={{ position: "absolute", left: 28, bottom: 26 }}>
              <span style={{ ...eyebrow, display: "block", marginBottom: 6 }}>{s.count} products</span>
              <span style={{ display: "block", fontSize: "clamp(26px, 3.4vw, 38px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.02em", color: T.ink, lineHeight: 1 }}>{s.sport}</span>
              <span className="hm-more" style={moreLink}>
                Shop {s.sport.toLowerCase()} <Icon name="arrowRight" size={15} />
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

// ── Shop by category: square grey tiles with a product photo ──
function ShopByCategory({ products, pick, photo }) {
  const cats = CATEGORIES.map((c) => {
    // rackets: a badminton one first
    const list = pick((p) => p.category === c.id).sort((a, b) => (a.sport === "Badminton" ? 0 : 1) - (b.sport === "Badminton" ? 0 : 1));
    return { ...c, count: products.filter((p) => p.category === c.id).length, pic: list[0] };
  }).filter((c) => c.count > 0);
  return (
    <section style={{ ...wrap, padding: "4rem 1.5rem 4.5rem" }}>
      <Heading eyebrow="Everything for court" title="Shop by category" link={{ to: "/products", text: "All products" }} />
      <div className="hm-cats" style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(cats.length, 8)}, minmax(0, 1fr))`, gap: "1rem" }}>
        {cats.map((c) => (
          <Link key={c.id} to={`/products?category=${c.id}`} className="hm-tile" style={{ display: "block", textDecoration: "none" }}>
            <span style={{ position: "relative", display: "block", aspectRatio: "4 / 5", background: PANEL, overflow: "hidden" }}>
              {c.pic && <Shot url={photo(c.pic)} style={{ inset: "10%", width: "80%", height: "80%" }} />}
            </span>
            <span style={{ display: "block", marginTop: 10, fontSize: 14, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", color: T.ink }}>{c.name}</span>
            <span style={{ display: "block", fontSize: 12, color: T.muted, marginTop: 2 }}>{c.count} items</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

// ── Feature block: product on an angled panel on one side, text on the other ──
function FeatureBlock({ eyebrow: label, product: p, photo, flip }) {
  return (
    <section style={{ background: flip ? T.surface : T.subtle, borderTop: `1px solid ${T.line}` }}>
      <div className="hm-feature" style={{ ...wrap, display: "grid", gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 0.9fr)", gap: "3rem", alignItems: "center", padding: "4.5rem 1.5rem" }}>
        <Link
          to={`/products/${p.sku}`}
          className="hm-tile hm-feature-pic"
          aria-label={p.name}
          style={{ order: flip ? 2 : 0, position: "relative", display: "block", aspectRatio: "5 / 4", background: PANEL, clipPath: flip ? "polygon(0 0, 100% 0, 88% 100%, 0 100%)" : "polygon(12% 0, 100% 0, 100% 100%, 0 100%)", overflow: "hidden" }}
        >
          <Shot url={photo(p)} style={{ inset: "8%", width: "84%", height: "84%" }} />
        </Link>
        <div>
          <p style={{ ...eyebrow, color: T.brand }}>{label}</p>
          <h2 style={{ fontSize: "clamp(28px, 3.6vw, 42px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.01em", lineHeight: 1.05, color: T.ink, margin: "10px 0 16px" }}>{p.name}</h2>
          <p style={{ fontSize: 16, lineHeight: 1.7, color: T.text, margin: "0 0 1.5rem" }}>{firstSentence(p.description)}</p>
          <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
            <Link to={`/products/${p.sku}`} className="hm-btn-dark" style={darkButton}>
              Learn more
            </Link>
            <span style={{ fontSize: 16, fontWeight: 700, color: T.ink }}>RM {priceOf(p).toFixed(2)}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function ProductGrid({ eyebrow: label, title, products }) {
  return (
    <div>
      <Heading eyebrow={label} title={title} link={{ to: "/products", text: "View all" }} />
      <div className="hm-products" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "1rem" }}>
        {products.map((p) => (
          <ProductCard key={p.sku} product={p} />
        ))}
      </div>
    </div>
  );
}

// ── Services: dark full-width band ──
function ServicesBand() {
  return (
    <section style={{ background: DARK, color: "#fff" }}>
      <div className="hm-feature" style={{ ...wrap, display: "grid", gridTemplateColumns: "minmax(0, 0.9fr) minmax(0, 1.1fr)", gap: "3rem", padding: "4.5rem 1.5rem" }}>
        <div>
          <p style={{ ...eyebrow, color: "rgba(255,255,255,0.65)" }}>Workshop</p>
          <h2 style={{ fontSize: "clamp(28px, 3.6vw, 42px)", fontWeight: 800, textTransform: "uppercase", lineHeight: 1.05, margin: "10px 0 16px" }}>Stringing & repairs</h2>
          <p style={{ fontSize: 16, lineHeight: 1.7, color: "rgba(255,255,255,0.75)", margin: "0 0 2rem" }}>
            Book a drop-off hour online, choose your string and tension, and pay when you book. Repairs are priced from your photos first.
          </p>
          <ol style={{ listStyle: "none", padding: 0, margin: "0 0 2rem", display: "grid", gap: 14 }}>
            {HOW_IT_WORKS.map((s, i) => (
              <li key={s.title} style={{ display: "flex", gap: 14 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: "rgba(255,255,255,0.5)", minWidth: 22, paddingTop: 2 }}>0{i + 1}</span>
                <span>
                  <strong style={{ display: "block", fontSize: 14, textTransform: "uppercase", letterSpacing: "0.06em" }}>{s.title}</strong>
                  <span style={{ fontSize: 14, color: "rgba(255,255,255,0.7)" }}>{s.desc}</span>
                </span>
              </li>
            ))}
          </ol>
          <Link to="/booking" className="hm-btn-light" style={lightButton}>
            Book a service
          </Link>
        </div>
        <div style={{ display: "grid", gap: 1, background: "rgba(255,255,255,0.12)", alignSelf: "start" }}>
          {SERVICES.map((s) => (
            <Link key={s.id} to={`/booking?service=${s.id}`} className="hm-service-row" style={{ display: "flex", alignItems: "center", gap: 16, padding: "1.25rem 1.25rem", background: DARK, color: "#fff", textDecoration: "none" }}>
              <Icon name={s.icon} size={26} style={{ color: "rgba(255,255,255,0.8)", flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ display: "block", fontSize: 15, letterSpacing: "0.02em" }}>{s.label}</strong>
                <span style={{ fontSize: 13, color: "rgba(255,255,255,0.65)" }}>
                  {s.desc}
                  {s.duration && ` · takes ${s.duration}`}
                </span>
              </span>
              <span style={{ fontSize: 15, fontWeight: 700, whiteSpace: "nowrap" }}>
                <span style={{ fontWeight: 500, fontSize: 12, color: "rgba(255,255,255,0.6)" }}>from </span>RM {s.fee.toFixed(0)}
              </span>
              <span className="hm-row-arrow" style={{ display: "inline-flex", color: "rgba(255,255,255,0.5)" }}>
                <Icon name="chevronRight" size={18} />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Racket finder: closing banner to the quiz ──
function RacketFinder({ product: p, photo }) {
  return (
    <section style={{ ...wrap, padding: "4.5rem 1.5rem" }}>
      <div className="hm-finder" style={{ position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr) 260px", alignItems: "center", gap: "2rem", background: PANEL, padding: "2.5rem 2.75rem", overflow: "hidden" }}>
        <div>
          <p style={{ ...eyebrow, color: T.brand }}>Racket finder</p>
          <h2 style={{ fontSize: "clamp(24px, 3vw, 34px)", fontWeight: 800, textTransform: "uppercase", lineHeight: 1.1, color: T.ink, margin: "10px 0 12px" }}>Not sure which racket fits you?</h2>
          <p style={{ fontSize: 15, lineHeight: 1.7, color: T.text, margin: "0 0 1.5rem", maxWidth: 520 }}>
            Answer a few quick questions about how you play. We match you with a racket in our shop, with the balance, weight and string tension to look for.
          </p>
          <Link to="/recommendation" className="hm-btn-dark" style={darkButton}>
            Find my racket
          </Link>
        </div>
        {p && (
          <span className="hm-finder-img" style={{ position: "relative", display: "block", height: 220 }}>
            <Shot url={photo(p)} className="hm-finder-photo" style={{ inset: 0, width: "100%", height: "100%" }} />
          </span>
        )}
      </div>
    </section>
  );
}

function Heading({ eyebrow: label, title, link }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, marginBottom: "1.5rem", flexWrap: "wrap" }}>
      <div>
        <p style={{ ...eyebrow, color: T.brand }}>{label}</p>
        <h2 style={{ fontSize: "clamp(24px, 3vw, 32px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.02em", color: T.ink, margin: "8px 0 0", lineHeight: 1.1 }}>{title}</h2>
      </div>
      {link && (
        <Link to={link.to} className="hm-more" style={{ ...moreLink, marginTop: 0 }}>
          {link.text} <Icon name="arrowRight" size={15} />
        </Link>
      )}
    </div>
  );
}

function Fact({ icon, children }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: T.text }}>
      <Icon name={icon} size={16} style={{ color: T.brand }} />
      {children}
    </span>
  );
}

const wrap = { maxWidth: 1200, margin: "0 auto" };

const eyebrow = { margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", color: T.muted };

const heroTitle = { fontSize: "clamp(36px, 5.2vw, 62px)", fontWeight: 800, lineHeight: 1.02, letterSpacing: "0.005em", textTransform: "uppercase", margin: "14px 0 18px", color: "#fff" };

const buttonBase = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 46,
  padding: "0 28px",
  borderRadius: 2,
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  textDecoration: "none",
  transition: "background .15s ease, color .15s ease, border-color .15s ease",
};
const lightButton = { ...buttonBase, background: "#fff", color: DARK, border: "1.5px solid #fff" };
const outlineButton = { ...buttonBase, background: "transparent", color: "#fff", border: "1.5px solid rgba(255,255,255,0.7)" };
const darkButton = { ...buttonBase, background: T.brand, color: "#fff", border: `1.5px solid ${T.brand}` };

const moreLink = { display: "inline-flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 12, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: T.brand, textDecoration: "none" };

const arrowStyle = {
  pointerEvents: "auto",
  width: 34,
  height: 34,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  borderRadius: "50%",
  border: "1px solid rgba(255,255,255,0.4)",
  background: "transparent",
  color: "#fff",
  cursor: "pointer",
};

// Hover/focus states, animations and responsive rules (inline styles can't express these)
const HOME_CSS = `
  .hm-root a:focus-visible, .hm-root button:focus-visible { outline: 2px solid ${T.chart}; outline-offset: 3px; }

  .hm-btn-light:hover { background: transparent !important; color: #fff !important; }
  .hm-btn-outline:hover { background: #fff !important; color: ${DARK} !important; border-color: #fff !important; }
  .hm-btn-dark:hover { background: ${T.brandHover} !important; border-color: ${T.brandHover} !important; }
  .hm-hero-arrow:hover { background: rgba(255,255,255,0.12) !important; border-color: #fff !important; }
  .hm-service-row { transition: background .15s ease; }
  .hm-service-row:hover { background: #1C313B !important; }
  .hm-service-row:hover .hm-row-arrow { transform: translateX(3px); color: #fff !important; }
  .hm-row-arrow { transition: transform .15s ease; }

  .hm-tile-img, .hm-slide-img { transition: transform .5s ease; }
  .hm-tile:hover .hm-tile-img { transform: scale(1.05); }
  .hm-more svg { transition: transform .15s ease; }
  .hm-more:hover svg, .hm-tile:hover .hm-more svg { transform: translateX(4px); }

  .hm-slide-on .hm-slide-text { animation: hm-rise .7s ease both; }
  .hm-slide-on .hm-slide-img { animation: hm-slide-in .8s ease both; }
  @keyframes hm-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
  @keyframes hm-slide-in { from { opacity: 0; transform: translateX(40px); } to { opacity: 1; transform: none; } }

  @media (prefers-reduced-motion: reduce) {
    .hm-root *, .hm-root *::before, .hm-root *::after { animation: none !important; transition: none !important; }
  }

  @media (max-width: 860px) {
    .hm-slide-panel { position: relative !important; width: 100% !important; height: 240px; clip-path: none !important; }
    .hm-slide-img { inset: 6% 10% !important; width: 80% !important; height: 88% !important; }
    .hm-slide-inner { min-height: 0 !important; padding-top: 2rem !important; padding-bottom: 4.5rem !important; }
    .hm-feature { grid-template-columns: 1fr !important; gap: 2rem !important; padding-top: 3rem !important; padding-bottom: 3rem !important; }
    .hm-feature-pic { order: 0 !important; clip-path: none !important; }
    .hm-products { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
    .hm-cats { grid-template-columns: repeat(4, minmax(0, 1fr)) !important; }
    .hm-sports { grid-template-columns: 1fr !important; }
    .hm-finder { grid-template-columns: 1fr !important; padding: 2rem 1.5rem !important; }
    .hm-finder-img { height: 160px !important; }
    .hm-facts { justify-content: flex-start !important; }
  }
  @media (max-width: 520px) {
    .hm-cats { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
  }
`;
