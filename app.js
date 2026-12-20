import { SwarmScene3D, classifyTaskVisual } from "./scene3d.js";

const MULTIPART_THRESHOLD_BYTES = 15 * 1024 * 1024;
const MULTIPART_CHUNK_BYTES = 10 * 1024 * 1024;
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

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    return {
      mode: saved.mode === "live" ? "live" : "demo",
      workerUrl: (saved.workerUrl || "").replace(/\/$/, ""),
      token: sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || "",
      pollMs: Number(saved.pollMs) || 2500
    };
  } catch {
    return { mode: "demo", workerUrl: "", token: "", pollMs: 2500 };
  }
}

function saveSettings() {
  const { token, ...rest } = settings;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest));
}
function storeToken(token, remember) {
  sessionStorage.setItem(TOKEN_KEY, token);
  if (remember) localStorage.setItem(TOKEN_KEY, token); else localStorage.removeItem(TOKEN_KEY);
}
function clearToken() { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(UNLOCK_KEY); }
function isUnlocked() {
  const u = sessionStorage.getItem(UNLOCK_KEY);
  return u === "demo" || (u === "live" && !!settings.token && !!settings.workerUrl);
}
function showGate(msg) {
  $("access-gate").classList.remove("hidden");
  $("gate-worker-url").value = settings.workerUrl || "";
  $("gate-error").textContent = msg || "";
  setTimeout(() => $("gate-token").focus(), 0);
}
function hideGate() { $("access-gate").classList.add("hidden"); }
function lockSession(msg) {
  clearToken(); settings.token = ""; settings.mode = "demo"; saveSettings();
  clearTimeout(pollTimer); clearInterval(demoSimTimer);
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

async function idbSaveState(snapshot) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(snapshot, "latest");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

async function idbLoadState() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get("latest");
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

  const tasks = [
    {
      id: "tsk_014_h27",
      title: "Sample demo task 1",
      prompt: "Sample placeholder text (demo only).",
      target_agent: "@SynCore-Verification",
      domain: "condensed_matter_quantum",
      priority: "high",
      status: "RUNNING",
      phase: "L2 Neuro-Symbolic Z3 Check",
      progress_pct: 64,
      started_at: iso(-390),
      updated_at: iso(-8),
      eta_seconds: 215,
      budget: { tokens_used: 13800, tokens_cap: 25000, seconds_cap: 1200 },
      attachments: [],
      falsification: {
        status: "RUNNING_L1_L3",
        hard_signal_score: 0.84,
        red_team_isolated: true,
        checks: [
          { tool: "sympy", label: "Spin-Hall conductivity scaling bound", exit_code: 0, summary: "Sample placeholder text (demo only)." },
          { tool: "z3", label: "Thermal decoherence counterexample search", exit_code: 0, summary: "Sample placeholder text (demo only)." }
        ],
        anchors: [
          { source: "arXiv", id: "2405.11821", url: "https://arxiv.org/abs/2405.11821" },
          { source: "OpenAlex", id: "W4398120441", url: "https://openalex.org/W4398120441" }
        ],
        red_team_note: "Sample placeholder text (demo only)."
      },
      checkpoints: [
        { at: iso(-390), phase: "Dispatched", pct: 5, note: "Sample placeholder text (demo only)." },
        { at: iso(-240), phase: "External Anchor", pct: 28, note: "Sample placeholder text (demo only)." },
        { at: iso(-95), phase: "L2 Neuro-Symbolic Z3 Check", pct: 64, note: "Sample placeholder text (demo only)." }
      ]
    },
    {
      id: "tsk_014_h28",
      title: "Sample demo task 2",
      prompt: "Sample placeholder text (demo only).",
      target_agent: "Auto / Orchestrator",
      domain: "cyber_crypto_distributed",
      priority: "high",
      status: "RED_TEAM",
      phase: "Blind Red-Team Adversarial Audit",
      progress_pct: 86,
      started_at: iso(-540),
      updated_at: iso(-5),
      eta_seconds: 85,
      budget: { tokens_used: 18400, tokens_cap: 25000, seconds_cap: 1200 },
      attachments: [],
      falsification: {
        status: "RED_TEAM_ISOLATED",
        hard_signal_score: 0.89,
        red_team_isolated: true,
        checks: [
          { tool: "python", label: "LWE ring packing benchmark (n=2048)", exit_code: 0, summary: "Sample placeholder text (demo only)." },
          { tool: "z3", label: "Soundness error <= 2^-128 check", exit_code: 0, summary: "Sample placeholder text (demo only)." }
        ],
        anchors: [
          { source: "arXiv", id: "2402.09114", url: "https://arxiv.org/abs/2402.09114" }
        ],
        red_team_note: "Sample placeholder text (demo only)."
      },
      checkpoints: [
        { at: iso(-540), phase: "Dispatched", pct: 4, note: "Sample placeholder text (demo only)." },
        { at: iso(-210), phase: "Benchmark", pct: 58, note: "Sample placeholder text (demo only)." },
        { at: iso(-40), phase: "Blind Red-Team Adversarial Audit", pct: 86, note: "Sample placeholder text (demo only)." }
      ]
    },
    {
      id: "tsk_014_s27",
      title: "Sample demo task 3",
      prompt: "Sample placeholder text (demo only).",
      target_agent: "@SynCore-Drive",
      domain: "vertical_b2b_automation",
      priority: "high",
      status: "RUNNING",
      phase: "Monte Carlo Unit Economics (10k runs)",
      progress_pct: 51,
      started_at: iso(-260),
      updated_at: iso(-12),
      eta_seconds: 240,
      budget: { tokens_used: 9900, tokens_cap: 25000, seconds_cap: 1200 },
      attachments: [],
      falsification: {
        status: "RUNNING_L1_L3",
        hard_signal_score: 0.78,
        red_team_isolated: true,
        checks: [
          { tool: "python", label: "10,000-path ARR & churn sensitivity", exit_code: 0, summary: "Sample placeholder text (demo only)." }
        ],
        anchors: [
          { source: "FRED", id: "EU-B2B-SVC", url: "https://fred.stlouisfed.org/" }
        ],
        red_team_note: "Sample placeholder text (demo only)."
      },
      checkpoints: [
        { at: iso(-260), phase: "Dispatched", pct: 6, note: "Sample placeholder text (demo only)." },
        { at: iso(-120), phase: "Monte Carlo Unit Economics", pct: 51, note: "Sample placeholder text (demo only)." }
      ]
    },
    {
      id: "tsk_013_h25",
      title: "Sample demo task 4",
      prompt: "Sample placeholder text (demo only).",
      target_agent: "@SynCore-Verification",
      domain: "energy_climate_systems",
      priority: "normal",
      status: "CANDIDATE_FOR_VERIFICATION",
      phase: "Completed — Registered in Ledger",
      progress_pct: 100,
      started_at: iso(-2900),
      updated_at: iso(-1800),
      eta_seconds: 0,
      budget: { tokens_used: 16200, tokens_cap: 25000, seconds_cap: 1200 },
      attachments: [],
      falsification: {
        status: "CANDIDATE_FOR_VERIFICATION",
        hard_signal_score: 0.92,
        red_team_isolated: true,
        checks: [
          { tool: "scipy", label: "Atmospheric window 8-13 um radiative flux", exit_code: 0, summary: "Sample placeholder text (demo only)." }
        ],
        anchors: [
          { source: "arXiv", id: "2311.04402", url: "https://arxiv.org/abs/2311.04402" }
        ],
        red_team_note: "Sample placeholder text (demo only)."
      },
      checkpoints: [
        { at: iso(-2900), phase: "Dispatched", pct: 5, note: "Sample placeholder text (demo only)." },
        { at: iso(-1800), phase: "Verified Advance", pct: 100, note: "Sample placeholder text (demo only)." }
      ]
    },
    {
      id: "tsk_011_s22",
      title: "Sample demo task 5",
      prompt: "Sample placeholder text (demo only).",
      target_agent: "@SynCore-Drive",
      domain: "micro_saas_arbitrage",
      priority: "low",
      status: "REJECT_PRUNE",
      phase: "Pruned — Hard Kill Quota Enforced",
      progress_pct: 32,
      started_at: iso(-7200),
      updated_at: iso(-5400),
      eta_seconds: 0,
      budget: { tokens_used: 21400, tokens_cap: 25000, seconds_cap: 1200 },
      attachments: [],
      falsification: {
        status: "FALSIFIED",
        hard_signal_score: 0.18,
        red_team_isolated: true,
        checks: [
          { tool: "python", label: "Margin survival under fee hike", exit_code: 1, summary: "Sample placeholder text (demo only)." }
        ],
        anchors: [],
        red_team_note: "Sample placeholder text (demo only)."
      },
      checkpoints: [
        { at: iso(-7200), phase: "Dispatched", pct: 10, note: "Sample placeholder text (demo only)." },
        { at: iso(-5400), phase: "Pruned", pct: 32, note: "Sample placeholder text (demo only)." }
      ]
    }
  ];

  const messages = {
    tsk_014_h27: [
      { id: "m_h27_1", role: "user", kind: "message", content: tasks[0].prompt, attachments: [], created_at: iso(-390) },
      {
        id: "m_h27_2",
        role: "assistant",
        agent: "@SynCore-Verification",
        kind: "reply",
        content: [
          "### L2 Neuro-Symbolic Verification Underway",
          "",
          "Anchored the spin-Hall conductivity inequality against **arXiv:2405.11821** and ran an SMT refutation check in `/workspace/syncore-env` (`z3 5.5.0`):",
          "",
          "$$\\sigma_{SH}(T) \\ge \\frac{e}{2\\pi\\hbar} \\left(1 - \\alpha \\frac{k_B T}{\\Delta_{SO}}\\right)$$",
          "",
          "```python",
          "from z3 import Real, Solver, unsat",
          "T, alpha, delta = Real('T'), Real('alpha'), Real('delta')",
          "s = Solver()",
          "s.add(T <= 310, T >= 280, alpha <= 0.12, delta >= 0.085)",
          "s.add(1 - alpha * (8.617e-5 * T) / delta < 0.95)",
          "assert s.check() == unsat  # EXIT 0: UNSAT (0.44s)",
          "```",
          "",
          "Next step: isolated blind Red-Team stress test for disorder scattering `alpha > 0.12`."
        ].join("\n"),
        attachments: [],
        created_at: iso(-90)
      }
    ],
    tsk_014_h28: [
      { id: "m_h28_1", role: "user", kind: "message", content: tasks[1].prompt, attachments: [], created_at: iso(-540) },
      { id: "m_h28_2", role: "assistant", agent: "SynCore-Orchestrator", kind: "reply", content: "Sample placeholder text (demo only).", attachments: [], created_at: iso(-40) }
    ],
    tsk_014_s27: [
      { id: "m_s27_1", role: "user", kind: "message", content: tasks[2].prompt, attachments: [], created_at: iso(-260) },
      { id: "m_s27_2", role: "assistant", agent: "@SynCore-Drive", kind: "reply", content: "Sample placeholder text (demo only).", attachments: [], created_at: iso(-115) }
    ],
    tsk_013_h25: [
      { id: "m_h25_1", role: "user", kind: "message", content: tasks[3].prompt, attachments: [], created_at: iso(-2900) },
      { id: "m_h25_2", role: "assistant", agent: "@SynCore-Verification", kind: "reply", content: "Sample placeholder text (demo only).", attachments: [], created_at: iso(-1800) }
    ],
    tsk_011_s22: [
      { id: "m_s22_1", role: "user", kind: "message", content: tasks[4].prompt, attachments: [], created_at: iso(-7200) },
      { id: "m_s22_2", role: "system", kind: "control", content: "Sample placeholder text (demo only).", created_at: iso(-5400) }
    ]
  };

  const suggestions = [
    {
      id: "sug_1",
      title: "Sample demo task 6",
      domain: "ai_systems_formal",
      agent: "@SynCore-Verification",
      prompt: "Sample placeholder text (demo only)."
    },
    {
      id: "sug_2",
      title: "Sample demo task 7",
      domain: "materials_catalysis",
      agent: "@SynCore-Knowledge",
      prompt: "Sample placeholder text (demo only)."
    },
    {
      id: "sug_3",
      title: "Sample demo task 8",
      domain: "micro_pe_acquisitions",
      agent: "@SynCore-Drive",
      prompt: "Sample placeholder text (demo only)."
    }
  ];

  return {
    telemetry: {
      cycle: 14,
      genome_version: "v3.3.0",
      guidelines_version: "v2.4",
      active_subagents: 3,
      max_subagents: 12,
      survival_rate: 0.75,
      kill_quota_floor: 0.25,
      mode: "MAX_HEALTHY_SPEED"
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
  return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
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
  setTimeout(() => el.remove(), 3200);
}

function notifyDesktop(title, body) {
  if ("Notification" in window && Notification.permission === "granted") {
    try { new Notification(title, { body }); } catch {}
  }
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
  if (res.status === 401) { lockSession("Invalid access token"); throw new Error("Invalid access token"); }
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error("HTTP " + res.status + ": " + errText);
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
    if (res.status === 304) return;
    if (!res.ok) throw new Error("HTTP " + res.status);
    lastEtag = res.headers.get("ETag");
    state = await res.json();
    if (!isWelcomeView && !selectedTaskId && state.tasks.length > 0) selectedTaskId = state.tasks[0].id;
    idbSaveState(state);
    renderAll();
  } catch (err) {
    console.warn("Poll failed:", err);
  } finally {
    const hasActive = (state?.tasks || []).some((t) => t.status === "RUNNING" || t.status === "RED_TEAM");
    const delay = hasActive ? settings.pollMs : Math.max(settings.pollMs * 4, 12000);
    clearTimeout(pollTimer);
    pollTimer = setTimeout(pollLiveState, delay);
  }
}

async function handleFilesSelected(fileList) {
  const files = Array.from(fileList || []);
  for (const file of files) {
    const item = {
      tempId: "att_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
      progress: 0,
      uploading: true,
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
      // Demo: local-only simulated upload (nothing leaves the browser) so progress UI is visible.
      item.url = URL.createObjectURL(file);
      item.key = "demo/" + item.filename;
      const t0 = Date.now();
      for (let p = 10; p <= 100; p += 15) {
        await new Promise((r) => setTimeout(r, 120));
        item.progress = Math.min(100, p); item.elapsed = (Date.now() - t0) / 1000; renderPendingAttachments();
      }
      item.progress = 100;
      item.uploading = false;
      renderPendingAttachments();
      continue;
    }

    try {
      if (file.size > MULTIPART_THRESHOLD_BYTES) await uploadMultipartR2(file, item);
      else await uploadSingleR2(file, item);
      item.uploading = false;
      item.progress = 100;
      renderPendingAttachments();
    } catch (err) {
      toast("Upload failed (" + file.name + "): " + err.message);
      pendingAttachments = pendingAttachments.filter((a) => a.tempId !== item.tempId);
      renderPendingAttachments();
    }
  }
}

function uploadSingleR2(file, item) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", settings.workerUrl + "/api/uploads/single");
    xhr.setRequestHeader("Authorization", "Bearer " + settings.token);
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    xhr.setRequestHeader("X-File-Type", file.type || "application/octet-stream");
    if (selectedTaskId) xhr.setRequestHeader("X-Task-Id", selectedTaskId);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) { item.progress = Math.round((e.loaded / e.total) * 100); renderPendingAttachments(); }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const res = JSON.parse(xhr.responseText);
        item.key = res.key; item.url = res.url; resolve(res);
      } else reject(new Error("HTTP " + xhr.status));
    };
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.send(file);
  });
}

