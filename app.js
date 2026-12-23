import { SyntheticCore3D, SwarmScene3D, classifyTaskVisual } from "./scene3d.js?v=20261223-1";

const DEFAULT_WORKER_URL = "https://syncore-si-bridge.z7cdpfm487.workers.dev";
const VIS_DATA_URL = "./visualizer-data.json?v=20261223-1";
const MAX_KV_UPLOAD_BYTES = 15 * 1024 * 1024;
const ALLOWED_UPLOAD_EXTENSIONS = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".csv", ".json", ".md", ".txt", ".zip"]);
const KV_CHUNK_THRESHOLD_BYTES = 4 * 1024 * 1024;
const KV_CHUNK_SIZE_BYTES = 4 * 1024 * 1024;

const SETTINGS_KEY = "syncore_ui_settings_v1";
const TOKEN_KEY = "syncore-ui-access-token";
const UNLOCK_KEY = "syncore-ui-unlocked";
const DELETED_TASKS_KEY = "syncore_deleted_tasks_v1";

function loadDeletedTaskIds() {
  try {
    const arr = JSON.parse(localStorage.getItem(DELETED_TASKS_KEY) || "[]");
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

let deletedTaskIds = loadDeletedTaskIds();

function saveDeletedTaskIds() {
  try {
    localStorage.setItem(DELETED_TASKS_KEY, JSON.stringify([...deletedTaskIds]));
  } catch {}
}

async function deleteChat(taskId) {
  if (!taskId) return;
  deletedTaskIds.add(taskId);
  saveDeletedTaskIds();

  if (state && Array.isArray(state.tasks)) {
    state.tasks = state.tasks.filter((t) => t.id !== taskId);
  }
  if (state && state.messages && state.messages[taskId]) {
    delete state.messages[taskId];
  }

  if (selectedTaskId === taskId) {
    const remaining = sortedTasks();
    if (remaining.length > 0) {
      selectedTaskId = remaining[0].id;
      isWelcomeView = false;
    } else {
      selectedTaskId = null;
      isWelcomeView = true;
    }
  }

  idbSaveState(state, settings.mode);
  renderAll();

  if (settings.mode === "live" && isUnlocked() && settings.workerUrl) {
    try {
      await apiFetch("/api/tasks/" + encodeURIComponent(taskId) + "/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "kill", reason: "Vom Nutzer gelöscht" })
      });
      lastEtag = null;
    } catch (err) {
      console.warn("Server-Löschmarkierung fehlgeschlagen:", err);
    }
  }
}
const IDB_NAME = "syncore_si_command_center";
const IDB_STORE = "snapshots";

const $ = (id) => document.getElementById(id);

let settings = loadSettings();
let state = null;
const FALLBACK_VIS_DATA = {"stand_mez":"23.12.2026, 00:55 MEZ","core_activity":{"latest_cycle":92,"next_cycle":93,"lock_state":"Freigegeben","lock_detail":"Bereit für Zyklus 093","preregistration":"Abgeschlossen (Zyklus 092)","result_summary":"Zyklus 092 abgeschlossen · Selbstverbesserung v8.1 aktiv","confirmation_state":"Externe Prüfung ausstehend","is_unconfirmed":true,"agents_summary":"1 Haupt-Agent aktiv · 6 Spezialagenten (auf Auftrag) · 12 Parallelstränge/Zyklus","metrics_note":"Abgeleiteter Gesamtwert zuletzt bis Zyklus 063 dokumentiert (Z62, Z64 nicht erfasst; Z68–Z70 entfernt)."},"goals":[{"id":"g1","label":"Annäherung an Superintelligenz","achieved_pct":60,"status_badge":"abgeleitet · unverifiziert","parameter":"Bridge-Telemetrie (unverifiziert bis Prüfpipeline grün); dokumentierter Gesamtwert bis Zyklus 063: 19,3 %","forecast":null},{"id":"g2","label":"Neuartige Technologien und Vermögensstrategien","achieved_pct":0,"status_badge":"belegt","parameter":"0 extern verifizierte Technologie- oder Vermögensstrategien (strenge Prüfschwelle)","forecast":null},{"id":"g3","label":"Eigenständigkeit, Antrieb und Selbstverbesserung","achieved_pct":60,"status_badge":"abgeleitet","parameter":"Autonome Zyklus- und Selbstverbesserungs-Steuerung aktiv (Zyklus 092 abgeschlossen, Selbstverbesserung v8.1)","forecast":null},{"id":"g4","label":"Überprüfbare neuartige Ergebnisse","achieved_pct":25,"status_badge":"abgeleitet","parameter":"Teilweise reproduzierbare Prüfläufe aus der Bridge-Telemetrie; externe Endprüfung ausstehend","forecast":null},{"id":"g5","label":"Transparenz auf Abruf","achieved_pct":80,"status_badge":"abgeleitet","parameter":"4 von 5 Kriterien aktiv (Direktchat, Systemansicht, Wachstumsverlauf, Zyklus-Protokoll)","forecast":null}],"growth":{"metric_label":"Abgeleiteter Gesamtwert","metric_type":"abgeleitet","metric_formula_note":"Kubikwurzel aus Gesamtgüte, externer Prüfung und Artefakt-Überleben","min_cycle":0,"max_cycle":92,"removed_cycles":[68,69,70],"points":[[0,0],[12,29.2],[13,33.6],[14,33.6],[15,34],[17,33],[18,30.3],[19,29.7],[20,29.5],[21,29.4],[22,28.5],[23,28.4],[24,30.3],[25,31.8],[27,32],[28,31.4],[29,23.3],[30,23.7],[31,25.4],[32,23.4],[35,23],[39,21.9],[41,21.4],[42,21.4],[44,21],[45,20.9],[48,19.8],[50,19.8],[51,19.8],[52,19.8],[53,19.3],[54,19.3],[55,19.3],[56,19.3],[57,19.3],[58,19.3],[59,19.3],[60,19.3],[61,19.3],[63,19.3]]},"researchTracks":[{"title":"Verifikation laufender Zyklen","detail":"Vorabregistrierung, Ausführung und Nachprüfung","status":"Aktiv"},{"title":"Prüfung neuartiger Hypothesen","detail":"Falsifikation und Reproduzierbarkeitsprüfung","status":"Aktiv"},{"title":"Selbstverbesserung und Konvergenz","detail":"Laufende Weiterentwicklung der Methodik","status":"Aktiv"},{"title":"Transparenz- und Schnittstellenbetrieb","detail":"Direktchat, Fortschrittsanzeige und Systemansicht","status":"Aktiv"}]};
let visData = FALLBACK_VIS_DATA;
let selectedTaskId = null;
let isWelcomeView = false;
let visualizerOpen = false;
let menuOpen = false;
let pendingAttachments = [];
let lastEtag = null;
let pollTimer = null;
let demoSimTimer = null;
let scene3d = null;
let welcomeOrb = null;
let topbarCore3d = null;
let visCore3d = null;
let visHeaderCore3d = null;
let forceScrollNextRender = true;
let dragDepth = 0;
let thinkingTimer = null;
let thinkingStartedAtMs = null;

function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins + ":" + String(secs).padStart(2, "0");
}

function stopThinkingTimer() {
  if (thinkingTimer) {
    clearInterval(thinkingTimer);
    thinkingTimer = null;
  }
  thinkingStartedAtMs = null;
}

function syncThinkingTimer(startMs) {
  if (startMs == null) {
    stopThinkingTimer();
    return;
  }
  thinkingStartedAtMs = startMs;
  const updateNode = () => {
    const node = $("thinking-elapsed");
    if (!node || thinkingStartedAtMs == null) {
      stopThinkingTimer();
      return;
    }
    node.textContent = "Verstrichen: " + formatElapsed(Date.now() - thinkingStartedAtMs);
  };
  updateNode();
  if (!thinkingTimer) {
    thinkingTimer = setInterval(updateNode, 1000);
  }
}

function normalizeWorkerUrl(raw) {
  let u = String(raw || "").trim();
  if (!u) return "";
  u = u.replace(/\/+$/, "");
  u = u.replace(/\/api(?:\/.*)?$/i, "");
  return u.replace(/\/+$/, "");
}

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    return {
      mode: saved.mode === "live" ? "live" : "demo",
      workerUrl: normalizeWorkerUrl(saved.workerUrl || ""),
      token: sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || "",
      pollMs: Math.max(1000, Number(saved.pollMs) || 2500)
    };
  } catch {
    return { mode: "demo", workerUrl: "", token: "", pollMs: 2500 };
  }
}

function saveSettings() {
  const { token, ...rest } = settings;
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest)); } catch {}
}

function storeToken(token, remember) {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(UNLOCK_KEY, "live");
  } catch {}
  try {
    if (remember) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(UNLOCK_KEY, "live");
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(UNLOCK_KEY);
    }
  } catch {}
}

function clearToken() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(UNLOCK_KEY);
    localStorage.removeItem(UNLOCK_KEY);
  } catch {}
}

function isUnlocked() {
  const u = sessionStorage.getItem(UNLOCK_KEY) || localStorage.getItem(UNLOCK_KEY);
  if (u === "demo") return true;
  if (u === "live" && Boolean(settings.token) && Boolean(settings.workerUrl)) return true;
  return false;
}

