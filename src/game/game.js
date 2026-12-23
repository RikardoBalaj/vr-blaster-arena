import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { COMBO, DIFFICULTY, FOCUS, PICKUPS, STORAGE_KEYS, WAVES } from "../config.js";
import { insertScore, rank } from "./rules.js";
import { baseMods } from "./upgrades.js";

const LIVE = new Set(["playing", "waveBreak", "upgrade"]);

function loadScores() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEYS.scores) || "[]");
    if (Array.isArray(list) && list.length) return list;
  } catch {
    // Unreadable table: start a fresh one.
  }
  // Carry over the single best score saved by the first version of the game.
  const best = Number(localStorage.getItem(STORAGE_KEYS.best) || 0);
  return best > 0 ? [{ score: best, wave: 0, difficulty: "veteran" }] : [];
}

/**
 * The match state machine:
 *   menu -> playing -> waveBreak -> upgrade -> waveBreak -> playing ... -> gameover -> (playing | menu)
 * plus `paused`, which can sit on top of any live state and returns to it.
 */
export class Game {
  constructor(ctx) {
    this.ctx = ctx;
    this.state = "menu";
    this.resumeState = null;
    this.scores = loadScores();
    this.resetRun();
  }

  resetRun() {
    this.score = 0;
    this.wave = 0;
    this.kills = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.breakTimer = 0;
    this.upgradeDue = false;
    this.owned = {};
    this.mods = baseMods();
  }

  get best() {
    return this.scores[0]?.score || 0;
  }

  get difficulty() {
    return DIFFICULTY[this.ctx.settings.difficulty];
  }

  isPlaying() {
    return LIVE.has(this.state);
  }

  canShoot() {
    return this.isPlaying();
  }

  /** Empties the field: used by every transition that leaves or restarts a fight. */
  clearField() {
    const { ctx } = this;
    ctx.waves.stop();
    ctx.enemies.clear();
    ctx.combat.clear();
    ctx.pickups.clear();
    ctx.cards.hide();
    ctx.focus.reset();
    ctx.clock.reset();
  }

  showMenu() {
    const { ctx } = this;
    this.state = "menu";
    this.clearField();
    ctx.rig.enterMenuMode();
    ctx.rig.faceMenu?.();
    ctx.ui.setDesktopHud(false);
    ctx.ui.showMenu("main");
    ctx.audio.playMusic("menu");
  }

  start() {
    const { ctx } = this;
    this.resetRun();
    this.clearField();
    ctx.combat.resetStats();
    ctx.player.reset();
    for (const blaster of ctx.rig.blasters) blaster.reset();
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
    if (this.mods.aegis && !ctx.player.shield) ctx.player.giveShield();
    if (ctx.waves.isBossWave) {
      ctx.ui.announce("WARNING", "A TITAN IS INBOUND. SHOOT ITS CORE", "#ff4d5e", 3.4);
      ctx.audio.play("bossAlarm", { volume: 1 });
      ctx.audio.playMusic("boss");
    } else {
      ctx.ui.announce(`WAVE ${this.wave}`, NEW_THREATS[this.wave] || `${ctx.waves.total} HOSTILES`, "#5ef2ff");
      ctx.audio.play("waveStart", { volume: 0.8 });
      ctx.audio.playMusic("combat");
    }
  }

  onEnemyKilled(enemy) {
    const { ctx } = this;
    this.kills += 1;
    this.combo = this.comboTimer > 0 ? Math.min(COMBO.max, this.combo + 1) : 1;
    this.comboTimer = COMBO.window;
    ctx.focus.add(FOCUS.perKill);
    if (this.mods.healOnKill) ctx.player.repair(this.mods.healOnKill);
    const at = enemy.center.add(new Vector3(0, enemy.radius + 0.2, 0));
    this.addScore(enemy.cfg.score * (enemy.elite ? 2 : 1), at, true, enemy.elite ? "ELITE" : "");
    if (enemy.kind === "boss") {
      ctx.rig.rumble(1, 400);
      ctx.pickups.drop("health");
    }
    if (enemy.elite || Math.random() < PICKUPS.dropChance) ctx.pickups.dropRandom(enemy.center);
  }

  addScore(points, at, useCombo, tag = "") {
    const total = Math.round(points * (useCombo ? this.combo : 1) * this.difficulty.score);
    this.score += total;
    if (!at) return;
    const label = [tag, `+${total}`, useCombo && this.combo > 1 ? `x${this.combo}` : ""].filter(Boolean).join(" ");
    const color = tag ? "#7dffd8" : useCombo && this.combo > 2 ? "#ffb347" : "#ffe27a";
    this.ctx.fx.popup(at, label, color, useCombo ? 1 : 0.7);
  }