async function uploadMultipartR2(file, item) {
  const createRes = await apiFetch("/api/uploads/multipart/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name, contentType: file.type || "application/octet-stream",
      size: file.size, taskId: selectedTaskId || ""
    })
  });
  const totalParts = Math.ceil(file.size / MULTIPART_CHUNK_BYTES);
  const parts = [];
  for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
    const start = (partNumber - 1) * MULTIPART_CHUNK_BYTES;
    const end = Math.min(start + MULTIPART_CHUNK_BYTES, file.size);
    const qs = new URLSearchParams({ key: createRes.key, uploadId: createRes.uploadId, partNumber: String(partNumber) });
    const partRes = await apiFetch("/api/uploads/multipart/part?" + qs.toString(), { method: "PUT", body: file.slice(start, end) });
    parts.push({ partNumber: partRes.partNumber, etag: partRes.etag });
    item.progress = Math.round((partNumber / totalParts) * 98);
    renderPendingAttachments();
  }
  const done = await apiFetch("/api/uploads/multipart/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      key: createRes.key, uploadId: createRes.uploadId, parts,
      filename: file.name, contentType: file.type || "application/octet-stream", size: file.size
    })
  });
  item.key = done.key; item.url = done.url;
}

async function spawnNewTask({ title, prompt, target_agent, domain, attachments = [] }) {
  isWelcomeView = false;
  if (settings.mode === "live") {
    const res = await apiFetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, prompt, target_agent, domain, attachments })
    });
    selectedTaskId = res.task.id; lastEtag = null; await pollLiveState();
    toast("Dispatched to SynCore-Orchestrator");
    return;
  }
  const nowIso = new Date().toISOString();
  const id = "tsk_014_" + Math.random().toString(36).slice(2, 6);
  const agent = target_agent || $("agent-select").value;
  const task = {
    id, title: title || prompt.slice(0, 60) || "Uploaded Media Analysis", prompt,
    target_agent: agent, domain: domain || "parallel_exploration", priority: "high",
    status: "RUNNING", phase: "Dispatched — Spawning Subagent", progress_pct: 4,
    started_at: nowIso, updated_at: nowIso, eta_seconds: 310,
    budget: { tokens_used: 420, tokens_cap: 25000, seconds_cap: 1200 },
    attachments,
    falsification: {
      status: "RUNNING_L1_L3", hard_signal_score: null, red_team_isolated: true,
      checks: [], anchors: [], red_team_note: "Queued for zero-cost Z3/SymPy/Python falsification check."
    },
    checkpoints: [{ at: nowIso, phase: "Dispatched", pct: 4, note: "Assigned to " + agent }]
  };
  state.tasks.unshift(task);
  state.messages[id] = [
    { id: "m_" + Date.now(), role: "user", kind: "message", content: prompt || "[Uploaded attachments]", attachments, created_at: nowIso },
    { id: "m_" + (Date.now() + 1), role: "assistant", agent, kind: "reply", content: "Spawned parallel stream **" + id + "** under `MAX_HEALTHY_SPEED`. Running first-pass check in `/workspace/syncore-env` and querying zero-cost external anchors.", attachments: [], created_at: nowIso }
  ];
  selectedTaskId = id; recalcTelemetry(); idbSaveState(state); renderAll();
}