function isGateVisible() {
  const gate = $("access-gate");
  return Boolean(gate) && !gate.classList.contains("hidden");
}

function openMenu() {
  menuOpen = true;
  $("app-shell").classList.add("sidebar-open");
  $("main-menu").setAttribute("aria-hidden", "false");
  if (window.innerWidth <= 768) {
    $("menu-backdrop").classList.remove("hidden");
  }
  $("btn-menu").setAttribute("aria-expanded", "true");
  renderMenu();
}

function closeMenu() {
  menuOpen = false;
  $("app-shell").classList.remove("sidebar-open");
  $("main-menu").setAttribute("aria-hidden", "true");
  $("menu-backdrop").classList.add("hidden");
  $("btn-menu").setAttribute("aria-expanded", "false");
}

function toggleMenu() {
  if (menuOpen) closeMenu();
  else openMenu();
}

function openVisualizer() {
  closeMenu();
  visualizerOpen = true;
  $("btn-visualizer-toggle").classList.add("active");
  $("btn-visualizer-toggle").setAttribute("aria-expanded", "true");
  renderAll();
  ensureVisCore3D();
  requestAnimationFrame(() => {
    if (visCore3d) visCore3d.resize();
    const main = $("chat-main");
    if (main) main.scrollTop = 0;
  });
}

function closeVisualizer() {
  visualizerOpen = false;
  $("btn-visualizer-toggle").classList.remove("active");
  $("btn-visualizer-toggle").setAttribute("aria-expanded", "false");
  renderAll();
}

function toggleVisualizer() {
  if (visualizerOpen) closeVisualizer();
  else openVisualizer();
}

function closeAllModals() {
  closeMenu();
  ["swarm-modal", "settings-modal", "lightbox-modal"].forEach((id) => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
}

function showGate(msg) {
  closeAllModals();
  $("access-gate").classList.remove("hidden");
  $("gate-worker-url").value = settings.workerUrl || DEFAULT_WORKER_URL;
  $("gate-remember").checked = Boolean(localStorage.getItem(TOKEN_KEY));
  $("gate-error").textContent = msg || "";
  setTimeout(() => $("gate-token").focus(), 0);
}

function hideGate() {
  $("access-gate").classList.add("hidden");
}

function lockSession(msg) {
  clearToken();
  settings.token = "";
  settings.mode = "demo";
  lastEtag = null;
  saveSettings();
  clearTimeout(pollTimer);
  clearInterval(demoSimTimer);
  pendingAttachments.forEach((a) => {
    if (a.xhr) { try { a.xhr.abort(); } catch {} }
    if (a.previewUrl && a.previewUrl.startsWith("blob:")) { try { URL.revokeObjectURL(a.previewUrl); } catch {} }
  });
  pendingAttachments = [];
  renderPendingAttachments();
  $("gate-token").value = "";
  showGate(msg);
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbKeyForMode(mode) {
  return mode === "live" ? "live_state" : "demo_state";
}

async function idbSaveState(snapshot, mode = settings.mode) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(snapshot, idbKeyForMode(mode));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

async function idbLoadState(mode = settings.mode) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(idbKeyForMode(mode));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

function createEmptyLiveState() {
  return { tasks: [], messages: {}, suggestions: [], telemetry: {} };
}

function createDemoState() {
  const now = Date.now();
  const iso = (offsetSec) => new Date(now - offsetSec * 1000).toISOString();
  return {
    telemetry: {},
    tasks: [
      {
        id: "vorschau_1",
        title: "Kernanalyse und Stabilitätsprüfung",
        prompt: "Aktuellen Rechenlauf prüfen",
        target_agent: "SynCore-Orchestrator",
        status: "RUNNING",
        phase: "Laufende Prüfung",
        progress_pct: 64,
        started_at: iso(420),
        updated_at: iso(12),
        attachments: [],
        falsification: { status: "RUNNING_L1_L3" }
      },
      {
        id: "vorschau_2",
        title: "Paralleler Vergleichslauf",
        prompt: "Messdaten abgleichen",
        target_agent: "SynCore-Orchestrator",
        status: "VERIFIED_ADVANCE",
        phase: "Abgeschlossen",
        progress_pct: 100,
        started_at: iso(1800),
        updated_at: iso(600),
        attachments: [],
        falsification: { status: "VERIFIED_ADVANCE" }
      }
    ],
    messages: {
      vorschau_1: [
        { id: "m1", role: "user", kind: "message", content: "Bitte den aktuellen Kernlauf prüfen.", attachments: [], created_at: iso(410) },
        { id: "m2", role: "assistant", agent: "SynCore-Orchestrator", kind: "reply", content: "Lokale Vorschau aktiv. Es besteht keine Verbindung zum Server. Über das Menü lassen sich parallele Aufgaben wechseln oder die Visualisierung direkt im Fenster öffnen.", attachments: [], created_at: iso(395) }
      ],
      vorschau_2: [
        { id: "m3", role: "user", kind: "message", content: "Messdaten des Vergleichslaufs zusammenfassen.", attachments: [], created_at: iso(1790) },
        { id: "m4", role: "assistant", agent: "SynCore-Orchestrator", kind: "reply", content: "Vergleichslauf in der lokalen Vorschau abgeschlossen.", attachments: [], created_at: iso(600) }
      ]
    },
    suggestions: []
  };
}

function escapeHtml(str) {
  const amp = String.fromCharCode(38);
  return String(str == null ? "" : str)
    .replace(/&/g, amp + "amp;")
    .replace(/</g, amp + "lt;")
    .replace(/>/g, amp + "gt;")
    .replace(/"/g, amp + "quot;");
}

function sanitizeHtml(dirtyHtml) {
  const tpl = document.createElement("template");
  tpl.innerHTML = dirtyHtml;
  const blocked = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "TEXTAREA", "LINK", "META"]);
  function walk(node) {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (blocked.has(child.tagName)) {
          child.remove();
          continue;
        }
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value || "";
          if (name.startsWith("on") || name === "srcdoc") {
            child.removeAttribute(attr.name);
          } else if (name === "href" || name === "src") {
            const safe = /^(https?:|blob:|data:image\/|\/|#)/i.test(val.trim());
            if (!safe) child.removeAttribute(attr.name);
          }
        }
        if (child.tagName === "A") {
          child.setAttribute("target", "_blank");
          child.setAttribute("rel", "noopener noreferrer");
        }
        walk(child);
      }
    }
  }
  walk(tpl.content);
  return tpl.innerHTML;
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace(".", ",") + " KB";
  return (n / (1024 * 1024)).toFixed(1).replace(".", ",") + " MB";
}

function formatTimeMEZ(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("de-DE", {
      timeZone: "Europe/Berlin",
      hour: "2-digit",
      minute: "2-digit"
    }).format(d) + " MEZ";
  } catch {
    return "";
  }
}

// Einheitliche, widerspruchsfreie Statuslogik für Anzeige und Zähler
function isTaskActive(task) {
  if (!task) return false;
  const s = String(task.status || "").toUpperCase();
  return s === "RUNNING" || s === "RED_TEAM" || s === "IN_PROGRESS" || s === "ACTIVE" || s === "QUEUED" || s === "PENDING";
}

function statusLabelDe(task) {
  if (!task) return "Bereit";
  const s = String(task.status || "").toUpperCase();
  if (s === "RUNNING" || s === "IN_PROGRESS" || s === "ACTIVE") return "Läuft";
  if (s === "RED_TEAM") return "Prüfung";
  if (s === "QUEUED" || s === "PENDING") return "Wartet";
  if (s === "VERIFIED_ADVANCE" || s === "COMPLETED" || s === "DONE" || s === "FINISHED" || s === "SUCCESS") return "Abgeschlossen";
  if (s === "COOLDOWN" || s === "PAUSED") return "Pausiert";
  if (s === "REJECT_PRUNE" || s === "KILLED" || s === "CANCELLED" || s === "FAILED" || s === "ERROR") return "Beendet";
  if (Number(task.progress_pct) >= 100) return "Abgeschlossen";
  return "Bereit";
}

function showComposerError(msg) {
  const el = $("composer-error");
  if (!el) return;
  if (!msg) {
    el.textContent = "";
    el.classList.add("hidden");
    return;
  }
  el.textContent = msg;
  el.classList.remove("hidden");
}

function toast(msg) {
  if (!msg) return;
  if (/fehlgeschlagen|fehler|ungültig|abgebrochen|zu groß/i.test(String(msg))) {
    showComposerError(String(msg));
  }
}

function sortedTasks() {
  const tasks = (state && Array.isArray(state.tasks)) ? state.tasks : [];
  const visible = tasks.filter((t) => {
    if (!t || !t.id) return false;
    if (deletedTaskIds.has(t.id)) return false;
    if (String(t.status || "").toUpperCase() === "REJECT_PRUNE") return false;
    return true;
  });
  const ts = (t) => Date.parse(t.updated_at || t.started_at || "") || 0;
  return visible.sort((a, b) => ts(b) - ts(a));
}

function ensureValidSelection() {
  const tasks = sortedTasks();
  if (isWelcomeView) return;
  if (selectedTaskId && tasks.some((t) => t.id === selectedTaskId)) return;
  if (!tasks.length) {
    selectedTaskId = null;
    isWelcomeView = true;
    return;
  }
  selectedTaskId = tasks[0].id;
  isWelcomeView = false;
  forceScrollNextRender = true;
}

