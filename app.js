import { SwarmScene3D, classifyTaskVisual } from "./scene3d.js";

// 100% Free Tier KV Upload Limits (Workers Free + KV Free — ZERO R2)
const MAX_KV_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MiB per file
const KV_CHUNK_THRESHOLD_BYTES = 4 * 1024 * 1024; // >4 MiB uses 4 MiB chunks
const KV_CHUNK_SIZE_BYTES = 4 * 1024 * 1024;

const SETTINGS_KEY = "syncore_ui_settings_v1";
const TOKEN_KEY = "syncore-ui-access-token";
const UNLOCK_KEY = "syncore-ui-unlocked";
const IDB_NAME = "syncore_si_command_center";
const IDB_STORE = "snapshots";

const $ = (id) => document.getElementById(id);

let settings = loadSettings();
let state = null;
let selectedTaskId = null;
let isWelcomeView = false;
let transparencyOpen = false;
let historyFilter = "all";
let historyQuery = "";
let pendingAttachments = [];
let lastEtag = null;
let pollTimer = null;
let demoSimTimer = null;
let scene3d = null;
let welcomeOrb = null;
let miniOrb = null;
let forceScrollNextRender = true;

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
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(UNLOCK_KEY);
  localStorage.removeItem(UNLOCK_KEY);
}

function isUnlocked() {
  const u = sessionStorage.getItem(UNLOCK_KEY) || localStorage.getItem(UNLOCK_KEY);
  if (u === "demo") return true;
  if (u === "live" && !!settings.token && !!settings.workerUrl) return true;
  return false;
}

function isGateVisible() {
  const gate = $("access-gate");
  return !!gate && !gate.classList.contains("hidden");
}

function closeAllModals() {
  ["swarm-modal", "settings-modal", "lightbox-modal"].forEach((id) => {
    const el = $(id);
    if (el) el.classList.add("hidden");
  });
  const expMenu = $("export-menu");
  if (expMenu) expMenu.classList.add("hidden");
}

function showGate(msg) {
  closeAllModals();
  $("access-gate").classList.remove("hidden");
  $("gate-worker-url").value = settings.workerUrl || "https://syncore-si-bridge.z7cdpfm487.workers.dev";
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
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbKeyForMode(mode) {
  return mode === "live" ? "latest_live" : "latest_demo";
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

function createDemoState() {
  const now = Date.now();
  const iso = (offsetSec) => new Date(now + offsetSec * 1000).toISOString();
  const fence = String.fromCharCode(96, 96, 96);
  const tick = String.fromCharCode(96);

  const tasks = [
    {
      id: "demo_task_1",
      title: "Sample Parallel Task 1 — Symbolic Verification",
      prompt: "Sample placeholder prompt (local demo only — no live bot connection).",
      target_agent: "@SynCore-Verification",
      domain: "demo_formal",
      priority: "high",
      status: "RUNNING",
      phase: "Sample Phase · Local Simulation",
      progress_pct: 64,
      started_at: iso(-390),
      updated_at: iso(-8),
      eta_seconds: 195,
      budget: { tokens_used: 9240, tokens_cap: 25000, seconds_cap: 1200 },
      attachments: [],
      falsification: {
        status: "RUNNING_L1_L3",
        hard_signal_score: 0.84,
        red_team_isolated: true,
        checks: [
          { tool: "sympy", label: "Sample symbolic check", exit_code: 0, summary: "Demo placeholder result" },
          { tool: "z3", label: "Sample solver check", exit_code: 0, summary: "Demo placeholder result" }
        ],
        anchors: [
          { source: "Demo", id: "REF-001", url: "https://example.org" }
        ],
        red_team_note: "Sample placeholder note (local demo only)."
      },
      checkpoints: [
        { at: iso(-390), phase: "Dispatched", pct: 5, note: "Demo task initialized locally." },
        { at: iso(-210), phase: "Baseline Check", pct: 32, note: "Demo simulation checkpoint." },
        { at: iso(-95), phase: "Verification Pass", pct: 64, note: "Demo simulation checkpoint." }
      ]
    },
    {
      id: "demo_task_2",
      title: "Sample Parallel Task 2 — Systems Benchmark",
      prompt: "Sample placeholder prompt (local demo only).",
      target_agent: "Auto / Orchestrator",
      domain: "demo_systems",
      priority: "high",
      status: "RED_TEAM",
      phase: "Sample Phase · Adversarial Check",
      progress_pct: 84,
      started_at: iso(-540),
      updated_at: iso(-4),
      eta_seconds: 85,
      budget: { tokens_used: 14800, tokens_cap: 25000, seconds_cap: 1200 },
      attachments: [],
      falsification: {
        status: "RED_TEAM_ISOLATED",
        hard_signal_score: 0.89,
        red_team_isolated: true,
        checks: [
          { tool: "python", label: "Sample benchmark run", exit_code: 0, summary: "Demo placeholder result" }
        ],
        anchors: [
          { source: "Demo", id: "REF-002", url: "https://example.org" }
        ],
        red_team_note: "Sample placeholder note (local demo only)."
      },
      checkpoints: [
        { at: iso(-540), phase: "Dispatched", pct: 4, note: "Demo task initialized locally." },
        { at: iso(-120), phase: "Adversarial Audit", pct: 84, note: "Demo simulation checkpoint." }
      ]
    },
    {
      id: "demo_task_3",
      title: "Sample Completed Task — Verified Demo",
      prompt: "Sample placeholder prompt (local demo only).",
      target_agent: "@SynCore-Knowledge",
      domain: "demo_empirical",
      priority: "normal",
      status: "VERIFIED_ADVANCE",
      phase: "Sample Complete (Demo)",
      progress_pct: 100,
      started_at: iso(-1400),
      updated_at: iso(-420),
      eta_seconds: 0,
      budget: { tokens_used: 11200, tokens_cap: 25000, seconds_cap: 1200 },
      attachments: [],
      falsification: {
        status: "VERIFIED_ADVANCE",
        hard_signal_score: 0.92,
        red_team_isolated: true,
        checks: [
          { tool: "pytest", label: "Sample unit suite", exit_code: 0, summary: "Demo placeholder result" }
        ],
        anchors: [],
        red_team_note: "Sample verified demo task."
      },
      checkpoints: [
        { at: iso(-1400), phase: "Dispatched", pct: 10, note: "Demo task initialized locally." },
        { at: iso(-420), phase: "Completed", pct: 100, note: "Demo task finished." }
      ]
    },
    {
      id: "demo_task_4",
      title: "Sample Pruned Task — Falsified Demo",
      prompt: "Sample placeholder prompt (local demo only).",
      target_agent: "@SynCore-Verification",
      domain: "demo_pruned",
      priority: "normal",
      status: "REJECT_PRUNE",
      phase: "Pruned (Demo)",
      progress_pct: 38,
      started_at: iso(-1900),
      updated_at: iso(-1500),
      eta_seconds: 0,
      budget: { tokens_used: 4300, tokens_cap: 25000, seconds_cap: 1200 },
      attachments: [],
      falsification: {
        status: "FALSIFIED",
        hard_signal_score: 0.18,
        red_team_isolated: true,
        checks: [
          { tool: "z3", label: "Counterexample search", exit_code: 1, summary: "Demo counterexample found" }
        ],
        anchors: [],
        red_team_note: "Sample pruned task demonstrating kill-quota status."
      },
      checkpoints: [
        { at: iso(-1900), phase: "Dispatched", pct: 5, note: "Demo task initialized locally." },
        { at: iso(-1500), phase: "Pruned", pct: 38, note: "Demo task pruned." }
      ]
    }
  ];

  const messages = {
    demo_task_1: [
      { id: "dm_1", role: "user", kind: "message", content: "Run a local demo task to preview the interface, markdown rendering, and file attachment controls.", attachments: [], created_at: iso(-390) },
      { id: "dm_2", role: "assistant", agent: "@SynCore-Verification", kind: "reply", content: "Welcome to **Local Demo Mode** (offline sample data — zero network requests).\n\n- Try sending a message or typing " + tick + "/status" + tick + "\n- Drop or attach a file (up to 20 MB in Live Free KV mode)\n- Click **3D Swarm** to inspect the interactive orbital overlay\n\n" + fence + "python\n# Sample code block\ndef demo_check(x):\n    return x * x >= 0\n" + fence, attachments: [], created_at: iso(-360) }
    ],
    demo_task_2: [
      { id: "dm_3", role: "user", kind: "message", content: "Preview parallel task switching.", attachments: [], created_at: iso(-540) },
      { id: "dm_4", role: "assistant", agent: "Auto / Orchestrator", kind: "reply", content: "This is a second parallel demo stream. Use **Status?**, **Cooldown**, or **Kill** in the top task strip to test live controls.", attachments: [], created_at: iso(-510) }
    ],
    demo_task_3: [
      { id: "dm_5", role: "user", kind: "message", content: "Sample completed task.", attachments: [], created_at: iso(-1400) },
      { id: "dm_6", role: "assistant", agent: "@SynCore-Knowledge", kind: "reply", content: "Sample completed demo transcript.", attachments: [], created_at: iso(-420) }
    ],
    demo_task_4: [
      { id: "dm_7", role: "user", kind: "message", content: "Sample pruned task.", attachments: [], created_at: iso(-1900) },
      { id: "dm_8", role: "system", kind: "control", content: "Task pruned (REJECT_PRUNE) in local demo.", created_at: iso(-1500) }
    ]
  };

  const suggestions = [
    { id: "demo_sug_1", title: "Launch Demo Verification Stream", domain: "demo_formal", agent: "@SynCore-Verification", prompt: "Start a local demo verification stream." },
    { id: "demo_sug_2", title: "Test Parallel Systems Task", domain: "demo_systems", agent: "Auto / Orchestrator", prompt: "Start a local demo parallel task." }
  ];

  return {
    telemetry: {
      cycle: 0,
      genome_version: "demo",
      guidelines_version: "demo",
      active_subagents: 2,
      max_subagents: 12,
      survival_rate: 0.5,
      kill_quota_floor: 0.25,
      mode: "DEMO"
    },
    tasks,
    messages,
    suggestions,
    updated_at: iso(0)
  };
}

function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "—";
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(rem).padStart(2, "0");
  return String(m).padStart(2, "0") + ":" + String(rem).padStart(2, "0");
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) { val /= 1024; idx++; }
  return val.toFixed(idx === 0 ? 0 : 1) + " " + units[idx];
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&" + "amp;")
    .replace(/</g, "&" + "lt;")
    .replace(/>/g, "&" + "gt;")
    .replace(/"/g, "&" + "quot;")
    .replace(/'/g, "&" + "#39;");
}

function sanitizeHtml(dirtyHtml) {
  const tpl = document.createElement("template");
  tpl.innerHTML = dirtyHtml;
  const blockedTags = new Set(["SCRIPT", "IFRAME", "OBJECT", "EMBED", "FORM", "STYLE", "LINK", "META", "BASE"]);
  const walk = (node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (blockedTags.has(child.tagName)) {
          child.remove();
          continue;
        }
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim().toLowerCase();
          if (name.startsWith("on") || ((name === "href" || name === "src") && (val.startsWith("javascript:") || val.startsWith("data:text/html")))) {
            child.removeAttribute(attr.name);
          }
        }
        if (child.tagName === "A") {
          child.setAttribute("target", "_blank");
          child.setAttribute("rel", "noopener noreferrer");
        }
        walk(child);
      }
    }
  };
  walk(tpl.content);
  return tpl.innerHTML;
}

