/**
 * SynCore-SI Integrated Chat Goal Visualizer
 * Renders 5 core goals (x / 100%), honest growth forecasts (>=3 positive-growth points only),
 * Cycle 1 -> current cycle growth graph (strictly non-interpolated gaps), on-demand countable criteria,
 * and compact real-state core activity.
 *
 * PRIVACY: Contains zero hardcoded private findings, ledger values, or tokens.
 * All live numbers are read exclusively from authenticated GET /api/state -> telemetry.
 */

export const GOAL_SERIES_META = [
  { key: "superintelligence_proxy", short: "SI", label: "Superintelligenz (ARC-AGI-2 Proxy)", color: "#7c8cff" },
  { key: "tech_and_wealth", short: "T&W", label: "Tech & Wohlstand", color: "#34d399" },
  { key: "autonomy", short: "Aut", label: "Autonomie", color: "#67e8f9" },
  { key: "verifiable_novel_results", short: "Ver", label: "Verifizierte Ergebnisse", color: "#fbbf24" },
  { key: "transparency_on_demand", short: "Tr", label: "Transparenz", color: "#c084fc" }
];

export const LEDGER_SERIES_META = [
  { key: "artifact_coverage_pct", label: "Artefakt-Abdeckung (Ledger, Z1–Z71)", color: "#60a5fa", dashed: true },
  { key: "ledger_avg_rigor_pct", label: "Ledger-Rigor (cycle_metrics, bis Z63)", color: "#f472b6", dashed: true },
  { key: "ledger_external_anchor_pct", label: "Ext. Verankerung (cycle_metrics, bis Z63)", color: "#2dd4bf", dashed: true }
];

function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtMEZ(isoStr) {
  if (!isoStr) return "–";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "–";
  try {
    return new Intl.DateTimeFormat("de-DE", {
      timeZone: "Europe/Berlin",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    }).format(d) + " MEZ";
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }
}

/**
 * Computes honest forecast to 100%.
 * Rule: Forecast ONLY with >= 3 measured points showing positive growth (slope > 0);
 * otherwise returns "Noch nicht genug Daten" (or "Kein Wachstum messbar").
 */
export function computeForecast(measuredPoints, currentPct, cyclesPerDay = 4) {
  const pts = Array.isArray(measuredPoints)
    ? measuredPoints
        .filter((p) => p && Number.isFinite(Number(p.cycle)) && Number.isFinite(Number(p.pct)))
        .map((p) => ({ cycle: Number(p.cycle), pct: Number(p.pct) }))
        .sort((a, b) => a.cycle - b.cycle)
    : [];

  if (Number.isFinite(Number(currentPct)) && Number(currentPct) >= 100) {
    return { status: "reached", label: "100 % erreicht", detail: pts.length + " Messpunkte" };
  }

  if (pts.length < 3) {
    return {
      status: "insufficient_data",
      label: "Noch nicht genug Daten",
      detail: pts.length + "/3 Messpunkten"
    };
  }

  // Ordinary least squares slope (pct per cycle)
  const n = pts.length;
  const meanX = pts.reduce((s, p) => s + p.cycle, 0) / n;
  const meanY = pts.reduce((s, p) => s + p.pct, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of pts) {
    const dx = p.cycle - meanX;
    num += dx * (p.pct - meanY);
    den += dx * dx;
  }
  const slope = den > 0 ? num / den : 0;

  if (slope <= 0.0001) {
    return {
      status: "no_growth",
      label: "Kein Wachstum messbar",
      detail: n + " Messpunkte (Steigung " + slope.toFixed(2) + " %/Zyklus)"
    };
  }

  const last = pts[pts.length - 1];
  const remaining = Math.max(0, 100 - last.pct);
  const cyclesLeft = Math.ceil(remaining / slope);
  const targetCycle = last.cycle + cyclesLeft;
  const daysLeft = Math.max(1, Math.round(cyclesLeft / Math.max(1, cyclesPerDay)));

  return {
    status: "projected",
    label: "~Zyklus " + targetCycle + " (~" + daysLeft + " T.)",
    detail: "+" + slope.toFixed(2) + " %/Zyklus (" + n + " Messpunkte)"
  };
}

