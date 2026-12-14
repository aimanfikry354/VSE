import { Component } from "react";
import { T, cardStyle } from "../theme";

// Catches a page that crashes while drawing itself. Without this React removes the whole page and the visitor sees
// a blank screen; with it they see what went wrong (the message helps whoever fixes it) and can reload or go home.
// `resetKey` (the current address) clears the error when the visitor moves to another page.
export default class ErrorBoundary extends Component {
  state = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps(props, state) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error, info) {
    console.error("Page crashed:", error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const message = String(error?.message || error);
    const where = String(error?.stack || "").split("\n").slice(1, 4).map((l) => l.trim()).join("\n");
    return (
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "3rem 1.25rem" }}>
        <div role="alert" style={{ ...cardStyle, padding: "1.5rem" }}>
          <h1 style={{ margin: 0, fontSize: 20, color: T.ink }}>This page couldn&apos;t be shown</h1>
          <p style={{ margin: "8px 0 14px", fontSize: 14, color: T.muted, lineHeight: 1.55 }}>
            Something went wrong while opening it. Reloading usually fixes it. If it keeps happening, send the text below to the person who looks after the site.
          </p>
          <pre style={{ margin: "0 0 16px", padding: "10px 12px", background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 6, fontSize: 12, color: T.text, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 180, overflow: "auto" }}>
            {message}
            {where ? `\n${where}` : ""}
          </pre>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 42, padding: "0 20px", border: 0, borderRadius: 2, background: T.night, color: "#fff", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", fontSize: 12, cursor: "pointer" }}>
              Reload
            </button>
            <a href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 42, padding: "0 20px", border: `1.5px solid ${T.ink}`, borderRadius: 2, color: T.ink, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", fontSize: 12, textDecoration: "none" }}>
              Go to the homepage
            </a>
          </div>
        </div>
      </div>
    );
  }
}
