// Strings & grips for the workshop, read from Products & stock: the shop's products in the "Strings" and "Grips"
// categories, one option per colour. Customers pick a brand and colour from the same stock on the booking page
// (stringing, and a racket repair's new string / grip), and on the product pages. To add a string or grip, a colour
// or stock, staff use Products & stock (add product / restock); this tab shows what customers can choose right now.
import { T, cardStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout } from "../components/ui";
import { SERVICES } from "../constants";

const LABOUR = SERVICES.find((s) => s.id === "stringing").fee;
const rm = (n) => `RM ${Number(n || 0).toFixed(2)}`;

const GROUPS = [
  { category: "string", sport: "Badminton", title: "Badminton strings", hint: "Stringing (badminton) and the racket-repair “Add string”" },
  { category: "string", sport: "Tennis", title: "Tennis strings", hint: "Stringing (tennis)" },
  { category: "grip", sport: null, title: "Grips", hint: "The racket-repair “Add grip” (badminton grips)" },
];

export function StringsPanel({ store, go }) {
  const products = store.products.filter((p) => p.isActive !== false);
  return (
    <>
      <div style={{ marginBottom: "1rem" }}>
        <Callout icon="info">
          Strings and grips come from <strong>Products &amp; stock</strong> (categories <em>Strings</em> and <em>Grips</em>, one option per colour). Customers
          only see colours that are in stock: stringing costs {rm(LABOUR)} labour per racket plus the string&apos;s shop price. A paid booking takes the string /
          grip out of stock; cancelling puts it back.
        </Callout>
      </div>
      {go && (
        <div style={{ marginBottom: "1rem" }}>
          <Button size="sm" variant="secondary" icon="bag" onClick={() => go("products")}>
            Add or restock in Products &amp; stock
          </Button>
        </div>
      )}
      <div className="mgr-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16, alignItems: "start" }}>
        {GROUPS.map((g) => (
          <StockGroup key={g.title} group={g} products={products.filter((p) => p.category === g.category && (!g.sport || p.sport === g.sport))} />
        ))}
      </div>
    </>
  );
}

function StockGroup({ group, products }) {
  return (
    <section style={{ ...cardStyle, padding: "1.1rem 1.2rem" }} aria-label={group.title}>
      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: T.ink }}>{group.title}</h3>
      <p style={{ margin: "2px 0 12px", fontSize: 12, color: T.muted }}>{group.hint}</p>
      {products.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: T.muted, display: "flex", alignItems: "center", gap: 6 }}>
          <Icon name="info" size={14} /> None yet. Add one in Products &amp; stock.
        </p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          {products.map((p) => (
            <li key={p.sku} style={{ borderTop: `1px solid ${T.line}`, paddingTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: T.ink }}>{p.name}</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: T.ink, whiteSpace: "nowrap" }}>{rm(p.salePrice ?? p.price)}</span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {p.variants.map((v) => (
                  <Badge key={v.id ?? v.label} tone={v.stock > 3 ? "success" : v.stock > 0 ? "warning" : "neutral"}>
                    {v.label}: {v.stock > 0 ? `${v.stock} in stock` : "out of stock"}
                  </Badge>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
