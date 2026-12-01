// Cosmetic catalog. Every item is visual only: all paddles and outfits play identically.
// `unlock` is either { level: n } or { trophy: 'tournamentId' } or absent (always available).

export const SKIN_TONES = ['#f6d7c3', '#eec1a0', '#e0a77f', '#c98b62', '#a86b45', '#8a5433', '#6b3f25', '#4a2a19'];

export const HAIR_COLORS = [
  { id: 'black', color: '#1b1714' },
  { id: 'darkbrown', color: '#3b2516' },
  { id: 'brown', color: '#6b4325' },
  { id: 'auburn', color: '#8e3b1f' },
  { id: 'blonde', color: '#d8b46a' },
  { id: 'platinum', color: '#ece3cf' },
  { id: 'gray', color: '#9a9a9a' },
  { id: 'pink', color: '#ff5fa8', unlock: { level: 3 } },
  { id: 'teal', color: '#1fc8c0', unlock: { level: 6 } },
  { id: 'violet', color: '#8a5cff', unlock: { level: 9 } },
];

export const MODELS = [
  { id: 'athlete', name: 'Athlete', scale: [1, 1, 1], shoulders: 1.0, hips: 1.0, height: 1.0 },
  { id: 'sprinter', name: 'Sprinter', scale: [0.92, 1.03, 0.92], shoulders: 0.92, hips: 0.95, height: 1.04 },
  { id: 'power', name: 'Powerhouse', scale: [1.12, 0.98, 1.1], shoulders: 1.15, hips: 1.05, height: 0.99 },
  { id: 'compact', name: 'Compact', scale: [1.02, 0.92, 1.02], shoulders: 1.0, hips: 1.02, height: 0.92 },
];

export const FRAMES = [
  { id: 'a', name: 'Frame A', shoulders: 1.06, hips: 0.95, chest: 0 },
  { id: 'b', name: 'Frame B', shoulders: 0.94, hips: 1.08, chest: 1 },
];

export const HAIRSTYLES = [
  { id: 'short', name: 'Short Crop' },
  { id: 'buzz', name: 'Buzz' },
  { id: 'ponytail', name: 'Ponytail' },
  { id: 'bun', name: 'Top Bun' },
  { id: 'curly', name: 'Curls' },
  { id: 'long', name: 'Long' },
  { id: 'afro', name: 'Afro' },
  { id: 'braids', name: 'Braids' },
  { id: 'bald', name: 'Bald' },
  { id: 'mohawk', name: 'Mohawk', unlock: { level: 4 } },
  { id: 'spiky', name: 'Spiky', unlock: { level: 8 } },
];

export const SHIRT_STYLES = [
  { id: 'tee', name: 'Tee' },
  { id: 'tank', name: 'Tank' },
  { id: 'polo', name: 'Polo' },
  { id: 'long', name: 'Long Sleeve', unlock: { level: 2 } },
];

export const BOTTOM_STYLES = [
  { id: 'shorts', name: 'Shorts' },
  { id: 'skirt', name: 'Skort' },
  { id: 'long', name: 'Long Shorts' },
];

export const OUTFIT_COLORS = [
  '#ffffff', '#111418', '#e63946', '#ff8a00', '#ffd23f', '#2ec4b6', '#1d7cf2', '#3a0ca3', '#ff4f9a', '#3ddc84', '#8d99ae', '#0b3d2e',
];

// Premium-looking colors earned through play.
export const SPECIAL_COLORS = [
  { id: 'gold', color: '#d4a628', name: 'Champion Gold', unlock: { trophy: 'world' } },
  { id: 'neon', color: '#c6ff00', name: 'Volt', unlock: { level: 5 } },
  { id: 'chrome', color: '#c0c8d2', name: 'Chrome', unlock: { trophy: 'national' } },
  { id: 'crimson', color: '#7a0019', name: 'Crimson', unlock: { trophy: 'regional' } },
  { id: 'sky', color: '#7fd1ff', name: 'Sky', unlock: { level: 7 } },
];

export const HEADWEAR = [
  { id: 'none', name: 'None' },
  { id: 'headband', name: 'Headband' },
  { id: 'cap', name: 'Cap' },
  { id: 'visor', name: 'Visor' },
  { id: 'bucket', name: 'Bucket Hat', unlock: { level: 3 } },
  { id: 'crown', name: 'Champion Crown', unlock: { trophy: 'world' } },
];

export const EYEWEAR = [
  { id: 'none', name: 'None' },
  { id: 'shades', name: 'Sunglasses' },
  { id: 'sport', name: 'Sport Shades', unlock: { level: 2 } },
  { id: 'goggles', name: 'Court Goggles', unlock: { level: 6 } },
];

export const PADDLE_PATTERNS = [
  { id: 'pro', name: 'Pro Carbon 3D' },
  { id: 'solid', name: 'Solid' },
  { id: 'stripes', name: 'Racing Stripes' },
  { id: 'split', name: 'Split' },
  { id: 'dots', name: 'Pickle Dots' },
  { id: 'carbon', name: 'Carbon Weave', unlock: { level: 2 } },
  { id: 'flames', name: 'Flames', unlock: { level: 5 } },
  { id: 'checker', name: 'Checker', unlock: { level: 7 } },
  { id: 'galaxy', name: 'Galaxy', unlock: { trophy: 'regional' } },
  { id: 'lightning', name: 'Lightning', unlock: { trophy: 'national' } },
  { id: 'gold', name: 'Gold Leaf', unlock: { trophy: 'world' } },
];