async function sendTaskMessage(taskId, content, kind = "message", attachments = []) {
  if (settings.mode === "live") {
    await apiFetch("/api/tasks/" + encodeURIComponent(taskId) + "/message", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, kind, attachments })
    });
    lastEtag = null; await pollLiveState(); return;
  }
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const nowIso = new Date().toISOString();
  state.messages[taskId] = state.messages[taskId] || [];
  state.messages[taskId].push({ id: "m_" + Date.now(), role: "user", kind, content: content || "[Uploaded attachments]", attachments, created_at: nowIso });
  if (attachments.length > 0) task.attachments = [...(task.attachments || []), ...attachments];
  const replyText = kind === "status_query"
    ? "**Mid-Task Status (" + task.id + ")**\n- **Phase:** " + task.phase + "\n- **Progress:** " + task.progress_pct + "% (ETA ~" + formatDuration(task.eta_seconds) + ")\n- **Budget:** " + task.budget.tokens_used.toLocaleString() + " / " + task.budget.tokens_cap.toLocaleString() + " tokens\n- **Falsification:** " + task.falsification.status + " (Hard signal: " + (task.falsification.hard_signal_score ?? "pending") + ")\n- Parallel subagents remain uninterrupted."
    : "Received directive on **" + task.id + "**. Incorporating input and " + attachments.length + " attachment(s) into the active " + task.phase + " pass.";
  task.checkpoints.push({ at: nowIso, phase: task.phase, pct: task.progress_pct, note: kind === "status_query" ? "Mid-task status ping answered" : "Operator follow-up received" });
  setTimeout(() => {
    state.messages[taskId].push({ id: "m_" + (Date.now() + 2), role: "assistant", agent: task.target_agent, kind: kind === "status_query" ? "status_reply" : "reply", content: replyText, attachments: [], created_at: new Date().toISOString() });
    idbSaveState(state); renderAll();
  }, 320);
  idbSaveState(state); renderAll();
}

