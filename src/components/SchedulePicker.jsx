// Drop-off (a calendar + time slots) and an optional pick-up. Used by the booking page (stringing) and by
// My Profile → History when a customer accepts a repair price. Drop-off times the customer can't take come from
// GET /api/bookings/slots: an hour belongs to one customer ("Taken") and takes at most SLOT_CAPACITY rackets ("Full").
// Pick-up is one of three choices: no time (we tell them when it's ready), the same day (a priority job, ready
// SAME_DAY_MINUTES after drop-off; only when minDays is 0) or a later day + time (calendar + slots, at least
// max(minDays, 1) days after drop-off, within MAX_PICKUP_AFTER days, no Sundays). Value: see bookingSchedule.js.
import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import { BOOKING_SLOTS, PICKUP_FEES, SAME_DAY_MINUTES, SLOT_CAPACITY, sameDayPickupTime, slotMinutes } from "../constants";
import { T, TONES, eyebrowStyle } from "../theme";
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

// pickup={false}: drop-off only (repairs with a fixed time: the shop notifies the customer); readyText says how long; item: "shoes"…
export default function SchedulePicker({ rackets = 1, minDays = 0, pickup: showPickup = true, readyText, item, value, onChange, compact = false }) {
  const { token } = useAuth();
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const lastDay = addDays(todayMidnight, MAX_DAYS_AHEAD);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  // The chosen day's times that are taken or full for this many rackets (loaded again when the day or count
  // changes; until the answer for the current key arrives, the times show as loading)
  const day = value.date ? isoDay(value.date) : null;
  const slotsKey = `${day}|${rackets}|${token ?? ""}`;
  const [loaded, setLoaded] = useState({ key: null, full: [] });
  useEffect(() => {
    if (!day) return;
    let cancelled = false;
    api
      .get(`/bookings/slots?date=${day}&rackets=${rackets}`, { token })
      .then(
        (d) => !cancelled && setLoaded({ key: slotsKey, full: d.full }),
        () => !cancelled && setLoaded({ key: slotsKey, full: [] })
      );
    return () => {
      cancelled = true;
    };
  }, [day, rackets, token, slotsKey]);
  const slotsLoading = loaded.key !== slotsKey;
  const slotReason = (slot) => loaded.full.find((s) => s.time === slot)?.reason;

  // Drop-off
  const dropOffDayOff = (d) => d.getDay() === 0 || d < todayMidnight || d > lastDay;
  function dropOffTimeOff(slot) {
    if (slotsLoading) return "loading";
    if (sameDay(value.date, now) && slotMinutes(slot) <= nowMinutes) return "Passed";
    return slotReason(slot) || null;
  }
  // Same day: the pick-up follows the drop-off time. Choose: keep the day if it still fits, else the first one.
  function withPickup(next, mode = next.pickupMode) {
    if (mode === "later" || !next.date) return { ...next, pickupMode: mode, pickup: null, pickupTime: null };
    if (mode === "same") {
      const ready = next.time && minDays === 0 ? sameDayPickupTime(next.time) : null;
      return ready ? { ...next, pickupMode: "same", pickup: next.date, pickupTime: ready } : { ...next, pickupMode: "later", pickup: null, pickupTime: null };
    }
    const first = firstPickupDay(next.date, Math.max(minDays, 1));
    const keep = next.pickup && next.pickup >= first && next.pickup <= addDays(next.date, MAX_PICKUP_AFTER) && next.pickupMode === "choose";
    return { ...next, pickupMode: "choose", pickup: keep ? next.pickup : first, pickupTime: keep ? next.pickupTime : null };
  }
  const pickDropOffDay = (date) => onChange(withPickup({ ...value, date, time: null }));
  const pickDropOffTime = (time) => onChange(withPickup({ ...value, time }));

  // Pick-up
  const firstPickup = value.date ? firstPickupDay(value.date, Math.max(minDays, 1)) : null;
  const lastPickup = value.date ? addDays(value.date, MAX_PICKUP_AFTER) : null;
  const pickupDayOff = (d) => !value.date || d.getDay() === 0 || d < firstPickup || d > lastPickup;
  const pickupReady = Boolean(value.date && value.time);
  const sameDayTime = pickupReady && minDays === 0 ? sameDayPickupTime(value.time) : null;
  const itemWord = item ?? (rackets > 1 ? "rackets" : "racket");

  return (
    <div className="sp-root" style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
      <DayTimePicker
        compact={compact}
        icon="calendar"
        title="Drop-off"
        hint={`When you'll bring your ${itemWord} in. Each hour is for one customer, up to ${SLOT_CAPACITY} rackets.`}
        day={value.date}
        time={value.time}
        dayOff={dropOffDayOff}
        timeOff={dropOffTimeOff}
        onDay={pickDropOffDay}
        onTime={pickDropOffTime}
        emptyText="Pick a date to see available times"
        legend="Taken, full or passed"
      />

      <div style={{ borderTop: `1px dashed ${T.line}` }} />

      {!showPickup && (
        <SectionTitle
          icon="bell"
          title="Pick-up"
          hint={`No date to choose. ${readyText ? `This repair takes ${readyText}; ` : ""}we'll notify you when it's ready to collect.`}
        />
      )}

      {showPickup && (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <SectionTitle
          icon="bag"
          title={
            <>
              Pick-up <span className="sp-optional">Optional</span>
            </>
          }
          hint={
            !pickupReady
              ? "Choose your drop-off date and time first."
              : minDays > 0
                ? `You can skip this. This repair takes about ${minDays} day${minDays === 1 ? "" : "s"}, so the earliest pick-up is ${longDay(firstPickup)}.`
                : "You can skip this: we'll tell you as soon as it's ready."
          }
        />
        {pickupReady && (
          <div className="sp-modes" role="radiogroup" aria-label="Pick-up" style={{ display: "grid", gridTemplateColumns: `repeat(${minDays === 0 ? 3 : 2}, minmax(0, 1fr))`, gap: 10 }}>
            <PickupMode
              selected={value.pickupMode === "later"}
              icon="bell"
              title="When it's ready"
              price={PICKUP_FEES.later}
              text="No time needed. We'll notify you to collect."
              onClick={() => onChange(withPickup(value, "later"))}
            />
            {minDays === 0 && (
              <PickupMode
                selected={value.pickupMode === "same"}
                disabled={!sameDayTime}
                icon="clock"
                title="Same day"
                badge="Priority"
                price={PICKUP_FEES.same}
                text={
                  sameDayTime
                    ? `Ready from ${sameDayTime}, ${SAME_DAY_MINUTES / 60} hour after your drop-off.`
                    : `Not possible for a ${value.time} drop-off (we close at 7 PM).`
                }
                onClick={() => onChange(withPickup(value, "same"))}
              />
            )}
            <PickupMode
              selected={value.pickupMode === "choose"}
              icon="calendar"
              title="Choose a day & time"
              price={PICKUP_FEES.choose}
              text={`From ${longDay(firstPickup)}, any opening hour.`}
              onClick={() => onChange(withPickup(value, "choose"))}
            />
          </div>
        )}
        {pickupReady && value.pickupMode === "choose" && (
          <DayTimePicker
            key={isoDay(value.date)}
            compact={compact}
            title="Pick-up"
            day={value.pickup}
            time={value.pickupTime}
            dayOff={pickupDayOff}
            timeOff={() => null}
            onDay={(pickup) => onChange({ ...value, pickup, pickupTime: null })}
            onTime={(pickupTime) => onChange({ ...value, pickupTime })}
            emptyText="Pick a day to see collection times"
            legend="Closed"
          />
        )}
      </div>
      )}

      <style>{SCHEDULE_CSS}</style>
    </div>
  );
}

