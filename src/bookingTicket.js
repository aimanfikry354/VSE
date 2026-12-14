// A booking's ticket: what it shows (ticketRows, used by <BookingTicket> on screen) and a PNG copy the customer
// can keep on their phone or computer (downloadTicket). The PNG is drawn on a canvas, so it needs no library and
// looks the same everywhere. `b` is a booking from the API (GET /api/bookings/mine, loadBookings() shape).
import { SERVICES } from "./constants";
import { paidWith } from "./payments/paymentText";
import { racketSets } from "./stringingText";
import { LIGHT as T } from "./theme"; // a canvas needs real colours; the ticket image is always light

// Bookings with a drop-off time have a ticket (a repair still waiting for its price doesn't)
export const hasTicket = (b) => Boolean(b?.date && b?.time) && !["Cancelled", "Declined", "Not repairable"].includes(b.status);

// "racket" or "shoes"
const itemWord = (b) => (SERVICES.find((s) => s.id === b.service)?.unit === "pair" ? "shoes" : "racket");
const rm = (n) => `RM ${Number(n).toFixed(2)}`;
const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export const ticketDropOff = (b) => `${day(b.date)} · ${b.time}`;
// No pick-up chosen: the shop tells the customer when it is ready. Older bookings only have a day.
export const ticketPickup = (b) => (!b.pickupDate ? "When it’s ready" : b.pickupTime ? `${day(b.pickupDate)} · ${b.pickupTime}` : `From ${day(b.pickupDate)}`);

// [label, value] rows, without the drop-off / pick-up (the ticket shows those large)
export function ticketRows(b) {
  const rows = [["Service", b.serviceLabel]];
  if (b.isRepair) {
    const word = itemWord(b);
    rows.push([word === "shoes" ? "Shoes" : "Racket", b.item || (word === "shoes" ? "Badminton shoes" : "Racket")]);
    if (b.issue) rows.push(["Repair", b.issue]);
    if (b.stringType) rows.push(["New string", b.stringType]);
    if (b.gripType) rows.push(["New grip", b.gripType]);
  } else {
    if (b.sport) rows.push(["Sport", b.sport]);
    if (b.rackets > 1) rows.push(["Rackets", String(b.rackets)]);
    if (b.item && !(b.rackets > 1)) rows.push(["Racket", b.item]);
    const sets = racketSets(b);
    if (sets.length > 1) {
      sets.forEach((s, i) => {
        rows.push([`Racket ${i + 1}`, [s.item, s.stringType, s.tension].filter(Boolean).join(" · ") || "—"]);
        if (s.gripType) rows.push([`Grip · racket ${i + 1}`, s.gripType]);
      });
    } else {
      rows.push(["String", b.stringType || "—"], ["Tension", b.tension || "—"]);
      if (b.gripType) rows.push(["Grip", b.gripType]);
    }
  }
  if (b.priority) rows.push(["Priority", "Same-day pick-up"]);
  if (b.pickupFee > 0) rows.push(["Pick-up fee", rm(b.pickupFee)]);
  if (b.customer) rows.push(["Name", b.customer]);
  if (b.paymentStatus === "Refunded") rows.push(["Payment", `${rm(b.paidOnline)} refunded`]);
  else if (b.paidOnline > 0) rows.push(["Paid online", `${rm(b.paidOnline)} · ${paidWith(b)}`]);
  if (b.amountDue > 0) rows.push(["To pay at counter", rm(b.amountDue)]);
  return rows;
}

export const ticketNote = (b) => `Show this code when you drop off and collect your ${itemWord(b)}. Open Mon – Sat, 11 AM – 7 PM.`;

// ---------------------------------------------------------------- PNG

const W = 720; // ticket width in CSS pixels (drawn at 2x)
const PAD = 44;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

