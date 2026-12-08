// Light / dark mode for the whole site. The choice is kept per browser (localStorage `vse_theme`) and applied as
// <html data-theme="light|dark">, which switches the CSS variables behind T (theme.js). main.jsx applies it before
// the first render, so pages don't flash. Without a saved choice the site starts light.
import { useSyncExternalStore } from "react";

const KEY = "vse_theme";
const EVENT = "vse-theme";

function stored() {
  try {
    const v = localStorage.getItem(KEY);
    return v === "dark" || v === "light" ? v : null;
  } catch {
    return null;
  }
}

export function getThemeMode() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function applyThemeMode(mode = stored() || "light") {
  document.documentElement.dataset.theme = mode;
}

export function setThemeMode(mode) {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // private window or blocked storage: the mode still changes for this visit
  }
  applyThemeMode(mode);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb) {
  const onStorage = (e) => {
    if (e.key === KEY) {
      applyThemeMode();
      cb();
    }
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage); // another tab changed it
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

// [mode, setMode] for components (the toggle, Stripe's payment box)
export function useThemeMode() {
  const mode = useSyncExternalStore(subscribe, getThemeMode, () => "light");
  return [mode, setThemeMode];
}
