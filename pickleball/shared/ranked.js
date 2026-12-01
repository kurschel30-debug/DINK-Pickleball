// Ranked tiers (player-vs-player only). Ratings start at 1200 and move by Elo.
export const TIERS = [
  { id: 'bronze', name: 'Bronze', min: 0, color: '#c98b4f' },
  { id: 'silver', name: 'Silver', min: 1100, color: '#c0c8d2' },
  { id: 'gold', name: 'Gold', min: 1300, color: '#f2c14e' },
  { id: 'platinum', name: 'Platinum', min: 1500, color: '#7fe0d4' },
  { id: 'diamond', name: 'Diamond', min: 1700, color: '#7fb4ff' },
  { id: 'champion', name: 'Champion', min: 1900, color: '#d8ff3a' },
];
export const START_RATING = 1200;

export function tierFor(rating) {
  let t = TIERS[0];
  for (const x of TIERS) if (rating >= x.min) t = x;
  const next = TIERS[TIERS.indexOf(t) + 1];
  return { ...t, next: next ? { name: next.name, at: next.min } : null };
}

/** Elo change for one side. K is larger while a player is new so they place quickly. */
export function eloDelta(mine, theirs, won, games = 20) {
  const k = games < 10 ? 48 : 32;
  const exp = 1 / (1 + Math.pow(10, (theirs - mine) / 400));
  return Math.round(k * ((won ? 1 : 0) - exp));
}
