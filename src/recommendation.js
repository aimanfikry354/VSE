// Racket recommendation engine: quiz definition, racket catalogue, weighted scoring
// and saved history. Kept free of React so the logic can be explained and tested on its own.

import { brandName, finalPrice, totalStock } from "./data/catalog.js";

// ---------------------------------------------------------------------------
// Quiz definition — 3 steps, 12–13 questions (doubles position only shows for doubles players)
// ---------------------------------------------------------------------------

export const QUIZ_STEPS = [
  {
    id: "about",
    title: "About you",
    subtitle: "Tell us about your level and how much you play.",
    questions: [
      {
        key: "skill",
        short: "Skill",
        label: "What is your skill level?",
        options: [
          { value: "Beginner", desc: "Learning the basics" },
          { value: "Intermediate", desc: "Comfortable in rallies and matches" },
          { value: "Advanced", desc: "Competitive or tournament play" },
        ],
      },
      {
        key: "freq",
        short: "Plays",
        label: "How often do you play?",
        options: [
          { value: "Rarely", desc: "A few times a month or less" },
          { value: "Weekly", desc: "1–3 times a week" },
          { value: "Daily", desc: "4 or more times a week" },
        ],
      },
      {
        key: "budget",
        short: "Budget",
        label: "What is your racket budget?",
        options: [
          { value: "Below RM 150", desc: "Entry-level rackets" },
          { value: "RM 150 – RM 350", desc: "Mid-range rackets" },
          { value: "Above RM 350", desc: "Premium rackets" },
        ],
      },
      {
        key: "armPain",
        short: "Arm comfort",
        label: "Do you have any arm, elbow or shoulder pain?",
        hint: "We'll favour softer, more forgiving setups if you do.",
        options: [
          { value: "No", desc: "No discomfort" },
          { value: "Sometimes", desc: "After long sessions" },
          { value: "Yes", desc: "Regular pain or a past injury" },
        ],
      },
    ],
  },
  {
    id: "game",
    title: "Your game",
    subtitle: "How you play decides the racket balance and shaft.",
    questions: [
      {
        key: "style",
        short: "Style",
        label: "What is your playing style?",
        options: [
          { value: "Attacking", desc: "Smashes and fast attacks" },
          { value: "Defensive", desc: "Long rallies and returns" },
          { value: "All-round", desc: "A mix of both" },
        ],
      },
      {
        key: "gameType",
        short: "Game type",
        label: "Do you mostly play singles or doubles?",
        options: [
          { value: "Singles", desc: "One-on-one" },
          { value: "Doubles", desc: "Two-a-side" },
          { value: "Both", desc: "A bit of each" },
        ],
      },
      {
        key: "position",
        short: "Position",
        label: "In doubles, where do you usually play?",
        showIf: (a) => a.gameType === "Doubles" || a.gameType === "Both",
        options: [
          { value: "Front", desc: "Net play and quick interceptions" },
          { value: "Back", desc: "Smashes and clears from the rear" },
          { value: "Rotate", desc: "Move between front and back" },
        ],
      },
      {
        key: "swing",
        short: "Swing",
        label: "How fast is your swing?",
        hint: "Swing speed decides how stiff the shaft should be.",
        options: [
          { value: "Slow", desc: "Still developing technique" },
          { value: "Medium", desc: "Steady, controlled swing" },
          { value: "Fast", desc: "Quick, explosive swing" },
        ],
      },
      {
        key: "priority",
        short: "Priority",
        label: "What matters most to you?",
        options: [
          { value: "Power", desc: "Harder smashes" },
          { value: "Control", desc: "Precise placement" },
          { value: "Speed", desc: "Fast reactions and drives" },
          { value: "Balanced", desc: "A bit of everything" },
        ],
      },
    ],
  },
  {
    id: "prefs",
    title: "Preferences",
    subtitle: "Fine-tune the weight, grip, string and brand.",
    questions: [
      {
        key: "weight",
        short: "Weight",
        label: "What racket weight do you prefer?",
        options: [
          { value: "Light (5U)", desc: "75–79 g · quickest to swing" },
          { value: "Standard (4U)", desc: "80–84 g · most popular" },
          { value: "Heavier (3U)", desc: "85–89 g · more power" },
          { value: "Not sure", desc: "We'll pick for you" },
        ],
      },
      {
        key: "grip",
        short: "Grip",
        label: "What grip size do you prefer?",
        options: [
          { value: "Small (G5)", desc: "Smaller hands, more wrist play" },
          { value: "Medium (G4)", desc: "The most common size" },
          { value: "Large (G3)", desc: "Larger hands, firmer hold" },
        ],
      },
      {
        key: "stringPriority",
        short: "String focus",
        label: "What do you want most from your strings?",
        options: [
          { value: "Power", desc: "Extra repulsion" },
          { value: "Control", desc: "Precise shot placement" },
          { value: "Durability", desc: "Lasts longer between restrings" },
          { value: "Sound", desc: "Crisp hitting sound" },
        ],
      },
      {
        key: "brand",
        short: "Brand",
        label: "Do you have a preferred brand?",
        options: [
          { value: "Yonex", desc: "Japan" },
          { value: "Li-Ning", desc: "China" },
          { value: "Victor", desc: "Taiwan" },
          { value: "No preference", desc: "Show me the best match" },
        ],
      },
    ],
  },
];

