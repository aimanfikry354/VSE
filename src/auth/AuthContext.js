import { createContext, useContext } from "react";

// Signed-in account for the whole site, provided by AuthProvider.jsx:
//   { user, token, status: "checking" | "ready", login, register, logout, setUser }
// user.role is "customer", "worker" or "boss".
export const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

// What to call someone in greetings: their preferred name, else the first word of their full name
export function callName(user) {
  return user?.preferredName?.trim() || user?.name?.split(" ")[0] || "";
}

export function isStaff(user) {
  return user?.role === "worker" || user?.role === "boss";
}

// Where an account lands after signing in or registering:
//   boss / staff → the admin dashboard, always
//   customer     → back to the shop page they came from (e.g. /booking), otherwise the homepage
// A customer is never sent to the admin area, even if ?next= points there (e.g. via the footer's "Admin Portal").
// One rule for both: signing in remounts the account page (the shop is keyed by user), so the
// "already signed in" redirect in AccountPage decides as often as the submit handler does.
export function destinationFor(user, next) {
  if (isStaff(user)) return "/admin";
  const shopPage = next && !next.startsWith("/admin") && !next.startsWith("/account") ? next : null;
  return shopPage || "/";
}
