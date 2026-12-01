// Court, net and venue environments.
import * as THREE from 'three';
import { COURT, netHeightAt } from '/shared/constants.js';

export const VENUES = {
  park: { name: 'Sunnyside Park', time: 'Day', inner: '#2f6fb7', kitchen: '#3a82cc', surround: '#2f7d4f', sky: ['#5fa8ff', '#cfe8ff'], sun: '#fff4e0', sunPos: [8, 16, 6], sunI: 2.6, hemi: 0.75, fog: '#cfe8ff', crowd: 0.25 },
  city: { name: 'Downtown Rooftop', time: 'Sunset', inner: '#3a5f8f', kitchen: '#4a74a8', surround: '#a8483a', sky: ['#2d3a7a', '#ff9a5a'], sun: '#ffb070', sunPos: [-14, 6, -10], sunI: 2.4, hemi: 0.85, fog: '#d98a6a', crowd: 0.45 },
  arena: { name: 'Championship Arena', time: 'Night', inner: '#1f56a0', kitchen: '#2b6cbd', surround: '#16263a', sky: ['#05070f', '#162038'], sun: '#ffffff', sunPos: [3, 18, 4], sunI: 3.0, hemi: 0.9, fog: '#0b1222', crowd: 1 },
};

function noiseCanvas(w, h, base, amount = 12) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return cv;
}

