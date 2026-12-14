// Book a service. Two separate paths, as the work and the timing differ:
//   • Racket stringing — choose sport, 1 or 2 rackets (one drop-off hour is one customer's, up to SLOT_CAPACITY
//     rackets), string and tension, a drop-off (day + time) and an optional pick-up (none / same day = priority /
//     a later day + time; see SchedulePicker), then pay online
//     with Stripe (stage "pay"; POST /api/payments/intent + complete) and it's booked. The strings come from GET /api/bookings/strings
//     (staff switch them available / out of stock in Admin → Service bookings → Strings).
//   • Repair (badminton racket, tennis racket or shoes) — send photos of the damage first, with no date. Staff
//     check them in Admin → Service bookings and send a price; the customer accepts it and picks the drop-off
//     time and pick-up date in My Profile → History, and pays the price there with Stripe.
// Staff then move the job along and the customer is notified at every step.
// Not signed in yet? Everything entered (repair photos too) is kept while they sign in, and the form comes back
// filled in, ready to send.
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { callName, useAuth } from "../auth/AuthContext";
import { clearDraft, loadDraftPhotos, readDraft, saveDraft, saveDraftPhotos } from "../bookingDraft";
import { EMPTY_SCHEDULE, pickupSummary, scheduleFee, scheduleFields, scheduleReady } from "../bookingSchedule";
import { MAX_FRAME_CRACKS, MAX_REPAIR_PHOTOS, SERVICES, SLOT_CAPACITY, isRepairService, racketRepairIssue } from "../constants";
import { T, TONES, cardStyle, eyebrowStyle, primaryButton, secondaryButton } from "../theme";
import Icon from "../components/Icon";
import SchedulePicker from "../components/SchedulePicker";
import { TicketModal } from "../components/BookingTicket";
import { Callout, Chip, Field, IconBadge, Select } from "../components/ui";
import StripePayment from "../payments/StripePayment";
import { startPayment } from "../payments/stripeClient";
import { usePaymentsEnabled } from "../payments/usePayments";

// Everything the customer entered (repair photos too) is kept while they sign in — see bookingDraft.js
const loadDraft = () => readDraft((d) => SERVICES.some((s) => s.id === d.serviceId));

// "2026-11-08" → a local Date, or null when missing or already past (the slot check on the server does the rest)
function draftDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date();
  return d >= new Date(today.getFullYear(), today.getMonth(), today.getDate()) ? d : null;
}

function restoredSchedule(saved) {
  const date = draftDay(saved?.date);
  if (!date) return EMPTY_SCHEDULE;
  const pickup = draftDay(saved?.pickup);
  const mode = ["later", "same", "choose"].includes(saved.pickupMode) ? saved.pickupMode : "later";
  const pickupOk = mode !== "later" && pickup && pickup >= date && saved.pickupTime;
  return { date, time: saved.time || null, pickupMode: pickupOk ? mode : "later", pickup: pickupOk ? pickup : null, pickupTime: pickupOk ? saved.pickupTime : null };
}

// A chosen photo: the file plus a preview URL (the file itself is uploaded when the request is sent)
const photoFrom = (file) => ({
  id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
  name: file.name || "photo",
  url: URL.createObjectURL(file),
  file,
});

const MAX_PHOTO_MB = 5;
const STRINGING = SERVICES.find((s) => s.id === "stringing");
const REPAIRS = SERVICES.filter((s) => isRepairService(s.id));

// Shoes: pick what's wrong. Rackets: cracked frames only (1 or 2 cracks), see racketRepairIssue()
const REPAIR_ISSUES = {
  shoesRepair: ["Sole detached / peeling", "Sole replacement", "Torn stitching", "Insole replacement", "Other (describe below)"],
};

const PHOTO_HINTS = {
  racketRepair: "Show the whole racket and a close-up of the damaged area from 2 sides.",
  shoesRepair: "Show both shoes, the soles, and a close-up of the damaged area.",
};

// Tension guide per sport (the shop's own tables): each level offers its own tensions (badminton covers the racket
// quiz's even values 20–30 lbs, so ?string=…&tension=… links still match). The strings themselves are managed by
// staff and loaded from the API.
const lbs = (from, to, step = 1) => Array.from({ length: (to - from) / step + 1 }, (_, i) => `${from + i * step} lbs`);
const TENSION_GUIDE = {
  Badminton: {
    levels: [
      { level: "Beginner", values: lbs(20, 22), benefit: "Easier to get power and a big rebound" },
      { level: "Beginner – Intermediate", values: lbs(23, 24), benefit: "A balance of power and control" },
      { level: "Intermediate", values: lbs(25, 26), benefit: "Better control, suits an attacking game", recommended: true },
      { level: "Advanced", values: lbs(27, 28), benefit: "More precise once your strokes are consistent" },
      { level: "Professional / Advanced", values: lbs(29, 30), benefit: "Needs good technique and accurate hitting" },
    ],
    tip: "24–26 lbs is a good starting point for intermediate players.",
  },
  Tennis: {
    levels: [
      { level: "Power & comfort", values: lbs(40, 45), benefit: "More power and comfort" },
      { level: "Balanced", values: lbs(46, 50), benefit: "A balance of power and control", recommended: true },
      { level: "Control", values: lbs(51, 55), benefit: "More focus on control" },
      { level: "Firm", values: lbs(56, 60), benefit: "Firmer, and less comfortable if you're not used to it" },
    ],
    tip: "48–52 lbs is a good start for beginner to intermediate players, if it suits your racket's specs.",
  },
};
const TENSIONS = Object.fromEntries(Object.entries(TENSION_GUIDE).map(([sport, g]) => [sport, g.levels.flatMap((l) => l.values)]));
const rangeLabel = (values) => (values.length > 1 ? `${parseInt(values[0], 10)}–${values.at(-1)}` : values[0]);


const fmtDay = (d, opts = { weekday: "short", day: "numeric", month: "short" }) => d.toLocaleDateString("en-MY", opts);
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const rm = (n) => `RM ${Number(n).toFixed(2)}`;

