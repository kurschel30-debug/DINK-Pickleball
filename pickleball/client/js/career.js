// Career mode: a four-tier tour of 8-player knockout tournaments.
import { profile, saveProfile, addXP, awardTrophy } from './storage.js';

export const TOURNAMENTS = [
  { id: 'local', name: 'Local Open', tier: 'Tier 1', difficulty: 'rookie', mode: 'singles', venue: 'park', finalBestOf3: false, points: [15, 35, 60, 100], xp: 250, desc: 'Weekend singles bracket at the neighborhood park.' },
  { id: 'regional', name: 'Regional Classic', tier: 'Tier 2', difficulty: 'amateur', mode: 'doubles', venue: 'city', finalBestOf3: false, points: [40, 90, 150, 250], xp: 450, desc: 'Doubles on the downtown rooftop. You pick up a partner from the draw.' },
  { id: 'national', name: 'National Championship', tier: 'Tier 3', difficulty: 'pro', mode: 'singles', venue: 'arena', finalBestOf3: false, points: [80, 180, 300, 500], xp: 700, desc: 'Under the lights in the championship arena against touring pros.' },
  { id: 'world', name: 'World Tour Finals', tier: 'Tier 4', difficulty: 'legend', mode: 'singles', venue: 'arena', finalBestOf3: true, points: [160, 360, 600, 1000], xp: 1100, desc: 'The best eight in the world. The final is best of three games.' },
];

export const ROUND_NAMES = ['Quarterfinal', 'Semifinal', 'Final'];

// Fictional tour players with ranking points (for the rankings table).
export const TOUR_PLAYERS = [
  ['Ana Ferreira', 2480], ['Marcus Bell', 2310], ['Hana Sato', 2105], ['Diego Navarro', 1990], ['Priya Raman', 1840],
  ['Cole Whitaker', 1720], ['Ines Laurent', 1605], ['Tomas Novak', 1480], ['Grace Okoye', 1370], ['Ryu Tanaka', 1255],
  ['Lucia Romero', 1140], ['Owen Hart', 1030], ['Sofia Lind', 920], ['Jamal Price', 810], ['Mei Lin', 705],
  ['Felix Braun', 600], ['Clara Moss', 510], ['Ezra Stone', 420], ['Nora Quinn', 330], ['Paolo Greco', 240],
];

const DRAW_NAMES = ['Maya Ortiz', 'Jules Park', 'Dev Kapoor', 'Sam Reyes', 'Theo Grant', 'Nia Brooks', 'Lena Ruiz', 'Kai Morgan', 'Ari Cohen', 'Rosa Diaz', 'Ben Okafor', 'Ivy Chen', 'Leo Rossi', 'Zara Ali', 'Max Weber', 'Tess Lund'];

export function isTournamentUnlocked(id) { return profile.career.unlocked.includes(id); }

export function startTournament(id) {
  const t = TOURNAMENTS.find(x => x.id === id);
  const pool = [...DRAW_NAMES].sort(() => Math.random() - 0.5);
  const field = ['YOU', ...pool.slice(0, 7)];
  const partner = t.mode === 'doubles' ? pool[7] : null;
  const opponentsPartner = t.mode === 'doubles' ? pool.slice(8, 15) : null;
  profile.career.active = { id, round: 0, rounds: [pairs(field)], partner, opponentsPartner, status: 'playing' };
  saveProfile();
  return profile.career.active;
}

function pairs(list) { const out = []; for (let i = 0; i < list.length; i += 2) out.push([list[i], list[i + 1], null]); return out; }

export function activeTournament() {
  const a = profile.career.active;
  if (!a) return null;
  return { ...a, def: TOURNAMENTS.find(t => t.id === a.id) };
}

export function currentOpponent() {
  const a = profile.career.active;
  if (!a || a.status !== 'playing') return null;
  const match = a.rounds[a.round].find(m => m[0] === 'YOU' || m[1] === 'YOU');
  if (!match) return null;
  const opp = match[0] === 'YOU' ? match[1] : match[0];
  const t = TOURNAMENTS.find(x => x.id === a.id);
  const idx = DRAW_NAMES.indexOf(opp);
  const oppPartner = a.opponentsPartner ? a.opponentsPartner[Math.abs(idx) % a.opponentsPartner.length] : null;
  return { name: opp, partnerName: oppPartner, round: a.round, roundName: ROUND_NAMES[a.round], def: t, bestOf3: t.finalBestOf3 && a.round === 2 };
}

/** Record the player's result and simulate the rest of the round. */
export function recordCareerResult(won) {
  const a = profile.career.active;
  const t = TOURNAMENTS.find(x => x.id === a.id);
  const round = a.rounds[a.round];
  for (const m of round) {
    if (m[0] === 'YOU' || m[1] === 'YOU') m[2] = won ? 'YOU' : (m[0] === 'YOU' ? m[1] : m[0]);
    else m[2] = Math.random() < 0.5 ? m[0] : m[1];
  }
  const out = { won, roundName: ROUND_NAMES[a.round], champion: false, eliminated: !won, points: 0, xp: 0, unlocks: [], unlockedTournament: null };
  if (!won) {
    out.points = t.points[a.round];
    a.status = 'out';
  } else if (a.round === 2) {
    out.champion = true;
    out.points = t.points[3];
    a.status = 'champion';
    out.unlocks = awardTrophy(t.id);
    profile.career.titles++;
  } else {
    a.round++;
    a.rounds.push(pairs(round.map(m => m[2])));
  }
  // Reaching the final unlocks the next tier.
  if (a.round === 2 || out.champion) {
    const next = TOURNAMENTS[TOURNAMENTS.indexOf(t) + 1];
    if (next && !profile.career.unlocked.includes(next.id)) { profile.career.unlocked.push(next.id); out.unlockedTournament = next.name; }
  }
  if (a.status !== 'playing') {
    profile.career.points += out.points;
    out.xp = out.champion ? t.xp : Math.round(t.xp * 0.25 * (a.round + 1));
    const r = addXP(out.xp);
    out.levels = r.levels;
    out.unlocks = [...out.unlocks, ...r.unlocks];
  }
  saveProfile();
  return out;
}

export function forfeitCareer() {
  const a = profile.career.active;
  if (a && a.status === 'playing') recordCareerResult(false);
}

export function clearTournament() { profile.career.active = null; saveProfile(); }

export function rankings() {
  const me = { name: profile.name, points: profile.career.points, me: true };
  const all = [...TOUR_PLAYERS.map(([name, points]) => ({ name, points })), me].sort((a, b) => b.points - a.points);
  return all.map((p, i) => ({ ...p, rank: i + 1 }));
}
