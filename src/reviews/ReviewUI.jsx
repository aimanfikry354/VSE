// Product reviews: star display, the review form (after "Order received"), and the list on the product page.
// Points for a review add up: text +1, at least 2 photos +3, a video +5 (reviewPoints in src/constants.js).
import { useCallback, useEffect, useRef, useState } from "react";
import { T, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout, Field, Modal } from "../components/ui";
import { api } from "../api";
import { isStaff, useAuth } from "../auth/AuthContext";
import { MAX_REVIEW_PHOTOS, MAX_REVIEW_POINTS, MIN_REVIEW_PHOTOS, REVIEW_POINTS, reviewPoints } from "../constants";

const MAX_PHOTO_MB = 5;
const MAX_VIDEO_MB = 30;
const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

export function Stars({ value, size = 16 }) {
  return (
    <span style={{ display: "inline-flex", gap: 1, color: "#F59E0B" }} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name={n <= Math.round(value) ? "starFilled" : "star"} size={size} strokeWidth={1.5} style={{ color: n <= Math.round(value) ? "#F59E0B" : T.lineStrong }} />
      ))}
    </span>
  );
}

// Review one product of a completed order. onDone(result) gets { earned, points, value } from the server.
// existing = { id, rating, body, photos: [url], video: url | null, points }: edit that review instead (PUT); onDone
// then gets { change, points, value } (change = points added or taken back).
export function ReviewForm({ orderNo, item, existing, onClose, onDone }) {
  const { token } = useAuth();
  const [rating, setRating] = useState(existing?.rating ?? 5);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState(existing?.body ?? "");
  // [{ file, url }]; photos already in the review have file null
  const [photos, setPhotos] = useState(() => (existing?.photos ?? []).map((url) => ({ file: null, url })));
  const [video, setVideo] = useState(() => (existing?.video ? { file: null, url: existing.video } : null)); // { file, url }
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const urls = useRef(new Set());

  useEffect(() => {
    const made = urls.current;
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, []);
  const preview = (file) => {
    const url = URL.createObjectURL(file);
    urls.current.add(url);
    return { file, url };
  };

  function addPhotos(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    setError("");
    const ok = [];
    for (const f of files) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) setError("Photos must be JPG, PNG or WebP.");
      else if (f.size > MAX_PHOTO_MB * 1024 * 1024) setError(`Each photo must be under ${MAX_PHOTO_MB} MB.`);
      else ok.push(preview(f));
    }
    setPhotos((prev) => {
      const next = [...prev, ...ok].slice(0, MAX_REVIEW_PHOTOS);
      if (prev.length + ok.length > MAX_REVIEW_PHOTOS) setError(`Up to ${MAX_REVIEW_PHOTOS} photos.`);
      return next;
    });
  }

  function pickVideo(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setError("");
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(f.type)) return setError("The video must be MP4, WebM or MOV.");
    if (f.size > MAX_VIDEO_MB * 1024 * 1024) return setError(`The video must be under ${MAX_VIDEO_MB} MB.`);
    setVideo(preview(f));
  }

  const parts = {
    text: Boolean(body.trim()),
    photos: photos.length >= MIN_REVIEW_PHOTOS,
    video: Boolean(video),
  };
  const points = reviewPoints({ text: body, photos: photos.length, video: Boolean(video) });

  async function submit(e) {
    e.preventDefault();
    if (!body.trim() && photos.length === 0 && !video) return setError("Write a few words, or add photos or a video.");
    setSaving(true);
    setError("");
    const form = new FormData();
    form.append("rating", String(rating));
    form.append("body", body.trim());
    photos.forEach((p) => p.file && form.append("photos", p.file));
    if (video?.file) form.append("video", video.file);
    try {
      if (existing) {
        form.append("keepPhotos", JSON.stringify(photos.filter((p) => !p.file).map((p) => p.url)));
        form.append("keepVideo", video && !video.file ? "1" : "0");
        onDone(await api.upload(`/reviews/${existing.id}`, form, { token, method: "PUT" }));
      } else {
        form.append("orderNo", orderNo);
        form.append("sku", item.sku);
        onDone(await api.upload("/reviews", form, { token }));
      }
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const shown = hover || rating;
  return (
    <Modal onClose={() => !saving && onClose()} maxWidth={560}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ paddingRight: 36 }}>
          <p style={{ ...eyebrowStyle, color: T.brand, margin: 0 }}>{existing ? "Edit your review" : `Review · ${orderNo}`}</p>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: T.ink, margin: "4px 0 0" }}>{item.name}</h2>
          {item.variant && <p style={{ margin: "2px 0 0", fontSize: 13, color: T.muted }}>{item.variant}</p>}
        </div>

        {/* Points guide: the more they add, the more they earn */}
        <div style={{ background: T.brandSoft, border: `1px solid ${T.brandLine}`, borderRadius: 14, padding: "0.9rem 1rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <strong style={{ fontSize: 14, color: T.ink }}>Add text, photos and a video to earn {MAX_REVIEW_POINTS} points</strong>
            <span style={{ fontSize: 13, fontWeight: 700, color: T.brand, whiteSpace: "nowrap" }}>
              +{points} / {MAX_REVIEW_POINTS}
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
            <PointStep done={parts.text} icon="pencil" label="Text" points={REVIEW_POINTS.text} />
            <PointStep done={parts.photos} icon="camera" label={`${MIN_REVIEW_PHOTOS}+ photos`} points={REVIEW_POINTS.photos} />
            <PointStep done={parts.video} icon="video" label="Video" points={REVIEW_POINTS.video} />
          </div>
          <p style={{ margin: "8px 0 0", fontSize: 12, color: T.muted }}>
            {existing && existing.points != null && points !== existing.points
              ? points > existing.points
                ? `Saving adds ${points - existing.points} point${points - existing.points === 1 ? "" : "s"} (it earned ${existing.points}).`
                : `Saving takes back ${existing.points - points} point${existing.points - points === 1 ? "" : "s"} (it earned ${existing.points}).`
              : "All optional: add what you like. 1 point = RM 0.10 off your next order."}
          </p>
        </div>

        <div>
          <span style={labelStyle}>Your rating</span>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }} onMouseLeave={() => setHover(0)}>
            <div role="radiogroup" aria-label="Rating" style={{ display: "flex", gap: 2 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} star${n === 1 ? "" : "s"}`}
                  onClick={() => setRating(n)}
                  onMouseEnter={() => setHover(n)}
                  style={{ border: "none", background: "none", padding: 2, cursor: "pointer", color: n <= shown ? "#F59E0B" : T.lineStrong }}
                >
                  <Icon name={n <= shown ? "starFilled" : "star"} size={30} strokeWidth={1.5} />
                </button>
              ))}
            </div>
            <span style={{ fontSize: 14, fontWeight: 600, color: T.text }}>{RATING_WORDS[shown]}</span>
          </div>
        </div>

        <Field
          multiline
          rows={4}
          label={<>Your review <span style={{ fontWeight: 400, color: T.muted }}>(+{REVIEW_POINTS.text} point)</span></>}
          placeholder="How does it feel and play? Would you recommend it?"
          maxLength={1000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />

        <div>
          <span style={labelStyle}>
            Photos <span style={{ fontWeight: 400, color: T.muted }}>({MIN_REVIEW_PHOTOS} or more: +{REVIEW_POINTS.photos} points · up to {MAX_REVIEW_PHOTOS})</span>
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {photos.map((p, i) => (
              <div key={p.url} style={{ position: "relative" }}>
                <img src={p.url} alt={`Photo ${i + 1}`} style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 10, border: `1px solid ${T.line}`, display: "block" }} />
                <button type="button" onClick={() => setPhotos((prev) => prev.filter((x) => x !== p))} aria-label={`Remove photo ${i + 1}`} style={removeButton}>
                  <Icon name="x" size={12} strokeWidth={2.5} />
                </button>
              </div>
            ))}
            {photos.length < MAX_REVIEW_PHOTOS && (
              <label style={addTile}>
                <Icon name="camera" size={20} />
                <span style={{ fontSize: 11, fontWeight: 600 }}>Add</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addPhotos} style={{ display: "none" }} />
              </label>
            )}
          </div>
        </div>

        <div>
          <span style={labelStyle}>
            Video <span style={{ fontWeight: 400, color: T.muted }}>(+{REVIEW_POINTS.video} points · MP4, WebM or MOV up to {MAX_VIDEO_MB} MB)</span>
          </span>
          {video ? (
            <div style={{ position: "relative", maxWidth: 260 }}>
              <video src={video.url} controls style={{ width: "100%", borderRadius: 10, border: `1px solid ${T.line}`, display: "block", background: "#000" }} />
              <button type="button" onClick={() => setVideo(null)} aria-label="Remove video" style={removeButton}>
                <Icon name="x" size={12} strokeWidth={2.5} />
              </button>
            </div>
          ) : (
            <label style={{ ...addTile, width: "auto", height: "auto", flexDirection: "row", padding: "10px 14px", gap: 8 }}>
              <Icon name="video" size={18} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>Add a video</span>
              <input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={pickVideo} style={{ display: "none" }} />
            </label>
          )}
        </div>

        {error && <Callout tone="danger" icon="alert">{error}</Callout>}

        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="secondary" onClick={onClose} disabled={saving} style={{ flex: 1 }}>
            Cancel
          </Button>
          <Button type="submit" icon="check" disabled={saving} style={{ flex: 1 }}>
            {existing ? (saving ? "Saving…" : "Save changes") : saving ? "Sending…" : points > 0 ? `Post review · +${points} points` : "Post review"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function PointStep({ done, icon, label, points }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "7px 8px",
        borderRadius: 10,
        fontSize: 12,
        fontWeight: 600,
        background: done ? T.brand : T.surface,
        color: done ? "#fff" : T.text,
        border: `1px solid ${done ? T.brand : T.line}`,
        transition: "background .15s ease",
        minWidth: 0,
      }}
    >
      <Icon name={done ? "check" : icon} size={14} strokeWidth={done ? 2.5 : 1.75} />
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
      <span>+{points}</span>
    </div>
  );
}

// The reviews on a product page (GET /api/reviews/product/:sku). Shown even when there are none yet.
// The product page's reviews. Everyone sees the shop's reply under a review; a staff account (worker or boss) also gets
// a reply box. ?review=ID (from the admin's shortcuts) scrolls to that review and highlights it.
export function ProductReviews({ sku, name }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null); // photo URL shown large
  const [editing, setEditing] = useState(null); // review id whose reply is being written
  const { user, token } = useAuth();
  const staff = isStaff(user);
  const params = new URLSearchParams(window.location.search);
  const focus = Number(params.get("review")) || null;
  // ?mine=1 (the profile's "See my review"): the customer's own review opens in a popup first; "Manage" on their
  // review in the list opens it too. Only reviews the API marks mine: true (signed in as their author).
  const [myId, setMyId] = useState(params.get("mine") === "1" ? focus : null);
  const mine = myId && data ? data.reviews.find((r) => r.id === myId && r.mine) : null;
  const [notice, setNotice] = useState(""); // after editing / deleting

  useEffect(() => {
    if (!data || !focus) return;
    const el = document.getElementById(`review-${focus}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [data, focus]);

  async function saveReply(id, reply) {
    const res = await api.put(`/admin/reviews/${id}/reply`, { reply }, { token });
    setData((d) => ({ ...d, reviews: d.reviews.map((r) => (r.id === id ? { ...r, reply: res.reply ? { body: res.reply, date: res.repliedAt } : null } : r)) }));
  }

  // With the sign-in token, so the visitor's own reviews come back marked mine: true
  const load = useCallback(() => api.get(`/reviews/product/${encodeURIComponent(sku)}`, { token }), [sku, token]);
  useEffect(() => {
    let live = true;
    load()
      .then((d) => live && setData(d))
      .catch(() => live && setData({ average: null, count: 0, reviews: [] }));
    return () => {
      live = false;
    };
  }, [load]);

  async function afterChange(message, closePopup) {
    setNotice(message);
    if (closePopup) setMyId(null);
    setData(await load().catch(() => data));
  }

  if (!data) return null;
  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: "1rem" }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: T.ink, margin: 0 }}>Customer reviews</h2>
        {data.count > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, color: T.text }}>
            <Stars value={data.average} size={18} />
            <strong>{data.average.toFixed(1)}</strong>
            <span style={{ color: T.muted }}>
              · {data.count} review{data.count === 1 ? "" : "s"}
            </span>
          </span>
        )}
      </div>
      {notice && !mine && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="success" icon="check">
            {notice}
          </Callout>
        </div>
      )}
      {data.count === 0 ? (
        <p style={{ margin: 0, fontSize: 14, color: T.muted }}>No reviews yet. Bought this? Review it from My account → Orders and earn up to {MAX_REVIEW_POINTS} points.</p>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {data.reviews.map((r) => (
            <article
              key={r.id}
              id={`review-${r.id}`}
              style={{
                border: `1px solid ${r.id === focus ? T.brand : T.line}`,
                boxShadow: r.id === focus ? `0 0 0 3px ${T.brandRing}` : "none",
                borderRadius: 14,
                padding: "1rem 1.1rem",
                background: T.surface,
                scrollMarginTop: 90,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 32, height: 32, borderRadius: "50%", background: T.brandSoft, color: T.brand, fontWeight: 700, fontSize: 14, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                    {r.name[0]}
                  </span>
                  <span>
                    <strong style={{ display: "block", fontSize: 14, color: T.ink }}>
                      {r.name}
                      {r.mine && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: T.brand }}>· You</span>}
                    </strong>
                    <Stars value={r.rating} size={14} />
                  </span>
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 12, color: T.faint }}>
                  {new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  {r.edited && " · edited"}
                  {r.mine && (
                    <Button size="sm" variant="secondary" icon="pencil" onClick={() => (setNotice(""), setMyId(r.id))}>
                      Edit or delete
                    </Button>
                  )}
                </span>
              </div>
              {r.body && <p style={{ margin: "10px 0 0", fontSize: 14, color: T.text, lineHeight: 1.6, whiteSpace: "pre-line" }}>{r.body}</p>}
              {(r.photos.length > 0 || r.video) && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                  {r.photos.map((url, i) => (
                    <button key={url} type="button" onClick={() => setOpen(url)} aria-label={`Open photo ${i + 1}`} style={{ padding: 0, border: "none", background: "none", cursor: "zoom-in" }}>
                      <img src={url} alt={`Review photo ${i + 1}`} loading="lazy" style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 10, border: `1px solid ${T.line}`, display: "block" }} />
                    </button>
                  ))}
                  {r.video && <video src={r.video} controls preload="metadata" style={{ height: 84, maxWidth: 200, borderRadius: 10, background: "#000" }} />}
                </div>
              )}
              {staff && (editing === r.id || !r.reply) ? (
                <div style={{ marginTop: 12 }}>
                  <ReplyForm initial={r.reply?.body || ""} onSave={(text) => saveReply(r.id, text)} onDone={() => setEditing(null)} onCancel={r.reply ? () => setEditing(null) : null} />
                </div>
              ) : (
                r.reply && (
                  <div style={{ marginTop: 12 }}>
                    <ShopReply
                      body={r.reply.body}
                      meta={r.reply.date ? new Date(r.reply.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null}
                      onEdit={staff ? () => setEditing(r.id) : null}
                    />
                  </div>
                )
              )}
            </article>
          ))}
        </div>
      )}
      {mine && !open && <MyReviewPopup key={mine.id} review={mine} productName={name} notice={notice} onPhoto={setOpen} onClose={() => setMyId(null)} onChanged={afterChange} />}
      {open && (
        <Modal onClose={() => setOpen(null)} maxWidth={720}>
          <img src={open} alt="Review photo" style={{ width: "100%", borderRadius: 12, display: "block" }} />
        </Modal>
      )}
    </div>
  );
}