function PickupMode({ selected, disabled, icon, title, badge, price, text, onClick }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`Pick-up: ${title}`}
      disabled={disabled}
      className="sp-mode"
      onClick={onClick}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: 6,
        textAlign: "left",
        padding: "12px 14px",
        borderRadius: 14,
        border: `1.5px solid ${selected ? T.brand : T.line}`,
        background: disabled ? T.subtle : selected ? T.brandSoft : T.surface,
        boxShadow: selected ? `0 0 0 3px ${T.brandRing}` : "none",
        color: disabled ? T.faint : T.text,
        cursor: disabled ? "not-allowed" : "pointer",
        font: "inherit",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
        <Icon name={selected ? "check" : icon} size={16} style={{ color: disabled ? T.faint : T.brand, flexShrink: 0 }} />
        <span style={{ fontSize: 14, fontWeight: 700, color: disabled ? T.faint : T.ink }}>{title}</span>
        {badge && !disabled && <span className="sp-badge">{badge}</span>}
      </span>
      <span style={{ fontSize: 12.5, lineHeight: 1.45, color: disabled ? T.faint : T.muted }}>{text}</span>
      <span style={{ marginTop: "auto", fontSize: 13, fontWeight: 700, color: disabled ? T.faint : price ? T.ink : T.success }}>{price ? `+ RM ${price.toFixed(2)}` : "Free"}</span>
    </button>
  );
}

function SectionTitle({ icon, title, hint }) {
  return (
    <div>
      <p style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700, color: T.ink, margin: 0 }}>
        {icon && <Icon name={icon} size={17} style={{ color: T.brand }} />}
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
  .sp-mode { transition: border-color .12s ease, background .12s ease; }
  .sp-mode[aria-checked="false"]:not(:disabled):hover { border-color: ${T.brand} !important; }
  .sp-optional { font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: ${T.muted}; background: ${T.subtle}; border: 1px solid ${T.line}; border-radius: 999px; padding: 2px 8px; }
  .sp-badge { margin-left: auto; font-size: 10.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: ${TONES.warning.color}; background: ${T.warningSoft}; border: 1px solid ${T.warningLine}; border-radius: 999px; padding: 2px 8px; }
  @media (max-width: 640px) { .sp-schedule, .sp-modes { grid-template-columns: 1fr !important; } }
  @media (prefers-reduced-motion: reduce) { .sp-day, .sp-slot { transition: none !important; } }
`;
