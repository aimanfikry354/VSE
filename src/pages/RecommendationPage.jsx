import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, Field, IconBadge, PageHeader, Stepper } from "../components/ui";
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

const STEP_LABELS = [...QUIZ_STEPS.map((s) => s.title), "Your match"];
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

  const allVisible = visibleQuestions(ALL_QUESTIONS, answers);
  const answeredCount = allVisible.filter((q) => answers[q.key]).length;
  const progress = Math.round((answeredCount / allVisible.length) * 100);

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
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1.5rem 3rem" }}>
        <PageHeader eyebrow="Racket finder" title={legacy.name ? `${legacy.name}'s racket match` : "Your racket match"} subtitle={`Saved on ${legacy.date}. This older result kept its summary but not the answers.`} />
        <LegacyResult entry={legacy} products={products} status={status} onRetake={reset} />
        <style>{RECOMMENDATION_CSS}</style>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1.5rem 3rem" }}>
      <PageHeader
        eyebrow="Racket finder"
        title={step === RESULT_STEP ? (forName ? `${forName}'s racket match` : "Your racket match") : "Find your perfect racket"}
        subtitle={
          step === RESULT_STEP
            ? saved
              ? `Your answers from ${saved.entry.date}, matched with what the shop has today.`
              : "Based on your answers, here's the setup we recommend."
            : "Our recommendations draw on guidance from professional players and the experience of our in-store specialists. Answer a few questions about your game, and we will match you with the right racket, string and tension."
        }
      />

      <div style={{ ...cardStyle, padding: "1rem 1.25rem", marginBottom: "1.5rem" }}>
        <Stepper steps={STEP_LABELS} current={step} />
      </div>

      {missingSaved && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="warning" icon="alert" title="That saved result can't be opened">
            It was saved before answers were kept, or on another device. Take the quiz again to get a fresh match.
          </Callout>
        </div>
      )}

      {saved && step === RESULT_STEP && status === "loading" && <p style={{ color: T.muted }}>Matching your answers with the shop…</p>}

      {(noRackets || (saved && status === "live" && !savedResult)) && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="warning" icon="alert" title="No rackets to recommend yet">
            The shop doesn't have any badminton rackets with recommendation details yet. Please check back soon.
          </Callout>
        </div>
      )}

      <div key={step} className="ui-fade">
        {step === RESULT_STEP ? (
          shown && (
            <Results
              result={shown}
              answers={answers}
              saved={saved?.entry}
              products={products}
              name={forName}
              onRename={entryId ? rename : null}
              onRetake={reset}
              onEdit={editAnswers}
            />
          )
        ) : (
          <div className="rc-grid" style={twoColumnGrid}>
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
            <AnswersPanel
              answers={answers}
              progress={progress}
              answeredCount={answeredCount}
              total={allVisible.length}
              currentStep={step}
              onJump={goToStep}
            />
          </div>
        )}
      </div>

      <style>{RECOMMENDATION_CSS}</style>
    </div>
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
    <section style={{ ...cardStyle, padding: "1.75rem", minWidth: 0 }}>
      <p style={{ ...eyebrowStyle, color: T.brand }}>
        Step {stepIndex + 1} of {QUIZ_STEPS.length}
      </p>
      <h2 style={{ fontSize: 22, fontWeight: 700, color: T.ink, margin: "6px 0 4px", letterSpacing: "-0.01em" }}>
        {stepDef.title}
      </h2>
      <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.75rem" }}>{stepDef.subtitle}</p>

      {stepIndex === 0 && (
        <div style={{ maxWidth: 360, marginBottom: "1.75rem" }}>
          <Field
            label="Who is this for? (optional)"
            icon="user"
            placeholder="e.g. Me, Ali, my daughter"
            value={forName}
            maxLength={MAX_REC_NAME}
            onChange={(e) => onForName(e.target.value)}
            hint="Taking the quiz for someone else? Name it so you can find it later in your profile."
          />
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
        {questions.map((q, i) => (
          <fieldset key={q.key} className="ui-fade" style={{ border: "none", padding: 0, margin: 0 }}>
            <legend style={{ display: "flex", alignItems: "center", gap: 10, padding: 0, marginBottom: q.hint ? 4 : 12 }}>
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: "50%",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  background: answers[q.key] ? T.brand : T.brandSoft,
                  color: answers[q.key] ? "#fff" : T.brand,
                  transition: "background .15s ease",
                }}
              >
                {answers[q.key] ? <Icon name="check" size={13} strokeWidth={3} /> : i + 1}
              </span>
              <span style={{ fontSize: 16, fontWeight: 600, color: T.ink }}>{q.label}</span>
            </legend>
            {q.hint && <p style={{ fontSize: 13, color: T.muted, margin: "0 0 12px 34px" }}>{q.hint}</p>}

            <div
              className="rc-options"
              style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, paddingLeft: 34 }}
            >
              {q.options.map((opt) => (
                <OptionCard
                  key={opt.value}
                  option={opt}
                  selected={answers[q.key] === opt.value}
                  onClick={() => onSelect(q.key, opt.value)}
                />
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      {/* Navigation */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          marginTop: "2rem",
          paddingTop: "1.25rem",
          borderTop: `1px solid ${T.line}`,
        }}
      >
        {stepIndex > 0 ? (
          <Button variant="secondary" icon="arrowLeft" onClick={onBack}>
            Back
          </Button>
        ) : (
          <span />
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {!complete && (
            <span style={{ fontSize: 13, color: T.muted }}>
              {remaining} question{remaining === 1 ? "" : "s"} left in this step
            </span>
          )}
          <Button
            onClick={onNext}
            disabled={!complete}
            icon={isLast ? "sparkles" : undefined}
            iconRight={isLast ? undefined : "arrowRight"}
          >
            {isLast ? "See my match" : "Next step"}
          </Button>
        </div>
      </div>
    </section>
  );
}

function OptionCard({ option, selected, onClick }) {
  return (
    <button
      type="button"
      className="rc-option"
      aria-pressed={selected}
      onClick={onClick}
      style={{
        position: "relative",
        textAlign: "left",
        padding: "12px 14px",
        paddingRight: 34,
        borderRadius: 12,
        border: `1.5px solid ${selected ? T.brand : T.line}`,
        background: selected ? T.brandSoft : T.surface,
        boxShadow: selected ? `0 0 0 3px ${T.brandRing}` : "none",
        cursor: "pointer",
        transition: "border-color .15s ease, background .15s ease, box-shadow .15s ease",
      }}
    >
      <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: T.ink }}>{option.value}</span>
      <span style={{ display: "block", fontSize: 12, color: T.muted, marginTop: 2, lineHeight: 1.4 }}>{option.desc}</span>
      <span
        style={{
          position: "absolute",
          top: 12,
          right: 12,
          width: 18,
          height: 18,
          borderRadius: "50%",
          border: `1.5px solid ${selected ? T.brand : T.lineStrong}`,
          background: selected ? T.brand : T.surface,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selected && <Icon name="check" size={11} strokeWidth={3} />}
      </span>
    </button>
  );
}

function AnswersPanel({ answers, progress, answeredCount, total, currentStep, onJump }) {
  return (
    <aside className="rc-panel" style={{ ...cardStyle, padding: 0, overflow: "hidden", position: "sticky", top: 84 }}>
      <div style={{ padding: "1.1rem 1.25rem", background: T.subtle, borderBottom: `1px solid ${T.line}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <p style={eyebrowStyle}>Your answers</p>
          <span style={{ fontSize: 13, fontWeight: 700, color: T.brand }}>{progress}%</span>
        </div>
        <div style={{ height: 6, background: T.line, borderRadius: 99, overflow: "hidden", marginTop: 10 }}>
          <div style={{ height: "100%", width: `${progress}%`, background: T.brand, borderRadius: 99, transition: "width .3s ease" }} />
        </div>
        <p style={{ fontSize: 12, color: T.muted, margin: "8px 0 0" }}>
          {answeredCount} of {total} answered
        </p>
      </div>

      <div style={{ padding: "0.5rem 1.25rem 1rem" }}>
        {QUIZ_STEPS.map((s, i) => (
          <div key={s.id} style={{ padding: "0.75rem 0", borderBottom: i < QUIZ_STEPS.length - 1 ? `1px solid ${T.line}` : "none" }}>
            <button
              type="button"
              onClick={() => onJump(i)}
              className="rc-jump"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                background: "none",
                border: "none",
                padding: 0,
                marginBottom: 6,
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 600,
                color: i === currentStep ? T.brand : T.ink,
              }}
            >
              {s.title}
              {i !== currentStep && <span style={{ fontSize: 12, fontWeight: 500, color: T.muted }}>Edit</span>}
            </button>
            {visibleQuestions(s.questions, answers).map((q) => (
              <div key={q.key} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "3px 0", fontSize: 13 }}>
                <span style={{ color: T.muted }}>{q.short}</span>
                <span style={{ color: answers[q.key] ? T.ink : T.faint, fontWeight: 500, textAlign: "right" }}>
                  {answers[q.key] || "—"}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </aside>
  );
}

// ===================================================================
// Results
// ===================================================================

// saved: the profile history entry when a saved quiz is opened again (null right after taking the quiz)
function Results({ result, answers, saved, products, name, onRename, onRetake, onEdit }) {
  const { racket } = result;
  // every other matching racket in the shop, with the budget / upgrade picks labelled
  const labels = Object.fromEntries(result.alternatives.map((a) => [a.racket.sku, a.label]));
  const others = result.ranked.filter((s) => s.racket.sku !== racket.sku).slice(0, 8).map((s) => ({ ...s, label: labels[s.racket.sku] }));
  const firstInStock = others.find((s) => s.racket.inStock);
  const bookingLink = `/booking?${new URLSearchParams({ service: "stringing", string: result.string, tension: result.tensionValue })}`;
  const shopLink = `/products/${racket.sku}`;

  const setup = [
    { icon: "scale", label: "Balance", value: result.balance, sub: "Where the weight sits" },
    { icon: "racket", label: "Weight", value: result.weight, sub: "Racket frame weight" },
    { icon: "refresh", label: "Shaft", value: result.flex, sub: `For a ${answers.swing.toLowerCase()} swing` },
    { icon: "target", label: "String tension", value: result.tension, sub: "Booking uses the lower value" },
    { icon: "string", label: "String", value: result.string, sub: `Focus: ${answers.stringPriority.toLowerCase()}` },
    { icon: "hand", label: "Grip size", value: result.gripLabel, sub: "Ask us to add an overgrip" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* Best match hero */}
      <section
        className="rc-hero"
        style={{
          borderRadius: 20,
          padding: "2rem",
          color: "#fff",
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) auto",
          gap: "2rem",
          alignItems: "center",
          background: `radial-gradient(600px 260px at 100% 0%, rgba(255,255,255,0.12) 0%, transparent 70%), linear-gradient(135deg, ${T.brand} 0%, ${T.ink} 100%)`,
          boxShadow: "0 20px 48px rgba(15, 23, 42, 0.18)",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "rgba(255,255,255,0.75)" }}>
            <Icon name="sparkles" size={15} /> Your best match
          </span>
          <h2 style={{ fontSize: "clamp(26px, 4vw, 36px)", fontWeight: 800, letterSpacing: "-0.02em", margin: "8px 0 6px" }}>
            {racket.name}
          </h2>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 14, color: "rgba(255,255,255,0.8)" }}>
            <span>{racket.brand}</span>
            <span>·</span>
            <strong style={{ color: "#fff", fontSize: 16 }}>RM {racket.price.toFixed(2)}</strong>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: "3px 10px",
                borderRadius: 999,
                background: racket.inStock ? "rgba(34, 197, 94, 0.2)" : "rgba(255,255,255,0.14)",
                color: racket.inStock ? "#BBF7D0" : "#fff",
              }}
            >
              {racket.inStock ? "In stock" : "Stock finished"}
            </span>
          </div>

          <ul style={{ listStyle: "none", padding: 0, margin: "1.25rem 0 0", display: "grid", gap: 8 }}>
            {result.reasons.map((r) => (
              <li key={r} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 14, lineHeight: 1.5 }}>
                <span
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: "rgba(255,255,255,0.16)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    marginTop: 1,
                  }}
                >
                  <Icon name="check" size={12} strokeWidth={3} />
                </span>
                {r}
              </li>
            ))}
          </ul>
        </div>

        <div className="rc-hero-side" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "1.25rem" }}>
          <MatchRing value={result.match} />
          <div style={{ display: "grid", gap: 8, width: 190 }}>
            <StrengthBar label="Power" value={racket.strengths.power} />
            <StrengthBar label="Control" value={racket.strengths.control} />
            <StrengthBar label="Speed" value={racket.strengths.speed} />
          </div>
        </div>
      </section>

      {onRename && <NameEditor name={name} onSave={onRename} />}

      {!racket.inStock && (
        <Callout tone="warning" icon="alert" title={`The ${racket.name} is out of stock`}>
          Its stock has finished for now.{" "}
          {firstInStock ? (
            <>
              The closest racket we have in stock is the{" "}
              <Link to={`/products/${firstInStock.racket.sku}`} style={{ color: T.brand, fontWeight: 600 }}>
                {firstInStock.racket.name}
              </Link>{" "}
              ({firstInStock.match}% match). See all the rackets for you below.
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
          Nothing in your budget matched as well. Check the budget pick below for a cheaper option.
        </Callout>
      )}

      {/* Actions */}
      <div className="rc-actions" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Button to={bookingLink} size="lg" iconRight="arrowRight">
          Book stringing with this setup
        </Button>
        {racket.inStock ? (
          <Button to={shopLink} size="lg" variant="secondary" icon="bag">
            Buy this racket
          </Button>
        ) : (
          firstInStock && (
            <Button to={`/products/${firstInStock.racket.sku}`} size="lg" variant="secondary" icon="bag">
              Buy the {firstInStock.racket.name}
            </Button>
          )
        )}
        <Button size="lg" variant="secondary" icon="refresh" onClick={onRetake}>
          Retake quiz
        </Button>
      </div>

      <RacketProfile profile={result.profile} />

      {/* Full setup */}
      <section style={{ ...cardStyle, padding: "1.5rem" }}>
        <h3 style={sectionTitle}>Your full setup</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
          {setup.map((s) => (
            <div key={s.label} style={{ display: "flex", gap: 12, padding: "0.9rem", borderRadius: 12, background: T.subtle, border: `1px solid ${T.line}` }}>
              <IconBadge icon={s.icon} size={36} />
              <div style={{ minWidth: 0 }}>
                <p style={eyebrowStyle}>{s.label}</p>
                <p style={{ margin: "3px 0 2px", fontSize: 15, fontWeight: 700, color: T.ink }}>{s.value}</p>
                <p style={{ margin: 0, fontSize: 12, color: T.muted }}>{s.sub}</p>
              </div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: "1rem" }}>
          <Callout icon="string" title={`Why ${result.string}?`}>
            {result.stringReason}
          </Callout>
        </div>
      </section>

      {/* Every other matching racket in the shop, with live stock */}
      {others.length > 0 && <ShopRackets title="More rackets for you in our shop" items={others} products={products} />}

      {/* Answer summary */}
      <section style={{ ...cardStyle, padding: "1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: "1rem", flexWrap: "wrap" }}>
          <h3 style={{ ...sectionTitle, margin: 0 }}>Based on your answers</h3>
          <Button variant="ghost" size="sm" icon="arrowLeft" onClick={onEdit}>
            Edit answers
          </Button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {visibleQuestions(ALL_QUESTIONS, answers).map((q) => (
            <span
              key={q.key}
              style={{ fontSize: 13, padding: "5px 12px", borderRadius: 999, background: T.subtle, border: `1px solid ${T.line}`, color: T.text }}
            >
              <span style={{ color: T.muted }}>{q.short}:</span> <strong style={{ fontWeight: 600 }}>{answers[q.key]}</strong>
            </span>
          ))}
        </div>
        <p style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: T.muted, margin: "1rem 0 0", flexWrap: "wrap" }}>
          <Icon name={saved ? "calendar" : "check"} size={15} style={{ color: saved ? T.muted : T.success }} />
          {saved ? `Your answers from ${saved.date}, in your ` : "Saved to your "}
          <Link to="/profile?tab=recommendations" style={{ color: T.brand, fontWeight: 600 }}>
            profile
          </Link>{" "}
          recommendation history.
        </p>
      </section>
    </div>
  );
}

// "Result for: Ali" with an Edit button; saving renames the history entry
function NameEditor({ name, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  if (!editing) {
    return (
      <div className="rc-name" style={{ ...cardStyle, padding: "0.85rem 1.1rem", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <Icon name="user" size={18} style={{ color: T.brand }} />
        <span style={{ fontSize: 14, color: T.muted }}>Result for</span>
        <strong style={{ fontSize: 15, color: name ? T.ink : T.faint }}>{name || "No name yet"}</strong>
        <Button
          variant="ghost"
          size="sm"
          icon="pencil"
          onClick={() => {
            setDraft(name);
            setEditing(true);
          }}
          style={{ marginLeft: "auto" }}
        >
          {name ? "Rename" : "Add a name"}
        </Button>
      </div>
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
      style={{ ...cardStyle, padding: "0.85rem 1.1rem", display: "flex", alignItems: "flex-end", gap: 10, flexWrap: "wrap" }}
    >
      <Field label="Who is this result for?" icon="user" value={draft} maxLength={MAX_REC_NAME} autoFocus placeholder="e.g. Me, Ali" onChange={(e) => setDraft(e.target.value)} style={{ flex: "1 1 220px" }} />
      <Button type="submit" size="sm">
        Save name
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
        Cancel
      </Button>
    </form>
  );
}

// The kind of racket the answers call for (what to look for, in this shop or anywhere)
function RacketProfile({ profile, note }) {
  const items = [
    profile.balanceLabel && { icon: "scale", label: "Balance", value: profile.balanceLabel },
    profile.weightLabel && { icon: "racket", label: "Weight", value: profile.weightLabel },
    profile.flexLabel && { icon: "refresh", label: "Shaft", value: profile.flexLabel },
    profile.level && { icon: "target", label: "Level", value: profile.level },
    profile.budget && { icon: "tag", label: "Budget", value: profile.budget },
  ].filter(Boolean);
  return (
    <section className="rc-profile" style={{ ...cardStyle, padding: "1.5rem" }}>
      <h3 style={{ ...sectionTitle, marginBottom: 4 }}>The racket you need</h3>
      <p style={{ margin: "0 0 1rem", fontSize: 13, color: T.muted }}>{note || "What to look for in a racket, based on your answers."}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        {items.map((s) => (
          <div key={s.label} style={{ display: "flex", gap: 10, alignItems: "center", padding: "0.75rem", borderRadius: 12, background: T.brandSoft, border: `1px solid ${T.line}` }}>
            <IconBadge icon={s.icon} size={32} />
            <div style={{ minWidth: 0 }}>
              <p style={eyebrowStyle}>{s.label}</p>
              <p style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 700, color: T.ink }}>{s.value}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// Rackets from the shop for these answers, each with live stock: in stock → a card that opens the product page to
// buy it; out of stock → "Stock finished" (not clickable)
function ShopRackets({ title, items, products }) {
  const inStock = items.filter((s) => s.racket.inStock).length;
  return (
    <section style={{ ...cardStyle, padding: "1.5rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: "1rem" }}>
        <h3 style={{ ...sectionTitle, margin: 0 }}>{title}</h3>
        <span style={{ fontSize: 13, color: T.muted }}>
          {inStock} of {items.length} in stock · tap one to buy it
        </span>
      </div>
      <div className="rc-shop" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: 12 }}>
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
      <div style={{ width: 64, height: 64, borderRadius: 12, overflow: "hidden", flexShrink: 0, background: T.subtle, border: `1px solid ${T.line}`, opacity: racket.inStock ? 1 : 0.55 }}>
        {product ? <ProductImage product={product} size="sm" /> : <Icon name="racket" size={24} />}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 2 }}>
          {item.label && <Badge tone={item.label === "Budget pick" ? "success" : item.label === "Upgrade pick" ? "brand" : "neutral"}>{item.label}</Badge>}
          {item.match != null && <span style={{ fontSize: 12, fontWeight: 700, color: T.brand }}>{item.match}% match</span>}
        </div>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: racket.inStock ? T.ink : T.muted }}>{racket.name}</p>
        <p style={{ margin: "1px 0 0", fontSize: 12, color: T.muted }}>
          {racket.brand} · {racket.weight} · {BALANCE_SHORT[racket.balance]}
        </p>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
          <strong style={{ fontSize: 14, color: racket.inStock ? T.ink : T.muted, whiteSpace: "nowrap" }}>RM {racket.price.toFixed(2)}</strong>
          {racket.inStock ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 12, fontWeight: 600, color: T.success, whiteSpace: "nowrap" }}>
              In stock · Buy <Icon name="arrowRight" size={13} />
            </span>
          ) : (
            <span style={{ fontSize: 12, fontWeight: 600, color: T.danger }}>Stock finished</span>
          )}
        </div>
      </div>
    </>
  );
  const style = { display: "flex", gap: 12, alignItems: "center", padding: "0.85rem", borderRadius: 14, border: `1px solid ${T.line}`, textDecoration: "none", color: "inherit", background: racket.inStock ? T.surface : T.subtle };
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

// An older saved result (no answers kept): its saved match, the racket profile we know (balance + tension) and
// the shop's rackets with that balance, with live stock
function LegacyResult({ entry, products, status, onRetake }) {
  const profile = { ...profileFromBalanceLabel(entry.balance), level: entry.skill };
  const items = status === "live" ? racketsForBalance(products, profile.balance).slice(0, 8) : [];
  const saved = products.find((p) => (entry.sku ? p.sku === entry.sku : p.name === entry.racket));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      <section style={{ ...cardStyle, padding: "1.5rem", display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ width: 80, height: 80, borderRadius: 14, overflow: "hidden", background: T.subtle, border: `1px solid ${T.line}`, flexShrink: 0 }}>
          {saved ? <ProductImage product={saved} size="sm" /> : <Icon name="racket" size={28} />}
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <p style={{ ...eyebrowStyle, color: T.brand }}>Matched on {entry.date}</p>
          <h2 style={{ margin: "4px 0", fontSize: 22, fontWeight: 800, color: T.ink }}>{entry.racket}</h2>
          <p style={{ margin: 0, fontSize: 14, color: T.muted }}>
            {[entry.skill, entry.style, entry.freq && `plays ${entry.freq.toLowerCase()}`].filter(Boolean).join(" · ")}
          </p>
          <p style={{ margin: "6px 0 0", fontSize: 14, color: T.text }}>
            {entry.balance} · {entry.tension}
            {entry.match != null && <strong style={{ color: T.brand }}> · {entry.match}% match</strong>}
          </p>
        </div>
        <Button icon="refresh" onClick={onRetake}>
          Take the quiz again
        </Button>
      </section>
      <RacketProfile profile={{ ...profile, flexLabel: null, weightLabel: null }} note="This older result only kept its balance, tension and level. Take the quiz again for the full setup." />
      {status === "loading" && <p style={{ color: T.muted }}>Checking the shop…</p>}
      {items.length > 0 && <ShopRackets title={`${profile.balanceLabel} rackets in our shop`} items={items} products={products} />}
    </div>
  );
}

const BALANCE_SHORT = { heavy: "Head-heavy", even: "Even", light: "Head-light" };

// Circular progress ring showing the match percentage
function MatchRing({ value }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: 120, height: 120 }}>
      <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="10" />
        <circle
          className="rc-ring"
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="#fff"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          transform="rotate(-90 60 60)"
          style={{ "--rc-ring-from": c }}
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: 28, fontWeight: 800, lineHeight: 1 }}>{value}%</span>
        <span style={{ fontSize: 12, color: "rgba(255,255,255,0.75)", marginTop: 4 }}>match</span>
      </div>
    </div>
  );
}

function StrengthBar({ label, value }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12 }}>
      <span style={{ width: 52, color: "rgba(255,255,255,0.8)" }}>{label}</span>
      <div style={{ display: "flex", gap: 3, flex: 1 }} aria-label={`${label} ${value} out of 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} style={{ flex: 1, height: 6, borderRadius: 3, background: n <= value ? "#fff" : "rgba(255,255,255,0.18)" }} />
        ))}
      </div>
    </div>
  );
}