// "Your review" popup on the product page (from the profile's Orders → "See my review")
// Edit opens ReviewForm with the review; Delete asks first and says how many points go back.
function MyReviewPopup({ review: r, productName, notice, onPhoto, onClose, onChanged }) {
  const { token } = useAuth();
  const [mode, setMode] = useState("view"); // view | edit | delete
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pts = (n) => `${n} point${n === 1 ? "" : "s"}`;
  const were = (n) => (n === 1 ? "was" : "were");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const res = await api.del(`/reviews/${r.id}`, { token });
      await onChanged(`Your review was deleted${res.taken ? `, and ${pts(res.taken)} ${were(res.taken)} taken off your balance` : ""}. You can review it again from My account → Orders.`, true);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (mode === "edit") {
    return (
      <ReviewForm
        item={{ name: productName || "Your review" }}
        existing={{ id: r.id, rating: r.rating, body: r.body, photos: r.photos, video: r.video, points: r.points }}
        onClose={() => setMode("view")}
        onDone={async (res) => {
          setMode("view");
          await onChanged(res.change > 0 ? `Saved. You earned ${pts(res.change)} more.` : res.change < 0 ? `Saved. ${pts(-res.change)} ${were(-res.change)} taken back.` : "Your changes are saved.", false);
        }}
      />
    );
  }

  return (
    <Modal onClose={onClose} maxWidth={560}>
      <p style={{ ...eyebrowStyle, margin: 0 }}>Your review</p>
      {notice && (
        <div style={{ marginTop: 10 }}>
          <Callout tone="success" icon="check">
            {notice}
          </Callout>
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "8px 0 0", flexWrap: "wrap" }}>
        <Stars value={r.rating} size={20} />
        <span style={{ fontSize: 13, color: T.muted }}>
          Posted {new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
          {r.edited && " · edited"} · shown as “{r.name}”{r.points > 0 && ` · earned ${pts(r.points)}`}
        </span>
      </div>
      {r.body ? (
        <p style={{ margin: "12px 0 0", fontSize: 15, color: T.text, lineHeight: 1.6, whiteSpace: "pre-line" }}>{r.body}</p>
      ) : (
        <p style={{ margin: "12px 0 0", fontSize: 14, color: T.muted }}>You left stars{r.photos.length || r.video ? " and media" : ""} without text.</p>
      )}
      {(r.photos.length > 0 || r.video) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          {r.photos.map((url, i) => (
            <button key={url} type="button" onClick={() => onPhoto(url)} aria-label={`Open photo ${i + 1}`} style={{ padding: 0, border: "none", background: "none", cursor: "zoom-in" }}>
              <img src={url} alt={`Your photo ${i + 1}`} style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 10, border: `1px solid ${T.line}`, display: "block" }} />
            </button>
          ))}
          {r.video && <video src={r.video} controls preload="metadata" style={{ height: 84, maxWidth: 200, borderRadius: 10, background: "#000" }} />}
        </div>
      )}
      {r.reply && (
        <div style={{ marginTop: 14 }}>
          <ShopReply body={r.reply.body} meta={r.reply.date ? new Date(r.reply.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null} />
        </div>
      )}
      {mode === "delete" ? (
        <div style={{ marginTop: 18, padding: "0.9rem 1rem", border: `1px solid ${T.dangerLine}`, background: T.dangerSoft, borderRadius: 12 }}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: T.ink }}>Delete this review?</p>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: T.text, lineHeight: 1.5 }}>
            It disappears from the product page with its photos and video
            {r.points > 0 ? `, and the ${pts(r.points)} it earned ${r.points === 1 ? "comes" : "come"} off your balance` : ""}. You can write a new one later from My account → Orders.
          </p>
          {error && <p style={{ margin: "8px 0 0", fontSize: 13, color: T.danger }}>{error}</p>}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <Button variant="danger" icon="trash" disabled={busy} onClick={remove}>
              {busy ? "Deleting…" : "Yes, delete it"}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => (setMode("view"), setError(""))}>
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, marginTop: 18, flexWrap: "wrap" }}>
          <Button icon="pencil" onClick={() => setMode("edit")}>
            Edit
          </Button>
          <Button variant="secondary" icon="trash" onClick={() => setMode("delete")}>
            Delete
          </Button>
          <Button variant="ghost" icon="star" onClick={onClose}>
            See all reviews
          </Button>
          <Button variant="ghost" to="/profile?tab=orders">
            My orders
          </Button>
        </div>
      )}
    </Modal>
  );
}

