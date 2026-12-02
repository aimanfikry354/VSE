// Helpers that make adding products quick: automatic SKUs, option presets, spec templates,
// sport from category, and a suggested selling price from cost + markup.
import { BRANDS } from "../data/catalog.js";

// Short brand codes used at the start of SKUs (e.g. YNX-AS77P)
const BRAND_CODES = {
  yonex: "YNX",
  "li-ning": "LN",
  victor: "VIC",
  apacs: "APC",
  rsl: "RSL",
  asics: "ASC",
  mizuno: "MZN",
  wilson: "WIL",
  babolat: "BAB",
  head: "HEAD",
  luxilon: "LUX",
  dunlop: "DUN",
  adidas: "ADI",
  venson: "VSE",
};

// "Yonex" + "Astrox 77 Pro" → "YNX-AS77P"; made unique against existing SKUs (YNX-AS77P-2…)
export function makeSku(brand, name, existingSkus = []) {
  const prefix = BRAND_CODES[brand] || brand.replace(/[^a-z0-9]/gi, "").slice(0, 3).toUpperCase() || "VSE";
  const brandWords = (BRANDS.find((b) => b.id === brand)?.name || brand).toLowerCase().split(/[^a-z0-9]+/);
  const words = name
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w && !brandWords.includes(w.toLowerCase()));

  let model = "";
  words.forEach((w, i) => {
    if (/\d/.test(w)) model += w.toUpperCase(); // keep model numbers whole: 77, BG65, Z3
    else model += (i === 0 ? w.slice(0, 2) : w[0]).toUpperCase();
  });
  model = model.slice(0, 12);
  if (!model) return "";

  const base = `${prefix}-${model}`;
  const taken = new Set(existingSkus.map((s) => s.toUpperCase()));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

// Category → sport, where only one makes sense
export function sportForCategory(category, current) {
  if (category === "shuttlecock") return "Badminton";
  if (category === "ball") return "Tennis";
  return current;
}

// One-click option lists, by category (and sport for rackets)
export function optionPresets(category, sport) {
  const range = (from, to, fmt) => Array.from({ length: to - from + 1 }, (_, i) => fmt(from + i));
  if (category === "racket" && sport === "Tennis") {
    return [
      { name: "Grips L1–L4", labels: range(1, 4, (n) => `Grip L${n}`) },
      { name: "Grips L2–L3", labels: ["Grip L2", "Grip L3"] },
    ];
  }
  if (category === "racket") {
    return [
      { name: "3U / 4U / 5U · G5", labels: ["3U / G5", "4U / G5", "5U / G5"] },
      { name: "3U / 4U · G5", labels: ["3U / G5", "4U / G5"] },
      { name: "4U / G5 only", labels: ["4U / G5"] },
    ];
  }
  return (
    {
      shoes: [
        { name: "UK 6–10", labels: range(6, 10, (n) => `UK ${n}`) },
        { name: "UK 4–12", labels: range(4, 12, (n) => `UK ${n}`) },
        { name: "EU 38–45", labels: range(38, 45, (n) => `EU ${n}`) },
      ],
      string: [
        { name: "White / Black / Yellow", labels: ["White", "Black", "Yellow"] },
        { name: "White / Black", labels: ["White", "Black"] },
      ],
      shuttlecock: [
        { name: "Speeds 76–78", labels: ["Speed 76", "Speed 77", "Speed 78"] },
        { name: "Speeds 77–78", labels: ["Speed 77", "Speed 78"] },
      ],
      ball: [{ name: "Extra / Regular duty", labels: ["Extra Duty", "Regular Duty"] }],
      bag: [{ name: "Black / Navy / Red", labels: ["Black", "Navy", "Red"] }],
      grip: [
        { name: "White / Black / Yellow", labels: ["White", "Black", "Yellow"] },
        { name: "Black / White", labels: ["Black", "White"] },
      ],
      accessory: [
        { name: "White / Black / Yellow", labels: ["White", "Black", "Yellow"] },
        { name: "Sizes S–XL", labels: ["S", "M", "L", "XL"] },
      ],
    }[category] || []
  );
}

// Spec names to fill in, by category (and sport for rackets)
export function specTemplate(category, sport) {
  if (category === "racket" && sport === "Tennis") return ["Head size", "Unstrung weight", "String pattern", "Balance"];
  return (
    {
      racket: ["Balance", "Shaft", "Frame", "Max tension"],
      string: ["Gauge", "Length", "Focus"],
      shuttlecock: ["Type", "Quantity", "Speed"],
      ball: ["Quantity", "Court"],
      shoes: ["Cushioning", "Upper", "Sole"],
      bag: ["Capacity", "Compartments", "Carry"],
      accessory: ["Quantity", "Material"],
      grip: ["Quantity", "Thickness", "Feel"],
    }[category] || []
  );
}

// Fills the Balance / Shaft specs from the racket-quiz answers when staff left them empty
export function specsWithFit(specs, fit) {
  if (!fit) return specs;
  const words = {
    balance: { heavy: "Head-heavy", even: "Even", light: "Head-light" }[fit.balance],
    shaft: { flexible: "Flexible", medium: "Medium", stiff: "Stiff" }[fit.flex],
  };
  return specs.map(([label, value]) => {
    if (value.trim()) return [label, value];
    if (label === "Balance" && words.balance) return [label, words.balance];
    if (label === "Shaft" && words.shaft) return [label, words.shaft];
    return [label, value];
  });
}

// Selling price suggestion: cost + markup %, rounded up to the next whole ringgit
export function suggestedPrice(cost, markupPercent) {
  const c = Number(cost);
  const m = Number(markupPercent);
  if (!(c > 0) || !(m >= 0)) return null;
  return Math.ceil(c * (1 + m / 100));
}

// The markup each staff member last used, remembered on this device
const MARKUP_KEY = "vse_markup_percent";

export function loadMarkup() {
  try {
    const v = Number(localStorage.getItem(MARKUP_KEY));
    return v > 0 ? v : 40;
  } catch {
    return 40;
  }
}

export function saveMarkup(value) {
  try {
    localStorage.setItem(MARKUP_KEY, String(value));
  } catch {
    // Storage unavailable — fine, the default is used next time
  }
}