function falsificationMeta(status) {
  switch (status) {
    case "CANDIDATE_FOR_VERIFICATION": return { cls: "amber", dot: "amber", label: "Candidate" };
    case "VERIFIED_ADVANCE": return { cls: "verified", dot: "verified", label: "Verified" };
    case "RED_TEAM_ISOLATED": return { cls: "redteam", dot: "amber", label: "Red-Team" };
    case "RUNNING_L1_L3": return { cls: "running", dot: "running", label: "Checking L1–L3" };
    case "FALSIFIED": return { cls: "falsified", dot: "killed", label: "Falsified" };
    default: return { cls: "unchecked", dot: "running", label: "Unchecked" };
  }
}

function toast(msg) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  $("toast-container").appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function notifyDesktop(title, body) {
  if ("Notification" in window && Notification.permission === "granted") {
    try { new Notification(title, { body }); } catch {}
  }
}

function createEmptyLiveState() {
  const base = createDemoState();
  return { ...base, tasks: [], messages: {}, suggestions: [] };
}

function ensureValidSelection() {
  const tasks = (state && state.tasks) || [];
  if (selectedTaskId && tasks.some((t) => t.id === selectedTaskId)) return;
  if (!tasks.length) { selectedTaskId = null; return; }
  const ts = (t) => Date.parse(t.updated_at || t.started_at || "") || 0;
  const newest = tasks.reduce((a, b) => (ts(b) > ts(a) ? b : a));
  selectedTaskId = newest.id;
  isWelcomeView = false;
  forceScrollNextRender = true;
}

function getSelectedTask() {
  if (isWelcomeView || !state || !state.tasks) return null;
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

async function apiFetch(path, options = {}) {
  if (settings.mode !== "live" || !settings.token || !isUnlocked()) throw new Error("Locked: unlock Live Chat first");
  if (!settings.workerUrl) throw new Error("Worker URL not configured");
  const headers = { Authorization: "Bearer " + settings.token, ...(options.headers || {}) };
  const res = await fetch(settings.workerUrl + path, { ...options, headers });
  if (res.status === 304) return { notModified: true };
  if (res.status === 401) {
    lockSession("Invalid or expired access token");
    throw new Error("Invalid access token");
  }
  if (!res.ok) {
    let errMsg = res.statusText;
    try {
      const data = await res.json();
      errMsg = data.error || errMsg;
    } catch {
      errMsg = await res.text().catch(() => errMsg);
    }
    throw new Error("HTTP " + res.status + ": " + errMsg);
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
      lockSession("Invalid or expired access token");
      return;
    }
    if (res.status === 304) return;
    if (!res.ok) throw new Error("HTTP " + res.status);
    lastEtag = res.headers.get("ETag");
    state = await res.json();
    ensureValidSelection();
    idbSaveState(state, "live");
    renderAll();
  } catch (err) {
    console.warn("Poll failed:", err);
  } finally {
    clearTimeout(pollTimer);
    if (settings.mode === "live" && isUnlocked()) {
      const hasActive = (state?.tasks || []).some((t) => t.status === "RUNNING" || t.status === "RED_TEAM");
      const delay = hasActive ? settings.pollMs : Math.max(settings.pollMs * 4, 12000);
      pollTimer = setTimeout(pollLiveState, delay);
    }
  }
}