export default function BookingPage() {
  // Only customer accounts can book (staff see a sign-in prompt for a customer account)
  const { user, token } = useAuth();
  const isLoggedIn = user?.role === "customer";
  const navigate = useNavigate();

  // --- Pre-fill from links: ?service=… and, from the racket quiz, ?string=…&tension=… ---
  const [searchParams] = useSearchParams();
  const presetService = SERVICES.some((s) => s.id === searchParams.get("service")) ? searchParams.get("service") : null;
  const presetString = (searchParams.get("string") || "").slice(0, 60);
  const presetTension = TENSIONS.Badminton.includes(searchParams.get("tension")) ? searchParams.get("tension") : "";

  // --- Form state (restored after signing in, if the customer had started) ---
  const [draft] = useState(loadDraft);
  const [serviceId, setServiceId] = useState(draft?.serviceId ?? presetService ?? "stringing");
  const [sport, setSport] = useState(draft?.sport ?? "Badminton");
  const [stringType, setStringType] = useState(draft?.stringType ?? presetString);
  const [tension, setTension] = useState(draft?.tension ?? presetTension);
  // Racket 2 (when 2 rackets): its own string and tension; `racketTab` is the racket being chosen for (0 / 1)
  const [stringType2, setStringType2] = useState(draft?.stringType2 ?? "");
  // The chosen colour (a product option id) per racket; null = the first colour in stock
  const [stringColour, setStringColour] = useState(draft?.stringColour ?? null);
  const [stringColour2, setStringColour2] = useState(draft?.stringColour2 ?? null);
  // An optional new grip per racket (1 per racket): { on, sku, colour } (sku / colour null = the first in stock)
  const NO_GRIP = { on: false, sku: null, colour: null };
  const [grip1, setGrip1] = useState(draft?.grip1 ?? NO_GRIP);
  const [grip2, setGrip2] = useState(draft?.grip2 ?? NO_GRIP);
  const [tension2, setTension2] = useState(draft?.tension2 ?? "");
  const [notes2, setNotes2] = useState(draft?.notes2 ?? ""); // racket 2's own notes
  const [item2, setItem2] = useState(draft?.item2 ?? ""); // racket 2's own model name (optional)
  const [racketTab, setRacketTab] = useState(0);
  const [rackets, setRackets] = useState(draft?.rackets === 2 ? 2 : 1); // stringing: rackets in this drop-off
  const [issue, setIssue] = useState(draft?.issue ?? "");
  // Racket repair: how many cracks (1–2) and the optional extras
  const [cracks, setCracks] = useState([1, 2].includes(draft?.cracks) ? draft.cracks : null);
  const [addString, setAddString] = useState(Boolean(draft?.addString));
  const [addGrip, setAddGrip] = useState(Boolean(draft?.addGrip));
  // …and which string / grip (product sku + colour id; null = the first one in stock)
  const [extraString, setExtraString] = useState(draft?.extraString ?? { sku: null, colour: null });
  const [extraGrip, setExtraGrip] = useState(draft?.extraGrip ?? { sku: null, colour: null });
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const [item, setItem] = useState(draft?.item ?? "");
  const [photos, setPhotos] = useState([]); // [{ id, name, url, file }]
  const [restoringPhotos, setRestoringPhotos] = useState(Boolean(draft?.hasPhotos));
  const [restored, setRestored] = useState(Boolean(draft)); // show "welcome back, it's all still here"
  const [photoError, setPhotoError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [schedule, setSchedule] = useState(() => restoredSchedule(draft?.schedule));
  // From Products & stock (GET /bookings/strings): [{ sku, sport, brand, name, price, available, colours: [{ id, label, stock }] }]
  const [strings, setStrings] = useState(null);
  const [grips, setGrips] = useState([]);
  const [stringsError, setStringsError] = useState("");
  const [stringsVersion, setStringsVersion] = useState(0); // bump to load the list again

  // --- Flow stage: "form" -> ("login") -> ("pay", stringing) -> "confirmed" ---
  const [stage, setStage] = useState("form");
  const [payIntent, setPayIntent] = useState(null); // stringing: the Stripe payment for the checked booking
  const paymentsEnabled = usePaymentsEnabled(); // false: no Stripe keys, so stringing can't be paid
  const [booking, setBooking] = useState(null); // the saved booking from the API
  const [showTicket, setShowTicket] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);

  // Repair photos saved before signing in come back from the browser's storage
  useEffect(() => {
    if (!draft?.hasPhotos) return;
    let cancelled = false;
    loadDraftPhotos().then((files) => {
      if (cancelled) return;
      setPhotos(files.slice(0, MAX_REPAIR_PHOTOS).map(photoFrom));
      setRestoringPhotos(false);
    });
    return () => {
      cancelled = true;
    };
  }, [draft]);

  // The strings on offer, loaded again whenever the customer comes back to the tab (staff may have changed them)
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api.get("/bookings/strings").then(
        (d) => {
          if (cancelled) return;
          setStrings(d.strings);
          setGrips(d.grips || []);
          setStringsError("");
        },
        () => !cancelled && setStringsError("Can't load the strings right now. Please try again in a moment.")
      );
    load();
    const onShow = () => document.visibilityState === "visible" && load();
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [stringsVersion]);

  const service = SERVICES.find((s) => s.id === serviceId);
  const isRepair = isRepairService(serviceId);
  const mode = isRepair ? "repair" : "stringing";
  const itemWord = service.unit === "pair" ? "shoes" : "racket";

  const sportStrings = (strings ?? []).filter((s) => s.sport === sport);
  const sportGrips = grips.filter((g) => g.sport === sport);
  // Each racket's choice: racket 1 always, racket 2 when 2 rackets are booked. `offered` is the product with the
  // chosen colour (in stock), or null; `text` is "Yonex BG80 (White)"
  const offeredString = (name, colourId) => {
    const p = sportStrings.find((s) => s.name === name && s.available);
    const colour = p && pickColour(p, colourId);
    return colour ? { ...p, colour, text: `${p.name} (${colour.label})` } : null;
  };
  const sets = [
    { item, stringType, colourId: stringColour, tension, notes, grip: grip1, setGrip: setGrip1, setString: setStringType, setColour: setStringColour, setTension, setNotes },
    { item: item2, stringType: stringType2, colourId: stringColour2, tension: tension2, notes: notes2, grip: grip2, setGrip: setGrip2, setString: setStringType2, setColour: setStringColour2, setTension: setTension2, setNotes: setNotes2 },
  ]
    .slice(0, rackets)
    .map((s) => ({
      ...s,
      product: sportStrings.find((p) => p.name === s.stringType),
      offered: offeredString(s.stringType, s.colourId),
      gripChoice: s.grip.on ? chosenExtra(sportGrips, s.grip) : null, // the grip product + colour, or null
    }));
  const active = sets[Math.min(racketTab, sets.length - 1)];
  const stringOk = Boolean(sets[0].offered);
  const stringPrice = sets[0].offered?.price ?? 0;
  const allStringsOk = sets.every((s) => s.offered) && sets.every((s) => !s.grip.on || s.gripChoice);
  const gripsTotal = sets.reduce((sum, s) => sum + (s.gripChoice?.price ?? 0), 0);
  const stringsTotal = sets.reduce((sum, s) => sum + (s.offered?.price ?? 0), 0) + gripsTotal;
  const stringGone = strings !== null && active.stringType && !active.offered; // chosen (or pre-filled) but not available now
  const isRacketRepair = serviceId === "racketRepair";
  const repairIssue = isRacketRepair ? (cracks ? racketRepairIssue(cracks, { string: addString, grip: addGrip }) : "") : issue;
  // Racket repair extras: badminton strings / grips from the shop, each with a colour in stock
  const repairStrings = (strings ?? []).filter((s) => s.sport === "Badminton");
  const repairGrips = grips.filter((g) => g.sport === "Badminton");
  const stringExtra = addString ? chosenExtra(repairStrings, extraString) : null;
  const gripExtra = addGrip ? chosenExtra(repairGrips, extraGrip) : null;
  const extrasOk = (!addString || stringExtra) && (!addGrip || gripExtra);
  const extrasTotal = (stringExtra?.price ?? 0) + (gripExtra?.price ?? 0);
  const detailsOk = isRepair ? repairIssue && photos.length > 0 && extrasOk : allStringsOk && sets.every((s) => s.tension);
  const setText = (s) => (s.offered ? `${s.offered.text} · ${s.tension || "tension?"}` : "—");
  const scheduleOk = scheduleReady(schedule);
  const paymentsOff = !isRepair && paymentsEnabled === false;
  const canSubmit = isRepair ? detailsOk : detailsOk && scheduleOk && !paymentsOff;
  // What is still missing, in words: the phone bar shows it while the button is greyed out
  const blocker = canSubmit
    ? ""
    : isRepair
      ? !repairIssue
        ? "Choose what needs repair"
        : photos.length === 0
          ? "Add at least 1 photo"
          : "Choose the string / grip colour"
      : !allStringsOk
        ? rackets > 1 ? "Choose a string for each racket" : "Choose a string"
        : !sets.every((s) => s.tension)
          ? rackets > 1 ? "Choose a tension for each racket" : "Choose a tension"
          : !scheduleOk
            ? "Pick a drop-off day and time"
            : "Online payment isn't set up yet";

  // Rows that describe the job (used in the summary and the ticket)
  function detailRows() {
    // One item's name (a repair, or 1 racket); with 2 rackets each name sits under its own racket instead
    const itemRow = item.trim() && !(!isRepair && rackets > 1) ? [[service.unit === "pair" ? "Shoes" : "Racket", item.trim()]] : [];
    if (!isRepair) {
      return [
        ["Sport", sport],
        ["Rackets", String(rackets)],
        ...itemRow,
        // Each racket's string, then its notes right under it (only when the customer wrote something)
        ...(rackets > 1
          ? sets.flatMap((s, i) => [
              [`Racket ${i + 1}`, s.offered ? `${setText(s)} · ${rm(s.offered.price)}` : "—"],
              ...(s.gripChoice ? [[`Grip · racket ${i + 1}`, `${s.gripChoice.text} · ${rm(s.gripChoice.price)}`]] : []),
              ...(s.item.trim() ? [[`Model · racket ${i + 1}`, s.item.trim()]] : []),
              ...(s.notes.trim() ? [[`Notes · racket ${i + 1}`, s.notes.trim()]] : []),
            ])
          : [
              ["String", stringOk ? `${sets[0].offered.text} · ${rm(stringPrice)}` : "—"],
              ["Tension", tension || "—"],
              ...(sets[0].gripChoice ? [["Grip", `${sets[0].gripChoice.text} · ${rm(sets[0].gripChoice.price)}`]] : []),
              ...(notes.trim() ? [["Notes", notes.trim()]] : []),
            ]),
        ["Drop-off", schedule.date && schedule.time ? `${fmtDay(schedule.date)} · ${schedule.time}` : "—"],
        ["Pick-up", schedule.date && schedule.time ? pickupSummary(schedule, fmtDay) : "—"],
      ];
    }
    return [
      ...itemRow,
      ["Repair", repairIssue || "—"],
      ...(stringExtra ? [["New string", `${stringExtra.text} · ${rm(stringExtra.price)}`]] : []),
      ...(gripExtra ? [["New grip", `${gripExtra.text} · ${rm(gripExtra.price)}`]] : []),
      ["Photos", photos.length > 0 ? `${photos.length} added` : "—"],
      ["Date", "After you accept the price"],
    ];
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
    const remaining = MAX_REPAIR_PHOTOS - photos.length;
    if (remaining <= 0) {
      setPhotoError(`You can upload up to ${MAX_REPAIR_PHOTOS} photos.`);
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
      accepted.push(photoFrom(file));
    }
    if (files.length > remaining && !error) error = `Only ${MAX_REPAIR_PHOTOS} photos allowed — extra files were skipped.`;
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
    if (id === serviceId) return;
    setServiceId(id);
    setIssue("");
    setCracks(null);
    setAddString(false);
    setAddGrip(false);
    setNotes("");
    setSubmitError("");
    if (isRepairService(id) !== isRepair) {
      clearPhotos();
      setStringType("");
      setStringColour(null);
      setStringColour2(null);
      setTension("");
      setStringType2("");
      setTension2("");
      setNotes2("");
    }
  }

  function selectSport(s) {
    setSport(s);
    setStringType("");
    setStringColour(null);
    setStringColour2(null);
    setGrip1(NO_GRIP); // grips are per sport
    setGrip2(NO_GRIP);
    setTension("");
    setStringType2("");
    setTension2("");
  }

  // 2 rackets: racket 2 starts empty, so its string has to be picked (or copied with "Same as racket 1") before paying
  function chooseRackets(n) {
    setRackets(n);
    if (n === 1) setRacketTab(0);
  }

  // UC: Book a service — stringing is paid online, then booked; a repair is sent for review with its photos
  async function submit() {
    if (!canSubmit || submitting) return;
    if (!isLoggedIn) {
      setStage("login");
      return;
    }
    if (!isRepair) return startStringingPayment();
    setSubmitting(true);
    setSubmitError("");
    const form = new FormData();
    form.append("service", serviceId);
    form.append("item", item.trim());
    form.append("notes", notes.trim());
    if (isRepair) {
      if (isRacketRepair) {
        form.append("cracks", String(cracks));
        if (stringExtra) form.append("stringVariant", String(stringExtra.colour.id));
        if (gripExtra) form.append("gripVariant", String(gripExtra.colour.id));
      } else form.append("issue", issue);
      photos.forEach((ph) => form.append("photos", ph.file));
    } else {
      form.append("sport", sport);
      form.append("stringType", stringType);
      form.append("tension", tension);
    }
    try {
      const res = await api.upload("/bookings", form, { token });
      booked(res.booking);
    } catch (err) {
      showSubmitError(err);
    }
    setSubmitting(false);
  }

  // Stringing: the server checks the string and the time slot, then the Stripe payment step opens
  async function startStringingPayment() {
    setSubmitting(true);
    setSubmitError("");
    try {
      const intent = await startPayment(
        {
          purpose: "stringing",
          sport,
          stringVariant: sets[0].offered?.colour.id,
          tension,
          rackets,
          ...(rackets === 2 ? { stringVariant2: sets[1].offered?.colour.id, tension2, notes2: notes2.trim(), item2: item2.trim() } : {}),
          ...(sets[0].gripChoice ? { gripVariant: sets[0].gripChoice.colour.id } : {}),
          ...(rackets === 2 && sets[1].gripChoice ? { gripVariant2: sets[1].gripChoice.colour.id } : {}),
          item: item.trim(),
          notes: notes.trim(),
          ...scheduleFields(schedule),
        },
        token
      );
      setPayIntent(intent);
      setStage("pay");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      showSubmitError(err);
    }
    setSubmitting(false);
  }

  function booked(saved) {
    clearDraft();
    setRestored(false);
    setPayIntent(null);
    setBooking(saved);
    setStage("confirmed");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showSubmitError(err) {
    setSubmitError(err.status === 0 ? "Can't reach the shop's server right now. Please try again in a moment." : err.message);
    // A string went out of stock meanwhile: show the current list; otherwise the time filled up, so pick
    // again (the picker reloads full times for the new day)
    if (err.status === 409 && /string|grip|stock|run out/i.test(err.message)) setStringsVersion((n) => n + 1);
    else if (err.status === 409) setSchedule((s) => ({ ...s, time: null }));
  }

  // Keep everything (photos too) while the customer signs in, then come back here and carry on
  async function handleLoginContinue() {
    setSavingDraft(true);
    const hasPhotos = isRepair && photos.length > 0 && (await saveDraftPhotos(photos.map((p) => p.file)));
    saveDraft({
      serviceId,
      sport,
      stringType,
      tension,
      stringType2,
      stringColour,
      stringColour2,
      tension2,
      notes2,
      item2,
      rackets,
      issue,
      cracks,
      addString,
      addGrip,
      extraString,
      extraGrip,
      grip1,
      grip2,
      notes,
      item,
      hasPhotos,
      schedule:
        isRepair || !schedule.date
          ? null
          : { date: isoDay(schedule.date), time: schedule.time, pickupMode: schedule.pickupMode, pickup: schedule.pickup ? isoDay(schedule.pickup) : null, pickupTime: schedule.pickupTime },
    });
    navigate(`/account?next=${encodeURIComponent("/booking")}`);
  }

  function reset() {
    clearDraft();
    setRestored(false);
    setStringType("");
    setTension("");
    setStringType2("");
    setTension2("");
    setNotes2("");
    setRacketTab(0);
    setIssue("");
    setCracks(null);
    setAddString(false);
    setAddGrip(false);
    setExtraString({ sku: null, colour: null });
    setExtraGrip({ sku: null, colour: null });
    setStringColour(null);
    setStringColour2(null);
    setGrip1(NO_GRIP);
    setGrip2(NO_GRIP);
    setNotes("");
    setItem("");
    setItem2("");
    setRackets(1);
    clearPhotos();
    setSchedule(EMPTY_SCHEDULE);
    setShowTicket(false);
    setStage("form");
    setBooking(null);
    setPayIntent(null);
    setSubmitError("");
  }

  const amountLabel = isRepair ? "Price" : stage === "confirmed" ? "Paid online" : "Pay online now";
  const pickupPrice = scheduleFee(schedule); // same day RM 5, a chosen day RM 3, "when it's ready" free
  const amountValue = isRepair ? "After review" : rm(STRINGING.fee * rackets + stringsTotal + pickupPrice);
  const amountNote = isRepair
    ? `Usually from ${rm(service.fee)}${service.duration ? ` · takes ${service.duration}` : ""}`
    : [
        rackets > 1
          ? `${rackets} × ${rm(STRINGING.fee)} labour${stringsTotal - gripsTotal > 0 ? ` + ${rm(stringsTotal - gripsTotal)} strings` : ""}${gripsTotal > 0 ? ` + ${rm(gripsTotal)} grip${sets.filter((s) => s.gripChoice).length > 1 ? "s" : ""}` : ""}`
          : `(${rm(STRINGING.fee)} labour${stringOk ? ` + ${rm(stringPrice)} string` : ""}${gripsTotal > 0 ? ` + ${rm(gripsTotal)} grip` : ""})`,
        pickupPrice > 0 && `${rm(pickupPrice)} ${schedule.pickupMode === "same" ? "same-day pick-up" : "pick-up"}`,
      ]
        .filter(Boolean)
        .join(" + ");
  const ctaLabel = submitting ? (isRepair ? "Sending…" : "Booking…") : !isLoggedIn ? "Continue" : isRepair ? "Send for review" : "Continue to payment";

  // ===================================================================
  // STAGE: CONFIRMED
  // ===================================================================
  // ===================================================================
  // STAGE: PAY (stringing) — the booking is checked; it is made once Stripe takes the payment
  // ===================================================================
  function renderPay() {
    return (
      <div className="bk-pay-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.45fr) minmax(0, 1fr)", gap: "1.5rem", alignItems: "start" }}>
        <div className="bk-pay-summary" style={{ ...cardStyle, padding: "1.5rem 1.75rem", order: 2, position: "sticky", top: 84 }}>
          <p style={eyebrowStyle}>Your booking</p>
          <div style={{ marginTop: 10 }}>
            <TicketRow label="Service" value={service.label} />
            {detailRows().map(([k, v]) => (
              <TicketRow key={k} label={k} value={v} />
            ))}
            <TicketRow label="To pay" value={rm(Number(payIntent.amount))} bold last />
          </div>
          <p style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.muted, margin: "14px 0 0" }}>
            <Icon name="lock" size={14} /> Secure payment by Stripe · we never see your card number
          </p>
        </div>
        <div style={{ ...cardStyle, padding: "1.5rem 1.75rem", order: 1 }}>
          <p style={{ ...eyebrowStyle, color: T.brand }}>Last step</p>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: T.ink, margin: "6px 0 4px" }}>Pay for your stringing</h2>
          <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1rem" }}>Your time is checked. It&apos;s booked as soon as the payment goes through.</p>
          <div className="bk-noshow-pay" style={{ marginBottom: "1.25rem" }}>
            <Callout tone="warning" icon="alert" title="Please come at your drop-off time">
              If you don&apos;t bring your {rackets > 1 ? "rackets" : "racket"} in on {fmtDay(schedule.date)} at {schedule.time}, the {rm(STRINGING.fee * rackets)} labour
              {rackets > 1 ? ` (${rackets} × ${rm(STRINGING.fee)})` : ""} is kept because the hour is held for you. We then cancel the booking and refund the other{" "}
              {rm(Math.max(0, Number(payIntent.amount) - STRINGING.fee * rackets))} (string{pickupPrice > 0 ? " and pick-up" : ""}).
            </Callout>
          </div>
          <StripePayment
            intent={payIntent}
            onPaid={(result) => booked(result.booking)}
            onBack={() => {
              setPayIntent(null);
              setStage("form");
            }}
            backLabel="Change booking"
          />
        </div>
      </div>
    );
  }

  function renderConfirmed() {
    return (
      <div style={{ maxWidth: 540, margin: "0 auto" }}>
        <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "2rem 1.75rem 1.75rem", textAlign: "center" }}>
            <div
              className="bk-pop"
              style={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                background: isRepair ? T.brandSoft : T.successSoft,
                color: isRepair ? T.brand : T.success,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 1rem",
              }}
            >
              <Icon name={isRepair ? "camera" : "check"} size={30} strokeWidth={2.5} />
            </div>
            <h2 style={{ fontSize: 24, fontWeight: 700, color: T.ink, margin: "0 0 6px", letterSpacing: "-0.01em" }}>
              {isRepair ? "Photos sent for review" : "Booking confirmed"}
            </h2>
            <p style={{ fontSize: 14, color: T.muted, margin: 0 }}>
              {isRepair ? "We'll check them and send you a price, usually within 1 working day." : "VSE Sport Centre · Parit Raja"}
            </p>

            <div style={{ marginTop: "1.5rem", background: T.subtle, border: `1px dashed ${T.lineStrong}`, borderRadius: 14, padding: "1rem" }}>
              <p style={eyebrowStyle}>{isRepair ? "Request code" : "Booking code"}</p>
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
              <p style={{ color: T.muted, fontSize: 12, margin: 0 }}>{isRepair ? "Keep it for your records" : `Show this code when you drop off your ${rackets > 1 ? "rackets" : "racket"}`}</p>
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

          <div style={{ padding: "1.5rem 1.75rem 1.75rem" }}>
            <TicketRow label="Service" value={service.label} />
            {detailRows().map(([k, v]) => (
              <TicketRow key={k} label={k} value={v} />
            ))}
            <TicketRow label={amountLabel} value={amountValue} bold last />

            {isRepair ? (
              <>
                {photos.length > 0 && (
                  <div style={{ display: "flex", gap: 8, margin: "1rem 0 0" }}>
                    {photos.map((p) => (
                      <img key={p.id} src={p.url} alt={p.name} style={thumbStyle(48)} />
                    ))}
                  </div>
                )}
                <ol style={{ margin: "1.25rem 0", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
                  <NextStep n={1} done title="Photos sent" text="Don't bring your item yet." />
                  <NextStep n={2} title="We send you a price" text="You get a notification and an email." />
                  <NextStep n={3} title="Accept and pick a date" text="Choose your drop-off time and pick-up day in My Profile → History." />
                  <NextStep n={4} title="Drop off, then collect" text="We tell you at every step. You pay the price online when you accept it." />
                </ol>
              </>
            ) : (
              <p style={{ color: T.muted, fontSize: 13, textAlign: "center", margin: "1.25rem 0", lineHeight: 1.6 }}>
                Bring your {rackets > 1 ? `${rackets} rackets` : "racket"} at the drop-off time and show this code.{" "}
                {schedule.pickupMode === "same"
                  ? `Same-day priority: collect from ${schedule.pickupTime} today`
                  : schedule.pickupMode === "choose"
                    ? `Collect on ${fmtDay(schedule.pickup, { weekday: "long", day: "numeric", month: "long" })} at ${schedule.pickupTime}`
                    : "We'll tell you when it's ready to collect"}{" "}
                — it's already paid{booking?.cardLast4 ? ` (card ending ${booking.cardLast4})` : ""}. We'll notify you at every step — follow it under{" "}
                <strong>My Profile → History</strong>.
              </p>
            )}

            {!isRepair && booking && (
              <button className="bk-btn-primary" onClick={() => setShowTicket(true)} style={{ ...primaryButton(false), marginBottom: 10 }}>
                <Icon name="ticket" size={18} />
                View &amp; download ticket
              </button>
            )}
            <button
              className={isRepair ? "bk-btn-primary" : "bk-btn-secondary"}
              onClick={() => navigate(`/profile?tab=history&booking=${booking?.code ?? ""}`)}
              style={isRepair ? primaryButton(false) : secondaryButton}
            >
              {isRepair ? "Follow this request" : "Track this booking"}
              <Icon name="arrowRight" size={18} />
            </button>
            <button className="bk-btn-secondary" onClick={reset} style={{ ...secondaryButton, marginTop: 10 }}>
              {isRepair ? "Send another repair" : "Make another booking"}
            </button>
          </div>
        </div>
        {showTicket && booking && <TicketModal booking={booking} onClose={() => setShowTicket(false)} />}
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
          <h2 style={{ ...headingStyle, marginTop: "1rem" }}>Sign in to continue</h2>
          <p style={{ color: T.muted, fontSize: 14, margin: "6px 0 1.5rem", lineHeight: 1.6 }}>
            Sign in or create a customer account so we can save your {isRepair ? "repair request" : "booking"} and notify you.
            We&apos;ll bring you straight back here with everything you entered{isRepair ? ", photos included" : ""}, ready to{" "}
            {isRepair ? "send" : "confirm"}.
          </p>
          <button className="bk-btn-primary" onClick={handleLoginContinue} disabled={savingDraft} style={primaryButton(savingDraft)}>
            {savingDraft ? "One moment…" : "Sign in or create an account"}
            <Icon name="arrowRight" size={18} />
          </button>
          <button className="bk-btn-secondary" onClick={() => setStage("form")} style={{ ...secondaryButton, marginTop: 10 }}>
            <Icon name="arrowLeft" size={16} />
            Back
          </button>
        </div>
        <SummaryCard service={service} rows={detailRows()} photos={isRepair ? photos : []} amountLabel={amountLabel} amount={amountValue} amountNote={amountNote} />
      </div>
    );
  }

  // ===================================================================
  // STAGE: FORM (default)
  // ===================================================================
  function renderForm() {
    return (
      <>
        {/* Back from signing in: say the form is as they left it */}
        {restored && isLoggedIn && (
          <div className="bk-fade" style={{ marginBottom: "1.25rem" }}>
            <Callout tone="success" icon="check" title={`Welcome back, ${callName(user)}`}>
              {isRepair
                ? restoringPhotos
                  ? "Bringing back your photos…"
                  : `Your repair request is just as you left it${photos.length ? `, with your ${photos.length} photo${photos.length === 1 ? "" : "s"}` : ""}. Check it and press Send for review.`
                : schedule.time
                  ? "Your booking is just as you left it. Check it and press Confirm booking."
                  : "Your choices are just as you left them. Pick a drop-off time, then press Confirm booking."}
            </Callout>
          </div>
        )}

        {/* Which kind of job: they're booked differently */}
        <div className="bk-paths" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: "1.25rem" }}>
          <PathCard
            selected={!isRepair}
            icon="string"
            title="Racket stringing"
            text="Choose your string and drop-off time. Pick-up is optional. Booked straight away."
            price={`from ${rm(STRINGING.fee)} + string`}
            onClick={() => selectService("stringing")}
          />
          <PathCard
            selected={isRepair}
            icon="camera"
            title="Repair a racket or shoes"
            text="Send photos first. We reply with a price, then you pick a date."
            price={`from ${rm(Math.min(...REPAIRS.map((s) => s.fee)))}`}
            onClick={() => selectService(isRepair ? serviceId : "racketRepair")}
          />
        </div>

        <div className="bk-grid" style={twoColumnGrid}>
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", minWidth: 0 }}>
            {isRepair ? renderRepairSections() : renderStringingSections()}
          </div>

          <SummaryCard
            sticky
            service={service}
            rows={detailRows()}
            photos={isRepair ? photos : []}
            amountLabel={amountLabel}
            amount={amountValue}
            amountNote={amountNote}
          >
            {submitError && (
              <div style={{ marginTop: 12 }}>
                <Callout tone="danger" icon="alert">{submitError}</Callout>
              </div>
            )}
            {paymentsOff && (
              <div style={{ marginTop: "1.25rem" }}>
                <Callout tone="warning" icon="alert" title="Payments are offline">
                  Stringing is paid online when you book, and online payment isn&apos;t set up yet. Please try again later or call the shop. Repair requests still work.
                </Callout>
              </div>
            )}
            <button className="bk-btn-primary bk-card-cta" onClick={submit} disabled={!canSubmit || submitting} style={{ ...primaryButton(!canSubmit || submitting), marginTop: "1.25rem" }}>
              {ctaLabel}
              <Icon name="arrowRight" size={18} />
            </button>
            {isRepair && photos.length === 0 && !restoringPhotos && (
              <div style={{ marginTop: 12 }}>
                <Callout tone="warning" icon="camera">
                  Add at least 1 photo so we can check the damage.
                </Callout>
              </div>
            )}
            <p style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 12, color: T.muted, margin: "12px 0 0", textAlign: "center" }}>
              <Icon name="wallet" size={14} />
              {isRepair ? "Nothing to pay now · no date needed yet" : "Paid securely online with Stripe in the next step"}
            </p>
          </SummaryCard>
        </div>

        {/* Mobile: sticky bottom bar with the amount + CTA */}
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
            background: T.surface,
            backdropFilter: "blur(10px)",
            borderTop: `1px solid ${T.line}`,
            boxShadow: "0 -6px 20px rgba(15, 23, 42, 0.06)",
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 12, fontWeight: blocker ? 600 : 400, color: blocker ? T.warningText : T.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{blocker || service.label}</p>
            <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: T.ink }}>{amountValue}</p>
          </div>
          <button className="bk-btn-primary" onClick={submit} disabled={!canSubmit || submitting} style={{ ...primaryButton(!canSubmit || submitting), width: "auto", padding: "12px 20px" }}>
            {ctaLabel}
            <Icon name="arrowRight" size={18} />
          </button>
        </div>
      </>
    );
  }

  function renderStringingSections() {
    return (
      <>
        <Section step={1} title="Your racket" hint="Badminton or tennis — we string both in the shop.">
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            <div>
              <span style={labelStyle}>How many rackets?</span>
              <div style={chipRow}>
                {[1, 2].map((n) => (
                  <Chip key={n} selected={rackets === n} onClick={() => chooseRackets(n)}>
                    {n} racket{n > 1 ? "s" : ""}
                  </Chip>
                ))}
              </div>
              <p style={{ fontSize: 12.5, color: T.muted, margin: "8px 0 0" }}>
                {rackets > 1 ? "Each racket can have its own string and tension (choose them below)." : "Bringing 2? Each can have its own string and tension."} Stringing 3 or more? Book another hour for the rest.
              </p>
            </div>
            <div>
              <span style={labelStyle}>Sport</span>
              <div style={chipRow}>
                {["Badminton", "Tennis"].map((s) => (
                  <Chip key={s} selected={sport === s} onClick={() => selectSport(s)}>
                    {s}
                  </Chip>
                ))}
              </div>
            </div>
            {/* One name box per racket (optional), so 2 rackets can be told apart */}
            <div className="bk-racket-names" style={{ display: "grid", gridTemplateColumns: rackets > 1 ? "1fr 1fr" : "1fr", gap: 12 }}>
              {sets.map((s, i) => (
                <Field
                  key={i}
                  label={
                    <>
                      {rackets > 1 ? `Racket ${i + 1} model` : "Racket model"} <span style={{ color: T.faint, fontWeight: 400 }}>(optional)</span>
                    </>
                  }
                  icon={sport === "Tennis" ? "tennis" : "racket"}
                  placeholder={i === 1 ? (sport === "Tennis" ? "e.g. Babolat Pure Aero" : "e.g. Victor Thruster K 9000") : sport === "Tennis" ? "e.g. Wilson Blade 98" : "e.g. Yonex Astrox 77 Pro"}
                  maxLength={100}
                  value={s.item}
                  onChange={(e) => (i === 0 ? setItem : setItem2)(e.target.value)}
                />
              ))}
            </div>
          </div>
        </Section>

        <Section step={2} title="String & tension" hint={`Stringing is ${rm(STRINGING.fee)} labour per racket plus the string you pick. Then choose the tension that suits your level.`}>
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
            {rackets > 1 && (
              <div role="tablist" aria-label="Racket" className="bk-racket-tabs" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {sets.map((s, i) => {
                  const on = active === s;
                  return (
                    <button
                      key={i}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      aria-label={`Racket ${i + 1}`}
                      onClick={() => setRacketTab(i)}
                      className="bk-racket-tab"
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderRadius: 12,
                        border: `1.5px solid ${on ? T.brand : T.line}`,
                        background: on ? T.brandSoft : T.surface,
                        boxShadow: on ? `0 0 0 3px ${T.brandRing}` : "none",
                        cursor: "pointer",
                        font: "inherit",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: T.ink }}>
                        <Icon name={s.offered && s.tension ? "check" : "racket"} size={15} style={{ color: s.offered && s.tension ? T.success : T.brand }} />
                        Racket {i + 1}
                      </span>
                      <span style={{ display: "block", fontSize: 12, color: T.muted, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {s.offered ? setText(s) : "Choose a string"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {rackets > 1 && racketTab === 1 && sets[0].offered && (stringType2 !== stringType || tension2 !== tension || sets[1].offered?.colour.id !== sets[0].offered.colour.id) && (
              <button
                type="button"
                className="bk-btn-secondary"
                onClick={() => {
                  setStringType2(stringType);
                  setStringColour2(sets[0].offered?.colour.id ?? null);
                  setTension2(tension);
                }}
                style={{ ...secondaryButton, width: "auto", alignSelf: "flex-start", padding: "8px 14px", fontSize: 13 }}
              >
                <Icon name="copy" size={15} />
                Same as racket 1
              </button>
            )}
            {racketTab === 0 && presetString && stringOk && stringType === presetString && tension === presetTension && (
              <Callout tone="info" icon="sparkles" title="Pre-filled from your racket recommendation">
                You can still change the string or tension below.
              </Callout>
            )}
            <div>
              <span style={labelStyle}>{rackets > 1 ? `String for racket ${racketTab + 1}` : "String"}</span>
              {stringsError ? (
                <Callout tone="danger" icon="alert">{stringsError}</Callout>
              ) : strings === null ? (
                <p style={{ margin: 0, fontSize: 13, color: T.muted }}>Loading strings…</p>
              ) : sportStrings.length === 0 ? (
                <Callout tone="warning" icon="info">
                  No {sport.toLowerCase()} strings are on offer right now. Please call the shop.
                </Callout>
              ) : (
                <StringDropdown
                  label={rackets > 1 ? `String for racket ${racketTab + 1}` : "String"}
                  strings={sportStrings}
                  value={active.stringType}
                  onChange={(name) => {
                    active.setString(name);
                    active.setColour(null);
                  }}
                />
              )}
              {active.offered && (
                <div className="bk-colour" style={{ marginTop: 12, maxWidth: 320 }}>
                  <Select
                    label={rackets > 1 ? `Colour for racket ${racketTab + 1}` : "Colour"}
                    aria-label={rackets > 1 ? `Colour for racket ${racketTab + 1}` : "String colour"}
                    value={String(active.offered.colour.id)}
                    onChange={(v) => active.setColour(Number(v))}
                    options={colourOptions(active.product)}
                  />
                </div>
              )}
              {stringGone && (
                <div style={{ marginTop: 10 }}>
                  <Callout tone="warning" icon="alert">
                    {active.stringType} isn't available right now. Please choose another string.
                  </Callout>
                </div>
              )}
            </div>
            <TensionGuide sport={sport} value={active.tension} onChange={active.setTension} label={rackets > 1 ? `Tension for racket ${racketTab + 1}` : "Tension"} />
            <div className="bk-grip">
              <span style={labelStyle}>
                {rackets > 1 ? `Grip for racket ${racketTab + 1}` : "Grip"} <span style={{ color: T.faint, fontWeight: 400 }}>(optional, 1 per racket)</span>
              </span>
              <div style={{ maxWidth: 420 }}>
                <AddOn
                  icon="racket"
                  title="Add grip"
                  text={`Put a new grip on ${rackets > 1 ? `racket ${racketTab + 1}` : "the racket"} while it's here.`}
                  selected={active.grip.on}
                  onClick={() => active.setGrip((g) => ({ ...g, on: !g.on }))}
                  products={sportGrips}
                  onChoose={(c) => active.setGrip({ on: true, ...c })}
                  chosen={active.gripChoice}
                  kind="grip"
                />
              </div>
            </div>
            <Field
              multiline
              rows={2}
              label={
                <>
                  {rackets > 1 ? `Notes for racket ${racketTab + 1}` : "Notes"} <span style={{ color: T.faint, fontWeight: 400 }}>(optional)</span>
                </>
              }
              maxLength={500}
              value={active.notes}
              onChange={(e) => active.setNotes(e.target.value)}
              placeholder={racketTab === 1 ? "e.g. Please also replace the grommets." : "e.g. Please also change the grip."}
            />
          </div>
        </Section>

        <Section step={3} title="Drop-off & pick-up" hint="Open Monday to Saturday, 11 AM – 7 PM (lunch break 12 – 1 PM).">
          <SchedulePicker rackets={rackets} minDays={0} value={schedule} onChange={setSchedule} />
        </Section>
      </>
    );
  }

  function renderRepairSections() {
    return (
      <>
        <Section step={1} title="What needs repairing?" hint="We'll price it from your photos — no date needed yet.">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 12 }}>
            {REPAIRS.map((s) => (
              <ServiceCard key={s.id} service={s} selected={serviceId === s.id} onClick={() => selectService(s.id)} />
            ))}
          </div>
          {service.duration && (
            <div style={{ marginTop: "1rem" }}>
              <Callout icon="bell">
                This repair takes {service.duration}. There&apos;s no pick-up date to choose: we&apos;ll notify you when it&apos;s ready to collect.
              </Callout>
            </div>
          )}
          <div style={{ marginTop: "1.25rem" }}>
            <Field
              label={
                <>
                  Your {itemWord} <span style={{ color: T.faint, fontWeight: 400 }}>(optional)</span>
                </>
              }
              icon={service.icon}
              placeholder={service.unit === "pair" ? "e.g. Yonex Power Cushion 65 Z, UK 8" : "e.g. Yonex Astrox 77 Pro"}
              maxLength={100}
              value={item}
              onChange={(e) => setItem(e.target.value)}
            />
          </div>
        </Section>

        <Section step={2} title="Show us the damage" hint="Clear photos help us give you the right price.">
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            {isRacketRepair ? (
              <div>
                <span style={labelStyle}>How many cracks in the frame?</span>
                <div style={chipRow}>
                  {[1, 2].map((n) => (
                    <Chip key={n} selected={cracks === n} onClick={() => setCracks(n)}>
                      {n} crack{n === 1 ? "" : "s"}
                    </Chip>
                  ))}
                </div>
                <p className="bk-crack-note" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.muted, margin: "8px 0 0" }}>
                  <Icon name="info" size={13} style={{ flexShrink: 0 }} /> We repair cracked frames only, with up to {MAX_FRAME_CRACKS} cracks. More than {MAX_FRAME_CRACKS} can&apos;t be repaired safely.
                </p>
              </div>
            ) : (
              <div>
                <span style={labelStyle}>What's wrong?</span>
                <div style={chipRow}>
                  {REPAIR_ISSUES[serviceId].map((i) => (
                    <Chip key={i} selected={issue === i} onClick={() => setIssue(i)}>
                      {i}
                    </Chip>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                <span style={labelStyle}>
                  Photos of your {itemWord} <span style={{ color: T.danger }}>*</span>
                </span>
                <span style={{ fontSize: 12, color: T.muted, fontWeight: 500 }}>
                  {photos.length} of {MAX_REPAIR_PHOTOS}
                </span>
              </div>
              <p style={{ fontSize: 13, color: T.muted, margin: "0 0 10px", lineHeight: 1.5 }}>{PHOTO_HINTS[serviceId]}</p>

              <div className="bk-photos" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))", gap: 10 }}>
                {photos.map((p) => (
                  <div key={p.id} style={{ position: "relative" }}>
                    <img src={p.url} alt={p.name} style={{ ...thumbStyle(104), width: "100%", height: "auto", aspectRatio: "1" }} />
                    <button type="button" onClick={() => removePhoto(p.id)} aria-label={`Remove ${p.name}`} style={removePhotoButton}>
                      <Icon name="x" size={13} strokeWidth={2.5} />
                    </button>
                  </div>
                ))}
                {photos.length < MAX_REPAIR_PHOTOS && (
                  <label
                    className="bk-drop"
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handlePhotoDrop}
                    style={{
                      gridColumn: photos.length === 0 ? "1 / -1" : undefined,
                      aspectRatio: photos.length === 0 ? undefined : "1",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      border: `1.5px dashed ${dragOver ? T.brand : T.lineStrong}`,
                      background: dragOver ? T.brandSoft : T.subtle,
                      borderRadius: 14,
                      padding: photos.length === 0 ? "1.75rem 1rem" : "0.5rem",
                      cursor: "pointer",
                      textAlign: "center",
                      transition: "border-color .15s ease, background .15s ease",
                    }}
                  >
                    <span style={uploadIcon}>
                      <Icon name={photos.length === 0 ? "upload" : "plus"} size={20} />
                    </span>
                    {photos.length === 0 ? (
                      <>
                        <span style={{ fontSize: 14, fontWeight: 500, color: T.text }}>
                          <span style={{ color: T.brand, fontWeight: 600 }}>Click to upload</span> or drag and drop
                        </span>
                        <span style={{ fontSize: 12, color: T.muted }}>
                          Up to {MAX_REPAIR_PHOTOS} photos · JPG, PNG or WebP, {MAX_PHOTO_MB} MB each
                        </span>
                      </>
                    ) : (
                      <span style={{ fontSize: 12, color: T.brand, fontWeight: 600 }}>Add photo</span>
                    )}
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handlePhotoChange} style={{ display: "none" }} />
                  </label>
                )}
              </div>

              {photoError && (
                <div style={{ marginTop: 10 }}>
                  <Callout tone="danger" icon="alert">{photoError}</Callout>
                </div>
              )}
            </div>

            <Field
              multiline
              label={
                <>
                  Describe the damage <span style={{ color: T.faint, fontWeight: 400 }}>(optional)</span>
                </>
              }
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Cracked after hitting the net post; the crack is about 2 cm near the top."
            />
          </div>
        </Section>

        {isRacketRepair && (
          <Section step={3} title="Add string or grip?" hint="Optional. Pick the brand and colour; what's in stock in our shop is shown.">
            <div className="bk-addons" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <AddOn
                icon="string"
                title="Add string"
                text="Restring the racket after the repair."
                selected={addString}
                onClick={() => setAddString((v) => !v)}
                products={repairStrings}
                choice={extraString}
                onChoose={setExtraString}
                chosen={stringExtra}
                kind="string"
              />
              <AddOn
                icon="racket"
                title="Add grip"
                text="Put a new grip on the handle."
                selected={addGrip}
                onClick={() => setAddGrip((v) => !v)}
                products={repairGrips}
                choice={extraGrip}
                onChoose={setExtraGrip}
                chosen={gripExtra}
                kind="grip"
              />
            </div>
            {extrasTotal > 0 && (
              <p style={{ margin: "12px 0 0", fontSize: 13, color: T.muted }}>
                Extras: <strong style={{ color: T.ink }}>{rm(extrasTotal)}</strong>, added to the repair price we send you.
              </p>
            )}
          </Section>
        )}
      </>
    );
  }

  let content;
  if (stage === "confirmed") content = renderConfirmed();
  else if (stage === "login") content = renderLogin();
  else if (stage === "pay" && payIntent) content = renderPay();
  else content = renderForm();

  return (
    <div className="bk-root" data-stage={stage} style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1.5rem 3rem" }}>
      <header style={{ marginBottom: "1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "1rem", flexWrap: "wrap", marginBottom: "1.25rem" }}>
          <div>
            <p style={{ ...eyebrowStyle, color: T.brand }}>Service booking</p>
            <h1 style={{ fontSize: 30, fontWeight: 700, color: T.ink, margin: "6px 0 6px", letterSpacing: "-0.02em" }}>Book a service</h1>
            <p style={{ color: T.muted, fontSize: 15, margin: 0 }}>Book racket stringing, or send photos of a repair for a price.</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <MetaPill icon="clock">Mon – Sat · 11 AM – 7 PM</MetaPill>
            <MetaPill icon="pin">Parit Raja</MetaPill>
          </div>
        </div>
        {stage === "form" && (
          <p
            className="bk-hour-note"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              margin: 0,
              padding: "7px 12px",
              borderRadius: 10,
              background: TONES.info.bg,
              border: `1px solid ${TONES.info.border}`,
              color: TONES.info.color,
              fontSize: 13,
              lineHeight: 1.4,
            }}
          >
            <Icon name="info" size={15} style={{ flexShrink: 0 }} />
            <span>
              <strong>Max {SLOT_CAPACITY} rackets per drop-off hour</strong>, one customer per hour. 3 or more? Book another hour.
            </span>
          </p>
        )}
        {stage === "form" && (
          <p
            className="bk-hour-note bk-noshow-note"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              margin: "8px 0 0",
              padding: "7px 12px",
              borderRadius: 10,
              background: TONES.warning.bg,
              border: `1px solid ${TONES.warning.border}`,
              color: TONES.warning.color,
              fontSize: 13,
              lineHeight: 1.4,
            }}
          >
            <Icon name="alert" size={15} style={{ flexShrink: 0 }} />
            <span>
              <strong>Missed your stringing drop-off?</strong> The {rm(STRINGING.fee)} labour per racket is kept, as the hour was held for you. We cancel the booking and refund the string price.
            </span>
          </p>
        )}
      </header>

      <div key={`${stage}-${mode}`} className="bk-fade">
        {content}
      </div>

      <style>{BOOKING_CSS}</style>
    </div>
  );
}

// ===================================================================
// Presentational helpers
// ===================================================================

function PathCard({ selected, icon, title, text, price, onClick }) {
  return (
    <button
      type="button"
      className="bk-card"
      aria-pressed={selected}
      onClick={onClick}
      style={{
        display: "flex",
        gap: 14,
        alignItems: "flex-start",
        textAlign: "left",
        background: selected ? T.brandSoft : T.surface,
        border: `1.5px solid ${selected ? T.brand : T.line}`,
        borderRadius: 16,
        padding: "1.1rem 1.25rem",
        cursor: "pointer",
        boxShadow: selected ? `0 0 0 4px ${T.brandRing}` : "none",
        transition: "border-color .15s ease, transform .15s ease, box-shadow .15s ease",
      }}
    >
      <span
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          flexShrink: 0,
          background: selected ? T.brand : T.brandSoft,
          color: selected ? "#fff" : T.brand,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={icon} size={22} />
      </span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 16, fontWeight: 700, color: T.ink }}>{title}</span>
        <span style={{ display: "block", fontSize: 13, color: T.muted, marginTop: 2, lineHeight: 1.45 }}>{text}</span>
        <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: T.ink, marginTop: 6 }}>{price}</span>
      </span>
    </button>
  );
}

