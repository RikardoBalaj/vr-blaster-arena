// The between-wave upgrades. Pure data and rules; the cards the player shoots live in cards.js.
import { shuffle } from "./rules.js";

export function baseMods() {
  return {
    damage: 1,
    fireRate: 1,
    heat: 1,
    twin: 0,
    pierce: 0,
    chain: 0,
    volatile: 0,
    crit: 0,
    maxHealth: 0,
    healOnKill: 0,
    focus: 1,
    aegis: false,
  };
}

export const UPGRADES = [
  { id: "damage", name: "OVERCHARGE", text: "+40% blaster damage", icon: "bolter-gun", max: 4, apply: (m) => (m.damage += 0.4) },
  { id: "twin", name: "TWIN SHOT", text: "One more bolt per shot", icon: "double-shot", max: 2, apply: (m) => (m.twin += 1) },
  { id: "pierce", name: "RAIL ROUNDS", text: "Shots pass through one more enemy", icon: "crosshair-arrow", max: 3, apply: (m) => (m.pierce += 1) },
  { id: "heat", name: "CRYO SINKS", text: "25% less heat per shot", icon: "snowflake-2", max: 3, apply: (m) => (m.heat *= 0.75) },
  { id: "chain", name: "ARC COILS", text: "Hits can jump to a nearby enemy", icon: "chain-lightning", max: 3, apply: (m) => (m.chain += 1) },
  { id: "volatile", name: "VOLATILE CORES", text: "Destroyed robots explode", icon: "mine-explosion", max: 3, apply: (m) => (m.volatile += 1) },
  { id: "crit", name: "TARGET SCAN", text: "+12% chance of triple damage", icon: "bullseye", max: 3, apply: (m) => (m.crit += 0.12) },
  { id: "fireRate", name: "OVERDRIVE", text: "Fire 20% faster", icon: "overdrive", max: 3, apply: (m) => (m.fireRate *= 1.2) },
  { id: "maxHealth", name: "HULL PLATING", text: "+25 max hull and full repair", icon: "heart-plus", max: 4, apply: (m) => (m.maxHealth += 25), repair: true },
  { id: "healOnKill", name: "SALVAGE", text: "Repair 2 hull per kill", icon: "health-increase", max: 3, apply: (m) => (m.healOnKill += 2) },
  { id: "focus", name: "FOCUS CELL", text: "Slow motion lasts 40% longer", icon: "stopwatch", max: 3, apply: (m) => (m.focus += 0.4) },
  { id: "aegis", name: "AEGIS", text: "Start every wave with a shield", icon: "shield", max: 1, apply: (m) => (m.aegis = true) },
];

/** Picks `count` different upgrades that still have room to stack. */
export function rollUpgrades(owned, count = 3, random = Math.random) {
  return shuffle(UPGRADES.filter((u) => (owned[u.id] || 0) < u.max), random).slice(0, count);
}