async function handleFilesSelected(fileList) {
  if (isGateVisible()) return;
  const files = Array.from(fileList || []);
  for (const file of files) {
    if (file.size > MAX_KV_UPLOAD_BYTES) {
      toast('"' + file.name + '" (' + formatBytes(file.size) + ') exceeds the 20 MB free-tier KV limit. Compress or split it to upload for $0.');
      continue;
    }

    const previewUrl = (file.type && file.type.startsWith("image/")) ? URL.createObjectURL(file) : "";
    const item = {
      tempId: "att_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
      progress: 0,
      elapsed: 0,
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

    if (file.size <= 250 * 1024 && /^(text\/|application\/(json|javascript|xml))|\.(py|js|ts|md|csv|json|toml|yaml|yml)$/i.test(file.type + " " + file.name)) {
      try { item.textSnippet = (await file.text()).slice(0, 2400); } catch {}
    }

    if (settings.mode === "demo") {
      item.url = previewUrl || URL.createObjectURL(file);
      item.key = "demo/" + item.filename;
      const t0 = Date.now();
      for (let p = 15; p <= 100; p += 20) {
        if (item.aborted) break;
        await new Promise((r) => setTimeout(r, 90));
        if (item.aborted) break;
        item.progress = Math.min(100, p);
        item.elapsed = (Date.now() - t0) / 1000;
        renderPendingAttachments();
      }
      if (!item.aborted) {
        item.progress = 100;
        item.uploading = false;
        renderPendingAttachments();
      }
      continue;
    }

    try {
      const t0 = Date.now();
      if (file.size > KV_CHUNK_THRESHOLD_BYTES) {
        await uploadChunkedKV(file, item, t0);
      } else {
        await uploadSingleKV(file, item, t0);
      }
      if (!item.aborted) {
        item.uploading = false;
        item.progress = 100;
        item.elapsed = (Date.now() - t0) / 1000;
        renderPendingAttachments();
      }
    } catch (err) {
      if (item.aborted) continue;
      toast("Upload failed (" + file.name + "): " + err.message);
      if (item.previewUrl && item.previewUrl.startsWith("blob:")) {
        try { URL.revokeObjectURL(item.previewUrl); } catch {}
      }
      pendingAttachments = pendingAttachments.filter((a) => a.tempId !== item.tempId);
      renderPendingAttachments();
    }
  }
}

function uploadSingleKV(file, item, t0) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    item.xhr = xhr;
    xhr.open("PUT", settings.workerUrl + "/api/uploads/single");
    xhr.setRequestHeader("Authorization", "Bearer " + settings.token);
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    xhr.setRequestHeader("X-File-Type", file.type || "application/octet-stream");
    if (selectedTaskId) xhr.setRequestHeader("X-Task-Id", selectedTaskId);
    xhr.upload.onprogress = (e) => {
      if (item.aborted) return;
      if (e.lengthComputable) {
        item.progress = Math.min(99, Math.round((e.loaded / e.total) * 100));
        item.elapsed = (Date.now() - t0) / 1000;
        renderPendingAttachments();
      }
    };
    xhr.onload = () => {
      item.xhr = null;
      if (xhr.status === 401) {
        lockSession("Invalid access token");
        return reject(new Error("Unauthorized"));
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        const res = JSON.parse(xhr.responseText);
        item.key = res.id || res.key;
        item.url = res.url;
        resolve(res);
      } else {
        let msg = "HTTP " + xhr.status;
        try { msg = JSON.parse(xhr.responseText).error || msg; } catch {}
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => { item.xhr = null; reject(new Error("Network error reaching Worker")); };
    xhr.onabort = () => { item.xhr = null; reject(new Error("Upload cancelled")); };
    xhr.send(file);
  });
}

function uploadKvChunkWithProgress(url, chunkBlob, item, baseLoaded, totalSize, t0) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    item.xhr = xhr;
    xhr.open("PUT", url);
    xhr.setRequestHeader("Authorization", "Bearer " + settings.token);
    xhr.upload.onprogress = (e) => {
      if (item.aborted) return;
      if (e.lengthComputable) {
        item.progress = Math.min(98, Math.round(((baseLoaded + e.loaded) / totalSize) * 100));
        item.elapsed = (Date.now() - t0) / 1000;
        renderPendingAttachments();
      }
    };
    xhr.onload = () => {
      item.xhr = null;
      if (xhr.status === 401) {
        lockSession("Invalid access token");
        return reject(new Error("Unauthorized"));
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText));
      } else {
        let msg = "HTTP " + xhr.status;
        try { msg = JSON.parse(xhr.responseText).error || msg; } catch {}
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => { item.xhr = null; reject(new Error("Network error uploading chunk")); };
    xhr.onabort = () => { item.xhr = null; reject(new Error("Upload cancelled")); };
    xhr.send(chunkBlob);
  });
}

async function uploadChunkedKV(file, item, t0) {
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
    if (item.aborted) throw new Error("Upload cancelled");
    const start = (partNumber - 1) * chunkSize;
    const end = Math.min(start + chunkSize, file.size);
    const qs = new URLSearchParams({ id: createRes.id, partNumber: String(partNumber) });
    const partRes = await uploadKvChunkWithProgress(
      settings.workerUrl + "/api/uploads/chunked/part?" + qs.toString(),
      file.slice(start, end),
      item,
      start,
      file.size,
      t0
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

async function spawnNewTask({ title, prompt, target_agent, domain, attachments = [] }) {
  isWelcomeView = false;
  forceScrollNextRender = true;
  if (settings.mode === "live") {
    const res = await apiFetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, prompt, target_agent, domain, attachments })
    });
    selectedTaskId = res.task.id;
    lastEtag = null;
    await pollLiveState();
    toast("Dispatched to SynCore-Orchestrator");
    return;
  }
  const nowIso = new Date().toISOString();
  const id = "demo_" + Math.random().toString(36).slice(2, 7);
  const agent = target_agent || $("agent-select").value;
  const task = {
    id,
    title: title || prompt.slice(0, 60) || "Uploaded Media Analysis",
    prompt,
    target_agent: agent,
    domain: domain || "demo_parallel",
    priority: "high",
    status: "RUNNING",
    phase: "Demo Dispatched — Local Simulation",
    progress_pct: 6,
    started_at: nowIso,
    updated_at: nowIso,
    eta_seconds: 240,
    budget: { tokens_used: 380, tokens_cap: 25000, seconds_cap: 1200 },
    attachments,
    falsification: {
      status: "RUNNING_L1_L3",
      hard_signal_score: null,
      red_team_isolated: true,
      checks: [],
      anchors: [],
      red_team_note: "Local demo simulation (no bot connection)."
    },
    checkpoints: [{ at: nowIso, phase: "Dispatched", pct: 6, note: "Assigned to " + agent }]
  };
  state.tasks.unshift(task);
  state.messages[id] = [
    { id: "m_" + Date.now(), role: "user", kind: "message", content: prompt || "[Uploaded attachments]", attachments, created_at: nowIso },
    { id: "m_" + (Date.now() + 1), role: "assistant", agent, kind: "reply", content: "Spawned local demo task **" + id + "** with " + attachments.length + " attachment(s). Connect your free Cloudflare KV Worker in Settings to run live.", attachments: [], created_at: nowIso }
  ];
  selectedTaskId = id;
  recalcTelemetry();
  idbSaveState(state, "demo");
  renderAll();
}

async function sendTaskMessage(taskId, content, kind = "message", attachments = []) {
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
  state.messages[taskId].push({ id: "m_" + Date.now(), role: "user", kind, content: content || "[Uploaded attachments]", attachments, created_at: nowIso });
  if (attachments.length > 0) task.attachments = [...(task.attachments || []), ...attachments];
  const replyText = kind === "status_query"
    ? "**Mid-Task Status (" + task.id + ")**\n- **Phase:** " + task.phase + "\n- **Progress:** " + task.progress_pct + "% (ETA ~" + formatDuration(task.eta_seconds) + ")\n- **Budget:** " + (task.budget?.tokens_used || 0).toLocaleString() + " / " + (task.budget?.tokens_cap || 25000).toLocaleString() + " tokens\n- **Falsification:** " + (task.falsification?.status || "UNCHECKED") + "\n- Demo simulation running locally."
    : "Received demo message on **" + task.id + "** with " + attachments.length + " attachment(s). (Local demo reply — no bot contacted.)";
  task.checkpoints = task.checkpoints || [];
  task.checkpoints.push({ at: nowIso, phase: task.phase, pct: task.progress_pct, note: kind === "status_query" ? "Mid-task status ping answered" : "Operator follow-up received" });
  setTimeout(() => {
    if (!state || !state.messages[taskId]) return;
    forceScrollNextRender = true;
    state.messages[taskId].push({ id: "m_" + (Date.now() + 2), role: "assistant", agent: task.target_agent, kind: kind === "status_query" ? "status_reply" : "reply", content: replyText, attachments: [], created_at: new Date().toISOString() });
    idbSaveState(state, "demo");
    renderAll();
  }, 260);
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
    toast("Sent '" + action + "' to Orchestrator");
    return;
  }
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const nowIso = new Date().toISOString();
  let note = "";
  if (action === "kill") {
    task.status = "REJECT_PRUNE"; task.phase = "Pruned by Operator (Kill Switch)"; task.eta_seconds = 0;
    task.falsification = { ...(task.falsification || {}), status: "FALSIFIED", red_team_note: "Terminated via Operator Kill Switch." };
    note = "Task pruned (REJECT_PRUNE). Slot freed.";
  } else if (action === "cooldown") {
    task.status = "COOLDOWN"; task.phase = "2-Cycle Cooldown"; task.eta_seconds = null;
    note = "Task placed on 2-cycle cooldown.";
  } else if (action === "resume") {
    task.status = "RUNNING"; task.phase = "Resumed — Running Check"; task.eta_seconds = 180;
    note = "Task resumed by operator.";
  }
  task.checkpoints = task.checkpoints || [];
  task.checkpoints.push({ at: nowIso, phase: task.phase, pct: task.progress_pct, note });
  state.messages[taskId] = state.messages[taskId] || [];
  state.messages[taskId].push({ id: "m_" + Date.now(), role: "system", kind: "control", content: note, created_at: nowIso });
  recalcTelemetry();
  idbSaveState(state, "demo");
  renderAll();
  toast(note);
}

