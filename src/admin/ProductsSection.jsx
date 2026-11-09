// Products & stock — one page for staff (and the boss in "Do staff work"): see stock per option, restock,
// add / duplicate / edit products (including prices) and remove them. Every price change is kept in the
// price history and the activity log. Stock changes go through Restock so each one is recorded.
// The add form fills in what it can: SKU from brand + name, sport from category, option presets,
// spec names per category, a suggested price from cost + markup, and the photos in the same step
// (up to MAX_PRODUCT_PHOTOS; the first is the main photo, the rest show in the product page gallery).
import { useEffect, useRef, useState } from "react";
import { MAX_PRODUCT_PHOTOS } from "../constants";
import { T, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, Chip, Drawer, EmptyState, Field, Modal, Tabs } from "../components/ui";
import { BRANDS, CATEGORIES, SPORTS, brandName, brandSlug, categoryName, finalPrice, hasOptions } from "../data/catalog";
import { useCatalog } from "../data/CatalogContext";
import { ProductImage } from "../shop/ShopUI";
import { TODAY, costPrice, supplierFor } from "./adminData";
import { ExportButton, SearchBox, SectionHeader, Select, Table, TableWrap, Td, Th } from "./AdminUI";
import { downloadCSV, fmtDate, relativeDay, rm } from "./format";
import { loadMarkup, makeSku, optionPresets, saveMarkup, specTemplate, specsWithFit, sportForCategory, suggestedPrice } from "./productHelpers";
import { LOW_STOCK } from "./useAdminStore";

export function ProductsSection({ store }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [level, setLevel] = useState("all");
  // { mode: "new" } | { mode: "edit", product } | { mode: "duplicate", product }
  const [editing, setEditing] = useState(null);
  const [restocking, setRestocking] = useState(null);
  const [history, setHistory] = useState(null);
  const [removing, setRemoving] = useState(null);

  const q = search.trim().toLowerCase();
  const base = store.products.filter(
    (p) => (category === "all" || p.category === category) && (!q || `${p.name} ${p.sku} ${brandName(p.brand)}`.toLowerCase().includes(q))
  );
  const isOut = (p) => p.variants.some((v) => v.stock <= 0);
  const isLow = (p) => p.variants.some((v) => v.stock < LOW_STOCK);
  const levelTabs = [
    { id: "all", label: "All", count: base.length },
    { id: "low", label: "Low stock", count: base.filter(isLow).length },
    { id: "out", label: "Out of stock", count: base.filter(isOut).length },
    { id: "hidden", label: "Hidden", count: base.filter((p) => p.isActive === false).length },
  ];
  const rows = base.filter((p) => (level === "all" ? true : level === "low" ? isLow(p) : level === "out" ? isOut(p) : p.isActive === false));

  function exportCSV() {
    downloadCSV(
      "vse-products-stock.csv",
      ["SKU", "Product", "Brand", "Category", "Option", "Stock", "Last restocked", "Cost price (RM)", "Selling price (RM)", "In shop"],
      store.products.flatMap((p) =>
        p.variants.map((v) => [
          p.sku,
          p.name,
          brandName(p.brand),
          categoryName(p.category, true),
          v.label,
          v.stock,
          fmtDate(store.lastRestocked(p.sku)),
          costPrice(p)?.toFixed(2) ?? "",
          finalPrice(p).toFixed(2),
          p.isActive === false ? "Hidden" : "Visible",
        ])
      )
    );
  }

  return (
    <>
      <SectionHeader
        title="Products & stock"
        subtitle="Stock per size, grip or colour, prices and product details. Changes appear in the shop straight away."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {store.products.length > 0 && <ExportButton onClick={exportCSV} />}
            <Button icon="plus" onClick={() => setEditing({ mode: "new" })}>
              Add product
            </Button>
          </div>
        }
      />

      {store.products.length === 0 ? (
        <TableWrap>
          <EmptyState
            icon="bag"
            title="No products yet"
            text="Add your first product — it appears in the shop as soon as you save it."
            action={<Button icon="plus" onClick={() => setEditing({ mode: "new" })}>Add product</Button>}
          />
        </TableWrap>
      ) : (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: "1rem" }}>
            <SearchBox value={search} onChange={setSearch} placeholder="Search product, SKU or brand…" />
            <Select
              value={category}
              onChange={setCategory}
              label="Category"
              options={[{ value: "all", label: "All categories" }, ...CATEGORIES.map((c) => ({ value: c.id, label: c.name }))]}
            />
            <Tabs tabs={levelTabs} active={level} onChange={setLevel} />
          </div>

          <TableWrap maxHeight="70vh">
            <Table minWidth={960}>
              <thead>
                <tr>
                  <Th>Product</Th>
                  <Th>Options & stock</Th>
                  <Th align="right">Price</Th>
                  <Th>Last restocked</Th>
                  <Th align="right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <Td colSpan={5} muted style={{ textAlign: "center", padding: "2rem" }}>No products match these filters.</Td>
                  </tr>
                )}
                {rows.map((p) => {
                  const last = store.lastRestocked(p.sku);
                  return (
                    <tr key={p.sku} className="ad-row">
                      <Td>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <span style={{ width: 44, height: 44, borderRadius: 8, overflow: "hidden", border: `1px solid ${T.line}`, flexShrink: 0 }}>
                            <ProductImage product={p} size="sm" />
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <span style={{ fontWeight: 600, color: T.ink }}>{p.name}</span>
                            {p.isActive === false && (
                              <span style={{ marginLeft: 8 }}>
                                <Badge tone="neutral">Hidden from shop</Badge>
                              </span>
                            )}
                            <div style={{ fontSize: 12, color: T.faint }}>
                              {p.sku} · {brandName(p.brand)} · {categoryName(p.category, true)}
                            </div>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxWidth: 260 }}>
                          {p.variants.map((v) => (
                            <span key={v.label} style={stockChip(v.stock)}>
                              {v.label === "Standard" ? "Stock" : v.label}: <strong>{v.stock}</strong>
                            </span>
                          ))}
                        </div>
                      </Td>
                      <Td align="right" num>
                        <strong style={{ color: p.salePrice ? T.danger : T.ink }}>{rm(finalPrice(p))}</strong>
                        {p.salePrice && <div style={{ fontSize: 12, color: T.faint, textDecoration: "line-through" }}>{rm(p.price)}</div>}
                      </Td>
                      <Td muted>
                        {fmtDate(last)}
                        {last && <div style={{ fontSize: 12, color: T.faint }}>{relativeDay(last)}</div>}
                        <button type="button" onClick={() => setHistory(p)} style={linkButton}>
                          View history
                        </button>
                      </Td>
                      <Td align="right">
                        <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                          <Button size="sm" icon="plus" onClick={() => setRestocking(p)}>
                            Restock
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => setEditing({ mode: "edit", product: p })}>
                            Edit
                          </Button>
                          <Button size="sm" variant="secondary" title="Copy this product to start a similar one" onClick={() => setEditing({ mode: "duplicate", product: p })}>
                            Duplicate
                          </Button>
                          <button type="button" className="ad-icon-btn" aria-label={`Remove ${p.name}`} title="Remove product" onClick={() => setRemoving(p)} style={iconButton}>
                            <Icon name="trash" size={16} />
                          </button>
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </TableWrap>
        </>
      )}

      {editing && (
        <ProductFormModal
          key={editing.mode + (editing.product?.sku ?? "")}
          product={editing.mode === "edit" ? editing.product : null}
          template={editing.mode === "duplicate" ? editing.product : null}
          store={store}
          onClose={() => setEditing(null)}
        />
      )}
      {restocking && <RestockModal key={restocking.sku} product={restocking} store={store} onClose={() => setRestocking(null)} />}
      {history && <StockHistoryDrawer product={history} store={store} onClose={() => setHistory(null)} />}
      {removing && <RemoveProductModal product={removing} store={store} onClose={() => setRemoving(null)} />}
    </>
  );
}

