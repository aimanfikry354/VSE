// A booking's ticket on screen (code, drop-off, pick-up, details) and the pop-up that shows it with a
// "Download ticket" button (a PNG made by downloadTicket() in bookingTicket.js). Opened from the ticket button
// on My Profile → History and after booking. `booking` is in the API's shape (GET /api/bookings/mine).
import { useState } from "react";
import { T, eyebrowStyle } from "../theme";
import { downloadTicket, ticketDropOff, ticketNote, ticketPickup, ticketRows } from "../bookingTicket";
import Icon from "./Icon";
import { Button, Callout, Modal } from "./ui";

const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

export function BookingTicket({ booking: b }) {
  const [dropDay, dropTime] = ticketDropOff(b).split(" · ");
  const [pickDay, pickTime] = ticketPickup(b).split(" · ");
  return (
    <div className="bt-ticket" style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 18, overflow: "hidden" }}>
      {/* Header */}
      <div style={{ background: T.brand, color: "#fff", padding: "14px 18px", display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ width: 40, height: 40, borderRadius: 11, background: "rgba(255,255,255,0.14)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 13 }}>
          VSE
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 16 }}>VSE Sport Centre</p>
          <p style={{ margin: "1px 0 0", fontSize: 12, opacity: 0.75 }}>Service booking ticket · Parit Raja</p>
        </div>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", opacity: 0.85 }}>{b.status}</span>
      </div>

      <div style={{ padding: "16px 18px 18px" }}>
        {/* Code */}
        <div style={{ background: T.subtle, border: `1.5px dashed ${T.lineStrong}`, borderRadius: 14, padding: "12px", textAlign: "center" }}>
          <p style={{ ...eyebrowStyle, margin: 0 }}>Booking code</p>
          <p style={{ margin: "4px 0 2px", fontSize: 28, fontWeight: 800, letterSpacing: "0.12em", color: T.ink, fontFamily: MONO }}>{b.code}</p>
          <p style={{ margin: 0, fontSize: 12, color: T.muted }}>Show this code at the counter</p>
        </div>

        {/* When */}
        <div className="bt-when" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 12 }}>
          <When icon="calendar" label="Drop-off" day={dropDay} time={dropTime} />
          <When icon="bag" label="Pick-up" day={pickDay} time={pickTime} />
        </div>
      </div>

      {/* Perforation */}
      <div style={{ position: "relative", height: 0 }}>
        <span style={{ ...notch, left: -11 }} />
        <span style={{ ...notch, right: -11 }} />
        <div style={{ position: "absolute", top: -1, left: 18, right: 18, borderTop: `2px dashed ${T.line}` }} />
      </div>

      {/* Details */}
      <div style={{ padding: "12px 18px 4px" }}>
        {ticketRows(b).map(([label, value], i, all) => (
          <div
            key={label}
            style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "9px 0", borderBottom: i < all.length - 1 ? `1px solid ${T.line}` : "none", fontSize: 14 }}
          >
            <span style={{ color: T.muted, flexShrink: 0 }}>{label}</span>
            <span style={{ color: T.ink, fontWeight: 600, textAlign: "right", overflowWrap: "anywhere" }}>{value}</span>
          </div>
        ))}
      </div>
      <p style={{ margin: 0, padding: "12px 18px 16px", fontSize: 12, color: T.muted, textAlign: "center", background: T.subtle, borderTop: `1px solid ${T.line}` }}>
        {ticketNote(b)}
      </p>
    </div>
  );
}

function When({ icon, label, day, time }) {
  return (
    <div style={{ background: T.brandSoft, borderRadius: 12, padding: "10px 12px", minWidth: 0 }}>
      <p style={{ margin: 0, display: "flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 700, color: T.brand, letterSpacing: "0.06em", textTransform: "uppercase" }}>
        <Icon name={icon} size={13} /> {label}
      </p>
      <p style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 700, color: T.ink }}>{day}</p>
      {time && <p style={{ margin: "1px 0 0", fontSize: 13, fontWeight: 600, color: T.text }}>{time}</p>}
    </div>
  );
}

const notch = { position: "absolute", top: -11, width: 22, height: 22, borderRadius: "50%", background: T.surface, border: `1px solid ${T.line}` };

// The ticket in a pop-up, with a button that saves it to the device as a PNG
export function TicketModal({ booking, onClose }) {
  const [state, setState] = useState("idle"); // idle | saving | saved | error

  async function save() {
    setState("saving");
    try {
      await downloadTicket(booking);
      setState("saved");
    } catch {
      setState("error");
    }
  }

  return (
    <Modal onClose={onClose} maxWidth={480}>
      <p style={{ ...eyebrowStyle, color: T.brand, margin: 0 }}>Your ticket</p>
      <h2 style={{ fontSize: 20, fontWeight: 700, color: T.ink, margin: "4px 0 16px" }}>{booking.serviceLabel}</h2>
      <BookingTicket booking={booking} />
      {state === "error" && (
        <div style={{ marginTop: 12 }}>
          <Callout tone="danger" icon="alert">
            The ticket couldn&apos;t be saved on this device. Take a screenshot instead.
          </Callout>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <Button icon={state === "saved" ? "check" : "download"} onClick={save} disabled={state === "saving"} style={{ flex: 1 }}>
          {state === "saving" ? "Saving…" : state === "saved" ? "Saved, download again" : "Download ticket"}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
      <p style={{ margin: "10px 0 0", fontSize: 12, color: T.muted, textAlign: "center" }}>Saved as an image ({booking.code}-ticket.png) in your downloads.</p>
    </Modal>
  );
}
