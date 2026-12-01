// Profile, progression and settings, persisted in localStorage when available.
import { DEFAULT_PERSONALITY, cleanPersonality } from '/shared/personality.js';
import { LOOK_VERSION, DEFAULT_LOOK, HAIRSTYLES, HAIR_COLORS, SHIRT_STYLES, HEADWEAR, EYEWEAR, PADDLE_PATTERNS, SPECIAL_COLORS, isUnlocked } from './items.js';

const PROFILE_KEY = 'dink.profile.v1';
const SETTINGS_KEY = 'dink.settings.v1';

export const DEFAULT_BINDINGS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  drive: ['KeyJ', 'Space'],
  dink: ['KeyK'],
  lob: ['KeyL'],
  slice: ['ShiftLeft', 'ShiftRight'],
  curveLeft: ['KeyQ'],
  curveRight: ['KeyE'],
  signature: ['KeyF'],
  emote1: ['Digit1'], emote2: ['Digit2'], emote3: ['Digit3'], emote4: ['Digit4'],
  pause: ['Escape', 'KeyP'],
};

export const ACTION_LABELS = {
  up: 'Move toward net', down: 'Move back', left: 'Move left', right: 'Move right',
  drive: 'Drive / Smash / Serve', dink: 'Dink / Drop / Soft serve', lob: 'Lob', slice: 'Slice (hold)',
  curveLeft: 'Curve left (hold)', curveRight: 'Curve right (hold)', signature: 'Arm signature shot',
  emote1: 'Emote 1', emote2: 'Emote 2', emote3: 'Emote 3', emote4: 'Emote 4', pause: 'Pause',
};

const DEFAULT_SETTINGS = {
  quality: 'high',
  resScale: 1,
  landingMarker: true,
  shotAssist: false,
  camera: 'close',
  settingsVersion: 2,
  fov: 50,
  camDist: 1,
  shake: true,
  master: 0.8,
  music: 0.45,
  sfx: 0.9,
  crowd: 0.6,
  stickSens: 1,
  moveSens: 1,
  mouseShots: true,
  mouseAim: true,
  timingRing: true,
  intros: true,
  showHints: false,
  announcer: true,
  serverUrl: '',
  bindings: DEFAULT_BINDINGS,
};

function newProfile() {
  return {
    name: 'Rookie' + Math.floor(100 + Math.random() * 900),
    avatar: { type: 'icon', icon: '🥒', color: '#2ec4b6', portrait: null },
    look: { ...DEFAULT_LOOK },
    lookVersion: LOOK_VERSION,
    personality: { ...DEFAULT_PERSONALITY, emotes: [...DEFAULT_PERSONALITY.emotes] },
    xp: 0, level: 1, rating: 2.5,
    stats: {
      matches: 0, wins: 0, losses: 0, pointsWon: 0, pointsLost: 0,
      aces: 0, winners: 0, errors: 0, smashes: 0, dinks: 0, drives: 0, lobs: 0, volleys: 0,
      kitchenFaults: 0, longestRally: 0, shots: 0,
      byMode: { quick: { w: 0, l: 0 }, career: { w: 0, l: 0 }, online: { w: 0, l: 0 }, ranked: { w: 0, l: 0 } },
    },
    recent: [],
    trophies: {},
    career: { unlocked: ['local'], active: null, points: 0, titles: 0 },
    tutorial: { completed: [] },
    created: Date.now(),
  };
}

function safeGet(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

function deepMerge(base, extra) {
  if (!extra || typeof extra !== 'object') return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const k of Object.keys(extra)) {
    if (base && typeof base[k] === 'object' && base[k] !== null && !Array.isArray(base[k]) && typeof extra[k] === 'object' && extra[k] !== null && !Array.isArray(extra[k])) out[k] = deepMerge(base[k], extra[k]);
    else out[k] = extra[k];
  }
  return out;
}

const savedProfile = safeGet(PROFILE_KEY);
export const profile = deepMerge(newProfile(), savedProfile);
export const settings = deepMerge(DEFAULT_SETTINGS, safeGet(SETTINGS_KEY));
profile.personality = cleanPersonality(profile.personality);
// New default player model: move existing profiles onto it once, keeping nothing stale.
if (savedProfile && (savedProfile.lookVersion || 1) < LOOK_VERSION) { profile.look = { ...DEFAULT_LOOK }; profile.lookVersion = LOOK_VERSION; try { localStorage.setItem('dink.profile.v1', JSON.stringify(profile)); } catch { /* storage blocked */ } }
profile.look = { ...DEFAULT_LOOK, ...profile.look };
settings.bindings = { ...DEFAULT_BINDINGS, ...(settings.bindings || {}) };
// v2: the close camera is the new default and the in-match controls popup is retired.
if ((settings.settingsVersion || 1) < 2) { settings.camera = 'close'; settings.showHints = false; settings.settingsVersion = 2; saveSettings(); }