function ServiceCard({ service: s, selected, onClick }) {
  return (
    <button
      type="button"
      className="bk-card"
      aria-pressed={selected}
      onClick={onClick}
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
        }}
      >
        <Icon name={s.icon} size={22} />
      </span>
      <span style={{ fontWeight: 600, fontSize: 14, color: T.ink, lineHeight: 1.3 }}>{s.label}</span>
      <span style={{ fontSize: 12, color: T.muted }}>{s.desc}</span>
      {s.duration && (
        <span style={{ fontSize: 12, color: T.muted, display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Icon name="clock" size={12} /> Takes {s.duration}
        </span>
      )}
      <span style={{ fontSize: 13, fontWeight: 600, color: T.muted, marginTop: 8 }}>from RM {s.fee.toFixed(2)}</span>
      {selected && (
        <span style={{ position: "absolute", top: 10, right: 10, width: 22, height: 22, borderRadius: "50%", background: T.brand, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon name="check" size={13} strokeWidth={3} />
        </span>
      )}
    </button>
  );
}

// An optional extra for a racket repair: a tick card, then (when ticked) the brand and the colour from the shop's stock
function AddOn({ icon, title, text, selected, onClick, products, onChoose, chosen, kind }) {
  const product = chosen ? products.find((p) => p.sku === chosen.sku) : null;
  return (
    <div className="bk-addon-box" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <AddOnToggle icon={icon} title={title} text={text} selected={selected} onClick={onClick} />
      {selected &&
        (products.some((p) => p.available) ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "0 2px" }}>
            <Select
              label="Brand"
              aria-label={`${title}: brand`}
              value={chosen?.sku ?? ""}
              onChange={(sku) => onChoose({ sku, colour: null })}
              options={products.map((p) => ({ value: p.sku, label: `${p.name} · RM ${p.price.toFixed(2)}${p.available ? "" : " (out of stock)"}`, disabled: !p.available }))}
            />
            {product && (
              <Select
                label="Colour"
                aria-label={`${title}: colour`}
                value={String(chosen.colour.id)}
                onChange={(v) => onChoose({ sku: product.sku, colour: Number(v) })}
                options={colourOptions(product)}
              />
            )}
          </div>
        ) : (
          <Callout tone="warning" icon="info">
            No {kind === "grip" ? "grips" : "strings"} in stock right now. Untick it, or describe what you want in the notes.
          </Callout>
        ))}
    </div>
  );
}

