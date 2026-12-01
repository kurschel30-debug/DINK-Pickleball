// Court and physics constants. Units: meters, seconds, kilograms.
// World axes: x = across the court (sideline to sideline), y = up,
// z = along the court. The net sits at z = 0. Team 0 plays on +z, team 1 on -z.

export const FT = 0.3048;

export const COURT = {
  halfWidth: 10 * FT,          // 20 ft wide
  halfLength: 22 * FT,         // 44 ft long
  kitchen: 7 * FT,             // non-volley zone depth from the net
  netHeightPost: 36 * 0.0254,  // 36 in at the sidelines
  netHeightCenter: 34 * 0.0254,// 34 in at the center
  netPostX: 11 * FT,           // posts sit 1 ft outside the sidelines
  lineWidth: 2 * 0.0254,
  runoffX: 3.2,                // playable area beyond the sidelines
  runoffZ: 3.6,                // playable area behind the baselines
};

export const BALL = {
  radius: 0.0371,              // 74 mm diameter
  gravity: 9.81,
  drag: 0.034,                 // quadratic drag factor (1/m); pickleballs are draggy
  magnus: 0.0012,              // spin lift factor
  spinDecay: 0.35,             // per second
  restitution: 0.62,           // vertical COR on court
  friction: 0.34,              // horizontal contact friction at bounce
  netRestitution: 0.15,
};

export const PLAYER = {
  maxSpeed: 5.2,
  accel: 26,
  decel: 30,
  reach: 1.35,                 // max horizontal distance to make contact
  idealReach: 0.7,
  minContactHeight: 0.08,
  maxContactHeight: 2.55,
  radius: 0.32,
};

export const RULES = {
  pointsToWin: 11,
  winBy: 2,
};

export const TICK = 1 / 120;   // simulation step

export const SHOT_TYPES = ['drive', 'dink', 'lob'];

export const DIFFICULTY = {
  rookie:  { name: 'Rookie',  speed: 0.70, react: 0.42, aimError: 0.95, quality: 0.50, smart: 0.30, errorRate: 0.16 },
  amateur: { name: 'Amateur', speed: 0.84, react: 0.28, aimError: 0.65, quality: 0.68, smart: 0.55, errorRate: 0.09 },
  pro:     { name: 'Pro',     speed: 0.96, react: 0.17, aimError: 0.42, quality: 0.84, smart: 0.80, errorRate: 0.045 },
  legend:  { name: 'Legend',  speed: 1.04, react: 0.10, aimError: 0.26, quality: 0.95, smart: 0.95, errorRate: 0.02 },
};

export function netHeightAt(x) {
  // The net sags from 36" at the posts to 34" at the center.
  const t = Math.min(1, Math.abs(x) / COURT.netPostX);
  return COURT.netHeightCenter + (COURT.netHeightPost - COURT.netHeightCenter) * t * t;
}

export function teamSign(team) { return team === 0 ? 1 : -1; }

// x coordinate for the center of a player's half for a given court side label.
// 'R' and 'L' are relative to the player facing the net.
export function sideX(team, label) {
  return (label === 'R' ? 1 : -1) * (team === 0 ? 1 : -1) * COURT.halfWidth / 2;
}
