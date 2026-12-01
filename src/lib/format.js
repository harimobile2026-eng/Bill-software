// Shared lists and formatting helpers

export const STATUSES = [
  { key: "received", label: "Received", badge: "b-blue" },
  { key: "diagnosing", label: "Diagnosing", badge: "b-purple" },
  { key: "waiting_parts", label: "Waiting for Parts", badge: "b-orange" },
  { key: "in_progress", label: "In Progress", badge: "b-blue" },
  { key: "ready", label: "Ready for Delivery", badge: "b-green" },
  { key: "delivered", label: "Delivered", badge: "b-gray" },
  { key: "not_repairable", label: "Not Repairable", badge: "b-red" },
  { key: "cancelled", label: "Cancelled", badge: "b-red" },
];
export const OPEN_STATUSES = ["received", "diagnosing", "waiting_parts", "in_progress"];
export const statusInfo = (key) => STATUSES.find((s) => s.key === key) || { key, label: key, badge: "b-gray" };

export const ACCESSORIES = ["SIM Card", "Memory Card", "Back Cover / Case", "Charger", "Cable", "Earphones", "Battery", "Box", "Bill / Invoice"];
export const CONDITIONS = [
  "Screen Cracked", "Back Panel Broken", "Phone Dead", "Water Damage", "Body Scratches", "Dents / Bent",
  "Camera Glass Broken", "Buttons Not Working", "Touch Not Working", "Display Lines", "Previously Opened",
];
export const PAYMENT_METHODS = [
  { key: "cash", label: "Cash" },
  { key: "upi", label: "UPI" },
  { key: "card", label: "Card" },
  { key: "bank", label: "Bank Transfer" },
];
export const IMEI_STATUS = {
  not_checked: { label: "Not checked", badge: "b-gray" },
  clear: { label: "Clear (not blocked)", badge: "b-green" },
  blocked: { label: "BLOCKED / reported", badge: "b-red" },
};
// CEIR (Sanchar Saathi) portal: the IMEI is checked there by hand
export const CEIR_HOME = "https://ceir.sancharsaathi.gov.in";

export const inr = (n) =>
  "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export const fmtDateTime = (v) =>
  v
    ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";
export const fmtDate = (v) =>
  v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

// value for <input type="datetime-local"> in the browser's own time
export const toLocalInput = (v) => {
  if (!v) return "";
  const d = new Date(v);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocalInput = (s) => (s ? new Date(s).toISOString() : null);

// Aadhaar shown on printouts with only the last 4 digits
export const maskAadhaar = (a) => {
  const d = String(a || "").replace(/\D/g, "");
  return d.length >= 4 ? "XXXX XXXX " + d.slice(-4) : "";
};
export const formatAadhaar = (a) =>
  String(a || "").replace(/\D/g, "").slice(0, 12).replace(/(\d{4})(?=\d)/g, "$1 ");

export const digitsOnly = (s, max) => String(s || "").replace(/\D/g, "").slice(0, max);

export const waLink = (phone, text) => {
  let d = digitsOnly(phone, 15);
  if (d.length === 10) d = "91" + d; // Indian mobile without country code
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
};
