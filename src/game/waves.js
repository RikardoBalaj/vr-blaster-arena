import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { WAVES } from "../config.js";
import { composeWave, isBossWave } from "./rules.js";

/**
 * Decides what spawns, when and where. Every spawn is announced: the gate lights up first.
 * Early waves come only through the gates in front of the player; from wave 4 they also come from behind.
 */
export class WaveDirector {
  constructor(ctx, gates) {
    this.ctx = ctx;
    this.gates = gates;
    this.queue = [];
    this.pending = [];
    this.timer = 0;
    this.wave = 0;
  }

  start(wave) {
    this.wave = wave;
    this.queue = composeWave(wave);
    this.total = this.queue.length;
    this.pending = [];
    this.timer = 1.2;
  }

  stop() {
    this.queue = [];
    this.pending = [];
  }

  get isBossWave() {
    return isBossWave(this.wave);
  }

  pickGate() {
    const options = this.gates.filter((g) => (g.front || this.wave >= 4) && g.charging <= 0);
    const list = options.length ? options : this.gates;
    return list[Math.floor(Math.random() * list.length)];
  }

  openGate() {
    const { kind, elite } = this.queue.shift();
    const gate = kind === "boss" ? this.gates.find((g) => Math.abs(g.angle) < 0.3) : this.pickGate();
    const delay = kind === "boss" ? 2.4 : WAVES.gateWarning;
    gate.charging = delay + 0.25;
    this.pending.push({ kind, elite, gate, delay });
    this.ctx.audio.play("gate", { at: gate.position, volume: gate.front ? 0.6 : 1.2 });
  }

  /** Extra enemies called in by the boss, outside the wave queue. */
  summon(kind, count, near) {
    for (let i = 0; i < count; i += 1) {
      const offset = new Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3);
      this.ctx.enemies.spawn(kind, near.add(offset), this.wave);
    }
  }

  update(dt) {
    for (let i = this.pending.length - 1; i >= 0; i -= 1) {
      const next = this.pending[i];
      next.delay -= dt;
      if (next.delay > 0) continue;
      this.pending.splice(i, 1);
      this.ctx.enemies.spawn(next.kind, next.gate.position, this.wave, next.elite);
    }
    if (!this.queue.length) return;
    this.timer -= dt;
    const cap = this.isBossWave ? 6 : Math.min(WAVES.maxAlive, 4 + this.wave);
    if (this.timer <= 0 && this.ctx.enemies.alive + this.pending.length < cap) {
      this.openGate();
      const [min, max] = WAVES.spawnInterval;
      const pace = Math.max(0.55, 1 - this.wave * 0.04);
      this.timer = (min + Math.random() * (max - min)) * pace * (this.wave === 1 ? 1.6 : 1);
    }
  }

  /** Robots still to be beaten this wave, on the field or on their way. */
  get remaining() {
    return this.queue.length + this.pending.length + this.ctx.enemies.alive;
  }

  get cleared() {
    return this.remaining === 0;
  }
}