/**
 * Formats real core activity state without fake animations.
 */
export function formatCoreActivity(coreActivity, tasks, telemetry, nowMs = Date.now()) {
  const ca = (coreActivity && typeof coreActivity === "object") ? coreActivity : {};
  const runningTasks = Array.isArray(tasks)
    ? tasks.filter((t) => t && (t.status === "RUNNING" || t.status === "QUEUED" || t.status === "RED_TEAM")).length
    : 0;
  const activeTracks = Number(ca.active_tracks || (telemetry && telemetry.active_subagents) || 0);
  const lockState = String(ca.lock_state || "UNKNOWN").toUpperCase();
  const isCycleRunning = lockState === "LOCKED" || activeTracks > 0;
  const isActive = isCycleRunning || runningTasks > 0;

  const lastCycle = ca.last_cycle ?? (telemetry && telemetry.cycle) ?? "–";
  const nextCycle = ca.next_cycle ?? (Number.isFinite(Number(lastCycle)) ? Number(lastCycle) + 1 : "–");
  const lastCompleted = fmtMEZ(ca.last_cycle_completed_utc);
  const nextScheduled = fmtMEZ(ca.next_scheduled_run_utc);

  let countdown = "";
  if (ca.next_scheduled_run_utc) {
    const diffMs = new Date(ca.next_scheduled_run_utc).getTime() - nowMs;
    if (Number.isFinite(diffMs)) {
      if (diffMs > 60000) {
        const mins = Math.round(diffMs / 60000);
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        countdown = h > 0 ? ("in " + h + " Std. " + m + " Min.") : ("in " + m + " Min.");
      } else if (diffMs >= -1800000) {
        countdown = "Lauf fällig / aktiv";
      } else {
        countdown = "Takt alle " + (ca.schedule_interval_hours || 6) + " Std.";
      }
    }
  }

  let statusLabel = "Bereit (Ruhezustand)";
  let statusCls = "idle";
  if (isCycleRunning) {
    statusLabel = "Zyklus " + nextCycle + " aktiv";
    statusCls = "active";
  } else if (runningTasks > 0) {
    statusLabel = runningTasks + (runningTasks === 1 ? " Chat-Aufgabe aktiv" : " Chat-Aufgaben aktiv");
    statusCls = "active";
  }

  return {
    isActive,
    statusCls,
    statusLabel,
    lockState,
    lastCycle,
    nextCycle,
    lastCompleted,
    lastCiStatus: ca.last_cycle_ci_status || "–",
    nextScheduled,
    countdown,
    scheduleLabel: ca.schedule_label || "Alle 6 Std. (06:02 MEZ)",
    runningTasks,
    activeTracks
  };
}

/**
 * Builds responsive SVG growth graph from Cycle 1 to current cycle.
 * Strictly breaks paths at any null/undefined gap (NEVER interpolates or backfills).
 */