function getSelectedTask() {
  if (isWelcomeView || !state || !Array.isArray(state.tasks)) return null;
  return state.tasks.find((t) => t.id === selectedTaskId) || null;
}

function mediaUrlWithToken(att) {
  if (!att || !att.url) return "";
  if (att.url.startsWith("blob:") || att.url.startsWith("data:")) return att.url;
  const full = att.url.startsWith("http") ? att.url : settings.workerUrl + att.url;
  if (settings.mode === "live" && settings.token) {
    return full + (full.includes("?") ? "&" : "?") + "token=" + encodeURIComponent(settings.token);
  }
  return full;
}

async function loadVisualizerData() {
  try {
    const res = await fetch(VIS_DATA_URL, { cache: "no-cache" });
    if (!res.ok) return;
    visData = await res.json();
    if (visualizerOpen) renderVisualizer();
  } catch (err) {
    console.warn("Visualisierungsdaten nicht geladen:", err);
  }
}

async function apiFetch(path, options = {}) {
  if (settings.mode !== "live" || !settings.token || !isUnlocked()) {
    throw new Error("Sitzung gesperrt. Bitte zuerst entsperren.");
  }
  if (!settings.workerUrl) throw new Error("Verbindungsadresse fehlt.");
  const headers = { Authorization: "Bearer " + settings.token, ...(options.headers || {}) };
  const res = await fetch(settings.workerUrl + path, { ...options, headers });
  if (res.status === 304) return { notModified: true };
  if (res.status === 401) {
    lockSession("Ungültiger oder abgelaufener Zugangsschlüssel.");
    throw new Error("Ungültiger Zugangsschlüssel");
  }
  if (!res.ok) {
    let errMsg = "Fehler " + res.status;
    try {
      const data = await res.json();
      if (data && data.error) errMsg = data.error;
    } catch {}
    throw new Error(errMsg);
  }
  return res.json();
}

async function pollLiveState() {
  if (settings.mode !== "live" || !settings.workerUrl || !isUnlocked()) return;
  try {
    const headers = lastEtag ? { "If-None-Match": lastEtag } : {};
    const res = await fetch(settings.workerUrl + "/api/state", {
      headers: { Authorization: "Bearer " + settings.token, ...headers }
    });
    if (res.status === 401) {
      lockSession("Ungültiger oder abgelaufener Zugangsschlüssel.");
      return;
    }
    if (res.status === 304) return;
    if (!res.ok) throw new Error("Statuscode " + res.status);
    lastEtag = res.headers.get("ETag");
    state = await res.json();
    ensureValidSelection();
    idbSaveState(state, "live");
    renderAll();
  } catch (err) {
    console.warn("Abruf fehlgeschlagen:", err);
  } finally {
    clearTimeout(pollTimer);
    if (settings.mode === "live" && isUnlocked()) {
      const hasActive = (state && Array.isArray(state.tasks)) ? state.tasks.some(isTaskActive) : false;
      const hasPendingReply = Boolean(state && state.messages && Object.values(state.messages).some((arr) => Array.isArray(arr) && arr.length > 0 && arr[arr.length - 1].role === "user"));
      const delay = (hasActive || hasPendingReply) ? Math.min(settings.pollMs, 2000) : Math.max(settings.pollMs * 4, 12000);
      pollTimer = setTimeout(pollLiveState, delay);
    }
  }
}

function getLowerFileExt(name) {
  const s = String(name || "");
  const dot = s.lastIndexOf(".");
  if (dot <= 0 || dot === s.length - 1) return "";
  return s.slice(dot).toLowerCase();
}

async function handleFilesSelected(fileList) {
  if (isGateVisible()) return;
  showComposerError("");
  const files = Array.from(fileList || []);
  for (const file of files) {
    const ext = getLowerFileExt(file.name);
    if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      const msg = "Dateityp nicht erlaubt (" + (ext || "unbekannt") + "). Erlaubt: PDF, PNG, JPG, WEBP, CSV, JSON, MD, TXT, ZIP.";
      showComposerError(msg);
      toast(msg);
      continue;
    }
    if (file.size <= 0) {
      toast("Datei ist leer: " + file.name);
      continue;
    }
    if (file.size > MAX_KV_UPLOAD_BYTES) {
      const msg = "Datei zu groß (maximal 15 MB): " + file.name;
      showComposerError(msg);
      toast(msg);
      continue;
    }
    const previewUrl = (file.type && file.type.startsWith("image/")) ? URL.createObjectURL(file) : "";
    const item = {
      tempId: "att_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      id: "",
      filename: file.name,
      mime_type: file.type || "application/octet-stream",
      contentType: file.type || "application/octet-stream",
      size: file.size,
      progress: 0,
      uploading: true,
      aborted: false,
      xhr: null,
      previewUrl,
      url: "",
      key: "",
      textSnippet: null
    };
    pendingAttachments.push(item);
    renderPendingAttachments();
    updateSendButtonState();

    if (settings.mode === "demo") {
      item.id = "demo_" + Date.now();
      item.key = item.id;
      item.url = previewUrl || URL.createObjectURL(file);
      for (let p = 25; p <= 100; p += 25) {
        if (item.aborted) break;
        await new Promise((r) => setTimeout(r, 70));
        if (item.aborted) break;
        item.progress = p;
        renderPendingAttachments();
      }
      if (!item.aborted) {
        item.progress = 100;
        item.uploading = false;
        renderPendingAttachments();
        updateSendButtonState();
      }
      continue;
    }

    try {
      await uploadFileToBridge(file, item);
      if (!item.aborted) {
        item.uploading = false;
        item.progress = 100;
        renderPendingAttachments();
        updateSendButtonState();
      }
    } catch (err) {
      if (item.aborted) continue;
      const errMsg = "Upload fehlgeschlagen (" + file.name + "): " + (err && err.message ? err.message : "Unbekannter Fehler");
      showComposerError(errMsg);
      toast(errMsg);
      if (item.previewUrl && item.previewUrl.startsWith("blob:")) {
        try { URL.revokeObjectURL(item.previewUrl); } catch {}
      }
      pendingAttachments = pendingAttachments.filter((a) => a.tempId !== item.tempId);
      renderPendingAttachments();
      updateSendButtonState();
    }
  }
}

function uploadFileToBridge(file, item) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    item.xhr = xhr;
    const form = new FormData();
    form.append("file", file, file.name);
    xhr.open("POST", settings.workerUrl + "/api/files");
    xhr.setRequestHeader("Authorization", "Bearer " + settings.token);
    xhr.upload.onprogress = (e) => {
      if (item.aborted) return;
      if (e.lengthComputable) {
        item.progress = Math.min(99, Math.round((e.loaded / e.total) * 100));
        renderPendingAttachments();
      }
    };
    xhr.onload = () => {
      item.xhr = null;
      if (xhr.status === 401) {
        lockSession("Ungültiger Zugangsschlüssel.");
        return reject(new Error("Nicht berechtigt"));
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        const res = JSON.parse(xhr.responseText);
        const f = res.file || res;
        item.id = f.id || f.key || "";
        item.key = item.id;
        item.filename = f.filename || item.filename;
        item.mime_type = f.mime_type || f.contentType || item.mime_type;
        item.contentType = item.mime_type;
        item.size = typeof f.size === "number" ? f.size : item.size;
        item.url = "/api/files/" + item.id;
        resolve(res);
      } else {
        let detail = "Fehler " + xhr.status;
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed && parsed.error) detail = parsed.error;
        } catch {}
        reject(new Error(detail));
      }
    };
    xhr.onerror = () => { item.xhr = null; reject(new Error("Netzwerkfehler")); };
    xhr.onabort = () => { item.xhr = null; reject(new Error("Abgebrochen")); };
    xhr.send(form);
  });
}

function uploadKvChunkWithProgress(url, chunkBlob, item, baseLoaded, totalSize) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    item.xhr = xhr;
    xhr.open("PUT", url);
    xhr.setRequestHeader("Authorization", "Bearer " + settings.token);
    xhr.upload.onprogress = (e) => {
      if (item.aborted) return;
      if (e.lengthComputable) {
        item.progress = Math.min(98, Math.round(((baseLoaded + e.loaded) / totalSize) * 100));
        renderPendingAttachments();
      }
    };
    xhr.onload = () => {
      item.xhr = null;
      if (xhr.status === 401) {
        lockSession("Ungültiger Zugangsschlüssel.");
        return reject(new Error("Nicht berechtigt"));
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText));
      } else {
        reject(new Error("Fehler " + xhr.status));
      }
    };
    xhr.onerror = () => { item.xhr = null; reject(new Error("Netzwerkfehler")); };
    xhr.onabort = () => { item.xhr = null; reject(new Error("Abgebrochen")); };
    xhr.send(chunkBlob);
  });
}

