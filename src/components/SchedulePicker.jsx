// Drop-off and pick-up, each chosen the same way (a calendar + time slots). Used by the booking page
// (stringing) and by My Profile → History when a customer accepts a repair price. Full drop-off times come from
// GET /api/bookings/slots (stringing and repairs are counted separately). Pick-up is at least `minDays` after
// drop-off (within MAX_PICKUP_AFTER days, no Sundays); a same-day pick-up must be later than the drop-off time.
// The value is { date: Date|null, time: string|null, pickup: Date|null, pickupTime: string|null }.
import { useEffect, useState } from "react";
import { api } from "../api";
import { BOOKING_SLOTS, SLOT_CAPACITY } from "../constants";
import { T, eyebrowStyle } from "../theme";
import Icon from "./Icon";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MAX_DAYS_AHEAD = 60;
const MAX_PICKUP_AFTER = 30; // days between drop-off and pick-up (same rule as the server)

// Group time slots into Morning / Afternoon / Evening for easier scanning
function slotPeriod(slot) {
  const [hm, ampm] = slot.split(" ");
  let hour = parseInt(hm, 10);
  if (ampm === "PM" && hour !== 12) hour += 12;
  if (hour < 12) return "Morning";
  return hour < 17 ? "Afternoon" : "Evening";
}

const SLOT_GROUPS = ["Morning", "Afternoon", "Evening"]
  .map((label) => ({ label, slots: BOOKING_SLOTS.filter((s) => slotPeriod(s) === label) }))
  .filter((g) => g.slots.length > 0);

function slotMinutes(slot) {
  const [hm, ampm] = slot.split(" ");
  let [h, m] = hm.split(":").map(Number);
  if (ampm === "PM" && h !== 12) h += 12;
  return h * 60 + m;
}

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a, b) => Boolean(a && b) && a.toDateString() === b.toDateString();
const longDay = (d) => d.toLocaleDateString("en-MY", { weekday: "long", day: "numeric", month: "long" });

// The first opening day a pick-up can be on (Sundays skipped)
function firstPickupDay(dropOff, minDays) {
  let d = addDays(dropOff, minDays);
  while (d.getDay() === 0) d = addDays(d, 1);
  return d;
}