export function buildGrowthSvg(history, activeFilter, cycleRange) {
  const startC = Math.max(1, Number(cycleRange && cycleRange.start) || 1);
  const endC = Math.max(startC + 1, Number(cycleRange && cycleRange.end) || 71);
  const rows = Array.isArray(history) ? history : [];
  const byCycle = new Map();
  for (const r of rows) {
    if (r && Number.isFinite(Number(r.cycle))) byCycle.set(Number(r.cycle), r);
  }

  const W = 680;
  const H = 196;
  const padL = 36;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (c) => padL + ((c - startC) / Math.max(1, endC - startC)) * plotW;
  const yOf = (v) => padT + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;

  const parts = [];
  parts.push(
    '<svg class="viz-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Wachstumsverlauf von Zyklus ' + startC + ' bis Zyklus ' + endC + '">'
  );

  // Horizontal grid + Y labels
  for (const yVal of [0, 25, 50, 75, 100]) {
    const y = yOf(yVal).toFixed(1);
    parts.push('<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" class="viz-grid-line" />');
    parts.push('<text x="' + (padL - 6) + '" y="' + (Number(y) + 3).toFixed(1) + '" text-anchor="end" class="viz-axis-label">' + yVal + '%</text>');
  }

  // X ticks from Cycle 1 to current cycle
  const ticks = [startC];
  const step = endC <= 20 ? 5 : 10;
  for (let c = step; c < endC; c += step) {
    if (endC - c >= 4) ticks.push(c);
  }
  ticks.push(endC);

  for (const c of ticks) {
    const x = xOf(c).toFixed(1);
    parts.push('<line x1="' + x + '" y1="' + padT + '" x2="' + x + '" y2="' + (H - padB) + '" class="viz-grid-v" />');
    parts.push('<text x="' + x + '" y="' + (H - 8) + '" text-anchor="middle" class="viz-axis-label">Z' + c + '</text>');
  }

  // Helper: draw one non-interpolated series (breaks segment at every null/missing cycle)
  const drawSeries = (getVal, color, label, dashed) => {
    let seg = [];
    const segments = [];
    const points = [];

    for (let c = startC; c <= endC; c++) {
      const row = byCycle.get(c);
      const val = row ? getVal(row) : null;
      if (val !== null && val !== undefined && Number.isFinite(Number(val))) {
        const pt = { c, v: Number(val), x: xOf(c), y: yOf(Number(val)) };
        seg.push(pt);
        points.push(pt);
      } else if (seg.length > 0) {
        segments.push(seg);
        seg = [];
      }
    }
    if (seg.length > 0) segments.push(seg);

    for (const s of segments) {
      if (s.length >= 2) {
        const d = s.map((p, idx) => (idx === 0 ? "M" : "L") + p.x.toFixed(1) + "," + p.y.toFixed(1)).join(" ");
        parts.push(
          '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + (dashed ? "1.5" : "2.1") + '"' +
          (dashed ? ' stroke-dasharray="4 3" opacity="0.82"' : ' opacity="0.95"') + ' />'
        );
      }
    }

    // Draw markers (especially important for single measured points like Cycle 71)
    for (const p of points) {
      const r = dashed ? 2.1 : (points.length <= 3 ? 4.2 : 2.8);
      parts.push(
        '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r + '" fill="' + color + '" class="viz-point">' +
        '<title>' + esc(label) + ' · Zyklus ' + p.c + ': ' + p.v.toFixed(1) + ' %</title>' +
        '</circle>'
      );
    }
  };

  // Show historical ledger series if selected
  if (activeFilter === "all" || activeFilter === "ledger") {
    for (const lm of LEDGER_SERIES_META) {
      drawSeries((r) => r[lm.key], lm.color, lm.label, true);
    }
  }

  // Show 5 core goals if selected
  if (activeFilter === "all" || activeFilter === "goals") {
    for (const gm of GOAL_SERIES_META) {
      drawSeries((r) => (r.goal_scores_pct ? r.goal_scores_pct[gm.key] : null), gm.color, gm.label, false);
    }
  }

  parts.push("</svg>");
  return parts.join("");
}

/**
 * Renders the integrated visualizer inside #goal-visualizer in the chat window.
 * Preserves the #viz-core-symbol mount element across re-renders so the 3D symbol stays smoothly rotating.
 */
export const HERO_GOAL_LABELS = [
  "Superintelligenz / ARC-AGI-2",
  "Neue Tech & Wohlstand",
  "Autonomie",
  "Verifizierbare Ergebnisse",
  "Transparenz"
];

/**
 * Always-visible, high-contrast 5-goal hero grid. goals=null renders locked placeholders.
 */
