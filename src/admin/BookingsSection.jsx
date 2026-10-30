// Service bookings — the workshop board for staff (and the boss in "Do staff work").
// Jobs move Booked → Received → In progress → Ready → Collected, one click at a time; every change is saved
// with who/when/note and the customer gets a notification (website bell + email). See server/lib/bookings.js.
import { useState } from "react";
import { T, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, Drawer, EmptyState, Field, Tabs } from "../components/ui";
import { SERVICES } from "../constants";
import { BOOKING_FLOW, TODAY } from "./adminData";
import { BookingStatus, SearchBox, SectionHeader, StatTile, Table, TableWrap, Td, Th } from "./AdminUI";
import { fmtDateTime, relativeDay, rm } from "./format";

const BOARD = ["Booked", "Received", "In progress", "Ready"];

// One colour per service, used as the card's stripe and in the filter chips
const SERVICE_COLOR = { stringing: T.chart, racketRepair: T.warning, shoesRepair: T.success, tennisRepair: T.brand };
const SHORT_LABEL = { stringing: "Stringing", racketRepair: "Racket repair", shoesRepair: "Shoe repair", tennisRepair: "Tennis repair" };

// The button that moves a job to its next status
const NEXT_ACTION = {
  Received: { label: "Mark received", icon: "package" },
  "In progress": { label: "Start work", icon: "refresh" },
  Ready: { label: "Mark ready", icon: "check" },
  Collected: { label: "Collected & paid", icon: "bag" },
};

const DAY = 24 * 60 * 60 * 1000;
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const nextOf = (status) => BOOKING_FLOW[BOOKING_FLOW.indexOf(status) + 1] ?? null;
const lastChange = (b) => b.history.at(-1)?.at ?? b.updatedAt;

// Warnings shown on a card
function alertFor(b) {
  if (b.status === "Booked" && b.slot < TODAY && !sameDay(b.slot, TODAY)) return "Not dropped off yet";
  if (b.status === "Ready" && TODAY - lastChange(b) > 3 * DAY) return "Waiting 3+ days";
  return null;
}

function jobLine(b) {
  if (b.service === "stringing") return [b.item, b.stringType, b.tension].filter(Boolean).join(" · ");
  return [b.item, b.issue].filter(Boolean).join(" · ");
}

const slotText = (b) => `${b.slot.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · ${b.time}`;

