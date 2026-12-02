// Shared design tokens for the VSE Sport Centre website
// Bold black/white wireframe style
export const COLORS = {
  primary: "#6e7e85",
  primaryDark: "#6e7e85",
  primaryLight: "#E1F5EE",
  accent: "#D85A30",
  accentLight: "#FAECE7",
  neutral: "#2C2C2A",
  muted: "#888780",
  bg: "#F8FAF9",
  white: "#FFFFFF",
  border: "rgba(0,0,0,0.1)",

  black: "#111111",
  ink: "#1A1A1A",
  panelBorder: "#111111",
  lightGray: "#E5E5E5",
  placeholderBg: "#E8E8EA",
  footerBg: "#F5F5F4",
};

// Bookable services — shared by HomePage (hero card), BookingPage and the API (server/lib/bookings.js).
// Stringing: `fee` is the labour per racket, and the chosen string's price (string_options.price) is added on top.
// For repairs `fee` is only the "from" price, as staff quote each job from its photos.
export const SERVICES = [
  { id: "stringing", label: "Add String", icon: "string", fee: 10.0, desc: "Labour + your chosen string", unit: "racket" },
  // `duration`: a fixed repair time. These jobs have no pick-up choice: the shop notifies the customer when it's ready.
  { id: "racketRepair", label: "Repair Badminton Racket", icon: "racket", fee: 40.0, desc: "Cracked frame, up to 2 cracks", unit: "racket", duration: "1–3 months" },
  { id: "shoesRepair", label: "Shoes Repair", icon: "shoe", fee: 20.0, desc: "Sole, stitching, insole", unit: "pair", duration: "1–3 days" },
];

// Racket repairs: cracked frames only, at most MAX_FRAME_CRACKS cracks. The customer may also ask for a new string
// and / or grip (priced by staff with the repair). The server builds the "issue" text with racketRepairIssue().
export const MAX_FRAME_CRACKS = 2;
export function racketRepairIssue(cracks, { string = false, grip = false } = {}) {
  const extras = [string && "new string", grip && "new grip"].filter(Boolean);
  return `Cracked frame · ${cracks} crack${cracks === 1 ? "" : "s"}${extras.length ? ` + ${extras.join(" + ")}` : ""}`;
}

// Drop-off times, Monday to Saturday (11 AM to 7 PM, closed for lunch 12 PM - 1 PM). Each drop-off hour belongs to
// one customer and takes at most SLOT_CAPACITY rackets (a stringing booking carries 1 or 2; a repair counts as 1),
// so 3 or more rackets need another hour. Pick-up times are the same hours and have no limit.
export const BOOKING_SLOTS = ["11:00 AM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM", "5:00 PM", "6:00 PM", "7:00 PM"];
export const SLOT_CAPACITY = 2;

// "2:00 PM" → minutes since midnight
export function slotMinutes(slot) {
  const [hm, ampm] = slot.split(" ");
  let [h, m] = hm.split(":").map(Number);
  if (ampm === "PM" && h !== 12) h += 12;
  return h * 60 + m;
}

// Same-day pick-up (a priority job): ready SAME_DAY_MINUTES after drop-off, at the first opening hour from then
// ("11:00 AM" → "1:00 PM" over lunch); null when that is after closing (a 7 PM drop-off)
export const SAME_DAY_MINUTES = 60;
// What the pick-up choice costs, once per booking (on top of the service): "when it's ready" is free
export const PICKUP_FEES = { later: 0, same: 5, choose: 3 };
// The pick-up choice from the dates ("YYYY-MM-DD" strings): none, the drop-off day, or a later day
export const pickupModeOf = (dropOffDate, pickupDate) => (!pickupDate ? "later" : pickupDate === dropOffDate ? "same" : "choose");
export const pickupFee = (dropOffDate, pickupDate) => PICKUP_FEES[pickupModeOf(dropOffDate, pickupDate)];
export const sameDayPickupTime = (dropOff) => BOOKING_SLOTS.find((s) => slotMinutes(s) >= slotMinutes(dropOff) + SAME_DAY_MINUTES) ?? null;