// ===================================================================
// Page styles
// ===================================================================

const twoColumnGrid = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(260px, 300px)",
  gap: "1.5rem",
  alignItems: "start",
};

const sectionTitle = {
  fontSize: 17,
  fontWeight: 700,
  color: T.ink,
  margin: "0 0 1rem",
};

// Hover states, ring animation and responsive rules (inline styles can't express these)
const RECOMMENDATION_CSS = `
  .rc-option[aria-pressed="false"]:hover { border-color: ${T.lineStrong} !important; background: ${T.subtle} !important; }
  .rc-jump:hover { color: ${T.brand} !important; }
  .rc-shop-card { transition: border-color .15s ease, box-shadow .15s ease, transform .15s ease; }
  a.rc-shop-card:hover { border-color: ${T.brand} !important; box-shadow: 0 6px 18px rgba(15, 23, 42, 0.08); }
  a.rc-shop-card:focus-visible { outline: 3px solid ${T.brandRing}; outline-offset: 2px; }
  .rc-shop-out { cursor: not-allowed; }
  @media (prefers-reduced-motion: no-preference) { a.rc-shop-card:hover { transform: translateY(-1px); } }
  .rc-ring { animation: rc-ring 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
  @keyframes rc-ring { from { stroke-dashoffset: var(--rc-ring-from); } }

  @media (max-width: 860px) {
    .rc-grid { grid-template-columns: 1fr !important; }
    .rc-panel { position: static !important; }
    .rc-hero { grid-template-columns: 1fr !important; }
    .rc-hero-side { flex-direction: row !important; flex-wrap: wrap; justify-content: flex-start; }
  }
  @media (max-width: 560px) {
    .rc-options { padding-left: 0 !important; }
    .rc-actions > * { flex: 1 1 100%; }
    .rc-hero { padding: 1.5rem !important; }
  }
`;
