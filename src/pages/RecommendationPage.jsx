import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, IconBadge, PageHeader, Stepper } from "../components/ui";
import { useCatalog } from "../data/CatalogContext";
import {
  ALL_QUESTIONS,
  EMPTY_ANSWERS,
  QUIZ_STEPS,
  getRecommendation,
  isVisible,
  saveRecommendation,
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
  const [answers, setAnswers] = useState(() => saved?.answers ?? EMPTY_ANSWERS);
  // 0..2 = quiz steps, 3 = results
  const [step, setStep] = useState(() => (saved ? RESULT_STEP : 0));
  const [result, setResult] = useState(null);
  const [noRackets, setNoRackets] = useState(false);
  const { products, status } = useCatalog();
  // A saved quiz is matched against the shop as it is now (prices, stock and new rackets may have changed)
  const savedResult = useMemo(() => (saved && status === "live" ? getRecommendation(saved.answers, products) : null), [saved, status, products]);
  const shown = saved ? savedResult : result;
  const missingSaved = searchParams.get("saved") && !saved;

  // Leaving a saved result (edit or retake) turns the page back into a normal quiz
  function leaveSaved() {
    if (!saved && !searchParams.has("saved")) return;
    setSaved(null);
    setSearchParams({}, { replace: true });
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
    saveRecommendation(rec, answers);
    setResult(rec);
    goToStep(RESULT_STEP);
  }

  function reset() {
    leaveSaved();
    setAnswers(EMPTY_ANSWERS);
    setResult(null);
    goToStep(0);
  }

  function editAnswers() {
    leaveSaved();
    goToStep(0);
  }

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1.5rem 3rem" }}>
      <PageHeader
        eyebrow="Racket finder"
        title={step === RESULT_STEP ? "Your racket match" : "Find your perfect racket"}
        subtitle={
          step === RESULT_STEP
            ? saved
              ? `Your answers from ${saved.entry.date}, matched with what the shop has today.`
              : "Based on your answers, here's the setup we recommend."
            : "Answer a few questions about your game — we'll match you with a racket, string and tension."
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
          shown && <Results result={shown} answers={answers} saved={saved?.entry} onRetake={reset} onEdit={editAnswers} />
        ) : (
          <div className="rc-grid" style={twoColumnGrid}>
            <QuizStep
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

function QuizStep({ stepIndex, answers, onSelect, onBack, onNext, complete }) {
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
function Results({ result, answers, saved, onRetake, onEdit }) {
  const { racket } = result;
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
              {racket.inStock ? "In stock" : "Out of stock"}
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
        <Button to={shopLink} size="lg" variant="secondary" icon="bag">
          View in shop
        </Button>
        <Button size="lg" variant="secondary" icon="refresh" onClick={onRetake}>
          Retake quiz
        </Button>
      </div>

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

      {/* Alternatives */}
      {result.alternatives.length > 0 && (
        <section style={{ ...cardStyle, padding: "1.5rem" }}>
          <h3 style={sectionTitle}>Also consider</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
            {result.alternatives.map((alt) => (
              <AlternativeCard key={alt.racket.name} alt={alt} />
            ))}
          </div>
        </section>
      )}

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

function AlternativeCard({ alt }) {
  const { racket } = alt;
  return (
    <div style={{ border: `1px solid ${T.line}`, borderRadius: 14, padding: "1.1rem", display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <Badge tone={alt.label === "Budget pick" ? "success" : alt.label === "Upgrade pick" ? "brand" : "neutral"}>{alt.label}</Badge>
        <span style={{ fontSize: 13, fontWeight: 700, color: T.brand }}>{alt.match}% match</span>
      </div>
      <div>
        <p style={{ margin: 0, fontSize: 16, fontWeight: 700, color: T.ink }}>{racket.name}</p>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: T.muted }}>
          {racket.brand} · {alt.racket.weight} · RM {racket.price.toFixed(2)}
        </p>
      </div>
      {alt.reasons[0] && (
        <p style={{ display: "flex", gap: 6, alignItems: "flex-start", margin: 0, fontSize: 13, color: T.text }}>
          <Icon name="check" size={15} style={{ color: T.success, marginTop: 2 }} />
          {alt.reasons[0]}
        </p>
      )}
      <div style={{ marginTop: "auto" }}>
        <Button to={`/products/${racket.sku}`} variant="secondary" size="sm" iconRight="arrowRight">
          View in shop
        </Button>
      </div>
    </div>
  );
}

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