async function controlTask(taskId, action) {
  if (settings.mode === "live") {
    await apiFetch("/api/tasks/" + encodeURIComponent(taskId) + "/control", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action })
    });
    lastEtag = null; await pollLiveState(); toast("Sent '" + action + "' to Orchestrator"); return;
  }
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const nowIso = new Date().toISOString();
  let note = "";
  if (action === "kill") {
    task.status = "REJECT_PRUNE"; task.phase = "Pruned by Operator (Kill Switch)"; task.eta_seconds = 0;
    task.falsification.status = "FALSIFIED"; task.falsification.red_team_note = "Terminated via Operator Kill Switch.";
    note = "Task pruned (REJECT_PRUNE). Slot freed for fast-surviving paths.";
  } else if (action === "cooldown") {
    task.status = "COOLDOWN"; task.phase = "2-Cycle Cooldown"; task.eta_seconds = null;
    note = "Task placed on 2-cycle cooldown.";
  } else if (action === "resume") {
    task.status = "RUNNING"; task.phase = "Resumed — Running L2 Check"; task.eta_seconds = 180;
    note = "Task resumed by operator.";
  }
  task.checkpoints.push({ at: nowIso, phase: task.phase, pct: task.progress_pct, note });
  state.messages[taskId] = state.messages[taskId] || [];
  state.messages[taskId].push({ id: "m_" + Date.now(), role: "system", kind: "control", content: note, created_at: nowIso });
  recalcTelemetry(); idbSaveState(state); renderAll(); toast(note);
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
  if (window.marked) return window.marked.parse(String(md || ""), { breaks: true });
  return "<p>" + escapeHtml(md).replace(/\n/g, "<br/>") + "</p>";
}

