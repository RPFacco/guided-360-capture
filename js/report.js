import Bowser from "./bowser.js";
import { recentErrors } from "./errors.js";
import { describeDevice } from "./device.js";
import { photos, currentLevel, currentShot, TOTAL_SHOTS } from "./session.js";
import { previewLabel, shotW, shotH, shotFov } from "./camera.js";
import { getToken } from "./api.js";

const REPORT_URL = "https://script.google.com/macros/s/AKfycbxGrYJ-RVGImxceaYsDmqq1arPM3DTatP0ynyGlc5sQXZ1XZCgoOkd7u6QZ8-MtCYkWfw/exec";
const QUEUE_KEY = "guided-360-reports";
const MAX_QUEUED = 10;
const SEND_TIMEOUT_MS = 45000;

const $ = (id) => document.getElementById(id);
const dialog = $("report-dialog"), form = $("report-form"), textEl = $("report-text");
const sendBtn = $("report-send"), closeBtn = $("report-close"), statusEl = $("report-status");

let open = false;
export const reportOpen = () => open;

class Refused extends Error {}

const mb = (bytes) => (typeof bytes === "number" ? Math.round(bytes / 1048576) : null);

function browserInfo() {
  try {
    const r = Bowser.parse(navigator.userAgent);
    return {
      name: r.browser.name || null,
      version: r.browser.version || null,
      os: r.os.name || null,
      osVersion: r.os.version || null,
      osVersionName: r.os.versionName || null,
      platform: r.platform.type || null,
      vendor: r.platform.vendor || null,
      model: r.platform.model || null,
      engine: [r.engine.name, r.engine.version].filter(Boolean).join(" ") || null,
    };
  } catch (_) {
    return null;
  }
}

function hardwareInfo() {
  const c = navigator.connection;
  return {
    memoryGB: navigator.deviceMemory ?? null,
    cores: navigator.hardwareConcurrency ?? null,
    touchPoints: navigator.maxTouchPoints ?? null,
    online: navigator.onLine,
    connection: c ? {
      type: c.effectiveType ?? null,
      downlinkMbps: c.downlink ?? null,
      rttMs: c.rtt ?? null,
      saveData: c.saveData ?? null,
    } : null,
    viewport: `${innerWidth}x${innerHeight}`,
    orientation: screen.orientation?.type ?? null,
    standalone: matchMedia("(display-mode: standalone)").matches,
  };
}

async function storageInfo() {
  const out = { usageMB: null, quotaMB: null, persisted: null };
  try {
    const e = await navigator.storage.estimate();
    out.usageMB = mb(e.usage);
    out.quotaMB = mb(e.quota);
  } catch (_) {}
  try {
    out.persisted = await navigator.storage.persisted();
  } catch (_) {}
  return out;
}

function cameraInfo() {
  const video = $("video");
  const track = video.srcObject?.getVideoTracks?.()[0];
  const s = track && track.readyState === "live" ? track.getSettings() : null;
  return {
    open: !!s,
    track: s ? { width: s.width, height: s.height, frameRate: s.frameRate, facingMode: s.facingMode ?? null, zoom: s.zoom ?? null } : null,
    video: video.videoWidth ? `${video.videoWidth}x${video.videoHeight}` : null,
    preview: previewLabel,
    shot: shotW ? `${shotW}x${shotH}` : null,
    fov: shotFov,
  };
}

async function buildReport(message) {
  return {
    format: "guided-360-capture/report-v1",
    createdAt: new Date().toISOString(),
    message,
    screen: document.querySelector(".screen.active")?.id ?? null,
    page: location.origin + location.pathname,
    loggedIn: !!getToken(),
    language: navigator.language,
    device: await describeDevice().catch(() => null),
    browser: browserInfo(),
    hardware: hardwareInfo(),
    storage: await storageInfo(),
    capture: { photos: photos.length, total: TOTAL_SHOTS, level: currentLevel + 1, shot: currentShot + 1 },
    camera: cameraInfo(),
    errors: recentErrors(),
  };
}

async function send(report) {
  if (!REPORT_URL) throw new Error("REPORT_URL vazio");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetch(REPORT_URL, {
      method: "POST",
      body: new URLSearchParams({ payload: JSON.stringify(report) }),
      signal: ctrl.signal,
    });
    const data = await res.json();
    if (!data.ok) throw new Refused(data.error || "sem motivo");
  } finally {
    clearTimeout(timer);
  }
}

function readQueue() {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY)) || [];
  } catch (_) {
    return [];
  }
}

function writeQueue(queue) {
  try {
    if (queue.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUED)));
    else localStorage.removeItem(QUEUE_KEY);
  } catch (_) {}
}

let flushing = false;
async function flushQueue() {
  if (flushing || !REPORT_URL || !navigator.onLine) return;
  flushing = true;
  try {
    while (readQueue().length) {
      try {
        await send(readQueue()[0]);
      } catch (err) {
        if (!(err instanceof Refused)) break;
      }
      writeQueue(readQueue().slice(1));
    }
  } finally {
    flushing = false;
  }
}

function setStatus(text, kind = "") {
  statusEl.textContent = text;
  statusEl.className = "report-status " + kind;
  statusEl.classList.toggle("hidden", !text);
}

function openReport() {
  setStatus("");
  sendBtn.disabled = false;
  sendBtn.classList.remove("hidden");
  closeBtn.textContent = "Cancelar";
  open = true;
  dialog.showModal();
}

function finish(text) {
  textEl.value = "";
  setStatus(text, "done");
  sendBtn.classList.add("hidden");
  closeBtn.textContent = "Fechar";
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const message = textEl.value.trim();
  if (!message) {
    setStatus("Conte o que aconteceu antes de enviar.", "error");
    textEl.focus();
    return;
  }
  sendBtn.disabled = true;
  setStatus("Enviando…");
  const report = await buildReport(message);
  try {
    await send(report);
    finish("Relato enviado. Obrigado!");
  } catch (err) {
    if (err instanceof Refused) {
      setStatus("Não foi possível registrar o relato (" + err.message + ").", "error");
      sendBtn.disabled = false;
      return;
    }
    writeQueue([...readQueue(), report]);
    finish("Sem conexão agora. O relato ficou guardado neste celular e será enviado quando o app abrir com internet.");
  }
});

for (const btn of document.querySelectorAll(".report-btn")) btn.addEventListener("click", openReport);
closeBtn.addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => { open = false; });
window.addEventListener("online", flushQueue);
setTimeout(flushQueue, 3000);