export function BookingsSection({ store }) {
  const [view, setView] = useState("board");
  const [search, setSearch] = useState("");
  const [service, setService] = useState("all");
  const [openCode, setOpenCode] = useState(null);
  const [busy, setBusy] = useState(null);

  const q = search.trim().toLowerCase();
  const matches = (b) =>
    (service === "all" || b.service === service) && (!q || `${b.code} ${b.customer} ${b.phone ?? ""} ${b.item ?? ""}`.toLowerCase().includes(q));
  const active = store.bookings.filter((b) => BOARD.includes(b.status));
  const finished = store.bookings.filter((b) => !BOARD.includes(b.status) && matches(b));
  const open = store.bookings.find((b) => b.code === openCode);

  const dropOffsToday = active.filter((b) => b.status === "Booked" && sameDay(b.slot, TODAY));
  const working = active.filter((b) => b.status === "Received" || b.status === "In progress");
  const ready = active.filter((b) => b.status === "Ready");
  const waiting = active.filter((b) => alertFor(b));

  // Quick moves from the board; "Collected" opens the job so staff confirm the amount paid
  async function quickMove(b) {
    const next = nextOf(b.status);
    if (next === "Collected") return setOpenCode(b.code);
    setBusy(b.code);
    try {
      await store.updateBooking(b.code, { status: next });
    } catch (err) {
      window.alert(err.message);
    }
    setBusy(null);
  }

  return (
    <>
      <SectionHeader
        title="Service bookings"
        subtitle="Stringing and repair jobs. Each status change sends the customer a notification and an email."
      />

      <div className="ad-tiles" style={tilesGrid}>
        <StatTile label="Drop-offs today" value={dropOffsToday.length} icon="calendar" />
        <StatTile label="In the workshop" value={working.length} icon="refresh" tone={working.length ? "warning" : undefined} />
        <StatTile label="Ready to collect" value={ready.length} icon="check" tone={ready.length ? "success" : undefined} />
        <StatTile label="Need attention" value={waiting.length} sub="missed drop-off or waiting 3+ days" icon="alert" tone={waiting.length ? "danger" : "success"} />
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: "1rem" }}>
        <Tabs
          tabs={[
            { id: "board", label: "Workshop board", count: active.filter(matches).length },
            { id: "finished", label: "Finished jobs", count: finished.length },
          ]}
          active={view}
          onChange={setView}
        />
        <SearchBox value={search} onChange={setSearch} placeholder="Search code, customer, phone or item…" />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[{ id: "all", label: "All services" }, ...SERVICES.map((s) => ({ id: s.id, label: SHORT_LABEL[s.id] }))].map((s) => (
            <button key={s.id} type="button" className="ui-chip" aria-pressed={service === s.id} onClick={() => setService(s.id)} style={filterChip(service === s.id)}>
              {s.id !== "all" && <span style={{ width: 8, height: 8, borderRadius: "50%", background: SERVICE_COLOR[s.id] }} />}
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {store.bookings.length === 0 ? (
        <TableWrap>
          <EmptyState icon="calendar" title="No bookings yet" text="Jobs that customers book on the Book Service page appear here." />
        </TableWrap>
      ) : view === "board" ? (
        <div className="ad-board" style={boardGrid}>
          {BOARD.map((status) => {
            const cards = active.filter((b) => b.status === status && matches(b)).sort((a, b) => a.slot - b.slot);
            return (
              <section key={status} style={column} aria-label={`${status} jobs`}>
                <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4px 10px" }}>
                  <BookingStatus status={status} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: T.muted }}>{cards.length}</span>
                </header>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {cards.length === 0 && <p style={{ fontSize: 13, color: T.faint, textAlign: "center", padding: "1.5rem 0.5rem", margin: 0 }}>Nothing here</p>}
                  {cards.map((b) => (
                    <BookingCard key={b.code} booking={b} busy={busy === b.code} onOpen={() => setOpenCode(b.code)} onMove={() => quickMove(b)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <FinishedTable bookings={finished} onOpen={setOpenCode} />
      )}

      {open && <BookingDrawer key={open.code} booking={open} store={store} onClose={() => setOpenCode(null)} />}
    </>
  );
}

function BookingCard({ booking: b, busy, onOpen, onMove }) {
  const next = nextOf(b.status);
  const alert = alertFor(b);
  return (
    <article
      className="ad-job"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())}
      style={{ ...card, borderLeft: `4px solid ${SERVICE_COLOR[b.service]}` }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: SERVICE_COLOR[b.service], textTransform: "uppercase" }}>{SHORT_LABEL[b.service]}</span>
        <span style={{ fontSize: 11, color: T.faint, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{b.code}</span>
      </div>
      <p style={{ margin: "6px 0 2px", fontSize: 14, fontWeight: 600, color: T.ink }}>{b.customer}</p>
      <p style={{ margin: 0, fontSize: 13, color: T.text, lineHeight: 1.4 }}>{jobLine(b) || b.itemName}</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8, fontSize: 12, color: T.muted }}>
        <span style={meta}>
          <Icon name="clock" size={13} /> {slotText(b)}
        </span>
        {b.photos.length > 0 && (
          <span style={meta}>
            <Icon name="camera" size={13} /> {b.photos.length}
          </span>
        )}
      </div>
      {alert && (
        <div style={{ marginTop: 8 }}>
          <Badge tone="danger" icon="alert">{alert}</Badge>
        </div>
      )}
      {next && (
        <Button
          size="sm"
          variant={next === "Collected" ? "secondary" : "primary"}
          icon={NEXT_ACTION[next].icon}
          full
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            onMove();
          }}
          style={{ marginTop: 10 }}
        >
          {busy ? "Saving…" : NEXT_ACTION[next].label}
        </Button>
      )}
    </article>
  );
}

function FinishedTable({ bookings, onOpen }) {
  if (bookings.length === 0) {
    return (
      <TableWrap>
        <EmptyState icon="check" title="No finished jobs" text="Collected and cancelled bookings appear here." />
      </TableWrap>
    );
  }
  return (
    <TableWrap maxHeight="70vh">
      <Table minWidth={760}>
        <thead>
          <tr>
            <Th>Booking</Th>
            <Th>Customer</Th>
            <Th>Job</Th>
            <Th>Drop-off</Th>
            <Th>Status</Th>
            <Th align="right">Paid</Th>
          </tr>
        </thead>
        <tbody>
          {[...bookings].sort((a, b) => b.slot - a.slot).map((b) => (
            <tr key={b.code} className="ad-row" onClick={() => onOpen(b.code)} style={{ cursor: "pointer" }}>
              <Td>
                <span style={{ fontWeight: 600, color: T.ink, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13 }}>{b.code}</span>
                <div style={{ fontSize: 12, color: SERVICE_COLOR[b.service], fontWeight: 600 }}>{SHORT_LABEL[b.service]}</div>
              </Td>
              <Td>{b.customer}</Td>
              <Td muted>{jobLine(b) || b.itemName}</Td>
              <Td muted>{slotText(b)}</Td>
              <Td>
                <BookingStatus status={b.status} />
              </Td>
              <Td align="right" num>
                {b.paymentStatus === "Paid" ? <strong style={{ color: T.ink }}>{rm(b.total)}</strong> : <span style={{ color: T.faint }}>—</span>}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableWrap>
  );
}

// ===================================================================
// Job detail: customer, job, photos, timeline, and the next step
// ===================================================================

function BookingDrawer({ booking: b, store, onClose }) {
  const next = nextOf(b.status);
  const finished = !BOARD.includes(b.status);
  const [note, setNote] = useState("");
  const [extra, setExtra] = useState(b.extraCharge ? String(b.extraCharge) : "");
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const takesCharge = next === "Ready" || next === "Collected";
  const total = b.fee + (Number(extra) > 0 ? Number(extra) : 0);

  async function save(status) {
    setError("");
    if (status === "Cancelled" && !note.trim()) return setError("Tell the customer why the booking is cancelled.");
    if (takesCharge && extra !== "" && !(Number(extra) >= 0)) return setError("The extra charge must be a number (0 or more).");
    setSaving(true);
    try {
      await store.updateBooking(b.code, {
        status,
        note: note.trim() || undefined,
        extraCharge: status !== "Cancelled" && takesCharge && extra !== "" ? extra : undefined,
      });
      setNote("");
      setCancelling(false);
      if (status === "Collected" || status === "Cancelled") onClose();
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  }

  return (
    <Drawer onClose={onClose} title={`${b.serviceLabel}`} subtitle={`${b.code} · ${slotText(b)}`}>
      <StatusTrack status={b.status} />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, margin: "1.25rem 0" }}>
        <InfoBlock label="Customer">
          <strong style={{ color: T.ink }}>{b.customer}</strong>
          {b.phone && (
            <a href={`tel:${b.phone}`} style={{ display: "block", color: T.brand, fontSize: 13, marginTop: 2 }}>
              {b.phone}
            </a>
          )}
          <span style={{ display: "block", color: T.muted, fontSize: 12, marginTop: 2, wordBreak: "break-all" }}>{b.email}</span>
        </InfoBlock>
        <InfoBlock label="Payment at collection">
          <strong style={{ color: T.ink, fontSize: 16 }}>{rm(b.total)}</strong>
          <span style={{ display: "block", fontSize: 12, color: T.muted, marginTop: 2 }}>
            Fee {rm(b.fee)}
            {b.extraCharge > 0 && ` + extra ${rm(b.extraCharge)}`}
          </span>
          <div style={{ marginTop: 6 }}>{b.paymentStatus === "Paid" ? <Badge tone="success" icon="check">Paid</Badge> : <Badge tone="neutral">Not paid yet</Badge>}</div>
        </InfoBlock>
      </div>

      <p style={sectionLabel}>The job</p>
      <dl style={{ margin: "0 0 1.25rem", display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 14px", fontSize: 14 }}>
        {[
          ["Item", b.item || "Not given"],
          ...(b.service === "stringing" ? [["String", b.stringType], ["Tension", b.tension]] : [["Repair", b.issue]]),
          ...(b.notes ? [["Customer notes", b.notes]] : []),
          ["Booked", fmtDateTime(b.createdAt)],
        ].map(([k, v]) => (
          <div key={k} style={{ display: "contents" }}>
            <dt style={{ color: T.muted }}>{k}</dt>
            <dd style={{ margin: 0, color: T.ink }}>{v}</dd>
          </div>
        ))}
      </dl>

      {b.photos.length > 0 && (
        <>
          <p style={sectionLabel}>Photos from the customer</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: "1.25rem" }}>
            {b.photos.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noreferrer" title="Open full size">
                <img src={url} alt={`Photo ${i + 1} of the ${b.itemName}`} style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 10, border: `1px solid ${T.line}`, display: "block" }} />
              </a>
            ))}
          </div>
        </>
      )}

      <p style={sectionLabel}>Timeline</p>
      <ol style={{ listStyle: "none", margin: "0 0 1.25rem", padding: 0 }}>
        {[...b.history].reverse().map((h, i) => (
          <li key={i} style={{ display: "flex", gap: 10, paddingBottom: 12 }}>
            <span style={{ width: 10, height: 10, borderRadius: "50%", marginTop: 5, flexShrink: 0, background: i === 0 ? T.brand : T.lineStrong }} />
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{h.status}</p>
              <p style={{ margin: "1px 0 0", fontSize: 12, color: T.muted }}>
                {fmtDateTime(h.at)} · {h.byRole === "customer" ? "by the customer" : `by ${h.byName || "staff"}`}
              </p>
              {h.note && <p style={{ margin: "4px 0 0", fontSize: 13, color: T.text, background: T.subtle, borderRadius: 8, padding: "6px 10px" }}>“{h.note}”</p>}
            </div>
          </li>
        ))}
      </ol>

      {!finished && (
        <div style={{ borderTop: `1px solid ${T.line}`, paddingTop: "1rem", display: "flex", flexDirection: "column", gap: 12 }}>
          {error && <Callout tone="danger" icon="alert">{error}</Callout>}
          <Field
            multiline
            rows={2}
            label={cancelling ? "Reason for cancelling (sent to the customer)" : "Note to the customer (optional)"}
            placeholder={cancelling ? "e.g. The frame crack is too deep to repair safely." : "e.g. Replaced 2 broken grommets."}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {takesCharge && !cancelling && (
            <Field
              label="Extra charge (RM)"
              type="number"
              min="0"
              step="0.50"
              placeholder="0.00"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              hint={`Parts or extra work found during the job. Customer pays ${rm(total)} in total.`}
            />
          )}
          {cancelling ? (
            <div style={{ display: "flex", gap: 8 }}>
              <Button variant="secondary" onClick={() => setCancelling(false)} style={{ flex: 1 }}>
                Keep booking
              </Button>
              <Button variant="danger" icon="x" disabled={saving} onClick={() => save("Cancelled")} style={{ flex: 1 }}>
                {saving ? "Cancelling…" : "Cancel booking"}
              </Button>
            </div>
          ) : (
            <>
              <Button icon={NEXT_ACTION[next].icon} disabled={saving} onClick={() => save(next)} full>
                {saving ? "Saving…" : next === "Collected" ? `Collected · paid ${rm(total)}` : NEXT_ACTION[next].label}
              </Button>
              <p style={{ margin: 0, fontSize: 12, color: T.muted, display: "flex", alignItems: "center", gap: 6 }}>
                <Icon name="bell" size={14} /> {b.customer.split(" ")[0]} gets a notification and an email when you save.
              </p>
              <button type="button" onClick={() => setCancelling(true)} style={cancelLink}>
                Cancel this booking…
              </button>
            </>
          )}
        </div>
      )}
      {finished && (
        <Callout icon="info">
          This job is {b.status.toLowerCase()}
          {b.paidAt && ` · paid ${relativeDay(new Date(b.paidAt)).toLowerCase()}`}.
        </Callout>
      )}
    </Drawer>
  );
}