function recalcTelemetry() {
  if (!state) return;
  const active = state.tasks.filter((t) => t.status === "RUNNING" || t.status === "RED_TEAM").length;
  const finished = state.tasks.filter((t) => t.status === "VERIFIED_ADVANCE" || t.status === "REJECT_PRUNE");
  const survived = finished.filter((t) => t.status === "VERIFIED_ADVANCE").length;
  state.telemetry.active_subagents = active;
  if (finished.length > 0) state.telemetry.survival_rate = Math.round((survived / finished.length) * 100) / 100;
}

function exportActiveTask(format) {
  const task = getSelectedTask();
  if (!task) return;
  const msgs = state.messages[task.id] || [];
  const safeId = task.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  let content = ""; let mime = "text/plain";
  if (format === "json") {
    content = JSON.stringify({ task, messages: msgs, telemetry: state.telemetry }, null, 2);
    mime = "application/json";
  } else if (format === "md") {
    content = [
      "# " + task.title,
      "- **Task ID:** " + task.id,
      "- **Agent:** " + task.target_agent + " | **Domain:** " + task.domain,
      "- **Status:** " + task.status + " (" + task.progress_pct + "%) | **Falsification:** " + (task.falsification?.status || "UNCHECKED"),
      "", "## Falsification & External Anchors",
      ...(task.falsification?.checks || []).map((c) => "- **[" + c.tool + "]** " + c.label + " (exit " + c.exit_code + "): " + c.summary),
      ...(task.falsification?.anchors || []).map((a) => "- Anchor: [" + a.source + " " + a.id + "](" + a.url + ")"),
      "", "## Transcript",
      ...msgs.map((m) => "### " + m.role.toUpperCase() + (m.agent ? " (" + m.agent + ")" : "") + " — " + m.created_at + "\n" + m.content + "\n")
    ].join("\n");
    mime = "text/markdown";
  } else if (format === "html") {
    content = "<!DOCTYPE html><html><head><meta charset='utf-8'><title>" + escapeHtml(task.title) + "</title><style>body{font-family:Inter,system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;background:#1a1b1e;color:#f3f4f6;line-height:1.65}pre{background:#111215;padding:14px;border-radius:10px;overflow:auto}.m{margin:20px 0;padding-bottom:16px;border-bottom:1px solid rgba(255,255,255,.08)}</style></head><body><h1>" + escapeHtml(task.title) + "</h1><p>" + escapeHtml(task.id) + " · " + escapeHtml(task.status) + " (" + task.progress_pct + "%)</p>" + msgs.map((m) => "<div class='m'><strong>" + escapeHtml(m.agent || m.role) + "</strong><div>" + renderMarkdownToHtml(m.content) + "</div></div>").join("") + "</body></html>";
    mime = "text/html";
  }
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "syncore-" + safeId + "." + format; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  toast("Exported " + safeId + "." + format);
}

function renderMarkdownToHtml(md) {
  if (window.marked) {
    const raw = window.marked.parse(String(md || ""), { breaks: true });
    return sanitizeHtml(raw);
  }
  return "<p>" + escapeHtml(md).replace(/\n/g, "<br/>") + "</p>";
}

function renderAll() {
  if (!state) return;
  renderTelemetry(); renderSidebar(); renderMainWorkspace(); renderLiveDock(); renderTransparency();
  if (scene3d) scene3d.update(state.tasks, selectedTaskId);
}

function renderTelemetry() {
  const t = state.telemetry || {};
  const cycleStr = String(t.cycle ?? 0).padStart(3, "0");
  const modeStr = settings.mode === "live" ? "Live" : "Demo";
  const dotCls = settings.mode === "live" ? "verified" : "amber";
  if (settings.mode !== "live") {
    $("status-pill-text").textContent = "DEMO · sample data · " + (t.active_subagents ?? 0) + "/" + (t.max_subagents ?? 12) + " sample tasks";
  } else {
    $("status-pill-text").textContent = "Cycle " + cycleStr + " · " + (t.active_subagents ?? 0) + "/" + (t.max_subagents ?? 12) + " active · " + modeStr;
  }
  $("status-pill-dot").className = "status-dot " + dotCls;
  $("sidebar-mode-dot").className = "status-dot " + dotCls;
  $("sidebar-mode-label").textContent = settings.mode === "live" ? "Live KV Free · " + (t.genome_version || "v4.7") + " · Settings" : "Demo Mode (sample data) · Settings";
  const db = document.getElementById("demo-banner");
  if (db) db.classList.toggle("hidden", settings.mode === "live");
  $("mini-orb-sub").textContent = (t.active_subagents ?? 0) + "/" + (t.max_subagents ?? 12) + " active";
  $("dock-slots").textContent = (t.active_subagents ?? 0) + " / " + (t.max_subagents ?? 12);
}

function renderSidebar() {
  const activeTasks = state.tasks.filter((t) => t.status === "RUNNING" || t.status === "RED_TEAM" || t.status === "COOLDOWN");
  $("active-count-badge").textContent = String(activeTasks.length);
  $("active-tasks-list").innerHTML = activeTasks.length
    ? activeTasks.map((t) => renderNavItem(t, true)).join("")
    : '<div class="muted" style="font-size:12px;padding:4px 8px">No active tasks</div>';

  $("suggestions-list").innerHTML = (state.suggestions || []).map((s) =>
    '<button class="sidebar-sug-btn" data-suggestion="' + escapeHtml(s.id) + '">' + escapeHtml(s.title) + '<span class="sidebar-sug-meta">' + escapeHtml(s.agent) + '</span></button>'
  ).join("");

  const filtered = state.tasks.filter((t) => {
    if (historyFilter === "running" && !(t.status === "RUNNING" || t.status === "RED_TEAM")) return false;
    if (historyFilter === "verified" && t.status !== "VERIFIED_ADVANCE") return false;
    if (historyFilter === "killed" && t.status !== "REJECT_PRUNE") return false;
    if (historyQuery) {
      const hay = (t.title + " " + t.domain + " " + t.target_agent + " " + t.id).toLowerCase();
      if (!hay.includes(historyQuery.toLowerCase())) return false;
    }
    return true;
  });
  $("history-count-badge").textContent = String(filtered.length);
  $("history-tasks-list").innerHTML = filtered.map((t) => renderNavItem(t, false)).join("");
}

function renderNavItem(task, showBar) {
  const vis = classifyTaskVisual(task);
  const isActive = !isWelcomeView && task.id === selectedTaskId;
  return (
    '<div class="nav-item ' + (isActive ? "active" : "") + '" data-task-id="' + escapeHtml(task.id) + '">' +
      '<div class="nav-item-top"><span class="status-dot ' + vis.cls + '"></span><span class="nav-item-title">' + (settings.mode !== "live" ? '<em class="demo-tag">DEMO</em> ' : "") + escapeHtml(task.title) + '</span><span class="nav-item-pct mono">' + (task.progress_pct ?? 0) + '%</span></div>' +
      (showBar ? '<div class="nav-mini-bar"><span style="width:' + (task.progress_pct ?? 0) + '%"></span></div>' +
        '<div class="nav-item-times mono"><span>⏱ ' + formatDuration(task.started_at ? Math.max(0, (Date.now() - Date.parse(task.started_at)) / 1000) : 0) + '</span><span>' + (task.eta_seconds != null ? "ETA ~" + formatDuration(task.eta_seconds) : "ETA —") + '</span></div>' : "") +
    '</div>'
  );
}

