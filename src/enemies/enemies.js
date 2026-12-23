import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { ARENA, DIFFICULTY, ELITE, ENEMIES } from "../config.js";
import { distanceToSegment, wrapAngle } from "../game/rules.js";
import { tint } from "../fx/sprites.js";

const DEG = Math.PI / 180;
const CORE_RADIUS = 0.6;
const CORE_REACH = 0.34; // how far the Titan's core sticks out in front, as a share of its height
const tmp = new Vector3();
const WARN = new Color3(1, 0.2, 0.12);
const LOCK = new Color3(1, 0.85, 0.5);
const CORE = new Color3(1, 0.75, 0.2);

const rand = (min, max) => min + Math.random() * (max - min);

/**
 * One robot. All kinds share spawning, hits and dying; `kind` picks the behaviour:
 *   rusher  – small flyer that weaves straight at your head and explodes on contact
 *   shooter – flyer that circles at range and lobs slow plasma orbs
 *   stalker – ground runner that stops at the deck edge, crouches, then leaps at you
 *   sniper  – keeps far out, paints you with a laser, locks, then fires: move after the lock
 *   walker  – armoured heavy that marches in and fires three-orb bursts
 *   boss    – the Titan: orb fans, summons, and a sweeping beam you have to duck under
 * Attack timing runs on timers, not animation events, so slow motion and fast simulated tests agree.
 */
export class Enemy {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    this.cfg = ENEMIES[kind];
    this.flying = !!this.cfg.flying;

    const { root, animations } = ctx.models.spawnCharacter(this.cfg.model, this.cfg.height, this.flying ? "center" : "feet");
    this.root = root;
    this.anims = animations;
    this.baseScale = root.scaling.x;
    this.bodyMaterials = [];
    this.eyeMaterials = [];
    for (const mesh of root.getChildMeshes(false)) {
      const { material } = mesh;
      if (!material) continue;
      const list = material.name.includes("Eye") ? this.eyeMaterials : this.bodyMaterials;
      if (!list.includes(material)) list.push(material);
    }
    this.eyeColor = Color3.FromArray(this.cfg.eye);
    for (const material of this.eyeMaterials) material.albedoColor = Color3.Black();

