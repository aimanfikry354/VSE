// Book a stringing or repair job. Saved to MySQL through POST /api/bookings (with photos); the slot
// times come from BOOKING_SLOTS and full ones (SLOT_CAPACITY jobs) are read from the API. Payment is made
// at the counter on collection. Staff then move the job along in Admin → Service bookings and the customer
// follows it in My Profile → History (and gets notifications).
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import { BOOKING_SLOTS, SERVICES, SLOT_CAPACITY } from "../constants";
import { T, cardStyle, eyebrowStyle, primaryButton, secondaryButton } from "../theme";
import Icon from "../components/Icon";
import { Callout, Chip, Field, IconBadge, Stepper } from "../components/ui";

// Choices kept while the customer signs in (photos can't be kept and are added again)
const DRAFT_KEY = "vse_booking_draft";

function loadDraft() {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
    sessionStorage.removeItem(DRAFT_KEY);
    return d && SERVICES.some((s) => s.id === d.serviceId) ? d : null;
  } catch {
    return null;
  }
}

const MAX_PHOTOS = 3;
const MAX_PHOTO_MB = 5;

const REPAIR_ISSUES = {
  racketRepair: [
    "Cracked frame",
    "Broken grommet / eyelet",
    "Shaft or handle damage",
    "Grip replacement",
    "Other (describe below)",
  ],
  shoesRepair: [
    "Sole detached / peeling",
    "Sole replacement",
    "Torn stitching",
    "Insole replacement",
    "Other (describe below)",
  ],
  tennisRepair: [
    "Cracked frame",
    "Broken grommet",
    "Handle / grip replacement",
    "Frame re-paint / touch up",
    "Other (describe below)",
  ],
};

const PHOTO_HINTS = {
  racketRepair: "Show the whole racket and a close-up of the damaged area.",
  shoesRepair: "Show both shoes and a close-up of the damaged area (sole, stitching or insole).",
  tennisRepair: "Show the whole racket and a close-up of the damaged area.",
};

const STRING_TYPES = [
  "Yonex BG65 Titanium",
  "Yonex BG80",
  "Ashaway Zymax 69",
  "Victor VBS-70",
  "Yonex BG 66 Ultimax",
];

const TENSIONS = ["20 lbs", "22 lbs", "24 lbs", "26 lbs", "28 lbs", "30 lbs", "32 lbs"];

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const STEPS = ["Service", "Details", "Date & time", "Confirmed"];

// Group time slots into Morning / Afternoon / Evening for easier scanning
function slotPeriod(slot) {
  const [hm, ampm] = slot.split(" ");
  let hour = parseInt(hm, 10);
  if (ampm === "PM" && hour !== 12) hour += 12;
  if (hour < 12) return "Morning";
  return hour < 17 ? "Afternoon" : "Evening";
}

const SLOT_GROUPS = ["Morning", "Afternoon", "Evening"]
  .map((label) => ({ label, slots: BOOKING_SLOTS.filter((s) => slotPeriod(s) === label) }))
  .filter((g) => g.slots.length > 0);

function fmtDate(date, opts) {
  return date.toLocaleDateString("en-MY", opts);
}

