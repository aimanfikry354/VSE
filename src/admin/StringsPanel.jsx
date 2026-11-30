// Strings for the stringing service, managed in one place (Service bookings → Strings): add a string with its
// brand (any brand, with suggestions) and price for badminton or tennis, edit them, switch it available / out of
// stock, or remove it. The booking page reads the same list: a customer pays the labour (SERVICES stringing fee)
// + the string's price per racket, and can only pick strings that are available right now.
import { useState } from "react";
import { T, cardStyle } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout } from "../components/ui";
import { SERVICES, STRING_SPORTS } from "../constants";

const LABOUR = SERVICES.find((s) => s.id === "stringing").fee;
const rm = (n) => `RM ${Number(n || 0).toFixed(2)}`;
// "45", "45.5", "45.50" → a valid price; "" or anything else → null
const priceOf = (v) => (/^\d{1,4}(\.\d{1,2})?$/.test(String(v).trim()) ? Number(v) : null);

export function StringsPanel({ store }) {
  return (
    <>
      <div style={{ marginBottom: "1rem" }}>
        <Callout icon="info">
          Customers see these strings and prices when they book stringing: they pay {rm(LABOUR)} labour per racket plus the string&apos;s price.
          Type any brand to add a new one. Switch a string to <strong>Out of stock</strong> and it can&apos;t be booked until you switch it back.
          Bookings already made keep their string and price.
        </Callout>
      </div>
      <div className="ad-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16, alignItems: "start" }}>
        {STRING_SPORTS.map((sport) => (
          <SportStrings key={sport} sport={sport} strings={store.strings.filter((s) => s.sport === sport)} store={store} />
        ))}
      </div>
      {/* Brand suggestions for every brand box: the brands already used */}
      <datalist id="ad-string-brands">
        {[...new Set(store.strings.map((s) => s.brand).filter(Boolean))].sort().map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>
    </>
  );
}

function SportStrings({ sport, strings, store }) {
  const [brand, setBrand] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const available = strings.filter((s) => s.available).length;

  async function add(e) {
    e.preventDefault();
    setError("");
    if (!brand.trim()) return setError("Type the brand, e.g. Yonex.");
    if (!name.trim()) return setError("Type the string's name, e.g. Yonex Exbolt 63.");
    if (priceOf(price) === null) return setError("Type the string's price in RM, e.g. 45.00.");
    setSaving(true);
    try {
      await store.addString(sport, { brand: brand.trim(), name: name.trim(), price: priceOf(price) });
      setBrand("");
      setName("");
      setPrice("");
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  }

  return (
    <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }} aria-label={`${sport} strings`}>
      <header style={{ display: "flex", alignItems: "center", gap: 12, padding: "1rem 1.1rem", background: T.subtle, borderBottom: `1px solid ${T.line}` }}>
        <span style={{ width: 38, height: 38, borderRadius: 10, background: T.brandSoft, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon name={sport === "Tennis" ? "tennis" : "racket"} size={20} />
        </span>
        <div style={{ flex: 1 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: T.ink }}>{sport} strings</h3>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>
            {available} of {strings.length} available
          </p>
        </div>
      </header>

      <form onSubmit={add} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)", gap: 8, padding: "0.9rem 1.1rem", borderBottom: `1px solid ${T.line}` }}>
        <input
          aria-label={`New ${sport.toLowerCase()} string brand`}
          placeholder={sport === "Tennis" ? "Brand, e.g. Solinco" : "Brand, e.g. Yonex"}
          list="ad-string-brands"
          maxLength={40}
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          className="ui-input"
          style={inputStyle}
        />
        <input
          aria-label={`New ${sport.toLowerCase()} string`}
          placeholder={sport === "Tennis" ? "Name, e.g. Solinco Hyper-G" : "Name, e.g. Yonex Exbolt 63"}
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="ui-input"
          style={inputStyle}
        />
        <PriceInput label={`New ${sport.toLowerCase()} string price`} value={price} onChange={setPrice} />
        <Button type="submit" icon="plus" disabled={saving}>
          {saving ? "Adding…" : "Add string"}
        </Button>
      </form>
      {error && (
        <div style={{ padding: "0.75rem 1.1rem 0" }}>
          <Callout tone="danger" icon="alert">{error}</Callout>
        </div>
      )}

      <ul style={{ listStyle: "none", margin: 0, padding: "0.25rem 0" }}>
        {strings.length === 0 && <li style={{ padding: "1.25rem 1.1rem", fontSize: 13, color: T.muted }}>No strings yet. Customers can't book {sport.toLowerCase()} stringing until you add one.</li>}
        {strings.map((s) => (
          <StringRow key={s.id} string={s} store={store} />
        ))}
      </ul>
    </section>
  );
}

function StringRow({ string: s, store }) {
  const [editing, setEditing] = useState(false);
  const [brand, setBrand] = useState(s.brand);
  const [name, setName] = useState(s.name);
  const [price, setPrice] = useState(s.price.toFixed(2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action) {
    setError("");
    setBusy(true);
    try {
      await action();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(e) {
    e.preventDefault();
    if (!brand.trim() || !name.trim()) return setError("Brand and name can't be empty.");
    if (priceOf(price) === null) return setError("Type the price in RM, e.g. 45.00.");
    const patch = { brand: brand.trim(), name: name.trim(), price: priceOf(price) };
    if (patch.brand === s.brand && patch.name === s.name && patch.price === s.price) return setEditing(false);
    if (await run(() => store.updateString(s.id, patch))) setEditing(false);
  }

  function cancel() {
    setBrand(s.brand);
    setName(s.name);
    setPrice(s.price.toFixed(2));
    setError("");
    setEditing(false);
  }

  function remove() {
    if (window.confirm(`Remove ${s.name} from the ${s.sport.toLowerCase()} list? Bookings already made keep it.`)) run(() => store.removeString(s.id));
  }

  return (
    <li style={{ padding: "0.6rem 1.1rem", borderTop: `1px solid ${T.line}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {editing ? (
          <form onSubmit={save} style={{ flex: 1, display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)", gap: 6 }}>
            <input aria-label="Brand" list="ad-string-brands" maxLength={40} value={brand} onChange={(e) => setBrand(e.target.value)} className="ui-input" style={{ ...inputStyle, padding: "7px 10px" }} />
            <input aria-label="String name" autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className="ui-input" style={{ ...inputStyle, padding: "7px 10px" }} />
            <PriceInput label="Price" value={price} onChange={setPrice} compact />
            <div style={{ display: "flex", gap: 6 }}>
              <Button type="submit" size="sm" disabled={busy}>
                Save
              </Button>
              <Button size="sm" variant="secondary" onClick={cancel}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <>
            <span style={{ flex: 1, minWidth: 0 }}>
              {s.brand && <span style={{ display: "block", fontSize: 10.5, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: T.muted }}>{s.brand}</span>}
              <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: s.available ? T.ink : T.muted, textDecoration: s.available ? "none" : "line-through" }}>{s.name}</span>
            </span>
            <span style={{ fontSize: 14, fontWeight: 700, color: T.ink, whiteSpace: "nowrap" }} title={`Customer pays ${rm(LABOUR + s.price)} per racket`}>
              {rm(s.price)}
            </span>
            <AvailabilitySwitch available={s.available} disabled={busy} onChange={(v) => run(() => store.updateString(s.id, { available: v }))} label={s.name} />
            <button type="button" className="ad-icon-btn" onClick={() => setEditing(true)} aria-label={`Edit ${s.name}`} title="Edit brand, name or price" style={iconButton}>
              <Icon name="pencil" size={15} />
            </button>
            <button type="button" className="ad-icon-btn" onClick={remove} disabled={busy} aria-label={`Remove ${s.name}`} title="Remove" style={{ ...iconButton, color: T.danger }}>
              <Icon name="trash" size={15} />
            </button>
          </>
        )}
      </div>
      {error && <p style={{ margin: "6px 0 0", fontSize: 12, color: T.danger }}>{error}</p>}
    </li>
  );
}

// "RM [ 45.00 ]"
function PriceInput({ label, value, onChange, compact }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 6, ...inputStyle, padding: compact ? "0 10px" : "0 12px", cursor: "text" }}>
      <span style={{ fontSize: 13, fontWeight: 600, color: T.muted }}>RM</span>
      <input
        aria-label={label}
        inputMode="decimal"
        placeholder="0.00"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
        style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", color: T.ink, fontSize: 14, padding: compact ? "7px 0" : "10px 0" }}
      />
    </label>
  );
}

// A labelled on/off switch: "Available" (green) or "Out of stock"
function AvailabilitySwitch({ available, disabled, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={available}
      aria-label={`${label} available`}
      disabled={disabled}
      onClick={() => onChange(!available)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "4px 10px 4px 4px",
        borderRadius: 999,
        border: `1px solid ${available ? "#BBF7D0" : T.line}`,
        background: available ? T.successSoft : T.subtle,
        color: available ? T.success : T.muted,
        fontSize: 12,
        fontWeight: 600,
        cursor: disabled ? "wait" : "pointer",
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ position: "relative", width: 30, height: 18, borderRadius: 999, background: available ? T.success : T.lineStrong, transition: "background .15s ease" }}>
        <span style={{ position: "absolute", top: 2, left: available ? 14 : 2, width: 14, height: 14, borderRadius: "50%", background: "#fff", transition: "left .15s ease" }} />
      </span>
      {available ? "Available" : "Out of stock"}
    </button>
  );
}

const inputStyle = {
  flex: 1,
  minWidth: 0,
  padding: "10px 12px",
  borderRadius: 10,
  border: `1px solid ${T.line}`,
  background: T.surface,
  color: T.ink,
  fontSize: 14,
  outline: "none",
};

const iconButton = {
  width: 30,
  height: 30,
  borderRadius: 8,
  border: `1px solid ${T.line}`,
  background: T.surface,
  color: T.muted,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};
