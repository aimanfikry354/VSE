// Racket finder (/recommendation): a 3-step quiz (QUIZ_STEPS in src/recommendation.js) → the best racket in the
// shop for the answers, with the string setup. Simple sports-brand layout: one column, a thin progress bar,
// square option buttons; the result is a dark band with the racket photo, then the setup, more rackets and the answers.
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { T } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout, Field } from "../components/ui";
import { useCatalog } from "../data/CatalogContext";
import { ProductImage } from "../shop/ShopUI";
import {
  ALL_QUESTIONS,
  EMPTY_ANSWERS,
  MAX_REC_NAME,
  QUIZ_STEPS,
  cleanRecName,
  getRecommendation,
  isVisible,
  profileFromBalanceLabel,
  racketsForBalance,
  renameRecommendation,
  saveRecommendation,
  savedEntry,
  savedQuiz,
  visibleQuestions,
} from "../recommendation";

const RESULT_STEP = QUIZ_STEPS.length;

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export default function RecommendationPage() {
  // ?saved=<id> (from the profile's Recommendations tab) opens a saved quiz on its result again
  const [searchParams, setSearchParams] = useSearchParams();
  const [saved, setSaved] = useState(() => savedQuiz(searchParams.get("saved")));
  // an older saved entry without answers: it opens as a summary (its match + the shop's rackets for that balance)
  const [legacy, setLegacy] = useState(() => (savedQuiz(searchParams.get("saved")) ? null : savedEntry(searchParams.get("saved"))));
  const [answers, setAnswers] = useState(() => saved?.answers ?? EMPTY_ANSWERS);
  // who the result is for ("Me", "Ali"…): asked on the first step, saved with the result, editable on the result
  const [forName, setForName] = useState(() => saved?.entry.name ?? "");
  // the history entry of the result on screen (to rename it)
  const [entryId, setEntryId] = useState(() => saved?.entry.id ?? null);
  // 0..2 = quiz steps, 3 = results
  const [step, setStep] = useState(() => (saved ? RESULT_STEP : 0));
  const [result, setResult] = useState(null);
  const [noRackets, setNoRackets] = useState(false);
  const { products, status } = useCatalog();
  // A saved quiz is matched against the shop as it is now (prices, stock and new rackets may have changed)
  const savedResult = useMemo(() => (saved && status === "live" ? getRecommendation(saved.answers, products) : null), [saved, status, products]);
  const shown = saved ? savedResult : result;
  const missingSaved = searchParams.get("saved") && !saved && !legacy;

  // Leaving a saved result (edit or retake) turns the page back into a normal quiz
  function leaveSaved() {
    if (!saved && !legacy && !searchParams.has("saved")) return;
    setSaved(null);
    setLegacy(null);
    setSearchParams({}, { replace: true });
  }

  function rename(name) {
    const clean = cleanRecName(name);
    setForName(clean);
    if (entryId) renameRecommendation(entryId, clean);
  }

  function selectAnswer(key, value) {
    setAnswers((prev) => {
      const next = { ...prev, [key]: value };
      // Clear answers to questions that are no longer shown (e.g. doubles position after picking Singles)
      for (const q of ALL_QUESTIONS) {
        if (!isVisible(q, next)) next[q.key] = "";
      }
      return next;
    });
  }

  function stepComplete(i) {
    return visibleQuestions(QUIZ_STEPS[i].questions, answers).every((q) => answers[q.key]);
  }

  function goToStep(i) {
    setStep(i);
    scrollToTop();
  }

  function next() {
    if (!stepComplete(step)) return;
    if (step < QUIZ_STEPS.length - 1) {
      goToStep(step + 1);
      return;
    }
    const rec = getRecommendation(answers, products);
    if (!rec) {
      setNoRackets(true);
      return;
    }
    setNoRackets(false);
    setEntryId(saveRecommendation(rec, answers, forName));
    setResult(rec);
    goToStep(RESULT_STEP);
  }

  function reset() {
    leaveSaved();
    setAnswers(EMPTY_ANSWERS);
    setResult(null);
    setEntryId(null);
    goToStep(0);
  }

  // editing answers makes a new result (saved again when it's shown); the name is kept
  function editAnswers() {
    leaveSaved();
    setEntryId(null);
    goToStep(0);
  }

  if (legacy) {
    return (
      <div style={pageWrap}>
        <Header title={legacy.name ? `${legacy.name}'s racket match` : "Your racket match"} subtitle={`Saved on ${legacy.date}. This older result kept its summary but not the answers.`} />
        <LegacyResult entry={legacy} products={products} status={status} onRetake={reset} />
        <style>{RECOMMENDATION_CSS}</style>
      </div>
    );
  }

  const isResult = step === RESULT_STEP;
  return (
    <div style={pageWrap}>
      <Header
        title={isResult ? (forName ? `${forName}'s racket match` : "Your racket match") : "Find your racket"}
        subtitle={
          isResult
            ? saved
              ? `Your answers from ${saved.entry.date}, matched with what the shop has today.`
              : "Based on your answers, here's the setup we recommend."
            : "Guided by professional players and our in-store specialists. Answer three short steps and we'll match you with a racket, string and tension."
        }
      />

      {missingSaved && (
        <div style={{ marginBottom: "1.25rem" }}>
          <Callout tone="warning" icon="alert" title="That saved result can't be opened">
            It was saved before answers were kept, or on another device. Take the quiz again to get a fresh match.
          </Callout>
        </div>
      )}

      {saved && isResult && status === "loading" && <p style={{ color: T.muted }}>Matching your answers with the shop…</p>}

      {(noRackets || (saved && status === "live" && !savedResult)) && (
        <div style={{ marginBottom: "1.25rem" }}>
          <Callout tone="warning" icon="alert" title="No rackets to recommend yet">
            The shop doesn&apos;t have any badminton rackets with recommendation details yet. Please check back soon.
          </Callout>
        </div>
      )}

      <div key={step} className="ui-fade">
        {isResult ? (
          shown && (
            <Results result={shown} answers={answers} saved={saved?.entry} products={products} name={forName} onRename={entryId ? rename : null} onRetake={reset} onEdit={editAnswers} />
          )
        ) : (
          <QuizStep
            forName={forName}
            onForName={setForName}
            stepIndex={step}
            answers={answers}
            onSelect={selectAnswer}
            onBack={() => goToStep(step - 1)}
            onNext={next}
            complete={stepComplete(step)}
          />
        )}
      </div>

      <style>{RECOMMENDATION_CSS}</style>
    </div>
  );
}

