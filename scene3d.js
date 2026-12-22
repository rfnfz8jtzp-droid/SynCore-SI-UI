/**
 * SynCore-SI Refined 3D Silver-Glass Orbital Core & Parallel Swarm
 * Understated monochrome / frosted-glass Three.js aesthetic (with automatic 2D Canvas fallback).
 * Supports both the interactive Swarm Inspector modal (up to 12 orbiting nodes)
 * and the whisper-subtle ambient welcome/sidebar orb.
 */

const STATUS_PALETTE = {
  running: { hex: 0xe5e7eb, css: "#e5e7eb", cls: "running", label: "Aktiv" },
  verified: { hex: 0x34d399, css: "#34d399", cls: "verified", label: "Abgeschlossen" },
  amber: { hex: 0xfbbf24, css: "#fbbf24", cls: "amber", label: "Prüfung / Pause" },
  killed: { hex: 0xf87171, css: "#f87171", cls: "killed", label: "Beendet" }
};

export function classifyTaskVisual(task) {
  if (!task) return STATUS_PALETTE.running;
  const f = (task.falsification && task.falsification.status) || "";
  const s = task.status || "";
  if (s === "REJECT_PRUNE" || f === "FALSIFIED") return STATUS_PALETTE.killed;
  if (s === "VERIFIED_ADVANCE" || f === "VERIFIED_ADVANCE") return STATUS_PALETTE.verified;
  if (s === "COOLDOWN" || s === "RED_TEAM" || f === "RED_TEAM_ISOLATED") return STATUS_PALETTE.amber;
  return STATUS_PALETTE.running;
}