function renderAll() {
  if (!state) return;
  renderTelemetry(); renderSidebar(); renderMainWorkspace(); renderLiveDock(); renderTransparency();
  if (scene3d) scene3d.update(state.tasks, selectedTaskId);
}

function renderTelemetry() {
  const t = state.telemetry || {};
  const cycleStr = String(t.cycle ?? 14).padStart(3, "0");
  const modeStr = settings.mode === "live" ? "Live" : "Demo";
  const dotCls = settings.mode === "live" ? "verified" : "amber";
  if (settings.mode !== "live") {
    $("status-pill-text").textContent = "DEMO · sample data · " + (t.active_subagents ?? 0) + "/" + (t.max_subagents ?? 12) + " sample tasks";
  } else $("status-pill-text").textContent = "Cycle " + cycleStr + " · " + (t.active_subagents ?? 0) + "/" + (t.max_subagents ?? 12) + " active · " + modeStr;
  $("status-pill-dot").className = "status-dot " + dotCls;
  $("sidebar-mode-dot").className = "status-dot " + dotCls;
  $("sidebar-mode-label").textContent = settings.mode === "live" ? "Live Mode · " + (t.genome_version || "v3.3.0") + " · Settings" : "Demo Mode (sample data) · Settings";
  const db = document.getElementById("demo-banner"); if (db) db.classList.toggle("hidden", settings.mode === "live");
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
    return '<div class="att-card">' + preview + '<div class="att-footer"><span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escapeHtml(att.filename) + ' (' + formatBytes(att.size) + ')</span><a href="' + escapeHtml(src) + '" target="_blank" rel="noopener">Open</a></div></div>';
  }).join("") + '</div>';
}