function renderMainWorkspace() {
  const task = getSelectedTask();
  if (!task) {
    $("task-strip").classList.add("hidden");
    $("chat-stream").classList.add("hidden");
    $("inline-inspectors").classList.add("hidden");
    $("welcome-view").classList.remove("hidden");
    $("welcome-suggestions").innerHTML = (state.suggestions || []).map((s) =>
      '<button class="welcome-chip" data-suggestion="' + escapeHtml(s.id) + '">' + escapeHtml(s.title) + '</button>'
    ).join("");
    if (!welcomeOrb) welcomeOrb = new SwarmScene3D($("welcome-orb-container"), null, { ambientOnly: true });
    return;
  }

  $("welcome-view").classList.add("hidden");
  $("task-strip").classList.remove("hidden");
  $("chat-stream").classList.remove("hidden");
  $("inline-inspectors").classList.remove("hidden");

  const vis = classifyTaskVisual(task);
  const fm = falsificationMeta(task.falsification?.status);
  $("active-task-dot").className = "status-dot " + vis.cls;
  $("active-task-title").textContent = task.title;
  $("active-task-meta").textContent = (task.target_agent || "Auto / Orchestrator") + " · " + (task.domain || "research");
  const fPill = $("active-task-falsification");
  fPill.textContent = fm.label;
  fPill.className = "falsification-pill " + fm.cls;

  $("btn-resume").classList.toggle("hidden", task.status !== "COOLDOWN" && task.status !== "REJECT_PRUNE");
  $("btn-cooldown").classList.toggle("hidden", task.status !== "RUNNING" && task.status !== "RED_TEAM");
  $("btn-kill").classList.toggle("hidden", task.status === "REJECT_PRUNE" || task.status === "VERIFIED_ADVANCE");

  updateLiveProgressOnly();
  renderChatStream(task);
  renderInlineInspectors(task, fm);
}

function updateLiveProgressOnly() {
  const task = getSelectedTask();
  if (!task) return;
  const elapsedSec = task.started_at ? Math.max(0, (Date.now() - Date.parse(task.started_at)) / 1000) : 0;
  const isFinished = task.status === "VERIFIED_ADVANCE" || task.status === "CANDIDATE_FOR_VERIFICATION" || task.status === "REJECT_PRUNE";
  $("progress-phase").textContent = task.phase || task.status;
  $("progress-pct").textContent = (task.progress_pct ?? 0) + "%";
  $("progress-elapsed").textContent = formatDuration(elapsedSec);
  $("progress-eta").textContent = isFinished ? "Done" : task.eta_seconds != null ? "ETA ~" + formatDuration(task.eta_seconds) : "ETA —";
  $("progress-fill").style.width = (task.progress_pct ?? 0) + "%";
}

function renderAttachmentsHtml(attachments) {
  if (!attachments || attachments.length === 0) return "";
  return '<div class="attachments-grid">' + attachments.map((att) => {
    const src = mediaUrlWithToken(att);
    const ct = att.contentType || "";
    let preview = "";
    if (ct.startsWith("image/")) {
      preview = '<img class="att-img" src="' + escapeHtml(src) + '" alt="' + escapeHtml(att.filename) + '" data-lightbox-src="' + escapeHtml(src) + '" data-lightbox-cap="' + escapeHtml(att.filename) + '" />';
    } else if (ct.startsWith("video/")) {
      preview = '<video class="att-video" controls preload="metadata" src="' + escapeHtml(src) + '"></video>';
    } else if (ct === "application/pdf" || /\.pdf$/i.test(att.filename || "")) {
      preview = '<iframe class="att-pdf" src="' + escapeHtml(src) + '" title="' + escapeHtml(att.filename) + '"></iframe>';
    } else if (att.textSnippet) {
      preview = '<pre class="att-code-preview mono">' + escapeHtml(att.textSnippet) + '</pre>';
    }
    return '<div class="att-card">' + preview + '<div class="att-footer"><span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escapeHtml(att.filename) + ' (' + formatBytes(att.size) + ')</span><a href="' + escapeHtml(src) + '" target="_blank" rel="noopener noreferrer">Open</a></div></div>';
  }).join("") + '</div>';
}

function renderChatStream(task) {
  const viewport = $("chat-viewport");
  const nearBottom = (viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight) < 120;
  const container = $("chat-stream");
  const msgs = state.messages[task.id] || [];
  container.innerHTML = msgs.map((m) => {
    const time = m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
    if (m.role === "system") return '<div class="msg-row system"><div class="msg-body">' + escapeHtml(m.content) + ' · <span class="mono">' + time + '</span></div></div>';
    if (m.role === "user") return '<div class="msg-row user"><div class="msg-body"><div class="msg-content">' + renderMarkdownToHtml(m.content) + '</div>' + renderAttachmentsHtml(m.attachments) + '</div></div>';
    return '<div class="msg-row assistant"><div class="msg-avatar">S</div><div class="msg-body"><div class="msg-meta"><strong>' + escapeHtml(m.agent || "SynCore-Orchestrator") + '</strong><span class="mono">' + time + '</span></div><div class="msg-content">' + renderMarkdownToHtml(m.content) + '</div>' + renderAttachmentsHtml(m.attachments) + '</div></div>';
  }).join("");

  if (window.renderMathInElement) {
    try {
      window.renderMathInElement(container, {
        delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }],
        throwOnError: false
      });
    } catch {}
  }

  container.querySelectorAll("pre").forEach((pre) => {
    if (window.hljs) {
      const code = pre.querySelector("code");
      if (code) { try { window.hljs.highlightElement(code); } catch {} }
    }
    const wrap = document.createElement("div"); wrap.className = "code-block-wrap";
    pre.parentNode.insertBefore(wrap, pre); wrap.appendChild(pre);
    const btn = document.createElement("button"); btn.className = "code-copy-btn"; btn.type = "button"; btn.textContent = "Copy";
    btn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(pre.innerText);
        btn.textContent = "Copied";
        setTimeout(() => { btn.textContent = "Copy"; }, 1400);
      } catch {
        toast("Clipboard unavailable in this browser context");
      }
    };
    wrap.appendChild(btn);
  });

  if (forceScrollNextRender || nearBottom) {
    viewport.scrollTop = viewport.scrollHeight;
    forceScrollNextRender = false;
  }
}