export const ALL_QUESTIONS = QUIZ_STEPS.flatMap((s) => s.questions);

export const EMPTY_ANSWERS = Object.fromEntries(ALL_QUESTIONS.map((q) => [q.key, ""]));

export function isVisible(question, answers) {
  return !question.showIf || question.showIf(answers);
}

export function visibleQuestions(questions, answers) {
  return questions.filter((q) => isVisible(q, answers));
}

// ---------------------------------------------------------------------------
// Rackets: the badminton rackets sold in the shop (src/data/catalog.js), using each product's
// `fit` attributes. Every recommendation can therefore be bought or strung at VSE.
// strengths are 1–5 ratings used by the "what matters most" question.
// ---------------------------------------------------------------------------

function racketsFrom(products) {
  return products
    .filter((p) => p.sport === "Badminton" && p.category === "racket" && p.fit)
    .map((p) => ({
      sku: p.sku,
      name: p.name,
      brand: brandName(p.brand),
      price: finalPrice(p),
      inStock: totalStock(p) > 0,
      ...p.fit,
    }));
}

export const BALANCE_LABEL = { heavy: "Head-heavy", even: "Even balance", light: "Head-light" };
export const FLEX_LABEL = { flexible: "Flexible", medium: "Medium flex", stiff: "Stiff" };
export const WEIGHT_GRAMS = { "3U": "85–89 g", "4U": "80–84 g", "5U": "75–79 g" };

const LEVELS = ["Beginner", "Intermediate", "Advanced"];
const WEIGHT_ORDER = ["3U", "4U", "5U"];

// [min, max] in RM for each budget answer
const BUDGET_RANGE = {
  "Below RM 150": [0, 149.99],
  "RM 150 – RM 350": [150, 350],
  "Above RM 350": [350.01, Infinity],
};

// ---------------------------------------------------------------------------
// Scoring: every criterion awards up to `max` points; match % = total / max total.
// ---------------------------------------------------------------------------

function idealBalanceForStyle(style) {
  return { Attacking: "heavy", Defensive: "light", "All-round": "even" }[style];
}

function idealBalanceForCourt(a) {
  if (a.gameType === "Singles") return "even";
  return { Front: "light", Back: "heavy", Rotate: "even" }[a.position] || "even";
}

function courtReason(a) {
  if (a.gameType === "Singles") return "Even balance covers the whole court in singles";
  return {
    Front: "Head-light for quick net play in doubles",
    Back: "Head-heavy for rear-court smashes in doubles",
    Rotate: "Even balance handles front-and-back rotations",
  }[a.position];
}