function courtTexture(v, maxAniso) {
  const areaW = (COURT.halfWidth + 3.4) * 2, areaL = (COURT.halfLength + 4) * 2;
  const ppm = 96;
  const W = Math.round(areaW * ppm), H = Math.round(areaL * ppm);
  const cv = noiseCanvas(W, H, v.surround, 10);
  const g = cv.getContext('2d');
  const X = x => (x + areaW / 2) * ppm;
  const Z = z => (z + areaL / 2) * ppm;
  // Playing surface with grain
  const inner = noiseCanvas(Math.round(COURT.halfWidth * 2 * ppm), Math.round(COURT.halfLength * 2 * ppm), v.inner, 9);
  g.drawImage(inner, X(-COURT.halfWidth), Z(-COURT.halfLength));
  g.fillStyle = v.kitchen;
  g.globalAlpha = 0.9;
  g.fillRect(X(-COURT.halfWidth), Z(-COURT.kitchen), COURT.halfWidth * 2 * ppm, COURT.kitchen * 2 * ppm);
  g.globalAlpha = 1;
  // Lines (2 in wide, white)
  const lw = COURT.lineWidth * ppm;
  g.fillStyle = '#f7f7f2';
  const hline = z => g.fillRect(X(-COURT.halfWidth) - lw / 2, Z(z) - lw / 2, COURT.halfWidth * 2 * ppm + lw, lw);
  const vline = (x, z0, z1) => g.fillRect(X(x) - lw / 2, Z(z0), lw, (z1 - z0) * ppm);
  hline(-COURT.halfLength); hline(COURT.halfLength);
  hline(-COURT.kitchen); hline(COURT.kitchen);
  vline(-COURT.halfWidth, -COURT.halfLength, COURT.halfLength);
  vline(COURT.halfWidth, -COURT.halfLength, COURT.halfLength);
  vline(0, -COURT.halfLength, -COURT.kitchen);
  vline(0, COURT.kitchen, COURT.halfLength);
  // Logos behind each baseline
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.font = `900 ${Math.round(ppm * 1.1)}px "Arial Black", Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('DINK!', X(0), Z(COURT.halfLength + 2));
  g.save(); g.translate(X(0), Z(-COURT.halfLength - 2)); g.rotate(Math.PI); g.fillText('DINK!', 0, 0); g.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return { tex, areaW, areaL };
}

function netTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(20,20,22,0.95)';
  g.lineWidth = 5;
  g.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function fenceTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d');
  g.strokeStyle = 'rgba(40,48,44,0.95)';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function textBoard(text, bg, fg, w = 1024, h = 128) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  const grd = g.createLinearGradient(0, 0, w, 0);
  grd.addColorStop(0, bg[0]); grd.addColorStop(1, bg[1]);
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.font = `900 ${h * 0.55}px "Arial Black", Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function skyDome(top, bottom, stars) {
  const geo = new THREE.SphereGeometry(400, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) }, stars: { value: stars ? 1 : 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform float stars; varying vec3 vP;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      void main(){ float t = smoothstep(-0.05, 0.6, vP.y); vec3 c = mix(bottom, top, t);
        if (stars > 0.5) { vec3 q = floor(vP * 220.0); float s = step(0.996, h(q)) * smoothstep(0.1, 0.5, vP.y); c += vec3(s); }
        gl_FragColor = vec4(c, 1.0); }`,
  });
  return new THREE.Mesh(geo, m);
}

export function buildVenue(key, renderer, quality) {
  const v = VENUES[key] || VENUES.park;
  const group = new THREE.Group();
  const updaters = [];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  group.add(skyDome(v.sky[0], v.sky[1], key === 'arena'));

  // Lights
  const hemi = new THREE.HemisphereLight(0xdfefff, 0x334433, v.hemi);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(v.sun, v.sunI);
  sun.position.set(...v.sunPos);
  sun.castShadow = quality !== 'low';
  const sm = quality === 'ultra' ? 4096 : quality === 'high' ? 2048 : 1024;
  sun.shadow.mapSize.set(sm, sm);
  const sc = sun.shadow.camera;
  sc.left = -11; sc.right = 11; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 60;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  group.add(sun, sun.target);

  // Ground beyond the court
  const groundCol = key === 'park' ? '#4c8a3c' : key === 'city' ? '#6e6a66' : '#10161f';
  const gtex = new THREE.CanvasTexture(noiseCanvas(256, 256, groundCol, key === 'park' ? 30 : 14));
  gtex.wrapS = gtex.wrapT = THREE.RepeatWrapping; gtex.repeat.set(40, 40);
  gtex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ map: gtex, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.01;
  ground.receiveShadow = true;
  group.add(ground);

  // Court surface
  const { tex, areaW, areaL } = courtTexture(v, maxAniso);
  const court = new THREE.Mesh(new THREE.PlaneGeometry(areaW, areaL), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0 }));
  court.rotation.x = -Math.PI / 2;
  court.receiveShadow = true;
  group.add(court);

  // Kitchen highlight overlay (shown when the local player is in the kitchen during a volley)
  const kitchenGlow = new THREE.Mesh(new THREE.PlaneGeometry(COURT.halfWidth * 2, COURT.kitchen), new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0, depthWrite: false }));
  kitchenGlow.rotation.x = -Math.PI / 2; kitchenGlow.position.set(0, 0.004, COURT.kitchen / 2);
  group.add(kitchenGlow);

  // Net
  const netGroup = new THREE.Group();
  const postM = new THREE.MeshStandardMaterial({ color: '#2a2d33', roughness: 0.4, metalness: 0.6 });
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, COURT.netHeightPost + 0.04, 12), postM);
    post.position.set(sx * COURT.netPostX, (COURT.netHeightPost + 0.04) / 2, 0);
    post.castShadow = true;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.28), postM);
    foot.position.set(sx * (COURT.netPostX + 0.12), 0.02, 0);
    foot.castShadow = true;
    netGroup.add(post, foot);
  }
  const segs = 40;
  const netGeo = new THREE.PlaneGeometry(COURT.netPostX * 2, 1, segs, 1);
  const pos = netGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const top = pos.getY(i) > 0;
    pos.setY(i, top ? netHeightAt(x) - 0.03 : 0.05);
  }
  netGeo.computeVertexNormals();
  const nt = netTexture();
  nt.repeat.set(COURT.netPostX * 2 / 0.045, COURT.netHeightCenter / 0.045);
  const net = new THREE.Mesh(netGeo, new THREE.MeshStandardMaterial({ map: nt, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 1 }));
  net.castShadow = true;
  netGroup.add(net);
  // Tape along the sagging top
  const pts = [];
  for (let i = 0; i <= segs; i++) { const x = -COURT.netPostX + (i / segs) * COURT.netPostX * 2; pts.push(new THREE.Vector3(x, netHeightAt(x) - 0.012, 0)); }
  const tape = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.022, 6), new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.6 }));
  tape.castShadow = true;
  netGroup.add(tape);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, COURT.netHeightCenter, 0.012), new THREE.MeshStandardMaterial({ color: '#fafafa' }));
  strap.position.y = COURT.netHeightCenter / 2;
  netGroup.add(strap);
  group.add(netGroup);

  // The park has neighboring courts where other people are playing (see view.js ambient matches).
  const extraCourts = key === 'park' ? [-14.5, 14.5] : [];
  for (const ox of extraCourts) {
    const c2 = court.clone(); c2.position.x = ox; group.add(c2);
    const n2 = netGroup.clone(); n2.position.x = ox; group.add(n2);
  }

  const fx = COURT.halfWidth + 5, fz = COURT.halfLength + 9;

  if (key === 'park' || key === 'city') {
    // Chain-link fence
    const ft = fenceTexture();
    const fenceM = new THREE.MeshStandardMaterial({ map: ft, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8, metalness: 0.4 });
    const fh = key === 'park' ? 3 : 2.2;
    const sides = [[fx * 2, 0, fz, 0], [fx * 2, 0, -fz, 0], [fz * 2, fx, 0, Math.PI / 2], [fz * 2, -fx, 0, Math.PI / 2]];
    for (const [len, x, z, ry] of sides) {
      const t2 = ft.clone(); t2.needsUpdate = true; t2.repeat.set(len / 0.08, fh / 0.08);
      const m2 = fenceM.clone(); m2.map = t2;
      const f = new THREE.Mesh(new THREE.PlaneGeometry(len, fh), m2);
      f.position.set(x, fh / 2, z); f.rotation.y = ry;
      group.add(f);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8), postM);
      rail.rotation.z = Math.PI / 2; rail.rotation.y = ry; rail.position.set(x, fh, z);
      group.add(rail);
      const n = Math.round(len / 3);
      for (let i = 0; i <= n; i++) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, fh, 8), postM);
        const tt = -len / 2 + (i / n) * len;
        if (ry === 0) p.position.set(tt, fh / 2, z); else p.position.set(x, fh / 2, tt);
        p.castShadow = true;
        group.add(p);
      }
    }
  }

  if (key === 'park') {
    // Trees, benches and a few spectators
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.25, 2.4, 8);
    const leafGeo = new THREE.IcosahedronGeometry(1.8, 1);
    const trunkM = new THREE.MeshStandardMaterial({ color: '#5b3d24', roughness: 1 });
    const leafM = new THREE.MeshStandardMaterial({ color: '#2f6b2a', roughness: 1, flatShading: true });
    const n = 46;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkM, n);
    const leaves = new THREE.InstancedMesh(leafGeo, leafM, n);
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      // Ring of trees outside the three courts
      let x, z;
      do { const a = Math.random() * Math.PI * 2, r = 28 + Math.random() * 20; x = Math.cos(a) * r; z = Math.sin(a) * r * 0.9; } while (Math.abs(x) < 26 && Math.abs(z) < 19);
      const sc = 0.8 + Math.random() * 0.8;
      mtx.compose(p.set(x, 1.2 * sc, z), q.identity(), s.set(sc, sc, sc)); trunks.setMatrixAt(i, mtx);
      mtx.compose(p.set(x, 3.4 * sc, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6), s.set(sc * 1.1, sc * (1 + Math.random() * 0.4), sc * 1.1)); leaves.setMatrixAt(i, mtx);
      leaves.setColorAt(i, col.setHSL(0.27 + Math.random() * 0.07, 0.45, 0.25 + Math.random() * 0.12));
    }
    trunks.castShadow = leaves.castShadow = quality === 'ultra';
    group.add(trunks, leaves);
    const benchM = new THREE.MeshStandardMaterial({ color: '#8a5a32', roughness: 0.9 });
    for (const sz of [-1, 1]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.45), benchM);
      bench.position.set(fx + 1.4, 0.48, sz * 3.5); bench.rotation.y = Math.PI / 2; bench.castShadow = true;
      group.add(bench);
    }
  }

  if (key === 'city') {
    const winTex = (() => {
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
      const g = cv.getContext('2d'); g.fillStyle = '#1c2230'; g.fillRect(0, 0, 64, 128);
      for (let y = 4; y < 128; y += 10) for (let x = 4; x < 64; x += 10) { g.fillStyle = Math.random() < 0.45 ? '#ffd58a' : '#2a3245'; g.fillRect(x, y, 6, 6); }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r = 45 + Math.random() * 40;
      const h = 15 + Math.random() * 50, w = 8 + Math.random() * 10;
      const tx = winTex.clone(); tx.needsUpdate = true; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(w / 8, h / 16);
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshStandardMaterial({ map: tx, emissiveMap: tx, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.8 }));
      b.position.set(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r);
      group.add(b);
    }
    // Rooftop deck edge
    const deck = new THREE.Mesh(new THREE.BoxGeometry(fx * 2 + 6, 0.5, fz * 2 + 6), new THREE.MeshStandardMaterial({ color: '#4a4440', roughness: 1 }));
    deck.position.y = -0.26; deck.receiveShadow = true;
    group.add(deck);
  }

  let crowd = null;
  if (key === 'arena' || key === 'city') {
    crowd = buildStands(group, key === 'arena' ? 1 : 0.35, fx, fz, quality);
    updaters.push(dt => crowd.update(dt));
  }

  if (key === 'arena') {
    const boards = ['DINK! WORLD TOUR', 'KITCHEN RULES', 'PICKLE POWER', 'SMASH IT'];
    const sideLen = fz * 2 - 2;
    boards.forEach((txt, i) => {
      const t = textBoard(txt, i % 2 ? ['#0a3d91', '#1572ff'] : ['#d61f4a', '#ff7a2b'], '#ffffff');
      const len = i < 2 ? sideLen : fx * 2 - 2;
      t.wrapS = THREE.RepeatWrapping; t.repeat.set(Math.round(len / 7), 1);
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.1), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.7 }));
      if (i === 0) { b.position.set(-fx + 0.4, 0.45, 0); b.rotation.y = Math.PI / 2; }
      if (i === 1) { b.position.set(fx - 0.4, 0.45, 0); b.rotation.y = -Math.PI / 2; }
      if (i === 2) { b.position.set(0, 0.45, -fz + 0.4); }
      if (i === 3) { b.position.set(0, 0.45, fz - 0.4); b.rotation.y = Math.PI; }
      group.add(b);
      const tt = t; updaters.push(dt => { tt.offset.x -= dt * 0.04; });
    });
    // Floodlight rigs
    const lampM = new THREE.MeshBasicMaterial({ color: '#fffbe8' });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 22, 8), postM);
      pole.position.set(sx * (fx + 12), 11, sz * (fz + 8));
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(3, 1.4, 0.3), lampM);
      lamp.position.set(sx * (fx + 11.5), 22, sz * (fz + 7.5));
      lamp.lookAt(0, 0, 0);
      group.add(pole, lamp);
    }
    // Scoreboard cube over center court
    const sb = new THREE.Mesh(new THREE.BoxGeometry(5, 2.2, 5), new THREE.MeshStandardMaterial({ color: '#111', emissive: '#0b2a55', emissiveIntensity: 0.6 }));
    sb.position.set(0, 16, 0);
    group.add(sb);
  }

  return {
    group, venue: v, sun, kitchenGlow, crowd, extraCourts,
    update(dt) { for (const u of updaters) u(dt); },
  };
}

function buildStands(group, density, fx, fz, quality) {
  const standM = new THREE.MeshStandardMaterial({ color: '#2a3140', roughness: 0.9 });
  const rows = 9;
  const seats = [];
  const sides = [
    { axis: 'x', sign: -1, len: fz * 2 + 4 }, { axis: 'x', sign: 1, len: fz * 2 + 4 },
    { axis: 'z', sign: -1, len: fx * 2 + 4 }, { axis: 'z', sign: 1, len: fx * 2 + 4 },
  ];
  for (const s of sides) {
    for (let r = 0; r < rows; r++) {
      const d = (s.axis === 'x' ? fx : fz) + 1.2 + r * 0.9;
      const h = 0.5 + r * 0.55;
      const step = new THREE.Mesh(new THREE.BoxGeometry(s.axis === 'x' ? 0.9 : s.len, h, s.axis === 'x' ? s.len : 0.9), standM);
      if (s.axis === 'x') step.position.set(s.sign * d, h / 2, 0); else step.position.set(0, h / 2, s.sign * d);
      step.receiveShadow = true;
      group.add(step);
      const n = Math.floor(s.len / 0.62);
      for (let i = 0; i < n; i++) {
        if (Math.random() > density) continue;
        const t = -s.len / 2 + (i + 0.5) * (s.len / n);
        const x = s.axis === 'x' ? s.sign * d : t;
        const z = s.axis === 'x' ? t : s.sign * d;
        seats.push({ x, y: h, z, ph: Math.random() * 6 });
      }
    }
  }
  const N = seats.length;
  const bodyGeo = new THREE.CapsuleGeometry(0.2, 0.35, 3, 6);
  const headGeo = new THREE.SphereGeometry(0.13, 8, 6);
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), N);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), N);
  const c = new THREE.Color();
  const skins = ['#f1c9a5', '#d9a77c', '#b07a51', '#8a5a3a', '#5e3b24'];
  seats.forEach((s, i) => {
    bodies.setColorAt(i, c.setHSL(Math.random(), 0.6, 0.45 + Math.random() * 0.2));
    heads.setColorAt(i, c.set(skins[i % skins.length]));
  });
  group.add(bodies, heads);
  const m = new THREE.Matrix4();
  let excite = 0, t = 0;
  function update(dt) {
    t += dt;
    excite = Math.max(0, excite - dt * 0.6);
    for (let i = 0; i < N; i++) {
      const s = seats[i];
      const bob = Math.max(0, Math.sin(t * (6 + (i % 5)) + s.ph)) * 0.25 * excite + Math.sin(t * 1.3 + s.ph) * 0.015;
      m.makeTranslation(s.x, s.y + 0.4 + bob, s.z); bodies.setMatrixAt(i, m);
      m.makeTranslation(s.x, s.y + 0.85 + bob, s.z); heads.setMatrixAt(i, m);
    }
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { update, cheer(amount = 1) { excite = Math.min(1.5, excite + amount); } };
}
