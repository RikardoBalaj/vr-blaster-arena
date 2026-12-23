import { test } from "node:test";
import assert from "node:assert/strict";
import { composeWave, distanceToSegment, insertScore, isBossWave, rank, raySphere, waveCounts, wrapAngle } from "../src/game/rules.js";
import { baseMods, rollUpgrades, UPGRADES } from "../src/game/upgrades.js";
import { Clock } from "../src/core/clock.js";
import { FOCUS } from "../src/config.js";

const total = (wave) => Object.values(waveCounts(wave)).reduce((a, b) => a + b, 0);

test("wave 1 is rushers only and normal waves never shrink", () => {
  const { rusher, ...others } = waveCounts(1);
  assert.ok(rusher > 0);
  assert.ok(Object.values(others).every((n) => n === 0));
  let last = 0;
  for (let wave = 1; wave <= 40; wave += 1) {
    if (isBossWave(wave)) continue;
    assert.ok(total(wave) >= last, `wave ${wave}`);
    last = total(wave);
  }
});

test("every fifth wave leads with exactly one boss", () => {
  for (const wave of [5, 10, 25]) {
    const queue = composeWave(wave);
    assert.equal(queue[0].kind, "boss");
    assert.equal(queue.filter((e) => e.kind === "boss").length, 1);
    assert.equal(queue.length, total(wave));
  }
  assert.ok(!isBossWave(0));
});

test("elites only show up from wave 6 and are never bosses", () => {
  assert.ok(composeWave(4, () => 0).every((e) => !e.elite));
  assert.ok(composeWave(7, () => 0).every((e) => e.elite));
  assert.ok(!composeWave(10, () => 0)[0].elite);
});

test("upgrade rolls are distinct and respect stack limits", () => {
  const roll = rollUpgrades({});
  assert.equal(new Set(roll.map((u) => u.id)).size, 3);
  const maxed = Object.fromEntries(UPGRADES.map((u) => [u.id, u.max]));
  assert.deepEqual(rollUpgrades(maxed), []);
  delete maxed.twin;
  assert.deepEqual(rollUpgrades(maxed).map((u) => u.id), ["twin"]);
});

test("every upgrade changes the mods it claims to", () => {
  for (const upgrade of UPGRADES) {
    const mods = baseMods();
    upgrade.apply(mods);
    assert.notDeepEqual(mods, baseMods(), upgrade.id);
  }
});

test("score table keeps the best five and reports the place", () => {
  let table = [];
  for (const score of [50, 10, 40, 20, 30]) table = insertScore(table, { score }).list;
  assert.deepEqual(table.map((e) => e.score), [50, 40, 30, 20, 10]);
  assert.equal(insertScore(table, { score: 45 }).place, 1);
  assert.equal(insertScore(table, { score: 5 }).place, -1);
});

test("rank rises with waves and accuracy", () => {
  assert.equal(rank(1, 0.9), "D");
  assert.equal(rank(9, 0.3), "B");
  assert.equal(rank(9, 0.7), "A");
  assert.equal(rank(15, 0), "S");
});

test("ray-sphere and segment distance", () => {
  const o = { x: 0, y: 0, z: 0 };
  const d = { x: 0, y: 0, z: 1 };
  assert.equal(raySphere(o, d, { x: 0, y: 0, z: 10 }, 1), 9);
  assert.equal(raySphere(o, d, { x: 0, y: 0, z: -10 }, 1), null);
  assert.equal(raySphere(o, d, { x: 2, y: 0, z: 10 }, 1), null);
  assert.equal(raySphere(o, d, { x: 0, y: 0, z: 0.5 }, 1), 0);
  assert.equal(distanceToSegment({ x: 3, y: 0.5, z: 0 }, o, { x: 0, y: 1, z: 0 }), 3);
  assert.equal(distanceToSegment({ x: 0, y: 3, z: 0 }, o, { x: 0, y: 1, z: 0 }), 2);
  assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-9 || Math.abs(wrapAngle(Math.PI * 3) + Math.PI) < 1e-9);
});

test("focus slows the simulation and hit-stop nearly freezes it", () => {
  const clock = new Clock();
  for (let i = 0; i < 120; i += 1) clock.step(1 / 60, true);
  assert.ok(Math.abs(clock.scale - FOCUS.timeScale) < 0.01);
  clock.hitStop(0.05);
  assert.ok(clock.step(1 / 60, false) < 0.002);
  for (let i = 0; i < 120; i += 1) clock.step(1 / 60, false);
  assert.ok(clock.scale > 0.99);
});