function isoDay(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Minutes since midnight for "2:00 PM"
function slotMinutes(slot) {
  const [hm, ampm] = slot.split(" ");
  let [h, m] = hm.split(":").map(Number);
  if (ampm === "PM" && h !== 12) h += 12;
  return h * 60 + m;
}

export default function BookingPage() {
  // Only customer accounts can book (staff see a sign-in prompt for a customer account)
  const { user, token } = useAuth();
  const isLoggedIn = user?.role === "customer";
  const navigate = useNavigate();

  // --- Pre-fill from the Recommendation page (?string=...&tension=...) ---
  const [searchParams] = useSearchParams();
  const presetString = STRING_TYPES.includes(searchParams.get("string")) ? searchParams.get("string") : "";
  const presetTension = TENSIONS.includes(searchParams.get("tension")) ? searchParams.get("tension") : "";

  // --- Booking form state (restored after signing in, if the customer had started) ---
  const [draft] = useState(loadDraft);
  const [serviceId, setServiceId] = useState(draft?.serviceId ?? "stringing");
  const [stringType, setStringType] = useState(draft?.stringType ?? presetString);
  const [tension, setTension] = useState(draft?.tension ?? presetTension);
  const [issue, setIssue] = useState(draft?.issue ?? "");
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const [item, setItem] = useState(draft?.item ?? "");
  const [photos, setPhotos] = useState([]); // [{ id, name, url, file }]
  const [photoError, setPhotoError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [fullSlots, setFullSlots] = useState([]); // slots already holding SLOT_CAPACITY jobs on selectedDate
  const [slotsLoading, setSlotsLoading] = useState(false);

  // --- Flow stage: "form" -> ("login") -> "confirmed" ---
  const [stage, setStage] = useState("form");
  const [booking, setBooking] = useState(null); // the saved booking from the API
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // --- Calendar state ---
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  const service = SERVICES.find((s) => s.id === serviceId);
  const isStringing = serviceId === "stringing";
  const serviceFee = service.fee;
  const itemName = service.unit === "pair" ? "shoes" : "racket";

  // Repair services need at least 1 photo for staff validation
  const detailsOk = isStringing ? stringType && tension : issue && photos.length > 0;
  const scheduleOk = selectedDate && selectedSlot;
  const canConfirm = detailsOk && scheduleOk;

  // Which step of the progress bar is active
  let currentStep;
  if (stage === "confirmed") currentStep = STEPS.length;
  else if (stage !== "form") currentStep = 2;
  else if (!detailsOk) currentStep = 1;
  else currentStep = 2;

  const scheduleText = scheduleOk
    ? `${fmtDate(selectedDate, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · ${selectedSlot}`
    : "—";

  // Rows that describe the chosen service (used in the summary and the ticket)
  function getDetailRows() {
    const itemRow = item.trim() ? [[service.unit === "pair" ? "Shoes" : "Racket", item.trim()]] : [];
    if (isStringing) {
      return [
        ...itemRow,
        ["String", stringType || "—"],
        ["Tension", tension || "—"],
      ];
    }
    const rows = [
      ...itemRow,
      ["Issue", issue || "—"],
      ["Photos", photos.length > 0 ? `${photos.length} uploaded` : "—"],
    ];
    if (notes.trim()) rows.push(["Notes", notes.trim()]);
    return rows;
  }

  // ---- Photo helpers ----
  function clearPhotos() {
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
    setPhotoError("");
  }

  function addPhotos(files) {
    if (files.length === 0) return;

    setPhotoError("");
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) {
      setPhotoError(`You can upload up to ${MAX_PHOTOS} photos.`);
      return;
    }

    const accepted = [];
    let error = "";
    for (const file of files.slice(0, remaining)) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        error = "Only JPG, PNG or WebP photos are allowed.";
        continue;
      }
      if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
        error = `Each photo must be under ${MAX_PHOTO_MB} MB.`;
        continue;
      }
      accepted.push({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
        name: file.name,
        url: URL.createObjectURL(file), // preview; the file itself is uploaded when the booking is saved
        file,
      });
    }
    if (files.length > remaining && !error) {
      error = `Only ${MAX_PHOTOS} photos allowed — extra files were skipped.`;
    }
    setPhotoError(error);
    if (accepted.length > 0) setPhotos((prev) => [...prev, ...accepted]);
  }

  function handlePhotoChange(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = ""; // allow re-selecting the same file later
    addPhotos(files);
  }

  function handlePhotoDrop(e) {
    e.preventDefault();
    setDragOver(false);
    addPhotos(Array.from(e.dataTransfer.files || []));
  }

  function removePhoto(id) {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((p) => p.id !== id);
    });
    setPhotoError("");
  }

  function selectService(id) {
    setServiceId(id);
    setStringType("");
    setTension("");
    setIssue("");
    setNotes("");
    clearPhotos();
  }

  // Loads which times are already full on the chosen day
  function loadSlots(date) {
    setSlotsLoading(true);
    setFullSlots([]);
    api
      .get(`/bookings/slots?date=${isoDay(date)}`)
      .then((d) => setFullSlots(d.full))
      .catch(() => setFullSlots([]))
      .finally(() => setSlotsLoading(false));
  }

  function pickDate(date) {
    setSelectedDate(date);
    setSelectedSlot(null);
    setSubmitError("");
    loadSlots(date);
  }

  // UC: Book a service — saves the booking (and uploads the photos) for the signed-in customer
  async function confirmBooking() {
    if (!canConfirm || submitting) return;
    if (!isLoggedIn) {
      setStage("login");
      return;
    }
    setSubmitting(true);
    setSubmitError("");
    const form = new FormData();
    form.append("service", serviceId);
    form.append("item", item.trim());
    if (isStringing) {
      form.append("stringType", stringType);
      form.append("tension", tension);
    } else {
      form.append("issue", issue);
      form.append("notes", notes.trim());
      photos.forEach((ph) => form.append("photos", ph.file));
    }
    form.append("date", isoDay(selectedDate));
    form.append("time", selectedSlot);
    try {
      const res = await api.upload("/bookings", form, { token });
      setBooking(res.booking);
      setStage("confirmed");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setSubmitError(err.status === 0 ? "Can't reach the shop's server right now. Please try again in a moment." : err.message);
      if (err.status === 409) loadSlots(selectedDate); // the slot filled up meanwhile
    }
    setSubmitting(false);
  }

  // Keep the choices while the customer signs in, then come back here
  function handleLoginContinue() {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ serviceId, stringType, tension, issue, notes, item }));
    } catch {
      // storage unavailable: they just choose again
    }
    navigate(`/account?next=${encodeURIComponent("/booking")}`);
  }

  function reset() {
    setServiceId("stringing");
    setStringType("");
    setTension("");
    setIssue("");
    setNotes("");
    setItem("");
    clearPhotos();
    setSelectedDate(null);
    setSelectedSlot(null);
    setFullSlots([]);
    setStage("form");
    setBooking(null);
    setSubmitError("");
  }

  // ---- Calendar helpers ----
  function changeMonth(delta) {
    let newMonth = viewMonth + delta;
    let newYear = viewYear;
    if (newMonth < 0) { newMonth = 11; newYear -= 1; }
    if (newMonth > 11) { newMonth = 0; newYear += 1; }
    setViewMonth(newMonth);
    setViewYear(newYear);
  }

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
  const startWeekday = firstDayOfMonth.getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const calendarCells = [];
  for (let i = 0; i < startWeekday; i++) calendarCells.push(null);
  for (let day = 1; day <= daysInMonth; day++) calendarCells.push(new Date(viewYear, viewMonth, day));

  const summary = (
    <SummaryCard
      service={service}
      rows={getDetailRows()}
      photos={isStringing ? [] : photos}
      schedule={scheduleText}
      fee={serviceFee}
    />
  );

  // ===================================================================
  // STAGE: CONFIRMED — Ticket-style confirmation
  // ===================================================================
  function renderConfirmed() {
    return (
      <div style={{ maxWidth: 520, margin: "0 auto" }}>
        <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
          {/* Ticket header */}
          <div style={{ padding: "2rem 1.75rem 1.75rem", textAlign: "center" }}>
            <div
              className="bk-pop"
              style={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                background: T.successSoft,
                color: T.success,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 1rem",
              }}
            >
              <Icon name="check" size={32} strokeWidth={2.5} />
            </div>
            <h2 style={{ fontSize: 24, fontWeight: 700, color: T.ink, margin: "0 0 6px", letterSpacing: "-0.01em" }}>
              Booking confirmed
            </h2>
            <p style={{ fontSize: 14, color: T.muted, margin: 0 }}>
              VSE Sport Centre · Parit Raja
            </p>

            {/* Booking code */}
            <div
              style={{
                marginTop: "1.5rem",
                background: T.subtle,
                border: `1px dashed ${T.lineStrong}`,
                borderRadius: 14,
                padding: "1rem",
              }}
            >
              <p style={eyebrowStyle}>Booking code</p>
              <p
                style={{
                  fontSize: 30,
                  fontWeight: 800,
                  letterSpacing: "0.12em",
                  color: T.ink,
                  margin: "6px 0 4px",
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                }}
              >
                {booking?.code}
              </p>
              <p style={{ color: T.muted, fontSize: 12, margin: 0 }}>Show this code at the counter</p>
            </div>
          </div>

          {/* Perforation effect */}
          <div style={{ position: "relative", height: 0 }}>
            <div style={{ position: "absolute", top: -11, left: 0, right: 0, display: "flex", justifyContent: "space-between" }}>
              <div style={{ width: 22, height: 22, background: T.subtle, borderRadius: "50%", marginLeft: -11, boxShadow: `inset -1px 0 0 ${T.line}` }} />
              <div style={{ width: 22, height: 22, background: T.subtle, borderRadius: "50%", marginRight: -11, boxShadow: `inset 1px 0 0 ${T.line}` }} />
            </div>
            <div style={{ position: "absolute", top: -1, left: 22, right: 22, borderTop: `2px dashed ${T.line}` }} />
          </div>

          {/* Ticket body */}
          <div style={{ padding: "1.5rem 1.75rem 1.75rem" }}>
            <TicketRow label="Service" value={service.label} />
            {getDetailRows().map(([k, v]) => (
              <TicketRow key={k} label={k} value={v} />
            ))}
            <TicketRow label="Date & time" value={scheduleText} />
            <TicketRow label="Pay at collection" value={`RM ${serviceFee.toFixed(2)}`} bold last />

            {/* Photo thumbnails + review notice (repair only) */}
            {!isStringing && (
              <div style={{ marginTop: "1.25rem" }}>
                <Callout tone="warning" icon="camera" title="Photo review in progress">
                  Our staff will check your photos and confirm whether your {itemName} can still be
                  repaired. Please bring it with this booking code.
                  {photos.length > 0 && (
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      {photos.map((p) => (
                        <img key={p.id} src={p.url} alt={p.name} style={thumbStyle(48)} />
                      ))}
                    </div>
                  )}
                </Callout>
              </div>
            )}

            <p style={{ color: T.muted, fontSize: 13, textAlign: "center", margin: "1.25rem 0", lineHeight: 1.6 }}>
              Bring your {itemName} at the time you chose and show this code. You pay at the counter when you collect it.
              {!isStringing && " If the repair needs extra parts, we'll tell you the final cost first."}
              {" "}We'll notify you at every step — follow it under <strong>My Profile → History</strong>.
            </p>

            <button className="bk-btn-primary" onClick={() => navigate(`/profile?tab=history&booking=${booking?.code ?? ""}`)} style={primaryButton(false)}>
              Track this booking
              <Icon name="arrowRight" size={18} />
            </button>
            <button className="bk-btn-secondary" onClick={reset} style={{ ...secondaryButton, marginTop: 10 }}>
              Make another booking
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===================================================================
  // STAGE: LOGIN — a customer account is needed to save the booking
  // ===================================================================
  function renderLogin() {
    return (
      <div className="bk-grid" style={twoColumnGrid}>
        <div style={{ ...cardStyle, padding: "2rem" }}>
          <IconBadge icon="lock" size={48} />
          <h2 style={{ ...headingStyle, marginTop: "1rem" }}>Sign in to confirm</h2>
          <p style={{ color: T.muted, fontSize: 14, margin: "6px 0 1.5rem", lineHeight: 1.6 }}>
            Sign in or create a customer account so we can save your booking and tell you when it's ready.
            We'll bring you back here with your choices{!isStringing && " (add your photos again)"}.
          </p>

          <button className="bk-btn-primary" onClick={handleLoginContinue} style={primaryButton(false)}>
            Sign in or create an account
            <Icon name="arrowRight" size={18} />
          </button>
          <button className="bk-btn-secondary" onClick={() => setStage("form")} style={{ ...secondaryButton, marginTop: 10 }}>
            <Icon name="arrowLeft" size={16} />
            Back to booking
          </button>

        </div>
        {summary}
      </div>
    );
  }

  // ===================================================================
  // STAGE: FORM (default)
  // ===================================================================
  function renderForm() {
    return (
      <>
        <div className="bk-grid" style={twoColumnGrid}>
          {/* Left column */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", minWidth: 0 }}>
            {/* Section 1: Service */}
            <Section step={1} title="Choose a service" hint="All services are done in-store by our stringers.">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 12 }}>
                {SERVICES.map((s) => {
                  const selected = serviceId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className="bk-card"
                      aria-pressed={selected}
                      onClick={() => selectService(s.id)}
                      style={{
                        position: "relative",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        gap: 4,
                        background: selected ? T.brandSoft : T.surface,
                        border: `1.5px solid ${selected ? T.brand : T.line}`,
                        borderRadius: 14,
                        padding: "1rem",
                        textAlign: "left",
                        cursor: "pointer",
                        transition: "border-color .15s ease, transform .15s ease, box-shadow .15s ease",
                        boxShadow: selected ? `0 0 0 4px ${T.brandRing}` : "none",
                      }}
                    >
                      <span
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 10,
                          background: selected ? T.brand : T.brandSoft,
                          color: selected ? "#fff" : T.brand,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          marginBottom: 8,
                          transition: "background .15s ease",
                        }}
                      >
                        <Icon name={s.icon} size={22} />
                      </span>
                      <span style={{ fontWeight: 600, fontSize: 14, color: T.ink, lineHeight: 1.3 }}>{s.label}</span>
                      <span style={{ fontSize: 12, color: T.muted }}>{s.desc}</span>
                      <span style={{ fontSize: 14, fontWeight: 700, color: T.ink, marginTop: 8 }}>
                        RM {s.fee.toFixed(2)}
                      </span>
                      {selected && (
                        <span
                          style={{
                            position: "absolute",
                            top: 10,
                            right: 10,
                            width: 22,
                            height: 22,
                            borderRadius: "50%",
                            background: T.brand,
                            color: "#fff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Icon name="check" size={13} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Max per hour reminder */}
              <div style={{ marginTop: "1rem" }}>
                <Callout icon="info">
                  Maximum of 2 {service.unit === "pair" ? "pairs of shoes" : "rackets"} per hour slot.
                </Callout>
              </div>
            </Section>

            {/* Section 2: Service details */}
            <Section
              step={2}
              title={isStringing ? "String & tension" : "Tell us about the damage"}
              hint={isStringing ? "Not sure? 24–26 lbs suits most club players." : "Photos help our staff check whether it can be repaired."}
            >
              <div style={{ marginBottom: "1.25rem" }}>
                <Field
                  label={`Your ${service.unit === "pair" ? "shoes" : "racket"} (optional)`}
                  icon={service.unit === "pair" ? "shoe" : "racket"}
                  placeholder={service.unit === "pair" ? "e.g. Yonex Power Cushion 65 Z, UK 8" : "e.g. Yonex Astrox 77 Pro"}
                  maxLength={100}
                  value={item}
                  onChange={(e) => setItem(e.target.value)}
                />
              </div>

              {/* Add String fields */}
              {isStringing && (
                <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                  {presetString && stringType === presetString && tension === presetTension && (
                    <Callout tone="info" icon="sparkles" title="Pre-filled from your racket recommendation">
                      You can still change the string or tension below.
                    </Callout>
                  )}
                  <div>
                    <span style={labelStyle}>String type</span>
                    <div style={chipRow}>
                      {STRING_TYPES.map((s) => (
                        <Chip key={s} selected={stringType === s} onClick={() => setStringType(s)}>
                          {s}
                        </Chip>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span style={labelStyle}>Tension</span>
                    <div style={chipRow}>
                      {TENSIONS.map((t) => (
                        <Chip key={t} selected={tension === t} onClick={() => setTension(t)}>
                          {t}
                        </Chip>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Repair fields */}
              {!isStringing && (
                <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                  <div>
                    <span style={labelStyle}>What needs repair?</span>
                    <div style={chipRow}>
                      {REPAIR_ISSUES[serviceId].map((i) => (
                        <Chip key={i} selected={issue === i} onClick={() => setIssue(i)}>
                          {i}
                        </Chip>
                      ))}
                    </div>
                  </div>

                  {/* Photo upload for repair validation */}
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                      <span style={labelStyle}>
                        Photos of your {itemName} <span style={{ color: T.danger }}>*</span>
                      </span>
                      <span style={{ fontSize: 12, color: T.muted, fontWeight: 500 }}>
                        {photos.length} of {MAX_PHOTOS}
                      </span>
                    </div>
                    <p style={{ fontSize: 13, color: T.muted, margin: "0 0 10px", lineHeight: 1.5 }}>
                      {PHOTO_HINTS[serviceId]}
                    </p>

                    {/* Thumbnails */}
                    {photos.length > 0 && (
                      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                        {photos.map((p) => (
                          <div key={p.id} style={{ position: "relative" }}>
                            <img src={p.url} alt={p.name} style={thumbStyle(96)} />
                            <button
                              type="button"
                              onClick={() => removePhoto(p.id)}
                              aria-label={`Remove ${p.name}`}
                              style={{
                                position: "absolute",
                                top: 6,
                                right: 6,
                                width: 24,
                                height: 24,
                                borderRadius: "50%",
                                border: "none",
                                background: "rgba(15, 23, 42, 0.72)",
                                color: "#fff",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Icon name="x" size={13} strokeWidth={2.5} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Upload box (click or drag & drop) */}
                    {photos.length < MAX_PHOTOS && (
                      <label
                        className="bk-drop"
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOver(true);
                        }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={handlePhotoDrop}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          border: `1.5px dashed ${dragOver ? T.brand : T.lineStrong}`,
                          background: dragOver ? T.brandSoft : T.subtle,
                          borderRadius: 14,
                          padding: "1.5rem 1rem",
                          cursor: "pointer",
                          textAlign: "center",
                          transition: "border-color .15s ease, background .15s ease",
                        }}
                      >
                        <span
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 12,
                            background: T.surface,
                            border: `1px solid ${T.line}`,
                            color: T.brand,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            marginBottom: 4,
                          }}
                        >
                          <Icon name="upload" size={20} />
                        </span>
                        <span style={{ fontSize: 14, fontWeight: 500, color: T.text }}>
                          {photos.length === 0 ? (
                            <>
                              <span style={{ color: T.brand, fontWeight: 600 }}>Click to upload</span> or drag and drop
                            </>
                          ) : (
                            <span style={{ color: T.brand, fontWeight: 600 }}>Add another photo</span>
                          )}
                        </span>
                        <span style={{ fontSize: 12, color: T.muted }}>
                          JPG or PNG, up to {MAX_PHOTO_MB} MB each
                        </span>
                        <input type="file" accept="image/*" multiple onChange={handlePhotoChange} style={{ display: "none" }} />
                      </label>
                    )}

                    {photoError && (
                      <div style={{ marginTop: 10 }}>
                        <Callout tone="danger" icon="alert">{photoError}</Callout>
                      </div>
                    )}
                    {photos.length === 0 && !photoError && (
                      <p style={{ fontSize: 12, color: T.muted, margin: "8px 0 0" }}>
                        At least 1 photo is required to continue.
                      </p>
                    )}
                  </div>

                  <Field
                    multiline
                    label={
                      <>
                        Additional notes <span style={{ color: T.faint, fontWeight: 400 }}>(optional)</span>
                      </>
                    }
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Describe the damage or anything we should know..."
                  />

                  <Callout icon="info">
                    Nothing to pay now. Our staff inspect your {itemName} first and tell you about any
                    extra parts before you pay at collection.
                  </Callout>
                </div>
              )}
            </Section>

            {/* Section 3: Date & time */}
            <Section step={3} title="Pick a date & time" hint="Open Monday to Saturday, 11 AM – 7 PM (lunch break 12 – 1 PM).">
              <div
                className="bk-schedule"
                style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 1fr)", gap: "1.75rem" }}
              >
                {/* Calendar */}
                <div>
                  {/* Month nav */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <span style={{ fontSize: 15, fontWeight: 600, color: T.ink }}>
                      {MONTH_NAMES[viewMonth]} {viewYear}
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button className="bk-btn-secondary" onClick={() => changeMonth(-1)} style={navArrowStyle} aria-label="Previous month">
                        <Icon name="chevronLeft" size={16} />
                      </button>
                      <button className="bk-btn-secondary" onClick={() => changeMonth(1)} style={navArrowStyle} aria-label="Next month">
                        <Icon name="chevronRight" size={16} />
                      </button>
                    </div>
                  </div>

                  {/* Weekday labels */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 4 }}>
                    {WEEKDAY_LABELS.map((w) => (
                      <div key={w} style={{ textAlign: "center", fontSize: 12, color: T.faint, fontWeight: 600, padding: "4px 0" }}>
                        {w}
                      </div>
                    ))}
                  </div>

                  {/* Calendar grid */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
                    {calendarCells.map((date, idx) => {
                      if (!date) return <div key={idx} />;

                      const isSunday = date.getDay() === 0;
                      const isPast = date < todayMidnight;
                      const isDisabled = isSunday || isPast;
                      const isSelected = selectedDate?.toDateString() === date.toDateString();
                      const isToday = date.toDateString() === today.toDateString();

                      return (
                        <button
                          key={idx}
                          type="button"
                          className="bk-day"
                          aria-pressed={isSelected}
                          disabled={isDisabled}
                          onClick={() => pickDate(date)}
                          style={{
                            position: "relative",
                            height: 40,
                            background: isSelected ? T.brand : "transparent",
                            color: isDisabled ? T.lineStrong : isSelected ? "#fff" : T.ink,
                            border: "none",
                            borderRadius: 10,
                            fontSize: 14,
                            fontWeight: isSelected || isToday ? 600 : 500,
                            cursor: isDisabled ? "not-allowed" : "pointer",
                            textDecoration: isSunday ? "line-through" : "none",
                            transition: "background .12s ease",
                          }}
                        >
                          {date.getDate()}
                          {isToday && (
                            <span
                              style={{
                                position: "absolute",
                                bottom: 5,
                                left: "50%",
                                transform: "translateX(-50%)",
                                width: 4,
                                height: 4,
                                borderRadius: "50%",
                                background: isSelected ? "#fff" : T.brand,
                              }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Time slots */}
                <div>
                  <p style={{ fontSize: 15, fontWeight: 600, color: T.ink, margin: "0 0 12px", lineHeight: "28px" }}>
                    {selectedDate
                      ? fmtDate(selectedDate, { weekday: "long", day: "numeric", month: "long" })
                      : "Available times"}
                  </p>

                  {!selectedDate ? (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                        textAlign: "center",
                        minHeight: 200,
                        background: T.subtle,
                        border: `1px dashed ${T.line}`,
                        borderRadius: 14,
                        color: T.muted,
                        fontSize: 13,
                        padding: "1rem",
                      }}
                    >
                      <Icon name="calendar" size={26} style={{ color: T.faint }} />
                      Pick a date to see available times
                    </div>
                  ) : (
                    <>
                      {SLOT_GROUPS.map((group) => (
                        <div key={group.label} style={{ marginBottom: 14 }}>
                          <p style={{ ...eyebrowStyle, marginBottom: 8 }}>{group.label}</p>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 8 }}>
                            {group.slots.map((slot) => {
                              const passed = selectedDate.toDateString() === today.toDateString() && slotMinutes(slot) <= today.getHours() * 60 + today.getMinutes();
                              const isBooked = slotsLoading || passed || fullSlots.includes(slot);
                              const active = selectedSlot === slot;
                              return (
                                <button
                                  key={slot}
                                  type="button"
                                  className="bk-slot"
                                  aria-pressed={active}
                                  disabled={isBooked}
                                  onClick={() => setSelectedSlot(slot)}
                                  style={{
                                    background: isBooked ? T.subtle : active ? T.brand : T.surface,
                                    color: isBooked ? T.faint : active ? "#fff" : T.text,
                                    border: `1.5px solid ${isBooked ? T.line : active ? T.brand : T.line}`,
                                    borderRadius: 10,
                                    padding: "9px 6px",
                                    fontSize: 13,
                                    fontWeight: active ? 600 : 500,
                                    cursor: isBooked ? "not-allowed" : "pointer",
                                    transition: "all .12s ease",
                                  }}
                                >
                                  <span style={{ textDecoration: isBooked ? "line-through" : "none" }}>{slot}</span>
                                  {isBooked && !slotsLoading && <span style={{ display: "block", fontSize: 10, marginTop: 1 }}>{passed ? "Passed" : "Full"}</span>}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}

                      {/* Legend */}
                      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: T.muted, marginTop: 4 }}>
                        <LegendDot color={T.surface} border={T.lineStrong} label="Available" />
                        <LegendDot color={T.brand} border={T.brand} label="Selected" />
                        <LegendDot color={T.subtle} border={T.line} label={`Full (${SLOT_CAPACITY} jobs) or passed`} />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </Section>
          </div>

          {/* Right column: Booking summary */}
          <SummaryCard
            sticky
            service={service}
            rows={getDetailRows()}
            photos={isStringing ? [] : photos}
            schedule={scheduleText}
            fee={serviceFee}
          >
            {submitError && (
              <div style={{ marginTop: 12 }}>
                <Callout tone="danger" icon="alert">{submitError}</Callout>
              </div>
            )}
            <button
              className="bk-btn-primary"
              onClick={confirmBooking}
              disabled={!canConfirm || submitting}
              style={{ ...primaryButton(!canConfirm || submitting), marginTop: "1.25rem" }}
            >
              {submitting ? "Booking…" : isLoggedIn ? "Confirm booking" : "Continue"}
              <Icon name="arrowRight" size={18} />
            </button>

            {!isStringing && photos.length === 0 && (
              <div style={{ marginTop: 12 }}>
                <Callout tone="warning" icon="camera">
                  Upload at least 1 photo so we can check if it's repairable.
                </Callout>
              </div>
            )}

            <p style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 12, color: T.muted, margin: "12px 0 0", textAlign: "center" }}>
              <Icon name="wallet" size={14} />
              Nothing to pay now — pay at the counter when you collect
            </p>
          </SummaryCard>
        </div>

        {/* Mobile: sticky bottom bar with total + CTA */}
        <div
          className="bk-mobile-bar"
          style={{
            display: "none",
            position: "fixed",
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 90,
            alignItems: "center",
            gap: 12,
            padding: "12px 16px",
            background: "rgba(255, 255, 255, 0.95)",
            backdropFilter: "blur(10px)",
            borderTop: `1px solid ${T.line}`,
            boxShadow: "0 -6px 20px rgba(15, 23, 42, 0.06)",
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 12, color: T.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {service.label}
            </p>
            <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: T.ink }}>RM {serviceFee.toFixed(2)}</p>
          </div>
          <button
            className="bk-btn-primary"
            onClick={confirmBooking}
            disabled={!canConfirm || submitting}
            style={{ ...primaryButton(!canConfirm || submitting), width: "auto", padding: "12px 20px" }}
          >
            {submitting ? "Booking…" : isLoggedIn ? "Confirm" : "Continue"}
            <Icon name="arrowRight" size={18} />
          </button>
        </div>
      </>
    );
  }

  let content;
  if (stage === "confirmed") content = renderConfirmed();
  else if (stage === "login") content = renderLogin();
  else content = renderForm();

  return (
    <div className="bk-root" data-stage={stage} style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1.5rem 3rem" }}>
      {/* Page header + progress */}
      <header style={{ marginBottom: "1.5rem" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: "1rem",
            flexWrap: "wrap",
            marginBottom: "1.25rem",
          }}
        >
          <div>
            <p style={{ ...eyebrowStyle, color: T.brand }}>Service booking</p>
            <h1 style={{ fontSize: 30, fontWeight: 700, color: T.ink, margin: "6px 0 6px", letterSpacing: "-0.02em" }}>
              Book a service
            </h1>
            <p style={{ color: T.muted, fontSize: 15, margin: 0 }}>
              Schedule your stringing or repair appointment in a few steps.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <MetaPill icon="clock">Mon – Sat · 11 AM – 7 PM</MetaPill>
            <MetaPill icon="pin">Parit Raja</MetaPill>
          </div>
        </div>
        <div style={{ ...cardStyle, padding: "1rem 1.25rem" }}>
          <Stepper steps={STEPS} current={currentStep} />
        </div>
      </header>

      <div key={stage} className="bk-fade">
        {content}
      </div>

      <style>{BOOKING_CSS}</style>
    </div>
  );
}

// ===================================================================
// Presentational helpers
// ===================================================================

function Section({ step, title, hint, children }) {
  return (
    <section style={{ ...cardStyle, padding: "1.5rem" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: "1.25rem" }}>
        <span
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            flexShrink: 0,
            background: T.brandSoft,
            color: T.brand,
            fontSize: 13,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {step}
        </span>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 700, color: T.ink, margin: 0, lineHeight: "28px" }}>{title}</h2>
          {hint && <p style={{ fontSize: 13, color: T.muted, margin: "2px 0 0" }}>{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function SummaryCard({ service, rows, photos, schedule, fee, sticky, children }) {
  return (
    <aside
      className="bk-summary"
      style={{
        ...cardStyle,
        padding: 0,
        overflow: "hidden",
        position: sticky ? "sticky" : "static",
        top: 84,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "1.1rem 1.25rem",
          background: T.subtle,
          borderBottom: `1px solid ${T.line}`,
        }}
      >
        <IconBadge icon={service.icon} size={40} />
        <div style={{ minWidth: 0 }}>
          <p style={eyebrowStyle}>Your booking</p>
          <p style={{ margin: "2px 0 0", fontSize: 15, fontWeight: 600, color: T.ink }}>{service.label}</p>
        </div>
      </div>

      <div style={{ padding: "0.5rem 1.25rem 1.25rem" }}>
        {rows.map(([k, v]) => (
          <TicketRow key={k} label={k} value={v} />
        ))}

        {/* Photo thumbnails in summary (repair only) */}
        {photos.length > 0 && (
          <div style={{ display: "flex", gap: 6, padding: "10px 0", borderBottom: `1px solid ${T.line}` }}>
            {photos.map((p) => (
              <img key={p.id} src={p.url} alt={p.name} style={thumbStyle(44)} />
            ))}
          </div>
        )}

        <TicketRow label="Date & time" value={schedule} last />

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            marginTop: 8,
            paddingTop: 14,
            borderTop: `1px dashed ${T.lineStrong}`,
          }}
        >
          <span style={{ fontSize: 14, color: T.text, fontWeight: 500 }}>Pay at collection</span>
          <span style={{ fontSize: 24, fontWeight: 700, color: T.ink, letterSpacing: "-0.01em" }}>
            RM {fee.toFixed(2)}
          </span>
        </div>

        {children}
      </div>
    </aside>
  );
}

function TicketRow({ label, value, bold, last }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: "10px 0",
        borderBottom: last ? "none" : `1px solid ${T.line}`,
        gap: 12,
      }}
    >
      <span style={{ color: T.muted, fontSize: 13 }}>{label}</span>
      <span
        style={{
          color: T.ink,
          fontSize: bold ? 15 : 13,
          fontWeight: bold ? 700 : 500,
          textAlign: "right",
          wordBreak: "break-word",
        }}
      >
        {value}
      </span>
    </div>
  );
}

function MetaPill({ icon, children }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "7px 12px",
        borderRadius: 999,
        background: T.surface,
        border: `1px solid ${T.line}`,
        fontSize: 13,
        color: T.text,
      }}
    >
      <Icon name={icon} size={15} style={{ color: T.brand }} />
      {children}
    </span>
  );
}

function LegendDot({ color, border, label }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span style={{ width: 12, height: 12, borderRadius: 4, background: color, border: `1.5px solid ${border}` }} />
      {label}
    </span>
  );
}

// ===================================================================
// Page styles
// ===================================================================

const twoColumnGrid = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(280px, 340px)",
  gap: "1.5rem",
  alignItems: "start",
};

const headingStyle = {
  fontSize: 22,
  fontWeight: 700,
  color: T.ink,
  margin: 0,
  letterSpacing: "-0.01em",
};

const labelStyle = {
  display: "block",
  fontSize: 13,
  fontWeight: 600,
  color: T.ink,
  marginBottom: 8,
};

const chipRow = { display: "flex", flexWrap: "wrap", gap: 8 };

const navArrowStyle = {
  width: 32,
  height: 32,
  borderRadius: 8,
  border: `1px solid ${T.line}`,
  background: T.surface,
  color: T.text,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

function thumbStyle(size) {
  return {
    width: size,
    height: size,
    objectFit: "cover",
    borderRadius: size >= 80 ? 12 : 8,
    border: `1px solid ${T.line}`,
    display: "block",
  };
}

// Hover/focus states, animations and responsive rules (inline styles can't express these)
const BOOKING_CSS = `
  .bk-root button:focus-visible { outline: 2px solid ${T.brand}; outline-offset: 2px; }

  .bk-card[aria-pressed="false"]:hover {
    border-color: ${T.lineStrong} !important;
    transform: translateY(-2px);
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08) !important;
  }
  .bk-slot[aria-pressed="false"]:not(:disabled):hover {
    border-color: ${T.brand} !important;
    color: ${T.brand} !important;
  }
  .bk-day[aria-pressed="false"]:not(:disabled):hover { background: ${T.brandSoft} !important; }
  .bk-btn-primary:not(:disabled):hover { background: ${T.brandHover} !important; }
  .bk-btn-primary:not(:disabled):active { transform: translateY(1px); }
  .bk-btn-secondary:hover { background: ${T.subtle} !important; color: ${T.ink} !important; }
  .bk-drop:hover { border-color: ${T.brand} !important; }

  .bk-fade { animation: bk-fade 0.3s ease both; }
  .bk-pop { animation: bk-pop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.25) both; }
  @keyframes bk-fade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  @keyframes bk-pop { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: scale(1); } }

  @media (prefers-reduced-motion: reduce) {
    .bk-root *, .bk-root *::before, .bk-root *::after { animation: none !important; transition: none !important; }
  }

  @media (max-width: 860px) {
    .bk-grid { grid-template-columns: 1fr !important; }
    .bk-summary { position: static !important; }
  }
  @media (max-width: 768px) {
    .bk-mobile-bar { display: flex !important; }
    .bk-root[data-stage="form"] { padding-bottom: 112px !important; }
  }
  @media (max-width: 640px) {
    .bk-schedule { grid-template-columns: 1fr !important; }
  }
`;