// The first colour in stock, or the chosen one when it still is
function pickColour(product, colourId) {
  const inStock = product.colours.filter((c) => c.stock > 0);
  return inStock.find((c) => c.id === colourId) ?? inStock[0] ?? null;
}

// The repair extra the customer picked (or the first one in stock): { sku, price, colour, text } or null
function chosenExtra(products, choice) {
  const available = products.filter((p) => p.available);
  const product = available.find((p) => p.sku === choice.sku) ?? available[0];
  const colour = product && pickColour(product, choice.colour);
  return colour ? { sku: product.sku, price: product.price, colour, text: `${product.name} (${colour.label})` } : null;
}

// A product's colours for a dropdown: out-of-stock ones shown but disabled
function colourOptions(product) {
  return (product?.colours ?? []).map((c) => ({
    value: String(c.id),
    label: c.stock > 0 ? `${c.label}${c.stock <= 3 ? ` · only ${c.stock} left` : ""}` : `${c.label} (out of stock)`,
    disabled: c.stock < 1,
  }));
}

function AddOnToggle({ icon, title, text, selected, onClick }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      aria-label={title}
      onClick={onClick}
      className="bk-addon"
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 12,
        textAlign: "left",
        padding: "0.9rem 1rem",
        borderRadius: 12,
        cursor: "pointer",
        font: "inherit",
        background: selected ? T.brandSoft : T.surface,
        border: `1.5px solid ${selected ? T.brand : T.line}`,
        boxShadow: selected ? `0 0 0 4px ${T.brandRing}` : "none",
        transition: "border-color .15s ease, box-shadow .15s ease",
      }}
    >
      <span
        style={{
          width: 20,
          height: 20,
          marginTop: 1,
          borderRadius: 6,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: selected ? T.brand : T.surface,
          border: `1.5px solid ${selected ? T.brand : T.lineStrong}`,
          color: "#fff",
        }}
      >
        {selected && <Icon name="check" size={13} strokeWidth={3} />}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 600, color: T.ink }}>
          <Icon name={icon} size={16} style={{ color: T.brand }} /> {title}
        </span>
        <span style={{ display: "block", fontSize: 12, color: T.muted, marginTop: 2, lineHeight: 1.45 }}>{text}</span>
      </span>
    </button>
  );
}