  /** Something meant for the player just missed by a whisker. */
  onDodge(at) {
    const { ctx } = this;
    ctx.focus.add(FOCUS.perDodge);
    this.addScore(50, null, false);
    ctx.ui.flashTag("DODGE");
    ctx.audio.play("dodge", { at, volume: 0.8 });
  }

  onPlayerHurt() {
    this.combo = 1;
    this.comboTimer = 0;
  }

  waveCleared() {
    const { ctx } = this;
    this.state = "waveBreak";
    this.breakTimer = WAVES.breakSeconds;
    this.upgradeDue = true;
    const { accuracy } = ctx.combat;
    const bonus = Math.round(this.wave * 250 * (0.5 + accuracy) * this.difficulty.score);
    this.score += bonus;
    ctx.ui.announce("WAVE CLEAR", `+${bonus.toLocaleString()} BONUS  •  ${Math.round(accuracy * 100)}% ACCURACY`, "#7dffa8", 2.3);
    ctx.audio.play("waveClear", { volume: 0.9 });
    if (ctx.player.health < ctx.player.maxHealth * 0.6) ctx.pickups.drop("health");
  }

  offerUpgrade() {
    const { ctx } = this;
    this.upgradeDue = false;
    if (!ctx.cards.offer(this.owned)) return;
    this.state = "upgrade";
    ctx.ui.announce("UPGRADE", "SHOOT A CARD", "#a98bff", 2.2, 1.75);
    ctx.audio.play("cards", { volume: 0.8 });
  }

  applyUpgrade(upgrade) {
    const { ctx } = this;
    this.owned[upgrade.id] = (this.owned[upgrade.id] || 0) + 1;
    upgrade.apply(this.mods);
    if (upgrade.repair) ctx.player.heal(999);
    ctx.ui.announce(upgrade.name, upgrade.text.toUpperCase(), "#5ef2ff", 1.8);
    this.state = "waveBreak";
    this.breakTimer = WAVES.breakSeconds;
  }

  gameOver() {
    const { ctx } = this;
    if (this.state === "gameover") return;
    this.state = "gameover";
    const { accuracy } = ctx.combat;
    const entry = { score: this.score, wave: this.wave, difficulty: ctx.settings.difficulty };
    const { list, place } = insertScore(this.scores, entry);
    this.scores = list;
    localStorage.setItem(STORAGE_KEYS.scores, JSON.stringify(list));
    ctx.audio.play("bigExplosion", { volume: 0.9 });
    this.clearField();
    ctx.rig.enterMenuMode();
    ctx.ui.setDesktopHud(false);
    ctx.ui.showMenu("gameover", {
      score: this.score,
      wave: this.wave,
      kills: this.kills,
      accuracy,
      place,
      rank: rank(this.wave, accuracy),
    });
    ctx.audio.playMusic("menu");
  }

  pause() {
    if (!this.isPlaying()) return;
    const { ctx } = this;
    this.resumeState = this.state;
    this.state = "paused";
    ctx.focus.stop();
    ctx.cards.setVisible(false);
    ctx.rig.enterMenuMode();
    ctx.ui.showMenu("pause");
  }

  resume() {
    if (this.state !== "paused") return;
    const { ctx } = this;
    this.state = this.resumeState || "playing";
    ctx.ui.hideMenu();
    ctx.ui.setDesktopHud(ctx.rig.kind === "desktop");
    ctx.cards.setVisible(true);
    ctx.rig.enterPlayMode();
  }

  togglePause() {
    if (this.state === "paused") this.resume();
    else this.pause();
  }

  update(dt) {
    const { ctx } = this;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }
    if (this.state === "playing") {
      ctx.waves.update(dt);
      if (ctx.waves.cleared) this.waveCleared();
    } else if (this.state === "waveBreak") {
      this.breakTimer -= dt;
      if (this.breakTimer > 0) return;
      if (this.upgradeDue) this.offerUpgrade();
      if (this.state === "waveBreak") this.nextWave();
    }
  }
}

/** One new enemy at a time, and tell the player how to beat it. */
const NEW_THREATS = {
  1: "HOLD THE OUTPOST",
  2: "GUNSHIPS: DODGE OR SHOOT THEIR ORBS",
  3: "STALKERS: SIDESTEP THE LEAP",
  4: "SNIPERS: MOVE WHEN THE LASER LOCKS",
  6: "HEAVIES INBOUND",
};
