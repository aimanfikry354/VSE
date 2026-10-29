import { createContext, useContext } from "react";

// Shared shop state (simulated login, cart, checkout) provided by ShopProvider.jsx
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