function Header({ title, subtitle }) {
  return (
    <header style={{ marginBottom: "2rem" }}>
      <p style={eyebrow}>Racket finder</p>
      <h1 style={{ margin: "10px 0 10px", fontSize: "clamp(30px, 5vw, 46px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.01em", lineHeight: 1.02, color: T.ink }}>{title}</h1>
      <p style={{ margin: 0, maxWidth: 620, fontSize: 15, lineHeight: 1.6, color: T.muted }}>{subtitle}</p>
    </header>
  );
}

// ===================================================================
// Quiz
// ===================================================================

function QuizStep({ stepIndex, answers, onSelect, onBack, onNext, complete, forName, onForName }) {
  const stepDef = QUIZ_STEPS[stepIndex];
  const questions = visibleQuestions(stepDef.questions, answers);
  const remaining = questions.filter((q) => !answers[q.key]).length;
  const isLast = stepIndex === QUIZ_STEPS.length - 1;

  return (
    <section>
      {/* Progress: one segment per step */}
      <div style={{ display: "flex", gap: 6 }} aria-hidden="true">
        {QUIZ_STEPS.map((s, i) => (
          <span key={s.id} style={{ flex: 1, height: 4, background: i <= stepIndex ? T.brand : T.line, transition: "background .2s ease" }} />
        ))}
      </div>
      <p style={{ ...eyebrow, color: T.muted, margin: "12px 0 0" }}>
        Step {stepIndex + 1} of {QUIZ_STEPS.length} · {stepDef.title}
      </p>

      {stepIndex === 0 && (
        <div style={{ maxWidth: 360, marginTop: "1.75rem" }}>
          <Field label="Who is this for? (optional)" icon="user" placeholder="e.g. Me, Ali, my daughter" value={forName} maxLength={MAX_REC_NAME} onChange={(e) => onForName(e.target.value)} />
        </div>
      )}

      <div style={{ display: "grid", gap: "2rem", marginTop: "2rem" }}>
        {questions.map((q) => (
          <fieldset key={q.key} className="ui-fade" style={{ border: "none", padding: 0, margin: 0, minWidth: 0 }}>
            <legend style={{ padding: 0, fontSize: 17, fontWeight: 700, color: T.ink }}>{q.label}</legend>
            {q.hint && <p style={{ fontSize: 13, color: T.muted, margin: "4px 0 0" }}>{q.hint}</p>}
            <div className="rc-options" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8, marginTop: 12 }}>
              {q.options.map((opt) => (
                <OptionButton key={opt.value} option={opt} selected={answers[q.key] === opt.value} onClick={() => onSelect(q.key, opt.value)} />
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: "2.5rem", paddingTop: "1.25rem", borderTop: `1px solid ${T.line}` }}>
        {stepIndex > 0 ? (
          <button type="button" className="rc-text-btn" onClick={onBack} style={textButton}>
            <Icon name="arrowLeft" size={16} /> Back
          </button>
        ) : (
          <span />
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {!complete && (
            <span style={{ fontSize: 13, color: T.muted }}>
              {remaining} question{remaining === 1 ? "" : "s"} left
            </span>
          )}
          <Button onClick={onNext} disabled={!complete} iconRight="arrowRight" style={square}>
            {isLast ? "See my match" : "Next"}
          </Button>
        </div>
      </div>
    </section>
  );
}

function OptionButton({ option, selected, onClick }) {
  return (
    <button
      type="button"
      className="rc-option"
      aria-pressed={selected}
      onClick={onClick}
      style={{
        textAlign: "left",
        padding: "13px 15px",
        borderRadius: 2,
        border: `1.5px solid ${selected ? T.brand : T.line}`,
        background: selected ? T.brand : T.surface,
        cursor: "pointer",
        transition: "border-color .15s ease, background .15s ease",
      }}
    >
      <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: selected ? "#fff" : T.ink }}>{option.value}</span>
      <span style={{ display: "block", fontSize: 12, marginTop: 2, lineHeight: 1.4, color: selected ? "rgba(255,255,255,0.72)" : T.muted }}>{option.desc}</span>
    </button>
  );
}

// ===================================================================
// Results
// ===================================================================

// saved: the profile history entry when a saved quiz is opened again (null right after taking the quiz)
function Results({ result, answers, saved, products, name, onRename, onRetake, onEdit }) {
  const { racket } = result;
  const product = products.find((p) => p.sku === racket.sku);
  // every other matching racket in the shop, with the budget / upgrade picks labelled
  const labels = Object.fromEntries(result.alternatives.map((a) => [a.racket.sku, a.label]));
  const others = result.ranked
    .filter((s) => s.racket.sku !== racket.sku)
    .slice(0, 8)
    .map((s) => ({ ...s, label: labels[s.racket.sku] }));
  const firstInStock = others.find((s) => s.racket.inStock);
  const bookingLink = `/booking?${new URLSearchParams({ service: "stringing", string: result.string, tension: result.tensionValue })}`;
  const buyLink = racket.inStock ? `/products/${racket.sku}` : firstInStock && `/products/${firstInStock.racket.sku}`;

  const p = result.profile;
  const racketSpec = [
    ["Balance", p.balanceLabel],
    ["Weight", p.weightLabel],
    ["Shaft", p.flexLabel],
    ["Level", p.level],
    ["Budget", p.budget],
  ].filter(([, v]) => v);
  const stringSpec = [
    ["String", result.string],
    ["Tension", result.tension],
    ["Grip size", result.gripLabel],
  ];

  return (
    <div style={{ display: "grid", gap: "1.5rem" }}>
      {/* Best match */}
      <section className="rc-hero" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 0.9fr)", background: T.night, color: "#fff", overflow: "hidden" }}>
        <div style={{ padding: "2.25rem 2rem", minWidth: 0 }}>
          <p style={{ ...eyebrow, color: "rgba(255,255,255,0.7)" }}>Your best match · {result.match}%</p>
          <h2 style={{ margin: "10px 0 6px", fontSize: "clamp(26px, 3.6vw, 36px)", fontWeight: 800, textTransform: "uppercase", lineHeight: 1.05 }}>{racket.name}</h2>
          <p style={{ margin: 0, fontSize: 14, color: "rgba(255,255,255,0.75)" }}>
            {racket.brand} · <strong style={{ color: "#fff", fontSize: 16 }}>RM {racket.price.toFixed(2)}</strong> · {racket.inStock ? "In stock" : "Stock finished"}
          </p>
          <ul style={{ listStyle: "none", padding: 0, margin: "1.5rem 0 0", display: "grid", gap: 8 }}>
            {result.reasons.map((r) => (
              <li key={r} style={{ display: "flex", gap: 10, fontSize: 14, lineHeight: 1.5, color: "rgba(255,255,255,0.88)" }}>
                <Icon name="check" size={16} strokeWidth={2.5} style={{ flexShrink: 0, marginTop: 2 }} />
                {r}
              </li>
            ))}
          </ul>
          <div className="rc-actions" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: "1.75rem" }}>
            {buyLink && (
              <Link to={buyLink} className="rc-btn-light" style={lightButton}>
                {racket.inStock ? "Buy this racket" : `Buy the ${firstInStock.racket.name}`}
              </Link>
            )}
            <Link to={bookingLink} className="rc-btn-outline" style={outlineButton}>
              Book stringing
            </Link>
          </div>
        </div>
        <div className="rc-hero-photo" style={{ position: "relative", background: T.panel, minHeight: 280 }}>
          {product && (
            <div style={{ position: "absolute", inset: "8%" }}>
              <ProductImage product={product} size="lg" />
            </div>
          )}
        </div>
      </section>

      {!racket.inStock && (
        <Callout tone="warning" icon="alert" title={`The ${racket.name} is out of stock`}>
          Its stock has finished for now.{" "}
          {firstInStock ? (
            <>
              The closest racket we have in stock is the{" "}
              <Link to={`/products/${firstInStock.racket.sku}`} style={{ color: T.brand, fontWeight: 600 }}>
                {firstInStock.racket.name}
              </Link>{" "}
              ({firstInStock.match}% match).
            </>
          ) : (
            "None of the other matching rackets are in stock either. Please check back soon."
          )}
        </Callout>
      )}

      {saved && saved.racket !== racket.name && (
        <Callout tone="info" icon="info" title="Your match has changed">
          On {saved.date} we matched you with the {saved.racket}
          {saved.match != null && ` (${saved.match}%)`}. The shop&apos;s rackets, prices or stock have changed since, so this is your best match today.
        </Callout>
      )}

      {result.overBudget && (
        <Callout tone="warning" icon="alert" title="Slightly above your budget">
          Nothing in your budget matched as well. See the budget pick below for a cheaper option.
        </Callout>
      )}

      {/* Setup: the racket to look for + strings */}
      <section className="rc-specs" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.5rem" }}>
        <SpecList title="The racket you need" rows={racketSpec} />
        <SpecList title="String & grip" rows={stringSpec} note={result.stringReason} />
      </section>

      {others.length > 0 && <ShopRackets title="More rackets for you" items={others} products={products} />}

      {/* Answers, name, retake */}
      <section style={{ borderTop: `1px solid ${T.line}`, paddingTop: "1.25rem", display: "grid", gap: 12 }}>
        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.7, color: T.muted }}>
          <strong style={{ color: T.ink }}>Your answers: </strong>
          {visibleQuestions(ALL_QUESTIONS, answers)
            .map((q) => `${q.short} ${answers[q.key]}`)
            .join(" · ")}
        </p>
        {onRename && <NameEditor name={name} onSave={onRename} />}
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="rc-text-btn" onClick={onEdit} style={textButton}>
            <Icon name="pencil" size={15} /> Edit answers
          </button>
          <button type="button" className="rc-text-btn" onClick={onRetake} style={textButton}>
            <Icon name="refresh" size={15} /> Retake quiz
          </button>
          <span style={{ fontSize: 13, color: T.muted }}>
            {saved ? "Saved in your " : "Saved to your "}
            <Link to="/profile?tab=recommendations" style={{ color: T.brand, fontWeight: 600 }}>
              profile
            </Link>
            .
          </span>
        </div>
      </section>
    </div>
  );
}

