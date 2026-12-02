// A stringing booking's string + tension for each racket (it can carry 2, each with its own string and tension).
// `b` is a booking from the API: `stringSets` is [{ stringType, stringPrice, tension, gripType?, gripPrice? }] per racket.
export function racketSets(b) {
  if (b?.stringSets?.length) return b.stringSets;
  return [{ stringType: b?.stringType, stringPrice: b?.stringPrice ?? null, tension: b?.tension }];
}

const sameSet = (a, c) => a.stringType === c.stringType && a.tension === c.tension && (a.gripType || null) === (c.gripType || null);

// "Yonex BG80 · 26 lbs", "Yonex BG80 · 26 lbs (both)" or "1: Yonex BG80 · 26 lbs / 2: Victor VBS-70 · 24 lbs"
export function stringingSummary(b) {
  const sets = racketSets(b);
  const one = (s) => [s.stringType, s.tension, s.gripType && `grip ${s.gripType}`].filter(Boolean).join(" · ");
  if (sets.length === 1) return one(sets[0]);
  if (sets.every((s) => sameSet(s, sets[0]))) return `${one(sets[0])} (both)`;
  return sets.map((s, i) => `${i + 1}: ${one(s)}`).join(" / ");
}
