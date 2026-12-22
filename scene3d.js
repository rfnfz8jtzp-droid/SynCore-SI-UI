/**
 * SynCore-SI 3D-Visualisierungsmodul
 * 1) SyntheticCore3D: Modernes, präzises geometrisches 3D-Symbol für
 *    „Synthetic Core Super Intelligence“ (facettiertes Kristall-Oktaeder mit
 *    präzisen Kanten, gegenläufige geodätische Gitterhülle mit Knotenpunkten,
 *    zwei kalibrierte Gyroskop-Orbitalringe mit Signalpunkten).
 * 2) SwarmScene3D: 3D-Schwarmansicht paralleler Aufgaben.
 * Automatischer 2D-Canvas-Fallback ohne WebGL und Beachtung von prefers-reduced-motion.
 */

const STATUS_PALETTE = {
  running: { hex: 0x7c8cff, css: "#7c8cff", cls: "running", label: "Läuft" },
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
  constructor(container, { size = 152, compact = false } = {}) {
    this.container = container;
    this.size = size;
    this.compact = compact;
    this.reducedMotion = prefersReducedMotion();
    this.mode = "init";
    this.angle = 0.55;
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
    camera.position.set(0, 0.25, 4.9);
    camera.lookAt(0, 0, 0);

    // Präzise Studio-Ausleuchtung für klaren Tiefenkontrast im Dunkelmodus
    scene.add(new THREE.AmbientLight(0xc7d2fe, 0.7));
    const key = new THREE.DirectionalLight(0xe0e7ff, 1.85);
    key.position.set(3.5, 5, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x5eead4, 1.35);
    rim.position.set(-4.5, -2.5, 3);
    scene.add(rim);
    const under = new THREE.DirectionalLight(0x7c8cff, 0.75);
    under.position.set(0, -4, -3);
    scene.add(under);

    const root = new THREE.Group();
    scene.add(root);

    // 1. Innerer synthetischer Kristallkern (facettiertes Oktaeder + scharfe Kanten)
    const coreGroup = new THREE.Group();
    const nucGeo = new THREE.OctahedronGeometry(0.62, 0);
    const nucMat = new THREE.MeshPhysicalMaterial({
      color: 0x6366f1,
      emissive: 0x1e1b4b,
      emissiveIntensity: 0.65,
      roughness: 0.12,
      metalness: 0.72,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
      flatShading: true
    });
    coreGroup.add(new THREE.Mesh(nucGeo, nucMat));

    const edgeGeo = new THREE.EdgesGeometry(nucGeo);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xe0e7ff, transparent: true, opacity: 0.85 });
    coreGroup.add(new THREE.LineSegments(edgeGeo, edgeMat));
    root.add(coreGroup);

    // 2. Gegenläufige geodätische Architektur-Hülle mit 6 Achsenknoten
    const latticeGroup = new THREE.Group();
    const shellGeo = new THREE.IcosahedronGeometry(1.02, 0);
    const shellEdges = new THREE.EdgesGeometry(shellGeo);
    const shellMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.34 });
    latticeGroup.add(new THREE.LineSegments(shellEdges, shellMat));

    const nodeGeo = new THREE.SphereGeometry(0.036, 12, 12);
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0x5eead4 });
    const axisPts = [
      [1.02, 0, 0], [-1.02, 0, 0],
      [0, 1.02, 0], [0, -1.02, 0],
      [0, 0, 1.02], [0, 0, -1.02]
    ];
    axisPts.forEach(([x, y, z]) => {
      const m = new THREE.Mesh(nodeGeo, nodeMat);
      m.position.set(x, y, z);
      latticeGroup.add(m);
    });
    root.add(latticeGroup);

    // 3. Zwei präzise, gegenläufige Gyroskop-Orbitalringe (ikonisch, nicht überladen)
    const ringConfigs = [
      { r: 1.38, tube: 0.017, rx: 1.12, ry: 0.32, color: 0x7c8cff, nodeCol: 0xe0e7ff, opacity: 0.72 },
      { r: 1.44, tube: 0.015, rx: -1.04, ry: 1.18, color: 0x5eead4, nodeCol: 0x99f6e4, opacity: 0.58 }
    ];
    const rings = ringConfigs.map((cfg, idx) => {
      const grp = new THREE.Group();
      const tGeo = new THREE.TorusGeometry(cfg.r, cfg.tube, 16, 112);
      const tMat = new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: cfg.opacity });
      grp.add(new THREE.Mesh(tGeo, tMat));

      const satGeo = new THREE.SphereGeometry(0.062, 16, 16);
      const satMat = new THREE.MeshBasicMaterial({ color: cfg.nodeCol });
      const sat1 = new THREE.Mesh(satGeo, satMat);
      sat1.position.set(cfg.r, 0, 0);
      grp.add(sat1);

      const sat2 = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 12), satMat);
      sat2.position.set(-cfg.r, 0, 0);
      grp.add(sat2);

      grp.rotation.set(cfg.rx, cfg.ry, idx * 0.9);
      root.add(grp);
      return grp;
    });

    this.THREE = THREE;
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.root = root;
    this.coreGroup = coreGroup;
    this.latticeGroup = latticeGroup;
    this.rings = rings;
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
          this.coreGroup.rotation.y += 0.013;
          this.coreGroup.rotation.x += 0.005;
          this.latticeGroup.rotation.y -= 0.006;
          this.latticeGroup.rotation.z += 0.003;
          this.rings[0].rotation.z += 0.014;
          this.rings[1].rotation.z -= 0.011;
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

    ctx.clearRect(0, 0, w, h);

    // Feines Tiefenleuchten
    const grad = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, r * 1.12);
    grad.addColorStop(0, "rgba(124, 140, 255, 0.46)");
    grad.addColorStop(0.55, "rgba(94, 234, 212, 0.14)");
    grad.addColorStop(1, "rgba(124, 140, 255, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.12, 0, Math.PI * 2);
    ctx.fill();

    // Zwei präzise gekreuzte Orbitalringe
    const rings = [
      { tilt: 0.52, rx: r * 0.98, ry: r * 0.36, col: "rgba(124, 140, 255, 0.85)", nodeCol: "#e0e7ff", phase: a * 1.35 },
      { tilt: -0.62, rx: r * 0.98, ry: r * 0.36, col: "rgba(94, 234, 212, 0.78)", nodeCol: "#5eead4", phase: -a * 1.1 + 1.8 }
    ];

    rings.forEach((rg) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rg.tilt);
      ctx.strokeStyle = rg.col;
      ctx.lineWidth = Math.max(1.2, r * 0.065);
      ctx.beginPath();
      ctx.ellipse(0, 0, rg.rx, rg.ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      const nx = Math.cos(rg.phase) * rg.rx;
      const ny = Math.sin(rg.phase) * rg.ry;
      ctx.fillStyle = rg.nodeCol;
      ctx.beginPath();
      ctx.arc(nx, ny, Math.max(1.8, r * 0.105), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Projizierter 3D-Oktaeder-Kern (scharfer Diamantschliff)
    const verts = [
      [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]
    ].map(([x, y, z]) => {
      const ca = Math.cos(a), sa = Math.sin(a);
      const x1 = x * ca - z * sa;
      const z1 = x * sa + z * ca;
      const cb = Math.cos(a * 0.55), sb = Math.sin(a * 0.55);
      const y2 = y * cb - z1 * sb;
      return [cx + x1 * r * 0.44, cy + y2 * r * 0.44];
    });

    // Gefüllter Kern
    ctx.fillStyle = "rgba(99, 102, 241, 0.65)";
    ctx.beginPath();
    ctx.moveTo(verts[0][0], verts[0][1]);
    ctx.lineTo(verts[2][0], verts[2][1]);
    ctx.lineTo(verts[1][0], verts[1][1]);
    ctx.lineTo(verts[3][0], verts[3][1]);
    ctx.closePath();
    ctx.fill();

    const edges = [
      [0, 2], [0, 3], [0, 4], [0, 5],
      [1, 2], [1, 3], [1, 4], [1, 5],
      [2, 4], [4, 3], [3, 5], [5, 2]
    ];
    ctx.strokeStyle = "rgba(224, 231, 255, 0.95)";
    ctx.lineWidth = Math.max(1.1, r * 0.055);
    ctx.beginPath();
    edges.forEach(([i, j]) => {
      ctx.moveTo(verts[i][0], verts[i][1]);
      ctx.lineTo(verts[j][0], verts[j][1]);
    });
    ctx.stroke();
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
    const fillLight = new THREE.DirectionalLight(0x9ca3af, 0.55);
    fillLight.position.set(-4, -3, -2);
    scene.add(fillLight);

    const root = new THREE.Group();
    scene.add(root);

    const coreMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(this.ambientOnly ? 0.92 : 0.88, 2),
      new THREE.MeshPhysicalMaterial({ color: 0xd4d4d8, roughness: 0.22, metalness: 0.35, transparent: true, opacity: 0.28, flatShading: true })
    );
    root.add(coreMesh);

    const coreWire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(this.ambientOnly ? 0.96 : 0.93, 1),
      new THREE.MeshBasicMaterial({ color: 0xe5e7eb, wireframe: true, transparent: true, opacity: 0.22 })
    );
    root.add(coreWire);

    const ringMesh = new THREE.Mesh(
      new THREE.TorusGeometry(this.ambientOnly ? 1.28 : 2.05, 0.008, 12, 96),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14 })
    );
    ringMesh.rotation.x = Math.PI / 2.2;
    root.add(ringMesh);

    this.THREE = THREE;
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.root = root;
    this.coreMesh = coreMesh;
    this.coreWire = coreWire;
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
        if (!this.reducedMotion) this.coreWire.rotation.y -= 0.003;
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
    grad.addColorStop(0, "rgba(229, 231, 235, 0.45)"); grad.addColorStop(1, "rgba(229, 231, 235, 0)");
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, this.ambientOnly ? 40 : 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.34, h * 0.26, 0, 0, Math.PI * 2); ctx.stroke();
    if (this.ambientOnly) return;
    const visible = this.tasks.slice(0, 12); this.nodes2d = [];
    visible.forEach((task, idx) => {
      const a = this.rotY + (idx / Math.max(visible.length, 1)) * Math.PI * 2;
      const x = cx + Math.cos(a) * (w * 0.34);
      const y = cy + Math.sin(a) * (h * 0.26) + Math.sin(ts * 0.0018 + idx) * 3;
      const c = classifyTaskVisual(task).css;
      ctx.strokeStyle = c; ctx.globalAlpha = 0.2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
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