// Shortens text with "…" until it fits in maxWidth
function fit(ctx, text, maxWidth) {
  let s = String(text);
  if (ctx.measureText(s).width <= maxWidth) return s;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawTicket(b, logo) {
  const rows = ticketRows(b);
  const headerH = 120;
  const codeH = 150;
  const whenH = 112;
  const rowH = 46;
  const footH = 96;
  const H = headerH + codeH + whenH + 28 + rows.length * rowH + footH;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  // Card (rounded, on a transparent background)
  roundRect(ctx, 0, 0, W, H, 28);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = T.surface;
  ctx.fillRect(0, 0, W, H);

  // Header band
  ctx.fillStyle = T.brand;
  ctx.fillRect(0, 0, W, headerH);
  if (logo) {
    // the logo is black on transparent: repaint it white for the coloured band
    const white = document.createElement("canvas");
    white.width = logo.width;
    white.height = logo.height;
    const w = white.getContext("2d");
    w.drawImage(logo, 0, 0);
    w.globalCompositeOperation = "source-in";
    w.fillStyle = "#fff";
    w.fillRect(0, 0, white.width, white.height);
    ctx.drawImage(white, PAD, 34, (52 * logo.width) / logo.height, 52);
  }
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText("VSE Sport Centre", PAD + 76, 50);
  ctx.font = `500 15px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillText("Service booking ticket · Parit Raja", PAD + 76, 76);
  ctx.textAlign = "right";
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText(b.status.toUpperCase(), W - PAD, 61);

  // Booking code
  let y = headerH + 26;
  const boxH = codeH - 44;
  roundRect(ctx, PAD, y, W - PAD * 2, boxH, 16);
  ctx.fillStyle = T.subtle;
  ctx.fill();
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = T.lineStrong;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = "center";
  ctx.fillStyle = T.muted;
  ctx.font = `700 12px ${FONT}`;
  ctx.fillText("BOOKING CODE", W / 2, y + 24);
  ctx.fillStyle = T.ink;
  ctx.font = `800 40px ${MONO}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = "5px";
  ctx.fillText(b.code, W / 2, y + 62);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  ctx.fillStyle = T.muted;
  ctx.font = `500 13px ${FONT}`;
  ctx.fillText("Show this code at the counter", W / 2, y + 92);

  // Drop-off and pick-up, side by side
  y = headerH + codeH;
  const colW = (W - PAD * 2 - 16) / 2;
  [
    ["DROP-OFF", ticketDropOff(b)],
    ["PICK-UP", ticketPickup(b)],
  ].forEach(([label, value], i) => {
    const x = PAD + i * (colW + 16);
    roundRect(ctx, x, y, colW, whenH - 20, 14);
    ctx.fillStyle = T.brandSoft;
    ctx.fill();
    ctx.textAlign = "left";
    ctx.fillStyle = T.brand;
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText(label, x + 18, y + 26);
    const [d, t] = value.split(" · ");
    ctx.fillStyle = T.ink;
    ctx.font = `700 18px ${FONT}`;
    ctx.fillText(fit(ctx, d, colW - 36), x + 18, y + 52);
    ctx.font = `600 15px ${FONT}`;
    ctx.fillStyle = T.text;
    if (t) ctx.fillText(t, x + 18, y + 74);
  });

  // Perforation
  y = headerH + codeH + whenH;
  ctx.globalCompositeOperation = "destination-out"; // punch the two notches out of the card
  [0, W].forEach((cx) => {
    ctx.beginPath();
    ctx.arc(cx, y + 6, 14, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalCompositeOperation = "source-over";
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(28, y + 6);
  ctx.lineTo(W - 28, y + 6);
  ctx.stroke();
  ctx.restore();

  // Detail rows
  y += 28;
  rows.forEach(([label, value], i) => {
    const mid = y + i * rowH + rowH / 2;
    ctx.textAlign = "left";
    ctx.fillStyle = T.muted;
    ctx.font = `500 15px ${FONT}`;
    ctx.fillText(label, PAD, mid);
    const labelW = ctx.measureText(label).width;
    ctx.textAlign = "right";
    ctx.fillStyle = T.ink;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(fit(ctx, value, W - PAD * 2 - labelW - 24), W - PAD, mid);
    if (i < rows.length - 1) {
      ctx.fillStyle = T.line;
      ctx.fillRect(PAD, y + (i + 1) * rowH, W - PAD * 2, 1);
    }
  });

  // Footer
  y += rows.length * rowH + 18;
  ctx.fillStyle = T.subtle;
  ctx.fillRect(0, y, W, H - y);
  ctx.textAlign = "center";
  ctx.fillStyle = T.text;
  ctx.font = `500 14px ${FONT}`;
  ctx.fillText(`Bring your ${itemWord(b)} at the drop-off time · Open Mon – Sat, 11 AM – 7 PM`, W / 2, y + 32);
  ctx.fillStyle = T.faint;
  ctx.font = `500 12px ${FONT}`;
  ctx.fillText(`Saved ${new Date().toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })} · Follow it in My Profile → History`, W / 2, y + 56);
  ctx.restore(); // the card clip

  // Outline, then cut the notches out of it again and give them their own edge
  const notchY = headerH + codeH + whenH + 6;
  roundRect(ctx, 0.75, 0.75, W - 1.5, H - 1.5, 28);
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.globalCompositeOperation = "destination-out";
  [0, W].forEach((cx) => {
    ctx.beginPath();
    ctx.arc(cx, notchY, 14, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalCompositeOperation = "source-over";
  [[0, -Math.PI / 2, Math.PI / 2], [W, Math.PI / 2, (3 * Math.PI) / 2]].forEach(([cx, a0, a1]) => {
    ctx.beginPath();
    ctx.arc(cx, notchY, 14, a0, a1);
    ctx.stroke();
  });
  return canvas;
}

// Saves the ticket as "VSE-ABC123-ticket.png" in the device's downloads
export async function downloadTicket(b) {
  // without the picture the ticket is still drawn, just without the logo
  const logo = await new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = "/logo.png";
  });
  return new Promise((resolve, reject) => {
    drawTicket(b, logo).toBlob((blob) => {
      if (!blob) return reject(new Error("Couldn't create the ticket image."));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${b.code}-ticket.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      resolve();
    }, "image/png");
  });
}