    root.setEnabled(false);
    this.active = false;
    this.center = new Vector3();
    this.core = new Vector3();
    this.beam = null;
  }

  spawn(position, wave, elite = false) {
    const difficulty = DIFFICULTY[this.ctx.settings.difficulty];
    this.active = true;
    this.elite = elite;
    this.state = "spawning";
    this.timer = 0;
    this.flash = 0;
    this.alert = 0;
    this.busy = 0;
    this.scale = this.baseScale * (elite ? ELITE.scale : 1);
    this.radius = this.cfg.hitRadius * (elite ? ELITE.scale : 1);
    this.height = this.cfg.height * (elite ? ELITE.scale : 1);
    const growth = this.kind === "boss" ? 1 + (wave / 5 - 1) * 0.55 : 1 + Math.max(0, wave - 4) * 0.05;
    this.maxHp = this.cfg.hp * growth * (elite ? ELITE.hp : 1);
    this.hp = this.maxHp;
    this.speed = this.cfg.speed * (1 + Math.min(wave, 15) * 0.02) * rand(0.9, 1.1) * difficulty.speed;
    this.phase = Math.random() * Math.PI * 2;
    this.orbitDir = Math.random() < 0.5 ? -1 : 1;
    this.fireTimer = this.cfg.fireEvery ? rand(...this.cfg.fireEvery) * 0.7 : 0;
    this.attackCount = 0;
    this.mode = "move";
    this.modeTime = 0;
    this.burst = 0;

    const hull = elite ? ELITE.tint : this.cfg.tint;
    for (const material of this.bodyMaterials) material.albedoColor.set(...hull);

    this.root.position.copyFrom(position);
    this.root.position.y = this.flying ? rand(1.8, 3) : 0;
    this.root.scaling.setAll(this.scale * 0.01);
    this.root.setEnabled(true);
    this.shadow = this.shadow || this.ctx.fx.shadows.add();
    this.halo = this.halo || this.ctx.fx.glows.add(true);
    if (this.kind === "boss") {
      this.coreMesh = this.coreMesh || this.ctx.combat.orbBatch.add();
      tint(this.coreMesh, { r: 1, g: 0.86, b: 0.5 });
      this.coreMesh.setEnabled(true);
    }
    this.shadow.setEnabled(true);
    this.halo.setEnabled(true);
    this.updateCenter();
    this.face(this.ctx.player.head, 1);
    this.play(this.flying ? "Idle" : "Walk");
    this.ctx.audio.play("spawn", { at: position, volume: this.kind === "boss" ? 1 : 0.5 });
    this.ctx.fx.ring(this.center, this.eyeColor, this.kind === "boss" ? 9 : 2.6, 0.45);
  }

  play(name, { loop = true, speed = 1, restart = false } = {}) {
    const group = this.anims[name] || (name === "Death" && this.anims.Dead);
    if (!group) {
      if (import.meta.env.DEV) console.warn(`${this.kind} has no "${name}" animation`);
      return;
    }
    if (this.currentAnim === group && !restart) return;
    this.currentAnim?.stop();
    group.start(loop, speed);
    this.currentAnim = group;
  }

  /** Plays a one-off attack animation and keeps the base animation from replacing it until it's done. */
  act(name, seconds, speed = 1) {
    this.busy = seconds;
    this.play(name, { loop: false, speed, restart: true });
  }

  /** Base animation, ignored while an attack is still playing. */
  idle(name, speed = 1) {
    if (this.busy <= 0) this.play(name, { speed });
  }

  updateCenter() {
    const p = this.root.position;
    this.center.set(p.x, p.y + (this.flying ? 0 : this.height * (this.kind === "boss" ? 0.42 : 0.55)), p.z);
    if (this.kind === "boss") {
      const yaw = this.root.rotation.y;
      this.core.set(p.x + Math.sin(yaw) * this.height * CORE_REACH, p.y + this.height * 0.42, p.z + Math.cos(yaw) * this.height * CORE_REACH);
    }
  }

  face(target, amount) {
    const want = Math.atan2(target.x - this.root.position.x, target.z - this.root.position.z);
    this.root.rotation.y += wrapAngle(want - this.root.rotation.y) * Math.min(1, amount);
  }

  forward() {
    return new Vector3(Math.sin(this.root.rotation.y), 0, Math.cos(this.root.rotation.y));
  }

  /** Where shots leave the robot. */
  muzzle() {
    return this.center.add(this.forward().scale(this.radius * 0.9)).addInPlaceFromFloats(0, this.height * 0.1, 0);
  }

  update(dt) {
    if (!this.active) return;
    this.timer += dt;
    this.modeTime += dt;
    this.busy = Math.max(0, this.busy - dt);

    if (this.state === "spawning") {
      const t = Math.min(1, this.timer / 0.6);
      this.root.scaling.setAll(this.scale * (1 - Math.pow(1 - t, 3)));
      if (t >= 1) {
        this.state = "active";
        this.timer = 0;
      }
    } else if (this.state === "dying") {
      this.updateDying(dt);
      if (!this.active) return;
    } else {
      const { head } = this.ctx.player;
      this.alert = Math.max(0, this.alert - dt * 2.5);
      if (this.kind === "rusher") this.updateRusher(dt, head);
      else if (this.kind === "shooter") this.updateShooter(dt, head);
      else if (this.kind === "stalker") this.updateStalker(dt, head);
      else if (this.kind === "sniper") this.updateSniper(dt, head);
      else if (this.kind === "walker") this.updateWalker(dt, head);
      else this.updateBoss(dt, head);
      if (!this.active) return;
    }
    this.updateCenter();
    this.updateLook(dt);
  }

  updateLook(dt) {
    this.flash = Math.max(0, this.flash - dt * 9);
    const heat = this.flash * 0.6;
    for (const material of this.bodyMaterials) material.emissiveColor.set(heat, heat, heat);
    const alive = this.state !== "dying";
    const glow = alive ? 0.9 + this.alert * 1.6 + Math.sin(this.timer * 5 + this.phase) * 0.15 : 0.1;
    for (const material of this.eyeMaterials) this.eyeColor.scaleToRef(glow, material.emissiveColor);

    const yaw = this.root.rotation.y;
    const out = this.radius * 0.95;
    this.halo.position.set(this.center.x + Math.sin(yaw) * out, this.center.y, this.center.z + Math.cos(yaw) * out);
    if (this.kind === "boss") {
      this.halo.position.copyFrom(this.core);
      const beat = Math.sin(this.timer * 6);
      this.halo.scaling.setAll(4 + beat * 0.4);
      tint(this.halo, CORE, alive ? 0.9 : 0.1);
      this.coreMesh.position.copyFrom(this.core);
      this.coreMesh.scaling.setAll(CORE_RADIUS * (alive ? 0.8 + beat * 0.05 : 0.01));
    } else {
      this.halo.scaling.setAll(this.radius * (1.9 + this.alert * 2.2));
      tint(this.halo, this.eyeColor, glow * 0.45);
    }

    const p = this.root.position;
    const onDeck = Math.max(Math.abs(p.x), Math.abs(p.z)) < 6;
    this.shadow.position.set(p.x, onDeck ? 0.025 : 0.005, p.z);
    this.shadow.scaling.setAll(this.radius * 4.4 * Math.max(0.4, 1 - Math.max(0, p.y) * 0.12));
  }

  updateDying(dt) {
    const p = this.root.position;
    if (this.flying) {
      p.y = Math.max(0.2, p.y - dt * (1 + this.timer * 9));
      this.root.rotation.y += dt * 9;
    }
    const heavy = this.kind === "boss";
    if (heavy && (this.boomTimer -= dt) <= 0) {
      this.boomTimer = 0.28;
      const at = this.center.add(new Vector3(rand(-1.6, 1.6), rand(-1.4, 2), rand(-1.6, 1.6)));
      this.ctx.fx.explosion(at, 1.2);
      this.ctx.audio.play("explosion", { at, volume: 0.8 });
    }
    if (this.timer > (heavy ? 2.4 : this.flying ? 0.45 : 0.75)) {
      this.ctx.fx.explosion(this.center, heavy ? 3.4 : this.kind === "walker" ? 1.7 : 1);
      this.ctx.audio.play(heavy ? "bigExplosion" : "explosion", { at: this.center, volume: heavy ? 1 : 0.75 });
      this.deactivate();
    }
  }

  // --- Behaviours ------------------------------------------------------------------------------

  updateRusher(dt, head) {
    this.idle("Run");
    const pos = this.root.position;
    head.subtractToRef(pos, tmp);
    const dist = tmp.length();
    tmp.normalize();
    // Weave sideways so it's harder to hit, less as it gets close.
    const weave = Math.sin(this.timer * 3.2 + this.phase) * Math.min(1, dist / 6) * 1.4;
    pos.x += (tmp.x * this.speed + tmp.z * weave) * dt;
    pos.z += (tmp.z * this.speed - tmp.x * weave) * dt;
    pos.y += (tmp.y * this.speed + Math.cos(this.timer * 2.4 + this.phase) * 0.6) * dt;
    this.face(head, dt * 10);
    this.alert = Math.max(this.alert, 1 - dist / 5);

    if (dist < 0.65) {
      this.ctx.player.damage(this.cfg.contactDamage, pos);
      this.ctx.fx.explosion(pos.clone(), 0.8);
      this.ctx.audio.play("explosion", { at: pos });
      this.deactivate();
    }
  }

  updateShooter(dt, head) {
    const pos = this.root.position;
    let dx = pos.x - head.x;
    let dz = pos.z - head.z;
    const dist = Math.hypot(dx, dz) || 1;
    dx /= dist;
    dz /= dist;
    const want = 8.5 + Math.sin(this.phase) * 1.5;
    const radial = (want - dist) * 0.8;
    const around = this.speed * 0.55 * this.orbitDir;
    pos.x += (dx * radial - dz * around) * dt;
    pos.z += (dz * radial + dx * around) * dt;
    pos.y += (2.4 + Math.sin(this.timer * 0.9 + this.phase) * 0.9 - pos.y) * 1.5 * dt;
    this.face(head, dt * 6);
    this.idle("Idle");

    this.fireTimer -= dt;
    if (this.fireTimer < 0.45) this.alert = 1; // the eye flares just before it fires
    if (this.fireTimer <= 0 && dist < want + 4) {
      this.fireTimer = rand(...this.cfg.fireEvery);
      this.act("Shoot", 0.5);
      this.ctx.combat.enemyOrb(this.muzzle(), head, this.cfg.orbDamage);
    }
  }

  updateStalker(dt, head) {
    const pos = this.root.position;
    const dist = Math.hypot(head.x - pos.x, head.z - pos.z);
    if (this.mode === "move") {
      this.face(head, dt * 7);
      if (dist > 6.5) {
        const zig = Math.sin(this.timer * 2.6 + this.phase) * 0.5;
        const yaw = this.root.rotation.y + zig;
        pos.x += Math.sin(yaw) * this.speed * dt;
        pos.z += Math.cos(yaw) * this.speed * dt;
        this.idle("Run", 1.25);
      } else if (this.modeTime > 0.5) {
        this.setMode("crouch");
        this.act("Idle", 0.6);
        this.ctx.audio.play("windup", { at: this.center, volume: 0.6, rate: 1.4 });
      }
    } else if (this.mode === "crouch") {
      this.alert = 1;
      this.face(head, dt * 9);
      if (this.modeTime > 0.6) {
        // Commit to where the head is now: step aside and it sails past.
        this.leapFrom = pos.clone();
        const flat = new Vector3(head.x - pos.x, 0, head.z - pos.z);
        const reach = flat.length() + 1.6;
        this.leapTo = pos.add(flat.normalize().scale(reach));
        this.leapHeight = Math.max(0.5, head.y - this.height * 0.35);
        this.setMode("leap");
        this.act("Jump", 0.8, 1.1);
      }
    } else if (this.mode === "leap") {
      this.alert = 1;
      const t = Math.min(1, this.modeTime / 0.8);
      pos.x = this.leapFrom.x + (this.leapTo.x - this.leapFrom.x) * t;
      pos.z = this.leapFrom.z + (this.leapTo.z - this.leapFrom.z) * t;
      pos.y = Math.sin(t * Math.PI) * this.leapHeight;
      this.updateCenter();
      if (!this.bit && distanceToSegment(this.center, head, this.ctx.player.chest) < this.radius + 0.2) {
        this.bit = true;
        this.ctx.player.damage(this.cfg.contactDamage, this.center);
      }
      if (t >= 1) {
        pos.y = 0;
        this.bit = false;
        this.setMode("recover");
      }
    } else if (this.modeTime > 0.9) {
      // After landing it scrambles back out to leaping distance.
      this.setMode("retreat");
    } else {
      this.idle("Idle");
    }
    if (this.mode === "retreat") {
      const away = Math.atan2(pos.x - head.x, pos.z - head.z);
      this.root.rotation.y += wrapAngle(away - this.root.rotation.y) * Math.min(1, dt * 8);
      pos.x += Math.sin(away) * this.speed * dt;
      pos.z += Math.cos(away) * this.speed * dt;
      this.idle("Run", 1.25);
      if (dist > 5.5) this.setMode("move");
    }
  }

  setMode(mode) {
    this.mode = mode;
    this.modeTime = 0;
  }

  updateSniper(dt, head) {
    const pos = this.root.position;
    const dist = Math.hypot(head.x - pos.x, head.z - pos.z);
    if (this.mode === "move") {
      this.face(head, dt * 5);
      if (dist > 14) {
        const f = this.forward();
        pos.addInPlace(f.scaleInPlace(this.speed * dt));
        this.idle("Walk", 1.2);
      } else {
        // Slow sidestep between shots.
        const f = this.forward();
        pos.x += f.z * this.orbitDir * this.speed * 0.35 * dt;
        pos.z -= f.x * this.orbitDir * this.speed * 0.35 * dt;
        this.idle("Walk", 0.7);
        this.fireTimer -= dt;
        if (this.fireTimer <= 0) {
          this.setMode("aim");
          this.aim = head.clone();
          this.beam = this.ctx.fx.beams.take();
          this.ctx.audio.play("windup", { at: this.center, volume: 0.9 });
        }
      }
      return;
    }

    this.idle("Idle");
    const from = this.muzzle();
    const chest = this.ctx.player.chest;
    if (this.mode === "aim") {
      this.face(head, dt * 6);
      this.alert = 0.6;
      // The dot trails your movement a little, then locks.
      tmp.copyFrom(head).addInPlace(chest).scaleInPlace(0.5);
      Vector3.LerpToRef(this.aim, tmp, Math.min(1, dt * 6), this.aim);
      this.drawBeam(from, this.aim, 0.012, WARN, 0.55 + Math.sin(this.modeTime * 26) * 0.25);
      if (this.modeTime > 1.3) {
        this.setMode("lock");
        this.ctx.audio.play("lock", { at: this.center, volume: 1 });
      }
    } else if (this.mode === "lock") {
      this.alert = 1.4;
      this.drawBeam(from, this.aim, 0.03, LOCK, 1);
      if (this.modeTime > 0.42) {
        this.setMode("fire");
        this.act("Shoot", 0.5);
        this.ctx.audio.play("beam", { at: from, volume: 0.9 });
        const dir = this.aim.subtract(from).normalize();
        const end = from.add(dir.scale(45));
        const middle = head.add(chest).scaleInPlace(0.5);
        const miss = Math.min(...[head, middle, chest].map((p) => distanceToSegment(p, from, end)));
        if (miss < 0.3) this.ctx.player.damage(this.cfg.beamDamage, from);
        else if (miss < 1.1) this.ctx.game.onDodge(head);
      }
    } else {
      const fade = 1 - this.modeTime / 0.28;
      if (fade > 0) this.drawBeam(from, this.aim, 0.09 * fade, WARN, 1.5 * fade);
      else {
        this.dropBeam();
        this.fireTimer = rand(...this.cfg.fireEvery);
        this.orbitDir *= -1;
        this.setMode("move");
      }
    }
  }

  /** Stretches this robot's beam from `from` through `through` and well past it. */
  drawBeam(from, through, width, color, power) {
    if (!this.beam) this.beam = this.ctx.fx.beams.take();
    const dir = through.subtract(from).normalize();
    this.ctx.fx.stretch(this.beam, from, from.add(dir.scale(45)), width, color, power);
  }

  dropBeam() {
    this.beam?.setEnabled(false);
    this.beam = null;
  }

  updateWalker(dt, head) {
    const pos = this.root.position;
    const dist = Math.hypot(head.x - pos.x, head.z - pos.z);
    const stopAt = ARENA.deckRadius + 2.4 + (this.phase % 1.5);
    this.face(head, dt * 3);
    if (dist > stopAt) {
      pos.addInPlace(this.forward().scaleInPlace(this.speed * dt));
      this.idle("Walk", 1.3);
      this.fireTimer -= dt * 0.6;
    } else {
      this.idle("Idle");
      this.fireTimer -= dt;
    }
    if (this.fireTimer < 0.6) this.alert = 1;
    if (this.fireTimer <= 0) {
      this.fireTimer = rand(...this.cfg.fireEvery);
      this.act("Attack", 0.9);
      for (let i = 0; i < 3; i += 1) this.ctx.combat.enemyOrb(this.muzzle(), head, this.cfg.orbDamage, { delay: i * 0.28, homeOnFire: true });
    }
  }

  // --- The Titan -------------------------------------------------------------------------------

  get bossPhase() {
    const ratio = this.hp / this.maxHp;
    return ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
  }

  updateBoss(dt, head) {
    const pos = this.root.position;
    const dist = Math.hypot(head.x - pos.x, head.z - pos.z);
    if (this.bossPhase !== this.lastPhase) {
      if (this.lastPhase && this.bossPhase > this.lastPhase) {
        this.ctx.fx.ring(this.center, WARN, 14, 0.7);
        this.ctx.audio.play("bossAlarm", { at: this.center, volume: 1 });
        this.ctx.ui.announce(this.bossPhase === 2 ? "BEAM ARMED" : "TITAN ENRAGED", this.bossPhase === 2 ? "DUCK UNDER THE SWEEP" : "FINISH IT", "#ff4d5e", 2.2);
        if (this.mode === "move") this.fireTimer = 1;
      }
      this.lastPhase = this.bossPhase;
    }

    if (this.mode === "charge" || this.mode === "sweep") {
      this.updateSweep(dt, head);
      return;
    }
    this.face(head, dt * 2.5);
    if (dist > 13) {
      pos.addInPlace(this.forward().scaleInPlace(this.speed * dt));
      this.idle("Walk", 0.7);
      this.fireTimer -= dt * 0.5;
    } else {
      this.idle("Idle", 0.7);
      this.fireTimer -= dt * (this.bossPhase === 3 ? 1.5 : 1);
    }
    if (this.fireTimer < 0.5) this.alert = 1;
    if (this.fireTimer <= 0) this.bossAttack(head);
  }

  bossAttack(head) {
    this.attackCount += 1;
    this.fireTimer = rand(...this.cfg.fireEvery);
    const turn = this.attackCount % 4;
    if (this.bossPhase >= 2 && turn % 2 === 0) {
      this.setMode("charge");
      // The beam sits just under standing eye level, so any real duck clears it.
      this.sweepY = this.ctx.player.standing - 0.06;
      this.sweepDir = Math.random() < 0.5 ? -1 : 1;
      this.sweepHit = false;
      this.act("Idle", 4);
      this.ctx.audio.play("bossAlarm", { at: this.center, volume: 1 });
      this.ctx.ui.announce("DUCK!", "", "#ff4d5e", 1.3);
      return;
    }
    if (turn === 3) {
      this.act("Attack", 1, 0.8);
      this.ctx.waves.summon("rusher", this.bossPhase + 1, pos2(this.root.position, this.forward(), 2.5));
      this.ctx.audio.play("bossAlarm", { at: this.center });
      return;
    }
    // A fan of orbs, aimed so you have to step or duck, not just stand.
    this.act("Shoot", 0.9, 0.8);
    const count = turn === 1 ? 5 : 7;
    const f = this.forward();
    const muzzle = this.muzzle();
    for (let i = 0; i < count; i += 1) {
      const offset = (i - (count - 1) / 2) * 0.8;
      const target = head.add(new Vector3(f.z * offset, (i % 2) * 0.35 - 0.15, -f.x * offset));
      this.ctx.combat.enemyOrb(muzzle, target, this.cfg.orbDamage, { boss: true, delay: i * 0.08 });
    }
  }

  updateSweep(dt, head) {
    this.alert = 1.4;
    const from = this.core;
    const bearing = Math.atan2(head.x - from.x, head.z - from.z);
    const range = Math.hypot(head.x - from.x, head.z - from.z);
    const arc = 34 * DEG;
    if (this.mode === "charge") {
      this.face(head, dt * 3);
      this.sweepBearing = bearing;
      const flicker = 0.5 + Math.sin(this.modeTime * 40) * 0.3;
      this.aimSweep(from, bearing - arc * this.sweepDir, range, 0.03, flicker);
      if (this.modeTime > 1.15) {
        this.setMode("sweep");
        this.ctx.audio.play("beam", { at: from, volume: 1, rate: 0.6 });
        this.sweepAngle = this.sweepBearing - arc * this.sweepDir;
      }
      return;
    }
    const before = wrapAngle(this.sweepAngle - bearing);
    this.sweepAngle += this.sweepDir * ((arc * 2) / 1.5) * dt;
    const after = wrapAngle(this.sweepAngle - bearing);
    this.aimSweep(from, this.sweepAngle, range, 0.16, 1.6);
    const crossed = before * after <= 0 || Math.abs(after) * range < 0.2;
    if (crossed && !this.sweepHit) {
      this.sweepHit = true;
      if (head.y + 0.08 > this.sweepY) this.ctx.player.damage(this.cfg.sweepDamage, from);
      else this.ctx.game.onDodge(head);
    }
    if (this.modeTime > 1.5) {
      this.dropBeam();
      this.busy = 0;
      this.setMode("move");
    }
  }

  aimSweep(from, angle, range, width, power) {
    tmp.set(from.x + Math.sin(angle) * range, this.sweepY, from.z + Math.cos(angle) * range);
    this.drawBeam(from, tmp, width, WARN, power);
  }

  // --- Damage ----------------------------------------------------------------------------------

  /** Takes damage; returns true if that killed it. Scoring and side effects belong to Combat.damageEnemy. */
  hit(amount) {
    if (!this.active || this.state === "dying") return false;
    this.hp -= amount;
    this.flash = 1;
    if (this.hp > 0) return false;
    this.state = "dying";
    this.timer = 0;
    this.boomTimer = 0;
    this.dropBeam();
    this.play("Death", { loop: false, speed: this.kind === "boss" ? 0.5 : 1.4 });
    return true;
  }

  deactivate() {
    this.active = false;
    this.state = "inactive";
    this.lastPhase = 0;
    this.bit = false;
    this.dropBeam();
    this.currentAnim?.stop();
    this.currentAnim = null;
    this.root.setEnabled(false);
    this.shadow?.setEnabled(false);
    this.halo?.setEnabled(false);
    this.coreMesh?.setEnabled(false);
  }
}

