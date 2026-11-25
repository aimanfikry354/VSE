// "Sign out?" confirmation, shown before signing out from the top bar, the phone menu or the admin sidebar.
import { T } from "../theme";
import { Button, IconBadge, Modal } from "./ui";

// cartCount: items in the customer's cart, which signing out empties (0 for staff)
export default function SignOutDialog({ name, cartCount = 0, onConfirm, onCancel }) {
  return (
    <Modal onClose={onCancel} maxWidth={400}>
      <div style={{ textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <IconBadge icon="logout" size={52} />
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: T.ink, margin: "1rem 0 6px" }}>Sign out{name ? `, ${name}` : ""}?</h2>
        <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.5rem", lineHeight: 1.6 }}>
          {cartCount > 0
            ? `Your cart (${cartCount} item${cartCount === 1 ? "" : "s"}) will be emptied. You can sign in again any time.`
            : "You can sign in again any time."}
        </p>
        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="secondary" onClick={onCancel} style={{ flex: 1 }}>
            Stay signed in
          </Button>
          <Button icon="logout" onClick={onConfirm} style={{ flex: 1 }}>
            Sign out
          </Button>
        </div>
      </div>
    </Modal>
  );
}
