// Import your own 3D player model (.glb / .gltf, e.g. exported from Tripo, Meshy or Blender).
// The model is normalized to player height, kept in IndexedDB so it survives reloads,
// and played with its own animation clips (idle/walk/run) when the file includes them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Sandboxed previews block fetch() of blob: URLs, which GLTFLoader's ImageBitmap path uses for
// embedded textures. Hiding createImageBitmap while the parser is created makes it use plain
// <img> loading instead, which works everywhere.
function parseWithImageTags(loader, buffer, onLoad, onError) {
  const saved = window.createImageBitmap;
  try { window.createImageBitmap = undefined; loader.parse(buffer, '', onLoad, onError); }
  finally { window.createImageBitmap = saved; }
}
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const TARGET_HEIGHT = 1.78;
let current = null;      // { scene, clips, info }
const listeners = new Set();

export function playerModel() { return current; }
export function onModelChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function notify() { listeners.forEach(fn => { try { fn(current); } catch (e) { console.error(e); } }); }

function parse(buffer) {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    parseWithImageTags(loader, buffer, resolve, err => {
      const msg = String(err?.message || err);
      if (/meshopt/i.test(msg)) reject(new Error('This model uses Meshopt compression. Re-export it without compression and try again.'));
      else if (/draco/i.test(msg)) reject(new Error('This model uses Draco compression. Re-export it from your 3D tool without Draco/compression and try again.'));
      else reject(new Error('Could not read that model: ' + msg));
    });
  });
}

function normalize(gltf) {
  const scene = gltf.scene || gltf.scenes?.[0];
  if (!scene) throw new Error('The file has no 3D scene in it.');
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  if (!isFinite(size.y) || size.y <= 0) throw new Error('The model appears to be empty.');
  // Lying down or Z-up exports: stand them up so height is the largest dimension along Y.
  const wrapper = new THREE.Group();
  wrapper.add(scene);
  if (size.z > size.y * 1.3 && size.z >= size.x) { scene.rotation.x = -Math.PI / 2; scene.updateMatrixWorld(true); }
  const b2 = new THREE.Box3().setFromObject(wrapper);
  const s2 = b2.getSize(new THREE.Vector3());
  const k = TARGET_HEIGHT / s2.y;
  wrapper.scale.setScalar(k);
  wrapper.updateMatrixWorld(true);
  const b3 = new THREE.Box3().setFromObject(wrapper);
  const c = b3.getCenter(new THREE.Vector3());
  wrapper.position.set(-c.x, -b3.min.y, -c.z);
  let meshes = 0, skinned = false, tris = 0;
  scene.traverse(o => {
    if (o.isMesh) {
      meshes++;
      o.castShadow = true;
      o.receiveShadow = false;
      if (o.isSkinnedMesh) skinned = true;
      const g = o.geometry;
      tris += g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
      o.frustumCulled = false;
    }
  });
  const holder = new THREE.Group();
  holder.add(wrapper);
  const clips = gltf.animations || [];
  return { scene: holder, clips, info: { meshes, skinned, tris: Math.round(tris), clips: clips.map(c2 => c2.name) } };
}

export async function loadModelFromBuffer(buffer, { persist = true } = {}) {
  const gltf = await parse(buffer);
  current = normalize(gltf);
  if (persist) current.saved = await saveBuffer(buffer);
  notify();
  return current;
}

export async function loadModelFromFile(file) {
  if (file.size > 80 * 1024 * 1024) throw new Error('That file is over 80 MB — try a lower texture resolution export.');
  if (!/\.(glb|gltf)$/i.test(file.name)) throw new Error('Please choose a .glb file (GLB is the single-file glTF format).');
  const buf = await file.arrayBuffer();
  return loadModelFromBuffer(buf);
}

export async function clearModel() {
  current = null;
  try { const db = await openDB(); await tx(db, 'readwrite', s => s.delete('player')); } catch { /* storage unavailable */ }
  notify();
}

export async function loadSavedModel() {
  try {
    const db = await openDB();
    const buf = await tx(db, 'readonly', s => s.get('player'));
    if (buf) { await loadModelFromBuffer(buf, { persist: false }); current.saved = true; notify(); }
  } catch (e) { console.warn('No saved model loaded:', e.message); }
}

/** A fresh, independently animatable copy of the model. */
export function cloneModel() {
  if (!current) return null;
  const obj = SkeletonUtils.clone(current.scene);
  let mixer = null, actions = {};
  if (current.clips.length) {
    mixer = new THREE.AnimationMixer(obj);
    const find = re => current.clips.find(c => re.test(c.name));
    const idle = find(/idle|stand|breath/i) || current.clips[0];
    const walk = find(/walk/i);
    const run = find(/run|jog|sprint/i) || walk;
    for (const [k, c] of Object.entries({ idle, walk, run })) if (c) { actions[k] = mixer.clipAction(c); actions[k].play(); actions[k].setEffectiveWeight(k === 'idle' ? 1 : 0); }
  }
  return {
    obj,
    update(dt, speed) {
      if (!mixer) return;
      const w = { idle: Math.max(0, 1 - speed / 1.5), walk: speed < 3 ? Math.min(1, speed / 1.5) : Math.max(0, 1 - (speed - 3)), run: Math.max(0, Math.min(1, (speed - 2) / 1.5)) };
      if (actions.walk === actions.run) w.walk = Math.min(1, speed / 1.5);
      for (const k of Object.keys(actions)) actions[k].setEffectiveWeight(w[k] ?? 0);
      mixer.update(dt);
    },
  };
}

// ---------- IndexedDB (may be unavailable in sandboxed previews) ----------
function openDB() {
  return new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open('dink-models', 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => req.result.createObjectStore('m');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction('m', mode);
    const r = fn(t.objectStore('m'));
    t.oncomplete = () => resolve(r?.result);
    t.onerror = () => reject(t.error);
  });
}
async function saveBuffer(buf) {
  try { const db = await openDB(); await tx(db, 'readwrite', s => s.put(buf, 'player')); return true; } catch { return false; }
}