// A compact 5-step progress line
function StatusTrack({ status }) {
  const cancelled = status === "Cancelled";
  const at = BOOKING_FLOW.indexOf(status);
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {BOOKING_FLOW.map((s, i) => (
          <span key={s} style={{ flex: 1, height: 6, borderRadius: 999, background: cancelled ? T.dangerSoft : i <= at ? T.brand : T.line }} />
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 11, color: T.muted }}>
        {cancelled ? (
          <span style={{ color: T.danger, fontWeight: 600 }}>Cancelled</span>
        ) : (
          BOOKING_FLOW.map((s, i) => (
            <span key={s} style={{ fontWeight: i === at ? 700 : 400, color: i === at ? T.ink : T.muted }}>
              {s}
            </span>
          ))
        )}
      </div>
    </div>
  );
}

function InfoBlock({ label, children }) {
  return (
    <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, padding: "0.75rem 0.9rem", fontSize: 14, minWidth: 0 }}>
      <p style={{ ...eyebrowStyle, marginBottom: 6 }}>{label}</p>
      {children}
    </div>
  );
}

const tilesGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: "1.25rem" };
const boardGrid = { display: "grid", gridTemplateColumns: "repeat(4, minmax(220px, 1fr))", gap: 12, alignItems: "start", overflowX: "auto", paddingBottom: 4 };
const column = { background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 14, padding: 10, minHeight: 160 };
const card = {
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 12,
  padding: "10px 12px",
  cursor: "pointer",
  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
  outline: "none",
};
const meta = { display: "inline-flex", alignItems: "center", gap: 4 };
const sectionLabel = { ...eyebrowStyle, margin: "0 0 8px" };
const cancelLink = { alignSelf: "center", border: "none", background: "none", color: T.danger, fontSize: 13, fontWeight: 600, cursor: "pointer", padding: 4 };

function filterChip(selected) {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 12px",
    borderRadius: 999,
    border: `1px solid ${selected ? T.brand : T.line}`,
    background: selected ? T.brandSoft : T.surface,
    color: selected ? T.brand : T.text,
    fontSize: 13,
    fontWeight: selected ? 600 : 500,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };
}