async function uploadChunkedKV(file, item) {
  const createRes = await apiFetch("/api/uploads/chunked/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
      taskId: selectedTaskId || ""
    })
  });
  const chunkSize = createRes.chunkSize || KV_CHUNK_SIZE_BYTES;
  const totalParts = Math.ceil(file.size / chunkSize);
  const parts = [];
  for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
    if (item.aborted) throw new Error("Abgebrochen");
    const start = (partNumber - 1) * chunkSize;
    const end = Math.min(start + chunkSize, file.size);
    const qs = new URLSearchParams({ id: createRes.id, partNumber: String(partNumber) });
    const partRes = await uploadKvChunkWithProgress(
      settings.workerUrl + "/api/uploads/chunked/part?" + qs.toString(),
      file.slice(start, end),
      item,
      start,
      file.size
    );
    parts.push({ partNumber: partRes.partNumber, size: partRes.size, etag: partRes.etag });
  }
  const done = await apiFetch("/api/uploads/chunked/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: createRes.id,
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      parts
    })
  });
  item.key = done.id || done.key;
  item.url = done.url;
}

async function spawnNewTask({ title, prompt, attachments = [] }) {
  isWelcomeView = false;
  visualizerOpen = false;
  $("btn-visualizer-toggle").classList.remove("active");
  $("btn-visualizer-toggle").setAttribute("aria-expanded", "false");
  forceScrollNextRender = true;
  if (settings.mode === "live") {
    const res = await apiFetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title || prompt.slice(0, 60) || "Neue Aufgabe",
        prompt,
        target_agent: "SynCore-Orchestrator",
        domain: "general",
        attachments
      })
    });
    selectedTaskId = res.task.id;
    lastEtag = null;
    await pollLiveState();
    toast("Neue Aufgabe gestartet");
    return;
  }
  const nowIso = new Date().toISOString();
  const id = "vorschau_" + Math.random().toString(36).slice(2, 7);
  const task = {
    id,
    title: title || prompt.slice(0, 60) || "Dateianalyse",
    prompt,
    target_agent: "SynCore-Orchestrator",
    status: "RUNNING",
    phase: "Läuft (Vorschau)",
    progress_pct: 12,
    started_at: nowIso,
    updated_at: nowIso,
    attachments,
    falsification: { status: "RUNNING_L1_L3" }
  };
  state.tasks.unshift(task);
  state.messages[id] = [
    { id: "m_" + Date.now(), role: "user", kind: "message", content: prompt || "[Angehängte Dateien]", attachments, created_at: nowIso },
    { id: "m_" + (Date.now() + 1), role: "assistant", agent: "SynCore-Orchestrator", kind: "reply", content: "Aufgabe in der lokalen Vorschau angelegt (" + attachments.length + " Anhang/Anhänge).", attachments: [], created_at: nowIso }
  ];
  selectedTaskId = id;
  idbSaveState(state, "demo");
  renderAll();
}

async function sendTaskMessage(taskId, content, kind = "message", attachments = []) {
  visualizerOpen = false;
  $("btn-visualizer-toggle").classList.remove("active");
  $("btn-visualizer-toggle").setAttribute("aria-expanded", "false");
  forceScrollNextRender = true;
  if (settings.mode === "live") {
    await apiFetch("/api/tasks/" + encodeURIComponent(taskId) + "/message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, kind, attachments })
    });
    lastEtag = null;
    await pollLiveState();
    return;
  }
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const nowIso = new Date().toISOString();
  state.messages[taskId] = state.messages[taskId] || [];
  state.messages[taskId].push({ id: "m_" + Date.now(), role: "user", kind, content: content || "[Angehängte Dateien]", attachments, created_at: nowIso });
  task.updated_at = nowIso;
  setTimeout(() => {
    if (!state || !state.messages[taskId]) return;
    forceScrollNextRender = true;
    const reply = kind === "status_query"
      ? "Stand in der lokalen Vorschau: " + (task.progress_pct ?? 0) + " % (" + statusLabelDe(task) + ")."
      : "Nachricht in der lokalen Vorschau empfangen.";
    state.messages[taskId].push({ id: "m_" + (Date.now() + 2), role: "assistant", agent: task.target_agent || "SynCore-Orchestrator", kind: "reply", content: reply, attachments: [], created_at: new Date().toISOString() });
    idbSaveState(state, "demo");
    renderAll();
  }, 2600);
  idbSaveState(state, "demo");
  renderAll();
}

async function controlTask(taskId, action) {
  if (settings.mode === "live") {
    await apiFetch("/api/tasks/" + encodeURIComponent(taskId) + "/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action })
    });
    lastEtag = null;
    await pollLiveState();
    toast("Steuerbefehl gesendet");
    return;
  }
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const nowIso = new Date().toISOString();
  let note = "";
  if (action === "kill") {
    task.status = "REJECT_PRUNE";
    task.phase = "Beendet";
    note = "Aufgabe beendet.";
  } else if (action === "cooldown") {
    task.status = "COOLDOWN";
    task.phase = "Pausiert";
    note = "Aufgabe pausiert.";
  } else if (action === "resume") {
    task.status = "RUNNING";
    task.phase = "Läuft";
    note = "Aufgabe fortgesetzt.";
  }
  task.updated_at = nowIso;
  state.messages[taskId] = state.messages[taskId] || [];
  state.messages[taskId].push({ id: "m_" + Date.now(), role: "system", kind: "control", content: note, created_at: nowIso });
  idbSaveState(state, "demo");
  renderAll();
  toast(note);
}

function renderMarkdownToHtml(md) {
  const raw = String(md || "");
  if (window.marked && typeof window.marked.parse === "function") {
    const html = window.marked.parse(raw, { breaks: true, gfm: true });
    return sanitizeHtml(html);
  }
  return "<p>" + escapeHtml(raw).replace(/\n/g, "<br/>") + "</p>";
}

function renderAttachmentsHtml(attachments) {
  if (!Array.isArray(attachments) || !attachments.length) return "";
  const fileIcon = "<svg class=\"att-file-icon\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z\"/><polyline points=\"14 2 14 8 20 8\"/></svg>";
  const dlIcon = "<svg class=\"att-dl-icon\" width=\"15\" height=\"15\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><polyline points=\"7 10 12 15 17 10\"/><line x1=\"12\" y1=\"15\" x2=\"12\" y2=\"3\"/></svg>";
  const parts = attachments.map((att) => {
    const fileId = String(att.id || att.key || "").trim();
    const rawName = String(att.filename || "Datei");
    const name = escapeHtml(rawName);
    const sizeLabel = att.size ? escapeHtml(formatBytes(att.size)) : "";
    const mime = escapeHtml(att.mime_type || att.contentType || "");
    const demoUrl = (settings.mode === "demo" && att.url && String(att.url).startsWith("blob:")) ? escapeHtml(att.url) : "";
    return (
      "<div class=\"att-file-wrap\">" +
        "<button type=\"button\" class=\"att-file-card\" data-download-file-id=\"" + escapeHtml(fileId) + "\" data-download-filename=\"" + name + "\" data-download-mime=\"" + mime + "\" data-demo-url=\"" + demoUrl + "\" title=\"Datei herunterladen\">" +
          fileIcon +
          "<span class=\"att-file-meta\">" +
            "<span class=\"att-file-name\">" + name + "</span>" +
            (sizeLabel ? "<span class=\"att-file-size\">" + sizeLabel + "</span>" : "") +
          "</span>" +
          "<span class=\"att-file-action\">" + dlIcon + "<span class=\"att-file-status\">Download</span></span>" +
        "</button>" +
        "<div class=\"att-file-error hidden\" role=\"alert\"></div>" +
      "</div>"
    );
  });
  return "<div class=\"msg-attachments\">" + parts.join("") + "</div>";
}

async function triggerAuthenticatedFileDownload(btn) {
  const fileId = btn.getAttribute("data-download-file-id") || "";
  const filename = btn.getAttribute("data-download-filename") || "download";
  const demoUrl = btn.getAttribute("data-demo-url") || "";
  const statusEl = btn.querySelector(".att-file-status");
  const errEl = btn.parentElement ? btn.parentElement.querySelector(".att-file-error") : null;
  if (errEl) { errEl.textContent = ""; errEl.classList.add("hidden"); }

  if (settings.mode === "demo" && demoUrl) {
    const a = document.createElement("a");
    a.href = demoUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  if (!fileId) {
    if (errEl) { errEl.textContent = "Datei-ID fehlt."; errEl.classList.remove("hidden"); }
    return;
  }

  btn.disabled = true;
  btn.classList.add("is-loading");
  if (statusEl) statusEl.textContent = "Lädt…";

  try {
    const res = await fetch(settings.workerUrl + "/api/files/" + encodeURIComponent(fileId), {
      method: "GET",
      headers: { Authorization: "Bearer " + settings.token }
    });
    if (res.status === 401) {
      lockSession("Ungültiger Zugangsschlüssel.");
      throw new Error("Nicht berechtigt (401).");
    }
    if (res.status === 404) {
      throw new Error("Datei abgelaufen oder nicht mehr verfügbar (404).");
    }
    if (!res.ok) {
      throw new Error("Download fehlgeschlagen (HTTP " + res.status + ").");
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(objUrl); } catch {} }, 1500);

    if (statusEl) statusEl.textContent = "Gespeichert";
    setTimeout(() => { if (statusEl) statusEl.textContent = "Download"; }, 2200);
  } catch (err) {
    const msg = (err && err.message) ? err.message : "Download fehlgeschlagen.";
    if (errEl) { errEl.textContent = msg; errEl.classList.remove("hidden"); }
    if (statusEl) statusEl.textContent = "Fehler";
    toast(msg);
  } finally {
    btn.disabled = false;
    btn.classList.remove("is-loading");
  }
}

