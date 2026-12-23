// All tuning numbers live here so balancing never means hunting through game code.

/** Shown on the credits panel. */
export const AUTHOR = "Rikardo Balaj";

export const ARENA = {
  deckRadius: 5.2, // how far the player may walk from the centre (metres)
  gateRadius: 17, // where the spawn gates stand
  groundSize: 420,
};

export const PLAYER = {
  maxHealth: 100,
  eyeHeight: 1.7, // desktop camera height
  crouchHeight: 1.05,
  seatedOffset: 0.45, // added to the rig height in seated mode
  hitRadius: 0.28, // radius around the head-to-chest line that projectiles must hit
  torsoLength: 0.55,
  invulnerableAfterHit: 0.35, // seconds
};

export const BLASTER = {
  fireInterval: 0.14, // seconds between shots while the trigger is held
  rapidFireInterval: 0.07,
  heatPerShot: 8,
  coolPerSecond: 40,
  overheatAt: 100,
  overheatRecoverAt: 25,
  damage: 1,
  weakMultiplier: 3,
  range: 70,
  aimAssist: { xr: 1.6, desktop: 0.5 }, // degrees of forgiveness around a target
};

/** `tint` multiplies the hull colours so every role reads at a glance; `eye` is the glow colour. */
export const ENEMIES = {
  rusher: {
    model: "robot-flying", flying: true, height: 0.55,
    hp: 1, speed: 4.2, score: 100, contactDamage: 14, hitRadius: 0.42,
    tint: [1.25, 0.75, 0.6], eye: [1, 0.18, 0.05],
  },
  shooter: {
    model: "robot-flying-gun", flying: true, height: 0.75,
    hp: 3, speed: 2.6, score: 220, orbDamage: 10, fireEvery: [2.4, 3.6], hitRadius: 0.52,
    tint: [0.85, 0.7, 1.35], eye: [1, 0.25, 0.8],
  },
  stalker: {
    model: "robot-legs", height: 1.15,
    hp: 2, speed: 4.4, score: 180, contactDamage: 16, hitRadius: 0.55,
    tint: [0.6, 1.15, 0.75], eye: [0.5, 1, 0.2],
  },
  sniper: {
    model: "robot-legs-gun", height: 1.7,
    hp: 4, speed: 1.9, score: 350, beamDamage: 18, fireEvery: [2.2, 3.4], hitRadius: 0.62,
    tint: [0.55, 0.85, 1.5], eye: [1, 0.55, 0.05],
  },
  walker: {
    model: "robot-large", height: 2.3,
    hp: 12, speed: 1.35, score: 450, orbDamage: 11, fireEvery: [3, 4], hitRadius: 0.95,
    tint: [1.2, 0.95, 0.65], eye: [1, 0.1, 0.05],
  },
  boss: {
    model: "robot-large-gun", height: 5.2,
    hp: 340, speed: 0.95, score: 5000, orbDamage: 14, sweepDamage: 22, fireEvery: [2.2, 3], hitRadius: 1.75,
    tint: [1.1, 0.45, 0.5], eye: [1, 0.05, 0.1],
  },
};

export const ELITE = { fromWave: 6, chance: 0.14, hp: 2.4, scale: 1.25, score: 2, tint: [2.1, 1.5, 0.35] };

export const PROJECTILE = {
  speed: 5.5,
  bossSpeed: 6.5,
  radius: 0.16,
  lifetime: 9,
  score: 25, // for shooting one down
  nearMissRadius: 0.8, // passing closer than this without a hit counts as a dodge
  nearMissScore: 50,
  parryDamage: 4,
  parryScore: 150,
};

export const WAVES = {
  breakSeconds: 2.4,
  spawnInterval: [0.7, 1.4],
  gateWarning: 0.9, // seconds a gate glows before something comes out
  maxAlive: 10,
  bossEvery: 5,
};

export const COMBO = {
  window: 2.6, // seconds to land the next kill
  max: 5,
};

export const FOCUS = {
  timeScale: 0.32,
  seconds: 4, // how long a full meter lasts
  minToStart: 0.15,
  perKill: 0.09,
  perDodge: 0.14,
  perParry: 0.25,
};

export const PICKUPS = {
  dropChance: 0.08,
  rapidFireSeconds: 10,
  health: 35,
};

export const DIFFICULTY = {
  recruit: { label: "RECRUIT", damage: 0.55, speed: 0.88, score: 0.75 },
  veteran: { label: "VETERAN", damage: 1, speed: 1, score: 1 },
  nightmare: { label: "NIGHTMARE", damage: 1.5, speed: 1.15, score: 1.6 },
};

export const STORAGE_KEYS = {
  scores: "vrBlasterArena.scores",
  best: "vrBlasterArena.best",
  settings: "vrBlasterArena.settings",
};