export function buildGoalHero(goals) {
  const list = Array.isArray(goals) && goals.length ? goals : null;
  const tiles = GOAL_SERIES_META.map((meta, idx) => {
    const g = list ? (list.find((x) => x && x.key === meta.key) || list[idx]) : null;
    const isTop = idx === 0 || (g && g.priority === "TOP");
    const label = HERO_GOAL_LABELS[idx] || (g && g.title_de) || meta.label;
    let pctHtml = '<span class="viz-hero-pct mono">–<small> / 100 %</small></span>';
    let width = 0;
    let fcLabel = "Nach Entsperrung";
    if (g) {
      const pct = Math.max(0, Math.min(100, Number(g.pct) || 0));
      width = pct;
      pctHtml = '<span class="viz-hero-pct mono">' + pct.toFixed(0) + '%<small> / 100 %</small></span>';
      fcLabel = computeForecast(g.measured_points, pct).label;
    }
    const attrs = g ? ' data-viz-focus-goal="' + esc(g.id) + '" title="' + esc(label) + ' – Details &amp; Kriterien"' : ' disabled';
    return (
      '<button type="button" class="viz-hero-tile' + (isTop ? ' is-top' : '') + '"' + attrs + ' style="--goal-color:' + meta.color + '">' +
        '<span class="viz-hero-head">' +
          '<span class="viz-hero-num mono">' + (idx + 1) + '</span>' +
          '<span class="viz-hero-name">' + esc(label) + '</span>' +
          (isTop ? '<span class="viz-hero-prio">Priorität #1</span>' : '') +
        '</span>' +
        pctHtml +
        '<span class="viz-hero-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + width.toFixed(0) + '"><i style="width:' + width.toFixed(1) + '%"></i></span>' +
        '<span class="viz-hero-fc">Prognose: ' + esc(fcLabel) + '</span>' +
      '</button>'
    );
  });
  return '<div class="viz-hero-grid">' + tiles.join("") + '</div>';
}

