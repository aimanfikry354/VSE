// Customer points in the browser (rules in src/constants.js, server in routes/points.js)
import { api } from "../api";
import { POINT_VALUE_RM } from "../constants";

// { points, value, history }
export const loadPoints = (token) => api.get("/points", { token });

// +1 the first time today → { awarded, earned, points, value }. React (StrictMode) runs the homepage's effect
// twice in development: both runs share one request for a few seconds, so the "awarded" answer isn't lost.
let recentClaim = null; // { token, at, promise }
export function claimDailyPoint(token) {
  if (!recentClaim || recentClaim.token !== token || Date.now() - recentClaim.at > 5000) {
    recentClaim = { token, at: Date.now(), promise: api.post("/points/daily", {}, { token }) };
  }
  return recentClaim.promise;
}

// "RM 1.20" for 12 points
export const pointsValue = (points) => `RM ${(points * POINT_VALUE_RM).toFixed(2)}`;