// ===================================================================
// Add / duplicate / edit form
// ===================================================================

function ProductFormModal({ product, template, store, onClose }) {
  const isNew = !product;
  const source = product || template; // what the form starts from
  // Keep the latest saved version (e.g. after an image upload) in view
  const current = isNew ? null : store.products.find((p) => p.sku === product.sku) || product;

  const startCategory = source?.category ?? CATEGORIES[0].id;
  const startSport = source?.sport ?? SPORTS[0];
  const [form, setForm] = useState(() => ({
    name: source?.name ?? "",
    sku: product?.sku ?? "",
    brand: source ? brandName(source.brand) : BRANDS[0].name, // the brand as typed / picked (a name)
    category: startCategory,
    sport: startSport,
    badge: product?.badge ?? "",
    description: source?.description ?? "",
    costPrice: source?.costPrice != null ? String(source.costPrice) : "",
    markup: String(loadMarkup()),
    price: source ? String(source.price) : "",
    salePrice: source?.salePrice != null ? String(source.salePrice) : "",
    isActive: product?.isActive !== false,
  }));
  const [skuAuto, setSkuAuto] = useState(isNew); // generate the SKU until staff type their own
  const [variants, setVariants] = useState(() =>
    template ? template.variants.map((v) => ({ label: v.label, stock: "0" })) : [{ label: "Standard", stock: "0" }]
  ); // new products only
  const [newOptions, setNewOptions] = useState([]); // existing products: option labels to add
  const [specs, setSpecs] = useState(() => {
    if (source?.specs?.length) return source.specs.map(([l, v]) => [l, v]);
    const names = specTemplate(startCategory, startSport);
    return names.length ? names.map((l) => [l, ""]) : [["", ""]];
  });
  // Racket quiz details (badminton rackets only) — see src/recommendation.js
  const [inQuiz, setInQuiz] = useState(() => (source ? Boolean(source.fit) || !product : true));
  const [fit, setFit] = useState(() =>
    source?.fit ? { ...source.fit, ...source.fit.strengths } : { balance: "", weight: "4U", flex: "", levels: [], power: 3, control: 3, speed: 3 }
  );
  const [moreOpen, setMoreOpen] = useState(!isNew || Boolean(template));
  const [newPhotos, setNewPhotos] = useState([]); // [{ file, url }] chosen before saving a new product; the first is the main photo
  const [reusePhoto, setReusePhoto] = useState(Boolean(template?.image?.startsWith("/uploads/")));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState({ text: "", error: false });

  // Free the photo previews when the form closes
  const previewUrls = useRef(new Set());
  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  // Brand: pick a known one or type a new one (added to MySQL when the product is saved)
  const { brands } = useCatalog();
  const brandText = form.brand.replace(/\s+/g, " ").trim();
  const knownBrand = brands.find((b) => b.name.toLowerCase() === brandText.toLowerCase() || b.id === brandText.toLowerCase());
  const brandId = knownBrand ? knownBrand.id : brandSlug(brandText);
  const isNewBrand = Boolean(brandText) && !knownBrand;
  const isRacket = form.sport === "Badminton" && form.category === "racket";
  const existingSkus = store.products.map((p) => p.sku);
  const sku = isNew ? (skuAuto ? makeSku(brandId || "vse", form.name, existingSkus) : form.sku) : product.sku;
  const suggestion = suggestedPrice(form.costPrice, form.markup);
  const presets = optionPresets(form.category, form.sport);
  const specsUntouched = specs.every(([, v]) => !v.trim());

  // Category / sport changes: pick the sport where obvious, and swap in that category's spec names
  function changeType(category, sport) {
    const nextSport = sportForCategory(category, sport);
    set({ category, sport: nextSport });
    if (specsUntouched) {
      const names = specTemplate(category, nextSport);
      setSpecs(names.length ? names.map((l) => [l, ""]) : [["", ""]]);
    }
  }

  function applyPreset(labels) {
    if (!isNew) {
      const have = new Set([...current.variants.map((v) => v.label), ...newOptions]);
      setNewOptions((prev) => [...prev, ...labels.filter((l) => !have.has(l))]);
      return;
    }
    setVariants((prev) => {
      const onlyDefault = prev.length === 1 && (!prev[0].label.trim() || prev[0].label === "Standard") && !(Number(prev[0].stock) > 0);
      const base = onlyDefault ? [] : prev;
      const have = new Set(base.map((v) => v.label));
      return [...base, ...labels.filter((l) => !have.has(l)).map((label) => ({ label, stock: "0" }))];
    });
  }

  function choosePhotos(fileList) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const room = MAX_PRODUCT_PHOTOS - newPhotos.length;
    const added = files.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }));
    added.forEach((p) => previewUrls.current.add(p.url));
    setNewPhotos((prev) => [...prev, ...added]);
    setReusePhoto(false);
    setUploadMsg(files.length > room ? { text: `Only ${MAX_PRODUCT_PHOTOS} photos per product — the extra ones were left out.`, error: true } : { text: "", error: false });
  }

  // New product, before saving: reorder or drop chosen photos
  function makeNewMain(i) {
    setNewPhotos((prev) => [prev[i], ...prev.filter((_, j) => j !== i)]);
  }
  function dropNewPhoto(i) {
    setNewPhotos((prev) => prev.filter((_, j) => j !== i));
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!brandText) {
      setError("Enter the brand — pick one from the list or type a new one.");
      return;
    }
    if (isNew && !sku) {
      setError("Enter the product name first — the SKU is made from it.");
      return;
    }
    const payload = {
      sku: sku.trim().toUpperCase(),
      name: form.name,
      brand: knownBrand ? knownBrand.id : brandText,
      category: form.category,
      sport: form.sport,
      badge: form.badge || null,
      description: form.description,
      costPrice: form.costPrice === "" ? null : form.costPrice,
      specs: specsWithFit(specs, isRacket && inQuiz ? fit : null).filter(([l, v]) => l.trim() && v.trim()),
      fit: isRacket && inQuiz ? fit : null,
    };
    if (isNew) {
      payload.price = form.price;
      payload.salePrice = form.salePrice === "" ? null : form.salePrice;
      payload.variants = variants.filter((v) => v.label.trim()).map((v) => ({ label: v.label.trim(), stock: Number(v.stock) || 0 }));
      if (template && reusePhoto) {
        payload.image = template.image;
        payload.images = (template.photos || []).map((p) => p.url);
      }
    } else {
      payload.isActive = form.isActive;
      payload.newVariants = newOptions.map((o) => o.trim()).filter(Boolean);
      payload.price = form.price;
      payload.salePrice = form.salePrice === "" ? null : form.salePrice;
    }
    setSaving(true);
    try {
      await store.saveProduct(payload, isNew);
      if (Number(form.markup) >= 0) saveMarkup(form.markup);
    } catch (err) {
      setError(err.message);
      setSaving(false);
      return;
    }
    // The product exists now; upload the photos chosen in the form (the first one becomes the main photo)
    if (isNew && newPhotos.length) {
      try {
        await store.uploadImages(payload.sku, newPhotos.map((p) => p.file));
      } catch (err) {
        window.alert(`${form.name} was saved, but the photos couldn't be uploaded: ${err.message}\nYou can add them with Edit → Add photos.`);
      }
    }
    onClose();
  }

  // Existing product: every photo change is saved straight away
  async function photoAction(action, done) {
    setUploading(true);
    setUploadMsg({ text: "", error: false });
    try {
      await action();
      setUploadMsg({ text: done, error: false });
    } catch (err) {
      setUploadMsg({ text: err.message, error: true });
    }
    setUploading(false);
  }

  function addPhotos(fileList) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const n = files.length;
    photoAction(() => store.uploadImages(product.sku, files), `${n} photo${n === 1 ? "" : "s"} added.`);
  }

  function removePhoto(photoId) {
    if (!window.confirm(photoId == null ? "Remove the main photo? The next photo becomes the main one." : "Remove this photo?")) return;
    photoAction(() => store.removeImage(product.sku, photoId), "Photo removed.");
  }

  const title = template ? `Duplicate ${template.name}` : isNew ? "Add a product" : `Edit ${product.name}`;
  const subtitle = template
    ? "Everything is copied except stock. Change what's different (name, options, price) and save."
    : isNew
      ? "Only the basics are needed — everything else is filled in or optional."
      : `SKU ${product.sku} · stock is managed in Inventory.`;

  return (
    <Modal onClose={onClose} maxWidth={780}>
      <h2 style={{ fontSize: 20, fontWeight: 700, color: T.ink, margin: 0, paddingRight: 40 }}>{title}</h2>
      <p style={{ fontSize: 14, color: T.muted, margin: "4px 0 1.25rem" }}>{subtitle}</p>

      {error && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="danger" icon="alert">{error}</Callout>
        </div>
      )}

      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        {/* ── Basics ── */}
        <FormSection title="Basics">
          <Field label="Product name" placeholder="e.g. Yonex Astrox 77 Pro" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          <div className="ad-form-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}>
            <div>
              <Field
                label="Brand"
                list="brand-options"
                placeholder="Pick or type a brand"
                autoComplete="off"
                maxLength={50}
                value={form.brand}
                onChange={(e) => set({ brand: e.target.value })}
                hint={isNewBrand ? `New brand — "${brandText}" is added when you save.` : "Pick from the list or type a new one."}
              />
              <datalist id="brand-options">
                {[...brands].sort((a, b) => a.name.localeCompare(b.name)).map((b) => (
                  <option key={b.id} value={b.name} />
                ))}
              </datalist>
            </div>
            <LabeledSelect label="Category" value={form.category} onChange={(v) => changeType(v, form.sport)} options={CATEGORIES.map((c) => ({ value: c.id, label: c.single }))} />
            <LabeledSelect label="Sport" value={form.sport} onChange={(v) => changeType(form.category, v)} options={SPORTS} />
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
            <Field
              label={isNew && skuAuto ? "SKU (made automatically)" : "SKU"}
              placeholder="Type the product name first"
              value={sku}
              disabled={!isNew}
              onChange={(e) => {
                setSkuAuto(false);
                set({ sku: e.target.value.toUpperCase() });
              }}
              hint={isNew ? "Change it if you use your own codes. Capital letters, numbers and dashes." : undefined}
              style={{ flex: "1 1 260px" }}
            />
            {isNew && !skuAuto && (
              <Button variant="ghost" size="sm" icon="refresh" onClick={() => setSkuAuto(true)} style={{ marginBottom: 26 }}>
                Back to automatic
              </Button>
            )}
          </div>
          <p style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.muted, margin: 0 }}>
            <Icon name="package" size={14} /> Supplier for {brandText || "this brand"}: <strong style={{ color: T.text }}>{supplierFor(brandId)}</strong>
          </p>
        </FormSection>

        {/* ── Price ── */}
        <FormSection title="Price">
          <div className="ad-form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 0.6fr 1fr 1fr", gap: 12, alignItems: "start" }}>
            <Field label="Cost price (RM)" type="number" min="0" step="0.01" value={form.costPrice} onChange={(e) => set({ costPrice: e.target.value })} hint="What you pay the supplier" />
            <Field label="Markup %" type="number" min="0" step="1" value={form.markup} onChange={(e) => set({ markup: e.target.value })} hint="Remembered" />
            <div>
              <Field
                label="Selling price (RM)"
                type="number"
                min="0"
                step="0.01"
                placeholder={suggestion ? String(suggestion) : ""}
                value={form.price}
                onChange={(e) => set({ price: e.target.value })}
              />
              {suggestion && String(suggestion) !== form.price && (
                <button type="button" onClick={() => set({ price: String(suggestion) })} style={suggestLink}>
                  Use suggested {rm(suggestion)}
                </button>
              )}
            </div>
            <Field label="Sale price (RM)" type="number" min="0" step="0.01" placeholder="No sale" value={form.salePrice} onChange={(e) => set({ salePrice: e.target.value })} hint="Empty = no sale" />
          </div>
        </FormSection>

        {/* ── Options & stock ── */}
        <FormSection title="Options & stock (size, grip, colour…)">
          {presets.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 12, color: T.muted }}>Quick add:</span>
              {presets.map((p) => (
                <Button key={p.name} size="sm" variant="secondary" icon="plus" onClick={() => applyPreset(p.labels)}>
                  {p.name}
                </Button>
              ))}
            </div>
          )}

          {isNew ? (
            <>
              {variants.map((v, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 1fr auto", gap: 8 }}>
                  <Field aria-label="Option name" placeholder="e.g. UK 8, 4U / G5, White — or Standard" value={v.label} onChange={(e) => setVariants((prev) => prev.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <Field aria-label="Opening stock" type="number" min="0" value={v.stock} onChange={(e) => setVariants((prev) => prev.map((x, j) => (j === i ? { ...x, stock: e.target.value } : x)))} />
                  <RemoveButton onClick={() => setVariants((prev) => prev.filter((_, j) => j !== i))} disabled={variants.length === 1} />
                </div>
              ))}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Button size="sm" variant="secondary" icon="plus" onClick={() => setVariants((prev) => [...prev, { label: "", stock: "0" }])}>
                  Add option
                </Button>
                {variants.length > 1 && <SetAllStock onSet={(n) => setVariants((prev) => prev.map((v) => ({ ...v, stock: String(n) })))} />}
                <span style={{ fontSize: 12, color: T.muted }}>Columns: option name · opening stock</span>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {current.variants.map((v) => (
                  <Badge key={v.label} tone="neutral">
                    {v.label}: {v.stock}
                  </Badge>
                ))}
              </div>
              {newOptions.map((o, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}>
                  <Field aria-label="New option name" placeholder="e.g. UK 11" value={o} onChange={(e) => setNewOptions((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))} />
                  <RemoveButton onClick={() => setNewOptions((prev) => prev.filter((_, j) => j !== i))} />
                </div>
              ))}
              <div>
                <Button size="sm" variant="secondary" icon="plus" onClick={() => setNewOptions((prev) => [...prev, ""])}>
                  Add a new option
                </Button>
              </div>
              <p style={{ fontSize: 12, color: T.muted, margin: 0 }}>New options start with 0 stock — add stock in Inventory → Restock.</p>
            </>
          )}
        </FormSection>

        {/* ── Photo ── */}
        <FormSection title="Photos">
          {isNew ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {newPhotos.length === 0 && (
                  <PhotoTile main>
                    <ProductImage product={reusePhoto ? template : { name: form.name, brand: brandId, category: form.category, sport: form.sport, image: null }} size="sm" />
                  </PhotoTile>
                )}
                {newPhotos.length === 0 &&
                  reusePhoto &&
                  (template.photos || []).map((p) => (
                    <PhotoTile key={p.id}>
                      <img src={p.url} alt="" style={tileImg} />
                    </PhotoTile>
                  ))}
                {newPhotos.map((p, i) => (
                  <PhotoTile key={p.url} main={i === 0} onMakeMain={i > 0 ? () => makeNewMain(i) : null} onRemove={() => dropNewPhoto(i)}>
                    <img src={p.url} alt={`New photo ${i + 1}`} style={tileImg} />
                  </PhotoTile>
                ))}
                {newPhotos.length < MAX_PRODUCT_PHOTOS && <AddPhotosTile onFiles={choosePhotos} />}
              </div>
              {template?.image?.startsWith("/uploads/") && !newPhotos.length && (
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: T.text, cursor: "pointer" }}>
                  <input type="checkbox" checked={reusePhoto} onChange={(e) => setReusePhoto(e.target.checked)} style={{ accentColor: T.brand }} />
                  Use the same photos as {template.name}
                </label>
              )}
              <span style={{ fontSize: 12, color: uploadMsg.error ? T.danger : T.muted }}>
                {uploadMsg.text ||
                  `Optional · up to ${MAX_PRODUCT_PHOTOS} photos, square JPG, PNG or WebP, up to 2 MB each. The first is the main photo. Uploaded when you save.`}
              </span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", opacity: uploading ? 0.6 : 1 }}>
                <PhotoTile main onRemove={current.image && !uploading ? () => removePhoto(null) : null}>
                  <ProductImage product={current} size="sm" />
                </PhotoTile>
                {(current.photos || []).map((p) => (
                  <PhotoTile
                    key={p.id}
                    onMakeMain={uploading ? null : () => photoAction(() => store.makeMainImage(product.sku, p.id), "Main photo changed.")}
                    onRemove={uploading ? null : () => removePhoto(p.id)}
                  >
                    <img src={p.url} alt={`${current.name} photo`} style={tileImg} />
                  </PhotoTile>
                ))}
                {(current.images?.length || 0) < MAX_PRODUCT_PHOTOS && <AddPhotosTile onFiles={addPhotos} disabled={uploading} />}
              </div>
              <span style={{ fontSize: 12, color: uploadMsg.error ? T.danger : T.muted }}>
                {uploading
                  ? "Saving…"
                  : uploadMsg.text || `Up to ${MAX_PRODUCT_PHOTOS} photos, square JPG, PNG or WebP, up to 2 MB each. Changes are saved straight away.`}
              </span>
            </div>
          )}
        </FormSection>

        {/* ── Racket quiz details ── */}
        {isRacket && (
          <div style={{ border: `1px solid ${T.line}`, borderRadius: 12, padding: "1rem", background: T.subtle }}>
            <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 600, color: T.ink, cursor: "pointer" }}>
              <input type="checkbox" checked={inQuiz} onChange={(e) => setInQuiz(e.target.checked)} style={{ accentColor: T.brand, width: 16, height: 16 }} />
              Recommend this racket in the racket quiz
            </label>
            {inQuiz && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
                <div className="ad-form-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}>
                  <LabeledSelect
                    label="Balance"
                    value={fit.balance}
                    onChange={(v) => setFit({ ...fit, balance: v })}
                    options={[{ value: "", label: "Choose…" }, { value: "heavy", label: "Head-heavy" }, { value: "even", label: "Even" }, { value: "light", label: "Head-light" }]}
                  />
                  <LabeledSelect
                    label="Weight class"
                    value={fit.weight}
                    onChange={(v) => setFit({ ...fit, weight: v })}
                    options={[{ value: "3U", label: "3U (85–89 g)" }, { value: "4U", label: "4U (80–84 g)" }, { value: "5U", label: "5U (75–79 g)" }]}
                  />
                  <LabeledSelect
                    label="Shaft"
                    value={fit.flex}
                    onChange={(v) => setFit({ ...fit, flex: v })}
                    options={[{ value: "", label: "Choose…" }, { value: "flexible", label: "Flexible" }, { value: "medium", label: "Medium" }, { value: "stiff", label: "Stiff" }]}
                  />
                </div>
                <div>
                  <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: T.ink, marginBottom: 8 }}>Suits players who are…</span>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {["Beginner", "Intermediate", "Advanced"].map((lvl) => (
                      <Chip
                        key={lvl}
                        selected={fit.levels.includes(lvl)}
                        onClick={() => setFit({ ...fit, levels: fit.levels.includes(lvl) ? fit.levels.filter((x) => x !== lvl) : [...fit.levels, lvl] })}
                      >
                        {lvl}
                      </Chip>
                    ))}
                  </div>
                </div>
                <div className="ad-form-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}>
                  {["power", "control", "speed"].map((k) => (
                    <LabeledSelect
                      key={k}
                      label={`${k[0].toUpperCase()}${k.slice(1)} rating`}
                      value={String(fit[k])}
                      onChange={(v) => setFit({ ...fit, [k]: Number(v) })}
                      options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} / 5` }))}
                    />
                  ))}
                </div>
                <p style={{ fontSize: 12, color: T.muted, margin: 0 }}>Balance and Shaft also fill in the racket's specifications if you leave those empty.</p>
              </div>
            )}
          </div>
        )}

        {/* ── More details (optional) ── */}
        <div style={{ borderTop: `1px solid ${T.line}`, paddingTop: 14 }}>
          <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} style={moreToggle}>
            <Icon name="chevronRight" size={16} style={{ transform: moreOpen ? "rotate(90deg)" : "none", transition: "transform .15s ease" }} />
            More details
            <span style={{ fontWeight: 400, color: T.muted }}>· description, specifications, homepage badge (optional)</span>
          </button>
          {moreOpen && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 14 }}>
              <Field multiline rows={3} label="Description" value={form.description} onChange={(e) => set({ description: e.target.value })} />
              <div style={{ maxWidth: 260 }}>
                <LabeledSelect
                  label="Homepage badge"
                  value={form.badge}
                  onChange={(v) => set({ badge: v })}
                  options={[{ value: "", label: "None" }, { value: "bestseller", label: "Best seller" }, { value: "new", label: "New arrival" }]}
                />
              </div>
              <div>
                <p style={{ ...eyebrowStyle, marginBottom: 8 }}>Specifications</p>
                {specs.map(([label, value], i) => (
                  <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr auto", gap: 8, marginBottom: 8 }}>
                    <Field aria-label="Spec name" placeholder="e.g. Balance" value={label} onChange={(e) => setSpecs((prev) => prev.map((s, j) => (j === i ? [e.target.value, s[1]] : s)))} />
                    <Field aria-label="Spec value" placeholder="Leave empty to skip" value={value} onChange={(e) => setSpecs((prev) => prev.map((s, j) => (j === i ? [s[0], e.target.value] : s)))} />
                    <RemoveButton onClick={() => setSpecs((prev) => prev.filter((_, j) => j !== i))} />
                  </div>
                ))}
                <Button size="sm" variant="secondary" icon="plus" onClick={() => setSpecs((prev) => [...prev, ["", ""]])}>
                  Add spec
                </Button>
              </div>
            </div>
          )}
        </div>

        {!isNew && (
          <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, color: T.text, cursor: "pointer" }}>
            <input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} style={{ accentColor: T.brand, width: 16, height: 16 }} />
            Show this product in the shop
          </label>
        )}

        <div style={{ display: "flex", gap: 8, borderTop: `1px solid ${T.line}`, paddingTop: 14 }}>
          <Button variant="secondary" onClick={onClose} style={{ flex: 1 }}>
            Cancel
          </Button>
          <Button type="submit" icon="check" disabled={saving} style={{ flex: 1 }}>
            {saving ? "Saving…" : isNew ? "Add product" : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function FormSection({ title, children }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p style={{ ...eyebrowStyle, margin: 0 }}>{title}</p>
      {children}
    </section>
  );
}

function SetAllStock({ onSet }) {
  const [n, setN] = useState("");
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <input
        className="ui-input"
        type="number"
        min="0"
        aria-label="Stock for every option"
        placeholder="Qty"
        value={n}
        onChange={(e) => setN(e.target.value)}
        style={{ width: 70, padding: "7px 10px", borderRadius: 10, border: `1px solid ${T.lineStrong}`, fontSize: 13, fontFamily: "inherit" }}
      />
      <Button size="sm" variant="secondary" disabled={n === ""} onClick={() => onSet(Math.max(0, Math.floor(Number(n) || 0)))}>
        Set for all
      </Button>
    </span>
  );
}

function LabeledSelect({ label, value, onChange, options }) {
  return (
    <label style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>
      {label}
      <Select value={value} onChange={onChange} label={label} options={options} style={{ width: "100%", marginTop: 8 }} />
    </label>
  );
}

function RemoveButton({ onClick, disabled }) {
  return (
    <button
      type="button"
      aria-label="Remove"
      onClick={onClick}
      disabled={disabled}
      style={{ border: "none", background: "transparent", color: disabled ? T.lineStrong : T.muted, cursor: disabled ? "not-allowed" : "pointer", padding: 6, display: "flex", alignSelf: "center" }}
    >
      <Icon name="trash" size={16} />
    </button>
  );
}

// One photo in the form's photo grid: a "Main" label on the main photo, and small buttons to make another
// photo the main one or to remove it
function PhotoTile({ main = false, onMakeMain, onRemove, children }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, width: 96 }}>
      <span
        style={{
          position: "relative",
          width: 96,
          height: 96,
          borderRadius: 12,
          overflow: "hidden",
          border: `${main ? 2 : 1}px solid ${main ? T.brand : T.line}`,
          background: "#fff",
          boxSizing: "border-box",
        }}
      >
        {children}
        {main && (
          <span style={{ position: "absolute", left: 4, top: 4 }}>
            <Badge tone="brand">Main</Badge>
          </span>
        )}
        {onRemove && (
          <button type="button" onClick={onRemove} aria-label="Remove photo" title="Remove photo" className="ad-icon-btn" style={tileButton}>
            <Icon name="trash" size={13} />
          </button>
        )}
      </span>
      {onMakeMain && (
        <button type="button" onClick={onMakeMain} style={{ ...linkButton, marginTop: 0, textAlign: "center" }}>
          Make main
        </button>
      )}
    </div>
  );
}

// The "+ Add photos" tile: opens the file picker, several photos at once
function AddPhotosTile({ onFiles, disabled = false }) {
  return (
    <label
      className="ad-add-photo"
      style={{
        width: 96,
        height: 96,
        borderRadius: 12,
        border: `1.5px dashed ${T.lineStrong}`,
        background: T.subtle,
        color: T.muted,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        fontSize: 12,
        fontWeight: 600,
        cursor: disabled ? "not-allowed" : "pointer",
        boxSizing: "border-box",
      }}
    >
      <Icon name="upload" size={18} />
      Add photos
      <input
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled}
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = ""; // so the same file can be picked again
        }}
        style={{ display: "none" }}
      />
    </label>
  );
}

const tileImg = { width: "100%", height: "100%", objectFit: "contain", display: "block" };

const tileButton = {
  position: "absolute",
  right: 4,
  top: 4,
  width: 24,
  height: 24,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  border: `1px solid ${T.line}`,
  borderRadius: 6,
  background: "rgba(255, 255, 255, 0.92)",
  color: T.danger,
  cursor: "pointer",
  padding: 0,
};

const suggestLink = {
  display: "block",
  marginTop: 6,
  padding: 0,
  border: "none",
  background: "none",
  color: T.brand,
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
};

const moreToggle = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: 0,
  border: "none",
  background: "none",
  color: T.ink,
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
  textAlign: "left",
};

// ===================================================================
// Restock, history and remove
// ===================================================================

function isoDate(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fromIsoDate(s) {
  return new Date(`${s}T12:00:00`);
}

function optionText(variant) {
  return variant && variant !== "Standard" ? ` (${variant})` : "";
}

function RestockModal({ product, store, onClose }) {
  const current = store.products.find((p) => p.sku === product.sku);
  const [variant, setVariant] = useState(current.variants[0].label);
  const [qty, setQty] = useState("");
  const [date, setDate] = useState(isoDate(TODAY));
  const [supplier, setSupplier] = useState(supplierFor(product.brand));
  const [unitCost, setUnitCost] = useState(costPrice(product) == null ? "" : String(costPrice(product)));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const stockNow = current.variants.find((v) => v.label === variant).stock;

  async function submit(e) {
    e.preventDefault();
    const n = parseInt(qty, 10);
    if (!n || n <= 0) return setError("Enter how many units arrived.");
    if (!date) return setError("Choose the date the stock arrived.");
    if (!(parseFloat(unitCost) >= 0)) return setError("Enter the cost price per unit.");
    setSaving(true);
    try {
      await store.restock({ sku: product.sku, variant, qty: n, date: fromIsoDate(date), supplier, unitCost: parseFloat(unitCost) });
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal onClose={onClose} maxWidth={480}>
      <h2 style={modalTitle}>Restock</h2>
      <p style={{ fontSize: 14, color: T.muted, margin: "4px 0 1.25rem" }}>
        {product.name} · {product.sku}
      </p>
      {error && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="danger" icon="alert">{error}</Callout>
        </div>
      )}
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {hasOptions(current) && (
          <label style={labelText}>
            Option
            <Select
              value={variant}
              onChange={setVariant}
              label="Option"
              options={current.variants.map((v) => ({ value: v.label, label: `${v.label} — ${v.stock} in stock` }))}
              style={{ width: "100%", marginTop: 6 }}
            />
          </label>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Quantity received" type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} hint={`Now: ${stockNow} in stock`} />
          <Field label="Date received" type="date" value={date} max={isoDate(TODAY)} onChange={(e) => setDate(e.target.value)} />
        </div>
        <label style={labelText}>
          Supplier
          <Select value={supplier} onChange={setSupplier} label="Supplier" options={store.suppliers.map((s) => s.name)} style={{ width: "100%", marginTop: 6 }} />
        </label>
        <Field label="Cost price per unit (RM)" type="number" min="0" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} hint={`Selling price ${rm(finalPrice(current))}`} />
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <Button variant="secondary" onClick={onClose} style={{ flex: 1 }}>Cancel</Button>
          <Button type="submit" icon="plus" disabled={saving} style={{ flex: 1 }}>{saving ? "Saving…" : "Add stock"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function StockHistoryDrawer({ product, store, onClose }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState("");

  // Loads the stock movements and price changes from MySQL
  useEffect(() => {
    let cancelled = false;
    store
      .loadHistory(product.sku)
      .then((h) => !cancelled && setHistory(h))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
    // Reload only when a different product is opened (store is a new object every render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.sku]);

  return (
    <Drawer onClose={onClose} title={product.name} subtitle={`${product.sku} · stock & price history`}>
      {error && <Callout tone="danger" icon="alert">{error}</Callout>}
      {!history && !error && <p style={mutedText}>Loading…</p>}
      {history && (
        <>
          <p style={{ ...eyebrowStyle, margin: "0.5rem 0 8px" }}>Stock in and out</p>
          {history.movements.length === 0 && <p style={mutedText}>No stock movements recorded.</p>}
          {history.movements.map((m) => (
            <div key={m.id} style={{ ...listRow, borderBottom: `1px solid ${T.line}` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={rowTitle}>
                  {m.qty > 0 ? "+" : ""}
                  {m.qty}
                  {optionText(m.variant)}
                </p>
                <p style={rowSub}>
                  {m.type} · {m.supplier}
                  {m.unitCost != null && ` · ${rm(m.unitCost)} each`} · by {m.byName}
                </p>
              </div>
              <span style={{ fontSize: 13, color: T.muted, whiteSpace: "nowrap" }}>{fmtDate(m.date)}</span>
            </div>
          ))}
          <p style={{ ...eyebrowStyle, margin: "1.5rem 0 8px" }}>Price changes</p>
          {history.prices.length === 0 && <p style={mutedText}>No price changes recorded.</p>}
          {history.prices.map((h, i) => (
            <div key={i} style={{ ...listRow, borderBottom: `1px solid ${T.line}` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={rowTitle}>
                  {rm(h.oldSale ?? h.oldPrice)} → {rm(h.newSale ?? h.newPrice)}
                  {h.newSale && <span style={{ color: T.danger }}> (sale)</span>}
                </p>
                <p style={rowSub}>Changed by {h.byName || "—"}</p>
              </div>
              <span style={{ fontSize: 13, color: T.muted, whiteSpace: "nowrap" }}>{fmtDate(h.date)}</span>
            </div>
          ))}
        </>
      )}
    </Drawer>
  );
}

function RemoveProductModal({ product, store, onClose }) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const stock = store.totalStockOf(product);

  async function remove() {
    setSaving(true);
    setError("");
    try {
      await store.deleteProduct(product.sku);
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal onClose={onClose} maxWidth={460}>
      <h2 style={{ ...modalTitle, paddingRight: 40 }}>Remove {product.name}?</h2>
      <p style={{ fontSize: 14, color: T.muted, margin: "6px 0 1rem", lineHeight: 1.6 }}>
        It disappears from the shop and from this list, together with its stock and price history. Past orders keep their own copy, so sales
        reports are not affected. This can&apos;t be undone.
      </p>
      {stock > 0 && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="warning" icon="alert">
            There {stock === 1 ? "is" : "are"} still <strong>{stock}</strong> in stock. To stop selling it for now instead, use{" "}
            <strong>Edit → Show this product in the shop</strong>.
          </Callout>
        </div>
      )}
      {error && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="danger" icon="alert">{error}</Callout>
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <Button variant="secondary" onClick={onClose} style={{ flex: 1 }}>
          Keep it
        </Button>
        <Button variant="danger" icon="trash" disabled={saving} onClick={remove} style={{ flex: 1 }}>
          {saving ? "Removing…" : "Remove product"}
        </Button>
      </div>
    </Modal>
  );
}

function stockChip(stock) {
  return {
    fontSize: 12,
    padding: "2px 8px",
    borderRadius: 6,
    border: `1px solid ${stock <= 0 ? "#FECACA" : stock < LOW_STOCK ? T.warningLine : T.line}`,
    background: stock <= 0 ? T.dangerSoft : stock < LOW_STOCK ? T.warningSoft : T.subtle,
    color: stock <= 0 ? T.danger : stock < LOW_STOCK ? "#92400E" : T.text,
    whiteSpace: "nowrap",
  };
}

const listRow = { display: "flex", alignItems: "center", gap: 10, padding: "10px 0" };
const rowTitle = { margin: 0, fontSize: 14, fontWeight: 600, color: T.ink };
const rowSub = { margin: "2px 0 0", fontSize: 12, color: T.muted };
const mutedText = { fontSize: 14, color: T.muted, margin: 0 };
const labelText = { fontSize: 13, fontWeight: 600, color: T.ink };
const modalTitle = { fontSize: 20, fontWeight: 700, color: T.ink, margin: 0 };

const linkButton = { display: "block", marginTop: 4, padding: 0, border: "none", background: "none", color: T.brand, fontSize: 12, fontWeight: 600, cursor: "pointer" };

const iconButton = {
  width: 32,
  height: 32,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  border: `1px solid ${T.line}`,
  borderRadius: 8,
  background: T.surface,
  color: T.muted,
  cursor: "pointer",
};
