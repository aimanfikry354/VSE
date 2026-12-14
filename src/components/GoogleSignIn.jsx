// "Continue with Google": Google's own button (Google Identity Services), shown only when the shop has a
// GOOGLE_CLIENT_ID (GET /api/auth/google/config). Clicking it opens Google's account picker; Google then gives
// us an ID token (`credential`) that the API checks before signing the customer in (POST /api/auth/google).
// Renders nothing while loading, when it isn't set up, or if Google's script can't load.
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { T } from "../theme";

const SCRIPT_URL = "https://accounts.google.com/gsi/client";
let scriptPromise = null;

// Loads Google's script once for the whole site
function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  scriptPromise ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Couldn't load Google sign-in."));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

let configPromise = null;
const loadConfig = () => (configPromise ||= api.get("/auth/google/config").catch(() => ((configPromise = null), { clientId: null })));

export default function GoogleSignIn({ mode = "signin", onCredential, onError, divider, dividerAbove = false }) {
  const box = useRef(null);
  const [ready, setReady] = useState(false);
  // The latest handlers, so Google's one-time callback always calls the current ones
  const handlers = useRef({ onCredential, onError });
  useEffect(() => {
    handlers.current = { onCredential, onError };
  });

  useEffect(() => {
    let cancelled = false;
    loadConfig()
      .then(({ clientId }) => {
        if (!clientId) return;
        return loadGoogleScript().then(() => {
          if (cancelled || !box.current) return;
          window.google.accounts.id.initialize({
            client_id: clientId,
            callback: (res) => (res?.credential ? handlers.current.onCredential?.(res.credential) : handlers.current.onError?.("Google sign-in was cancelled.")),
            ux_mode: "popup",
            auto_select: false,
            cancel_on_tap_outside: true,
          });
          box.current.innerHTML = "";
          window.google.accounts.id.renderButton(box.current, {
            type: "standard",
            theme: "filled_black",
            size: "large",
            shape: "pill",
            text: mode === "signup" ? "signup_with" : "continue_with",
            logo_alignment: "left",
            // Google's widest button is 400 px; measure the form around us (this wrapper is still hidden)
            width: Math.min(400, Math.max(220, box.current.parentElement?.parentElement?.clientWidth || 320)),
          });
          setReady(true);
        });
      })
      .catch(() => {}); // no Google button, the email form still works
    return () => {
      cancelled = true;
    };
  }, [mode]);

  // The "or …" line goes between the button and the email form: under the button, or above it when the button
  // sits below the form (dividerAbove)
  const line = divider && (
    <div style={{ display: "flex", alignItems: "center", gap: 12, margin: dividerAbove ? "0 0 1.1rem" : "1.1rem 0 0", color: T.faint, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em" }}>
      <span style={{ flex: 1, height: 1, background: T.line }} />
      {divider}
      <span style={{ flex: 1, height: 1, background: T.line }} />
    </div>
  );
  return (
    <div style={{ display: ready ? "block" : "none", [dividerAbove ? "marginTop" : "marginBottom"]: "1.25rem" }} aria-hidden={!ready}>
      {dividerAbove && line}
      <div ref={box} className="acc-google" style={{ display: "flex", justifyContent: "center", minHeight: 44 }} />
      {!dividerAbove && line}
    </div>
  );
}