// Full match = full points; one step away (or either side "even/medium") = partial
function closeness(value, ideal, middle, partial) {
  if (value === ideal) return 1;
  if (value === middle || ideal === middle) return partial;
  return 0;
}

function preferredWeight(a) {
  if (a.weight === "Not sure") return a.skill === "Beginner" || a.armPain !== "No" ? "5U" : "4U";
  return a.weight.match(/\((\dU)\)/)[1];
}

function scoreRacket(r, a) {
  const parts = [];
  const add = (max, ratio, reason) => parts.push({ max, points: Math.round(max * ratio), reason });

  // Skill level (20)
  const skillIdx = LEVELS.indexOf(a.skill);
  const levelGap = Math.min(...r.levels.map((l) => Math.abs(LEVELS.indexOf(l) - skillIdx)));
  add(20, levelGap === 0 ? 1 : levelGap === 1 ? 0.4 : 0, `Built for ${a.skill.toLowerCase()} players`);

  // Playing style → balance (15)
  add(
    15,
    closeness(r.balance, idealBalanceForStyle(a.style), "even", 0.45),
    `${BALANCE_LABEL[r.balance]} suits your ${a.style.toLowerCase()} style`
  );

  // Singles / doubles position → balance (10)
  add(10, closeness(r.balance, idealBalanceForCourt(a), "even", 0.5), courtReason(a));

  // Swing speed → shaft flex (12)
  const idealFlex = { Slow: "flexible", Medium: "medium", Fast: "stiff" }[a.swing];
  add(
    12,
    closeness(r.flex, idealFlex, "medium", 0.5),
    `${FLEX_LABEL[r.flex]} shaft matches your ${a.swing.toLowerCase()} swing`
  );

  // Main priority → strength rating (15)
  const s = r.strengths;
  const rating = a.priority === "Balanced" ? (s.power + s.control + s.speed) / 3 : s[a.priority.toLowerCase()];
  add(
    15,
    rating / 5,
    a.priority === "Balanced"
      ? "Well-rounded power, control and speed"
      : `Top-rated for ${a.priority.toLowerCase()} (${rating}/5)`
  );

  // Budget (15): in range = full, cheaper = partial, above = none
  const [lo, hi] = BUDGET_RANGE[a.budget];
  const budgetRatio = r.price >= lo && r.price <= hi ? 1 : r.price < lo ? 0.6 : 0;
  add(15, budgetRatio, budgetRatio === 1 ? `Within your ${a.budget} budget` : `RM ${r.price} — under your budget`);

  // Weight (10)
  const wGap = Math.abs(WEIGHT_ORDER.indexOf(r.weight) - WEIGHT_ORDER.indexOf(preferredWeight(a)));
  add(
    10,
    wGap === 0 ? 1 : wGap === 1 ? 0.5 : 0,
    a.weight === "Not sure"
      ? `${r.weight} (${WEIGHT_GRAMS[r.weight]}) is a good weight for you`
      : `${r.weight} weight, as you prefer`
  );

  // Arm comfort (10): pain favours flexible shafts
  if (a.armPain === "No") {
    add(10, 1, null);
  } else {
    const flexRatio = { flexible: 1, medium: a.armPain === "Yes" ? 0.4 : 0.7, stiff: a.armPain === "Yes" ? 0 : 0.3 }[r.flex];
    add(10, flexRatio, "Flexible shaft is gentler on your arm");
  }

  // Brand (6)
  if (a.brand === "No preference") add(6, 1, null);
  else add(6, r.brand === a.brand ? 1 : 0, `Made by ${r.brand}, your preferred brand`);

  const total = parts.reduce((sum, p) => sum + p.points, 0);
  const max = parts.reduce((sum, p) => sum + p.max, 0);
  const reasons = parts
    .filter((p) => p.reason && p.points >= p.max * 0.8)
    .sort((x, y) => y.max - x.max)
    .slice(0, 4)
    .map((p) => p.reason);

  return { racket: r, match: Math.round((total / max) * 100), total, reasons, overBudget: budgetRatio === 0 };
}