function renderTopBar() {
  const connPill = $("conn-pill");
  if (connPill) {
    const isLive = settings.mode === "live" && isUnlocked();
    connPill.classList.toggle("live", isLive);
    connPill.title = isLive ? "Verbunden" : "Lokale Vorschau";
  }
  const input = $("composer-input");
  if (input) input.placeholder = "Nachricht an SynCore-SI…";
}

function renderMenu() {
  const tasks = sortedTasks();
  const listEl = $("menu-tasks-list");
  if (!listEl) return;
  if (!tasks.length) {
    listEl.innerHTML = "<div class=\"sidebar-empty\">Noch keine Chats.</div>";
    return;
  }
  const trashSvg = "<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><polyline points=\"3 6 5 6 21 6\"/><path d=\"M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6\"/><path d=\"M10 11v6M14 11v6\"/><path d=\"M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2\"/></svg>";
  listEl.innerHTML = tasks.map((t) => {
    const activeCls = (!isWelcomeView && !visualizerOpen && t.id === selectedTaskId) ? " active" : "";
    const title = escapeHtml(t.title || "Neuer Chat");
    const tid = escapeHtml(t.id);
    return (
      "<div class=\"sidebar-chat-row" + activeCls + "\">" +
        "<button type=\"button\" class=\"sidebar-chat-select\" data-task-id=\"" + tid + "\" title=\"" + title + "\">" + title + "</button>" +
        "<button type=\"button\" class=\"sidebar-chat-delete\" data-delete-task-id=\"" + tid + "\" title=\"Chat löschen\" aria-label=\"Chat löschen\">" + trashSvg + "</button>" +
      "</div>"
    );
  }).join("");
}

function ensureTopbarCore3D() {
  if (topbarCore3d) return;
  const el = $("topbar-core-3d");
  if (el) topbarCore3d = new SyntheticCore3D(el, { size: 26, compact: true });
}

function ensureVisCore3D() {
  if (!visCore3d) {
    const el = $("vis-core-3d");
    if (el) visCore3d = new SyntheticCore3D(el, { size: 152, compact: false });
  }
  if (!visHeaderCore3d) {
    const hel = $("vis-header-core-3d");
    if (hel) visHeaderCore3d = new SyntheticCore3D(hel, { size: 32, compact: true });
  }
}

function ensureWelcomeOrb() {
  if (welcomeOrb) return;
  const container = $("welcome-orb");
  if (container) {
    welcomeOrb = new SyntheticCore3D(container, { size: 144, compact: false });
  }
}

function renderVisualizer() {
  if (!visData) return;

  $("vis-stand").textContent = "Stand: " + (visData.stand_mez || "—");

  const core = visData.core_activity || {};
  $("vis-cycle-num").textContent = "Zyklus " + String(core.latest_cycle != null ? core.latest_cycle : "—").padStart(3, "0");
  const pill = $("vis-confirm-pill");
  pill.textContent = core.confirmation_state || "Unbestätigt";
  pill.classList.toggle("warn", Boolean(core.is_unconfirmed));

  const facts = [
    { k: "Sperrzustand", v: (core.lock_state || "—") + (core.lock_detail ? " · " + core.lock_detail : "") },
    { k: "Vorabregistrierung", v: core.preregistration || "—" },
    { k: "Ergebnis (Zyklus " + String(core.latest_cycle || "—").padStart(3, "0") + ")", v: core.result_summary || "—" },
    { k: "Agenten & Stränge", v: core.agents_summary || "1 Haupt-Agent aktiv · 6 Spezialagenten (auf Auftrag) · 12 Parallelstränge/Zyklus" },
    { k: "Kennzahlenstand", v: core.metrics_note || "—" }
  ];
  $("vis-core-facts").innerHTML = facts.map((f) =>
    "<div class=\"vis-fact\"><span class=\"vis-fact-k\">" + escapeHtml(f.k) + "</span><span class=\"vis-fact-v\">" + escapeHtml(f.v) + "</span></div>"
  ).join("");

  // 5 Kernziele (klare Prozentanzeige, 0–100 %-Skala, Messparameter & Prognose)
  const goals = Array.isArray(visData.goals) ? visData.goals : [];
  $("vis-goals-list").innerHTML = goals.map((g, idx) => {
    const measured = typeof g.achieved_pct === "number" && Number.isFinite(g.achieved_pct);
    const pct = measured ? Math.max(0, Math.min(100, g.achieved_pct)) : 0;
    const pctReadout = measured ? (Number.isInteger(pct) ? String(pct) : pct.toFixed(1).replace(".", ",")) + " %" : "— %";
    const pctCls = measured ? (pct > 0 ? " positive" : " zero") : "";
    const badgeText = (g.status_badge && String(g.status_badge).trim()) ? g.status_badge : (measured ? "abgeleitet" : "nicht messbar");
    const paramText = (g.parameter && String(g.parameter).trim())
      ? g.parameter
      : "100-%-Kriterium noch offen";
    const forecastVal = (g.forecast && String(g.forecast).trim())
      ? g.forecast
      : "keine belastbare Prognose";
    const fillHtml = measured
      ? "<div class=\"vis-goal-fill\" style=\"width:" + pct + "%\"></div>"
      : "<div class=\"vis-goal-fill unmeasured\"></div>";
    const num = String(idx + 1).padStart(2, "0");
    return (
      "<div class=\"vis-goal-row\">" +
        "<div class=\"vis-goal-top\">" +
          "<div class=\"vis-goal-title-wrap\">" +
            "<span class=\"vis-goal-idx\">" + num + "</span>" +
            "<span class=\"vis-goal-name\">" + escapeHtml(g.label || "") + "</span>" +
          "</div>" +
          "<div class=\"vis-goal-right\">" +
            "<span class=\"vis-goal-pct-readout" + pctCls + "\">" + escapeHtml(pctReadout) + "</span>" +
            "<span class=\"vis-goal-val mono" + (measured ? " measured" : "") + "\">" + escapeHtml(badgeText) + "</span>" +
          "</div>" +
        "</div>" +
        "<div class=\"vis-goal-track\">" + fillHtml + "</div>" +
        "<div class=\"vis-goal-scale\"><span>0 %</span><span>100 %</span></div>" +
        "<div class=\"vis-goal-param\"><span class=\"vis-param-label\">Basis: </span><span>" + escapeHtml(paramText) + "</span></div>" +
        "<div class=\"vis-goal-forecast\"><span class=\"vis-forecast-label\">Prognose bis 100 %:</span><span>" + escapeHtml(forecastVal) + "</span></div>" +
      "</div>"
    );
  }).join("");

  // Aktive Forschungsstränge im Kern
  const tracksEl = $("vis-research-tracks");
  if (tracksEl) {
    const tracks = Array.isArray(visData.researchTracks) ? visData.researchTracks : [];
    tracksEl.innerHTML = tracks.map((tr) =>
      "<div class=\"vis-track-item\">" +
        "<div class=\"vis-track-top\">" +
          "<span class=\"vis-track-title\">" + escapeHtml(tr.title || "") + "</span>" +
          "<span class=\"vis-track-pill\">" + escapeHtml(tr.status || "Aktiv") + "</span>" +
        "</div>" +
        (tr.detail ? "<div class=\"vis-track-detail\">" + escapeHtml(tr.detail) + "</div>" : "") +
      "</div>"
    ).join("");
  }

  // Wachstumsgraph (nur echte Messpunkte, sichtbare Lücken ohne Interpolation)
  renderGrowthChart(visData.growth || {});
}

