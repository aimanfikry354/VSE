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
// Stringing has a fixed fee; for repairs `fee` is only the "from" price, as staff quote each job from its photos.
export const SERVICES = [
  { id: "stringing", label: "Add String", icon: "string", fee: 25.0, desc: "Choose string & tension", unit: "racket" },
  { id: "racketRepair", label: "Repair Badminton Racket", icon: "racket", fee: 15.0, desc: "Frame, grommet, handle", unit: "racket" },
  { id: "shoesRepair", label: "Repair Badminton Shoes", icon: "shoe", fee: 20.0, desc: "Sole, stitching, insole", unit: "pair" },
  { id: "tennisRepair", label: "Repair Tennis Racket", icon: "tennis", fee: 20.0, desc: "Frame, grommet, grip", unit: "racket" },
];

// Drop-off times, Monday to Saturday (11 AM to 7 PM, closed for lunch 12 PM - 1 PM), and how many jobs fit in one
export const BOOKING_SLOTS = ["11:00 AM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM", "5:00 PM", "6:00 PM", "7:00 PM"];
export const SLOT_CAPACITY = 2;

// A job's way through the workshop; "Cancelled" can end it early
export const BOOKING_FLOW = ["Booked", "Received", "In progress", "Ready", "Collected"];

// Repairs start with photos: staff check them and send a price (a quote); only after the customer accepts it
// do they pick a drop-off time, and the job joins BOOKING_FLOW at "Booked".
export const REPAIR_FLOW = ["Awaiting review", "Quoted", ...BOOKING_FLOW];
export const QUOTE_VALID_DAYS = 7;
export const MAX_REPAIR_PHOTOS = 5;

// Statuses that end a booking ("Not repairable" is the staff's answer to the photos, "Declined" the customer's to the quote)
export const BOOKING_ENDED = ["Collected", "Cancelled", "Not repairable", "Declined"];

export const isRepairService = (serviceId) => serviceId !== "stringing";

// Strings for the stringing service. Staff add strings and switch them available / out of stock in
// Admin → Service bookings → Strings (table string_options); this list only seeds a new database.
export const STRING_SPORTS = ["Badminton", "Tennis"];
export const DEFAULT_STRINGS = {
  Badminton: ["Yonex BG65 Titanium", "Yonex BG80", "Ashaway Zymax 69", "Victor VBS-70", "Yonex BG 66 Ultimax"],
  Tennis: ["Luxilon ALU Power", "Babolat RPM Blast", "Yonex Poly Tour Pro", "Wilson Sensation", "Head Lynx Tour"],
};