export default function SchedulePicker({ kind = "stringing", minDays = 0, value, onChange, compact = false }) {
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const lastDay = addDays(todayMidnight, MAX_DAYS_AHEAD);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const [fullSlots, setFullSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  function loadSlots(date) {
    setSlotsLoading(true);
    setFullSlots([]);
    api
      .get(`/bookings/slots?date=${isoDay(date)}&kind=${kind}`)
      .then((d) => setFullSlots(d.full))
      .catch(() => setFullSlots([]))
      .finally(() => setSlotsLoading(false));
  }

  // A day already chosen when the picker opens (e.g. restored after signing in): show its full times too
  const [initialDate] = useState(value.date);
  useEffect(() => {
    if (!initialDate) return;
    let cancelled = false;
    api.get(`/bookings/slots?date=${isoDay(initialDate)}&kind=${kind}`).then(
      (d) => !cancelled && setFullSlots(d.full),
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, [initialDate, kind]);

  // Drop-off
  const dropOffDayOff = (d) => d.getDay() === 0 || d < todayMidnight || d > lastDay;
  function dropOffTimeOff(slot) {
    if (slotsLoading) return "loading";
    if (sameDay(value.date, now) && slotMinutes(slot) <= nowMinutes) return "Passed";
    if (fullSlots.includes(slot)) return "Full";
    return null;
  }
  function pickDropOffDay(date) {
    onChange({ date, time: null, pickup: firstPickupDay(date, minDays), pickupTime: null });
    loadSlots(date);
  }
  function pickDropOffTime(time) {
    // A same-day pick-up time that is no longer after the drop-off is cleared
    const keep = value.pickupTime && !(sameDay(value.pickup, value.date) && slotMinutes(value.pickupTime) <= slotMinutes(time));
    onChange({ ...value, time, pickupTime: keep ? value.pickupTime : null });
  }

  // Pick-up
  const firstPickup = value.date ? firstPickupDay(value.date, minDays) : null;
  const lastPickup = value.date ? addDays(value.date, MAX_PICKUP_AFTER) : null;
  const pickupDayOff = (d) => !value.date || d.getDay() === 0 || d < firstPickup || d > lastPickup;
  function pickupTimeOff(slot) {
    if (sameDay(value.pickup, value.date) && value.time && slotMinutes(slot) <= slotMinutes(value.time)) return "Too early";
    if (sameDay(value.pickup, now) && slotMinutes(slot) <= nowMinutes) return "Passed";
    return null;
  }
  const pickupReady = Boolean(value.date && value.time);

  return (
    <div className="sp-root" style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
      <DayTimePicker
        compact={compact}
        icon="calendar"
        title="Drop-off"
        hint="When you'll bring your racket in."
        day={value.date}
        time={value.time}
        dayOff={dropOffDayOff}
        timeOff={dropOffTimeOff}
        onDay={pickDropOffDay}
        onTime={pickDropOffTime}
        emptyText="Pick a date to see available times"
        legend={`Full (${SLOT_CAPACITY} jobs) or passed`}
      />

      <div style={{ borderTop: `1px dashed ${T.line}` }} />

      {pickupReady ? (
        <DayTimePicker
          key={isoDay(value.date)}
          compact={compact}
          icon="bag"
          title="Pick-up"
          hint={
            minDays > 0
              ? `This repair takes about ${minDays} day${minDays === 1 ? "" : "s"}, so the earliest pick-up is ${longDay(firstPickup)}.`
              : "When you'll collect it. Same day is fine, after your drop-off time."
          }
          day={value.pickup}
          time={value.pickupTime}
          dayOff={pickupDayOff}
          timeOff={pickupTimeOff}
          onDay={(pickup) => onChange({ ...value, pickup, pickupTime: null })}
          onTime={(pickupTime) => onChange({ ...value, pickupTime })}
          emptyText="Pick a day to see collection times"
          legend="Too early or passed"
        />
      ) : (
        <SectionTitle icon="bag" title="Pick-up" hint="Choose your drop-off date and time first." />
      )}

      <style>{SCHEDULE_CSS}</style>
    </div>
  );
}

function SectionTitle({ icon, title, hint }) {
  return (
    <div>
      <p style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700, color: T.ink, margin: 0 }}>
        <Icon name={icon} size={17} style={{ color: T.brand }} />
        {title}
      </p>
      {hint && <p style={{ fontSize: 13, color: T.muted, margin: "4px 0 0" }}>{hint}</p>}
    </div>
  );
}

// One calendar + its time slots. dayOff(date) → true when the day can't be chosen; timeOff(slot) → a reason
// ("Full", "Passed"…), "loading", or null when the time can be chosen.
function DayTimePicker({ compact, icon, title, hint, day, time, dayOff, timeOff, onDay, onTime, emptyText, legend }) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(day?.getFullYear() ?? today.getFullYear());
  const [viewMonth, setViewMonth] = useState(day?.getMonth() ?? today.getMonth());

  function changeMonth(delta) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewMonth(d.getMonth());
    setViewYear(d.getFullYear());
  }

  const startWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(viewYear, viewMonth, d));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SectionTitle icon={icon} title={title} hint={hint} />
      <div className="sp-schedule" style={{ display: "grid", gridTemplateColumns: compact ? "1fr" : "minmax(0, 1.1fr) minmax(0, 1fr)", gap: "1.75rem" }}>
        {/* Calendar */}
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: T.ink }}>
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className="sp-nav" onClick={() => changeMonth(-1)} style={navArrowStyle} aria-label={`${title}: previous month`}>
                <Icon name="chevronLeft" size={16} />
              </button>
              <button type="button" className="sp-nav" onClick={() => changeMonth(1)} style={navArrowStyle} aria-label={`${title}: next month`}>
                <Icon name="chevronRight" size={16} />
              </button>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 4 }}>
            {WEEKDAY_LABELS.map((w) => (
              <div key={w} style={{ textAlign: "center", fontSize: 12, color: T.faint, fontWeight: 600, padding: "4px 0" }}>
                {w}
              </div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
            {cells.map((date, idx) => {
              if (!date) return <div key={idx} />;
              const isSunday = date.getDay() === 0;
              const disabled = dayOff(date);
              const selected = sameDay(day, date);
              const isToday = sameDay(date, today);
              return (
                <button
                  key={idx}
                  type="button"
                  className="sp-day"
                  aria-pressed={selected}
                  aria-label={`${title} ${date.toDateString()}`}
                  disabled={disabled}
                  onClick={() => onDay(date)}
                  style={{
                    position: "relative",
                    height: 40,
                    background: selected ? T.brand : "transparent",
                    color: disabled ? T.lineStrong : selected ? "#fff" : T.ink,
                    border: "none",
                    borderRadius: 10,
                    fontSize: 14,
                    fontWeight: selected || isToday ? 600 : 500,
                    cursor: disabled ? "not-allowed" : "pointer",
                    textDecoration: isSunday ? "line-through" : "none",
                  }}
                >
                  {date.getDate()}
                  {isToday && (
                    <span
                      style={{
                        position: "absolute",
                        bottom: 5,
                        left: "50%",
                        transform: "translateX(-50%)",
                        width: 4,
                        height: 4,
                        borderRadius: "50%",
                        background: selected ? "#fff" : T.brand,
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Times */}
        <div>
          <p style={{ fontSize: 15, fontWeight: 600, color: T.ink, margin: "0 0 12px", lineHeight: "28px" }}>{day ? `${title} · ${longDay(day)}` : `${title} time`}</p>
          {!day ? (
            <div style={emptyBox}>
              <Icon name="calendar" size={26} style={{ color: T.faint }} />
              {emptyText}
            </div>
          ) : (
            <>
              {SLOT_GROUPS.map((group) => (
                <div key={group.label} style={{ marginBottom: 14 }}>
                  <p style={{ ...eyebrowStyle, marginBottom: 8 }}>{group.label}</p>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 8 }}>
                    {group.slots.map((slot) => {
                      const reason = timeOff(slot);
                      const off = Boolean(reason);
                      const active = time === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          className="sp-slot"
                          aria-pressed={active}
                          aria-label={`${title} ${slot}`}
                          disabled={off}
                          onClick={() => onTime(slot)}
                          style={{
                            background: off ? T.subtle : active ? T.brand : T.surface,
                            color: off ? T.faint : active ? "#fff" : T.text,
                            border: `1.5px solid ${active ? T.brand : T.line}`,
                            borderRadius: 10,
                            padding: "9px 6px",
                            fontSize: 13,
                            fontWeight: active ? 600 : 500,
                            cursor: off ? "not-allowed" : "pointer",
                          }}
                        >
                          <span style={{ textDecoration: off ? "line-through" : "none" }}>{slot}</span>
                          {off && reason !== "loading" && <span style={{ display: "block", fontSize: 10, marginTop: 1 }}>{reason}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: T.muted, marginTop: 4 }}>
                <LegendDot color={T.surface} border={T.lineStrong} label="Available" />
                <LegendDot color={T.brand} border={T.brand} label="Selected" />
                <LegendDot color={T.subtle} border={T.line} label={legend} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function LegendDot({ color, border, label }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span style={{ width: 12, height: 12, borderRadius: 4, background: color, border: `1.5px solid ${border}` }} />
      {label}
    </span>
  );
}

const navArrowStyle = {
  width: 32,
  height: 32,
  borderRadius: 8,
  border: `1px solid ${T.line}`,
  background: T.surface,
  color: T.text,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const emptyBox = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  textAlign: "center",
  minHeight: 200,
  background: T.subtle,
  border: `1px dashed ${T.line}`,
  borderRadius: 14,
  color: T.muted,
  fontSize: 13,
  padding: "1rem",
};

const SCHEDULE_CSS = `
  .sp-root button:focus-visible { outline: 2px solid ${T.brand}; outline-offset: 2px; }
  .sp-day, .sp-slot { transition: background .12s ease, border-color .12s ease, color .12s ease; }
  .sp-day[aria-pressed="false"]:not(:disabled):hover { background: ${T.brandSoft} !important; }
  .sp-slot[aria-pressed="false"]:not(:disabled):hover { border-color: ${T.brand} !important; color: ${T.brand} !important; }
  .sp-nav:hover { background: ${T.subtle} !important; color: ${T.ink} !important; }
  @media (max-width: 640px) { .sp-schedule { grid-template-columns: 1fr !important; } }
  @media (prefers-reduced-motion: reduce) { .sp-day, .sp-slot { transition: none !important; } }
`;