// ---------------------------------------------------------------------------
// String & tension
// ---------------------------------------------------------------------------

function pickString(a) {
  if (a.armPain === "Yes") {
    return { name: "Ashaway Zymax 69", reason: "Thin, soft-feeling string that absorbs shock — easier on your arm." };
  }
  if (a.stringPriority === "Power") {
    return {
      name: "Yonex BG 66 Ultimax",
      reason:
        "Very thin 0.65 mm string with high repulsion for extra power." +
        (a.freq === "Daily" ? " As you play daily, expect to restring a little more often." : ""),
    };
  }
  if (a.stringPriority === "Control") {
    return { name: "Yonex BG80", reason: "Firm, crisp 0.68 mm string for precise shot placement." };
  }
  if (a.stringPriority === "Durability") {
    return a.brand === "Victor"
      ? { name: "Victor VBS-70", reason: "Durable 0.70 mm string with steady control that lasts between restrings." }
      : { name: "Yonex BG65 Titanium", reason: "Thicker 0.70 mm string that holds tension and lasts longer between restrings." };
  }
  return { name: "Yonex BG65 Titanium", reason: "Titanium coating gives a crisp, loud hitting sound and good durability." };
}

// Returns an even tension in lbs (20–30) so it matches the booking page's options
function pickTension(a) {
  let t = { Beginner: 22, Intermediate: 24, Advanced: 26 }[a.skill];
  if (a.style === "Attacking" && a.skill !== "Beginner") t += 2;
  if (a.stringPriority === "Control") t += 2;
  if (a.armPain === "Yes") t -= 2;
  return Math.min(30, Math.max(20, t));
}

function gripLabel(grip) {
  return { "Small (G5)": "G5 (Small)", "Medium (G4)": "G4 (Medium)", "Large (G3)": "G3 (Large)" }[grip];
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

// The kind of racket the answers call for (independent of what the shop stocks): balance, weight class, shaft
// and level, as values (for matching) and labels (for the page)
export function racketProfile(a) {
  const style = idealBalanceForStyle(a.style) || "even";
  const court = idealBalanceForCourt(a);
  // style decides; when the court position pulls the other way the even balance covers both
  const balance = court && court !== style && style !== "even" && court !== "even" ? "even" : style;
  const weight = a.weight ? preferredWeight(a) : "4U";
  let flex = { Slow: "flexible", Medium: "medium", Fast: "stiff" }[a.swing] || "medium";
  if (a.armPain === "Yes" && flex === "stiff") flex = "medium";
  return {
    balance,
    weight,
    flex,
    level: a.skill || "Intermediate",
    balanceLabel: BALANCE_LABEL[balance],
    weightLabel: `${weight} · ${WEIGHT_GRAMS[weight]}`,
    flexLabel: FLEX_LABEL[flex],
    budget: a.budget || "",
  };
}

// Racket profile for an older saved entry without answers: only its balance label is known
export function profileFromBalanceLabel(label) {
  const balance = Object.keys(BALANCE_LABEL).find((k) => BALANCE_LABEL[k] === label) || "even";
  return { balance, balanceLabel: BALANCE_LABEL[balance] };
}

// Shop rackets for an older saved entry (no answers to score with): same balance first, in-stock first, cheapest first
export function racketsForBalance(products, balance) {
  return racketsFrom(products)
    .map((r) => ({ racket: r, sameBalance: r.balance === balance }))
    .sort((x, y) => y.sameBalance - x.sameBalance || y.racket.inStock - x.racket.inStock || x.racket.price - y.racket.price);
}

// Returns null when the shop has no badminton rackets with recommendation data yet
export function getRecommendation(answers, products) {
  const candidates = racketsFrom(products);
  if (candidates.length === 0) return null;
  const ranked = candidates.map((r) => scoreRacket(r, answers)).sort((x, y) => y.total - x.total || x.racket.price - y.racket.price);
  const best = ranked[0];
  const rest = ranked.slice(1);

  // Alternatives: best-scoring cheaper racket and best-scoring pricier racket
  const budgetPick = rest.find((s) => s.racket.price < best.racket.price);
  const upgradePick = rest.find((s) => s.racket.price > best.racket.price);
  const alternatives = [];
  if (budgetPick) alternatives.push({ label: "Budget pick", ...budgetPick });
  if (upgradePick) alternatives.push({ label: "Upgrade pick", ...upgradePick });
  for (const s of rest) {
    if (alternatives.length >= 2) break;
    if (!alternatives.some((alt) => alt.racket === s.racket)) alternatives.push({ label: "Also great", ...s });
  }

  const string = pickString(answers);
  const tension = pickTension(answers);

  return {
    ...best,
    alternatives,
    // every matching racket in the shop, best first (the page lists them with their stock)
    ranked,
    profile: racketProfile(answers),
    balance: BALANCE_LABEL[best.racket.balance],
    flex: FLEX_LABEL[best.racket.flex],
    weight: `${best.racket.weight} · ${WEIGHT_GRAMS[best.racket.weight]}`,
    tension: `${tension}–${tension + 2} lbs`,
    tensionValue: `${tension} lbs`,
    string: string.name,
    stringReason: string.reason,
    gripLabel: gripLabel(answers.grip),
  };
}

// Saved history (browser only until there is a backend). Read by ProfilePage.
const STORAGE_KEY = "vse_recommendations";

const MAX_SAVED = 20;

function writeSaved(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SAVED)));
  } catch {
    // Storage unavailable (private mode etc.) — nothing is remembered
  }
}

