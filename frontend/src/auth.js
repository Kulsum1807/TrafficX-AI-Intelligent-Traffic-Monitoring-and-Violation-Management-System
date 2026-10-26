// Session lives in memory only (never localStorage): refreshing the page or
// restarting Vite shows the login screen again, as in the original design.

let token = null;
let user = null;
let onUnauthorized = () => {};

export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export function setSession(t, u) {
  token = t;
  user = u;
}
export function clearSession() {
  token = null;
  user = null;
}
export const getToken = () => token;
export const getUser = () => user;
export const hasRole = (...roles) => !!user && roles.includes(user.role);
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};
export const handleUnauthorized = () => onUnauthorized();

// URL for <img>/<video> tags, which cannot send an Authorization header.
export function mediaUrl(path) {
  if (!path) return "";
  return `${API_URL}${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(token || "")}`;
}