function renderChatStream(task) {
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
    if (window.hljs) { const code = pre.querySelector("code"); if (code) window.hljs.highlightElement(code); }
    const wrap = document.createElement("div"); wrap.className = "code-block-wrap";
    pre.parentNode.insertBefore(wrap, pre); wrap.appendChild(pre);
    const btn = document.createElement("button"); btn.className = "code-copy-btn"; btn.textContent = "Copy";
    btn.onclick = async () => { await navigator.clipboard.writeText(pre.innerText); btn.textContent = "Copied"; setTimeout(() => { btn.textContent = "Copy"; }, 1400); };
    wrap.appendChild(btn);
  });

  $("chat-viewport").scrollTop = $("chat-viewport").scrollHeight;
}

function renderInlineInspectors(task, fm) {
  $("insp-fals-dot").className = "status-dot " + fm.dot;
  const score = task.falsification?.hard_signal_score;
  $("falsification-score-pill").textContent = "Hard signal: " + (score != null ? score.toFixed(2) : "pending") + " · Red-Team " + (task.falsification?.red_team_isolated ? "isolated" : "pending");
  const checks = task.falsification?.checks || [];
  const anchors = task.falsification?.anchors || [];
  $("falsification-body").innerHTML =
    (checks.length ? checks.map((c) => '<div class="check-row"><span><strong class="mono">[' + escapeHtml(c.tool) + ']</strong> ' + escapeHtml(c.label) + '</span><span class="mono" style="color:' + (c.exit_code === 0 ? "var(--dot-verified)" : "var(--dot-killed)") + '">exit ' + c.exit_code + ' · ' + escapeHtml(c.summary) + '</span></div>').join("") : '<div class="muted">No executable checks recorded yet.</div>') +
    '<div class="anchor-chips">' + (anchors.length ? anchors.map((a) => '<a class="anchor-chip mono" href="' + escapeHtml(a.url) + '" target="_blank" rel="noopener">' + escapeHtml(a.source) + ': ' + escapeHtml(a.id) + ' ↗</a>').join("") : '<span class="muted">No external anchors yet</span>') + '</div>' +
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
        return '<div class="dock-card-item" data-task-id="' + escapeHtml(t.id) + '"><div class="dock-top"><span class="status-dot ' + vis.cls + '"></span><span class="dock-title" style="flex:1">' + escapeHtml(t.title) + '</span><span class="mono muted" style="font-size:11px">' + (t.progress_pct ?? 0) + '%</span></div><div class="nav-mini-bar"><span style="width:' + (t.progress_pct ?? 0) + '%"></span></div><div class="dock-bottom"><span>' + escapeHtml(t.phase || t.status) + '</span><div class="dock-actions"><button data-dock-action="ping" data-task-id="' + escapeHtml(t.id) + '">?</button><button data-dock-action="cooldown" data-task-id="' + escapeHtml(t.id) + '">⏸</button><button data-dock-action="kill" data-task-id="' + escapeHtml(t.id) + '">✕</button></div></div></div>';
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
  el.innerHTML = pendingAttachments.map((a) => '<div class="pending-chip mono"><span>' + escapeHtml(a.filename) + ' (' + formatBytes(a.size) + ') ' + (a.uploading ? a.progress + "%" : "✓") + '</span><button data-remove-att="' + escapeHtml(a.tempId) + '" title="Remove">✕</button></div>').join("");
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
            t.status = "RED_TEAM"; t.phase = "Blind Red-Team Adversarial Audit"; t.falsification.status = "RED_TEAM_ISOLATED";
          }
          if (t.progress_pct >= 100) {
            // Demo never self-declares a breakthrough: completion = candidate awaiting clean-room CI verification.
            t.status = "CANDIDATE_FOR_VERIFICATION"; t.phase = "Demo complete — Candidate for verification (no CI)"; t.eta_seconds = 0;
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

function wireEvents() {
  setInterval(updateLiveProgressOnly, 1000);
  $("btn-toggle-left").onclick = () => $("left-sidebar").classList.toggle("collapsed");
  const openSwarm = () => {
    $("swarm-modal").classList.remove("hidden");
    renderLiveDock(); renderTransparency();
    if (scene3d) setTimeout(() => { scene3d.resize(); scene3d.update(state.tasks, selectedTaskId); }, 60);
  };
  $("btn-toggle-right").onclick = openSwarm;
  $("btn-mini-orb").onclick = openSwarm;
  $("btn-close-right").onclick = () => $("swarm-modal").classList.add("hidden");
  $("swarm-modal").onclick = (e) => { if (e.target === $("swarm-modal")) $("swarm-modal").classList.add("hidden"); };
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
  $("btn-copy-json").onclick = async () => { const t = getSelectedTask(); if (t) { await navigator.clipboard.writeText(JSON.stringify(t, null, 2)); toast("Copied task JSON"); } };
  $("btn-3d-perf").onclick = () => {
    const btn = $("btn-3d-perf");
    const reduced = btn.textContent === "60fps";
    btn.textContent = reduced ? "reduced" : "60fps";
    if (scene3d) scene3d.setReducedMotion(reduced);
    if (welcomeOrb) welcomeOrb.setReducedMotion(reduced);
    if (miniOrb) miniOrb.setReducedMotion(reduced);
  };
  $("btn-new-task").onclick = () => { isWelcomeView = true; $("chk-spawn-new").checked = true; renderAll(); $("composer-input").focus(); };

  document.addEventListener("click", (e) => {
    const dockBtn = e.target.closest("[data-dock-action]");
    if (dockBtn) {
      e.stopPropagation();
      if (dockBtn.dataset.dockAction === "ping") sendTaskMessage(dockBtn.dataset.taskId, "Mid-task status check", "status_query");
      else controlTask(dockBtn.dataset.taskId, dockBtn.dataset.dockAction);
      return;
    }
    const taskEl = e.target.closest("[data-task-id]");
    if (taskEl) { isWelcomeView = false; selectedTaskId = taskEl.dataset.taskId; $("chk-spawn-new").checked = false; renderAll(); return; }
    const sugEl = e.target.closest("[data-suggestion]");
    if (sugEl) {
      const sug = (state.suggestions || []).find((s) => s.id === sugEl.dataset.suggestion);
      if (sug) spawnNewTask({ title: sug.title, prompt: sug.prompt, target_agent: sug.agent, domain: sug.domain });
      return;
    }
    const rmAtt = e.target.closest("[data-remove-att]");
    if (rmAtt) { pendingAttachments = pendingAttachments.filter((a) => a.tempId !== rmAtt.dataset.removeAtt); renderPendingAttachments(); return; }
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
    const text = input.value.trim();
    if (pendingAttachments.some((a) => a.uploading)) return toast("Uploading attachment...");
    if (!text && pendingAttachments.length === 0) return;
    const atts = pendingAttachments.map(({ filename, contentType, size, url, key, textSnippet }) => ({ filename, contentType, size, url, key, textSnippet }));
    pendingAttachments = []; renderPendingAttachments(); input.value = ""; input.style.height = "auto";
    if (text.startsWith("/status") && getSelectedTask()) { await sendTaskMessage(selectedTaskId, text, "status_query", atts); return; }
    if (isWelcomeView || $("chk-spawn-new").checked || !getSelectedTask()) {
      $("chk-spawn-new").checked = false;
      await spawnNewTask({ title: text.slice(0, 60) || (atts[0]?.filename || "New Parallel Task"), prompt: text, target_agent: $("agent-select").value, attachments: atts });
    } else {
      await sendTaskMessage(selectedTaskId, text, "message", atts);
    }
  };
  $("btn-send").onclick = submitComposer;
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitComposer(); } });
  input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; });

  $("btn-attach").onclick = () => $("file-input").click();
  $("file-input").onchange = (e) => { handleFilesSelected(e.target.files); e.target.value = ""; };
  window.addEventListener("paste", (e) => { if (e.clipboardData?.files?.length) handleFilesSelected(e.clipboardData.files); });

  let dragCounter = 0;
  window.addEventListener("dragenter", (e) => { e.preventDefault(); dragCounter++; $("drop-overlay").classList.remove("hidden"); });
  window.addEventListener("dragleave", () => { dragCounter = Math.max(0, dragCounter - 1); if (dragCounter === 0) $("drop-overlay").classList.add("hidden"); });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => { e.preventDefault(); dragCounter = 0; $("drop-overlay").classList.add("hidden"); if (e.dataTransfer?.files?.length) handleFilesSelected(e.dataTransfer.files); });

  $("btn-close-lightbox").onclick = () => $("lightbox-modal").classList.add("hidden");
  $("lightbox-modal").onclick = (e) => { if (e.target === $("lightbox-modal")) $("lightbox-modal").classList.add("hidden"); };

  $("btn-settings").onclick = openSettingsModal;
  $("btn-settings-sidebar").onclick = openSettingsModal;
  $("status-pill").onclick = openSettingsModal;
  $("btn-close-settings").onclick = () => $("settings-modal").classList.add("hidden");
  $("btn-enable-notif").onclick = async () => { if (!("Notification" in window)) return toast("Notifications not supported"); toast("Notifications: " + await Notification.requestPermission()); };
  $("btn-test-worker").onclick = async () => {
    const url = $("cfg-worker-url").value.trim().replace(/\/$/, "");
    if (!url) return ($("cfg-health-status").textContent = "Enter a Worker URL first.");
    $("cfg-health-status").textContent = "Checking /api/health...";
    try {
      const res = await fetch(url + "/api/health"); const data = await res.json();
      $("cfg-health-status").textContent = "OK (" + data.service + " v" + data.version + ") · KV:" + data.bindings?.kv + " R2:" + data.bindings?.r2 + " Webhook:" + data.bindings?.webhook;
    } catch (err) { $("cfg-health-status").textContent = "Failed: " + err.message; }
  };
  $("btn-reset-demo").onclick = async () => { state = createDemoState(); isWelcomeView = false; selectedTaskId = state.tasks[0].id; await idbSaveState(state); renderAll(); toast("Demo state reset"); };
  $("btn-save-settings").onclick = async () => {
    settings.mode = $("cfg-mode").value === "live" ? "live" : "demo";
    settings.workerUrl = $("cfg-worker-url").value.trim().replace(/\/$/, "");
    settings.token = $("cfg-token").value.trim();
    if (settings.mode === "live" && (!settings.token || !settings.workerUrl)) { $("cfg-health-status").textContent = "Live mode needs an access token and Worker URL."; return; }
    if (settings.token) storeToken(settings.token, !!localStorage.getItem(TOKEN_KEY)); sessionStorage.setItem(UNLOCK_KEY, settings.mode);
    settings.pollMs = Math.max(1000, Number($("cfg-poll-ms").value) || 2500);
    saveSettings(); $("settings-modal").classList.add("hidden"); lastEtag = null;
    if (settings.mode === "live") { clearInterval(demoSimTimer); await pollLiveState(); toast("Connected to Live Cloudflare Worker"); }
    else { clearTimeout(pollTimer); if (!state || state.tasks.length === 0) state = createDemoState(); startDemoSimulation(); renderAll(); toast("Switched to Demo Mode"); }
  };
}

