// How an order or booking was paid, in words: "card ending 4242", "FPX online banking"…
// x: { paymentMethod, cardLast4 } from the API ("test" = a simulated payment from before Stripe)
const METHOD_NAMES = { fpx: "FPX online banking", grabpay: "GrabPay", link: "Link", alipay: "Alipay", points: "points" };

export function paidWith(x) {
  if (x.paymentMethod === "test") return x.cardLast4 ? `test card ending ${x.cardLast4}` : "a test payment";
  if (x.cardLast4) return `card ending ${x.cardLast4}`;
  return METHOD_NAMES[x.paymentMethod] ?? (x.paymentMethod ? x.paymentMethod.replace(/_/g, " ") : "Stripe");
}