const pos2 = (p, f, d) => new Vector3(p.x + f.x * d, 0, p.z + f.z * d);
export const BOSS_CORE_RADIUS = CORE_RADIUS;

const WARM = { rusher: 8, shooter: 5, stalker: 4, sniper: 3, walker: 4, boss: 1 };

/** Keeps a pool of each enemy kind so spawning mid-fight never builds new skinned meshes. */
export class EnemyManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.pools = {};
    for (const [kind, count] of Object.entries(WARM)) {
      this.pools[kind] = Array.from({ length: count }, () => new Enemy(ctx, kind));
    }
    this.all = Object.values(this.pools).flat();
  }

  spawn(kind, position, wave, elite = false) {
    let enemy = this.pools[kind].find((e) => !e.active);
    if (!enemy) {
      enemy = new Enemy(this.ctx, kind);
      this.pools[kind].push(enemy);
      this.all.push(enemy);
    }
    enemy.spawn(position, wave, elite);
    return enemy;
  }

  /** Every robot that can still be shot. */
  *targets() {
    for (const e of this.all) if (e.active && e.state !== "dying") yield e;
  }

  get alive() {
    let count = 0;
    for (const e of this.all) if (e.active && e.state !== "dying") count += 1;
    return count;
  }

  get boss() {
    return this.pools.boss.find((e) => e.active && e.state !== "dying") || null;
  }

  nearest(point, range, except = null) {
    let best = null;
    let bestDistance = range;
    for (const e of this.targets()) {
      if (e === except) continue;
      const d = Vector3.Distance(point, e.center);
      if (d < bestDistance) {
        best = e;
        bestDistance = d;
      }
    }
    return best;
  }

  update(dt) {
    for (const e of this.all) e.update(dt);
  }

  clear() {
    for (const e of this.all) if (e.active) e.deactivate();
  }
}
