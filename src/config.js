// All tuning numbers live here so balancing never means hunting through game code.

/** Shown on the credits panel. */
export const AUTHOR = "Rikardo Balaj";

export const ARENA = {
  deckRadius: 5.2, // how far the player may walk from the centre (metres)
  gateRadius: 17, // where the spawn gates stand
  groundSize: 360,
};

export const PLAYER = {
  maxHealth: 100,
  eyeHeight: 1.7, // desktop camera height
  seatedOffset: 0.45, // added to the rig height in seated mode
  moveSpeed: 2.6, // m/s smooth locomotion
  hitRadius: 0.28, // radius around the head-to-chest line that projectiles must hit
  torsoLength: 0.55,
  invulnerableAfterHit: 0.35, // seconds
};

export const BLASTER = {
  fireInterval: 0.14, // seconds between shots while the trigger is held
  rapidFireInterval: 0.07,
  heatPerShot: 9,
  coolPerSecond: 38,
  overheatAt: 100,
  overheatRecoverAt: 25,
  damage: 1,
  range: 70,
};

export const ENEMIES = {
  rusher: {
    model: "enemy-small",
    height: 0.75,
    hp: 1,
    speed: 4.2,
    score: 100,
    contactDamage: 14,
    hitRadius: 0.42,
  },
  shooter: {
    model: "enemy-flying",
    height: 1.1,
    hp: 3,
    speed: 2.6,
    score: 220,
    orbDamage: 10,
    fireEvery: [2.4, 3.6],
    hitRadius: 0.55,
  },
  walker: {
    model: "enemy-large",
    height: 2.3,
    hp: 9,
    speed: 1.35,
    score: 450,
    orbDamage: 12,
    fireEvery: [3.2, 4.2],
    hitRadius: 0.75,
  },
  boss: {
    model: "enemy-large",
    height: 5.4,
    hp: 90,
    speed: 0.9,
    score: 5000,
    orbDamage: 14,
    fireEvery: [2.6, 3.4],
    hitRadius: 1.4,
  },
};

export const PROJECTILE = {
  speed: 5.5,
  bossSpeed: 6.5,
  radius: 0.16,
  lifetime: 9,
  score: 25, // for shooting one down
};

export const WAVES = {
  breakSeconds: 6,
  spawnInterval: [0.7, 1.4],
  maxAlive: 11,
  bossEvery: 5,
};

export const COMBO = {
  window: 2.6, // seconds to land the next kill
  max: 5,
};

export const PICKUPS = {
  dropChance: 0.08,
  rapidFireSeconds: 10,
  health: 35,
};

export const STORAGE_KEYS = {
  best: "vrBlasterArena.best",
  settings: "vrBlasterArena.settings",
};