export function renderGoalVisualizer(containerEl, { state, mode, unlocked, uiState }) {
  if (!containerEl) return;

  const telemetry = (state && state.telemetry) || {};
  const viz = telemetry.goals_visualizer || null;
  const coreActivity = telemetry.core_activity || null;
  const tasks = (state && Array.isArray(state.tasks)) ? state.tasks : [];

  const isLiveData = mode === "live" && unlocked && viz && Array.isArray(viz.goals) && viz.goals.length > 0;
  const expanded = Boolean(uiState.expanded);
  const openCriteria = uiState.openCriteria || new Set();
  const chartFilter = uiState.chartFilter || "all";

  // Ensure persistent shell exists so #viz-core-symbol is not destroyed on every state poll
  if (!containerEl.querySelector(".viz-shell")) {
    containerEl.innerHTML =
      '<div class="viz-shell">' +
        '<div class="viz-bar">' +
          '<div class="viz-bar-left">' +
            '<div id="viz-core-symbol" class="viz-core-symbol" aria-label="SynCore-SI 3D-Symbol"></div>' +
            '<div class="viz-bar-meta">' +
              '<div class="viz-bar-title-row">' +
                '<span class="viz-brand">SynCore-SI</span>' +
                '<span id="viz-cycle-badge" class="viz-cycle-badge mono"></span>' +
              '</div>' +
              '<div id="viz-mini-activity" class="viz-mini-activity"></div>' +
            '</div>' +
          '</div>' +
          '<div id="viz-mini-pills" class="viz-mini-pills"></div>' +
          '<button id="btn-viz-expand" class="viz-expand-btn" type="button" aria-expanded="false"></button>' +
        '</div>' +
        '<div id="viz-hero" class="viz-hero" aria-label="5 Kernziele"></div>' +
        '<div id="viz-drawer" class="viz-drawer hidden"></div>' +
      '</div>';
  }

  const cycleBadge = containerEl.querySelector("#viz-cycle-badge");
  const miniAct = containerEl.querySelector("#viz-mini-activity");
  const miniPills = containerEl.querySelector("#viz-mini-pills");
  const expandBtn = containerEl.querySelector("#btn-viz-expand");
  const drawer = containerEl.querySelector("#viz-drawer");
  let hero = containerEl.querySelector("#viz-hero");
  if (!hero) {
    hero = document.createElement("div");
    hero.id = "viz-hero";
    hero.className = "viz-hero";
    drawer.parentNode.insertBefore(hero, drawer);
  }

  expandBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
  expandBtn.textContent = expanded ? "Minimieren" : "Ziele & Graph";

  if (!isLiveData) {
    cycleBadge.textContent = mode === "demo" ? "Vorschau" : "Wartet auf API";
    miniAct.innerHTML = '<span class="viz-act-dot idle"></span><span>Reale Ziel- &amp; Zyklusdaten erst nach Entsperrung</span>';
    miniPills.innerHTML = "";
    hero.innerHTML = buildGoalHero(null);
    if (expanded) {
      drawer.classList.remove("hidden");
      drawer.innerHTML =
        '<div class="viz-locked-note">' +
          '<strong>Geschützte Telemetrie:</strong> Im öffentlichen Frontend sind keine privaten Zielwerte, Ledger-Daten oder Ergebnisse hinterlegt. ' +
          'Nach Entsperrung mit dem Zugangsschlüssel werden alle 5 Kernziele, Zählkriterien, Prognosen und der Zyklus-1-Verlauf direkt über die authentifizierte API geladen.' +
        '</div>';
    } else {
      drawer.classList.add("hidden");
    }
    return;
  }

  const act = formatCoreActivity(coreActivity, tasks, telemetry);
  cycleBadge.textContent = "Zyklus " + (viz.current_cycle || act.lastCycle);
  miniAct.innerHTML =
    '<span class="viz-act-dot ' + esc(act.statusCls) + '" title="' + esc(act.statusLabel) + '"></span>' +
    '<span>' + esc(act.statusLabel) + ' · Nächster Lauf: ' + esc(act.nextScheduled) + (act.countdown ? ' (' + esc(act.countdown) + ')' : '') + '</span>';

  // 5-goal hero strip (always visible, replaces former mini pills)
  miniPills.innerHTML = "";
  hero.innerHTML = buildGoalHero(viz.goals);

  if (!expanded) {
    drawer.classList.add("hidden");
    return;
  }

  drawer.classList.remove("hidden");

  // 1. Compact Core Activity panel (real state only)
  const activityHtml =
    '<div class="viz-activity-strip">' +
      '<div class="viz-act-cell">' +
        '<span class="viz-act-k">Kernstatus</span>' +
        '<span class="viz-act-v"><i class="viz-act-dot ' + esc(act.statusCls) + '"></i>' + esc(act.statusLabel) + '</span>' +
      '</div>' +
      '<div class="viz-act-cell">' +
        '<span class="viz-act-k">Letzter Zyklus</span>' +
        '<span class="viz-act-v mono">Z' + esc(act.lastCycle) + ' · CI ' + esc(act.lastCiStatus) + ' · ' + esc(act.lastCompleted) + '</span>' +
      '</div>' +
      '<div class="viz-act-cell">' +
        '<span class="viz-act-k">Nächster Lauf</span>' +
        '<span class="viz-act-v mono">Z' + esc(act.nextCycle) + ' · ' + esc(act.nextScheduled) + (act.countdown ? ' (' + esc(act.countdown) + ')' : '') + '</span>' +
      '</div>' +
      '<div class="viz-act-cell">' +
        '<span class="viz-act-k">Lock / Tracks</span>' +
        '<span class="viz-act-v mono">' + esc(act.lockState) + ' · ' + act.activeTracks + ' Tracks · ' + act.runningTasks + ' Chat</span>' +
      '</div>' +
    '</div>';

  // 2. Five Core Goals with x / 100%, forecast, and on-demand countable criteria
  const goalsHtml = viz.goals.map((g, idx) => {
    const meta = GOAL_SERIES_META[idx] || { color: "#7c8cff" };
    const pct = Math.max(0, Math.min(100, Number(g.pct) || 0));
    const fc = computeForecast(g.measured_points, pct);
    const isOpen = openCriteria.has(g.id);
    const criteria = Array.isArray(g.criteria_de) ? g.criteria_de : [];

    const criteriaHtml = isOpen
      ? (
          '<div class="viz-criteria-box">' +
            (g.caveat_de ? '<div class="viz-caveat">' + esc(g.caveat_de) + '</div>' : '') +
            '<ul class="viz-criteria-list">' +
              criteria.map((c) => (
                '<li class="viz-crit-item ' + (c.met ? 'met' : 'unmet') + '">' +
                  '<span class="viz-crit-mark" aria-hidden="true">' + (c.met ? '✓' : '○') + '</span>' +
                  '<div class="viz-crit-body">' +
                    '<div class="viz-crit-head">' +
                      '<span>' + esc(c.label) + '</span>' +
                      '<span class="mono viz-crit-pts">' + Number(c.earned_pct || 0) + ' / ' + Number(c.weight_pct || 0) + ' %</span>' +
                    '</div>' +
                    (c.evidence ? '<div class="viz-crit-ev">' + esc(c.evidence) + '</div>' : '') +
                  '</div>' +
                '</li>'
              )).join("") +
            '</ul>' +
          '</div>'
        )
      : "";

    return (
      '<article class="viz-goal-card' + (g.priority === "TOP" ? " is-top" : "") + '" data-goal-id="' + esc(g.id) + '">' +
        '<div class="viz-goal-top">' +
          '<div class="viz-goal-titles">' +
            '<div class="viz-goal-name-row">' +
              '<span class="viz-goal-dot" style="background:' + meta.color + '"></span>' +
              '<span class="viz-goal-name">' + esc(g.title_de) + '</span>' +
              (g.priority === "TOP" ? '<span class="viz-prio-badge">Priorität #1</span>' : '') +
              (g.key === "superintelligence_proxy" ? '<span class="viz-proxy-badge">Enger Proxy · ARC-AGI-2</span>' : '') +
            '</div>' +
            '<div class="viz-goal-sub">' + esc(g.subtitle_de || "") + '</div>' +
          '</div>' +
          '<div class="viz-goal-right">' +
            '<span class="viz-goal-pct mono">' + pct.toFixed(0) + ' <small>/ 100 %</small></span>' +
            '<button type="button" class="viz-crit-btn" data-toggle-criteria="' + esc(g.id) + '" aria-expanded="' + (isOpen ? "true" : "false") + '">' +
              (isOpen ? "Kriterien ausblenden" : "Kriterien") +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="viz-goal-bar-wrap">' +
          '<div class="viz-goal-track"><div class="viz-goal-fill" style="width:' + pct + '%;background:' + meta.color + '"></div></div>' +
          '<span class="viz-forecast mono" title="' + esc(fc.detail) + '">Prognose 100 %: ' + esc(fc.label) + ' <span class="muted">(' + esc(fc.detail) + ')</span></span>' +
        '</div>' +
        criteriaHtml +
      '</article>'
    );
  }).join("");

  // 3. Growth Graph (Cycle 1 -> Current Cycle) with non-interpolated gaps
  const chartSvg = buildGrowthSvg(viz.per_cycle_history, chartFilter, viz.cycle_range);
  const legendItems = [];
  if (chartFilter === "all" || chartFilter === "goals") {
    for (const gm of GOAL_SERIES_META) {
      legendItems.push('<span><i style="background:' + gm.color + '"></i>' + esc(gm.short) + '</span>');
    }
  }
  if (chartFilter === "all" || chartFilter === "ledger") {
    for (const lm of LEDGER_SERIES_META) {
      legendItems.push('<span class="dashed"><i style="background:' + lm.color + '"></i>' + esc(lm.label.split(" (")[0]) + '</span>');
    }
  }

  const graphHtml =
    '<div class="viz-graph-section">' +
      '<div class="viz-graph-head">' +
        '<div>' +
          '<div class="viz-graph-title">Wachstumsgraph · Zyklus 1 bis Zyklus ' + esc(viz.current_cycle || 71) + '</div>' +
          '<div class="viz-graph-sub">Ungemessene Zyklen erscheinen als echte Lücken (nie interpoliert oder geschätzt).</div>' +
        '</div>' +
        '<div class="viz-filter-group" role="tablist" aria-label="Serienfilter">' +
          '<button type="button" class="viz-filter-btn' + (chartFilter === "all" ? " active" : "") + '" data-chart-filter="all">Alle</button>' +
          '<button type="button" class="viz-filter-btn' + (chartFilter === "goals" ? " active" : "") + '" data-chart-filter="goals">5 Kernziele</button>' +
          '<button type="button" class="viz-filter-btn' + (chartFilter === "ledger" ? " active" : "") + '" data-chart-filter="ledger">Ledger-Verlauf</button>' +
        '</div>' +
      '</div>' +
      '<div class="viz-chart-wrap">' + chartSvg + '</div>' +
      '<div class="viz-legend">' + legendItems.join("") + '</div>' +
    '</div>';

  drawer.innerHTML = activityHtml + '<div class="viz-goals-list">' + goalsHtml + '</div>' + graphHtml;
}
