// The 3D view: renderer, camera, venue, characters, ball and effects.
import * as THREE from 'three';
import { COURT, BALL, teamSign } from '/shared/constants.js';
import { predictLanding, inCourt } from '/shared/physics.js';
import { buildVenue } from './court.js';
import { buildCharacter } from './character.js';
import { randomLook } from '../items.js';
import { settings } from '../storage.js';
import { Match } from '/shared/match.js';
import * as audio from '../audio.js';

const tmpV = new THREE.Vector3();

export class GameView {
  constructor(canvas) {
    this.canvas = canvas;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch (e) {
      throw new Error('WebGL is not available in this browser. Enable hardware acceleration or try another browser.');
    }
    this.renderer = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.1, 900);
    this.camera.position.set(0, 6, 16);
    this.camPos = this.camera.position.clone();
    this.camLook = new THREE.Vector3(0, 0.5, 0);
    this.shake = 0;
    this.venueKey = null;
    this.venue = null;
    this.chars = [];
    this.match = null;
    this.mode = 'menu';
    this.time = 0;
    this.particles = [];
    this._buildBall();
    this._buildStudio();
    this.applyQuality();
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  applyQuality() {
    const q = settings.quality;
    const dpr = window.devicePixelRatio || 1;
    const pr = { low: Math.min(dpr, 1) * 0.75, medium: Math.min(dpr, 1.25), high: Math.min(dpr, 1.75), ultra: Math.min(dpr, 2) }[q] || 1;
    this.renderer.setPixelRatio(pr * (settings.resScale || 1));
    this.renderer.shadowMap.enabled = q !== 'low';
    this.camera.fov = settings.fov;
    this.camera.updateProjectionMatrix();
    if (this.venueKey) { const k = this.venueKey; this.venueKey = null; this.setVenue(k); }
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.studio) { this.studio.camera.aspect = w / h; this.studio.camera.updateProjectionMatrix(); }
  }

  setVenue(key) {
    if (this.venueKey === key) return;
    if (this.venue) { this.scene.remove(this.venue.group); disposeTree(this.venue.group); }
    this.venueKey = key;
    this.venue = buildVenue(key, this.renderer, settings.quality);
    this.scene.add(this.venue.group);
    this.scene.fog = new THREE.Fog(this.venue.venue.fog, 60, 260);
  }

  _buildBall() {
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 64;
    const g = cv.getContext('2d');
    g.fillStyle = '#e6f53a'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#9fb11f';
    for (let i = 0; i < 26; i++) { g.beginPath(); g.arc((i * 37) % 128, (i * 23) % 64, 4, 0, Math.PI * 2); g.fill(); }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.ballScale = 1.7; // a little larger than life so it reads on screen
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL.radius * this.ballScale, 18, 14), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, emissive: '#3a4400', emissiveIntensity: 0.35 }));
    this.ballMesh.castShadow = true;
    this.scene.add(this.ballMesh);
    // Soft contact shadow so depth is always readable
    const sc = document.createElement('canvas'); sc.width = sc.height = 64;
    const sg = sc.getContext('2d');
    const grd = sg.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(0,0,0,0.6)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = grd; sg.fillRect(0, 0, 64, 64);
    this.blobTex = new THREE.CanvasTexture(sc);
    this.ballBlob = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), new THREE.MeshBasicMaterial({ map: this.blobTex, transparent: true, depthWrite: false }));
    this.ballBlob.rotation.x = -Math.PI / 2;
    this.scene.add(this.ballBlob);
    // Trail
    this.trail = [];
    const tm = new THREE.MeshBasicMaterial({ color: '#f4ff7a', transparent: true, depthWrite: false });
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(BALL.radius * this.ballScale * (1 - i / 12), 8, 6), tm.clone());
      m.material.opacity = 0.35 * (1 - i / 10);
      m.visible = false;
      this.scene.add(m);
      this.trail.push(m);
    }
    this.trailPts = [];
    // Landing indicator
    this.landRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 32), new THREE.MeshBasicMaterial({ color: '#ffe14d', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    this.landRing.rotation.x = -Math.PI / 2;
    this.landRing.visible = false;
    this.scene.add(this.landRing);
    // Target zones for drills
    this.zones = new THREE.Group();
    this.scene.add(this.zones);
    // Particles
    const pc = document.createElement('canvas'); pc.width = pc.height = 32;
    const pg = pc.getContext('2d');
    const pgr = pg.createRadialGradient(16, 16, 1, 16, 16, 15);
    pgr.addColorStop(0, 'rgba(255,255,255,1)'); pgr.addColorStop(1, 'rgba(255,255,255,0)');
    pg.fillStyle = pgr; pg.fillRect(0, 0, 32, 32);
    this.particleTex = new THREE.CanvasTexture(pc);
  }

  // ---------- Match binding ----------

  attachMatch(match, { localIndex = -1, perspectiveTeam = 0, venue = 'park', mode = 'game' } = {}) {
    this.detachMatch();
    this._localCustomIndex = localIndex;
    this.setVenue(venue);
    this.match = match;
    this.localIndex = localIndex;
    this.persp = teamSign(perspectiveTeam);
    this.mode = mode;
    this.chars = match.players.map(p => {
      if (p.kind === 'machine') {
        const m = buildMachine();
        this.scene.add(m);
        return { machine: m, root: m };
      }
      if (p.kind === 'dummy') return null;
      const c = buildCharacter(p.look || randomLook(), { shadows: settings.quality !== 'low', custom: p.kind === 'human' && p.id === 'local' || (this._localCustomIndex === p.index) });
      c.root.position.set(p.x, 0, p.z);
      c.root.rotation.y = p.team === 0 ? Math.PI : 0;
      this.scene.add(c.root);
      return c;
    });
    this.ballMesh.visible = true;
    this.ballBlob.visible = true;
    this.trailPts = [];
    this._setupAmbient();
    this.focusX = 0;
    this.snapCamera = true;
  }

  // ---------- Neighboring courts: other people playing in the park ----------
  _setupAmbient() {
    this._clearAmbient();
    const courts = this.venue?.extraCourts || [];
    const n = settings.quality === 'low' ? 1 : courts.length;
    this.ambient = courts.slice(0, n).map((ox, ci) => {
      const doubles = ci % 2 === 0;
      const diffs = ['amateur', 'pro', 'rookie'];
      const players = (doubles ? [0, 0, 1, 1] : [0, 1]).map((team, i) => ({ team, kind: 'ai', difficulty: diffs[(i + ci) % 3], look: randomLook() }));
      const m = new Match({ mode: doubles ? 'doubles' : 'singles', players, scoring: true, pointPause: 2.2 });
      const group = new THREE.Group();
      group.position.x = ox;
      this.scene.add(group);
      const chars = m.players.map(p => { const c = buildCharacter(p.look, { shadows: false }); group.add(c.root); return c; });
      const ball = new THREE.Mesh(this.ballMesh.geometry, this.ballMesh.material);
      const blob = new THREE.Mesh(this.ballBlob.geometry, this.ballBlob.material.clone());
      blob.rotation.x = -Math.PI / 2;
      const shadows = chars.map(() => { const sh = new THREE.Mesh(new THREE.CircleGeometry(0.34, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.006; group.add(sh); return sh; });
      group.add(ball, blob);
      // Stagger so the courts aren't in sync
      for (let i = 0; i < 120 * (2 + ci * 3); i++) m.tick(1 / 120);
      m.drainEvents();
      return { m, group, chars, ball, blob, shadows, ox };
    });
  }

  _clearAmbient() {
    for (const a of this.ambient || []) { this.scene.remove(a.group); a.chars.forEach(c => disposeTree(c.root)); }
    this.ambient = [];
  }

  _updateAmbient(dt) {
    for (const a of this.ambient || []) {
      const m = a.m;
      m.update(dt);
      for (const e of m.drainEvents()) {
        if (e.type === 'hit' || e.type === 'bounce') {
          const d = this.camera.position.distanceTo(tmpV.set(a.ox + (e.x || 0), 1, e.z || 0));
          if (e.type === 'hit') audio.sfxPaddle(0.4, d + 10); else audio.sfxBounce(4, d + 10);
        }
      }
      if (m.phase === 'over' && m.phaseT > 3) { const idx = this.ambient.indexOf(a); this.scene.remove(a.group); a.chars.forEach(c => disposeTree(c.root)); const fresh = this._makeOneAmbient(idx); if (fresh) this.ambient[idx] = fresh; continue; }
      const b = m.ball.p;
      a.ball.position.set(b.x, b.y, b.z);
      a.blob.position.set(b.x, 0.005, b.z);
      m.players.forEach((p, i) => {
        const s = teamSign(p.team);
        const dx = b.x - p.x, dz = b.z - p.z, dd = Math.hypot(dx, dz) || 1;
        const facing = b.z * s > -1 ? Math.atan2(dx / dd * 0.35, -s * 0.65 + dz / dd * 0.35) : Math.atan2(0, -s);
        a.chars[i].update({ x: p.x, z: p.z, vx: p.vx, vz: p.vz, facing, anim: p.anim, queued: !!p.queued, prep: p.queued ? 0.8 : 0, prepKind: (b.x - p.x) * s > 0 ? 'fh' : 'bh', serveCharge: p.serveCharge,
          holdingBall: (m.phase === 'serve' || m.phase === 'setup') && m.serverId === i, celebration: p.personality?.celebration, isScorer: m.pointInfo?.winnerTeam === p.team, bigWin: m.winner === p.team }, dt);
        a.shadows[i].position.set(p.x, 0.006, p.z);
      });
    }
  }

  _makeOneAmbient(idx) {
    const keep = this.ambient;
    this.ambient = [];
    const courts = this.venue?.extraCourts || [];
    const saved = this.venue.extraCourts;
    this.venue.extraCourts = [courts[idx]];
    this._setupAmbient();
    const fresh = this.ambient[0];
    this.venue.extraCourts = saved;
    this.ambient = keep;
    return fresh;
  }

  detachMatch() {
    this._clearAmbient();
    for (const c of this.chars) if (c) { this.scene.remove(c.root); disposeTree(c.root); }
    this.chars = [];
    this.match = null;
    this.clearZones();
    this.landRing.visible = false;
    for (const t of this.trail) t.visible = false;
    if (this.reticle) this.reticle.visible = false;
    this.setTrail('#f4ff7a', 0);
    this.introPos = null;
  }

  clearZones() {
    for (const z of [...this.zones.children]) { this.zones.remove(z); disposeTree(z); }
  }

  addZone({ x, z, w, d, color = '#3dff9a', ring = false, r = 0.5, pulse = true }) {
    let mesh;
    if (ring) mesh = new THREE.Mesh(new THREE.RingGeometry(r * 0.75, r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
    else mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.006, z);
    mesh.userData.pulse = pulse;
    if (ring) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 2.2, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.set(0, 0, -1.1); beam.rotation.x = Math.PI / 2;
      mesh.add(beam);
    }
    this.zones.add(mesh);
    return mesh;
  }

  // ---------- Effects ----------

  effect(e) {
    if (!this.match) return;
    if (e.type === 'hit') {
      if (e.sig) {
        const col = { rocket: '#ff6a00', feather: '#7fd1ff', thunder: '#ffe14d', moonball: '#c77dff', banana: '#d8ff3a' }[e.sig] || '#ffffff';
        this.setTrail(col, 2.2);
        this.spawnBurst(e.x, e.y, e.z, col, 30, 4, 0.6);
        if (settings.shake) this.shake = 0.14;
      } else if (e.curve) this.setTrail('#9fe8ff', 1.2);
      this.spawnBurst(e.x, e.y, e.z, e.smash ? '#ffef5a' : '#ffffff', e.smash ? 18 : 8, e.smash ? 3.5 : 1.6, 0.35);
      if (e.smash && settings.shake) this.shake = 0.18;
    } else if (e.type === 'bounce') {
      this.spawnBurst(e.x, 0.02, e.z, '#e8eef5', 6, 0.9, 0.4, true);
    } else if (e.type === 'net') {
      this.spawnBurst(e.x, e.y, 0, '#ffffff', 10, 1.2, 0.4);
    } else if (e.type === 'point') {
      const big = Math.min(1, e.rallyShots / 12) + 0.4;
      this.venue?.crowd?.cheer(big);
    } else if (e.type === 'matchOver') {
      this.confetti();
      this.venue?.crowd?.cheer(2);
    }
  }

  setTrail(color, seconds) {
    this.trailT = seconds;
    for (const t of this.trail) t.material.color.set(color);
    this.ballMesh.material.emissive.set(seconds > 0 ? color : '#3a4400');
    this.ballMesh.material.emissiveIntensity = seconds > 0 ? 1.2 : 0.35;
  }

  /** Mouse position (client px) projected onto the court surface. */
  groundPoint(clientX, clientY) {
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const out = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, out) ? { x: out.x, z: out.z } : null;
  }

  setReticle(pt, color = '#d8ff3a') {
    if (!this.reticle) {
      const g = new THREE.Group();
      const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.26, 32), m);
      const h = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.035), m);
      const v = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.62), m);
      for (const o of [ring, h, v]) { o.rotation.x = -Math.PI / 2; g.add(o); }
      g.position.y = 0.012;
      g.scale.setScalar(1.8);
      this.scene.add(g);
      this.reticle = g; this.reticleMat = m;
    }
    this.reticle.visible = !!pt;
    if (pt) { this.reticle.position.x = pt.x; this.reticle.position.z = pt.z; this.reticleMat.color.set(color); this.reticle.rotation.y = this.time * 1.5; }
  }

  spawnBurst(x, y, z, color, n, speed, life, flat = false) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.particleTex, color, transparent: true, depthWrite: false }));
      const s = 0.05 + Math.random() * 0.07;
      m.scale.set(s, s, s);
      m.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const up = flat ? Math.random() * 0.4 : (Math.random() - 0.3) * 1.5;
      this.scene.add(m);
      this.particles.push({ m, v: new THREE.Vector3(Math.cos(a) * speed * Math.random(), up * speed, Math.sin(a) * speed * Math.random()), life, max: life, g: flat ? 0 : 4 });
    }
  }

  confetti() {
    const colors = ['#ff4f9a', '#ffd23f', '#2ec4b6', '#1d7cf2', '#3ddc84', '#ff8a00'];
    for (let i = 0; i < 260; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.05), new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide, transparent: true }));
      m.position.set((Math.random() - 0.5) * 12, 6 + Math.random() * 6, (Math.random() - 0.5) * 16);
      this.scene.add(m);
      this.particles.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 1.5, -1 - Math.random(), (Math.random() - 0.5) * 1.5), life: 6, max: 6, g: 0, spin: new THREE.Vector3(Math.random() * 6, Math.random() * 6, 0) });
    }
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.v.y -= p.g * dt;
      p.m.position.addScaledVector(p.v, dt);
      if (p.spin) { p.m.rotation.x += p.spin.x * dt; p.m.rotation.y += p.spin.y * dt; }
      p.m.material.opacity = Math.max(0, p.life / p.max);
      if (p.life <= 0 || p.m.position.y < -0.5) {
        this.scene.remove(p.m); p.m.material.dispose(); if (p.m.geometry && !p.m.isSprite) p.m.geometry.dispose();
        this.particles.splice(i, 1);
      }
    }
  }

  // ---------- Per-frame ----------

  screenPos(x, y, z) {
    tmpV.set(x, y, z).project(this.camera);
    return { x: (tmpV.x * 0.5 + 0.5) * window.innerWidth, y: (-tmpV.y * 0.5 + 0.5) * window.innerHeight, behind: tmpV.z > 1 };
  }

  update(dt, opts = {}) {
    this.time += dt;
    if (this.mode === 'off') return;           // static 2D screens (main menu): no 3D rendering
    if (this.mode === 'studio') { this._updateStudio(dt); return; }
    const m = this.match;
    this.venue?.update(dt);
    if (m) this._syncMatch(dt, opts);
    if (this.ambient?.length) this._updateAmbient(dt);
    this._updateParticles(dt);
    this._updateCamera(dt, opts);
    for (const z of this.zones.children) if (z.userData.pulse) z.material.opacity = 0.25 + Math.sin(this.time * 5) * 0.12 + (z.geometry.type === 'RingGeometry' ? 0.35 : 0);
    this.renderer.render(this.scene, this.camera);
  }

  _syncMatch(dt, opts = {}) {
    const m = this.match;
    const b = m.ball.p;
    // Ball
    this.ballMesh.position.set(b.x, b.y, b.z);
    this.ballMesh.rotation.x += dt * 12; this.ballMesh.rotation.y += dt * 7;
    this.ballBlob.position.set(b.x, 0.005, b.z);
    const bs = Math.max(0.25, 1 - b.y / 4);
    this.ballBlob.scale.set(bs, bs, bs);
    this.ballBlob.material.opacity = bs;
    const showBall = m.phase !== 'idle';
    this.ballMesh.visible = this.ballBlob.visible = showBall;
    // Trail at speed
    if (this.trailT > 0) { this.trailT -= dt; if (this.trailT <= 0) this.setTrail('#f4ff7a', 0); }
    const v = m.ball.v;
    const speed = Math.hypot(v.x, v.y, v.z);
    this.trailPts.unshift([b.x, b.y, b.z]);
    if (this.trailPts.length > 11) this.trailPts.pop();
    this.trail.forEach((t, i) => {
      const p = this.trailPts[i + 1];
      t.visible = !!p && (speed > 9 || this.trailT > 0) && m.phase === 'rally';
      if (p) t.position.set(p[0], p[1], p[2]);
    });

    // Landing indicator for balls coming at the local team
    const local = m.players[this.localIndex];
    let ringOn = false;
    if (settings.landingMarker && local && m.phase === 'rally' && m.lastHitTeam !== local.team && m.bounces === 0) {
      const land = predictLanding(m.ball, 4);
      if (!land.hitNet && Math.sign(land.z) === teamSign(local.team)) {
        ringOn = true;
        this.landRing.position.set(land.x, 0.01, land.z);
        const out = !inCourt(land.x, land.z, 0.03);
        this.landRing.material.color.set(out ? '#ff4d5a' : '#ffe14d');
        const s = 1 + Math.sin(this.time * 12) * 0.08;
        this.landRing.scale.set(s, s, s);
      }
    }
    this.landRing.visible = ringOn;

    // Kitchen warning: local player standing in the kitchen while the ball is in the air toward them
    if (this.venue && local) {
      const danger = m.phase === 'rally' && Math.abs(local.z) < COURT.kitchen && m.bounces === 0 && m.lastHitTeam !== local.team;
      const g = this.venue.kitchenGlow;
      g.position.z = teamSign(local.team) * COURT.kitchen / 2;
      g.material.opacity += ((danger ? 0.28 : 0) - g.material.opacity) * Math.min(1, dt * 10);
    }

    // Characters
    m.players.forEach((p, i) => {
      const c = this.chars[i];
      if (!c) return;
      if (c.machine) { c.machine.position.set(p.x, 0, p.z); c.machine.rotation.y = p.team === 0 ? Math.PI : 0; return; }
      const s = teamSign(p.team);
      // Face the net, turning toward the ball when it is on our side
      let fx = 0, fz = -s;
      if (b.z * s > -1) {
        const dx = b.x - p.x, dz = b.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        const w = 0.35;
        fx = fx * (1 - w) + (dx / d) * w; fz = fz * (1 - w) + (dz / d) * w;
        if (fz * -s < 0.2) fz = -s * 0.2;
      }
      const facing = Math.atan2(fx, fz);
      const rel = (b.x - p.x) * s;
      let prepKind = rel > -0.12 ? 'fh' : 'bh';
      if (p.queued?.type === 'drive' && b.y > 1.5 && b.z * s > 0) prepKind = 'smash';
      else if (p.queued?.type === 'dink') prepKind = rel > -0.12 ? 'dinkfh' : 'dinkbh';
      const incoming = m.lastHitTeam !== p.team && b.z * s > -2;
      const dist = Math.hypot(b.x - p.x, b.z - p.z);
      const prep = p.queued && incoming ? Math.min(1, (p.queued.charge ?? 1) * 1.2 + 0.25) * Math.min(1, 3.5 / Math.max(0.5, dist)) : 0;
      const info = m.pointInfo;
      let px = p.x, pz = p.z, pvx = p.vx, pvz = p.vz, face = facing, walkout = null, walkT = 0;
      const intro = opts.intro;
      if (intro) {
        // Player introductions: the featured player walks on from behind the baseline.
        face = Math.atan2(0, -s);
        if (intro.index === i) {
          const k = Math.min(1, intro.t / (intro.dur * 0.7));
          const back = 3.2 * (1 - k);
          pz = p.z + s * back; pvx = 0; pvz = k < 1 ? -s * 3.2 / (intro.dur * 0.7) : 0;
          walkout = p.personality?.walkout || 'strut'; walkT = intro.t;
          if (walkout === 'shadowbox' || k >= 1) pvz = k < 1 ? pvz * 0.4 : 0;
          this.introPos = { x: px, z: pz, s };
        } else { pvx = pvz = 0; }
      }
      c.update({
        x: px, z: pz, vx: pvx, vz: pvz, facing: face, walkout, walkT,
        celebration: p.personality?.celebration,
        anim: p.anim, queued: !!p.queued, prep, prepKind,
        serveCharge: p.serveCharge,
        holdingBall: (m.phase === 'serve' || m.phase === 'setup') && m.serverId === i,
        bigWin: m.winner !== null && m.winner === p.team,
        isScorer: info && info.winnerTeam === p.team && (info.lastHitter === i || m.mode === 'singles'),
      }, dt);
    });
    // Ball rests in the server's hand
    if ((m.phase === 'serve' || m.phase === 'setup') && this.chars[m.serverId] && !this.chars[m.serverId].machine) {
      const c = this.chars[m.serverId];
      const hand = c.handWorld('L', tmpV);
      const sv = m.players[m.serverId];
      if (sv.serveCharge >= 0) {
        // Ball tossed/dropped in front during the swing-up
        const t = Math.min(1, sv.serveCharge);
        this.ballMesh.position.set(hand.x, hand.y - t * 0.15, hand.z);
      } else this.ballMesh.position.copy(hand).y += 0.05;
      this.ballBlob.position.set(this.ballMesh.position.x, 0.005, this.ballMesh.position.z);
    }
  }

  _updateCamera(dt, opts) {
    const cam = this.camera;
    let pos, look;
    const m = this.match;
    if (opts.intro && this.introPos) {
      const ip = this.introPos;
      if (this._introIdx !== opts.intro.index) { this._introIdx = opts.intro.index; this.snapCamera = true; }
      const orbit = Math.sin(opts.intro.t * 0.4) * 0.8;
      pos = new THREE.Vector3(ip.x + 0.9 + orbit, 1.5, ip.z - ip.s * 3.4);
      look = new THREE.Vector3(ip.x + 0.25, 1.15, ip.z);
    } else if (this.mode === 'menu' || !m) {
      const a = this.time * 0.06;
      pos = new THREE.Vector3(Math.sin(a) * 8.5, 3.6 + Math.sin(this.time * 0.13) * 0.9, Math.cos(a) * 10.5);
      look = new THREE.Vector3(0, 0.6, 0);
    } else if (this.mode === 'replay' || (m.phase === 'over' && opts.celebrate)) {
      const wt = m.winner ?? 0;
      const ps = m.players.filter(p => p.team === wt);
      const cx = ps.reduce((s, p) => s + p.x, 0) / Math.max(1, ps.length);
      const cz = ps.reduce((s, p) => s + p.z, 0) / Math.max(1, ps.length);
      const a = this.time * 0.35;
      pos = new THREE.Vector3(cx + Math.sin(a) * 4.5, 2.2, cz + Math.cos(a) * 4.5);
      look = new THREE.Vector3(cx, 1.1, cz);
    } else {
      const s = this.persp;
      const local = m.players[this.localIndex] || m.players[0];
      const b = m.ball.p;
      const fx = local ? local.x * 0.5 + b.x * 0.5 : b.x;
      this.focusX += (fx - this.focusX) * Math.min(1, dt * 2.5);
      const mode = opts.cameraMode || settings.camera;
      if (mode === 'close' && local) {
        const d = settings.camDist || 1;
        pos = new THREE.Vector3(local.x * 0.75, 2.7 * d, local.z + s * 4.6 * d);
        look = new THREE.Vector3(local.x * 0.4 + b.x * 0.2, 0.8, local.z - s * 7.5);
      } else if (mode === 'high') {
        pos = new THREE.Vector3(this.focusX * 0.2, 14.5, s * (COURT.halfLength + 5.5));
        look = new THREE.Vector3(this.focusX * 0.1, 0, -s * 0.8);
      } else {
        // Broadcast camera: sits close behind your player and follows you up and down the court.
        const d = settings.camDist || 1;
        const lz = local ? Math.max(1.5, Math.abs(local.z)) : COURT.halfLength;
        pos = new THREE.Vector3(this.focusX * 0.45, 4.6 * d, s * (lz + 5.2 * d));
        look = new THREE.Vector3(this.focusX * 0.4, 0.4, s * (lz - 7.5));
      }
    }
    const k = this.snapCamera ? 1 : 1 - Math.exp(-dt * 4);
    this.snapCamera = false;
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    cam.position.copy(this.camPos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 0.6);
      cam.position.x += (Math.random() - 0.5) * this.shake;
      cam.position.y += (Math.random() - 0.5) * this.shake;
    }
    cam.lookAt(this.camLook);
  }

  // ---------- Customization studio ----------

  _buildStudio() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0d1424');
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 1.25, 5.2);
    const key = new THREE.DirectionalLight('#fff4e6', 2.6); key.position.set(3, 5, 4); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const rim = new THREE.DirectionalLight('#5fb4ff', 2.2); rim.position.set(-4, 3, -4);
    const fill = new THREE.HemisphereLight('#cfe6ff', '#1a2033', 0.9);
    scene.add(key, rim, fill);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), new THREE.MeshStandardMaterial({ color: '#1b2a44', roughness: 0.6, metalness: 0.2 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.62, 64), new THREE.MeshBasicMaterial({ color: '#3ddc84' }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002;
    scene.add(floor, ring);
    // Backdrop glow
    const bd = new THREE.Mesh(new THREE.PlaneGeometry(30, 14), new THREE.ShaderMaterial({
      uniforms: {}, depthWrite: false,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vU; void main(){ float d = distance(vU, vec2(0.5,0.42)); vec3 c = mix(vec3(0.12,0.3,0.55), vec3(0.03,0.05,0.1), smoothstep(0.0,0.5,d)); gl_FragColor = vec4(c,1.0); }',
    }));
    bd.position.set(0, 3, -6);
    scene.add(bd);
    // Arena-style stage: glossy court floor with lines, light beams and drifting sparks
    const fc = document.createElement('canvas'); fc.width = fc.height = 512;
    const g = fc.getContext('2d');
    const grd = g.createRadialGradient(256, 256, 20, 256, 256, 256);
    grd.addColorStop(0, '#24508f'); grd.addColorStop(0.55, '#14294a'); grd.addColorStop(1, '#070d18');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 3;
    g.strokeRect(150, 60, 212, 392); g.beginPath(); g.moveTo(150, 200); g.lineTo(362, 200); g.moveTo(256, 60); g.lineTo(256, 200); g.stroke();
    const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace;
    const stage = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.35, metalness: 0.3 }));
    stage.rotation.x = -Math.PI / 2; stage.position.y = -0.003; stage.receiveShadow = true;
    scene.add(stage);
    const beamM = new THREE.MeshBasicMaterial({ color: '#7fc4ff', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    for (const [x, z, r] of [[-2.6, -2.5, 0.25], [2.4, -3, -0.2], [0, -4, 0]]) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(1.4, 9, 24, 1, true), beamM);
      beam.position.set(x, 4.2, z); beam.rotation.z = r;
      scene.add(beam);
    }
    const sparkGeo = new THREE.BufferGeometry();
    const pts = new Float32Array(240 * 3);
    for (let i = 0; i < 240; i++) { pts[i * 3] = (Math.random() - 0.5) * 12; pts[i * 3 + 1] = Math.random() * 6; pts[i * 3 + 2] = -1 - Math.random() * 6; }
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: '#d8ff3a', size: 0.035, transparent: true, opacity: 0.7, depthWrite: false }));
    scene.add(sparks);
    this._sparks = sparks;
    this.studio = { scene, camera, char: null, rot: 0.4, zoom: 0, swingT: -1 };
  }

  showStudio(look, { showcase = false, personality = null } = {}) {
    this.mode = 'studio';
    const st = this.studio;
    st.showcase = showcase;
    st.lastLook = look;
    st.personality = personality;
    st.showT = 0;
    if (st.char) { st.scene.remove(st.char.root); disposeTree(st.char.root); }
    st.char = buildCharacter(look, { custom: true });
    st.scene.add(st.char.root);
    this.resize();
  }

  studioSwing() { this.studio.swingT = 0; this.studio.preview = null; }

  /** Preview a celebration, emote or walkout on the studio character. */
  studioPreview(kind, id) { this.studio.preview = { kind, id, t: 0 }; this.studio.swingT = -1; }

  _updateStudio(dt) {
    const st = this.studio;
    if (!st.char) return;
    if (this._sparks) { this._sparks.rotation.y = this.time * 0.03; this._sparks.position.y = Math.sin(this.time * 0.2) * 0.2; }
    st.char.root.rotation.y = st.rot;
    const anim = { swing: -1, kind: 'fh', celebrate: -1, sad: -1 };
    if (st.swingT >= 0) {
      st.swingT += dt;
      const kinds = ['fh', 'bh', 'smash'];
      const idx = Math.floor(st.swingT / 0.9);
      const t = st.swingT % 0.9;
      if (idx >= kinds.length) st.swingT = -1;
      else if (t < 0.25) { anim.prep = true; anim.kindPrep = kinds[idx]; anim.prepAmt = t / 0.25; }
      else { anim.swing = t - 0.25; anim.kind = kinds[idx]; }
    }
    // Main-menu showcase: the player idles and cycles through their personality moves.
    if (st.showcase && st.personality && !st.preview) {
      st.showT += dt;
      const P = st.personality;
      const seq = [['celebration', P.celebration], ['emote', P.emotes?.[0]], ['walkout', P.walkout], ['emote', P.emotes?.[1]], ['swing'], ['emote', P.emotes?.[2]]];
      const slot = Math.floor(st.showT / 4.5) % seq.length;
      const t = st.showT % 4.5;
      if (t > 1.2) {
        const [kind, id] = seq[slot];
        if (kind === 'swing') { if (st.swingT < 0 && t < 1.25) st.swingT = 0; }
        else if (id) { st.previewAuto = { kind, id, t: t - 1.2 }; }
      } else st.previewAuto = null;
      st.rot = 0.45 + Math.sin(this.time * 0.25) * 0.35;
    }
    const pv = st.preview || (st.showcase ? st.previewAuto : null);
    let walkout = null, walkT = 0, celebration = null, vz = 0;
    if (pv) {
      if (st.preview) pv.t += dt;
      if (pv.kind === 'celebration') { anim.celebrate = pv.t; celebration = pv.id; if (pv.t > 1.8) st.preview = null; }
      else if (pv.kind === 'emote') { anim.emote = pv.id; anim.emoteT = pv.t; if (pv.t > 2.2) st.preview = null; }
      else if (pv.kind === 'walkout') { walkout = pv.id; walkT = pv.t; vz = pv.id === 'shadowbox' ? 0 : 1.6; if (pv.t > 3) st.preview = null; }
    }
    const fwd = st.rot;
    st.char.update({ x: 0, z: 0, vx: Math.sin(fwd) * vz, vz: Math.cos(fwd) * vz, facing: st.rot, anim, queued: !!anim.prep, prep: anim.prepAmt || 0, prepKind: anim.kindPrep || 'fh', serveCharge: -1, walkout, walkT, celebration, isScorer: true }, dt);
    st.char.root.position.set(0, 0, 0);
    const z = st.zoom;
    const w = window.innerWidth, h = window.innerHeight;
    if (st.showcase) {
      // Character stands to the right of the menu
      if (w > 900) st.camera.setViewOffset(w, h, -w * 0.2, 0, w, h); else st.camera.setViewOffset(w, h, 0, -h * 0.05, w, h);
      st.camera.position.set(0, 1.15, 5.0);
      st.camera.lookAt(0, 0.98, 0);
    } else {
      // Keep the character centered in the stage area beside the options panel
      if (w > 900) st.camera.setViewOffset(w, h, Math.min(470, w * 0.36) / 2, 0, w, h); else st.camera.setViewOffset(w, h, 0, h * 0.25, w, h);
      st.camera.position.set(0, 1.0 + z * 0.48, 5.4 - z * 3.2);
      st.camera.lookAt(0, 0.95 + z * 0.5, 0);
    }
    this.renderer.render(st.scene, st.camera);
  }

  /** Render a head-and-shoulders portrait of a look to a data URL (used as the profile picture). */
  capturePortrait(look, size = 128) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1d3557');
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
    const c = buildCharacter(look, { shadows: false });
    c.update({ x: 0, z: 0, vx: 0, vz: 0, facing: 0.25, anim: { swing: -1, celebrate: -1, sad: -1 }, serveCharge: -1 }, 1);
    c.update({ x: 0, z: 0, vx: 0, vz: 0, facing: 0.25, anim: { swing: -1, celebrate: -1, sad: -1 }, serveCharge: -1 }, 1);
    scene.add(c.root);
    scene.add(new THREE.HemisphereLight('#ffffff', '#335', 1.4));
    const d = new THREE.DirectionalLight('#fff', 2); d.position.set(2, 3, 4); scene.add(d);
    c.root.updateMatrixWorld(true);
    const headPos = new THREE.Vector3(); c.headObj.getWorldPosition(headPos);
    cam.position.set(headPos.x + 0.2, headPos.y + 0.02, headPos.z + 0.9);
    cam.lookAt(headPos.x, headPos.y - 0.04, headPos.z);
    const rt = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.SRGBColorSpace });
    const prevTone = this.renderer.toneMapping;
    this.renderer.setRenderTarget(rt);
    this.renderer.render(scene, cam);
    const px = new Uint8Array(size * size * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    this.renderer.setRenderTarget(null);
    this.renderer.toneMapping = prevTone;
    rt.dispose(); disposeTree(c.root);
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    g.putImageData(img, 0, 0);
    return cv.toDataURL('image/jpeg', 0.85);
  }
}

function buildMachine() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.55), new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.5 }));
  body.position.y = 0.45; body.castShadow = true;
  const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.25, 0.35, 16, 1, true), new THREE.MeshStandardMaterial({ color: '#222', side: THREE.DoubleSide }));
  hopper.position.y = 0.88;
  const balls = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#e6f53a' }));
  balls.position.y = 0.8;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.35, 12), new THREE.MeshStandardMaterial({ color: '#333' }));
  tube.rotation.x = Math.PI / 2 - 0.3; tube.position.set(0, 0.6, 0.35);
  for (const sx of [-1, 1]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 14), new THREE.MeshStandardMaterial({ color: '#111' }));
    wheel.rotation.z = Math.PI / 2; wheel.position.set(sx * 0.3, 0.12, -0.15);
    g.add(wheel);
  }
  g.add(body, hopper, balls, tube);
  return g;
}

export function disposeTree(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) { if (m.map && !m.map.userData?.shared) m.map.dispose(); m.dispose(); }
    }
  });
}