export const AVATAR_ICONS = ['🥒', '🏓', '🔥', '⚡', '🦊', '🐯', '🦈', '🐸', '👑', '🌵', '🍀', '🎯'];

// The default player, modeled on the reference photo: light-blue polo, navy shorts,
// white crew socks, black court shoes with green soles, short dark hair and stubble.
export const DEFAULT_LOOK = {
  model: 'athlete',
  frame: 'a',
  skin: 1,
  hair: 'short',
  hairColor: 'black',
  facialHair: 'stubble',
  shirt: 'polo',
  shirtColor: '#8cc8ea',
  accentColor: '#8cc8ea',
  bottom: 'long',
  bottomColor: '#1d2747',
  socks: 'crew',
  shoeColor: '#17191d',
  soleColor: '#3ddc84',
  headwear: 'none',
  headwearColor: '#ffffff',
  eyewear: 'none',
  wristbands: false,
  watch: true,
  paddlePattern: 'pro',
  paddleColor: '#1c1f24',
  paddleColor2: '#3ddc84',
  useCustomModel: false,
  modelYaw: 0,
};
export const LOOK_VERSION = 2;

export const TROPHY_NAMES = {
  local: 'Local Open',
  regional: 'Regional Classic',
  national: 'National Championship',
  world: 'World Tour Finals',
};

export function unlockLabel(unlock) {
  if (!unlock) return '';
  if (unlock.level) return `Reach level ${unlock.level}`;
  if (unlock.trophy) return `Win the ${TROPHY_NAMES[unlock.trophy]}`;
  return '';
}

export function isUnlocked(unlock, profile) {
  if (!unlock) return true;
  if (unlock.level) return profile.level >= unlock.level;
  if (unlock.trophy) return !!profile.trophies?.[unlock.trophy];
  return true;
}

// Random looks for AI players so every opponent looks different.
export function randomLook(rng = Math.random) {
  const pick = a => a[Math.floor(rng() * a.length)];
  const free = a => a.filter(i => !i.unlock);
  const c = OUTFIT_COLORS;
  return {
    model: pick(MODELS).id,
    frame: pick(FRAMES).id,
    skin: Math.floor(rng() * SKIN_TONES.length),
    hair: pick(free(HAIRSTYLES)).id,
    hairColor: pick(free(HAIR_COLORS)).id,
    shirt: pick(free(SHIRT_STYLES)).id,
    shirtColor: pick(c),
    accentColor: pick(c),
    bottom: pick(BOTTOM_STYLES).id,
    bottomColor: pick(['#111418', '#ffffff', '#8d99ae', '#0b3d2e', '#3a0ca3']),
    shoeColor: pick(['#ffffff', '#111418', '#e63946', '#1d7cf2']),
    headwear: pick(['none', 'none', 'headband', 'cap', 'visor']),
    headwearColor: pick(c),
    eyewear: pick(['none', 'none', 'none', 'shades']),
    wristbands: rng() < 0.3,
    watch: rng() < 0.3,
    facialHair: pick(['none', 'none', 'stubble', 'beard']),
    socks: pick(['crew', 'crew', 'ankle']),
    soleColor: pick(['#f4f4f4', '#3ddc84', '#ff4f5a', '#1d7cf2', '#f4f4f4']),
    paddlePattern: pick(['pro', 'pro', 'solid', 'stripes', 'split', 'dots']),
    paddleColor: pick(c),
    paddleColor2: pick(c),
  };
}

// ---------- Titles (earned through play) ----------
export const TITLES = [
  { id: 'rookie', name: 'Rookie', how: 'Always available', test: () => true },
  { id: 'warrior', name: 'Weekend Warrior', how: 'Play 5 matches', test: p => p.stats.matches >= 5 },
  { id: 'student', name: 'Student of the Game', how: 'Complete all 8 lessons', test: p => p.tutorial.completed.length >= 8 },
  { id: 'dinkmaster', name: 'Dink Master', how: 'Hit 150 dinks', test: p => p.stats.dinks >= 150 },
  { id: 'acemachine', name: 'Ace Machine', how: 'Serve 20 aces', test: p => p.stats.aces >= 20 },
  { id: 'smashartist', name: 'Smash Artist', how: 'Hit 50 smashes', test: p => p.stats.smashes >= 50 },
  { id: 'rallyking', name: 'Rally Royalty', how: 'Play a 25-shot rally', test: p => p.stats.longestRally >= 25 },
  { id: 'commander', name: 'Kitchen Commander', how: 'Reach level 5', test: p => p.level >= 5 },
  { id: 'onlinewarrior', name: 'Online Warrior', how: 'Win 5 online matches', test: p => (p.stats.byMode.online?.w || 0) >= 5 },
  { id: 'local', name: 'Local Legend', how: 'Win the Local Open', test: p => !!p.trophies.local },
  { id: 'regional', name: 'Regional Royalty', how: 'Win the Regional Classic', test: p => !!p.trophies.regional },
  { id: 'national', name: 'National Champion', how: 'Win the National Championship', test: p => !!p.trophies.national },
  { id: 'world', name: 'World Champion', how: 'Win the World Tour Finals', test: p => !!p.trophies.world },
];
export function titleName(id) { return (TITLES.find(t => t.id === id) || TITLES[0]).name; }
