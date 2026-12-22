/**
 * SynCore-SI 3D-Visualisierungsmodul
 * 1) SyntheticCore3D: Rotierendes 3D-Markenzeichen, 100 % kongruent zum offiziellen
 *    SYNCORE-SI-Logo (mehrschichtiger sechseckiger Präzisionsrahmen in Platin/Schiefer
 *    und Cyan, umschließt ein leuchtendes cyanfarbenes Neural-Kern-Knotengitter).
 * 2) SwarmScene3D: 3D-Schwarmansicht paralleler Aufgaben.
 * Automatischer 2D-Canvas-Fallback ohne WebGL und Beachtung von prefers-reduced-motion.
 */

const STATUS_PALETTE = {
  running: { hex: 0x06b6d4, css: "#06b6d4", cls: "running", label: "Läuft" },
  verified: { hex: 0x34d399, css: "#34d399", cls: "verified", label: "Abgeschlossen" },
  amber: { hex: 0xfbbf24, css: "#fbbf24", cls: "amber", label: "Prüfung / Pause" },
  killed: { hex: 0xf87171, css: "#f87171", cls: "killed", label: "Beendet" },
  idle: { hex: 0x94a3b8, css: "#94a3b8", cls: "idle", label: "Bereit" }
};

export function classifyTaskVisual(task) {
  if (!task) return STATUS_PALETTE.idle;
  const f = String((task.falsification && task.falsification.status) || "").toUpperCase();
  const s = String(task.status || "").toUpperCase();
  if (s === "REJECT_PRUNE" || s === "KILLED" || s === "CANCELLED" || s === "FAILED" || s === "ERROR" || f === "FALSIFIED") {
    return STATUS_PALETTE.killed;
  }
  if (s === "VERIFIED_ADVANCE" || s === "COMPLETED" || s === "DONE" || s === "FINISHED" || s === "SUCCESS" || f === "VERIFIED_ADVANCE") {
    return STATUS_PALETTE.verified;
  }
  if (s === "COOLDOWN" || s === "PAUSED" || s === "RED_TEAM" || f === "RED_TEAM_ISOLATED") {
    return STATUS_PALETTE.amber;
  }
  if (s === "RUNNING" || s === "IN_PROGRESS" || s === "ACTIVE" || s === "QUEUED" || s === "PENDING") {
    return STATUS_PALETTE.running;
  }
  if (Number(task.progress_pct) >= 100) return STATUS_PALETTE.verified;
  return STATUS_PALETTE.idle;
}

