const MAX_ENTRIES = 30;
const MAX_TEXT = 600;
const entries = [];

function describe(value) {
  if (value instanceof Error) return `${value.name}: ${value.message}${value.stack ? "\n" + value.stack : ""}`;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch (_) {
    return String(value);
  }
}

function record(kind, parts) {
  const text = parts.map(describe).join(" ").slice(0, MAX_TEXT);
  entries.push({ at: new Date().toISOString(), kind, text });
  if (entries.length > MAX_ENTRIES) entries.shift();
}

for (const kind of ["error", "warn"]) {
  const original = console[kind].bind(console);
  console[kind] = (...args) => {
    record(kind, args);
    original(...args);
  };
}

window.addEventListener("error", (e) => {
  const where = e.filename ? ` (${e.filename}:${e.lineno}:${e.colno})` : "";
  record("uncaught", [e.error || e.message, where]);
});

window.addEventListener("unhandledrejection", (e) => record("rejection", [e.reason]));

export const recentErrors = () => entries.slice();