// Older entries were saved without an id: give them one (and keep it) so they can be opened, named and deleted
export function loadSavedRecommendations() {
  let list;
  try {
    list = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  let changed = false;
  list = list.map((e, i) => {
    if (e && e.id) return e;
    changed = true;
    return { ...e, id: `old${i}${(e?.date || "").replace(/\W/g, "")}${Math.random().toString(36).slice(2, 6)}` };
  });
  if (changed) writeSaved(list);
  return list;
}

// Who a saved result is for ("Me", "Ali"…), up to 40 characters
export const MAX_REC_NAME = 40;
export function cleanRecName(name) {
  return String(name || "").replace(/\s+/g, " ").trim().slice(0, MAX_REC_NAME);
}

export function renameRecommendation(id, name) {
  const list = loadSavedRecommendations().map((e) => (e.id === id ? { ...e, name: cleanRecName(name) } : e));
  writeSaved(list);
  return list;
}

export function deleteRecommendation(id) {
  const list = loadSavedRecommendations().filter((e) => e.id !== id);
  writeSaved(list);
  return list;
}

// A saved entry by id (with or without answers), or null
export function savedEntry(id) {
  return id ? loadSavedRecommendations().find((e) => e.id === id) ?? null : null;
}

// Each entry keeps every answer, an id and an optional name (who it's for), so the profile can open the result
// again; older entries only have the summary fields and open as a summary. Returns the new entry's id.
export function saveRecommendation(result, answers, name = "") {
  const entry = {
    id: Date.now().toString(36),
    name: cleanRecName(name),
    answers,
    sku: result.racket.sku,
    date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
    skill: answers.skill,
    style: answers.style,
    freq: answers.freq,
    racket: result.racket.name,
    balance: result.balance,
    tension: result.tension,
    match: result.match,
  };
  writeSaved([entry, ...loadSavedRecommendations()]);
  return entry.id;
}

// A saved entry with its answers ready for the quiz, or null when it's missing, old or incomplete
export function savedQuiz(id) {
  const entry = id ? loadSavedRecommendations().find((e) => e.id === id) : null;
  if (!entry?.answers) return null;
  const answers = { ...EMPTY_ANSWERS };
  for (const q of ALL_QUESTIONS) answers[q.key] = typeof entry.answers[q.key] === "string" ? entry.answers[q.key] : "";
  const complete = visibleQuestions(ALL_QUESTIONS, answers).every((q) => q.options.some((o) => o.value === answers[q.key]));
  return complete ? { entry, answers } : null;
}