function prefersReducedMotion() {
  try {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

export class SyntheticCore3D {
  constructor(container, { size = 156, compact = false } = {}) {
    this.container = container;
    this.size = size;
    this.compact = compact;
    this.reducedMotion = prefersReducedMotion();
    this.mode = "init";
    this.angle = 0.45;
    this._raf = null;
    this._disposed = false;

    if (window.matchMedia) {
      try {
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
        const onChange = (e) => { this.reducedMotion = Boolean(e.matches); };
        if (mq.addEventListener) mq.addEventListener("change", onChange);
      } catch {}
    }
    this._init();
  }

  async _init() {
    if (!this.container || this._disposed) return;
    if (this.compact) {
      this._initFallback2D();
      return;
    }
    try {
      const THREE = await import("https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js");
      if (!this._disposed) this._initWebGL(THREE);
    } catch {
      if (!this._disposed) this._initFallback2D();
    }
  }

  _initWebGL(THREE) {
    if (!this.container) return;
    const w = this.container.clientWidth || this.size;
    const h = this.container.clientHeight || this.size;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      this._initFallback2D();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    this.container.innerHTML = "";
    this.container.appendChild(renderer.domElement);

    renderer.domElement.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      try { renderer.domElement.remove(); } catch {}
      this.renderer = null;
      this._initFallback2D();
    }, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, w / Math.max(h, 1), 0.1, 100);
    camera.position.set(0, 0.22, 5.0);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0xe0f2fe, 0.85));
    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(4, 5, 5);
    scene.add(key);
    const cyanRim = new THREE.DirectionalLight(0x22d3ee, 1.6);
    cyanRim.position.set(-4, -2, 4);
    scene.add(cyanRim);

    const root = new THREE.Group();
    scene.add(root);

    // 1. Mehrschichtiger sechseckiger Rahmen (kongruent zum offiziellen Logo)
    const hexFrameGroup = new THREE.Group();
    // Äußerer metallischer Platin/Schiefer-Sechseckring (6 Segmente -> exaktes Hexagon!)
    const outerHexGeo = new THREE.TorusGeometry(1.42, 0.068, 12, 6);
    const outerHexMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbd5e1,
      roughness: 0.2,
      metalness: 0.78,
      clearcoat: 0.85
    });
    const outerHex = new THREE.Mesh(outerHexGeo, outerHexMat);
    outerHex.rotation.z = Math.PI / 6; // Pointy-top Hexagon wie im Logo
    hexFrameGroup.add(outerHex);

    // Innerer cyanfarbener Präzisions-Sechseckring
    const innerHexGeo = new THREE.TorusGeometry(1.18, 0.026, 12, 6);
    const innerHexMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.85 });
    const innerHex = new THREE.Mesh(innerHexGeo, innerHexMat);
    innerHex.rotation.z = Math.PI / 6;
    hexFrameGroup.add(innerHex);

    // Zweiter gekreuzter räumlicher Sechseckring für echte 3D-Tiefe
    const depthHexGeo = new THREE.TorusGeometry(1.36, 0.022, 10, 6);
    const depthHexMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32 });
    const depthHex = new THREE.Mesh(depthHexGeo, depthHexMat);
    depthHex.rotation.y = Math.PI / 2;
    depthHex.rotation.z = Math.PI / 6;
    hexFrameGroup.add(depthHex);

    root.add(hexFrameGroup);

    // 2. Cyanfarbenes Neural-Kern-Knotengitter im Zentrum
    const neuralGroup = new THREE.Group();
    const hexNodeCoords = [];
    const nr = 0.78;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      hexNodeCoords.push([Math.cos(a) * nr, Math.sin(a) * nr, (i % 2 === 0 ? 0.16 : -0.16)]);
    }
    // Zwei Tiefen-Polknoten für volle 3D-Symmetrie
    hexNodeCoords.push([0, 0, 0.62]);
    hexNodeCoords.push([0, 0, -0.62]);

    // Verbindungs-Synapsen (radial zum Zentrum + Sechseck-Ring + Tiefenverbindungen)
    const lineVerts = [];
    const pushSeg = (p1, p2) => {
      lineVerts.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    };
    const center = [0, 0, 0];
    for (let i = 0; i < 6; i++) {
      pushSeg(center, hexNodeCoords[i]);
      pushSeg(hexNodeCoords[i], hexNodeCoords[(i + 1) % 6]);
      pushSeg(hexNodeCoords[i], hexNodeCoords[6]);
      pushSeg(hexNodeCoords[i], hexNodeCoords[7]);
    }
    pushSeg(center, hexNodeCoords[6]);
    pushSeg(center, hexNodeCoords[7]);

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(lineVerts, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.78 });
    neuralGroup.add(new THREE.LineSegments(lineGeo, lineMat));

    // Leuchtende cyanfarbene Neural-Knoten
    const nodeGeo = new THREE.SphereGeometry(0.072, 16, 16);
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
    hexNodeCoords.forEach(([x, y, z], idx) => {
      const n = new THREE.Mesh(idx >= 6 ? new THREE.SphereGeometry(0.056, 14, 14) : nodeGeo, nodeMat);
      n.position.set(x, y, z);
      neuralGroup.add(n);
    });

    // Zentraler leuchtender Cyan-Kern (3-stufig wie im offiziellen Logo)
    const coreOuter = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0x0891b2, transparent: true, opacity: 0.65 })
    );
    const coreMid = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    const coreInner = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 16), ringMat);
    neuralGroup.add(coreOuter, coreMid, coreInner);

    root.add(neuralGroup);

    this.THREE = THREE;
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.root = root;
    this.hexFrameGroup = hexFrameGroup;
    this.neuralGroup = neuralGroup;
    this.mode = "webgl";

    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => this.resize()).observe(this.container);
    }
    this._startLoop();
  }

  _initFallback2D() {
    if (!this.container) return;
    const w = this.container.clientWidth || this.size;
    const h = this.container.clientHeight || this.size;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    canvas.style.display = "block";
    this.container.innerHTML = "";
    this.container.appendChild(canvas);
    this.canvas2d = canvas;
    this.ctx2d = canvas.getContext("2d");
    this.dpr = dpr;
    this.mode = "canvas2d";
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => this.resize()).observe(this.container);
    }
    this._startLoop();
  }

  resize() {
    if (!this.container) return;
    const w = this.container.clientWidth || this.size;
    const h = this.container.clientHeight || this.size;
    if (w < 4 || h < 4) return;
    if (this.mode === "webgl" && this.renderer && this.camera) {
      this.camera.aspect = w / Math.max(h, 1);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    } else if (this.mode === "canvas2d" && this.canvas2d) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.dpr = dpr;
      this.canvas2d.width = Math.max(1, Math.round(w * dpr));
      this.canvas2d.height = Math.max(1, Math.round(h * dpr));
      this.canvas2d.style.width = w + "px";
      this.canvas2d.style.height = h + "px";
    }
  }

  _startLoop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    const tick = () => {
      if (this._disposed) return;
      if (!this.reducedMotion) this.angle += 0.011;
      if (this.mode === "webgl" && this.renderer) {
        if (!this.reducedMotion) {
          this.hexFrameGroup.rotation.y += 0.011;
          this.hexFrameGroup.rotation.x = Math.sin(this.angle * 0.5) * 0.22;
          this.neuralGroup.rotation.y -= 0.014;
          this.neuralGroup.rotation.z += 0.004;
        }
        this.renderer.render(this.scene, this.camera);
      } else if (this.mode === "canvas2d" && this.ctx2d) {
        this._draw2D();
      }
      if (!this.reducedMotion) {
        this._raf = requestAnimationFrame(tick);
      }
    };
    this._raf = requestAnimationFrame(tick);
  }

  _draw2D() {
    const ctx = this.ctx2d;
    const w = this.canvas2d.width;
    const h = this.canvas2d.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.42;
    const a = this.angle;
    const xScale = 0.68 + 0.32 * Math.abs(Math.cos(a * 0.85));

    ctx.clearRect(0, 0, w, h);

    // Sanftes Cyan-Kernleuchten
    const grad = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r * 1.05);
    grad.addColorStop(0, "rgba(34, 211, 238, 0.48)");
    grad.addColorStop(0.55, "rgba(6, 182, 212, 0.14)");
    grad.addColorStop(1, "rgba(6, 182, 212, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.05, 0, Math.PI * 2);
    ctx.fill();

    // Äußerer & innerer sechseckiger Rahmen (3D-Perspektive)
    const drawHex = (rad, stroke, lw, sx) => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3 - Math.PI / 2;
        const px = cx + Math.cos(ang) * rad * sx;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineJoin = "round";
      ctx.stroke();
    };

    drawHex(r * 0.96, "rgba(226, 232, 240, 0.9)", Math.max(1.5, r * 0.095), xScale);
    drawHex(r * 0.78, "rgba(6, 182, 212, 0.82)", Math.max(1, r * 0.045), xScale);

    // 6 rotierende cyanfarbene Neural-Knoten + Synapsen
    const nodes = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3 - Math.PI / 2 + a * 0.65;
      nodes.push([cx + Math.cos(ang) * r * 0.54 * xScale, cy + Math.sin(ang) * r * 0.54]);
    }
    ctx.strokeStyle = "rgba(6, 182, 212, 0.82)";
    ctx.lineWidth = Math.max(0.9, r * 0.045);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      ctx.moveTo(cx, cy);
      ctx.lineTo(nodes[i][0], nodes[i][1]);
      ctx.moveTo(nodes[i][0], nodes[i][1]);
      ctx.lineTo(nodes[(i + 1) % 6][0], nodes[(i + 1) % 6][1]);
    }
    ctx.stroke();

    ctx.fillStyle = "#22d3ee";
    for (const [nx, ny] of nodes) {
      ctx.beginPath();
      ctx.arc(nx, ny, Math.max(1.5, r * 0.095), 0, Math.PI * 2);
      ctx.fill();
    }

    // Zentraler leuchtender Cyan-Kern
    ctx.fillStyle = "#0891b2";
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2.6, r * 0.2), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#22d3ee";
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.8, r * 0.13), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(0.9, r * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }
}

