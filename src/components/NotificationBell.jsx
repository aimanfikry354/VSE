// Customer notification bell (top bar): unread count, a dropdown of booking updates, and a link to each
// booking in My Profile → History. Data comes from useNotifications() in NavBar.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { T } from "../theme";
import Icon from "./Icon";

function timeAgo(date) {
  const mins = Math.round((Date.now() - date.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export default function NotificationBell({ notifications, onNavigate }) {
  const { items, unread, markRead, markAllRead } = notifications;
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();

  // Close when clicking outside or pressing Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function openItem(n) {
    if (!n.isRead) markRead([n.id]);
    setOpen(false);
    onNavigate?.();
    navigate(n.link || "/profile?tab=history");
  }

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open}
        className="ui-btn ui-btn-secondary"
        style={iconButton}
      >
        <Icon name="bell" size={19} />
        {unread > 0 && <span style={badge}>{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications" className="ui-fade ui-notif-panel" style={panel}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", borderBottom: `1px solid ${T.line}` }}>
            <strong style={{ fontSize: 14, color: T.ink }}>Notifications</strong>
            {unread > 0 && (
              <button type="button" onClick={markAllRead} style={linkButton}>
                Mark all as read
              </button>
            )}
          </div>
          <div style={{ maxHeight: 380, overflowY: "auto" }}>
            {items.length === 0 ? (
              <div style={{ padding: "2rem 1rem", textAlign: "center", color: T.muted, fontSize: 13 }}>
                <Icon name="bell" size={24} style={{ color: T.faint }} />
                <p style={{ margin: "8px 0 0" }}>No notifications yet. We'll let you know here when your booking changes.</p>
              </div>
            ) : (
              items.map((n) => (
                <button key={n.id} type="button" className="ui-notif-item" onClick={() => openItem(n)} style={item(n.isRead)}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", marginTop: 6, flexShrink: 0, background: n.isRead ? "transparent" : T.brand }} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 13, fontWeight: n.isRead ? 500 : 700, color: T.ink }}>{n.title}</span>
                    <span style={{ display: "block", fontSize: 12, color: T.muted, lineHeight: 1.45, marginTop: 2 }}>{n.message}</span>
                    <span style={{ display: "block", fontSize: 11, color: T.faint, marginTop: 4 }}>{timeAgo(n.at)}</span>
                  </span>
                </button>
              ))
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
              navigate("/profile?tab=history");
            }}
            style={{ ...linkButton, display: "block", width: "100%", padding: "11px 14px", borderTop: `1px solid ${T.line}`, textAlign: "center" }}
          >
            View all bookings
          </button>
        </div>
      )}
    </div>
  );
}

const iconButton = {
  position: "relative",
  width: 40,
  height: 40,
  borderRadius: 10,
  border: `1px solid ${T.line}`,
  background: T.surface,
  color: T.ink,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

const badge = {
  position: "absolute",
  top: -6,
  right: -6,
  minWidth: 18,
  height: 18,
  padding: "0 5px",
  borderRadius: 999,
  background: T.danger,
  color: "#fff",
  fontSize: 11,
  fontWeight: 700,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  boxSizing: "border-box",
  border: `2px solid ${T.surface}`,
};

const panel = {
  position: "absolute",
  right: 0,
  top: "calc(100% + 8px)",
  width: "min(360px, calc(100vw - 2rem))",
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 14,
  boxShadow: "0 18px 40px rgba(15, 23, 42, 0.14)",
  overflow: "hidden",
  zIndex: 120,
};

const linkButton = { border: "none", background: "none", color: T.brand, fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0 };

function item(isRead) {
  return {
    display: "flex",
    gap: 10,
    width: "100%",
    textAlign: "left",
    padding: "12px 14px",
    border: "none",
    borderBottom: `1px solid ${T.line}`,
    background: isRead ? T.surface : T.brandSoft,
    cursor: "pointer",
    fontFamily: "inherit",
  };
}
