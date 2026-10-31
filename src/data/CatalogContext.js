import { createContext, useContext } from "react";

// Live product list for the shop pages, provided by CatalogProvider.jsx:
//   { products, brands (every brand in MySQL, incl. ones staff added), status: "loading" | "live" | "error", error, reload }
export const CatalogContext = createContext(null);

export function useCatalog() {
  return useContext(CatalogContext);
}