function NextStep({ n, done, title, text }) {
  return (
    <li style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
      <span
        style={{
          width: 26,
          height: 26,
          borderRadius: "50%",
          flexShrink: 0,
          background: done ? T.success : T.subtle,
          color: done ? "#fff" : T.muted,
          border: done ? "none" : `1px solid ${T.line}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
          fontWeight: 700,
        }}
      >
        {done ? <Icon name="check" size={14} strokeWidth={3} /> : n}
      </span>
      <span>
        <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: T.ink }}>{title}</span>
        <span style={{ display: "block", fontSize: 13, color: T.muted }}>{text}</span>
      </span>
    </li>
  );
}

// The string picker as a dropdown button: shows the chosen string (or "Choose a string"); clicking opens the list of
// strings (StringCard rows, out-of-stock ones disabled). Picking one closes it; a click outside or Esc closes it too.
function StringDropdown({ label, strings, value, onChange }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const chosen = strings.find((s) => s.available && s.name === value);
  const inStock = (s) => s.colours.filter((c) => c.stock > 0).length;

  useEffect(() => {
    if (!open) return;
    const away = (e) => wrap.current && !wrap.current.contains(e.target) && setOpen(false);
    const esc = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      wrap.current?.querySelector(".bk-string-toggle")?.focus();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("touchstart", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("touchstart", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={wrap} style={{ position: "relative", maxWidth: 520 }}>
      <button
        type="button"
        className="bk-string-toggle"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${chosen ? `${chosen.brand} ${chosen.name}` : "choose a string"}`}
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 12px",
          textAlign: "left",
          borderRadius: 12,
          font: "inherit",
          cursor: "pointer",
          background: chosen ? T.brandSoft : T.surface,
          border: `1.5px solid ${open || chosen ? T.brand : T.lineStrong}`,
          boxShadow: open ? `0 0 0 3px ${T.brandRing}` : "none",
          transition: "border-color .12s ease, box-shadow .12s ease",
        }}
      >
        <span
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: chosen ? T.brand : T.brandSoft,
            color: chosen ? "#fff" : T.brand,
          }}
        >
          <Icon name={chosen ? "check" : "string"} size={17} strokeWidth={chosen ? 2.5 : 1.75} />
        </span>
        <span style={{ minWidth: 0, flex: 1 }}>
          {chosen ? (
            <>
              <span style={{ display: "block", fontSize: 10.5, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: T.muted }}>{chosen.brand}</span>
              <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: T.ink }}>{chosen.name}</span>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, marginTop: 1 }}>
                <span style={{ color: T.success }}>
                  In stock · {inStock(chosen)} colour{inStock(chosen) === 1 ? "" : "s"}
                </span>
                <span style={{ fontWeight: 700, color: T.ink, whiteSpace: "nowrap" }}>+ RM {Number(chosen.price || 0).toFixed(2)}</span>
              </span>
            </>
          ) : (
            <>
              <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: T.ink }}>Choose a string</span>
              <span style={{ display: "block", fontSize: 12, color: T.muted }}>
                {strings.filter((s) => s.available).length} strings in stock
              </span>
            </>
          )}
        </span>
        <Icon name="chevronDown" size={18} style={{ color: T.muted, flexShrink: 0, transform: open ? "rotate(180deg)" : "none", transition: "transform .15s ease" }} />
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="bk-string-menu"
          style={{
            ...cardStyle,
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            right: 0,
            zIndex: 40,
            maxHeight: 360,
            overflowY: "auto",
            padding: 6,
            display: "flex",
            flexDirection: "column",
            gap: 6,
            boxShadow: "0 12px 32px rgba(15, 23, 42, 0.14)",
          }}
        >
          {strings.map((s) => (
            <StringCard
              key={s.id}
              brand={s.brand}
              name={s.name}
              price={s.price}
              available={s.available}
              colours={inStock(s)}
              selected={s.available && value === s.name}
              onClick={() => {
                onChange(s.name);
                setOpen(false);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// A string to choose: a row with its stock status (out-of-stock strings can't be picked)
function StringCard({ brand, name, price, available, colours, selected, onClick }) {
  return (
    <button
      type="button"
      className="bk-string"
      aria-pressed={selected}
      disabled={!available}
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "11px 12px",
        textAlign: "left",
        borderRadius: 12,
        border: `1.5px solid ${selected ? T.brand : T.line}`,
        background: selected ? T.brandSoft : available ? T.surface : T.subtle,
        boxShadow: selected ? `0 0 0 3px ${T.brandRing}` : "none",
        cursor: available ? "pointer" : "not-allowed",
        transition: "border-color .12s ease, background .12s ease",
      }}
    >
      <span
        style={{
          width: 34,
          height: 34,
          borderRadius: 10,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: selected ? T.brand : T.brandSoft,
          color: selected ? "#fff" : available ? T.brand : T.faint,
        }}
      >
        <Icon name={selected ? "check" : "string"} size={17} strokeWidth={selected ? 2.5 : 1.75} />
      </span>
      <span style={{ minWidth: 0, flex: 1 }}>
        {brand && <span style={{ display: "block", fontSize: 10.5, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: available ? T.muted : T.faint }}>{brand}</span>}
        <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: available ? T.ink : T.faint }}>{name}</span>
        <span style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, marginTop: 1 }}>
          <span style={{ color: available ? T.success : T.faint }}>{available ? `In stock · ${colours} colour${colours === 1 ? "" : "s"}` : "Out of stock"}</span>
          <span style={{ fontWeight: 700, color: available ? T.ink : T.faint, whiteSpace: "nowrap" }}>+ RM {Number(price || 0).toFixed(2)}</span>
        </span>
      </span>
    </button>
  );
}

