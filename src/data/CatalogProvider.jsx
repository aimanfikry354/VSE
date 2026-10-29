// Loads the product catalogue from MySQL (via GET /api/catalog). There is no built-in sample data:
// if the API or database isn't running, the shop shows an error banner and no products.
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { CatalogContext } from "./CatalogContext";

export default function CatalogProvider({ children }) {
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    try {
      const data = await api.get("/catalog");
      setProducts(data.products);
      setStatus("live");
      setError(null);
    } catch (err) {
      setStatus("error");
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/catalog")
      .then((data) => {
        if (cancelled) return;
        setProducts(data.products);
        setStatus("live");
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus("error");
        setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <CatalogContext.Provider value={{ products, status, error, reload }}>{children}</CatalogContext.Provider>;
}