function renderGrowthChart(growth) {
  const svg = $("vis-growth-svg");
  if (!svg) return;
  const points = Array.isArray(growth.points) ? growth.points : [];
  const maxCycle = Number(growth.max_cycle) || 71;
  const removed = Array.isArray(growth.removed_cycles) ? growth.removed_cycles : [];

  $("vis-growth-title").textContent = (growth.metric_label || "Wachstumsverlauf") + " (Z0 bis Z" + maxCycle + ")";
  $("vis-growth-badge").textContent = growth.metric_type || "abgeleitet";
  $("vis-growth-sub").textContent = growth.metric_formula_note || "";

  const W = 720, H = 210;
  const padL = 42, padR = 18, padT = 16, padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxY = 40;

  const xOf = (c) => padL + (c / maxCycle) * plotW;
  const yOf = (v) => padT + plotH - (Math.max(0, Math.min(maxY, v)) / maxY) * plotH;

  let parts = [];

  // Horizontale Hilfslinien (0 %, 10 %, 20 %, 30 %, 40 %)
  for (const yv of [0, 10, 20, 30, 40]) {
    const y = yOf(yv).toFixed(1);
    parts.push("<line x1=\"" + padL + "\" y1=\"" + y + "\" x2=\"" + (W - padR) + "\" y2=\"" + y + "\" stroke=\"rgba(255,255,255,0.07)\" stroke-width=\"1\"/>");
    parts.push("<text x=\"" + (padL - 8) + "\" y=\"" + (Number(y) + 3.5).toFixed(1) + "\" text-anchor=\"end\" fill=\"#8b95a9\" font-size=\"10\" font-family=\"JetBrains Mono, monospace\">" + yv + " %</text>");
  }

  // Entfernte / übersprungene Zyklen (68-70) schwach markieren, nicht als Messwert
  if (removed.length) {
    const rMin = Math.min(...removed);
    const rMax = Math.max(...removed);
    const rx1 = xOf(rMin - 0.5);
    const rx2 = xOf(rMax + 0.5);
    parts.push("<rect x=\"" + rx1.toFixed(1) + "\" y=\"" + padT + "\" width=\"" + Math.max(4, rx2 - rx1).toFixed(1) + "\" height=\"" + plotH + "\" fill=\"rgba(248,113,113,0.12)\" rx=\"3\"/>");
  }

  // X-Achsen-Markierungen (Z0, Z1, Z12, Z25, Z40, Z55, Z64, Z71)
  const ticks = maxCycle >= 85 ? [0, 12, 25, 40, 55, 63, 75, maxCycle] : [0, 12, 25, 40, 55, 63, maxCycle];
  for (const c of ticks) {
    const x = xOf(c).toFixed(1);
    parts.push("<line x1=\"" + x + "\" y1=\"" + (padT + plotH) + "\" x2=\"" + x + "\" y2=\"" + (padT + plotH + 4) + "\" stroke=\"rgba(255,255,255,0.22)\" stroke-width=\"1\"/>");
    parts.push("<text x=\"" + x + "\" y=\"" + (H - 8) + "\" text-anchor=\"middle\" fill=\"" + (c === 0 || c === maxCycle ? "#eceff6" : "#8b95a9") + "\" font-size=\"10\" font-family=\"JetBrains Mono, monospace\">Z" + c + "</text>");
  }

  // Nur direkt aufeinanderfolgende geprüfte Zyklen verbinden (c2 === c1 + 1), Lücken bleiben offen!
  const segments = [];
  let cur = [];
  for (const pt of points) {
    if (!cur.length || pt[0] === cur[cur.length - 1][0] + 1) {
      cur.push(pt);
    } else {
      segments.push(cur);
      cur = [pt];
    }
  }
  if (cur.length) segments.push(cur);

  for (const seg of segments) {
    if (seg.length >= 2) {
      const d = seg.map((p, i) => (i === 0 ? "M" : "L") + xOf(p[0]).toFixed(1) + "," + yOf(p[1]).toFixed(1)).join(" ");
      parts.push("<path d=\"" + d + "\" fill=\"none\" stroke=\"#06b6d4\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>");
    }
  }

  // Einzelne geprüfte Messpunkte
  for (const [c, v] of points) {
    const cx = xOf(c).toFixed(1);
    const cy = yOf(v).toFixed(1);
    const col = c === 0 ? "#94a3b8" : (c === 63 ? "#22d3ee" : "#06b6d4");
    parts.push("<circle class=\"vis-pt\" cx=\"" + cx + "\" cy=\"" + cy + "\" r=\"3.2\" fill=\"" + col + "\" stroke=\"#0b0d12\" stroke-width=\"1.2\" data-cycle=\"" + c + "\" data-val=\"" + v + "\"/>");
  }

  svg.innerHTML = parts.join("");

  $("vis-growth-legend").innerHTML =
    "<span>Ursprung: Z0 (0,0 % Systemstart)</span>" +
    "<span>Dokumentierte Zyklen (abgeleitet): " + (points.length - 1) + " (Z12–Z63 mit Lücken)</span>" +
    "<span>Ohne Verbindung: Lücken ohne Wert (keine Interpolation)</span>" +
    "<span>Rot: Z68–Z70 entfernt (Z62, Z64 nicht erfasst)</span>";

  const tip = $("vis-chart-tooltip");
  svg.onmousemove = (ev) => {
    const t = ev.target;
    if (t && t.classList && t.classList.contains("vis-pt")) {
      const c = t.getAttribute("data-cycle");
      const v = Number(t.getAttribute("data-val")).toFixed(1).replace(".", ",");
      const label = c === "0" ? "Zyklus 0 (Systemstart) · 0,0 %" : ("Zyklus " + c + " · " + v + " % (abgeleitet)");
      tip.textContent = label;
      const rect = svg.getBoundingClientRect();
      const x = Math.min(Math.max(8, ev.clientX - rect.left - 60), Math.max(8, rect.width - 190));
      const y = Math.max(4, ev.clientY - rect.top - 34);
      tip.style.left = x + "px";
      tip.style.top = y + "px";
      tip.classList.remove("hidden");
    } else {
      tip.classList.add("hidden");
    }
  };
  svg.onmouseleave = () => tip.classList.add("hidden");
}

function formatThoughtDurationDe(sec) {
  const s = Math.max(1, Math.round(sec));
  if (s < 60) return "Nachgedacht für " + s + " Sek.";
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? ("Nachgedacht für " + m + " Min. " + rem + " Sek.") : ("Nachgedacht für " + m + " Min.");
}

function extractThinkingAndBody(msg) {
  let rawContent = String(msg.content || "");
  let steps = [];
  let inlineThink = "";

  const thinkMatch = rawContent.match(/<thinking>([\s\S]*?)<\/thinking>/i);
  if (thinkMatch) {
    inlineThink = thinkMatch[1].trim();
    rawContent = rawContent.replace(/<thinking>[\s\S]*?<\/thinking>/gi, "").trim();
  }

  const rawSteps = msg.steps || msg.thought_steps;
  if (Array.isArray(rawSteps)) {
    steps = rawSteps.map((x) => String(x || "").trim()).filter(Boolean);
  }
  const rawTrace = msg.thinking || msg.reasoning || inlineThink;
  if (!steps.length && typeof rawTrace === "string" && rawTrace.trim()) {
    steps = rawTrace.trim().split(/\n+/).map((x) => x.replace(/^[-*•]\s*/, "").trim()).filter(Boolean);
  } else if (!steps.length && Array.isArray(rawTrace)) {
    steps = rawTrace.map((x) => String(x || "").trim()).filter(Boolean);
  }

  return { cleanContent: rawContent, steps };
}

