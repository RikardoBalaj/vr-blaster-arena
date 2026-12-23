import { FOCUS } from "../config.js";

/**
 * Splits time in two. `real` time drives the player's head, hands, guns and menus; `sim` time drives
 * enemies, projectiles and effects, and is what slow motion and hit-stop bend. The headset view must
 * never run on sim time: a world that lags behind your head is what makes people sick.
 */
export class Clock {
  constructor() {
    this.scale = 1;
    this.stop = 0;
  }

  /** Freezes the simulation for a blink so a heavy hit lands harder. */
  hitStop(seconds) {
    this.stop = Math.max(this.stop, seconds);
  }

  reset() {
    this.scale = 1;
    this.stop = 0;
  }

  /** Returns how much the simulation should advance this frame. */
  step(realDt, focusActive) {
    const want = focusActive ? FOCUS.timeScale : 1;
    this.scale += (want - this.scale) * Math.min(1, realDt * 10);
    if (this.stop > 0) {
      this.stop -= realDt;
      return realDt * 0.05;
    }
    return realDt * this.scale;
  }
}
