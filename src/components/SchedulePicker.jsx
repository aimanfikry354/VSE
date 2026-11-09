// Drop-off date + time and pick-up date, used by the booking page (stringing) and by My Profile → History when
// a customer accepts a repair price. Full drop-off times come from GET /api/bookings/slots (stringing and repairs
// are counted separately). Pick-up is a day only: collect any time in opening hours, at least `minDays` after
// drop-off. The value is { date: Date|null, time: string|null, pickup: Date|null }.
import { useEffect, useState } from "react";
import { api } from "../api";
import { BOOKING_SLOTS, SLOT_CAPACITY } from "../constants";
import { T, eyebrowStyle } from "../theme";
import Icon from "./Icon";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const PICKUP_CHOICES = 8; // opening days offered for pick-up
const MAX_DAYS_AHEAD = 60;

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

// The first PICKUP_CHOICES opening days from `minDays` after drop-off (Sundays skipped)
function pickupOptions(dropOff, minDays) {
  const out = [];
  for (let d = addDays(dropOff, minDays); out.length < PICKUP_CHOICES; d = addDays(d, 1)) if (d.getDay() !== 0) out.push(d);
  return out;
}

export default function SchedulePicker({ kind = "stringing", minDays = 0, value, onChange, compact = false }) {
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const lastDay = addDays(todayMidnight, MAX_DAYS_AHEAD);
  const [viewYear, setViewYear] = useState(value.date?.getFullYear() ?? today.getFullYear());
  const [viewMonth, setViewMonth] = useState(value.date?.getMonth() ?? today.getMonth());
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

  function pickDate(date) {
    onChange({ date, time: null, pickup: pickupOptions(date, minDays)[0] });
    loadSlots(date);
  }

  function changeMonth(delta) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewMonth(d.getMonth());
    setViewYear(d.getFullYear());
  }

  const startWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(new Date(viewYear, viewMonth, day));

  return (
    <div className="sp-root" style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div className="sp-schedule" style={{ display: "grid", gridTemplateColumns: compact ? "1fr" : "minmax(0, 1.1fr) minmax(0, 1fr)", gap: "1.75rem" }}>
        {/* Calendar */}
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: T.ink }}>
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className="sp-nav" onClick={() => changeMonth(-1)} style={navArrowStyle} aria-label="Previous month">
                <Icon name="chevronLeft" size={16} />
              </button>
              <button type="button" className="sp-nav" onClick={() => changeMonth(1)} style={navArrowStyle} aria-label="Next month">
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
              const disabled = isSunday || date < todayMidnight || date > lastDay;
              const selected = value.date?.toDateString() === date.toDateString();
              const isToday = date.toDateString() === today.toDateString();
              return (
                <button
                  key={idx}
                  type="button"
                  className="sp-day"
                  aria-pressed={selected}
                  aria-label={date.toDateString()}
                  disabled={disabled}
                  onClick={() => pickDate(date)}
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

        {/* Drop-off times */}
        <div>
          <p style={{ fontSize: 15, fontWeight: 600, color: T.ink, margin: "0 0 12px", lineHeight: "28px" }}>
            {value.date ? `Drop-off · ${value.date.toLocaleDateString("en-MY", { weekday: "long", day: "numeric", month: "long" })}` : "Drop-off time"}
          </p>
          {!value.date ? (
            <div style={emptyBox}>
              <Icon name="calendar" size={26} style={{ color: T.faint }} />
              Pick a date to see available times
            </div>
          ) : (
            <>
              {SLOT_GROUPS.map((group) => (
                <div key={group.label} style={{ marginBottom: 14 }}>
                  <p style={{ ...eyebrowStyle, marginBottom: 8 }}>{group.label}</p>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 8 }}>
                    {group.slots.map((slot) => {
                      const passed = value.date.toDateString() === today.toDateString() && slotMinutes(slot) <= today.getHours() * 60 + today.getMinutes();
                      const off = slotsLoading || passed || fullSlots.includes(slot);
                      const active = value.time === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          className="sp-slot"
                          aria-pressed={active}
                          disabled={off}
                          onClick={() => onChange({ ...value, time: slot })}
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
                          {off && !slotsLoading && <span style={{ display: "block", fontSize: 10, marginTop: 1 }}>{passed ? "Passed" : "Full"}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: T.muted, marginTop: 4 }}>
                <LegendDot color={T.surface} border={T.lineStrong} label="Available" />
                <LegendDot color={T.brand} border={T.brand} label="Selected" />
                <LegendDot color={T.subtle} border={T.line} label={`Full (${SLOT_CAPACITY} jobs) or passed`} />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Pick-up day */}
      <div>
        <p style={{ fontSize: 15, fontWeight: 600, color: T.ink, margin: "0 0 4px" }}>Pick-up date</p>
        <p style={{ fontSize: 13, color: T.muted, margin: "0 0 10px" }}>
          {minDays > 0
            ? `This repair takes about ${minDays} day${minDays === 1 ? "" : "s"}. Collect any time between 11 AM and 7 PM.`
            : "Same day is fine. Collect any time between 11 AM and 7 PM."}
        </p>
        {!value.date ? (
          <p style={{ fontSize: 13, color: T.faint, margin: 0 }}>Choose a drop-off date first.</p>
        ) : (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {pickupOptions(value.date, minDays).map((d) => {
              const active = value.pickup?.toDateString() === d.toDateString();
              return (
                <button
                  key={d.toDateString()}
                  type="button"
                  className="sp-slot"
                  aria-pressed={active}
                  onClick={() => onChange({ ...value, pickup: d })}
                  style={{
                    minWidth: 78,
                    background: active ? T.brand : T.surface,
                    color: active ? "#fff" : T.text,
                    border: `1.5px solid ${active ? T.brand : T.line}`,
                    borderRadius: 10,
                    padding: "8px 10px",
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                >
                  <span style={{ display: "block", fontSize: 11, opacity: 0.8 }}>
                    {d.toDateString() === value.date.toDateString() ? "Same day" : d.toLocaleDateString("en-GB", { weekday: "short" })}
                  </span>
                  <span style={{ display: "block", fontSize: 14, fontWeight: 600 }}>{d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <style>{SCHEDULE_CSS}</style>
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
