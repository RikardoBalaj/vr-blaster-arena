import { FOCUS } from "../config.js";

/** Slow motion on demand. The meter fills from kills, dodges and parries; holding the button drains it. */
export class Focus {
  constructor(ctx) {
    this.ctx = ctx;
    this.reset();
  }

  reset() {
    this.meter = 0.5;
    this.active = false;
    this.ctx.audio.setSlowMotion(false);
  }

  add(amount) {
    this.meter = Math.min(1, this.meter + amount);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.ctx.audio.setSlowMotion(false);
  }

  update(realDt, held) {
    if (this.active) {
      this.meter = Math.max(0, this.meter - realDt / (FOCUS.seconds * this.ctx.game.mods.focus));
      if (!held || this.meter <= 0) this.stop();
    } else if (held && !this.wasHeld && this.meter >= FOCUS.minToStart) {
      this.active = true;
      this.ctx.audio.setSlowMotion(true);
      this.ctx.audio.play("focus", { volume: 0.7 });
    }
    this.wasHeld = held;
  }
}