function wireGate() {
  $("gate-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const token = $("gate-token").value.trim();
    const url = $("gate-worker-url").value.trim().replace(/\/$/, "");
    if (!token) { $("gate-error").textContent = "Access token is required for Live Chat."; return; }
    if (!/^https:\/\/[^\s/]+/.test(url)) { $("gate-error").textContent = "Enter a valid https:// Bridge Worker URL."; return; }
    $("gate-error").textContent = "Checking access…";
    try {
      const res = await fetch(url + "/api/state", { headers: { Authorization: "Bearer " + token } });
      if (res.status === 401 || res.status === 403) { $("gate-error").textContent = "Invalid access token"; return; }
      if (!res.ok && res.status !== 304) { $("gate-error").textContent = "Worker responded HTTP " + res.status; return; }
    } catch (err) { $("gate-error").textContent = "Could not reach Worker: " + err.message; return; }
    settings.mode = "live"; settings.workerUrl = url; settings.token = token;
    storeToken(token, $("gate-remember").checked); sessionStorage.setItem(UNLOCK_KEY, "live"); saveSettings();
    $("gate-token").value = ""; hideGate(); lastEtag = null; clearInterval(demoSimTimer); await pollLiveState(); toast("Live Chat unlocked");
  });
  $("btn-gate-demo").onclick = () => {
    clearToken(); settings.token = ""; settings.mode = "demo"; saveSettings(); sessionStorage.setItem(UNLOCK_KEY, "demo");
    hideGate(); clearTimeout(pollTimer); if (!state || !state.tasks?.length) state = createDemoState(); startDemoSimulation(); renderAll(); toast("Local Demo — no bot connection");
  };
  $("btn-lock").onclick = () => lockSession("");
}

async function init() {
  wireEvents();
  wireGate();
  if (!isUnlocked()) { settings.mode = "demo"; showGate(""); }
  miniOrb = new SwarmScene3D($("mini-orb-container"), null, { ambientOnly: true });
  scene3d = new SwarmScene3D($("scene3d-container"), $("scene3d-tooltip"), {
    onSelectTask: (id) => { isWelcomeView = false; selectedTaskId = id; renderAll(); }
  });
  const cached = await idbLoadState();
  if (!isUnlocked()) {
    state = cached && cached.tasks?.length ? cached : createDemoState(); selectedTaskId = state.tasks[0]?.id || null; renderAll();
  } else if (settings.mode === "live" && settings.workerUrl) {
    state = cached || createDemoState(); selectedTaskId = state.tasks[0]?.id || null; renderAll(); pollLiveState();
  } else {
    state = cached && cached.tasks?.length ? cached : createDemoState(); selectedTaskId = state.tasks[0]?.id || null; renderAll(); startDemoSimulation();
  }
}

init();
