// The value <SchedulePicker> works with, and helpers for the pages that send it to the API.
// { date: Date|null, time: string|null, pickupMode: "later" | "same" | "choose", pickup: Date|null, pickupTime: string|null }
// Pick-up is optional: "later" (we tell the customer when it's ready), "same" (same day, a priority job, ready
// SAME_DAY_MINUTES after drop-off) or "choose" (a later day + time).
import { PICKUP_FEES } from "./constants";

export const EMPTY_SCHEDULE = { date: null, time: null, pickupMode: "later", pickup: null, pickupTime: null };

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const scheduleReady = (s) => Boolean(s.date && s.time && (s.pickupMode === "later" || (s.pickup && s.pickupTime)));

// The request fields: { date, time, pickupDate?, pickupTime? }
export function scheduleFields(s) {
  const fields = { date: isoDay(s.date), time: s.time };
  if (s.pickupMode !== "later" && s.pickup && s.pickupTime) Object.assign(fields, { pickupDate: isoDay(s.pickup), pickupTime: s.pickupTime });
  return fields;
}

// The pick-up fee for the current choice (0 until a drop-off is chosen)
export const scheduleFee = (s) => (s.date && s.time ? PICKUP_FEES[s.pickupMode] ?? 0 : 0);

// "Wed, 2 Dec · 3:00 PM", "Same day · from 3:00 PM" or "When it's ready (we'll tell you)"
export function pickupSummary(s, fmtDay) {
  if (s.pickupMode === "later") return "When it's ready (we'll tell you)";
  if (!s.pickup || !s.pickupTime) return "—";
  return s.pickupMode === "same" ? `Same day · from ${s.pickupTime}` : `${fmtDay(s.pickup)} · ${s.pickupTime}`;
}
