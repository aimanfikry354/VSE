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

// Bookable services — shared by HomePage (hero card), BookingPage and the API (server/lib/bookings.js)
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