// Tension by playing level: each row is a level from the guide with its tensions to pick from
function TensionGuide({ sport, value, onChange, label = "Tension" }) {
  const guide = TENSION_GUIDE[sport];
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
        <span style={{ ...labelStyle, marginBottom: 0 }}>{label}</span>
        <span style={{ fontSize: 12, color: T.muted }}>In lbs · lower = more power, higher = more control</span>
      </div>
      <div role="group" aria-label="Tension guide" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {guide.levels.map((l) => {
          const active = l.values.includes(value);
          return (
            <div
              key={l.level}
              className="bk-tension-row"
              data-active={active}
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(130px, 0.75fr) minmax(0, 1fr) minmax(0, 1.55fr)",
                alignItems: "center",
                gap: 14,
                padding: "11px 14px",
                borderRadius: 12,
                border: `1.5px solid ${active ? T.brand : T.line}`,
                background: active ? T.brandSoft : T.surface,
              }}
            >
              <div>
                <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: T.ink }}>{rangeLabel(l.values)}</p>
                <p style={{ margin: "2px 0 0", fontSize: 12, fontWeight: 600, color: T.brand, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {l.level}
                  {l.recommended && (
                    <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: T.success, background: T.successSoft, borderRadius: 999, padding: "2px 7px" }}>
                      Recommended
                    </span>
                  )}
                </p>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: T.text, lineHeight: 1.45 }}>{l.benefit}</p>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>
                {l.values.map((t) => {
                  const on = value === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      className="bk-lbs"
                      aria-pressed={on}
                      aria-label={`${t} (${l.level})`}
                      onClick={() => onChange(t)}
                      style={{
                        minWidth: 40,
                        padding: "7px 8px",
                        borderRadius: 999,
                        border: `1.5px solid ${on ? T.brand : T.line}`,
                        background: on ? T.brand : T.surface,
                        color: on ? "#fff" : T.text,
                        fontSize: 13,
                        fontWeight: on ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      {parseInt(t, 10)}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p style={{ display: "flex", alignItems: "center", gap: 6, margin: "10px 0 0", fontSize: 13, color: T.muted }}>
        <Icon name="info" size={15} style={{ color: T.brand, flexShrink: 0 }} />
        Not sure? {guide.tip}
      </p>
    </div>
  );
}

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

function SummaryCard({ service, rows, photos, amountLabel, amount, amountNote, sticky, children }) {
  return (
    <aside className="bk-summary" style={{ ...cardStyle, padding: 0, overflow: "hidden", position: sticky ? "sticky" : "static", top: 84 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "1.1rem 1.25rem", background: T.subtle, borderBottom: `1px solid ${T.line}` }}>
        <IconBadge icon={service.icon} size={40} />
        <div style={{ minWidth: 0 }}>
          <p style={eyebrowStyle}>{isRepairService(service.id) ? "Your repair request" : "Your booking"}</p>
          <p style={{ margin: "2px 0 0", fontSize: 15, fontWeight: 600, color: T.ink }}>{service.label}</p>
        </div>
      </div>

      <div style={{ padding: "0.5rem 1.25rem 1.25rem" }}>
        {rows.map(([k, v], i) => (
          <TicketRow key={k} label={k} value={v} last={i === rows.length - 1 && photos.length === 0} />
        ))}

        {photos.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "10px 0" }}>
            {photos.map((p) => (
              <img key={p.id} src={p.url} alt={p.name} style={thumbStyle(44)} />
            ))}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 8, paddingTop: 14, borderTop: `1px dashed ${T.lineStrong}` }}>
          <span style={{ fontSize: 14, color: T.text, fontWeight: 500 }}>{amountLabel}</span>
          <span style={{ fontSize: amount.startsWith("RM") ? 24 : 17, fontWeight: 700, color: T.ink, letterSpacing: "-0.01em" }}>{amount}</span>
        </div>
        {amountNote && <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted, textAlign: "right" }}>{amountNote}</p>}

        {children}
      </div>
    </aside>
  );
}