// The shop's reply as it shows under the review
export function ShopReply({ body, meta, onEdit }) {
  return (
    <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderLeft: `3px solid ${T.brand}`, borderRadius: 10, padding: "0.7rem 0.9rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: T.brand }}>
          <Icon name="message" size={14} /> Reply from VSE Sport Centre
        </span>
        {onEdit && (
          <button type="button" onClick={onEdit} style={{ border: "none", background: "none", color: T.brand, fontSize: 12.5, fontWeight: 600, cursor: "pointer", padding: 0 }}>
            Edit reply
          </button>
        )}
      </div>
      <p style={{ margin: "5px 0 0", fontSize: 13.5, color: T.text, lineHeight: 1.55, whiteSpace: "pre-line" }}>{body}</p>
      {meta && <p style={{ margin: "4px 0 0", fontSize: 11.5, color: T.faint }}>{meta}</p>}
    </div>
  );
}

// Write / edit / remove the shop's reply. onSave(text) → promise; "" removes it.
export function ReplyForm({ initial = "", onSave, onDone, onCancel }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(value) {
    setBusy(true);
    setError("");
    try {
      await onSave(value);
      onDone?.();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <div>
      <Field
        multiline
        rows={2}
        label="Reply as VSE Sport Centre"
        placeholder="Thank the customer, answer their question or say what you'll do about it…"
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
      />
      {error && <p style={{ margin: "6px 0 0", fontSize: 13, color: T.danger }}>{error}</p>}
      <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <Button size="sm" icon="message" disabled={busy || !text.trim() || text.trim() === initial} onClick={() => save(text.trim())}>
          {busy ? "Saving…" : initial ? "Save reply" : "Post reply"}
        </Button>
        {onCancel && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
        {initial && (
          <Button size="sm" variant="ghost" icon="trash" disabled={busy} onClick={() => save("")}>
            Remove reply
          </Button>
        )}
      </div>
    </div>
  );
}

const labelStyle = { display: "block", fontSize: 13, fontWeight: 600, color: T.ink, marginBottom: 8 };
const addTile = {
  width: 72,
  height: 72,
  borderRadius: 10,
  border: `1.5px dashed ${T.lineStrong}`,
  display: "inline-flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 2,
  color: T.brand,
  background: T.subtle,
  cursor: "pointer",
};
const removeButton = {
  position: "absolute",
  top: -6,
  right: -6,
  width: 22,
  height: 22,
  borderRadius: "50%",
  border: "none",
  background: T.ink,
  color: T.surface,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
};
