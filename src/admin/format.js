// Formatting and CSV helpers for the admin area
import { TODAY } from "./adminData.js";

const DAY = 24 * 60 * 60 * 1000;

export function rm(n) {
  return `RM ${n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// RM 950 / RM 12.9K / RM 1.2M — for chart axes and stat tiles
export function rmCompact(n) {
  if (n >= 1_000_000) return `RM ${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `RM ${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return `RM ${Math.round(n)}`;
}

export function fmtDate(d) {
  return d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
}

export function fmtDateTime(d) {
  return `${fmtDate(d)}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

// "Today" / "Yesterday" / "3 days ago" / "in 2 days", relative to the admin page's load time
export function relativeDay(d) {
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(TODAY) - startOf(d)) / DAY);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days === -1) return "Tomorrow";
  return days > 0 ? `${days} days ago` : `in ${-days} days`;
}

export function daysOld(d) {
  return Math.max(0, Math.floor((TODAY - d) / DAY));
}

// Percent change vs a previous value; null when there is nothing to compare against
export function pctChange(current, previous) {
  if (!previous) return null;
  return ((current - previous) / previous) * 100;
}

// Downloads rows as a CSV file (UTF-8 BOM so Excel shows "–", "×" etc. correctly)
export function downloadCSV(filename, header, rows) {
  const cell = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// After "Ship": tell staff which courier and tracking number the order got (the customer is notified too)
export function shippedNotice(result) {
  if (result?.courier) window.alert(`Shipped with ${result.courier}.\nTracking number: ${result.trackingNo}\n\nThe customer has been sent the tracking number.`);
}