export function saveProfile() { safeSet(PROFILE_KEY, profile); }
export function saveSettings() { safeSet(SETTINGS_KEY, settings); }
export function resetProgress() {
  const keepName = profile.name, keepLook = profile.look, keepAvatar = profile.avatar, keepPers = profile.personality;
  Object.keys(profile).forEach(k => delete profile[k]);
  Object.assign(profile, newProfile(), { name: keepName, look: keepLook, avatar: keepAvatar, personality: keepPers });
  saveProfile();
}

// ---------- Progression ----------

export function xpToNext(level) { return 250 + level * 150; }

export function levelProgress() {
  return { level: profile.level, xp: profile.xp, need: xpToNext(profile.level) };
}

// Everything that a level-up or trophy can unlock, for the "new unlocks" list.
function allUnlockables() {
  const out = [];
  const add = (list, cat) => list.forEach(i => i.unlock && out.push({ cat, name: i.name || i.id, unlock: i.unlock }));
  add(HAIRSTYLES, 'Hairstyle');
  add(HAIR_COLORS.map(h => ({ ...h, name: h.id[0].toUpperCase() + h.id.slice(1) + ' hair' })), 'Hair color');
  add(SHIRT_STYLES, 'Shirt');
  add(HEADWEAR, 'Headwear');
  add(EYEWEAR, 'Eyewear');
  add(PADDLE_PATTERNS, 'Paddle');
  add(SPECIAL_COLORS, 'Color');
  return out;
}

export function addXP(amount) {
  const before = allUnlockables().filter(u => isUnlocked(u.unlock, profile)).map(u => u.cat + u.name);
  profile.xp += Math.round(amount);
  let levels = 0;
  while (profile.xp >= xpToNext(profile.level)) {
    profile.xp -= xpToNext(profile.level);
    profile.level++;
    levels++;
  }
  const unlocks = allUnlockables().filter(u => isUnlocked(u.unlock, profile) && !before.includes(u.cat + u.name));
  saveProfile();
  return { levels, unlocks };
}

export function awardTrophy(id) {
  const before = allUnlockables().filter(u => isUnlocked(u.unlock, profile)).map(u => u.cat + u.name);
  profile.trophies[id] = (profile.trophies[id] || 0) + 1;
  const unlocks = allUnlockables().filter(u => isUnlocked(u.unlock, profile) && !before.includes(u.cat + u.name));
  saveProfile();
  return unlocks;
}

const AI_RATING = { rookie: 2.5, amateur: 3.5, pro: 4.5, legend: 5.5 };

/** Record a finished match. playerStats is the local player's Match stats object. */
export function recordMatch({ mode, won, myScore, oppScore, playerStats, oppName, oppRating, longestRally, difficulty }) {
  const s = profile.stats;
  s.matches++;
  if (won) s.wins++; else s.losses++;
  const bucket = s.byMode[mode] || (s.byMode[mode] = { w: 0, l: 0 });
  if (won) bucket.w++; else bucket.l++;
  for (const k of ['aces', 'winners', 'errors', 'smashes', 'dinks', 'drives', 'lobs', 'volleys', 'kitchenFaults', 'shots', 'pointsWon', 'pointsLost']) {
    s[k] = (s[k] || 0) + (playerStats?.[k] || 0);
  }
  s.longestRally = Math.max(s.longestRally, longestRally || 0);
  // Rating: a simple Elo-style adjustment on a 2.0 - 8.0 scale.
  const opp = oppRating ?? AI_RATING[difficulty] ?? 3.5;
  const expected = 1 / (1 + Math.pow(10, (opp - profile.rating) / 1.2));
  const before = profile.rating;
  profile.rating = Math.max(2, Math.min(8, profile.rating + 0.22 * ((won ? 1 : 0) - expected)));
  profile.recent.unshift({ date: Date.now(), mode, opp: oppName, score: `${myScore}-${oppScore}`, won });
  profile.recent = profile.recent.slice(0, 15);
  saveProfile();
  return { ratingDelta: profile.rating - before };
}

export function matchXP({ won, pointsWon, difficulty, mode }) {
  const mult = { rookie: 0.8, amateur: 1, pro: 1.3, legend: 1.6 }[difficulty] || 1.2;
  let xp = 60 + pointsWon * 6 + (won ? 120 : 0);
  if (mode === 'online') xp *= 1.25;
  return Math.round(xp * mult);
}
