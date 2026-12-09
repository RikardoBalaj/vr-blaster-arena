import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { COMBO, PICKUPS, STORAGE_KEYS, WAVES } from "../config.js";

/**
 * The match state machine:  menu -> playing <-> waveBreak -> gameover -> (playing | menu)
 * plus `paused`, which can sit on top of playing or waveBreak.
 */
export class Game {
  constructor(ctx) {
    this.ctx = ctx;
    this.state = "menu";
    this.score = 0;
    this.wave = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.breakTimer = 0;
    this.best = Number(localStorage.getItem(STORAGE_KEYS.best) || 0);
    this.resumeState = null;
  }

  isPlaying() {
    return this.state === "playing" || this.state === "waveBreak";
  }

  canShoot() {
    return this.isPlaying();
  }

  showMenu() {
    const { ctx } = this;
    this.state = "menu";
    ctx.enemies.clear();
    ctx.combat.clear();
    ctx.pickups.clear();
    ctx.rig.enterMenuMode();
    ctx.rig.faceMenu?.();
    ctx.ui.setDesktopHud(false);
    ctx.ui.showMenu("main");
    ctx.audio.playMusic("menu");
  }

  start() {
    const { ctx } = this;
    ctx.enemies.clear();
    ctx.combat.clear();
    ctx.combat.resetStats();
    ctx.pickups.clear();
    ctx.player.reset();
    for (const blaster of ctx.rig.blasters) blaster.reset();
    this.score = 0;
    this.wave = 0;
    this.combo = 1;
    this.comboTimer = 0;
    ctx.ui.hideMenu();
    ctx.ui.setDesktopHud(ctx.rig.kind === "desktop");
    ctx.rig.enterPlayMode();
    this.nextWave();
  }

  nextWave() {
    const { ctx } = this;
    this.wave += 1;
    this.state = "playing";
    ctx.waves.start(this.wave);
    if (ctx.waves.isBossWave) {
      ctx.ui.announce("WARNING", "A TITAN IS INBOUND — SHOOT ITS CORE", "#ff4d5e", 3.4);
      ctx.audio.play("bossAlarm", { volume: 1 });
      ctx.audio.playMusic("boss");
    } else {
      ctx.ui.announce(`WAVE ${this.wave}`, this.wave === 1 ? "HOLD THE OUTPOST" : `${ctx.waves.total} HOSTILES`, "#5ef2ff");
      ctx.audio.play("waveStart", { volume: 0.8 });
      ctx.audio.playMusic("combat");
    }
  }

  onEnemyKilled(enemy) {
    const { ctx } = this;
    this.combo = this.comboTimer > 0 ? Math.min(COMBO.max, this.combo + 1) : 1;
    this.comboTimer = COMBO.window;
    this.addScore(enemy.cfg.score, enemy.center.add(new Vector3(0, enemy.cfg.hitRadius + 0.2, 0)), true);
    if (enemy.kind === "boss") ctx.rig.rumble(1, 400);
    if (Math.random() < PICKUPS.dropChance) ctx.pickups.dropRandom(enemy.center);
  }

  addScore(points, at, useCombo) {
    const total = useCombo ? points * this.combo : points;
    this.score += total;
    if (at) {
      const label = useCombo && this.combo > 1 ? `+${total}  x${this.combo}` : `+${total}`;
      this.ctx.fx.popup(at, label, useCombo && this.combo > 2 ? "#ffb347" : "#ffe27a", useCombo ? 1 : 0.7);
    }
  }

  onPlayerHurt() {
    this.combo = 1;
    this.comboTimer = 0;
  }

  waveCleared() {
    const { ctx } = this;
    this.state = "waveBreak";
    this.breakTimer = WAVES.breakSeconds;
    const accuracy = ctx.combat.accuracy;
    const bonus = Math.round(this.wave * 250 * (0.5 + accuracy));
    this.score += bonus;
    ctx.ui.announce("WAVE CLEAR", `+${bonus.toLocaleString()} BONUS  •  ${Math.round(accuracy * 100)}% ACCURACY`, "#7dffa8", 3);
    ctx.audio.play("waveClear", { volume: 0.9 });
    // A reward every wave: health when hurt, otherwise something to play with.
    ctx.pickups.dropRandom(null);
    if (this.wave % WAVES.bossEvery === 0) ctx.pickups.drop("shield");
  }

  gameOver() {
    const { ctx } = this;
    if (this.state === "gameover") return;
    this.state = "gameover";
    const newBest = this.score > this.best;
    if (newBest) {
      this.best = this.score;
      localStorage.setItem(STORAGE_KEYS.best, String(this.best));
    }
    ctx.audio.play("bigExplosion", { volume: 0.9 });
    ctx.rig.enterMenuMode();
    ctx.ui.setDesktopHud(false);
    // Let the last hit land visually, then clear the field.
    setTimeout(() => {
      ctx.enemies.clear();
      ctx.combat.clear();
    }, 600);
    ctx.ui.showMenu("gameover", {
      score: this.score,
      wave: this.wave,
      accuracy: ctx.combat.accuracy,
      best: this.best,
      newBest,
    });
    ctx.audio.playMusic("menu");
  }

  pause() {
    if (!this.isPlaying()) return;
    this.resumeState = this.state;
    this.state = "paused";
    this.ctx.rig.enterMenuMode();
    this.ctx.ui.showMenu("pause");
  }

  resume() {
    if (this.state !== "paused") return;
    this.state = this.resumeState || "playing";
    this.ctx.ui.hideMenu();
    this.ctx.rig.enterPlayMode();
  }

  togglePause() {
    if (this.state === "paused") this.resume();
    else this.pause();
  }

  update(dt) {
    const { ctx } = this;
    if (this.state === "paused" || this.state === "menu") return;

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    if (this.state === "playing") {
      ctx.waves.update(dt);
      if (ctx.waves.cleared) this.waveCleared();
    } else if (this.state === "waveBreak") {
      this.breakTimer -= dt;
      if (this.breakTimer <= 0) this.nextWave();
    }
  }
}
