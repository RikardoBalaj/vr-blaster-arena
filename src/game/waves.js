import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { WAVES } from "../config.js";

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * Decides what spawns, when and where. Early waves come only through the gates in front of the
 * player; from wave 4 enemies also arrive from behind, announced by a spatial sound at the gate.
 */
export class WaveDirector {
  constructor(ctx, gates) {
    this.ctx = ctx;
    this.gates = gates;
    this.queue = [];
    this.timer = 0;
    this.wave = 0;
  }

  /** The enemy mix for a wave. Every 5th wave is a Titan fight. */
  compose(wave) {
    const list = [];
    const bossWave = wave % WAVES.bossEvery === 0;
    const rushers = bossWave ? 2 + Math.floor(wave / 5) : 3 + Math.round(wave * 1.3);
    const shooters = wave >= 2 ? 1 + Math.floor((wave - 2) * 0.7) : 0;
    const walkers = wave >= 3 ? Math.floor((wave - 1) / 2) : 0;
    for (let i = 0; i < rushers; i += 1) list.push("rusher");
    for (let i = 0; i < (bossWave ? Math.floor(shooters / 2) : shooters); i += 1) list.push("shooter");
    for (let i = 0; i < (bossWave ? 0 : walkers); i += 1) list.push("walker");
    shuffle(list);
    if (bossWave) list.unshift("boss");
    // Wave 1 opens gently: rushers only, a beat apart.
    return list;
  }

  start(wave) {
    this.wave = wave;
    this.queue = this.compose(wave);
    this.total = this.queue.length;
    this.timer = 1.2;
  }

  get isBossWave() {
    return this.wave % WAVES.bossEvery === 0;
  }

  pickGate() {
    const allowBehind = this.wave >= 4;
    const options = this.gates.filter((g) => g.front || allowBehind);
    return options[Math.floor(Math.random() * options.length)];
  }

  spawnNext() {
    const kind = this.queue.shift();
    const gate = kind === "boss" ? this.gates.find((g) => Math.abs(g.angle) < 0.3) : this.pickGate();
    const jitter = new Vector3((Math.random() - 0.5) * 1.5, 0, (Math.random() - 0.5) * 1.5);
    const position = gate.position.add(jitter);
    this.ctx.enemies.spawn(kind, position, this.wave);
    if (!gate.front) this.ctx.audio.play("spawn", { at: gate.position, volume: 1.2 });
  }

  /** Extra enemies spawned by the boss, outside the wave queue. */
  summon(kind, count, near) {
    for (let i = 0; i < count; i += 1) {
      const offset = new Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3);
      this.ctx.enemies.spawn(kind, near.add(offset), this.wave);
    }
  }

  update(dt) {
    if (!this.queue.length) return;
    this.timer -= dt;
    const cap = this.isBossWave ? 6 : Math.min(WAVES.maxAlive, 4 + this.wave);
    if (this.timer <= 0 && this.ctx.enemies.alive < cap) {
      this.spawnNext();
      const [min, max] = WAVES.spawnInterval;
      const pace = Math.max(0.55, 1 - this.wave * 0.04);
      this.timer = (min + Math.random() * (max - min)) * pace * (this.wave === 1 ? 1.6 : 1);
    }
  }

  get cleared() {
    return this.queue.length === 0 && this.ctx.enemies.alive === 0;
  }
}