// A job's way through the workshop; "Cancelled" can end it early
export const BOOKING_FLOW = ["Booked", "Received", "In progress", "Ready", "Collected"];

// Repairs start with photos: staff check them and send a price (a quote); only after the customer accepts it
// do they pick a drop-off time, and the job joins BOOKING_FLOW at "Booked".
export const REPAIR_FLOW = ["Awaiting review", "Quoted", ...BOOKING_FLOW];
export const QUOTE_VALID_DAYS = 7;
export const MAX_REPAIR_PHOTOS = 5;

// Photos per product (the main photo + extras in product_images), shown as a gallery on the product page
export const MAX_PRODUCT_PHOTOS = 8;

// Statuses that end a booking ("Not repairable" is the staff's answer to the photos, "Declined" the customer's to the quote)
export const BOOKING_ENDED = ["Collected", "Cancelled", "Not repairable", "Declined"];

export const isRepairService = (serviceId) => serviceId !== "stringing";

// Missed drop-off (stringing): the labour (SERVICES stringing fee per racket) is kept because the hour was held for
// the customer; staff cancel the booking as a no-show and refund the rest (the strings and any pick-up fee).
export const noShowKept = (rackets, paid) => Math.min(Number(paid) || 0, SERVICES.find((s) => s.id === "stringing").fee * (rackets || 1));
export const noShowRefund = (rackets, paid) => Math.max(0, Math.round(((Number(paid) || 0) - noShowKept(rackets, paid)) * 100) / 100);

// A repair with a fixed time (SERVICES `duration`, e.g. "1–3 months"): no pick-up date, the shop notifies the customer
export const fixedRepairTime = (serviceId) => SERVICES.find((s) => s.id === serviceId)?.duration ?? null;
// How long a repair takes, as text: the fixed time, else the days staff gave with the price
export const repairTimeText = (serviceId, days) => fixedRepairTime(serviceId) ?? (days ? `about ${days} day${days === 1 ? "" : "s"}` : null);

// Strings for the stringing service. Staff add strings and switch them available / out of stock in
// Admin → Service bookings → Strings (table string_options); this list only seeds a new database.
export const STRING_SPORTS = ["Badminton", "Tennis"];
// Starting list with prices in RM per string set (Luxilon from Wilson Malaysia's official store; the rest estimated
// from Malaysian retail and the brands' list prices). Staff change prices and add brands in the admin.
export const DEFAULT_STRINGS = {
  Badminton: [
    { brand: "Yonex", name: "Yonex BG65 Titanium", price: 42 },
    { brand: "Yonex", name: "Yonex BG80", price: 45 },
    { brand: "Ashaway", name: "Ashaway Zymax 69", price: 30 },
    { brand: "Victor", name: "Victor VBS-70", price: 45 },
    { brand: "Yonex", name: "Yonex BG 66 Ultimax", price: 45 },
  ],
  Tennis: [
    { brand: "Luxilon", name: "Luxilon ALU Power", price: 109 },
    { brand: "Babolat", name: "Babolat RPM Blast", price: 95 },
    { brand: "Yonex", name: "Yonex Poly Tour Pro", price: 60 },
    { brand: "Wilson", name: "Wilson Sensation", price: 60 },
    { brand: "Head", name: "Head Lynx Tour", price: 60 },
  ],
};

// Delivery addresses, asked for part by part in the profile address book (table user_addresses). The default
// one is also joined into users.address, the one-line text checkout pre-fills; orders keep their own copy.
export const DEFAULT_COUNTRY = "Malaysia";
export const MALAYSIA_STATES = [
  "Johor", "Kedah", "Kelantan", "Melaka", "Negeri Sembilan", "Pahang", "Perak", "Perlis", "Pulau Pinang",
  "Sabah", "Sarawak", "Selangor", "Terengganu", "W.P. Kuala Lumpur", "W.P. Labuan", "W.P. Putrajaya",
];
// Saved delivery addresses per customer (table user_addresses), and the quick labels offered for them
export const MAX_ADDRESSES = 5;
export const ADDRESS_LABELS = ["Home", "Office", "Family"];