export class SwarmScene3D {
  constructor(container, tooltipEl, { onSelectTask, ambientOnly = false } = {}) {
    this.container = container;
    this.tooltipEl = tooltipEl;
    this.onSelectTask = onSelectTask || (() => {});
    this.ambientOnly = ambientOnly;
    this.tasks = [];
    this.selectedTaskId = null;
    this.reducedMotion = prefersReducedMotion();
    this.mode = "init";
    this.rotY = 0.35;
    this.rotX = 0.22;
    this.isDragging = false;
    this.dragMoved = false;
    this.lastPointer = { x: 0, y: 0 };
    this.hoveredTask = null;
    this._loopStarted = false;
    this._init();
  }

  async _init() {
    try {
      const THREE = await import("https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js");
      this._initWebGL(THREE);
    } catch {
      this._initFallback2D();
    }
  }

  _initWebGL(THREE) {
    if (!this.container) return;
    const width = this.container.clientWidth || (this.ambientOnly ? 128 : 290);
    const height = this.container.clientHeight || (this.ambientOnly ? 128 : 220);
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      this._initFallback2D();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    this.container.appendChild(renderer.domElement);

    renderer.domElement.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      try { renderer.domElement.remove(); } catch {}
      this.renderer = null;
      this._initFallback2D();
    }, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / Math.max(height, 1), 0.1, 100);
    camera.position.set(0, 0.7, this.ambientOnly ? 3.8 : 6.0);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0xd4d4d8, 0.85));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(4, 5, 5);
    scene.add(keyLight);

    const root = new THREE.Group();
    scene.add(root);

    const hexCore = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.045, 10, 6),
      new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.75 })
    );
    hexCore.rotation.z = Math.PI / 6;
    root.add(hexCore);

    const cyanCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 18, 18),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    root.add(cyanCore);

    const ringMesh = new THREE.Mesh(
      new THREE.TorusGeometry(this.ambientOnly ? 1.28 : 2.05, 0.01, 12, 96),
      new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.28 })
    );
    ringMesh.rotation.x = Math.PI / 2.2;
    root.add(ringMesh);

    this.THREE = THREE;
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.root = root;
    this.hexCore = hexCore;
    this.nodesGroup = new THREE.Group();
    this.root.add(this.nodesGroup);
    this.nodeMeshes = [];
    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2(-10, -10);
    this.mode = "webgl";

    if (!this.ambientOnly) {
      this._bindEvents(renderer.domElement);
      this._syncNodesWebGL();
    }
    this._startLoop();
  }

  _syncNodesWebGL() {
    if (this.mode !== "webgl" || this.ambientOnly) return;
    const THREE = this.THREE;
    while (this.nodesGroup.children.length) this.nodesGroup.remove(this.nodesGroup.children[0]);
    this.nodeMeshes = [];
    const visible = this.tasks.slice(0, 12);
    visible.forEach((task, idx) => {
      const a = (idx / Math.max(visible.length, 1)) * Math.PI * 2;
      const radius = 2.05;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      const y = Math.sin(idx * 1.4) * 0.28;
      const pal = classifyTaskVisual(task);
      const selected = task.id === this.selectedTaskId;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(selected ? 0.19 : 0.14, 18, 18),
        new THREE.MeshStandardMaterial({ color: pal.hex, roughness: 0.25, metalness: 0.3 })
      );
      mesh.position.set(x, y, z);
      mesh.userData = { task };
      this.nodesGroup.add(mesh);
      this.nodeMeshes.push(mesh);
    });
  }

  _initFallback2D() {
    if (!this.container) return;
    const canvas = document.createElement("canvas");
    canvas.width = this.container.clientWidth || 300;
    canvas.height = this.container.clientHeight || 220;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    this.container.appendChild(canvas);
    this.canvas2d = canvas;
    this.ctx2d = canvas.getContext("2d");
    this.nodes2d = [];
    this.mode = "canvas2d";
    if (!this.ambientOnly) this._bindEvents(canvas);
    this._startLoop();
  }

  _bindEvents(domEl) {
    domEl.addEventListener("pointerdown", (e) => {
      this.isDragging = true; this.dragMoved = false; this.lastPointer = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener("pointerup", () => { this.isDragging = false; });
    domEl.addEventListener("pointermove", (e) => {
      const rect = domEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = e.clientX - rect.left; const y = e.clientY - rect.top;
      if (this.isDragging) {
        const dx = e.clientX - this.lastPointer.x; const dy = e.clientY - this.lastPointer.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
        this.rotY += dx * 0.007; this.rotX = Math.max(-0.85, Math.min(0.85, this.rotX + dy * 0.005));
        this.lastPointer = { x: e.clientX, y: e.clientY };
      }
      if (this.mode === "webgl") {
        this.pointerNdc.x = (x / rect.width) * 2 - 1; this.pointerNdc.y = -(y / rect.height) * 2 + 1;
        this._checkHoverWebGL(x, y);
      } else if (this.mode === "canvas2d") { this._checkHover2D(x, y); }
    });
    domEl.addEventListener("pointerleave", () => { this.hoveredTask = null; this._hideTooltip(); });
    domEl.addEventListener("click", () => { if (!this.dragMoved && this.hoveredTask) this.onSelectTask(this.hoveredTask.id); });
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => this.resize()).observe(this.container);
    }
  }

  _checkHoverWebGL(px, py) {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.nodeMeshes, false);
    if (hits.length > 0) {
      const task = hits[0].object.userData.task;
      this.hoveredTask = task; this.renderer.domElement.style.cursor = "pointer"; this._showTooltip(task, px, py);
    } else {
      this.hoveredTask = null; this.renderer.domElement.style.cursor = this.isDragging ? "grabbing" : "grab"; this._hideTooltip();
    }
  }

  _checkHover2D(px, py) {
    const hit = this.nodes2d.find((n) => Math.hypot(n.x - px, n.y - py) < 13);
    if (hit) { this.hoveredTask = hit.task; this.canvas2d.style.cursor = "pointer"; this._showTooltip(hit.task, px, py); }
    else { this.hoveredTask = null; this.canvas2d.style.cursor = "grab"; this._hideTooltip(); }
  }

  _showTooltip(task, x, y) {
    if (!this.tooltipEl) return;
    const pal = classifyTaskVisual(task);
    this.tooltipEl.innerHTML = "<strong>" + escapeHtml(task.title) + "</strong><br/><span class=\"mono\">" + (task.progress_pct ?? 0) + " % · " + escapeHtml(pal.label) + "</span>";
    this.tooltipEl.style.left = Math.min(x + 12, Math.max(20, (this.container.clientWidth || 280) - 180)) + "px";
    this.tooltipEl.style.top = Math.max(8, y - 48) + "px";
    this.tooltipEl.classList.remove("hidden");
  }

  _hideTooltip() { if (this.tooltipEl) this.tooltipEl.classList.add("hidden"); }

  update(tasks, selectedTaskId) {
    this.tasks = Array.isArray(tasks) ? tasks : [];
    this.selectedTaskId = selectedTaskId;
    if (this.mode === "webgl") this._syncNodesWebGL();
  }

  resize() {
    if (!this.container) return;
    const w = this.container.clientWidth; const h = this.container.clientHeight;
    if (!w || !h) return;
    if (this.mode === "webgl" && this.renderer && this.camera) {
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h);
    } else if (this.mode === "canvas2d" && this.canvas2d) {
      this.canvas2d.width = w; this.canvas2d.height = h;
    }
  }

  _startLoop() {
    if (this._loopStarted) return;
    this._loopStarted = true;
    const tick = (ts) => {
      if (!this.reducedMotion && !this.isDragging) this.rotY += 0.004;
      if (this.mode === "webgl" && this.renderer) {
        this.root.rotation.y = this.rotY; this.root.rotation.x = this.rotX;
        if (!this.reducedMotion && this.hexCore) this.hexCore.rotation.y -= 0.006;
        this.renderer.render(this.scene, this.camera);
      } else if (this.mode === "canvas2d" && this.ctx2d) {
        this._draw2D(ts);
      }
      if (!this.reducedMotion) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _draw2D(ts) {
    const ctx = this.ctx2d; const w = this.canvas2d.width; const h = this.canvas2d.height;
    const cx = w / 2; const cy = h / 2; ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, this.ambientOnly ? 40 : 34);
    grad.addColorStop(0, "rgba(34, 211, 238, 0.45)"); grad.addColorStop(1, "rgba(6, 182, 212, 0)");
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, this.ambientOnly ? 40 : 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(6, 182, 212, 0.25)";
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.34, h * 0.26, 0, 0, Math.PI * 2); ctx.stroke();
    if (this.ambientOnly) return;
    const visible = this.tasks.slice(0, 12); this.nodes2d = [];
    visible.forEach((task, idx) => {
      const a = this.rotY + (idx / Math.max(visible.length, 1)) * Math.PI * 2;
      const x = cx + Math.cos(a) * (w * 0.34);
      const y = cy + Math.sin(a) * (h * 0.26) + Math.sin(ts * 0.0018 + idx) * 3;
      const c = classifyTaskVisual(task).css;
      ctx.strokeStyle = c; ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, task.id === this.selectedTaskId ? 6.5 : 4.5, 0, Math.PI * 2); ctx.fill();
      this.nodes2d.push({ x, y, task });
    });
  }
}

function escapeHtml(str) {
  const amp = String.fromCharCode(38);
  return String(str || "")
    .replace(/&/g, amp + "amp;")
    .replace(/</g, amp + "lt;")
    .replace(/>/g, amp + "gt;")
    .replace(/"/g, amp + "quot;");
}
