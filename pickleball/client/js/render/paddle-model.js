// The detailed 3D pickleball paddle (from the supplied racket model), shared by every player
// who picks the "Pro Carbon" paddle. Falls back to the built-in paddle until it has loaded.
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

let template = null;
const listeners = new Set();
export function paddleTemplate() { return template; }
export function onPaddleReady(fn) { listeners.add(fn); }

const GRIP_Y = -0.23; // where the hand holds the handle, in the model's own units (meters)

function prepare(gltf) {
  const scene = gltf.scene;
  scene.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    // Fully metallic materials render black without an environment map; keep a satin look instead.
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) { if (m && 'metalness' in m) { m.metalness = Math.min(m.metalness, 0.25); m.metalnessMap = null; m.needsUpdate = true; } }
  });
  const holder = new THREE.Group();
  scene.position.y = -GRIP_Y;      // grip at the origin, face extending up (+y) like the built-in paddle
  holder.add(scene);
  return holder;
}

export async function loadPaddleModel() {
  try {
    let buf;
    // eslint-disable-next-line no-undef
    if (typeof __PADDLE_B64__ !== 'undefined') {
      // eslint-disable-next-line no-undef
      const bin = atob(__PADDLE_B64__);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      buf = u8.buffer;
    } else {
      const r = await fetch('models/paddle.glb');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      buf = await r.arrayBuffer();
    }
    const gltf = await new Promise((res, rej) => parseWithImageTags(new GLTFLoader(), buf, res, rej));
    template = prepare(gltf);
    listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  } catch (e) {
    console.warn('3D paddle model unavailable, using the built-in paddle:', e.message);
  }
}