function renderInlineInspectors(task, fm) {
  $("insp-fals-dot").className = "status-dot " + fm.dot;
  const score = task.falsification?.hard_signal_score;
  $("falsification-score-pill").textContent = "Hard signal: " + (score != null ? score.toFixed(2) : "pending") + " · Red-Team " + (task.falsification?.red_team_isolated ? "isolated" : "pending");
  const checks = task.falsification?.checks || [];
  const anchors = task.falsification?.anchors || [];
  $("falsification-body").innerHTML =
    (checks.length ? checks.map((c) => '<div class="check-row"><span><strong class="mono">[' + escapeHtml(c.tool) + ']</strong> ' + escapeHtml(c.label) + '</span><span class="mono" style="color:' + (c.exit_code === 0 ? "var(--dot-verified)" : "var(--dot-killed)") + '">exit ' + c.exit_code + ' · ' + escapeHtml(c.summary) + '</span></div>').join("") : '<div class="muted">No executable checks recorded yet.</div>') +
    '<div class="anchor-chips">' + (anchors.length ? anchors.map((a) => '<a class="anchor-chip mono" href="' + escapeHtml(a.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(a.source) + ': ' + escapeHtml(a.id) + ' ↗</a>').join("") : '<span class="muted">No external anchors yet</span>') + '</div>' +
    '<div class="muted"><strong>Blind Red-Team:</strong> ' + escapeHtml(task.falsification?.red_team_note || "Awaiting verification.") + '</div>';

  const inlineTr = $("transparency-inline");
  inlineTr.classList.toggle("hidden", !transparencyOpen);
  if (transparencyOpen) {
    const tokUsed = task.budget?.tokens_used ?? 0;
    const tokCap = task.budget?.tokens_cap ?? 25000;
    $("transparency-budget-pill").textContent = tokUsed.toLocaleString() + " / " + tokCap.toLocaleString() + " tokens";
    $("transparency-inline-body").innerHTML = '<div class="checkpoint-list">' + (task.checkpoints || []).slice().reverse().map((cp) => '<div class="checkpoint-row mono">' + cp.pct + '% · ' + escapeHtml(cp.phase) + ' — <span class="muted">' + escapeHtml(cp.note) + '</span></div>').join("") + '</div>';
  }
}

function renderLiveDock() {
  const active = state.tasks.filter((t) => t.status === "RUNNING" || t.status === "RED_TEAM" || t.status === "COOLDOWN");
  $("live-dock-list").innerHTML = active.length
    ? active.map((t) => {
        const vis = classifyTaskVisual(t);
        return '<div class="dock-card-item" data-task-id="' + escapeHtml(t.id) + '"><div class="dock-top"><span class="status-dot ' + vis.cls + '"></span><span class="dock-title" style="flex:1">' + escapeHtml(t.title) + '</span><span class="mono muted" style="font-size:11px">' + (t.progress_pct ?? 0) + '%</span></div><div class="nav-mini-bar"><span style="width:' + (t.progress_pct ?? 0) + '%"></span></div><div class="dock-bottom"><span>' + escapeHtml(t.phase || t.status) + '</span><div class="dock-actions"><button data-dock-action="ping" data-task-id="' + escapeHtml(t.id) + '" title="Status ping">?</button><button data-dock-action="cooldown" data-task-id="' + escapeHtml(t.id) + '" title="Cooldown">⏸</button><button data-dock-action="kill" data-task-id="' + escapeHtml(t.id) + '" title="Prune">✕</button></div></div></div>';
      }).join("")
    : '<div class="muted" style="font-size:12px">All 12 subagent slots idle.</div>';
}

function renderTransparency() {
  const panel = $("transparency-panel");
  panel.classList.toggle("hidden", !transparencyOpen);
  if (!transparencyOpen) return;
  const task = getSelectedTask();
  if (!task) { $("transparency-content").innerHTML = '<div class="muted">Select a task to inspect budgets and raw JSON state.</div>'; return; }
  const tokUsed = task.budget?.tokens_used ?? 0;
  const tokCap = task.budget?.tokens_cap ?? 25000;
  const tokPct = Math.min(100, Math.round((tokUsed / tokCap) * 100));
  const elapsedSec = task.started_at ? Math.max(0, Math.floor((Date.now() - Date.parse(task.started_at)) / 1000)) : 0;
  const secCap = task.budget?.seconds_cap ?? 1200;
  const timePct = Math.min(100, Math.round((elapsedSec / secCap) * 100));
  $("transparency-content").innerHTML =
    '<div><div class="budget-head"><span>Token budget</span><span class="mono">' + tokUsed.toLocaleString() + ' / ' + tokCap.toLocaleString() + '</span></div><div class="nav-mini-bar"><span style="width:' + tokPct + '%"></span></div></div>' +
    '<div><div class="budget-head"><span>Time cap (20m)</span><span class="mono">' + formatDuration(elapsedSec) + ' / ' + formatDuration(secCap) + '</span></div><div class="nav-mini-bar"><span style="width:' + timePct + '%"></span></div></div>' +
    '<pre class="raw-json-pre">' + escapeHtml(JSON.stringify(task, null, 2)) + '</pre>';
}

function renderPendingAttachments() {
  const el = $("pending-attachments");
  if (pendingAttachments.length === 0) { el.classList.add("hidden"); el.innerHTML = ""; return; }
  el.classList.remove("hidden");
  el.innerHTML = pendingAttachments.map((a) => {
    const iconOrThumb = a.previewUrl
      ? '<img class="pending-thumb" src="' + escapeHtml(a.previewUrl) + '" alt="" />'
      : '<span class="pending-icon">' + (a.contentType.startsWith("video/") ? "▶" : a.contentType === "application/pdf" ? "📄" : "📎") + '</span>';
    const statusText = a.uploading
      ? "Uploading " + a.progress + "% (" + (a.elapsed || 0).toFixed(1) + "s)"
      : (settings.mode === "live" ? "✓ Ready (KV Free)" : "✓ Ready (Local Demo)");
    const progressBar = a.uploading
      ? '<div class="att-progress-track"><div class="att-progress-fill" style="width:' + a.progress + '%"></div></div>'
      : "";
    return (
      '<div class="pending-chip mono">' +
        iconOrThumb +
        '<div class="pending-info">' +
          '<div class="pending-name-row"><span class="pending-name" title="' + escapeHtml(a.filename) + '">' + escapeHtml(a.filename) + '</span><span class="pending-size-badge">' + formatBytes(a.size) + '</span></div>' +
          progressBar +
          '<span class="pending-status">' + statusText + '</span>' +
        '</div>' +
        '<button type="button" data-remove-att="' + escapeHtml(a.tempId) + '" title="Remove" aria-label="Remove attachment">✕</button>' +
      '</div>'
    );
  }).join("");
}

function startDemoSimulation() {
  clearInterval(demoSimTimer);
  demoSimTimer = setInterval(() => {
    if (settings.mode !== "demo" || !state) return;
    let changed = false;
    for (const t of state.tasks) {
      if (t.status === "RUNNING" || t.status === "RED_TEAM") {
        if (t.progress_pct < 99) {
          t.progress_pct = Math.min(100, t.progress_pct + (Math.random() < 0.45 ? 1 : 0));
          if (t.eta_seconds != null && t.eta_seconds > 0) t.eta_seconds = Math.max(0, t.eta_seconds - 2);
          if (t.budget) t.budget.tokens_used = Math.min(t.budget.tokens_cap, (t.budget.tokens_used || 0) + 45);
          if (t.progress_pct >= 82 && t.status === "RUNNING") {
            t.status = "RED_TEAM"; t.phase = "Sample Phase · Adversarial Check"; t.falsification.status = "RED_TEAM_ISOLATED";
          }
          if (t.progress_pct >= 100) {
            t.status = "CANDIDATE_FOR_VERIFICATION"; t.phase = "Demo complete — Candidate for verification"; t.eta_seconds = 0;
            t.falsification.status = "CANDIDATE_FOR_VERIFICATION";
          }
          changed = true;
        }
      }
    }
    if (changed) {
      recalcTelemetry(); renderTelemetry(); renderSidebar(); updateLiveProgressOnly(); renderLiveDock(); renderTransparency();
      if (scene3d) scene3d.update(state.tasks, selectedTaskId);
    } else { updateLiveProgressOnly(); renderSidebar(); }
  }, 2000);
}

function openSettingsModal() {
  $("cfg-mode").value = settings.mode;
  $("cfg-worker-url").value = settings.workerUrl;
  $("cfg-token").value = settings.token;
  $("cfg-poll-ms").value = String(settings.pollMs);
  $("cfg-health-status").textContent = "";
  $("settings-modal").classList.remove("hidden");
}

function syncMobileSidebarBackdrop() {
  const isMobile = window.innerWidth <= 780;
  const collapsed = $("left-sidebar").classList.contains("collapsed");
  $("sidebar-backdrop").classList.toggle("hidden", !isMobile || collapsed);
}

function closeMobileSidebarIfNeeded() {
  if (window.innerWidth <= 780) {
    $("left-sidebar").classList.add("collapsed");
    syncMobileSidebarBackdrop();
  }
}

function wireEvents() {
  setInterval(updateLiveProgressOnly, 1000);

  if (window.innerWidth <= 780) {
    $("left-sidebar").classList.add("collapsed");
  }
  syncMobileSidebarBackdrop();
  window.addEventListener("resize", syncMobileSidebarBackdrop);

  $("btn-toggle-left").onclick = () => {
    $("left-sidebar").classList.toggle("collapsed");
    syncMobileSidebarBackdrop();
  };
  $("sidebar-backdrop").onclick = () => {
    $("left-sidebar").classList.add("collapsed");
    syncMobileSidebarBackdrop();
  };

  const openSwarm = () => {
    $("swarm-modal").classList.remove("hidden");
    renderLiveDock(); renderTransparency();
    if (scene3d) {
      requestAnimationFrame(() => {
        scene3d.resize();
        scene3d.update(state.tasks, selectedTaskId);
      });
    }
  };
  $("btn-toggle-right").onclick = openSwarm;
  $("btn-mini-orb").onclick = () => { closeMobileSidebarIfNeeded(); openSwarm(); };
  $("btn-close-right").onclick = () => $("swarm-modal").classList.add("hidden");
  $("swarm-modal").onclick = (e) => { if (e.target === $("swarm-modal")) $("swarm-modal").classList.add("hidden"); };
  $("settings-modal").onclick = (e) => { if (e.target === $("settings-modal")) $("settings-modal").classList.add("hidden"); };

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllModals();
  });

  $("btn-header-export").onclick = () => { if (getSelectedTask()) exportActiveTask("md"); else toast("Select a task to export"); };
  $("btn-global-pause").onclick = async () => {
    const active = state.tasks.filter((t) => t.status === "RUNNING" || t.status === "RED_TEAM");
    if (!active.length) return toast("No active tasks to pause");
    for (const t of active) await controlTask(t.id, "cooldown");
    toast("Placed " + active.length + " task(s) on cooldown");
  };
  $("btn-transparency").onclick = () => {
    transparencyOpen = !transparencyOpen;
    $("btn-transparency").classList.toggle("active", transparencyOpen);
    renderMainWorkspace(); renderTransparency();
  };
  $("btn-copy-json").onclick = async () => {
    const t = getSelectedTask();
    if (!t) return;
    try { await navigator.clipboard.writeText(JSON.stringify(t, null, 2)); toast("Copied task JSON"); }
    catch { toast("Clipboard unavailable"); }
  };
  $("btn-3d-perf").onclick = () => {
    const btn = $("btn-3d-perf");
    const reduced = btn.textContent === "60fps";
    btn.textContent = reduced ? "reduced" : "60fps";
    if (scene3d) scene3d.setReducedMotion(reduced);
    if (welcomeOrb) welcomeOrb.setReducedMotion(reduced);
    if (miniOrb) miniOrb.setReducedMotion(reduced);
  };
  $("btn-new-task").onclick = () => {
    isWelcomeView = true;
    $("chk-spawn-new").checked = true;
    closeMobileSidebarIfNeeded();
    renderAll();
    $("composer-input").focus();
  };

  document.addEventListener("click", (e) => {
    const pwToggle = e.target.closest("[data-toggle-pw]");
    if (pwToggle) {
      const target = $(pwToggle.dataset.togglePw);
      if (target) {
        const show = target.type === "password";
        target.type = show ? "text" : "password";
        pwToggle.textContent = show ? "Hide" : "Show";
      }
      return;
    }
    const dockBtn = e.target.closest("[data-dock-action]");
    if (dockBtn) {
      e.stopPropagation();
      if (dockBtn.dataset.dockAction === "ping") sendTaskMessage(dockBtn.dataset.taskId, "Mid-task status check", "status_query");
      else controlTask(dockBtn.dataset.taskId, dockBtn.dataset.dockAction);
      return;
    }
    const taskEl = e.target.closest("[data-task-id]");
    if (taskEl) {
      isWelcomeView = false;
      selectedTaskId = taskEl.dataset.taskId;
      forceScrollNextRender = true;
      $("chk-spawn-new").checked = false;
      closeMobileSidebarIfNeeded();
      renderAll();
      return;
    }
    const sugEl = e.target.closest("[data-suggestion]");
    if (sugEl) {
      const sug = (state.suggestions || []).find((s) => s.id === sugEl.dataset.suggestion);
      if (sug) {
        closeMobileSidebarIfNeeded();
        spawnNewTask({ title: sug.title, prompt: sug.prompt, target_agent: sug.agent, domain: sug.domain });
      }
      return;
    }
    const rmAtt = e.target.closest("[data-remove-att]");
    if (rmAtt) {
      const removed = pendingAttachments.find((a) => a.tempId === rmAtt.dataset.removeAtt);
      if (removed) {
        removed.aborted = true;
        if (removed.xhr) { try { removed.xhr.abort(); } catch {} }
        if (removed.previewUrl && removed.previewUrl.startsWith("blob:")) { try { URL.revokeObjectURL(removed.previewUrl); } catch {} }
      }
      pendingAttachments = pendingAttachments.filter((a) => a.tempId !== rmAtt.dataset.removeAtt);
      renderPendingAttachments();
      return;
    }
    const lbImg = e.target.closest("[data-lightbox-src]");
    if (lbImg) { $("lightbox-img").src = lbImg.dataset.lightboxSrc; $("lightbox-caption").textContent = lbImg.dataset.lightboxCap || ""; $("lightbox-modal").classList.remove("hidden"); return; }
    const expBtn = e.target.closest("[data-export]");
    if (expBtn) { exportActiveTask(expBtn.dataset.export); $("export-menu").classList.add("hidden"); return; }
    if (!e.target.closest(".export-dropdown")) $("export-menu").classList.add("hidden");
  });

  $("btn-ping-status").onclick = () => { const t = getSelectedTask(); if (t) sendTaskMessage(t.id, "Requesting live mid-task status update.", "status_query"); };
  $("btn-cooldown").onclick = () => { const t = getSelectedTask(); if (t) controlTask(t.id, "cooldown"); };
  $("btn-resume").onclick = () => { const t = getSelectedTask(); if (t) controlTask(t.id, "resume"); };
  $("btn-kill").onclick = () => { const t = getSelectedTask(); if (t) controlTask(t.id, "kill"); };
  $("btn-export-menu").onclick = (e) => { e.stopPropagation(); $("export-menu").classList.toggle("hidden"); };
  $("history-search").oninput = (e) => { historyQuery = e.target.value; renderSidebar(); };
  $("history-filters").onclick = (e) => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    historyFilter = btn.dataset.filter;
    $("history-filters").querySelectorAll(".filter-chip").forEach((b) => b.classList.toggle("active", b === btn));
    renderSidebar();
  };

  const input = $("composer-input");
  const submitComposer = async () => {
    if (isGateVisible()) return;
    const text = input.value.trim();
    if (pendingAttachments.some((a) => a.uploading)) return toast("Please wait for attachment upload to finish...");
    if (!text && pendingAttachments.length === 0) return;

    const savedText = input.value;
    const savedPending = [...pendingAttachments];
    const atts = pendingAttachments.map(({ filename, contentType, size, url, key, textSnippet }) => ({ filename, contentType, size, url, key, textSnippet }));
    pendingAttachments = [];
    renderPendingAttachments();
    input.value = "";
    input.style.height = "auto";

    try {
      if (text.startsWith("/status") && getSelectedTask()) {
        await sendTaskMessage(selectedTaskId, text, "status_query", atts);
        return;
      }
      if (isWelcomeView || $("chk-spawn-new").checked || !getSelectedTask()) {
        $("chk-spawn-new").checked = false;
        await spawnNewTask({ title: text.slice(0, 60) || (atts[0]?.filename || "New Parallel Task"), prompt: text, target_agent: $("agent-select").value, attachments: atts });
      } else {
        await sendTaskMessage(selectedTaskId, text, "message", atts);
      }
    } catch (err) {
      input.value = savedText;
      pendingAttachments = savedPending;
      renderPendingAttachments();
      toast("Send failed: " + err.message);
    }
  };
  $("btn-send").onclick = submitComposer;
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitComposer(); } });
  input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; });

  $("btn-attach").onclick = () => { if (!isGateVisible()) $("file-input").click(); };
  $("file-input").onchange = (e) => { handleFilesSelected(e.target.files); e.target.value = ""; };
  window.addEventListener("paste", (e) => {
    if (isGateVisible()) return;
    if (e.clipboardData?.files?.length) handleFilesSelected(e.clipboardData.files);
  });

  let dragCounter = 0;
  window.addEventListener("dragenter", (e) => {
    if (isGateVisible()) return;
    e.preventDefault();
    dragCounter++;
    $("drop-overlay").classList.remove("hidden");
  });
  window.addEventListener("dragleave", () => {
    dragCounter = Math.max(0, dragCounter - 1);
    if (dragCounter === 0) $("drop-overlay").classList.add("hidden");
  });
  window.addEventListener("dragover", (e) => { if (!isGateVisible()) e.preventDefault(); });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragCounter = 0;
    $("drop-overlay").classList.add("hidden");
    if (!isGateVisible() && e.dataTransfer?.files?.length) handleFilesSelected(e.dataTransfer.files);
  });

  $("btn-close-lightbox").onclick = () => $("lightbox-modal").classList.add("hidden");
  $("lightbox-modal").onclick = (e) => { if (e.target === $("lightbox-modal")) $("lightbox-modal").classList.add("hidden"); };

  $("btn-settings").onclick = openSettingsModal;
  $("btn-settings-sidebar").onclick = () => { closeMobileSidebarIfNeeded(); openSettingsModal(); };
  $("status-pill").onclick = openSettingsModal;
  $("btn-close-settings").onclick = () => $("settings-modal").classList.add("hidden");
  $("btn-enable-notif").onclick = async () => { if (!("Notification" in window)) return toast("Notifications not supported"); toast("Notifications: " + await Notification.requestPermission()); };
  $("btn-test-worker").onclick = async () => {
    const url = normalizeWorkerUrl($("cfg-worker-url").value);
    if (!url) return ($("cfg-health-status").textContent = "Enter a Bridge Worker URL first.");
    $("cfg-worker-url").value = url;
    $("cfg-health-status").textContent = "Checking /api/health...";
    try {
      const res = await fetch(url + "/api/health");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const kvOk = data.kv ?? data.bindings?.kv ?? false;
      const storage = data.storage || "kv-free";
      $("cfg-health-status").textContent = "OK (" + (data.service || "bridge") + " v" + (data.version || "2.0") + ") · Storage: " + storage + " · KV: " + kvOk;
    } catch (err) {
      $("cfg-health-status").textContent = "Cannot reach Worker: " + err.message + " (check URL & ALLOWED_ORIGIN)";
    }
  };
  $("btn-reset-demo").onclick = async () => {
    state = createDemoState();
    isWelcomeView = false;
    selectedTaskId = state.tasks[0].id;
    forceScrollNextRender = true;
    await idbSaveState(state, "demo");
    renderAll();
    toast("Demo state reset");
  };
  $("btn-save-settings").onclick = async () => {
    const nextMode = $("cfg-mode").value === "live" ? "live" : "demo";
    const nextUrl = normalizeWorkerUrl($("cfg-worker-url").value);
    const nextToken = $("cfg-token").value.trim();
    if (nextMode === "live" && (!nextToken || !nextUrl)) {
      $("cfg-health-status").textContent = "Live mode requires both a Bridge Worker URL and an Access Token.";
      return;
    }
    settings.mode = nextMode;
    settings.workerUrl = nextUrl;
    settings.token = nextToken;
    settings.pollMs = Math.max(1000, Number($("cfg-poll-ms").value) || 2500);
    if (nextMode === "live") {
      storeToken(nextToken, Boolean(localStorage.getItem(TOKEN_KEY)));
    } else {
      sessionStorage.setItem(UNLOCK_KEY, "demo");
    }
    saveSettings();
    $("settings-modal").classList.add("hidden");
    lastEtag = null;
    if (settings.mode === "live") {
      clearInterval(demoSimTimer);
      await pollLiveState();
      toast("Connected to Free KV Cloudflare Worker");
    } else {
      clearTimeout(pollTimer);
      const cachedDemo = await idbLoadState("demo");
      state = cachedDemo && cachedDemo.tasks?.length ? cachedDemo : createDemoState();
      selectedTaskId = state.tasks[0]?.id || null;
      startDemoSimulation();
      renderAll();
      toast("Switched to Demo Mode");
    }
  };
}

