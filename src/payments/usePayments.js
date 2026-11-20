// Is online payment set up (Stripe keys in server/.env)? null while checking, then true / false.
// Used to warn customers before they fill anything in, and to tell staff in the admin.
import { useEffect, useState } from "react";
import { paymentConfig } from "./stripeClient";

export function usePaymentsEnabled() {
  const [enabled, setEnabled] = useState(null);
  useEffect(() => {
    let live = true;
    paymentConfig()
      .then((c) => live && setEnabled(Boolean(c.enabled)))
      .catch(() => live && setEnabled(null)); // API unreachable: the offline banner already says so
    return () => {
      live = false;
    };
  }, []);
  return enabled;
}
