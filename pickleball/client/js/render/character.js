// Procedural, fully customizable player characters with procedural animation.
import * as THREE from 'three';
import { MODELS, FRAMES, SKIN_TONES, HAIR_COLORS, SPECIAL_COLORS } from '../items.js';
import { playerModel, cloneModel } from './custom-model.js';
import { paddleTemplate } from './paddle-model.js';

const TAU = Math.PI * 2;
const paddleTexCache = new Map();

function resolveColor(c) {
  const sp = SPECIAL_COLORS.find(s => s.id === c);
  return sp ? sp.color : c;
}

export function paddleTexture(pattern, c1, c2) {
  const key = `${pattern}|${c1}|${c2}`;
  if (paddleTexCache.has(key)) return paddleTexCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 192;
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  g.fillStyle = c1; g.fillRect(0, 0, W, H);
  switch (pattern) {
    case 'stripes':
      g.fillStyle = c2;
      g.fillRect(W * 0.3, 0, W * 0.12, H); g.fillRect(W * 0.58, 0, W * 0.12, H);
      break;
    case 'split': g.fillStyle = c2; g.beginPath(); g.moveTo(0, H); g.lineTo(W, 0); g.lineTo(W, H); g.fill(); break;
    case 'dots':
      g.fillStyle = c2;
      for (let y = 10; y < H; y += 22) for (let x = 10 + ((y / 22) % 2) * 11; x < W; x += 22) { g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); }
      break;
    case 'carbon':
      g.fillStyle = '#1c1f24'; g.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8) { g.fillStyle = ((x + y) / 8) % 2 ? '#2a2e35' : '#14171b'; g.fillRect(x, y, 8, 8); }
      g.fillStyle = c1; g.fillRect(0, H * 0.78, W, H * 0.06);
      break;
    case 'flames': {
      const grd = g.createLinearGradient(0, H, 0, 0);
      grd.addColorStop(0, '#ffde3b'); grd.addColorStop(0.4, '#ff6a00'); grd.addColorStop(0.75, '#d6001c'); grd.addColorStop(1, c1);
      g.fillStyle = grd;
      g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 16) g.quadraticCurveTo(x + 8, H * (0.25 + Math.sin(x) * 0.15), x + 16, H * 0.55);
      g.lineTo(W, H); g.fill();
      break;
    }
    case 'checker':
      for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) if (((x + y) / 16) % 2) { g.fillStyle = c2; g.fillRect(x, y, 16, 16); }
      break;
    case 'galaxy': {
      const grd = g.createRadialGradient(W * 0.4, H * 0.4, 5, W / 2, H / 2, H * 0.7);
      grd.addColorStop(0, '#ff7ad9'); grd.addColorStop(0.35, '#5b2bd1'); grd.addColorStop(1, '#090320');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,255,255,${Math.random()})`; g.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5); }
      break;
    }
    case 'lightning':
      g.fillStyle = '#111827'; g.fillRect(0, 0, W, H);
      g.strokeStyle = c2; g.lineWidth = 9; g.lineJoin = 'miter';
      g.beginPath(); g.moveTo(W * 0.65, 0); g.lineTo(W * 0.3, H * 0.5); g.lineTo(W * 0.62, H * 0.48); g.lineTo(W * 0.32, H); g.stroke();
      break;
    case 'gold': {
      const grd = g.createLinearGradient(0, 0, W, H);
      grd.addColorStop(0, '#fff1b0'); grd.addColorStop(0.3, '#d4a628'); grd.addColorStop(0.6, '#8a6512'); grd.addColorStop(1, '#f2d16b');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      break;
    }
    default: break;
  }
  // Brand mark
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.font = 'bold 22px sans-serif'; g.textAlign = 'center';
  g.save(); g.translate(W / 2, H * 0.62); g.rotate(-Math.PI / 2); g.fillText('DINK', 0, 8); g.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  paddleTexCache.set(key, tex);
  return tex;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = 0;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

let paddleFaceGeo = null;
export function buildPaddle(look) {
  const g = new THREE.Group();
  if (look.paddlePattern === 'pro' && paddleTemplate()) {
    g.add(paddleTemplate().clone(true));
    return g;
  }
  if (!paddleFaceGeo) {
    paddleFaceGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.19, 0.27, 0.05), { depth: 0.013, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003, bevelSegments: 2, curveSegments: 6 });
    paddleFaceGeo.translate(0, 0, -0.0065);
    // Map UVs to the face bounds
    const pos = paddleFaceGeo.attributes.position, uv = paddleFaceGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 0.095) / 0.19, pos.getY(i) / 0.27);
  }
  const tex = paddleTexture(look.paddlePattern === 'pro' ? 'carbon' : look.paddlePattern, resolveColor(look.paddleColor), resolveColor(look.paddleColor2));
  const face = new THREE.Mesh(paddleFaceGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: look.paddlePattern === 'gold' ? 0.6 : 0.05 }));
  face.position.y = 0.12;
  face.castShadow = true;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.017, 0.13, 10), new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.9 }));
  handle.position.y = 0.06;
  handle.castShadow = true;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 10), new THREE.MeshStandardMaterial({ color: resolveColor(look.paddleColor2), roughness: 0.4 }));
  g.add(face, handle, cap);
  return g;
}

function mat(color, rough = 0.75, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
}

function capsule(r, len, m) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len), 6, 12), m);
  mesh.castShadow = true;
  return mesh;
}

// Smooth body part from a radius/height profile (y goes up).
function lathe(profile, segs = 18) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
  return new THREE.LatheGeometry(pts, segs);
}

// Tapered limb hanging down from its joint: radii listed from top to bottom.
function taper(len, radii, m, open = false) {
  const n = radii.length;
  const pts = [];
  if (!open) pts.push([0.0005, -len - radii[n - 1] * 0.6]);
  for (let i = n - 1; i >= 0; i--) pts.push([radii[i], -len * (i / (n - 1))]);
  if (!open) pts.push([0.0005, radii[0] * 0.5]);
  const mesh = new THREE.Mesh(lathe(pts, 16), m);
  if (open) mesh.material = m.clone(), mesh.material.side = THREE.DoubleSide;
  mesh.castShadow = true;
  return mesh;
}

function limb(parent, x, y, z) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  parent.add(pivot);
  return pivot;
}

function lerpAngle(a, b, t) {
  let d = ((b - a) % TAU + TAU + Math.PI) % TAU - Math.PI;
  return a + d * t;
}

/**
 * Build a character from a look. Returns an object with:
 *   root (THREE.Group), update(state, dt), paddleTip(): Vector3
 */
export function buildCharacter(look, { shadows = true, custom = false } = {}) {
  const model = MODELS.find(m => m.id === look.model) || MODELS[0];
  const frame = FRAMES.find(f => f.id === look.frame) || FRAMES[0];
  const H = model.height;
  const shoulderW = 0.2 * model.shoulders * frame.shoulders;
  const hipW = 0.095 * model.hips * frame.hips;
  const skinC = SKIN_TONES[look.skin] || SKIN_TONES[2];
  const hairC = (HAIR_COLORS.find(h => h.id === look.hairColor) || HAIR_COLORS[0]).color;

  const skin = mat(skinC, 0.62);
  const shirt = mat(resolveColor(look.shirtColor), 0.85);
  const accent = mat(resolveColor(look.accentColor), 0.75);
  const bottom = mat(resolveColor(look.bottomColor), 0.88);
  const shoe = mat(resolveColor(look.shoeColor), 0.55);
  const soleM = mat(resolveColor(look.soleColor || '#3ddc84'), 0.5);
  const sockM = mat('#f2f2f0', 0.9);
  const hairM = mat(hairC, 0.92);
  const dark = mat('#141414', 0.4);
  const white = mat('#f5f5f5', 0.4);
  const headwearM = look.headwear === 'crown' ? mat('#e2b33c', 0.25, { metalness: 0.8 }) : mat(resolveColor(look.headwearColor), 0.7);

  const root = new THREE.Group();
  const body = new THREE.Group();          // bobbing / jumping
  root.add(body);
  body.scale.set(model.scale[0], 1, model.scale[2]);
  const wScale = shoulderW / 0.2;

  const hips = limb(body, 0, 0.97 * H, 0);
  // Shorts waist / seat
  const seat = new THREE.Mesh(lathe([[0.148, 0.04], [0.152, 0], [0.158, -0.07], [0.15, -0.13]]), bottom);
  seat.scale.set(model.hips * frame.hips, 1, 0.74);
  hips.add(seat);

  // Torso: tapered from waist to broad shoulders
  const torso = limb(hips, 0, 0.04, 0);
  const shirtTop = look.shirt === 'tank' ? 0.4 : 0.47;
  const chestM = new THREE.Mesh(lathe([[0.152, -0.1], [0.148, -0.02], [0.142, 0.08], [0.152, 0.2], [0.17, 0.3], [0.172, 0.36], [0.155, 0.42], [0.11, 0.46], [0.055, shirtTop]].map(([r, y]) => [r, y * H])), shirt);
  chestM.scale.set(wScale, 1, 0.6 + frame.chest * 0.05);
  torso.add(chestM);
  if (look.shirt === 'polo') {
    // Folded collar, placket and buttons
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.016, 8, 18, Math.PI * 1.55), accent);
    collar.rotation.set(Math.PI / 2, 0, Math.PI * 0.72); collar.position.set(0, 0.455 * H, -0.004); collar.scale.set(1, 0.9, 1.6);
    torso.add(collar);
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.006), shirt);
    placket.position.set(0, 0.405 * H, 0.094); placket.rotation.x = -0.32;
    torso.add(placket);
    for (const y of [0.39, 0.415]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 6), white); b.position.set(0, y * H, 0.098 - (0.415 - y) * 0.3); torso.add(b); }
  } else if (look.shirt !== 'tank') {
    const neckband = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 6, 18), accent);
    neckband.rotation.x = Math.PI / 2; neckband.position.y = 0.455 * H; neckband.scale.set(1.05, 0.8, 1);
    torso.add(neckband);
  }

  // Neck and head
  const neck = limb(torso, 0, 0.44 * H, 0);
  const neckM = new THREE.Mesh(lathe([[0.052, 0.0], [0.047, 0.06], [0.049, 0.12]]), skin);
  neck.add(neckM);
  const head = limb(neck, 0, 0.19, 0.012);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.106, 24, 18), skin);
  skull.scale.set(0.92, 1.1, 1.02);
  head.add(skull);
  // Stubble is a subtle darkening of the jaw; a full beard gets its own layer.
  const jawMat = look.facialHair === 'stubble' ? mat(new THREE.Color(skinC).lerp(new THREE.Color(hairC), 0.3).getStyle(), 0.8) : skin;
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.078, 18, 12), jawMat);
  jaw.position.set(0, -0.058, 0.024); jaw.scale.set(1.0, 0.82, 1.0);
  head.add(jaw);
  if (look.facialHair === 'beard') {
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.0805, 18, 12, 0, TAU, Math.PI * 0.42, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: hairC, roughness: 1, transparent: true, opacity: 0.95 }));
    beard.position.copy(jaw.position); beard.scale.copy(jaw.scale);
    head.add(beard);
  }
  for (const sx of [-1, 1]) {
    const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), white);
    eyeW.position.set(sx * 0.036, 0.012, 0.092); eyeW.scale.set(1.2, 0.75, 0.6);
    head.add(eyeW);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 8, 8), mat('#3a2617', 0.3));
    iris.position.set(sx * 0.036, 0.012, 0.1);
    head.add(iris);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.007, 0.008), hairM);
    brow.position.set(sx * 0.037, 0.034, 0.098); brow.rotation.z = sx * -0.12;
    head.add(brow);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), skin);
    ear.scale.set(0.45, 1, 0.75); ear.position.set(sx * 0.1, 0, -0.005);
    head.add(ear);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.045, 8), skin);
  nose.position.set(0, -0.006, 0.108); nose.rotation.x = 0.35;
  head.add(nose);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.004), mat('#7a3f35', 0.6));
  mouth.position.set(0, -0.05, 0.096);
  head.add(mouth);
  // Hair is authored for a rounder head; fit it snugly to this skull.
  const hairGroup = new THREE.Group();
  hairGroup.scale.set(0.88, 0.95, 0.92);
  head.add(hairGroup);
  buildHair(hairGroup, look.hair, hairM, look.headwear !== 'none' && look.headwear !== 'headband');
  buildHeadwear(head, look.headwear, headwearM, hairM);
  buildEyewear(head, look.eyewear);

  // Arms: tapered upper arm and forearm, short polo sleeves
  const arms = {};
  for (const side of ['L', 'R']) {
    const sx = side === 'R' ? -1 : 1;
    const shoulder = limb(torso, sx * (shoulderW * 0.93 + 0.03), 0.405 * H, 0);
    const upperLen = 0.28 * H, foreLen = 0.255 * H;
    const delt = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 10), look.shirt === 'tank' ? skin : shirt);
    delt.scale.set(1, 0.9, 0.95); shoulder.add(delt);
    shoulder.add(taper(upperLen, [0.05, 0.054, 0.05, 0.043, 0.038], look.shirt === 'long' ? shirt : skin));
    if (look.shirt !== 'tank' && look.shirt !== 'long') {
      const sl = taper(upperLen * 0.5, [0.06, 0.063, 0.066], shirt, true);
      shoulder.add(sl);
    }
    const elbow = limb(shoulder, 0, -upperLen, 0);
    elbow.add(taper(foreLen, [0.04, 0.045, 0.041, 0.033, 0.028], look.shirt === 'long' ? shirt : skin));
    if (look.wristbands) { const wb = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 12), accent); wb.position.y = -foreLen + 0.04; elbow.add(wb); }
    if (look.watch && side === 'R') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.022, 14), dark); band.position.y = -foreLen + 0.035; elbow.add(band);
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 14), mat('#3a3f47', 0.2, { metalness: 0.7 }));
      face.rotation.z = Math.PI / 2; face.position.set(sx * -0.034, -foreLen + 0.035, 0); elbow.add(face);
    }
    const hand = limb(elbow, 0, -foreLen, 0);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), skin);
    palm.scale.set(0.8, 1.05, 0.55); palm.position.y = -0.03;
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.03, 4, 6), skin);
    thumb.position.set(sx * -0.03, -0.02, 0.018); thumb.rotation.z = sx * 0.6;
    hand.add(palm, thumb);
    arms[side] = { shoulder, elbow, hand };
  }
  // Paddle in the right hand, face pointing along the forearm
  const paddle = buildPaddle(look);
  paddle.rotation.x = Math.PI;      // handle in the hand, face extends past the fist
  paddle.position.y = -0.02;
  arms.R.hand.add(paddle);
  const paddleTipObj = new THREE.Object3D();
  paddleTipObj.position.set(0, 0.25, 0);
  paddle.add(paddleTipObj);

  // Legs: muscular thighs, calves, crew socks, court shoes with colored soles
  const legs = {};
  for (const side of ['L', 'R']) {
    const sx = side === 'R' ? -1 : 1;
    const hip = limb(hips, sx * hipW, -0.04, 0);
    const thighLen = 0.45 * H, shinLen = 0.45 * H;
    hip.add(taper(thighLen, [0.082, 0.083, 0.076, 0.064, 0.052, 0.047], skin));
    if (look.bottom !== 'skirt') {
      const len = look.bottom === 'long' ? thighLen * 0.8 : thighLen * 0.55;
      hip.add(taper(len, [0.098, 0.1, 0.101, 0.1], bottom, true));
    }
    const knee = limb(hip, 0, -thighLen, 0);
    knee.add(taper(shinLen, [0.048, 0.056, 0.059, 0.05, 0.039, 0.032, 0.03], skin));
    const sockLen = look.socks === 'ankle' ? 0.07 : 0.19;
    const sock = taper(sockLen, [0.042, 0.039, 0.035, 0.034], sockM, true);
    sock.position.y = -shinLen + sockLen;
    knee.add(sock);
    const ankle = limb(knee, 0, -shinLen, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.14, 6, 12), shoe);
    upper.rotation.x = Math.PI / 2; upper.position.set(0, -0.03, 0.05); upper.scale.set(1.15, 1.1, 0.82);
    const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.06), shoe);
    tongue.position.set(0, 0.005, 0.03); tongue.rotation.x = -0.4;
    const soleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.022, 0.265), soleM);
    soleMesh.position.set(0, -0.064, 0.047);
    const laces = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.06), white);
    laces.position.set(0, 0.004, 0.075); laces.rotation.x = -0.25;
    ankle.add(upper, tongue, soleMesh, laces);
    legs[side] = { hip, knee, ankle };
  }
  if (look.bottom === 'skirt') {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * model.hips, 0.22 * model.hips, 0.26, 18, 1, true), bottom);
    skirt.material.side = THREE.DoubleSide;
    skirt.position.y = -0.12;
    hips.add(skirt);
  }

  root.traverse(o => { if (o.isMesh) { o.castShadow = shadows; o.receiveShadow = false; } });

  // Imported 3D model: it replaces the built-in body; the built-in rig stays invisible and
  // still drives the paddle swing, jumps and turns. The model's own clips play if it has them.
  let customModel = null;
  if (custom && look.useCustomModel && playerModel()) {
    customModel = cloneModel();
    if (customModel) {
      const paddleMeshes = new Set();
      paddle.traverse(o => paddleMeshes.add(o));
      root.traverse(o => { if (o.isMesh && !paddleMeshes.has(o)) o.visible = false; });
      customModel.obj.rotation.y = ((look.modelYaw || 0) * Math.PI) / 180;
      body.add(customModel.obj);
      body.scale.set(1, 1, 1);
    }
  }

  // ---------- Animation ----------
  const joints = {
    torsoX: 0, torsoY: 0, torsoZ: 0, headX: 0,
    rShX: -0.5, rShZ: -0.25, rShY: 0, rElX: -1.2, rHandX: 0, rHandZ: 0,
    lShX: -0.4, lShZ: 0.2, lElX: -0.9,
    lHipX: 0, lHipZ: 0, lKnee: 0, rHipX: 0, rHipZ: 0, rKnee: 0, lAnk: 0, rAnk: 0,
  };
  const current = { ...joints };
  let phase = 0;
  let bodyY = 0;

  // Athletic ready position: wide base, knees bent, paddle up in front.
  const ready = () => ({
    torsoX: 0.3, torsoY: -0.08, torsoZ: 0, headX: -0.28,
    rShX: -0.8, rShZ: -0.32, rShY: 0, rElX: -1.05, rHandX: -0.55, rHandZ: 0.15,
    lShX: -0.7, lShZ: 0.3, lElX: -1.4,
    lHipX: -0.48, lHipZ: 0.2, lKnee: 0.82, rHipX: -0.48, rHipZ: -0.2, rKnee: 0.82, lAnk: -0.3, rAnk: -0.3,
  });

  function swingPose(kind, t, pre) {
    // t: -1 (full backswing) .. 0 (contact) .. 1 (finish)
    const p = {};
    const b = Math.max(0, -t), f = Math.max(0, t);
    if (kind === 'fh' || kind === 'dinkfh') {
      const k = kind === 'dinkfh' ? 0.45 : 1;
      p.torsoY = (-0.75 * b + 0.85 * f) * k;
      p.rShX = -0.25 + (0.7 * b - 1.2 * f) * k;
      p.rShZ = -0.95 * (1 - f * 0.7) * (kind === 'dinkfh' ? 0.6 : 1);
      p.rShY = 0;
      p.rElX = -0.35 - f * 0.9 * k;
      p.rHandX = -0.6 + b * 0.3;
      p.lShX = -0.9 - b * 0.3; p.lShZ = 0.4;
      if (kind === 'dinkfh') { p.rShX -= 0.35; p.torsoX = 0.35; p.lKnee = 0.9; p.rKnee = 0.9; p.lHipX = -0.6; p.rHipX = -0.6; }
    } else if (kind === 'bh' || kind === 'dinkbh') {
      const k = kind === 'dinkbh' ? 0.45 : 1;
      p.torsoY = (0.85 * b - 0.6 * f) * k;
      p.rShX = -0.8 - f * 0.4 * k;
      p.rShZ = (0.85 * b + 0.2 - 1.1 * f) * (kind === 'dinkbh' ? 0.6 : 1);
      p.rElX = -0.6 - b * 0.6;
      p.rHandX = -0.8; p.rHandZ = 0.3;
      p.lShX = -0.4; p.lShZ = 0.2 + b * 0.3;
      if (kind === 'dinkbh') { p.torsoX = 0.35; p.lKnee = 0.9; p.rKnee = 0.9; p.lHipX = -0.6; p.rHipX = -0.6; }
    } else if (kind === 'smash') {
      p.torsoY = -0.5 * b + 0.5 * f;
      p.torsoX = -0.2 * b + 0.45 * f;
      p.rShX = 2.7 + (1 - b) * 0.9 + f * 1.4;
      p.rShZ = -0.25;
      p.rElX = -1.6 * b - 0.1;
      p.rHandX = -0.2;
      p.lShX = 3.0 - f * 2.0; p.lShZ = 0.2;
    } else if (kind === 'serve') {
      p.torsoY = -0.35 * b + 0.3 * f;
      p.torsoX = 0.25;
      p.rShX = 1.0 * b - 1.5 * f;
      p.rShZ = -0.35;
      p.rElX = -0.3 - f * 0.7;
      p.rHandX = -0.9;
      p.lShX = -1.0 + f * 0.4; p.lShZ = 0.3; p.lElX = -0.4;
    }
    return p;
  }

  function update(state, dt) {
    const target = ready();
    const speed = Math.hypot(state.vx, state.vz);
    root.position.set(state.x, 0, state.z);
    // Facing
    const yaw = state.facing ?? root.rotation.y;
    root.rotation.y = lerpAngle(root.rotation.y, yaw, 1 - Math.exp(-dt * 10));
    const fwdX = Math.sin(root.rotation.y), fwdZ = Math.cos(root.rotation.y);
    const vF = (state.vx * fwdX + state.vz * fwdZ) * (state.walkout === 'moonwalk' ? -1 : 1);
    const vS = state.vx * fwdZ - state.vz * fwdX;   // + = toward character's left
    const amp = Math.min(1, speed / 3.5);
    phase += dt * (4 + speed * 2.4) * (speed > 0.15 ? 1 : 0);
    const sP = Math.sin(phase), cP = Math.cos(phase);
    if (speed > 0.15) {
      const fA = Math.min(1, Math.abs(vF) / 3.5) * Math.sign(vF || 1);
      const sA = Math.min(1, Math.abs(vS) / 3.5) * Math.sign(vS || 1);
      target.lHipX += -sP * 0.75 * fA;
      target.rHipX += sP * 0.75 * fA;
      target.lKnee += Math.max(0, -cP) * 0.9 * amp;
      target.rKnee += Math.max(0, cP) * 0.9 * amp;
      target.lHipZ += Math.max(0, sP) * 0.35 * sA;
      target.rHipZ += Math.max(0, -sP) * 0.35 * sA;
      target.lShX += sP * 0.5 * Math.abs(fA);
      target.torsoX += 0.12 * amp;
    }
    let jump = 0;
    const a = state.anim || {};
    if (state.serveCharge >= 0) Object.assign(target, swingPose('serve', -Math.min(1, state.serveCharge + 0.3)));
    else if (a.swing >= 0) {
      const t = Math.min(1, a.swing / 0.32);
      Object.assign(target, swingPose(a.kind, t));
      if (a.kind === 'smash') jump = Math.max(0, Math.sin(Math.min(1, a.swing / 0.5) * Math.PI)) * 0.18;
    } else if (state.queued && state.prep) {
      Object.assign(target, swingPose(state.prepKind, -Math.min(1, state.prep)));
    } else if (state.holdingBall) {
      target.lShX = -0.9; target.lElX = -0.5; target.lShZ = 0.15;
    }
    let fx = {};
    const celebrating = a.celebrate >= 0 && (state.bigWin ? a.celebrate < 4.5 : (state.isScorer && a.celebrate < 1.8));
    if (celebrating && a.swing < 0) {
      if (state.bigWin && a.celebrate > 2.0) fx = gesture('jumpjoy', a.celebrate, target);
      else fx = gesture(state.celebration || 'fistpump', a.celebrate, target);
    } else if (a.emote && a.emoteT >= 0 && a.swing < 0 && state.serveCharge < 0) {
      fx = gesture('emote_' + a.emote, a.emoteT, target);
    } else if (state.walkout) {
      fx = gesture('walk_' + state.walkout, state.walkT || 0, target);
    } else if (a.sad >= 0 && a.sad < 1.3 && !state.queued) {
      target.torsoX = 0.45; target.headX = 0.45; target.rShX = -0.1; target.lShX = -0.05; target.rElX = -0.3;
    }
    if (fx.jump) jump = Math.max(jump, fx.jump);
    const k = 1 - Math.exp(-dt * (a.swing >= 0 ? 26 : 14));
    for (const key of Object.keys(target)) current[key] = lerpAngle(current[key], target[key], k);

    torso.rotation.set(current.torsoX, current.torsoY, current.torsoZ);
    head.rotation.x = current.headX;
    arms.R.shoulder.rotation.set(current.rShX, current.rShY, current.rShZ, 'XZY');
    arms.R.elbow.rotation.x = current.rElX;
    arms.R.hand.rotation.set(current.rHandX, fx.handSpin || 0, current.rHandZ);
    hips.rotation.x = fx.flip || 0;
    body.rotation.y = (fx.spin || 0) + (customModel ? current.torsoY * 0.6 : 0);
    if (customModel) body.rotation.x = (current.torsoX - 0.18) * 0.5;
    arms.L.shoulder.rotation.set(current.lShX, 0, current.lShZ, 'XZY');
    arms.L.elbow.rotation.x = current.lElX;
    legs.L.hip.rotation.set(current.lHipX, 0, current.lHipZ);
    legs.R.hip.rotation.set(current.rHipX, 0, current.rHipZ);
    legs.L.knee.rotation.x = current.lKnee;
    legs.R.knee.rotation.x = current.rKnee;
    legs.L.ankle.rotation.x = current.lAnk - current.lHipX * 0.3;
    legs.R.ankle.rotation.x = current.rAnk - current.rHipX * 0.3;
    // Crouch follows knee bend so feet stay near the floor.
    if (customModel) customModel.update(dt, speed);
    // Keep the lower foot on the floor: how much the bent legs shorten the hip height.
    const legH = (hx, hz, kn) => 0.45 * H * (Math.cos(hx) + Math.cos(hx + kn)) * Math.cos(hz);
    const crouch = 0.9 * H - Math.max(legH(current.lHipX, current.lHipZ, current.lKnee), legH(current.rHipX, current.rHipZ, current.rKnee));
    bodyY += ((jump + Math.abs(sP) * 0.03 * amp - (customModel ? 0 : crouch)) - bodyY) * Math.min(1, dt * 20);
    body.position.y = bodyY;
  }

  const tipWorld = new THREE.Vector3();
  return {
    root,
    update,
    paddleTip() { paddleTipObj.getWorldPosition(tipWorld); return tipWorld; },
    handWorld(side = 'L', out = new THREE.Vector3()) { arms[side].hand.getWorldPosition(out); return out; },
    headObj: head,
    dispose() { root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } }); },
  };
}

// ---------- Personality gestures: celebrations, emotes and walkouts ----------
// Each writes joint targets for time t (seconds) and may return extras: jump, flip, spin, handSpin.
function gesture(id, t, p) {
  const S = Math.sin, A = Math.abs;
  const ease = x => Math.min(1, x);
  switch (id) {
    case 'fistpump': {
      const k = S(ease(t / 0.9) * Math.PI);
      p.lShX = -0.6 - 1.8 * k; p.lElX = -1.9 * k; p.lShZ = 0.4; p.torsoX = 0.1 - 0.25 * k;
      return { jump: k * 0.12 };
    }
    case 'paddlespin':
      p.rShX = -1.5; p.rShZ = -0.3; p.rElX = -0.5; p.lShX = -0.4; p.headX = -0.1;
      return { handSpin: t * 16 };
    case 'flex':
      p.rShX = -1.7; p.lShX = -1.7; p.rShZ = -0.7; p.lShZ = 0.7; p.rElX = -2.1; p.lElX = -2.1; p.torsoX = -0.1; p.headX = -0.2;
      return { jump: 0 };
    case 'bow':
      p.torsoX = 1.0 * ease(t / 0.6); p.headX = 0.3; p.rShX = -0.5; p.rShZ = 0.5; p.rElX = -1.6; p.lShX = 0.6; p.lShZ = 0.2;
      return {};
    case 'shush':
      p.lShX = -1.9; p.lShZ = 0.15; p.lElX = -2.55; p.headX = -0.05; p.torsoX = 0.2; p.torsoY = S(t * 2) * 0.3;
      return {};
    case 'airguitar':
      p.torsoX = -0.25; p.lShX = -1.2; p.lShZ = 0.55; p.lElX = -0.5; p.rShX = -0.5; p.rShZ = 0.25; p.rElX = -1.6 + S(t * 24) * 0.3;
      p.lKnee = 0.9; p.rKnee = 0.9; p.headX = -0.35 + A(S(t * 6)) * 0.4;
      return { jump: A(S(t * 6)) * 0.04 };
    case 'dance': {
      const w = S(t * 8);
      p.torsoZ = w * 0.22; p.rShX = -1.5 + w * 1.1; p.lShX = -1.5 - w * 1.1; p.rElX = -0.8; p.lElX = -0.8;
      p.lHipZ = 0.1 + w * 0.15; p.rHipZ = -0.1 + w * 0.15;
      return { jump: A(w) * 0.07, spin: t > 0.8 ? (t - 0.8) * 4 : 0 };
    }
    case 'robot': {
      const st = Math.floor(t * 4) % 4;
      p.rShX = st % 2 ? -1.57 : -0.1; p.lShX = st % 2 ? -0.1 : -1.57; p.rElX = -1.57; p.lElX = -1.57;
      p.torsoY = [0.4, 0, -0.4, 0][st]; p.headX = [0, -0.3, 0, 0.2][st]; p.lKnee = 0.3; p.rKnee = 0.3;
      return {};
    }
    case 'backflip': {
      if (t < 0.3) { p.lKnee = 1.3; p.rKnee = 1.3; p.lHipX = -0.9; p.rHipX = -0.9; p.rShX = 0.8; p.lShX = 0.8; return {}; }
      const q = Math.min(1, (t - 0.3) / 0.75);
      if (q < 1) { p.lKnee = 1.6; p.rKnee = 1.6; p.lHipX = -1.4; p.rHipX = -1.4; p.rShX = -2.6; p.lShX = -2.6; return { jump: S(q * Math.PI) * 1.15 + 0.3 * (1 - q), flip: -q * Math.PI * 2 }; }
      p.rShX = -2.9; p.lShX = -2.9; p.rShZ = -0.3; p.lShZ = 0.3;
      return {};
    }
    case 'jumpjoy':
      p.rShX = -3.0; p.lShX = -3.0; p.rShZ = -0.35; p.lShZ = 0.35; p.rElX = -0.2; p.lElX = -0.2; p.headX = -0.3;
      return { jump: A(S(t * 6)) * 0.35 };
    // Emotes
    case 'emote_wave': p.rShX = -2.7; p.rShZ = -0.5 + S(t * 10) * 0.4; p.rElX = -0.4; return {};
    case 'emote_thumbs': p.lShX = -1.3; p.lShZ = 0.15; p.lElX = -1.3; p.headX = -0.15 + A(S(t * 5)) * 0.2; return {};
    case 'emote_comeon': {
      const e = -0.3 - A(S(t * 7)) * 1.4;
      p.lShX = -1.2; p.rShX = -1.2; p.lElX = e; p.rElX = e; p.torsoX = 0.25; p.headX = -0.2;
      return {};
    }
    case 'emote_facepalm': p.lShX = -2.0; p.lShZ = 0.1; p.lElX = -2.6; p.headX = 0.45; p.torsoX = 0.3; return {};
    case 'emote_clap': {
      const c = A(S(t * 12));
      p.lShX = -1.3; p.rShX = -1.3; p.lShZ = 0.3 - c * 0.55; p.rShZ = -0.3 + c * 0.55; p.lElX = -0.7; p.rElX = -0.7;
      return {};
    }
    case 'emote_point': p.lShX = -1.65; p.lShZ = 0.1; p.lElX = -0.05; p.headX = -0.15; p.torsoY = 0.2; return {};
    case 'emote_shrug': p.rShZ = -0.55; p.lShZ = 0.55; p.rShX = -0.6; p.lShX = -0.6; p.rElX = -1.6; p.lElX = -1.6; p.headX = 0.2; p.torsoZ = 0.1; return { jump: 0.03 };
    case 'emote_salute': p.rShX = -2.0; p.rShZ = -1.0; p.rElX = -2.3; p.headX = -0.1; p.torsoX = -0.05; return {};
    // Walkouts (played while walking on during the player introduction)
    case 'walk_strut': p.torsoY = S(t * 5) * 0.22; p.headX = -0.25; p.torsoX = -0.05; return {};
    case 'walk_wave': p.lShX = -2.8; p.lShZ = 0.4 + S(t * 9) * 0.35; p.lElX = -0.4; p.headX = -0.15; return {};
    case 'walk_twirl': p.rShX = -1.2; p.rElX = -0.8; p.rShZ = -0.4; return { handSpin: t * 14 };
    case 'walk_hype': p.rShX = -2.6 + S(t * 7) * 0.5; p.lShX = -2.6 - S(t * 7) * 0.5; p.rShZ = -0.4; p.lShZ = 0.4; p.headX = -0.3; return { jump: A(S(t * 7)) * 0.05 };
    case 'walk_shadowbox': {
      const l = Math.max(0, S(t * 9)), r = Math.max(0, -S(t * 9));
      p.lShX = -1.5; p.rShX = -1.5; p.lElX = -2.2 + l * 2.1; p.rElX = -2.2 + r * 2.1; p.torsoY = (l - r) * 0.35; p.lKnee = 0.7; p.rKnee = 0.7;
      return { jump: A(S(t * 4.5)) * 0.05 };
    }
    case 'walk_moonwalk': p.torsoX = -0.15; p.headX = -0.1; p.rShX = -0.3; p.lShX = 0.2; p.lShZ = 0.3; return {};
    default: return {};
  }
}

function buildHair(head, style, m, underHat) {
  const add = (geo, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.rotation.set(rx, 0, rz);
    mesh.castShadow = true;
    head.add(mesh);
    return mesh;
  };
  const cap = (r = 0.118, cover = 0.52) => add(new THREE.SphereGeometry(r, 20, 12, 0, TAU, 0, Math.PI * cover), 0, 0.012, -0.008, 0.98, 1.08, 1.03, -0.25);
  switch (style) {
    case 'bald': break;
    case 'buzz': cap(0.115, 0.5); break;
    case 'short': {
      const c = cap(0.124, 0.5); c.rotation.x = -0.22;
      if (!underHat) add(new THREE.SphereGeometry(0.11, 18, 10, 0, TAU, 0, Math.PI * 0.3), 0, 0.03, 0.01, 1.02, 1.1, 1.05);
      break;
    }
    case 'ponytail':
      cap(0.12, 0.55);
      add(new THREE.CapsuleGeometry(0.035, 0.16, 4, 8), 0, -0.03, -0.14, 1, 1, 1, 0.5);
      break;
    case 'bun':
      cap(0.12, 0.55);
      if (!underHat) add(new THREE.SphereGeometry(0.055, 12, 10), 0, 0.11, -0.07);
      else add(new THREE.SphereGeometry(0.05, 12, 10), 0, 0.0, -0.13);
      break;
    case 'curly':
      cap(0.12, 0.5);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU, r = 0.1;
        add(new THREE.SphereGeometry(0.038, 8, 6), Math.cos(a) * r, 0.06 + Math.sin(i * 2.3) * 0.02, Math.sin(a) * r - 0.01);
      }
      if (!underHat) add(new THREE.SphereGeometry(0.075, 10, 8), 0, 0.11, 0);
      break;
    case 'long':
      cap(0.122, 0.56);
      add(new THREE.BoxGeometry(0.22, 0.26, 0.06), 0, -0.07, -0.085);
      add(new THREE.BoxGeometry(0.04, 0.2, 0.08), 0.1, -0.06, -0.02);
      add(new THREE.BoxGeometry(0.04, 0.2, 0.08), -0.1, -0.06, -0.02);
      break;
    case 'afro': add(new THREE.SphereGeometry(underHat ? 0.14 : 0.175, 18, 14), 0, underHat ? 0.0 : 0.06, -0.02, 1, 0.92, 1); break;
    case 'braids':
      cap(0.12, 0.54);
      for (const sx of [-0.06, 0.06]) add(new THREE.CapsuleGeometry(0.022, 0.24, 4, 6), sx, -0.12, -0.1, 1, 1, 1, 0.15);
      break;
    case 'mohawk':
      cap(0.114, 0.45);
      add(new THREE.BoxGeometry(0.035, 0.08, 0.22), 0, 0.12, -0.01);
      break;
    case 'spiky':
      cap(0.118, 0.5);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU;
        add(new THREE.ConeGeometry(0.03, 0.09, 6), Math.cos(a) * 0.06, 0.12, Math.sin(a) * 0.06, 1, 1, 1, Math.sin(a) * 0.5, -Math.cos(a) * 0.5);
      }
      break;
    default: cap();
  }
}

function buildHeadwear(head, kind, m, hairM) {
  const add = (mesh, x, y, z, rx = 0) => { mesh.position.set(x, y, z); mesh.rotation.x = rx; mesh.castShadow = true; head.add(mesh); return mesh; };
  switch (kind) {
    case 'headband': add(new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.016, 6, 24), m), 0, 0.045, 0, Math.PI / 2 - 0.15); break;
    case 'cap':
      add(new THREE.Mesh(new THREE.SphereGeometry(0.124, 20, 10, 0, TAU, 0, Math.PI * 0.5), m), 0, 0.03, -0.005, -0.12);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 16, 1, false, -Math.PI / 2, Math.PI), m), 0, 0.045, 0.1, 0.12);
      break;
    case 'visor':
      add(new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.014, 6, 24), m), 0, 0.05, 0, Math.PI / 2 - 0.1);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.01, 16, 1, false, -Math.PI / 2, Math.PI), m), 0, 0.055, 0.1, 0.1);
      break;
    case 'bucket':
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.125, 0.11, 18), m), 0, 0.09, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.01, 20), m), 0, 0.04, 0);
      break;
    case 'crown': {
      const ring = add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 16, 1, true), m), 0, 0.12, 0);
      ring.material.side = THREE.DoubleSide;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU;
        add(new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.06, 4), m), Math.cos(a) * 0.1, 0.17, Math.sin(a) * 0.1);
      }
      break;
    }
    default: break;
  }
}

function buildEyewear(head, kind) {
  if (kind === 'none') return;
  const lens = new THREE.MeshStandardMaterial({ color: kind === 'goggles' ? '#ff9a3c' : '#0b0f14', roughness: 0.08, metalness: 0.7 });
  const frameM = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.4 });
  if (kind === 'sport' || kind === 'goggles') {
    const g = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, kind === 'goggles' ? 0.055 : 0.04, 20, 1, true, -1.1, 2.2), lens);
    g.material.side = THREE.DoubleSide;
    g.position.set(0, 0.015, 0.005); g.rotation.y = 0;
    head.add(g);
    if (kind === 'goggles') {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.008, 4, 20), frameM);
      strap.rotation.x = Math.PI / 2; strap.position.y = 0.015; head.add(strap);
    }
  } else {
    for (const sx of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.008), lens);
      l.position.set(sx * 0.04, 0.015, 0.108); head.add(l);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.006), frameM);
    bridge.position.set(0, 0.022, 0.11); head.add(bridge);
  }
}