function SpecList({ title, rows, note }) {
  return (
    <div style={{ minWidth: 0 }}>
      <h3 style={sectionTitle}>{title}</h3>
      <dl style={{ margin: 0, borderTop: `2px solid ${T.night}` }}>
        {rows.map(([label, value]) => (
          <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "11px 0", borderBottom: `1px solid ${T.line}`, fontSize: 14 }}>
            <dt style={{ color: T.muted }}>{label}</dt>
            <dd style={{ margin: 0, fontWeight: 700, color: T.ink, textAlign: "right" }}>{value}</dd>
          </div>
        ))}
      </dl>
      {note && <p style={{ margin: "10px 0 0", fontSize: 13, lineHeight: 1.55, color: T.muted }}>{note}</p>}
    </div>
  );
}

// "For: Ali · Rename"; saving renames the history entry
function NameEditor({ name, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  if (!editing) {
    return (
      <p className="rc-name" style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: T.muted, flexWrap: "wrap" }}>
        <Icon name="user" size={15} />
        Result for <strong style={{ color: name ? T.ink : T.faint }}>{name || "no name yet"}</strong>
        <button
          type="button"
          className="rc-text-btn"
          onClick={() => {
            setDraft(name);
            setEditing(true);
          }}
          style={{ ...textButton, fontSize: 13 }}
        >
          {name ? "Rename" : "Add a name"}
        </button>
      </p>
    );
  }
  return (
    <form
      className="rc-name"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(draft);
        setEditing(false);
      }}
      style={{ display: "flex", alignItems: "flex-end", gap: 10, flexWrap: "wrap", maxWidth: 520 }}
    >
      <Field label="Who is this result for?" icon="user" value={draft} maxLength={MAX_REC_NAME} autoFocus placeholder="e.g. Me, Ali" onChange={(e) => setDraft(e.target.value)} style={{ flex: "1 1 220px" }} />
      <Button type="submit" size="sm" style={square}>
        Save name
      </Button>
      <button type="button" className="rc-text-btn" onClick={() => setEditing(false)} style={{ ...textButton, fontSize: 13, marginBottom: 8 }}>
        Cancel
      </button>
    </form>
  );
}