function extractMessageSources(msg, cleanContent) {
  const map = new Map();
  const addUrl = (url, title) => {
    try {
      const u = new URL(String(url || "").trim());
      if (u.protocol !== "https:" && u.protocol !== "http:") return;
      const key = u.href;
      if (map.has(key)) return;
      const host = u.hostname.replace(/^www\./, "");
      const label = (title && String(title).trim()) ? String(title).trim() : host;
      map.set(key, { url: key, label, host });
    } catch {}
  };

  const list = msg.sources || msg.citations;
  if (Array.isArray(list)) {
    for (const s of list) {
      if (typeof s === "string") addUrl(s, "");
      else if (s && typeof s === "object") addUrl(s.url || s.href, s.title || s.label || "");
    }
  }

  const mdLinks = cleanContent.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g);
  for (const m of mdLinks) addUrl(m[2], m[1]);

  const bareUrls = cleanContent.matchAll(/(?<![\("'])(https?:\/\/[^\s<>()\[\]"']+)/g);
  for (const m of bareUrls) {
    const cleaned = m[1].replace(/[.,;:!?]+$/, "");
    addUrl(cleaned, "");
  }

  return [...map.values()];
}

function renderChat() {
  const visEl = $("visualizer-panel");
  const welcomeEl = $("welcome-view");
  const streamEl = $("chat-stream");
  const mainEl = $("chat-main");
  const composerShell = $("composer-shell");

  if (visualizerOpen) {
    stopThinkingTimer();
    visEl.classList.remove("hidden");
    welcomeEl.classList.add("hidden");
    streamEl.classList.add("hidden");
    if (composerShell) composerShell.classList.add("hidden");
    renderVisualizer();
    return;
  }

  visEl.classList.add("hidden");
  if (composerShell) composerShell.classList.remove("hidden");
  const task = getSelectedTask();

  if (!task) {
    stopThinkingTimer();
    welcomeEl.classList.remove("hidden");
    streamEl.classList.add("hidden");
    streamEl.innerHTML = "";
    return;
  }

  welcomeEl.classList.add("hidden");
  streamEl.classList.remove("hidden");

  const msgs = (state && state.messages && Array.isArray(state.messages[task.id])) ? state.messages[task.id] : [];
  if (!msgs.length) {
    welcomeEl.classList.remove("hidden");
    streamEl.classList.add("hidden");
    streamEl.innerHTML = "";
    return;
  }

  const nearBottom = (mainEl.scrollHeight - mainEl.scrollTop - mainEl.clientHeight) < 120;
  const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
  const isThinking = Boolean(lastMsg && lastMsg.role === "user");
  const parsedStart = isThinking && lastMsg.created_at ? Date.parse(lastMsg.created_at) : NaN;
  const thinkingStartMs = isThinking ? (Number.isFinite(parsedStart) ? parsedStart : Date.now()) : null;
  const initialElapsed = isThinking ? formatElapsed(Date.now() - thinkingStartMs) : "0:00";
  const waitingHtml = isThinking
    ? "<div class=\"msg-row assistant thinking\" role=\"status\" aria-live=\"polite\">" +
        "<img src=\"./assets/syncore-si-mark-dark.svg?v=20261223-1\" alt=\"SynCore-SI\" class=\"msg-avatar thinking-pulse\" />" +
        "<div class=\"msg-content-wrap\">" +
          "<div class=\"thinking-line\">" +
            "<span class=\"thinking-label\">SynCore-SI denkt nach</span>" +
            "<span class=\"thinking-dots\" aria-hidden=\"true\"><span></span><span></span><span></span></span>" +
            "<span id=\"thinking-elapsed\" class=\"thinking-elapsed\">Verstrichen: " + initialElapsed + "</span>" +
          "</div>" +
        "</div>" +
      "</div>"
    : "";
  streamEl.innerHTML = msgs.map((m, idx) => {
    const role = m.role === "user" ? "user" : (m.role === "system" ? "system" : "assistant");
    const attHtml = renderAttachmentsHtml(m.attachments);

    if (role === "user") {
      const bodyHtml = renderMarkdownToHtml(m.content || "");
      return (
        "<div class=\"msg-row user\">" +
          "<div class=\"msg-content-wrap\">" +
            "<div class=\"msg-bubble\">" + bodyHtml + attHtml + "</div>" +
          "</div>" +
        "</div>"
      );
    }

    if (role === "system") {
      return "<div class=\"msg-row system\"><div class=\"msg-bubble\">" + escapeHtml(m.content || "") + "</div></div>";
    }

    // Assistenten-Antwort: echte Denkzeit, einklappbarer Gedankengang & echte Quellen
    const { cleanContent, steps } = extractThinkingAndBody(m);
    const bodyHtml = renderMarkdownToHtml(cleanContent);
    const sources = extractMessageSources(m, cleanContent);

    let prevUserTs = NaN;
    for (let j = idx - 1; j >= 0; j--) {
      if (msgs[j] && msgs[j].role === "user") {
        prevUserTs = Date.parse(msgs[j].created_at || msgs[j].timestamp || "");
        break;
      }
    }
    const curTs = Date.parse(m.created_at || m.timestamp || "");
    const deltaSec = (Number.isFinite(prevUserTs) && Number.isFinite(curTs) && curTs > prevUserTs)
      ? Math.round((curTs - prevUserTs) / 1000)
      : null;
    const summaryLabel = (deltaSec != null && deltaSec > 0 && deltaSec < 86400)
      ? formatThoughtDurationDe(deltaSec)
      : "Gedankengang";

    const thoughtInner = steps.length
      ? "<ul class=\"thought-steps\">" + steps.map((s) => "<li>" + escapeHtml(s) + "</li>").join("") + "</ul>"
      : "<p class=\"thought-empty\">Für diese Antwort wurde kein detaillierter Gedankengang übermittelt.</p>";

    const thoughtHtml =
      "<details class=\"thought-box\">" +
        "<summary class=\"thought-summary\"><span>" + escapeHtml(summaryLabel) + "</span><span class=\"thought-chevron\" aria-hidden=\"true\">▸</span></summary>" +
        "<div class=\"thought-body\">" + thoughtInner + "</div>" +
      "</details>";

    const sourcesHtml = sources.length
      ? "<div class=\"msg-sources\"><span class=\"sources-label\">Quellen</span>" +
          sources.map((src) =>
            "<a class=\"source-pill\" href=\"" + escapeHtml(src.url) + "\" target=\"_blank\" rel=\"noopener noreferrer\" title=\"" + escapeHtml(src.url) + "\">" + escapeHtml(src.label) + "</a>"
          ).join("") +
        "</div>"
      : "";

    return (
      "<div class=\"msg-row assistant\">" +
        "<img src=\"./assets/syncore-si-mark-dark.svg?v=20261223-1\" alt=\"SynCore-SI\" class=\"msg-avatar\" />" +
        "<div class=\"msg-content-wrap\">" +
          thoughtHtml +
          "<div class=\"msg-bubble\">" + bodyHtml + attHtml + "</div>" +
          sourcesHtml +
        "</div>" +
      "</div>"
    );
  }).join("") + waitingHtml;
  syncThinkingTimer(thinkingStartMs);

  if (window.renderMathInElement) {
    try {
      window.renderMathInElement(streamEl, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false }
        ],
        throwOnError: false
      });
    } catch {}
  }
  if (window.hljs) {
    streamEl.querySelectorAll("pre code").forEach((block) => {
      try { window.hljs.highlightElement(block); } catch {}
    });
  }

  if (forceScrollNextRender || nearBottom) {
    forceScrollNextRender = false;
    requestAnimationFrame(() => { mainEl.scrollTop = mainEl.scrollHeight; });
  }
}