function TicketRow({ label, value, bold, last }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: last ? "none" : `1px solid ${T.line}`, gap: 12 }}>
      <span style={{ color: T.muted, fontSize: 13 }}>{label}</span>
      <span style={{ color: T.ink, fontSize: bold ? 15 : 13, fontWeight: bold ? 700 : 500, textAlign: "right", wordBreak: "break-word" }}>{value}</span>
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

// ===================================================================
// Page styles
// ===================================================================

const twoColumnGrid = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(280px, 340px)",
  gap: "1.5rem",
  alignItems: "start",
};

const headingStyle = { fontSize: 22, fontWeight: 700, color: T.ink, margin: 0, letterSpacing: "-0.01em" };
const labelStyle = { display: "block", fontSize: 13, fontWeight: 600, color: T.ink, marginBottom: 8 };
const chipRow = { display: "flex", flexWrap: "wrap", gap: 8 };

const uploadIcon = {
  width: 40,
  height: 40,
  borderRadius: 12,
  background: T.surface,
  border: `1px solid ${T.line}`,
  color: T.brand,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const removePhotoButton = {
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
  @media (max-width: 860px) {
    .bk-pay-grid { grid-template-columns: 1fr !important; }
    .bk-pay-summary { position: static !important; order: 0 !important; }
  }

  .bk-card[aria-pressed="false"]:hover {
    border-color: ${T.lineStrong} !important;
    transform: translateY(-2px);
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08) !important;
  }
  .bk-btn-primary:not(:disabled):hover { background: ${T.brandHover} !important; }
  .bk-btn-primary:not(:disabled):active { transform: translateY(1px); }
  .bk-btn-secondary:hover { background: ${T.subtle} !important; color: ${T.ink} !important; }
  .bk-drop:hover { border-color: ${T.brand} !important; }
  .bk-string[aria-pressed="false"]:not(:disabled):hover { border-color: ${T.brand} !important; }
  .bk-string-toggle:hover { border-color: ${T.brand} !important; }
  .bk-string-toggle:focus-visible { outline: 2px solid ${T.brand}; outline-offset: 2px; }
  @media (prefers-reduced-motion: no-preference) {
    .bk-string-menu { animation: bk-menu-in .14s ease; }
    @keyframes bk-menu-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
  }
  .bk-lbs[aria-pressed="false"]:hover { border-color: ${T.brand} !important; color: ${T.brand} !important; }
  .bk-tension-row { transition: border-color .12s ease, background .12s ease; }
  .bk-tension-row[data-active="false"]:hover { border-color: ${T.lineStrong} !important; }
  @media (max-width: 640px) {
    .bk-tension-row { grid-template-columns: 1fr !important; gap: 8px !important; }
    .bk-tension-row > div:last-child { justify-content: flex-start !important; }
    .bk-racket-names { grid-template-columns: 1fr !important; }
  }

  /* "backwards", not "both": a finished animation that keeps a transform would make the fixed mobile bar scroll with the page */
  .bk-fade { animation: bk-fade 0.3s ease backwards; }
  .bk-pop { animation: bk-pop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.25) both; }
  @keyframes bk-fade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  @keyframes bk-pop { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: scale(1); } }

  @media (prefers-reduced-motion: reduce) {
    .bk-root *, .bk-root *::before, .bk-root *::after { animation: none !important; transition: none !important; }
  }

  @media (max-width: 860px) {
    .bk-grid { grid-template-columns: 1fr !important; }
    .bk-summary { position: static !important; }
    .bk-addons { grid-template-columns: 1fr !important; }
  }
  @media (max-width: 768px) {
    .bk-mobile-bar { display: flex !important; }
    .bk-root[data-stage="form"] { padding-bottom: 112px !important; }
    /* the sticky bar below has the button on phones, so the summary card doesn't repeat it */
    .bk-card-cta { display: none !important; }
  }
  @media (max-width: 640px) {
    .bk-paths { grid-template-columns: 1fr !important; }
    /* sit above the bottom tab bar (MobileTabBar) */
    .bk-mobile-bar { bottom: calc(54px + env(safe-area-inset-bottom)) !important; }
    .bk-root[data-stage="form"] { padding-bottom: 170px !important; }
  }
`;
