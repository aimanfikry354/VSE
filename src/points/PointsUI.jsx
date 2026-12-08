// Points on the website: the homepage card with the balance (and the daily +1 pop-up), and the pop-up card
// that shows points just earned (daily sign-in, or a review).
import { useEffect, useState } from "react";
import { T, cardStyle, eyebrowStyle } from "../theme";
import { Button, Modal } from "../components/ui";
import { callName, useAuth } from "../auth/AuthContext";
import { DAILY_LOGIN_POINTS, MAX_REVIEW_POINTS, POINT_VALUE_RM, REVIEW_POINTS } from "../constants";
import { claimDailyPoint, pointsValue } from "./pointsApi";

// The pop-up card after earning points. earned: points just added; points: the new balance.
export function PointsEarnedPopup({ earned, points, title, text, onClose, action }) {
  return (
    <Modal onClose={onClose} maxWidth={400}>
      <div style={{ textAlign: "center" }}>
        <div
          className="ui-pop"
          style={{
            width: 76,
            height: 76,
            borderRadius: "50%",
            margin: "0.25rem auto 1rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: `linear-gradient(135deg, ${T.brand} 0%, ${T.ink} 100%)`,
            color: "#fff",
            boxShadow: "0 10px 28px rgba(15, 23, 42, 0.25)",
          }}
        >
          <span style={{ fontSize: 26, fontWeight: 800 }}>+{earned}</span>
        </div>
        <h2 style={{ fontSize: 21, fontWeight: 700, color: T.ink, margin: "0 0 6px" }}>{title}</h2>
        {text && <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.25rem", lineHeight: 1.6 }}>{text}</p>}
        <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 14, padding: "0.9rem 1rem", marginBottom: "1.25rem" }}>
          <p style={{ ...eyebrowStyle, margin: 0 }}>Your points</p>
          <p style={{ margin: "4px 0 0", fontSize: 28, fontWeight: 800, color: T.ink, letterSpacing: "-0.01em" }}>{points}</p>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: T.text }}>
            Worth <strong>{pointsValue(points)}</strong> off your next order
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="secondary" onClick={onClose} style={{ flex: 1 }}>
            Nice!
          </Button>
          {action}
        </div>
      </div>
    </Modal>
  );
}

// Homepage: the customer's points and how to earn more. The first visit of the day adds the daily point
// (POST /api/points/daily) and shows the pop-up.
export function HomePoints() {
  const { user, token } = useAuth();
  const [state, setState] = useState(null); // { points, earned }
  const [popup, setPopup] = useState(false);
  const customer = user?.role === "customer";

  useEffect(() => {
    if (!customer || !token) return;
    let live = true;
    claimDailyPoint(token)
      .then((r) => {
        if (!live) return;
        setState({ points: r.points, earned: r.earned });
        if (r.awarded) setPopup(true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [customer, token]);

  if (!customer || !state) return null;
  const first = callName(user);

  return (
    <section style={{ maxWidth: 1100, margin: "0 auto", padding: "1.75rem 1.5rem 0" }}>
      <div
        className="hm-points"
        style={{
          ...cardStyle,
          padding: "1.25rem 1.5rem",
          display: "grid",
          gridTemplateColumns: "auto minmax(0, 1fr) auto",
          gap: "1.25rem",
          alignItems: "center",
          background: `radial-gradient(420px 180px at 100% 0%, ${T.brandSoft} 0%, transparent 70%), ${T.surface}`,
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 18,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: `linear-gradient(135deg, ${T.brand} 0%, ${T.ink} 100%)`,
            color: "#fff",
          }}
        >
          <span style={{ fontSize: 22, fontWeight: 800, lineHeight: 1 }}>{state.points}</span>
          <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", opacity: 0.8, marginTop: 3 }}>points</span>
        </div>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 16, fontWeight: 700, color: T.ink }}>
            {first}, you have {state.points} point{state.points === 1 ? "" : "s"} · worth {pointsValue(state.points)}
          </p>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: T.muted, lineHeight: 1.6 }}>
            Every point is RM {POINT_VALUE_RM.toFixed(2)} off at checkout. Earn +{DAILY_LOGIN_POINTS} each day you visit, and up to +{MAX_REVIEW_POINTS} per product
            review (text +{REVIEW_POINTS.text}, 2+ photos +{REVIEW_POINTS.photos}, a video +{REVIEW_POINTS.video}).
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button to="/profile?tab=orders" variant="secondary" size="sm" icon="star">
            Review orders
          </Button>
          <Button to="/products" size="sm" icon="bag">
            Spend points
          </Button>
        </div>
      </div>

      {popup && (
        <PointsEarnedPopup
          earned={state.earned}
          points={state.points}
          title={`Welcome back, ${first}!`}
          text={`Here's your daily point for visiting today. Come back tomorrow for another.`}
          onClose={() => setPopup(false)}
          action={
            <Button to="/products" icon="bag" style={{ flex: 1 }} onClick={() => setPopup(false)}>
              Shop now
            </Button>
          }
        />
      )}
      <style>{`@media (max-width: 760px) { .hm-points { grid-template-columns: auto minmax(0, 1fr) !important; } .hm-points > :last-child { grid-column: 1 / -1; } }`}</style>
    </section>
  );
}
