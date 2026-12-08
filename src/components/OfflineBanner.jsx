import { useState } from "react";
import { T } from "../theme";
import Icon from "./Icon";
import { Button } from "./ui";
import { useCatalog } from "../data/CatalogContext";

// Shown when the products can't be loaded (API or MySQL not running)
export default function OfflineBanner() {
  const { status, error, reload } = useCatalog();
  const [retrying, setRetrying] = useState(false);
  if (status !== "error") return null;

  async function retry() {
    setRetrying(true);
    await reload();
    setRetrying(false);
  }

  return (
    <div role="alert" style={{ background: T.dangerSoft, borderBottom: `1px solid ${T.dangerLine}`, color: T.danger }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "8px 1.5rem", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
        <Icon name="alert" size={16} />
        <span style={{ flex: 1, minWidth: 200 }}>
          <strong>The shop can't load products right now.</strong>{" "}
          {import.meta.env.DEV ? `${error} (start it with npm run db:up and npm run dev:all)` : "Please try again in a moment."}
        </span>
        <Button variant="secondary" size="sm" icon="refresh" onClick={retry} disabled={retrying}>
          {retrying ? "Retrying…" : "Retry"}
        </Button>
      </div>
    </div>
  );
}
