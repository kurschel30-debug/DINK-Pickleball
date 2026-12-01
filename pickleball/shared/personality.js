// Player personality catalog: signature shots, celebrations, walkouts, emotes,
// nicknames and titles. Shared so the server can give CPU players identities too.

export const SIGNATURES = [
  { id: 'rocket', name: 'Rocket Drive', base: 'drive', desc: 'A flat, blistering drive with a fire trail.', color: '#ff6a00' },
  { id: 'feather', name: 'Feather Drop', base: 'dink', desc: 'A pinpoint drop that dies in the kitchen.', color: '#7fd1ff' },
  { id: 'thunder', name: 'Thunder Smash', base: 'drive', desc: 'An overhead put-away (a heavy drive on low balls).', color: '#ffe14d', unlock: { level: 3 } },
  { id: 'moonball', name: 'Moonball', base: 'lob', desc: 'A towering lob that lands on the baseline.', color: '#c77dff', unlock: { level: 5 } },
  { id: 'banana', name: 'Banana Drive', base: 'drive', desc: 'A drive that bends hard around your opponent.', color: '#d8ff3a', unlock: { level: 7 } },
];

export const CELEBRATIONS = [
  { id: 'fistpump', name: 'Fist Pump' },
  { id: 'paddlespin', name: 'Paddle Spin' },
  { id: 'flex', name: 'Double Flex' },
  { id: 'bow', name: 'Take a Bow' },
  { id: 'shush', name: 'Shush the Crowd' },
  { id: 'airguitar', name: 'Air Guitar', unlock: { level: 2 } },
  { id: 'dance', name: 'Victory Dance', unlock: { level: 4 } },
  { id: 'robot', name: 'The Robot', unlock: { level: 6 } },
  { id: 'backflip', name: 'Backflip', unlock: { level: 10 } },
];

export const WALKOUTS = [
  { id: 'strut', name: 'Confident Strut' },
  { id: 'wave', name: 'Fan Wave' },
  { id: 'twirl', name: 'Paddle Twirl' },
  { id: 'hype', name: 'Crowd Hype', unlock: { level: 2 } },
  { id: 'shadowbox', name: 'Shadow Boxing', unlock: { level: 5 } },
  { id: 'moonwalk', name: 'Moonwalk', unlock: { level: 8 } },
];

export const EMOTES = [
  { id: 'wave', name: 'Wave' },
  { id: 'thumbs', name: 'Thumbs Up' },
  { id: 'comeon', name: 'Come On!' },
  { id: 'facepalm', name: 'Facepalm' },
  { id: 'clap', name: 'Clap' },
  { id: 'point', name: 'Point' },
  { id: 'shrug', name: 'Shrug' },
  { id: 'salute', name: 'Salute' },
];

export const NICK_A = ['The', 'Captain', 'Big', 'Lil', 'Doctor', 'Sir', 'Lady', 'King', 'Queen', 'Professor'];
export const NICK_B = ['Kitchen', 'Dink', 'Spin', 'Volley', 'Pickle', 'Thunder', 'Velvet', 'Rocket', 'Baseline', 'Ice'];
export const NICK_C = ['Assassin', 'Machine', 'Wizard', 'Wall', 'Storm', 'Hammer', 'Ghost', 'Magician', 'Bandit', 'Boss'];
export const PRESET_NICKNAMES = ['The Kitchen Assassin', 'Dink Machine', 'Captain Volley', 'The Wall', 'Spin Doctor', 'Baseline Bandit', 'Ice Cold', 'Big Pickle', 'The Velvet Hammer', 'Thunder Paddle', 'Sir Dinks-a-Lot', 'The Magician'];

export const DEFAULT_PERSONALITY = {
  nickname: 'The Rookie',
  title: 'rookie',
  signature: 'rocket',
  celebration: 'fistpump',
  walkout: 'strut',
  emotes: ['wave', 'thumbs', 'comeon', 'facepalm'],
  catchphrase: "Let's dink!",
};

export const CATCHPHRASES = ["Let's dink!", 'Kitchen is closed.', 'Bring the heat.', 'Soft hands, cold heart.', 'Not in my kitchen.', 'Third shot, best shot.', 'Stay low, go slow.', 'Paddle up.'];

export function randomPersonality(rng = Math.random) {
  const pick = a => a[Math.floor(rng() * a.length)];
  const nick = rng() < 0.5 ? pick(PRESET_NICKNAMES) : `${pick(NICK_A)} ${pick(NICK_B)} ${pick(NICK_C)}`;
  const emotes = [...EMOTES].sort(() => rng() - 0.5).slice(0, 4).map(e => e.id);
  return {
    nickname: nick,
    title: pick(['contender', 'veteran', 'tourpro', 'rookie', 'grinder']),
    signature: pick(SIGNATURES).id,
    celebration: pick(CELEBRATIONS).id,
    walkout: pick(WALKOUTS).id,
    emotes,
    catchphrase: pick(CATCHPHRASES),
  };
}

// Titles for CPU players (fixed) and the player (earned through play, checked client-side).
export const AI_TITLES = { contender: 'Contender', veteran: 'Tour Veteran', tourpro: 'Touring Pro', rookie: 'Rising Rookie', grinder: 'The Grinder' };

/** Keep only known ids and safe text (used by the server and when loading saves). */
export function cleanPersonality(p) {
  const d = DEFAULT_PERSONALITY;
  if (!p || typeof p !== 'object') return { ...d };
  const ok = (list, v, def) => (list.some(x => x.id === v) ? v : def);
  const text = (s, n, def) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n) : '') || def;
  return {
    nickname: text(p.nickname, 28, d.nickname),
    title: text(p.title, 24, d.title).replace(/[^a-zA-Z0-9 _-]/g, ''),
    titleName: text(p.titleName, 28, ''),
    signature: ok(SIGNATURES, p.signature, d.signature),
    celebration: ok(CELEBRATIONS, p.celebration, d.celebration),
    walkout: ok(WALKOUTS, p.walkout, d.walkout),
    emotes: Array.isArray(p.emotes) ? p.emotes.slice(0, 4).map((e, i) => ok(EMOTES, e, d.emotes[i])) : [...d.emotes],
    catchphrase: text(p.catchphrase, 40, d.catchphrase),
  };
}