function wireGate() {
  $("gate-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const token = $("gate-token").value.trim();
    const url = normalizeWorkerUrl($("gate-worker-url").value);
    $("gate-worker-url").value = url;

    if (!token) { $("gate-error").textContent = "Access token is required for Live Chat."; $("gate-token").focus(); return; }
    if (!/^https:\/\/[^\s/]+/.test(url)) { $("gate-error").textContent = "Enter a valid https:// Bridge Worker URL (e.g. https://syncore-si-bridge.z7cdpfm487.workers.dev)."; $("gate-worker-url").focus(); return; }

    const unlockBtn = $("btn-gate-unlock");
    unlockBtn.disabled = true;
    const origText = unlockBtn.textContent;
    unlockBtn.textContent = "Verifying…";
    $("gate-error").textContent = "";

    try {
      const res = await fetch(url + "/api/state", { headers: { Authorization: "Bearer " + token } });
      if (res.status === 401 || res.status === 403) {
        $("gate-error").textContent = "Invalid access token. Verify UI_ACCESS_TOKEN in Cloudflare Worker Settings.";
        return;
      }
      if (res.status === 503) {
        let detail = "";
        try { detail = (await res.json()).error || ""; } catch {}
        $("gate-error").textContent = "Worker misconfigured (HTTP 503): " + (detail || "check UI_ACCESS_TOKEN secret & SYNCORE_KV binding.");
        return;
      }
      if (!res.ok && res.status !== 304) {
        $("gate-error").textContent = "Worker responded HTTP " + res.status + ". Verify the Bridge Worker URL.";
        return;
      }
    } catch {
      $("gate-error").textContent = "Could not reach Bridge Worker. Check the URL, that the Worker is deployed, and that ALLOWED_ORIGIN includes this site.";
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
      toast("Live Chat unlocked (Free KV Bridge)");
    } catch (err) {
      const msg = "Unlock error: " + (err && err.message ? err.message : String(err));
      showGate(msg);
      $("gate-error").textContent = msg;
    }
  });

  $("btn-gate-demo").onclick = async () => {
    clearToken();
    settings.token = "";
    settings.mode = "demo";
    saveSettings();
    sessionStorage.setItem(UNLOCK_KEY, "demo");
    hideGate();
    clearTimeout(pollTimer);
    const cachedDemo = await idbLoadState("demo");
    state = cachedDemo && cachedDemo.tasks?.length ? cachedDemo : createDemoState();
    selectedTaskId = state.tasks[0]?.id || null;
    forceScrollNextRender = true;
    startDemoSimulation();
    renderAll();
    toast("Local Demo — no bot connection");
  };

  $("btn-lock").onclick = () => lockSession("");
}

