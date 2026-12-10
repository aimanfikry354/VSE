// Product reviews for staff (and the boss in "Do staff work"): every customer review, newest first, with a
// Day / Month / Year / All time picker, "Needs a reply" / "Replied" / "All" tabs and a sort. Staff reply here or open
// the product page (a staff account sees a reply box under each review there too). The reply shows under the review
// on the product page, and the customer gets a notification the first time.
import { useState } from "react";
import { Link } from "react-router-dom";
import { T, cardStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Modal, Select, Tabs } from "../components/ui";
import { ReplyForm, ShopReply, Stars } from "../reviews/ReviewUI";
import { PeriodBar } from "./BossSections";
import { periodBounds } from "./analytics";
import { TODAY } from "./adminData";
import { SearchBox, SectionHeader } from "./AdminUI";
import { fmtDateTime, relativeDay } from "./format";

const SORTS = [
  { value: "new", label: "Newest first" },
  { value: "old", label: "Oldest first" },
  { value: "low", label: "Lowest stars first" },
  { value: "high", label: "Highest stars first" },
];

// The product page, scrolled to this review
const reviewLink = (r) => `/products/${encodeURIComponent(r.sku)}?review=${r.id}#reviews`;

export function ReviewsSection({ store }) {
  const [kind, setKind] = useState("all");
  const [anchor, setAnchor] = useState(TODAY);
  const [tab, setTab] = useState("todo");
  const [sort, setSort] = useState("new");
  const [query, setQuery] = useState("");
  const [photo, setPhoto] = useState(null);

  const bounds = kind === "all" ? null : periodBounds(kind, anchor);
  const q = query.trim().toLowerCase();
  const inPeriod = store.reviews.filter(
    (r) => (!bounds || (r.createdAt >= bounds.start && r.createdAt < bounds.end)) && (!q || `${r.product} ${r.customer} ${r.body || ""} ${r.sku}`.toLowerCase().includes(q))
  );
  const todo = inPeriod.filter((r) => !r.reply);
  const shown = (tab === "todo" ? todo : tab === "done" ? inPeriod.filter((r) => r.reply) : inPeriod).slice().sort((a, b) => {
    if (sort === "old") return a.createdAt - b.createdAt;
    if (sort === "low") return a.rating - b.rating || b.createdAt - a.createdAt;
    if (sort === "high") return b.rating - a.rating || b.createdAt - a.createdAt;
    return b.createdAt - a.createdAt;
  });
  const average = inPeriod.length ? inPeriod.reduce((s, r) => s + r.rating, 0) / inPeriod.length : null;

  return (
    <>
      <SectionHeader title="Product reviews" subtitle="What customers say about our products. Reply here or on the product page; the reply shows under the review for everyone." />
      <PeriodBar kind={kind} anchor={anchor} onKind={setKind} onAnchor={setAnchor} allowAll />

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: "1rem" }}>
        <Tabs
          tabs={[
            { id: "todo", label: "Needs a reply", count: todo.length },
            { id: "done", label: "Replied", count: inPeriod.length - todo.length },
            { id: "all", label: "All", count: inPeriod.length },
          ]}
          active={tab}
          onChange={setTab}
        />
        <SearchBox value={query} onChange={setQuery} placeholder="Search product, customer or words…" />
        <Select value={sort} onChange={setSort} options={SORTS} aria-label="Sort reviews" style={{ minWidth: 180 }} />
        {average != null && (
          <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: T.muted }}>
            <Stars value={average} size={15} /> <strong style={{ color: T.ink }}>{average.toFixed(1)}</strong> average
          </span>
        )}
      </div>

      {shown.length === 0 ? (
        <div style={{ ...cardStyle, padding: "2.5rem 1rem", textAlign: "center", color: T.muted, fontSize: 14 }}>
          {tab === "todo" ? "Every review in this period has a reply. Nice work!" : "No reviews in this period."}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {shown.map((r) => (
            <ReviewCard key={r.id} review={r} store={store} onPhoto={setPhoto} />
          ))}
        </div>
      )}

      {photo && (
        <Modal onClose={() => setPhoto(null)} maxWidth={720}>
          <img src={photo} alt="Review photo" style={{ width: "100%", borderRadius: 12, display: "block" }} />
        </Modal>
      )}
    </>
  );
}

function ReviewCard({ review: r, store, onPhoto }) {
  const [editing, setEditing] = useState(false);
  return (
    <article style={{ ...cardStyle, padding: "1rem 1.15rem", borderLeft: `4px solid ${r.reply ? T.line : r.rating <= 2 ? T.danger : T.brand}` }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <Link to={reviewLink(r)} style={{ flexShrink: 0 }} aria-label={`Open ${r.product}`}>
          {r.image ? (
            <img src={r.image} alt="" style={{ width: 52, height: 52, objectFit: "contain", borderRadius: 8, background: T.panel, border: `1px solid ${T.line}` }} />
          ) : (
            <span style={{ width: 52, height: 52, borderRadius: 8, background: T.subtle, display: "flex", alignItems: "center", justifyContent: "center", color: T.faint }}>
              <Icon name="bag" size={20} />
            </span>
          )}
        </Link>
        <div style={{ flex: "1 1 240px", minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: T.ink }}>{r.product}</p>
          <p style={{ margin: "3px 0 0", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5, color: T.muted }}>
            <Stars value={r.rating} size={14} />
            <span>
              {r.customer} · {relativeDay(r.createdAt)}, {r.createdAt.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true })}
            </span>
            {!r.reply && <Badge tone={r.rating <= 2 ? "danger" : "info"}>{r.rating <= 2 ? "Unhappy customer" : "New"}</Badge>}
            {r.editedAt && (
              <Badge tone={r.reply && r.editedAt > r.repliedAt ? "warning" : "neutral"} icon="pencil">
                {r.reply && r.editedAt > r.repliedAt ? "Edited after your reply" : "Edited"}
              </Badge>
            )}
          </p>
        </div>
        <Button variant="secondary" size="sm" to={reviewLink(r)} iconRight="arrowRight">
          Product page
        </Button>
      </div>

      {r.body ? (
        <p style={{ margin: "10px 0 0", fontSize: 14, color: T.text, lineHeight: 1.6, whiteSpace: "pre-line" }}>{r.body}</p>
      ) : (
        <p style={{ margin: "10px 0 0", fontSize: 13, color: T.faint }}>No text, only stars{r.photos.length || r.video ? " and media" : ""}.</p>
      )}
      {(r.photos.length > 0 || r.video) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {r.photos.map((url, i) => (
            <button key={url} type="button" onClick={() => onPhoto(url)} aria-label={`Open photo ${i + 1}`} style={{ padding: 0, border: "none", background: "none", cursor: "zoom-in" }}>
              <img src={url} alt="" loading="lazy" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 8, border: `1px solid ${T.line}`, display: "block" }} />
            </button>
          ))}
          {r.video && <video src={r.video} controls preload="metadata" style={{ height: 64, maxWidth: 160, borderRadius: 8, background: "#000" }} />}
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        {r.reply && !editing ? (
          <ShopReply body={r.reply} meta={`${r.replyBy || "Staff"} · ${fmtDateTime(r.repliedAt)}`} onEdit={() => setEditing(true)} />
        ) : (
          <ReplyForm initial={r.reply || ""} onSave={(text) => store.replyReview(r.id, text)} onDone={() => setEditing(false)} onCancel={r.reply ? () => setEditing(false) : null} />
        )}
      </div>
    </article>
  );
}
