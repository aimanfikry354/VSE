import { createContext, useContext } from "react";

// Shared shop state (cart, checkout) provided by ShopProvider.jsx, and small helpers
export const ShopContext = createContext(null);

export function useShop() {
  return useContext(ShopContext);
}

export function money(n) {
  return `RM ${n.toFixed(2)}`;
}

// A cart line is one product + one option (size, grip, colour…)
export function cartKey(sku, variantLabel) {
  return `${sku}|${variantLabel}`;
}

// No SST at checkout (0 = none); the server computes the real total (lib/orders.js) with the same rate
export const SST_RATE = 0;

export function totalsFor(items) {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const sst = subtotal * SST_RATE;
  return { subtotal, sst, total: subtotal + sst };
}

// The order being checked out ({ id, items, source: "buy" | "cart" }), kept for the tab's session so the
// /checkout page survives a refresh. Cleared once the order is placed.
const CHECKOUT_KEY = "vse_checkout";

export function saveCheckout(checkout) {
  try {
    if (checkout) sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify(checkout));
    else sessionStorage.removeItem(CHECKOUT_KEY);
  } catch {
    // storage unavailable: a refresh on /checkout just shows "nothing to check out"
  }
}

export function loadCheckout() {
  try {
    const c = JSON.parse(sessionStorage.getItem(CHECKOUT_KEY) || "null");
    return c && Array.isArray(c.items) && c.items.length ? c : null;
  } catch {
    return null;
  }
}