async function init() {
  wireEvents();
  wireGate();
  if (!isUnlocked()) {
    settings.mode = "demo";
    showGate("");
  }
  miniOrb = new SwarmScene3D($("mini-orb-container"), null, { ambientOnly: true });
  scene3d = new SwarmScene3D($("scene3d-container"), $("scene3d-tooltip"), {
    onSelectTask: (id) => {
      isWelcomeView = false;
      selectedTaskId = id;
      forceScrollNextRender = true;
      $("swarm-modal").classList.add("hidden");
      renderAll();
    }
  });

  if (!isUnlocked()) {
    const cachedDemo = await idbLoadState("demo");
    state = cachedDemo && cachedDemo.tasks?.length ? cachedDemo : createDemoState();
    selectedTaskId = state.tasks[0]?.id || null;
    renderAll();
  } else if (settings.mode === "live" && settings.workerUrl) {
    const cachedLive = await idbLoadState("live");
    state = cachedLive && Array.isArray(cachedLive.tasks) ? cachedLive : createEmptyLiveState();
    selectedTaskId = null;
    ensureValidSelection();
    renderAll();
    pollLiveState();
  } else {
    const cachedDemo = await idbLoadState("demo");
    state = cachedDemo && cachedDemo.tasks?.length ? cachedDemo : createDemoState();
    selectedTaskId = state.tasks[0]?.id || null;
    renderAll();
    startDemoSimulation();
  }
}

init();
