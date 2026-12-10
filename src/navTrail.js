// Which page sits at each step of this tab's history, so the product page's Back button can jump over a run of
// product pages (shop → product A → related product B → Back = the shop, not product A).
// Kept in sessionStorage (survives a refresh, per tab): vse_nav_trail = { [history idx]: pathname }.
import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const KEY = "vse_nav_trail";
export const isProductPath = (path) => /^\/products\/[^/]+$/.test(path || "");

function readTrail() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

const currentIdx = () => window.history.state?.idx ?? 0;

// Called once in the app shell: records the page at the current step; a new page (PUSH) drops the steps after it
export function useNavTrail() {
  const { pathname } = useLocation();
  const type = useNavigationType();
  useEffect(() => {
    const idx = currentIdx();
    const trail = readTrail();
    if (type === "PUSH") for (const k of Object.keys(trail)) if (Number(k) > idx) delete trail[k];
    trail[idx] = pathname;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(trail));
    } catch {
      // storage full or blocked: Back then just goes one step
    }
  }, [pathname, type]);
}

// How many steps back to the last page that isn't a product page, or null when there is none on this site
export function stepsBackPastProducts() {
  const idx = currentIdx();
  const trail = readTrail();
  for (let i = idx - 1; i >= 0; i--) {
    if (!(i in trail)) return null; // unknown step (e.g. history from before the tracker): don't guess
    if (!isProductPath(trail[i])) return idx - i;
  }
  return null;
}
