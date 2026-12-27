// Service bookings — the workshop for staff (and the boss in "Do staff work"). Active jobs are a compact job list
// (JobList: one row each, stage tabs, day filter, one-click next step, tick several to move them together) so 20+
// jobs a day stay on one screen; a row opens the same detail drawer.
// Repairs arrive as photos first: in "Photo review" staff send a price (or say it can't be repaired), and the
// customer accepts it and picks a drop-off time. Stringing is booked straight onto the board.
// The "Strings & grips" tab (StringsPanel.jsx) shows the string / grip stock customers choose from (Products & stock).
// Jobs then move Booked → Received → In progress → Ready → Collected, one click at a time; every change is saved
// with who/when/note and the customer gets a notification (website bell + email). See server/lib/bookings.js.
import { useState } from "react";
import { T, TONES, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, Drawer, EmptyState, Field, Select, Tabs } from "../components/ui";
import { BOOKING_ENDED, BOOKING_SLOTS, QUOTE_VALID_DAYS, SERVICES, fixedRepairTime, noShowKept, noShowRefund } from "../constants";
import { BOOKING_FLOW, TODAY } from "./adminData";
import { BookingStatus, SearchBox, SectionHeader, StatTile, Table, TableWrap, Td, Th } from "./AdminUI";
import { fmtDateTime, relativeDay, rm } from "./format";
import { StringsPanel } from "./StringsPanel";
import { paidWith } from "../payments/paymentText";
import { racketSets, stringingSummary } from "../stringingText";

const REVIEW = ["Awaiting review", "Quoted"];
const BOARD = ["Booked", "Received", "In progress", "Ready"];
const REVIEW_TITLE = { "Awaiting review": "To review", Quoted: "Waiting for customer" };

// One colour per service, used as the card's stripe and in the filter chips
// (tennisRepair: older bookings only, the service is no longer offered)
const SERVICE_COLOR = { stringing: T.chart, racketRepair: T.warning, shoesRepair: T.success, tennisRepair: T.brand };
const SHORT_LABEL = { stringing: "Stringing", racketRepair: "Racket repair", shoesRepair: "Shoes repair", tennisRepair: "Tennis repair" };

// The button that moves a job to its next status
const NEXT_ACTION = {
  Received: { label: "Mark received", icon: "package" },
  "In progress": { label: "Start work", icon: "refresh" },
  Ready: { label: "Mark ready", icon: "check" },
  Collected: { label: "Collected & paid", icon: "bag" },
};

const DAY = 24 * 60 * 60 * 1000;
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const nextOf = (status) => (BOARD.includes(status) ? BOOKING_FLOW[BOOKING_FLOW.indexOf(status) + 1] : null);
const lastChange = (b) => b.history.at(-1)?.at ?? b.updatedAt;
const shortDay = (d) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Warnings shown on a card
function alertFor(b) {
  if (b.status === "Awaiting review" && TODAY - b.createdAt > DAY) return "Waiting 1+ day for a price";
  if (b.status === "Quoted" && b.quote?.expired) return "Price expired";
  if (b.status === "Booked" && b.slot < TODAY && !sameDay(b.slot, TODAY)) return "Not dropped off yet";
  if (["Received", "In progress"].includes(b.status) && b.pickup && b.pickup < TODAY && !sameDay(b.pickup, TODAY)) return "Past pick-up date";
  if (b.status === "Ready" && TODAY - lastChange(b) > 3 * DAY) return "Waiting 3+ days";
  return null;
}

function jobLine(b) {
  if (b.service === "stringing") return [b.sport === "Tennis" ? "Tennis" : null, b.item, stringingSummary(b)].filter(Boolean).join(" · ");
  return [b.item, b.issue].filter(Boolean).join(" · ");
}

const slotText = (b) => (b.slot ? `${shortDay(b.slot)} · ${b.time}` : "No drop-off yet");
const sortTime = (b) => b.slot ?? b.createdAt;

