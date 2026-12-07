const SHEET_NAME = "relatos";
const CELL_LIMIT = 50000;

const COLUMNS = [
  ["recebido", (r) => new Date()],
  ["criado no celular", (r) => r.createdAt],
  ["tela", (r) => r.screen],
  ["relato", (r) => r.message],
  ["modelo", (r) => r.device?.model || r.browser?.model],
  ["sistema", (r) => [r.browser?.os, r.browser?.osVersion].filter(Boolean).join(" ")],
  ["navegador", (r) => [r.browser?.name, r.browser?.version].filter(Boolean).join(" ")],
  ["tipo", (r) => r.browser?.platform],
  ["memória GB", (r) => r.hardware?.memoryGB],
  ["núcleos", (r) => r.hardware?.cores],
  ["rede", (r) => r.hardware?.connection?.type],
  ["online", (r) => r.hardware?.online],
  ["armazenamento MB", (r) => r.storage?.usageMB],
  ["cota MB", (r) => r.storage?.quotaMB],
  ["fotos", (r) => r.capture ? `${r.capture.photos} de ${r.capture.total}` : ""],
  ["câmera", (r) => r.camera?.track ? `${r.camera.track.width}x${r.camera.track.height}` : ""],
  ["foto salva", (r) => r.camera?.shot],
  ["erros", (r) => (r.errors || []).length],
  ["último erro", (r) => (r.errors || []).slice(-1)[0]?.text],
  ["logado", (r) => r.loggedIn],
  ["página", (r) => r.page],
  ["user agent", (r) => r.device?.userAgent],
  ["json", (r) => JSON.stringify(r)],
];

function doGet() {
  return reply({ ok: true, service: "guided-360-capture-report" });
}

function doPost(e) {
  try {
    const report = readReport(e);
    if (!report || typeof report !== "object" || !report.format) {
      return reply({ ok: false, error: "relato inválido" });
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sheet = getSheet();
      sheet.appendRow(COLUMNS.map(([, get]) => cell(get(report))));
    } finally {
      lock.releaseLock();
    }
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function readReport(e) {
  if (e && e.parameter && e.parameter.payload) return JSON.parse(e.parameter.payload);
  if (e && e.postData && e.postData.contents) return JSON.parse(e.postData.contents);
  return null;
}

function getSheet() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = book.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS.map(([name]) => name));
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function cell(value) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return value;
  const text = /^[=+\-@]/.test(value) ? "'" + value : value;
  return text.length > CELL_LIMIT ? text.slice(0, CELL_LIMIT - 1) + "…" : text;
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
