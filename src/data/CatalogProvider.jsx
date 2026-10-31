// Loads the product catalogue from MySQL (via GET /api/catalog). There is no built-in sample data:
// if the API or database isn't running, the shop shows an error banner and no products.
// It stays live: while the tab is visible it asks GET /api/catalog/version every few seconds (and whenever
// the tab is shown again) and reloads only when something changed — a product added, edited or removed,
// stock restocked or sold, a price changed — so every open shop page shows the admin's changes by itself.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { BRANDS, registerBrands } from "./catalog";
import { CatalogContext } from "./CatalogContext";

const CHECK_EVERY_MS = 10_000;

export default function CatalogProvider({ children }) {
  const [products, setProducts] = useState([]);
  const [brands, setBrands] = useState(BRANDS);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState(null);
  const version = useRef(null); // fingerprint of the catalogue we're showing

  const apply = useCallback((data) => {
    registerBrands(data.brands);
    version.current = data.version;
    setBrands(data.brands);
    setProducts(data.products);
    setStatus("live");
    setError(null);
  }, []);

  const fail = useCallback((err) => {
    setStatus("error");
    setError(err.message);
  }, []);

  const reload = useCallback(() => api.get("/catalog").then(apply, fail), [apply, fail]);

  useEffect(() => {
    let cancelled = false;
    let checking = false;

    // Reload only if the server's catalogue differs from ours (or we couldn't load it before)
    async function check() {
      if (cancelled || checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const { version: latest } = await api.get("/catalog/version");
        if (!cancelled && latest !== version.current) await reload();
      } catch {
        if (!cancelled && version.current !== null) {
          // Lost the server after a good load: show the offline banner until it's back
          setStatus("error");
          setError("Can't reach the shop's server right now.");
          version.current = null;
        }
      }
      checking = false;
    }

    api.get("/catalog").then((d) => !cancelled && apply(d), (err) => !cancelled && fail(err));
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [apply, fail, reload]);

  return <CatalogContext.Provider value={{ products, brands, status, error, reload }}>{children}</CatalogContext.Provider>;
}