// Rackets from the shop for these answers, each with live stock: in stock → opens the product page to buy it;
// out of stock → "Stock finished" (not clickable)
function ShopRackets({ title, items, products }) {
  return (
    <section>
      <h3 style={sectionTitle}>{title}</h3>
      <div className="rc-shop" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 200px), 1fr))", gap: 14 }}>
        {items.map((s) => (
          <ShopRacketCard key={s.racket.sku} item={s} product={products.find((p) => p.sku === s.racket.sku)} />
        ))}
      </div>
    </section>
  );
}

function ShopRacketCard({ item, product }) {
  const { racket } = item;
  const body = (
    <>
      <div className="rc-shop-photo" style={{ position: "relative", aspectRatio: "1", background: T.panel, opacity: racket.inStock ? 1 : 0.5 }}>
        {product ? <ProductImage product={product} size="md" /> : null}
        {item.label && <span style={{ position: "absolute", top: 8, left: 8, padding: "3px 8px", background: T.night, color: "#fff", fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>{item.label}</span>}
      </div>
      <div style={{ padding: "10px 2px 0" }}>
        <p style={{ margin: 0, fontSize: 12, color: T.muted }}>
          {racket.brand}
          {item.match != null && ` · ${item.match}% match`}
        </p>
        <p style={{ margin: "3px 0 4px", fontSize: 14, fontWeight: 700, color: racket.inStock ? T.ink : T.muted, lineHeight: 1.3 }}>{racket.name}</p>
        <p style={{ margin: 0, fontSize: 14, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ color: racket.inStock ? T.ink : T.muted }}>RM {racket.price.toFixed(2)}</strong>
          {!racket.inStock && <span style={{ fontSize: 12, fontWeight: 600, color: T.danger }}>Stock finished</span>}
        </p>
      </div>
    </>
  );
  const style = { display: "block", textDecoration: "none", color: "inherit" };
  return racket.inStock ? (
    <Link to={`/products/${racket.sku}`} className="rc-shop-card" style={style} aria-label={`${racket.name}, RM ${racket.price.toFixed(2)}, in stock. Open to buy.`}>
      {body}
    </Link>
  ) : (
    <div className="rc-shop-card rc-shop-out" style={style} aria-label={`${racket.name}: stock finished`}>
      {body}
    </div>
  );
}

// An older saved result (no answers kept): its saved match, the racket profile we know (balance + level) and
// the shop's rackets with that balance, with live stock
function LegacyResult({ entry, products, status, onRetake }) {
  const profile = { ...profileFromBalanceLabel(entry.balance), level: entry.skill };
  const items = status === "live" ? racketsForBalance(products, profile.balance).slice(0, 8) : [];
  const rows = [
    ["Racket", entry.racket],
    ["Balance", profile.balanceLabel],
    ["Tension", entry.tension],
    ["Level", entry.skill],
    entry.match != null && ["Match", `${entry.match}%`],
  ].filter((r) => r && r[1]);
  return (
    <div style={{ display: "grid", gap: "1.75rem" }}>
      <div style={{ maxWidth: 520 }}>
        <SpecList title={`Matched on ${entry.date}`} rows={rows} note="This older result only kept its summary. Take the quiz again for the full setup." />
        <div style={{ marginTop: "1rem" }}>
          <Button icon="refresh" onClick={onRetake} style={square}>
            Take the quiz again
          </Button>
        </div>
      </div>
      {status === "loading" && <p style={{ color: T.muted }}>Checking the shop…</p>}
      {items.length > 0 && <ShopRackets title={`${profile.balanceLabel} rackets in our shop`} items={items} products={products} />}
    </div>
  );
}

// ===================================================================
// Page styles
// ===================================================================

const pageWrap = { maxWidth: 960, margin: "0 auto", padding: "2.5rem 1.5rem 3.5rem" };

const eyebrow = { margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", color: T.brand };

const sectionTitle = { margin: "0 0 12px", fontSize: 15, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", color: T.ink };

const square = { borderRadius: 2, fontSize: 12.5, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" };

const textButton = { display: "inline-flex", alignItems: "center", gap: 6, padding: 0, border: "none", background: "none", color: T.brand, fontSize: 14, fontWeight: 700, cursor: "pointer" };

const heroButton = { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44, padding: "0 20px", borderRadius: 2, fontSize: 12.5, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", textDecoration: "none" };
const lightButton = { ...heroButton, background: "#fff", color: T.night, border: "1.5px solid #fff" };
const outlineButton = { ...heroButton, background: "transparent", color: "#fff", border: "1.5px solid rgba(255,255,255,0.6)" };

// Hover states and responsive rules (inline styles can't express these)
const RECOMMENDATION_CSS = `
  .rc-option[aria-pressed="false"]:hover { border-color: ${T.brand} !important; }
  .rc-option:focus-visible, .rc-shop-card:focus-visible { outline: 3px solid ${T.brandRing}; outline-offset: 2px; }
  .rc-text-btn:hover { color: ${T.ink} !important; text-decoration: underline; }
  .rc-btn-light:hover { background: ${T.panel} !important; }
  .rc-btn-outline:hover { border-color: #fff !important; background: rgba(255,255,255,0.08) !important; }
  .rc-hero-photo img, .rc-shop-photo img { mix-blend-mode: multiply; object-fit: contain !important; }
  a.rc-shop-card:hover p:nth-of-type(2) { text-decoration: underline; }
  .rc-shop-photo { transition: opacity .15s ease; }
  a.rc-shop-card:hover .rc-shop-photo { opacity: 0.88 !important; }
  .rc-shop-out { cursor: not-allowed; }
  @media (max-width: 760px) {
    .rc-hero { grid-template-columns: 1fr !important; }
    .rc-hero-photo { order: -1; min-height: 220px !important; }
    .rc-specs { grid-template-columns: 1fr !important; }
  }
  @media (max-width: 520px) {
    .rc-options { grid-template-columns: 1fr !important; }
    .rc-hero > div:first-child { padding: 1.75rem 1.25rem !important; }
    .rc-actions > * { flex: 1 1 100%; }
    .rc-shop { grid-template-columns: 1fr 1fr !important; gap: 12px !important; }
  }
`;