export function BookingsSection({ store, go }) {
  const toReviewCount = store.bookings.filter((b) => b.status === "Awaiting review").length;
  const [view, setView] = useState(toReviewCount ? "review" : "board");
  const [search, setSearch] = useState("");
  const [service, setService] = useState("all");
  const [openCode, setOpenCode] = useState(null);
  const [busy, setBusy] = useState(null);

  const q = search.trim().toLowerCase();
  const matches = (b) =>
    (service === "all" || b.service === service) && (!q || `${b.code} ${b.customer} ${b.phone ?? ""} ${b.item ?? ""}`.toLowerCase().includes(q));
  const reviewing = store.bookings.filter((b) => REVIEW.includes(b.status));
  const active = store.bookings.filter((b) => BOARD.includes(b.status));
  const finished = store.bookings.filter((b) => !BOARD.includes(b.status) && !REVIEW.includes(b.status) && matches(b));
  const open = store.bookings.find((b) => b.code === openCode);

  const dropOffsToday = active.filter((b) => b.status === "Booked" && sameDay(b.slot, TODAY));
  const working = active.filter((b) => b.status === "Received" || b.status === "In progress");
  const ready = active.filter((b) => b.status === "Ready");
  const waiting = [...reviewing, ...active].filter((b) => alertFor(b));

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

  const columns = view === "review" ? REVIEW : BOARD;
  const pool = view === "review" ? reviewing : active;

  return (
    <>
      <SectionHeader
        title="Service bookings"
        subtitle="Price repairs from their photos, then move each job along. Every change sends the customer a notification and an email."
      />

      <div className="mgr-tiles" style={tilesGrid}>
        <StatTile label="Photos to review" value={toReviewCount} icon="camera" tone={toReviewCount ? "warning" : undefined} />
        <StatTile label="Drop-offs today" value={dropOffsToday.length} icon="calendar" />
        <StatTile label="In the workshop" value={working.length} icon="refresh" tone={working.length ? "warning" : undefined} />
        <StatTile label="Ready to collect" value={ready.length} icon="check" tone={ready.length ? "success" : undefined} />
        <StatTile label="Need attention" value={waiting.length} sub="late, expired or waiting too long" icon="alert" tone={waiting.length ? "danger" : "success"} />
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: "1rem" }}>
        <Tabs
          tabs={[
            { id: "review", label: "Photo review", count: reviewing.filter(matches).length },
            { id: "board", label: "Workshop", count: active.filter(matches).length },
            { id: "finished", label: "Finished", count: finished.length },
            { id: "strings", label: "Strings & grips" },
          ]}
          active={view}
          onChange={setView}
        />
        {view !== "strings" && (
          <>
            <SearchBox value={search} onChange={setSearch} placeholder="Search code, customer, phone or item…" />
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[{ id: "all", label: "All services" }, ...SERVICES.map((s) => ({ id: s.id, label: SHORT_LABEL[s.id] }))].map((s) => (
                <button key={s.id} type="button" className="ui-chip" aria-pressed={service === s.id} onClick={() => setService(s.id)} style={filterChip(service === s.id)}>
                  {s.id !== "all" && <span style={{ width: 8, height: 8, borderRadius: "50%", background: SERVICE_COLOR[s.id] }} />}
                  {s.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {view === "strings" ? (
        <StringsPanel store={store} go={go} />
      ) : store.bookings.length === 0 ? (
        <TableWrap>
          <EmptyState icon="calendar" title="No bookings yet" text="Stringing bookings and repair requests from the Book Service page appear here." />
        </TableWrap>
      ) : view === "finished" ? (
        <FinishedTable bookings={finished} onOpen={setOpenCode} />
      ) : view === "board" ? (
        <JobList jobs={active.filter(matches)} store={store} busy={busy} onOpen={setOpenCode} onMove={quickMove} />
      ) : (
        <div className="mgr-board" style={{ ...boardGrid, gridTemplateColumns: `repeat(${columns.length}, minmax(220px, 1fr))` }}>
          {columns.map((status) => {
            // Same-day pick-ups (priority) first, then by time
            const cards = pool.filter((b) => b.status === status && matches(b)).sort((a, b) => Number(b.priority) - Number(a.priority) || sortTime(a) - sortTime(b));
            return (
              <section key={status} style={column} aria-label={`${status} jobs`}>
                <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4px 10px" }}>
                  {view === "review" ? <span style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>{REVIEW_TITLE[status]}</span> : <BookingStatus status={status} />}
                  <span style={{ fontSize: 12, fontWeight: 700, color: T.muted }}>{cards.length}</span>
                </header>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {cards.length === 0 && (
                    <p style={{ fontSize: 13, color: T.faint, textAlign: "center", padding: "1.5rem 0.5rem", margin: 0 }}>
                      {status === "Awaiting review" ? "No photos to check" : "Nothing here"}
                    </p>
                  )}
                  {cards.map((b) => (
                    <BookingCard key={b.code} booking={b} busy={busy === b.code} onOpen={() => setOpenCode(b.code)} onMove={() => quickMove(b)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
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
      className="mgr-job"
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
      {b.priority && !BOOKING_ENDED.includes(b.status) && (
        <div style={{ marginTop: 6 }}>
          <Badge tone="warning" icon="clock">Priority · same-day pick-up {b.pickupTime}</Badge>
        </div>
      )}
      <p style={{ margin: "6px 0 2px", fontSize: 14, fontWeight: 600, color: T.ink }}>{b.customer}</p>
      <p style={{ margin: 0, fontSize: 13, color: T.text, lineHeight: 1.4 }}>
        {b.rackets > 1 && <strong>{b.rackets} rackets · </strong>}
        {jobLine(b) || b.itemName}
      </p>

      {/* Repair requests: the photos are the job, so show them on the card */}
      {b.status === "Awaiting review" && b.photos.length > 0 && (
        <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
          {b.photos.slice(0, 4).map((url) => (
            <img key={url} src={url} alt="" style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 8, border: `1px solid ${T.line}` }} />
          ))}
          {b.photos.length > 4 && <span style={{ alignSelf: "center", fontSize: 12, color: T.muted }}>+{b.photos.length - 4}</span>}
        </div>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8, fontSize: 12, color: T.muted }}>
        {b.status === "Awaiting review" ? (
          <span style={meta}>
            <Icon name="clock" size={13} /> Sent {relativeDay(b.createdAt).toLowerCase()}
          </span>
        ) : b.status === "Quoted" ? (
          <span style={meta}>
            <Icon name="tag" size={13} /> {rm(b.fee)} · {b.quote?.time}
          </span>
        ) : (
          <>
            <span style={meta}>
              <Icon name="clock" size={13} /> {slotText(b)}
            </span>
            {b.pickup && (
              <span style={meta}>
                <Icon name="bag" size={13} /> Pick-up {shortDay(b.pickup)}{b.pickupTime ? `, ${b.pickupTime}` : ""}
              </span>
            )}
          </>
        )}
        {b.status !== "Awaiting review" && b.photos.length > 0 && (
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
      {b.status === "Awaiting review" && (
        <Button size="sm" icon="tag" full style={{ marginTop: 10 }}>
          Check photos & price
        </Button>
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

// ===================================================================
// Workshop job list: one short row per job, built for 20+ jobs a day
// ===================================================================

// Stage tabs over the active jobs
const STAGES = [
  { id: "all", label: "All", test: () => true },
  { id: "receive", label: "To receive", test: (b) => b.status === "Booked" },
  { id: "workshop", label: "In workshop", test: (b) => b.status === "Received" || b.status === "In progress" },
  { id: "ready", label: "Ready", test: (b) => b.status === "Ready" },
  { id: "late", label: "Needs attention", test: (b) => Boolean(alertFor(b)) },
];

// Drop-off or pick-up on that day
const DAYS = [
  { id: "any", label: "Any day" },
  { id: "today", label: "Today", offset: 0 },
  { id: "tomorrow", label: "Tomorrow", offset: 1 },
];
const onDay = (b, offset) => {
  const day = new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate() + offset);
  return (b.slot && sameDay(b.slot, day)) || (b.pickup && sameDay(b.pickup, day));
};

// Short button text for the next step (the full text is its tooltip)
const NEXT_SHORT = { Received: "Received", "In progress": "Start", Ready: "Ready", Collected: "Collect" };

// Urgent first: same-day pick-ups, then late / waiting jobs, then by drop-off time
const urgency = (b) => (b.priority ? 0 : alertFor(b) ? 1 : 2);

function JobList({ jobs, store, busy, onOpen, onMove }) {
  const [stage, setStage] = useState("all");
  const [day, setDay] = useState("any");
  const [picked, setPicked] = useState(() => new Set());
  const [moving, setMoving] = useState(false);
  const [note, setNote] = useState("");

  const dayDef = DAYS.find((d) => d.id === day);
  const inDay = jobs.filter((b) => day === "any" || onDay(b, dayDef.offset));
  const rows = inDay.filter(STAGES.find((x) => x.id === stage).test).sort((a, b) => urgency(a) - urgency(b) || sortTime(a) - sortTime(b));
  const selected = rows.filter((b) => picked.has(b.code));
  // Collecting needs the payment check in the drawer, so Ready jobs aren't moved in bulk
  const movable = selected.filter((b) => nextOf(b.status) && nextOf(b.status) !== "Collected");
  const sameNext = movable.length > 0 && movable.every((b) => nextOf(b.status) === nextOf(movable[0].status)) ? nextOf(movable[0].status) : null;
  const allPicked = rows.length > 0 && rows.every((b) => picked.has(b.code));

  function toggle(code) {
    setNote("");
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  async function moveSelected() {
    setMoving(true);
    setNote("");
    try {
      const done = await store.moveBookings(movable.map((b) => ({ code: b.code, status: nextOf(b.status) })));
      setPicked(new Set());
      setNote(`${done} job${done === 1 ? "" : "s"} moved. Each customer was notified.`);
    } catch (err) {
      setNote(`Stopped: ${err.message}`);
    }
    setMoving(false);
  }

  return (
    <section style={{ ...cardStyleLite, padding: 0, overflow: "hidden" }}>
      {/* Stage tabs with counts */}
      <div className="mgr-stages" role="tablist" aria-label="Job stage" style={{ display: "flex", overflowX: "auto", borderBottom: `1px solid ${T.line}` }}>
        {STAGES.map((x) => {
          const n = inDay.filter(x.test).length;
          const on = stage === x.id;
          return (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={on}
              className="mgr-stage"
              onClick={() => (setStage(x.id), setPicked(new Set()), setNote(""))}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "12px 16px",
                border: "none",
                borderBottom: `3px solid ${on ? T.brand : "transparent"}`,
                background: "none",
                color: on ? T.ink : T.muted,
                fontSize: 13.5,
                fontWeight: on ? 700 : 600,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {x.id === "late" && <Icon name="alert" size={14} style={{ color: n ? T.danger : T.faint }} />}
              {x.label}
              <span style={{ minWidth: 22, padding: "1px 7px", borderRadius: 999, fontSize: 12, fontWeight: 700, background: x.id === "late" && n ? T.dangerSoft : T.subtle, color: x.id === "late" && n ? T.danger : T.muted }}>{n}</span>
            </button>
          );
        })}
      </div>

      {/* Day filter + select all */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 14px", borderBottom: `1px solid ${T.line}`, background: T.subtle }}>
        {DAYS.map((d) => (
          <button key={d.id} type="button" className="ui-chip" aria-pressed={day === d.id} onClick={() => (setDay(d.id), setPicked(new Set()), setNote(""))} style={filterChip(day === d.id)}>
            {d.label}
          </button>
        ))}
        <span style={{ fontSize: 12, color: T.muted }}>{day === "any" ? "" : "drop-off or pick-up"}</span>
        <label style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: T.text, cursor: rows.length ? "pointer" : "default" }}>
          <input type="checkbox" checked={allPicked} disabled={!rows.length} onChange={() => (setNote(""), setPicked(allPicked ? new Set() : new Set(rows.map((b) => b.code))))} style={checkbox} />
          Select all
        </label>
      </div>

      {/* Bulk bar */}
      {(selected.length > 0 || note) && (
        <div role="status" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 14px", background: T.brandSoft, borderBottom: `1px solid ${T.brandLine}` }}>
          {selected.length > 0 ? (
            <>
              <strong style={{ fontSize: 13.5, color: T.ink }}>{selected.length} selected</strong>
              {movable.length > 0 && <Button size="sm" icon={sameNext ? NEXT_ACTION[sameNext].icon : "arrowRight"} disabled={!movable.length || moving} onClick={moveSelected}>
                {moving ? "Moving…" : sameNext ? `${NEXT_ACTION[sameNext].label} (${movable.length})` : `Move ${movable.length} to next step`}
              </Button>}
              {movable.length < selected.length && <span style={{ fontSize: 12, color: T.muted }}>Ready jobs are collected one by one (payment check).</span>}
              <button type="button" onClick={() => setPicked(new Set())} style={{ marginLeft: "auto", border: "none", background: "none", color: T.brand, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                Clear
              </button>
            </>
          ) : (
            <span style={{ fontSize: 13, color: T.ink }}>{note}</span>
          )}
        </div>
      )}

      {/* Rows */}
      {rows.length === 0 ? (
        <p style={{ margin: 0, padding: "2.5rem 1rem", textAlign: "center", fontSize: 14, color: T.muted }}>No jobs here.</p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {rows.map((b) => (
            <JobRow key={b.code} booking={b} showStatus={stage === "all" || stage === "late" || stage === "workshop"} picked={picked.has(b.code)} busy={busy === b.code} onPick={() => toggle(b.code)} onOpen={() => onOpen(b.code)} onMove={() => onMove(b)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function JobRow({ booking: b, showStatus, picked, busy, onPick, onOpen, onMove }) {
  const next = nextOf(b.status);
  const alert = alertFor(b);
  const today = b.slot && sameDay(b.slot, TODAY);
  return (
    <li
      className="mgr-jobrow"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.target === e.currentTarget && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())}
      aria-label={`${b.customer}, ${SHORT_LABEL[b.service]}, ${b.status}. Open details.`}
      style={{ display: "grid", gridTemplateColumns: "26px 96px minmax(0, 1.1fr) minmax(0, 2fr) auto auto", alignItems: "center", gap: 12, padding: "9px 14px", borderBottom: `1px solid ${T.line}`, background: picked ? T.brandSoft : T.surface, cursor: "pointer" }}
    >
      <span className="mgr-jr-check" onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={picked} onChange={onPick} aria-label={`Select ${b.code}`} style={checkbox} />
      </span>
      <span className="mgr-jr-time" style={{ fontSize: 13, fontWeight: 700, color: T.ink, fontVariantNumeric: "tabular-nums", lineHeight: 1.25 }}>
        {b.slot ? (today ? b.time : shortDay(b.slot)) : "—"}
        {b.slot && !today && <span style={{ display: "block", fontSize: 11.5, fontWeight: 500, color: T.muted }}>{b.time}</span>}
      </span>
      <span className="mgr-jr-who" style={{ minWidth: 0 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 14, fontWeight: 600, color: T.ink }}>
          <span title={SHORT_LABEL[b.service]} style={{ width: 9, height: 9, borderRadius: "50%", flexShrink: 0, background: SERVICE_COLOR[b.service] }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.customer}</span>
        </span>
        <span style={{ display: "block", marginLeft: 16, fontSize: 11.5, color: T.faint, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{b.code}</span>
      </span>
      <span className="mgr-jr-job" style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 13, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {b.slot && <strong className="mgr-jr-ptime" style={{ display: "none", color: T.ink }}>{today ? b.time : `${shortDay(b.slot)}, ${b.time}`} · </strong>}
          {b.rackets > 1 && <strong>{b.rackets} rackets · </strong>}
          {jobLine(b) || b.itemName || SHORT_LABEL[b.service]}
        </span>
        <span style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 3 }}>
          {showStatus && <BookingStatus status={b.status} />}
          {b.priority && (
            <Badge tone="warning" icon="clock">
              Same-day {b.pickupTime || "pick-up"}
            </Badge>
          )}
          {alert && <Badge tone="danger" icon="alert">{alert}</Badge>}
          {!b.priority && b.pickup && <span style={{ ...meta, fontSize: 11.5, color: T.muted }}><Icon name="bag" size={12} /> Pick-up {shortDay(b.pickup)}</span>}
        </span>
      </span>
      <span className="mgr-jr-extra" style={{ fontSize: 12, color: T.muted, whiteSpace: "nowrap" }}>
        {b.photos.length > 0 && (
          <span style={meta}>
            <Icon name="camera" size={13} /> {b.photos.length}
          </span>
        )}
      </span>
      <span className="mgr-jr-action" onClick={(e) => e.stopPropagation()}>
        {next && (
          <Button size="sm" variant={next === "Collected" ? "secondary" : "primary"} iconRight="arrowRight" disabled={busy} onClick={onMove} title={NEXT_ACTION[next].label} style={{ minWidth: 104 }}>
            {busy ? "Saving…" : NEXT_SHORT[next]}
          </Button>
        )}
      </span>
    </li>
  );
}

function FinishedTable({ bookings, onOpen }) {
  if (bookings.length === 0) {
    return (
      <TableWrap>
        <EmptyState icon="check" title="No finished jobs" text="Collected, cancelled, declined and not-repairable jobs appear here." />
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
          {[...bookings].sort((a, b) => sortTime(b) - sortTime(a)).map((b) => (
            <tr key={b.code} className="mgr-row" onClick={() => onOpen(b.code)} style={{ cursor: "pointer" }}>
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
                {b.paymentStatus === "Paid" ? (
                  <strong style={{ color: T.ink }}>{rm(b.paidOnline > 0 ? b.paidOnline + (b.status === "Collected" ? b.extraCharge : 0) : b.total)}</strong>
                ) : b.paymentStatus === "Refunded" ? (
                  <span style={{ color: T.muted }}>Refunded</span>
                ) : (
                  <span style={{ color: T.faint }}>—</span>
                )}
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
  const inWorkshop = BOARD.includes(b.status);
  const canQuote = b.isRepair && ["Awaiting review", "Quoted", "Declined"].includes(b.status);
  const canCancel = inWorkshop || REVIEW.includes(b.status);
  const [note, setNote] = useState("");
  const [extra, setExtra] = useState(b.extraCharge ? String(b.extraCharge) : "");
  const [cancelling, setCancelling] = useState(false);
  const [refundTo, setRefundTo] = useState("card"); // where a paid booking's money goes when it is cancelled: the card, or the customer's wallet
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const takesCharge = next === "Ready" || next === "Collected";
  const total = b.fee + (Number(extra) > 0 ? Number(extra) : 0);
  // Paid online when booked / accepted: only an extra charge is taken at the counter
  const due = Math.max(0, Math.round((total - b.paidOnline) * 100) / 100);
  const refundOnCancel = b.paidOnline > 0 && b.paymentStatus === "Paid";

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
        refundTo: status === "Cancelled" && refundOnCancel ? refundTo : undefined,
      });
      setNote("");
      setCancelling(false);
      if (status === "Collected" || status === "Cancelled") onClose();
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  }

  const subtitle = b.slot ? `${b.code} · drop-off ${slotText(b)}` : `${b.code} · sent ${fmtDateTime(b.createdAt)}`;

  return (
    <Drawer onClose={onClose} title={b.serviceLabel} subtitle={subtitle}>
      <StatusTrack booking={b} />
      {b.priority && !BOOKING_ENDED.includes(b.status) && (
        <div style={{ marginTop: "1rem" }}>
          <Callout tone="warning" icon="clock" title="Priority job: same-day pick-up">
            The customer collects on the drop-off day, from {b.pickupTime}. Do this one first.
          </Callout>
        </div>
      )}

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
        <InfoBlock label={b.status === "Awaiting review" ? "Price" : "Payment at collection"}>
          {b.status === "Awaiting review" ? (
            <span style={{ color: T.muted, fontSize: 13 }}>Not priced yet</span>
          ) : (
            <>
              <strong style={{ color: T.ink, fontSize: 16 }}>{rm(b.total)}</strong>
              <span style={{ display: "block", fontSize: 12, color: T.muted, marginTop: 2 }}>
                {b.isRepair ? "Quoted" : "Fee"} {rm(b.fee)}
                {b.pickupFee > 0 && ` (incl. ${rm(b.pickupFee)} pick-up)`}
                {b.extraCharge > 0 && ` + extra ${rm(b.extraCharge)}`}
              </span>
              <div style={{ marginTop: 6, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
                {b.paymentStatus === "Refunded" ? (
                  <Badge tone="warning">
                    Refunded {rm(b.refundAmount ?? b.paidOnline)} · {paidWith(b)}
                  </Badge>
                ) : b.paidOnline > 0 ? (
                  <Badge tone="success" icon="check">Paid online {rm(b.paidOnline)} · {paidWith(b)}</Badge>
                ) : b.paymentStatus === "Paid" ? (
                  <Badge tone="success" icon="check">Paid</Badge>
                ) : (
                  <Badge tone="neutral">Not paid yet</Badge>
                )}
                {b.amountDue > 0 && b.paidOnline > 0 && <span style={{ fontSize: 12, color: T.muted }}>Take {rm(b.amountDue)} at the counter</span>}
              </div>
            </>
          )}
        </InfoBlock>
      </div>

      <p style={sectionLabel}>The job</p>
      <dl style={{ margin: "0 0 1.25rem", display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 14px", fontSize: 14 }}>
        {[
          ...(racketSets(b).length > 1 ? [] : [["Item", b.item || "Not given"]]),
          ...(b.service === "stringing" ? [["Sport", b.sport || "Badminton"], ["Rackets", String(b.rackets || 1)], ...(racketSets(b).length > 1 ? racketSets(b).flatMap((s, i) => [[`Racket ${i + 1}`, `${s.stringType} · ${s.tension}`], ...(s.gripType ? [[`Grip · racket ${i + 1}`, s.gripType]] : []), ...(s.item ? [[`Model · racket ${i + 1}`, s.item]] : []), ...(s.notes ? [[`Notes · racket ${i + 1}`, s.notes]] : [])]) : [["String", b.stringType], ["Tension", b.tension], ...(b.gripType ? [["Grip", b.gripType]] : [])])] : [["Repair", b.issue], ...(b.stringType ? [["New string", `${b.stringType} · ${rm(b.stringPrice)}`]] : []), ...(b.gripType ? [["New grip", `${b.gripType} · ${rm(b.gripPrice)}`]] : [])]),
          // Each racket's notes are right under its string; one racket (or a repair) keeps "Customer notes"
          ...(racketSets(b).length <= 1 && b.notes ? [["Customer notes", b.notes]] : []),
          ...(b.slot ? [["Drop-off", slotText(b)]] : []),
          ...(b.pickup
            ? [["Pick-up", `${b.pickup.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}${b.pickupTime ? ` at ${b.pickupTime}` : " (any time)"}${b.priority ? " · priority" : ""}`]]
            : b.slot
              ? [["Pick-up", "Not chosen: tell the customer when it is ready"]]
              : []),
          ["Sent", fmtDateTime(b.createdAt)],
        ].map(([k, v]) => (
          <div key={k} style={{ display: "contents" }}>
            <dt style={{ color: T.muted }}>{k}</dt>
            <dd style={{ margin: 0, color: T.ink }}>{v}</dd>
          </div>
        ))}
      </dl>

      {b.photos.length > 0 && (
        <>
          <p style={sectionLabel}>Photos from the customer · tap to open full size</p>
          <div style={{ display: "grid", gridTemplateColumns: b.status === "Awaiting review" ? "repeat(2, 1fr)" : "repeat(auto-fill, 96px)", gap: 8, marginBottom: "1.25rem" }}>
            {b.photos.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noreferrer" title="Open full size" className="mgr-photo">
                <img
                  src={url}
                  alt={`Photo ${i + 1} of the ${b.itemName}`}
                  style={{ width: "100%", aspectRatio: "1", height: b.status === "Awaiting review" ? "auto" : 96, objectFit: "cover", borderRadius: 10, border: `1px solid ${T.line}`, display: "block" }}
                />
              </a>
            ))}
          </div>
        </>
      )}

      {canQuote && <QuotePanel booking={b} store={store} />}

      {inWorkshop && <PickupPanel booking={b} store={store} />}

      <p style={sectionLabel}>Timeline</p>
      <ol style={{ listStyle: "none", margin: "0 0 1.25rem", padding: 0 }}>
        {[...b.history].reverse().map((h, i) => (
          <li key={i} style={{ display: "flex", gap: 10, paddingBottom: 12 }}>
            <span style={{ width: 10, height: 10, borderRadius: "50%", marginTop: 5, flexShrink: 0, background: i === 0 ? T.brand : T.lineStrong }} />
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{h.status === "Booked" && b.isRepair && h.byRole === "customer" ? "Price accepted · booked" : h.status}</p>
              <p style={{ margin: "1px 0 0", fontSize: 12, color: T.muted }}>
                {fmtDateTime(h.at)} · {h.byRole === "customer" ? "by the customer" : `by ${h.byName || "staff"}`}
              </p>
              {h.note && <p style={{ margin: "4px 0 0", fontSize: 13, color: T.text, background: T.subtle, borderRadius: 8, padding: "6px 10px" }}>“{h.note}”</p>}
            </div>
          </li>
        ))}
      </ol>

      {b.service === "stringing" && b.status === "Booked" && b.dropOffPassed && <NoShowPanel booking={b} store={store} onDone={onClose} />}
      {b.noShow && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="warning" icon="alert" title="No-show">
            The customer missed the drop-off. {rm(Math.max(0, b.paidOnline - (b.refundAmount || 0)))} labour kept
            {b.refundAmount > 0 ? `, ${rm(b.refundAmount)} refunded` : ""}.
          </Callout>
        </div>
      )}

      {canCancel && (
        <div style={{ borderTop: `1px solid ${T.line}`, paddingTop: "1rem", display: "flex", flexDirection: "column", gap: 12 }}>
          {error && <Callout tone="danger" icon="alert">{error}</Callout>}
          {(inWorkshop || cancelling) && (
            <Field
              multiline
              rows={2}
              label={cancelling ? "Reason for cancelling (sent to the customer)" : "Note to the customer (optional)"}
              placeholder={cancelling ? "e.g. The customer asked us to cancel by phone." : "e.g. Replaced 2 broken grommets."}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
          {takesCharge && !cancelling && (
            <Field
              label="Extra charge (RM)"
              type="number"
              min="0"
              step="0.50"
              placeholder="0.00"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              hint={
                b.paidOnline > 0
                  ? `Parts or extra work found during the job. ${rm(b.paidOnline)} was paid online; the customer pays ${rm(due)} at the counter.`
                  : `Parts or extra work found during the job. Customer pays ${rm(total)} in total.`
              }
            />
          )}
          {cancelling && refundOnCancel && (
            <>
              <Select
                label={`Return the ${rm(b.paidOnline)} paid online to`}
                value={refundTo}
                onChange={setRefundTo}
                options={[
                  { value: "card", label: `The customer's ${paidWith(b)} (through Stripe)` },
                  { value: "wallet", label: "The customer's wallet on the website" },
                ]}
              />
              <Callout tone="info" icon="wallet">
                {refundTo === "wallet"
                  ? `${rm(b.paidOnline)} goes into ${b.customer.split(" ")[0]}'s wallet. They can spend it on a shop order or ask to withdraw it; you pay withdrawals under Withdrawals (boss).`
                  : `The ${rm(b.paidOnline)} is refunded to the customer's ${paidWith(b)} through Stripe.`}
              </Callout>
            </>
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
              {next && (
                <>
                  <Button icon={NEXT_ACTION[next].icon} disabled={saving} onClick={() => save(next)} full>
                    {saving ? "Saving…" : next === "Collected" ? (due > 0 ? `Collected · took ${rm(due)}` : "Collected · paid online") : NEXT_ACTION[next].label}
                  </Button>
                  <p style={{ margin: 0, fontSize: 12, color: T.muted, display: "flex", alignItems: "center", gap: 6 }}>
                    <Icon name="bell" size={14} /> {b.customer.split(" ")[0]} gets a notification and an email when you save.
                  </p>
                </>
              )}
              <button type="button" onClick={() => setCancelling(true)} style={cancelLink}>
                Cancel this booking…
              </button>
            </>
          )}
        </div>
      )}
      {!canCancel && !canQuote && (
        <Callout icon="info">
          This job is {b.status.toLowerCase()}
          {b.paidAt && ` · paid ${relativeDay(new Date(b.paidAt)).toLowerCase()}`}.
        </Callout>
      )}
    </Drawer>
  );
}

// Stringing still "Booked" after its drop-off time: the customer didn't come. Cancel it as a no-show: the labour
// is kept (the hour was held), the strings and any pick-up fee are refunded through Stripe.
function NoShowPanel({ booking: b, store, onDone }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const paid = b.paymentStatus === "Paid" ? b.paidOnline : 0;
  const kept = noShowKept(b.rackets, paid);
  const refund = noShowRefund(b.rackets, paid);

  async function confirm() {
    setError("");
    setSaving(true);
    try {
      await store.markNoShow(b.code);
      onDone();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <div style={{ marginBottom: "1rem", display: "flex", flexDirection: "column", gap: 10 }}>
      <Callout tone="warning" icon="clock" title="Drop-off time has passed">
        Not received yet. If {b.customer.split(" ")[0]} didn&apos;t come, mark it as a no-show: {rm(kept)} labour is kept and {rm(refund)} (string
        {b.pickupFee > 0 ? " and pick-up" : ""}) is refunded{paid > 0 ? ` to ${paidWith(b)}` : ""}.
      </Callout>
      {error && <Callout tone="danger" icon="alert">{error}</Callout>}
      {open ? (
        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="secondary" onClick={() => setOpen(false)} style={{ flex: 1 }}>
            Back
          </Button>
          <Button variant="danger" icon="x" disabled={saving} onClick={confirm} style={{ flex: 1 }}>
            {saving ? "Cancelling…" : `Cancel · refund ${rm(refund)}`}
          </Button>
        </div>
      ) : (
        <Button variant="secondary" icon="alert" onClick={() => setOpen(true)} full>
          Mark as no-show…
        </Button>
      )}
    </div>
  );
}

// A repair's answer to the customer, in two steps: 1) can it be repaired? (two big buttons) → 2a) yes: the price
// (+ days, unless the service has a fixed time) and an optional note → "Send price"; 2b) no: the reason → "Send:
// not repairable". A price already sent shows on top with "Change price" (opens step 2a straight away).
function QuotePanel({ booking: b, store }) {
  const hasQuote = b.status === "Quoted" && !b.quote?.expired;
  const [editing, setEditing] = useState(!hasQuote);
  // null = not decided yet, "repair" = set a price, "refuse" = can't be repaired
  const [decision, setDecision] = useState(hasQuote || b.status === "Declined" || b.status === "Quoted" ? "repair" : null);
  const [amount, setAmount] = useState(b.quote ? String(b.quote.amount) : "");
  const fixedTime = fixedRepairTime(b.service); // shoes 1–3 days, badminton rackets 2–3 weeks: no days to enter
  const [days, setDays] = useState(b.quote?.days ? String(b.quote.days) : "2");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const price = Number(amount) > 0 ? Number(amount) : 0;
  const addons = b.addonsTotal > 0 ? b.addonsTotal : 0;
  const addonText = [b.stringType && "new string", b.gripType && "new grip"].filter(Boolean).join(" + ");

  function choose(next) {
    setError("");
    setNote("");
    setDecision(next);
  }

  async function send(repairable) {
    setError("");
    if (repairable && !price) return setError("Enter the repair price.");
    if (repairable && !fixedTime && !(Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 30)) return setError("Days needed must be a whole number from 1 to 30.");
    if (!repairable && !note.trim()) return setError("Tell the customer why it can't be repaired.");
    setSaving(true);
    try {
      await store.quoteBooking(b.code, repairable ? { amount, days: fixedTime ? undefined : Number(days), note: note.trim() || undefined } : { repairable: false, note: note.trim() });
      setNote("");
      setEditing(false);
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  }

  return (
    <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 14, padding: "1rem", marginBottom: "1.25rem" }}>
      {hasQuote && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: editing ? 14 : 0 }}>
          <div>
            <p style={{ ...eyebrowStyle, marginBottom: 4 }}>Price sent · waiting for the customer</p>
            <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: T.ink }}>
              {rm(b.quote.amount)} <span style={{ fontSize: 13, fontWeight: 500, color: T.muted }}>· {b.quote.time}</span>
            </p>
            <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>Valid until {fmtDateTime(b.quote.expiresAt)}</p>
          </div>
          {!editing && (
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => (setEditing(true), choose("repair"))}>
              Change price
            </Button>
          )}
        </div>
      )}
      {!hasQuote && b.status === "Quoted" && (
        <div style={{ marginBottom: 12 }}>
          <Callout tone="warning" icon="clock">The price of {rm(b.quote.amount)} expired after {QUOTE_VALID_DAYS} days without an answer. Send a new one.</Callout>
        </div>
      )}
      {b.status === "Declined" && (
        <div style={{ marginBottom: 12 }}>
          <Callout icon="info">The customer declined {rm(b.quote?.amount ?? b.fee)}. You can send a lower price if you can do it cheaper.</Callout>
        </div>
      )}

      {editing && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {error && <Callout tone="danger" icon="alert">{error}</Callout>}

          {/* Step 1: can it be repaired? */}
          {decision === null && (
            <>
              <div>
                <p style={{ ...eyebrowStyle, margin: 0 }}>Step 1 of 2</p>
                <p style={{ margin: "4px 0 0", fontSize: 16, fontWeight: 700, color: T.ink }}>Can this be repaired?</p>
                <p style={{ margin: "2px 0 0", fontSize: 13, color: T.muted }}>Check the photos above, then choose.</p>
              </div>
              <div className="mgr-decide" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <DecisionCard tone="success" icon="check" title="Yes, it can be repaired" text="Next: set the price" onClick={() => choose("repair")} />
                <DecisionCard tone="danger" icon="x" title="No, it can't be repaired" text="Next: tell the customer why" onClick={() => choose("refuse")} />
              </div>
            </>
          )}

          {/* Step 2a: the price */}
          {decision === "repair" && (
            <>
              <StepHead tone="success" icon="check" title={hasQuote ? "New price for the customer" : "Repairable · set the price"} onBack={hasQuote || b.status !== "Awaiting review" ? null : () => choose(null)} />
              <div style={{ display: "grid", gridTemplateColumns: fixedTime ? "1fr" : "1fr 1fr", gap: 10 }}>
                <Field label="Repair price (RM)" type="number" min="0" step="0.50" placeholder="e.g. 45.00" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
                {!fixedTime && <Field label="Days needed" type="number" min="1" max="30" step="1" value={days} onChange={(e) => setDays(e.target.value)} hint="Earliest pick-up after drop-off" />}
              </div>
              {fixedTime && (
                <p style={{ margin: 0, fontSize: 13, color: T.muted, display: "flex", gap: 6 }}>
                  <Icon name="clock" size={15} style={{ flexShrink: 0, marginTop: 1 }} /> Takes {fixedTime}. No pick-up date: mark it Ready to notify the customer.
                </p>
              )}
              {/* What the customer will pay */}
              <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 10, padding: "0.7rem 0.85rem", display: "grid", gap: 4, fontSize: 13 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: T.muted }}>
                  <span>Repair</span>
                  <span>{price ? rm(price) : "—"}</span>
                </div>
                {addons > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", color: T.muted }}>
                    <span>{addonText || "Add-ons"} (added automatically)</span>
                    <span>{rm(addons)}</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, fontWeight: 700, color: T.ink, borderTop: `1px solid ${T.line}`, paddingTop: 6, marginTop: 2 }}>
                  <span>Customer pays</span>
                  <span>{price ? rm(price + addons) : "—"}</span>
                </div>
              </div>
              <Field multiline rows={2} label="Note to the customer (optional)" placeholder="e.g. Includes 4 new grommets and a replacement grip." value={note} onChange={(e) => setNote(e.target.value)} />
              <Button icon="tag" disabled={saving || !price} onClick={() => send(true)} full>
                {saving ? "Sending…" : `Send price to customer${price ? ` · ${rm(price + addons)}` : ""}`}
              </Button>
              <p style={{ margin: 0, fontSize: 12, color: T.muted, display: "flex", alignItems: "center", gap: 6 }}>
                <Icon name="bell" size={14} /> They get a notification and an email, and can accept within {QUOTE_VALID_DAYS} days.
              </p>
              <div style={{ display: "flex", justifyContent: "center", gap: 16 }}>
                {hasQuote && (
                  <button type="button" onClick={() => setEditing(false)} style={{ ...cancelLink, color: T.muted }}>
                    Keep current price
                  </button>
                )}
                {(hasQuote || b.status !== "Awaiting review") && (
                  <button type="button" onClick={() => choose("refuse")} style={cancelLink}>
                    It can&apos;t be repaired…
                  </button>
                )}
              </div>
            </>
          )}

          {/* Step 2b: not repairable */}
          {decision === "refuse" && (
            <>
              <StepHead tone="danger" icon="x" title="Not repairable · tell the customer why" onBack={() => choose(hasQuote || b.status !== "Awaiting review" ? "repair" : null)} />
              <Field
                multiline
                rows={3}
                label="Reason (sent to the customer)"
                placeholder="e.g. The crack runs through the shaft joint, so it isn't safe to repair."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                autoFocus
              />
              <Button variant="danger" icon="x" disabled={saving || !note.trim()} onClick={() => send(false)} full>
                {saving ? "Sending…" : "Send: not repairable"}
              </Button>
              <p style={{ margin: 0, fontSize: 12, color: T.muted, display: "flex", alignItems: "center", gap: 6 }}>
                <Icon name="bell" size={14} /> The booking closes and the customer gets your reason by notification and email.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// A big "yes / no" choice button for step 1
function DecisionCard({ tone, icon, title, text, onClick }) {
  const c = TONES[tone];
  return (
    <button
      type="button"
      className="mgr-decide-card"
      onClick={onClick}
      style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8, padding: "0.95rem", textAlign: "left", borderRadius: 12, border: `1.5px solid ${c.border}`, background: T.surface, cursor: "pointer" }}
    >
      <span style={{ width: 34, height: 34, borderRadius: "50%", display: "grid", placeItems: "center", background: c.bg, color: c.icon }}>
        <Icon name={icon} size={18} strokeWidth={2.5} />
      </span>
      <span style={{ fontSize: 14, fontWeight: 700, color: c.color, lineHeight: 1.3 }}>{title}</span>
      <span style={{ fontSize: 12, color: T.muted }}>{text}</span>
    </button>
  );
}

// Heading of step 2 with the chosen answer and a way back
function StepHead({ tone, icon, title, onBack }) {
  const c = TONES[tone];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ width: 26, height: 26, borderRadius: "50%", display: "grid", placeItems: "center", background: c.bg, color: c.icon, flexShrink: 0 }}>
        <Icon name={icon} size={14} strokeWidth={2.5} />
      </span>
      <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: c.color }}>{title}</span>
      {onBack && (
        <button type="button" onClick={onBack} style={{ border: "none", background: "none", padding: 4, color: T.brand, fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>
          Change answer
        </button>
      )}
    </div>
  );
}

// When the customer plans to collect (day + time); staff can move it when the workshop is busy or a part is late
function PickupPanel({ booking: b, store }) {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(b.pickupDate || "");
  const [time, setTime] = useState(b.pickupTime || "");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const minDate = b.date || isoDay(TODAY);

  async function save() {
    setError("");
    if (!date) return setError("Choose the new pick-up date.");
    if (new Date(`${date}T12:00:00`).getDay() === 0) return setError("The shop is closed on Sundays.");
    setSaving(true);
    try {
      await store.changePickup(b.code, new Date(`${date}T12:00:00`), time || undefined, note.trim() || undefined);
      setEditing(false);
      setNote("");
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  }

  if (!editing) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, padding: "0.7rem 0.9rem", marginBottom: "1.25rem" }}>
        <span style={{ fontSize: 14, color: T.text, display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Icon name="bag" size={16} style={{ color: T.brand }} />
          Pick-up:{" "}
          <strong style={{ color: T.ink }}>
            {b.pickup ? `${b.pickup.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}${b.pickupTime ? `, ${b.pickupTime}` : ""}` : "not set"}
          </strong>
        </span>
        <Button size="sm" variant="ghost" icon="calendar" onClick={() => setEditing(true)}>
          Change
        </Button>
      </div>
    );
  }
  return (
    <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, padding: "0.9rem", marginBottom: "1.25rem", display: "flex", flexDirection: "column", gap: 10 }}>
      {error && <Callout tone="danger" icon="alert">{error}</Callout>}
      <Field label="New pick-up date" type="date" min={minDate} value={date} onChange={(e) => setDate(e.target.value)} />
      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600, color: T.text }}>
        Pick-up time
        <select value={time} onChange={(e) => setTime(e.target.value)} style={selectStyle}>
          <option value="">Any time (11 AM – 7 PM)</option>
          {BOOKING_SLOTS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <Field label="Reason (optional, sent to the customer)" placeholder="e.g. The replacement grommets arrive on Thursday." value={note} onChange={(e) => setNote(e.target.value)} />
      <div style={{ display: "flex", gap: 8 }}>
        <Button variant="secondary" onClick={() => setEditing(false)} style={{ flex: 1 }}>
          Back
        </Button>
        <Button icon="check" disabled={saving} onClick={save} style={{ flex: 1 }}>
          {saving ? "Saving…" : "Save & notify"}
        </Button>
      </div>
    </div>
  );
}

const selectStyle = { padding: "10px 12px", borderRadius: 10, border: `1px solid ${T.line}`, background: T.surface, color: T.ink, fontSize: 14, fontWeight: 500 };

// A compact progress line: the repair flow starts with the photo review and the price
function StatusTrack({ booking: b }) {
  const steps = b.isRepair ? ["Review", "Price", ...BOOKING_FLOW] : BOOKING_FLOW;
  const keys = b.isRepair ? ["Awaiting review", "Quoted", ...BOOKING_FLOW] : BOOKING_FLOW;
  const stopped = ["Cancelled", "Not repairable", "Declined"].includes(b.status);
  const at = keys.indexOf(b.status);
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {steps.map((s, i) => (
          <span key={s} style={{ flex: 1, height: 6, borderRadius: 999, background: stopped ? T.dangerSoft : i <= at ? T.brand : T.line }} />
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 11, color: T.muted, gap: 4 }}>
        {stopped ? (
          <span style={{ color: T.danger, fontWeight: 600 }}>{b.status}</span>
        ) : (
          steps.map((s, i) => (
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

const tilesGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: "1.25rem" };
const boardGrid = { display: "grid", gap: 12, alignItems: "start", overflowX: "auto", paddingBottom: 4 };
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
const cardStyleLite = { background: T.surface, border: `1px solid ${T.line}`, borderRadius: 14 };
const checkbox = { width: 17, height: 17, accentColor: T.brand, cursor: "pointer", margin: 0 };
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