// "No. 48, Jalan SR 1/1C, Taman Saujana Rawang, 48000 Rawang, Selangor, Malaysia"
export function formatAddress(a) {
  const place = [a.postcode, a.city].map((s) => (s || "").trim()).filter(Boolean).join(" ");
  return [a.line1, a.line2, place, a.state, a.country].map((s) => (s || "").trim()).filter(Boolean).join(", ");
}

// Malaysian postcodes are 5 digits; other countries get a looser check
export function postcodeOk(postcode, country) {
  const p = (postcode || "").trim();
  return (country || "").trim().toLowerCase() === DEFAULT_COUNTRY.toLowerCase() ? /^\d{5}$/.test(p) : /^[A-Za-z0-9 -]{3,10}$/.test(p);
}

// ---------------------------------------------------------------------------
// Points (table point_transactions; balance in users.points). 1 point = RM 0.10 off a shop order.
// Earned: +1 for the first visit to the homepage each day, and for each product review:
// text +1, at least 2 photos +3, a video +5 (they add up: up to 9 for one review).
// ---------------------------------------------------------------------------
export const POINT_VALUE_RM = 0.1;
export const DAILY_LOGIN_POINTS = 1;
export const REVIEW_POINTS = { text: 1, photos: 3, video: 5 };
export const MIN_REVIEW_PHOTOS = 2; // photos needed for the photo points
export const MAX_REVIEW_PHOTOS = 5;
export const MAX_REVIEW_POINTS = REVIEW_POINTS.text + REVIEW_POINTS.photos + REVIEW_POINTS.video;
export const MIN_CARD_PAYMENT = 2; // RM: Stripe's smallest charge, so points either pay everything or leave this much

const round2 = (n) => Math.round(n * 100) / 100;

// Points a review earns. r: { text, photos (count), video (bool) }
export function reviewPoints(r) {
  return (
    ((r.text || "").trim() ? REVIEW_POINTS.text : 0) +
    ((r.photos || 0) >= MIN_REVIEW_PHOTOS ? REVIEW_POINTS.photos : 0) +
    (r.video ? REVIEW_POINTS.video : 0)
  );
}

// An order's totals when the customer spends points. The points come off the price before the 6% SST,
// like any discount. Either the points pay for everything, or at least MIN_CARD_PAYMENT is left for the card.
// → { pointsUsed, discount, sst, total }
export function pointsForOrder(subtotal, balance, sstRate = 0.06) {
  const totalFor = (pts) => {
    const taxable = round2(subtotal - pts * POINT_VALUE_RM);
    return round2(taxable + round2(taxable * sstRate));
  };
  let pts = Math.max(0, Math.min(Math.floor(balance), Math.ceil(round2(subtotal / POINT_VALUE_RM))));
  if (totalFor(pts) <= 0) {
    // Enough to pay it all: use only the points needed
    while (pts > 0 && totalFor(pts - 1) <= 0) pts--;
  } else {
    while (pts > 0 && totalFor(pts) < MIN_CARD_PAYMENT) pts--;
  }
  const discount = Math.min(subtotal, round2(pts * POINT_VALUE_RM));
  const taxable = round2(subtotal - discount);
  const sst = round2(taxable * sstRate);
  return { pointsUsed: pts, discount, sst, total: Math.max(0, round2(taxable + sst)) };
}

// Couriers for shipped orders; the tracking number is made up when staff mark an order Shipped (demo)
export const COURIERS = ["J&T Express", "Pos Laju", "Ninja Van", "DHL eCommerce", "City-Link Express", "GDex"];