export class SwarmScene3D {
  constructor(container, tooltipEl, { onSelectTask, ambientOnly = false } = {}) {
    this.container = container;
    this.tooltipEl = tooltipEl;
    this.onSelectTask = onSelectTask || (() => {});
    this.ambientOnly = ambientOnly;
    this.tasks = [];
    this.selectedTaskId = null;
    this.reducedMotion = false;
    this.mode = "init";
    this.lastFrameTime = 0;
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

    const coreGeo = new THREE.IcosahedronGeometry(this.ambientOnly ? 0.92 : 0.88, 2);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4d4d8, roughness: 0.22, metalness: 0.35,
      transparent: true, opacity: this.ambientOnly ? 0.34 : 0.28, flatShading: true
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    root.add(coreMesh);

    const wireGeo = new THREE.IcosahedronGeometry(this.ambientOnly ? 0.96 : 0.93, 1);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xe5e7eb, wireframe: true, transparent: true, opacity: this.ambientOnly ? 0.28 : 0.22
    });
    const coreWire = new THREE.Mesh(wireGeo, wireMat);
    root.add(coreWire);

    const ringGeo = new THREE.TorusGeometry(this.ambientOnly ? 1.28 : 2.05, 0.008, 12, 96);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14 });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2.2;
    root.add(ringMesh);

    if (!this.ambientOnly) {
      const count = 90;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const r = 2.5 + Math.random() * 3.2;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.cos(phi);
        positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({ color: 0xd4d4d8, size: 0.024, transparent: true, opacity: 0.28 });
      root.add(new THREE.Points(pGeo, pMat));
    }

    const nodesGroup = new THREE.Group();
    root.add(nodesGroup);

    this.THREE = THREE; this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.root = root; this.coreMesh = coreMesh; this.coreWire = coreWire; this.nodesGroup = nodesGroup;
    this.nodeMeshes = []; this.raycaster = new THREE.Raycaster(); this.pointerNdc = new THREE.Vector2(-9, -9);
    this.mode = "webgl";

    if (!this.ambientOnly) { this._bindEvents(renderer.domElement); this._syncNodesWebGL(); }
    this._startLoop();
  }

  _syncNodesWebGL() {
    if (this.mode !== "webgl" || this.ambientOnly) return;
    const THREE = this.THREE;
    while (this.nodesGroup.children.length > 0) this.nodesGroup.remove(this.nodesGroup.children[0]);
    this.nodeMeshes = [];
    const visible = this.tasks.slice(0, 12);
    const total = Math.max(visible.length, 1);
    visible.forEach((task, idx) => {
      const vis = classifyTaskVisual(task);
      const angle = (idx / total) * Math.PI * 2;
      const radius = 1.98 + (idx % 2) * 0.28;
      const elevation = Math.sin(angle * 2 + idx) * 0.55;
      const pos = new THREE.Vector3(Math.cos(angle) * radius, elevation, Math.sin(angle) * radius);
      const isSelected = task.id === this.selectedTaskId;
      const geo = new THREE.SphereGeometry(isSelected ? 0.17 : 0.125, 20, 20);
      const mat = new THREE.MeshStandardMaterial({
        color: vis.hex, emissive: vis.hex, emissiveIntensity: isSelected ? 0.45 : 0.18, roughness: 0.3, metalness: 0.25
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      mesh.userData = { task, basePos: pos.clone(), phaseOffset: idx * 0.7 };
      this.nodesGroup.add(mesh);
      this.nodeMeshes.push(mesh);
      if (isSelected) {
        const haloGeo = new THREE.RingGeometry(0.22, 0.255, 32);
        const haloMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.copy(pos); halo.lookAt(this.camera.position);
        mesh.userData.halo = halo; this.nodesGroup.add(halo);
      }
      const mid = pos.clone().multiplyScalar(0.5); mid.y += 0.28;
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), mid, pos);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(18));
      const lineMat = new THREE.LineBasicMaterial({ color: vis.hex, transparent: true, opacity: isSelected ? 0.45 : 0.16 });
      this.nodesGroup.add(new THREE.Line(lineGeo, lineMat));
    });
  }

  _initFallback2D() {
    if (!this.container) return;
    const canvas = document.createElement("canvas");
    canvas.width = this.container.clientWidth || (this.ambientOnly ? 128 : 290);
    canvas.height = this.container.clientHeight || (this.ambientOnly ? 128 : 220);
    this.container.appendChild(canvas);
    this.canvas2d = canvas; this.ctx2d = canvas.getContext("2d"); this.nodes2d = []; this.mode = "canvas2d";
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
    const f = (task.falsification && task.falsification.status) || "Offen";
    this.tooltipEl.innerHTML = "<strong>" + escapeHtml(task.title) + "</strong><br/><span class=\"mono\">" + (task.progress_pct ?? 0) + "% · " + escapeHtml(f) + "</span><br/><span class=\"muted\">" + escapeHtml(task.phase || "") + "</span>";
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

  setReducedMotion(flag) { this.reducedMotion = Boolean(flag); }

  resize() {
    if (!this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    if (this.mode === "webgl" && this.renderer) {
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h);
    } else if (this.mode === "canvas2d" && this.canvas2d) {
      this.canvas2d.width = w; this.canvas2d.height = h;
    }
  }

  _startLoop() {
    if (this._loopStarted) return;
    this._loopStarted = true;
    this._loop(0);
  }

  _loop(ts) {
    requestAnimationFrame((t) => this._loop(t));
    // Pause rendering while container is hidden (e.g. closed modal)
    if (!this.container || this.container.clientWidth === 0 || this.container.clientHeight === 0) return;
    if (this.reducedMotion && ts - this.lastFrameTime < 120) return;
    this.lastFrameTime = ts;
    if (!this.isDragging && !this.reducedMotion) this.rotY += this.ambientOnly ? 0.0022 : 0.0028;
    if (this.mode === "webgl" && this.renderer) {
      this.root.rotation.y = this.rotY; this.root.rotation.x = this.rotX;
      this.coreMesh.rotation.y -= 0.0025; this.coreWire.rotation.y += 0.002;
      for (const mesh of this.nodeMeshes) {
        const { basePos, phaseOffset, halo } = mesh.userData;
        mesh.position.y = basePos.y + Math.sin(ts * 0.0014 + phaseOffset) * 0.06;
        if (halo) { halo.position.copy(mesh.position); halo.lookAt(this.camera.position); }
      }
      this.renderer.render(this.scene, this.camera);
    } else if (this.mode === "canvas2d" && this.ctx2d) { this._draw2D(ts); }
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