function renderPendingAttachments() {
  const wrap = $("pending-attachments");
  if (!pendingAttachments.length) {
    wrap.classList.add("hidden");
    wrap.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  wrap.innerHTML = pendingAttachments.map((a) => {
    const status = a.uploading ? (" " + a.progress + " %") : (" · " + formatBytes(a.size));
    return (
      "<div class=\"pending-chip\">" +
        "<span class=\"pending-name\">" + escapeHtml(a.filename) + "</span>" +
        "<span class=\"mono muted\">" + escapeHtml(status) + "</span>" +
        "<button type=\"button\" class=\"pending-remove\" data-remove-att=\"" + escapeHtml(a.tempId) + "\" aria-label=\"Entfernen\">×</button>" +
      "</div>"
    );
  }).join("");
}

function updateSendButtonState() {
  const input = $("composer-input");
  const hasText = input.value.trim().length > 0;
  const hasReadyAtt = pendingAttachments.some((a) => !a.uploading);
  const anyUploading = pendingAttachments.some((a) => a.uploading);
  $("btn-send").disabled = anyUploading || (!hasText && !hasReadyAtt);
}

function renderAll() {
  renderTopBar();
  renderChat();
  if (menuOpen) renderMenu();
  if (scene3d && state && Array.isArray(state.tasks)) {
    scene3d.update(state.tasks, selectedTaskId);
  }
  updateSendButtonState();
}

function startDemoSimulation() {
  clearInterval(demoSimTimer);
  demoSimTimer = setInterval(() => {
    if (settings.mode !== "demo" || !state || !Array.isArray(state.tasks)) return;
    let changed = false;
    for (const t of state.tasks) {
      if (t.status === "RUNNING" && (Number(t.progress_pct) || 0) < 96) {
        t.progress_pct = Math.min(96, (Number(t.progress_pct) || 0) + 2);
        changed = true;
      }
    }
    if (changed) {
      renderTopBar();
      if (menuOpen) renderMenu();
    }
  }, 4000);
}

function openSettingsModal() {
  closeMenu();
  $("settings-worker-url").value = settings.workerUrl || DEFAULT_WORKER_URL;
  $("settings-poll-ms").value = String(settings.pollMs || 2500);
  $("settings-modal").classList.remove("hidden");
}

function openSwarmModal() {
  closeMenu();
  $("swarm-modal").classList.remove("hidden");
  if (!scene3d) {
    scene3d = new SwarmScene3D($("scene3d-container"), $("scene3d-tooltip"), {
      onSelectTask: (id) => {
        isWelcomeView = false;
        visualizerOpen = false;
        selectedTaskId = id;
        forceScrollNextRender = true;
        $("swarm-modal").classList.add("hidden");
        renderAll();
      }
    });
  }
  if (state && Array.isArray(state.tasks)) {
    scene3d.update(state.tasks, selectedTaskId);
  }
  requestAnimationFrame(() => { if (scene3d) scene3d.resize(); });
}

function startNewTaskView() {
  closeMenu();
  visualizerOpen = false;
  $("btn-visualizer-toggle").classList.remove("active");
  $("btn-visualizer-toggle").setAttribute("aria-expanded", "false");
  isWelcomeView = true;
  selectedTaskId = null;
  renderAll();
  $("composer-input").focus();
}

function wireEvents() {
  $("btn-menu").addEventListener("click", toggleMenu);
  const closeSidebarBtn = $("btn-sidebar-close");
  if (closeSidebarBtn) closeSidebarBtn.addEventListener("click", closeMenu);
  $("menu-backdrop").addEventListener("click", closeMenu);
  $("btn-quick-new").addEventListener("click", startNewTaskView);
  $("menu-new-task").addEventListener("click", startNewTaskView);
  $("btn-visualizer-toggle").addEventListener("click", toggleVisualizer);
  $("menu-visualizer").addEventListener("click", openVisualizer);
  $("btn-vis-close").addEventListener("click", closeVisualizer);

  const menuUploadBtn = $("menu-upload");
  if (menuUploadBtn) menuUploadBtn.addEventListener("click", () => { closeMenu(); $("file-input").click(); });
  $("btn-attach").addEventListener("click", () => $("file-input").click());
  $("file-input").addEventListener("change", (ev) => {
    handleFilesSelected(ev.target.files);
    ev.target.value = "";
  });

  $("menu-tasks-list").addEventListener("click", (ev) => {
    const delBtn = ev.target.closest("[data-delete-task-id]");
    if (delBtn) {
      ev.stopPropagation();
      deleteChat(delBtn.getAttribute("data-delete-task-id"));
      return;
    }
    const btn = ev.target.closest("[data-task-id]");
    if (!btn) return;
    selectedTaskId = btn.getAttribute("data-task-id");
    isWelcomeView = false;
    visualizerOpen = false;
    $("btn-visualizer-toggle").classList.remove("active");
    $("btn-visualizer-toggle").setAttribute("aria-expanded", "false");
    forceScrollNextRender = true;
    closeMenu();
    renderAll();
  });

  if ($("btn-ctrl-pause")) $("btn-ctrl-pause").addEventListener("click", () => { const t = getSelectedTask(); if (t) { closeMenu(); controlTask(t.id, "cooldown"); } });
  if ($("btn-ctrl-resume")) $("btn-ctrl-resume").addEventListener("click", () => { const t = getSelectedTask(); if (t) { closeMenu(); controlTask(t.id, "resume"); } });
  if ($("btn-ctrl-kill")) $("btn-ctrl-kill").addEventListener("click", () => { const t = getSelectedTask(); if (t) { closeMenu(); controlTask(t.id, "kill"); } });
  if ($("menu-swarm-3d")) $("menu-swarm-3d").addEventListener("click", openSwarmModal);
  if ($("menu-settings")) $("menu-settings").addEventListener("click", openSettingsModal);
  $("menu-logout").addEventListener("click", () => lockSession(""));

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-close-modal");
      if (id && $(id)) $(id).classList.add("hidden");
    });
  });

  ["swarm-modal", "settings-modal", "lightbox-modal"].forEach((id) => {
    const m = $(id);
    if (m) m.addEventListener("click", (ev) => {
      if (ev.target === m) m.classList.add("hidden");
    });
  });

  if ($("settings-form")) $("settings-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const url = normalizeWorkerUrl($("settings-worker-url").value);
    const pollMs = Math.max(1000, Math.min(60000, Number($("settings-poll-ms").value) || 2500));
    if (url && /^https:\/\/[^\s/]+/.test(url)) settings.workerUrl = url;
    settings.pollMs = pollMs;
    saveSettings();
    $("settings-modal").classList.add("hidden");
    toast("Verbindung gespeichert");
    if (settings.mode === "live" && isUnlocked()) {
      lastEtag = null;
      pollLiveState();
    }
  });

  $("chat-stream").addEventListener("click", (ev) => {
    const dlBtn = ev.target.closest("[data-download-file-id]");
    if (dlBtn) {
      ev.preventDefault();
      triggerAuthenticatedFileDownload(dlBtn);
      return;
    }
    const img = ev.target.closest("[data-lightbox]");
    if (!img) return;
    $("lightbox-img").src = img.getAttribute("data-lightbox");
    $("lightbox-modal").classList.remove("hidden");
  });

  $("pending-attachments").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-remove-att]");
    if (!btn) return;
    const id = btn.getAttribute("data-remove-att");
    const idx = pendingAttachments.findIndex((a) => a.tempId === id);
    if (idx === -1) return;
    const item = pendingAttachments[idx];
    item.aborted = true;
    if (item.xhr) { try { item.xhr.abort(); } catch {} }
    if (item.previewUrl && item.previewUrl.startsWith("blob:")) { try { URL.revokeObjectURL(item.previewUrl); } catch {} }
    pendingAttachments.splice(idx, 1);
    renderPendingAttachments();
    updateSendButtonState();
  });

  const input = $("composer-input");
  input.addEventListener("input", () => {
    showComposerError("");
    input.style.height = "auto";
    input.style.height = Math.min(180, input.scrollHeight) + "px";
    updateSendButtonState();
  });
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      if (!$("btn-send").disabled) $("composer-form").requestSubmit();
    }
  });

  $("composer-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (pendingAttachments.some((a) => a.uploading)) return;
    const text = input.value.trim();
    const readyAtts = pendingAttachments.map((a) => ({
      id: a.id || a.key,
      filename: a.filename,
      mime_type: a.mime_type || a.contentType || "application/octet-stream",
      size: a.size,
      ...(settings.mode === "demo" && a.url ? { url: a.url } : {})
    }));
    if (!text && !readyAtts.length) return;

    input.value = "";
    input.style.height = "auto";
    pendingAttachments = [];
    renderPendingAttachments();
    updateSendButtonState();

    showComposerError("");
    try {
      const task = getSelectedTask();
      if (!task || isWelcomeView) {
        await spawnNewTask({ title: text.slice(0, 60) || "Neue Aufgabe", prompt: text, attachments: readyAtts });
      } else {
        const kind = text === "/status" ? "status_query" : "message";
        await sendTaskMessage(task.id, text, kind, readyAtts);
      }
    } catch (err) {
      toast("Senden fehlgeschlagen: " + (err && err.message ? err.message : "Unbekannter Fehler"));
    }
  });

  document.querySelectorAll("[data-toggle-pw]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = $(btn.getAttribute("data-toggle-pw"));
      if (!target) return;
      const show = target.type === "password";
      target.type = show ? "text" : "password";
      btn.textContent = show ? "Verbergen" : "Anzeigen";
    });
  });

  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      if (visualizerOpen) closeVisualizer();
      closeAllModals();
    }
  });

  window.addEventListener("dragenter", (ev) => {
    if (isGateVisible()) return;
    if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes("Files")) {
      ev.preventDefault();
      dragDepth++;
      $("drop-overlay").classList.remove("hidden");
    }
  });
  window.addEventListener("dragover", (ev) => {
    if (isGateVisible()) return;
    if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes("Files")) {
      ev.preventDefault();
    }
  });
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) $("drop-overlay").classList.add("hidden");
  });
  window.addEventListener("drop", (ev) => {
    if (isGateVisible()) return;
    ev.preventDefault();
    dragDepth = 0;
    $("drop-overlay").classList.add("hidden");
    if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
      handleFilesSelected(ev.dataTransfer.files);
    }
  });
}

function wireGate() {
  $("gate-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const token = $("gate-token").value.trim();
    const url = normalizeWorkerUrl($("gate-worker-url").value);
    $("gate-worker-url").value = url;

    if (!token) {
      $("gate-error").textContent = "Bitte Zugangsschlüssel eingeben.";
      $("gate-token").focus();
      return;
    }
    if (!/^https:\/\/[^\s/]+/.test(url)) {
      $("gate-error").textContent = "Bitte eine gültige Verbindungsadresse (https://…) eingeben.";
      $("gate-worker-url").focus();
      return;
    }

    const unlockBtn = $("btn-gate-unlock");
    unlockBtn.disabled = true;
    const origText = unlockBtn.textContent;
    unlockBtn.textContent = "Prüfe Zugang…";
    $("gate-error").textContent = "";

    try {
      const res = await fetch(url + "/api/state", { headers: { Authorization: "Bearer " + token } });
      if (res.status === 401 || res.status === 403) {
        $("gate-error").textContent = "Zugangsschlüssel ungültig.";
        return;
      }
      if (res.status === 503) {
        $("gate-error").textContent = "Gegenstelle derzeit nicht vollständig eingerichtet (Statuscode 503).";
        return;
      }
      if (!res.ok && res.status !== 304) {
        $("gate-error").textContent = "Verbindung abgelehnt (Statuscode " + res.status + ").";
        return;
      }
    } catch {
      $("gate-error").textContent = "Verbindungsadresse nicht erreichbar.";
      return;
    } finally {
      unlockBtn.disabled = false;
      unlockBtn.textContent = origText;
    }

    try {
      settings.mode = "live";
      settings.workerUrl = url;
      settings.token = token;
      storeToken(token, $("gate-remember").checked);
      saveSettings();
      $("gate-token").value = "";
      hideGate();
      lastEtag = null;
      clearInterval(demoSimTimer);
      state = createEmptyLiveState();
      selectedTaskId = null;
      isWelcomeView = false;
      await pollLiveState();
      toast("Direktchat entsperrt");
    } catch (err) {
      const msg = "Entsperren fehlgeschlagen: " + (err && err.message ? err.message : String(err));
      showGate(msg);
    }
  });

  $("btn-gate-demo").addEventListener("click", async () => {
    clearToken();
    settings.token = "";
    settings.mode = "demo";
    saveSettings();
    try { sessionStorage.setItem(UNLOCK_KEY, "demo"); } catch {}
    hideGate();
    clearTimeout(pollTimer);
    const cachedDemo = await idbLoadState("demo");
    state = (cachedDemo && Array.isArray(cachedDemo.tasks) && cachedDemo.tasks.length) ? cachedDemo : createDemoState();
    isWelcomeView = false;
    selectedTaskId = sortedTasks()[0]?.id || null;
    forceScrollNextRender = true;
    startDemoSimulation();
    renderAll();
    toast("Lokale Vorschau geöffnet");
  });
}

async function init() {
  wireEvents();
  wireGate();
  loadVisualizerData();

  if (!isUnlocked()) {
    settings.mode = "demo";
    state = createEmptyLiveState();
    isWelcomeView = true;
    showGate("");
    renderAll();
    return;
  }

  hideGate();
  if (settings.mode === "live" && settings.workerUrl) {
    const cachedLive = await idbLoadState("live");
    state = (cachedLive && Array.isArray(cachedLive.tasks)) ? cachedLive : createEmptyLiveState();
    selectedTaskId = null;
    isWelcomeView = false;
    ensureValidSelection();
    renderAll();
    pollLiveState();
  } else {
    const cachedDemo = await idbLoadState("demo");
    state = (cachedDemo && Array.isArray(cachedDemo.tasks) && cachedDemo.tasks.length) ? cachedDemo : createDemoState();
    selectedTaskId = sortedTasks()[0]?.id || null;
    isWelcomeView = false;
    renderAll();
    startDemoSimulation();
  }
}

init();
