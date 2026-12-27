// "Wallet" on the profile's Account details: a design only for now. It shows where the customer's wallet will
// be (balance, withdraw, history); nothing is stored or sent yet, and the buttons are switched off.
import { T, cardStyle } from "../theme";
import { Badge, Button } from "../components/ui";

export default function WalletCard() {
  return (
    <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
      <div style={{ padding: "1.25rem 1.5rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: T.muted, display: "flex", alignItems: "center", gap: 8 }}>
            Balance <Badge tone="neutral">Coming soon</Badge>
          </p>
          <p style={{ margin: "4px 0 0", fontSize: 30, fontWeight: 800, color: T.ink }}>RM 0.00</p>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: T.muted }}>When the shop returns money for a cancelled booking, it will show up here and you can withdraw it.</p>
        </div>
        <Button size="sm" icon="wallet" disabled>
          Withdraw
        </Button>
      </div>
      <div style={{ borderTop: `1px solid ${T.line}`, padding: "1rem 1.5rem", display: "grid", gap: 10 }}>
        <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: T.muted }}>History</p>
        <p style={{ margin: 0, fontSize: 14, color: T.muted }}>Nothing yet.</p>
      </div>
    </div>
  );
}
