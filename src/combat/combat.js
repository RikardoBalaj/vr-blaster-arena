import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { BLASTER, FOCUS, PLAYER, PROJECTILE } from "../config.js";
import { BOSS_CORE_RADIUS } from "../enemies/enemies.js";
import { InstanceBatch, tint } from "../fx/sprites.js";
import { distanceToSegment, raySphere } from "../game/rules.js";

const BOLT = new Color3(0.3, 0.95, 1);
const RAPID = new Color3(1, 0.6, 0.18);
const ARC = new Color3(0.65, 0.45, 1);
const ORB = new Color3(1, 0.22, 0.6);
const BOSS_ORB = new Color3(1, 0.45, 0.1);
const DEFLECTED = new Color3(0.35, 1, 0.75);
const UP = new Vector3(0, 0.4, 0);

/**
 * Resolves every shot in the game. Targets are plain spheres tested with maths instead of scene picking:
 * it's cheaper than ray-casting meshes, and one sorted hit list makes piercing shots simple.
 */
export class Combat {
  constructor(ctx) {
    this.ctx = ctx;
    this.stats = { fired: 0, hits: 0 };
    this.blasts = [];
    this.orbBatch = new InstanceBatch(ctx.scene, {
      name: "orb",
      mesh: MeshBuilder.CreateSphere("orbSource", { diameter: 2, segments: 8 }, ctx.scene),
      additive: false,
    }).hotCore(1, 0.6);
    this.orbs = Array.from({ length: 40 }, () => ({
      mesh: this.orbBatch.add(),
      halo: ctx.fx.glows.add(true),
      position: new Vector3(),
      velocity: new Vector3(),
      active: false,
    }));
  }

  // --- Player shots ----------------------------------------------------------------------------

  /**
   * One trigger pull. `aim` is the ray that decides what is hit; `muzzle` is only where the bolt is drawn
   * from. In VR they are the same ray; on desktop the aim comes from the crosshair.
   * Returns { hit, killed } so the gun that fired can give feedback in the right hand.
   */
  playerShot(aim, muzzle, rapid) {
    const { ctx } = this;
    const { mods } = ctx.game;
    const result = { hit: false, killed: false, utility: false };
    const bolts = 1 + mods.twin;
    for (let i = 0; i < bolts; i += 1) {
      const angle = (i - (bolts - 1) / 2) * 0.022;
      const { x, y, z } = aim.direction;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      this.bolt(aim.origin, new Vector3(x * cos + z * sin, y, z * cos - x * sin), muzzle, rapid, result);
    }
    // Accuracy counts trigger pulls, and picking up items or cards doesn't count either way.
    if (result.hit) this.stats.hits += 1;
    if (result.hit || !result.utility) this.stats.fired += 1;
    ctx.fx.muzzle(muzzle);
    ctx.audio.play(rapid ? "rapidShot" : "shot", { at: muzzle, volume: 0.5, rate: ctx.focus.active ? 0.8 : 1 });
    return result;
  }

  bolt(origin, direction, muzzle, rapid, result) {
    const { ctx } = this;
    const { mods } = ctx.game;
    const assist = ctx.settings.aimAssist ? Math.tan((BLASTER.aimAssist[ctx.rig.kind] * Math.PI) / 180) : 0;
    const reach = (center, radius) => {
      const grow = assist * Vector3.Distance(origin, center);
      return raySphere(origin, direction, center, radius + grow);
    };

    const hits = [];
    for (const enemy of ctx.enemies.targets()) {
      const t = reach(enemy.center, enemy.radius);
      const core = enemy.kind === "boss" ? raySphere(origin, direction, enemy.core, BOSS_CORE_RADIUS) : null;
      if (core !== null) hits.push({ t: core, enemy, weak: true });
      else if (t !== null) hits.push({ t, enemy });
    }
    for (const orb of this.orbs) {
      if (!orb.active || orb.delay > 0 || orb.reflected) continue;
      const t = reach(orb.position, orb.size + 0.08);
      if (t !== null) hits.push({ t, orb });
    }
    for (const item of ctx.pickups.items) {
      if (!item.active) continue;
      const t = reach(item.root.position, 0.3);
      if (t !== null) hits.push({ t, item });
    }
    const card = ctx.cards.raycast(origin, direction);
    if (card) hits.push(card);
    hits.sort((a, b) => a.t - b.t);

    let end = BLASTER.range;
    // The deck and the ground are both flat, so the floor is one plane.
    const floor = direction.y < -1e-4 ? -origin.y / direction.y : Infinity;
    let stopped = false;
    let pierce = mods.pierce;
    for (const hit of hits) {
      if (hit.t > floor) break;
      const at = origin.add(direction.scale(hit.t));
      if (hit.enemy) {
        result.hit = true;
        const crit = hit.weak || Math.random() < mods.crit;
        const killed = this.damageEnemy(hit.enemy, BLASTER.damage * mods.damage, { at, crit });
        result.killed = result.killed || killed;
        if (mods.chain && Math.random() < 0.35) this.arc(hit.enemy, at);
        if (pierce <= 0) {
          end = hit.t;
          stopped = true;
          break;
        }
        pierce -= 1;
      } else if (hit.orb) {
        result.hit = true;
        this.popOrb(hit.orb, true);
      } else if (hit.item) {
        result.utility = true;
        ctx.pickups.collect(hit.item);
      } else {
        result.utility = true;
        end = hit.t;
        stopped = true;
        ctx.cards.choose(hit.card);
        break;
      }
    }
    if (!stopped && floor < BLASTER.range) {
      end = floor;
      ctx.fx.sparks(origin.add(direction.scale(floor)), 6);
    }
    ctx.fx.tracer(muzzle, origin.add(direction.scale(end)), rapid ? RAPID : BOLT);
  }

  /** The only way robots lose health: feedback, scoring and on-kill effects all happen here, once. */
  damageEnemy(enemy, amount, { at = enemy.center, crit = false, blastDepth = 0 } = {}) {
    const { ctx } = this;
    if (!enemy.active || enemy.state === "dying") return false;
    const killed = enemy.hit(amount * (crit ? BLASTER.weakMultiplier : 1));
    ctx.fx.sparks(at, crit ? 22 : 10);
    ctx.audio.play("hit", { at, volume: 0.65, rate: crit ? 1.35 : 1 });
    if (crit && !killed) ctx.fx.popup(at.add(UP), "CRIT", "#ff9c3a", 0.7);
    if (!killed) return false;

    const heavy = enemy.kind === "boss" || enemy.kind === "walker" || enemy.elite;
    ctx.clock.hitStop(enemy.kind === "boss" ? 0.14 : heavy ? 0.07 : 0.025);
    ctx.fx.ring(enemy.center, enemy.eyeColor, enemy.radius * (heavy ? 7 : 5), 0.3);
    ctx.game.onEnemyKilled(enemy);
    const level = ctx.game.mods.volatile;
    if (level && blastDepth < 3) this.blasts.push({ position: enemy.center.clone(), delay: 0.16, level, depth: blastDepth + 1 });
    return true;
  }

  /** Arc Coils: lightning from a struck robot to its nearest neighbour. */
  arc(from, at) {
    const target = this.ctx.enemies.nearest(at, 6, from);
    if (!target) return;
    this.ctx.fx.tracer(at, target.center, ARC, 0.16);
    this.damageEnemy(target, 0.5 * this.ctx.game.mods.chain * this.ctx.game.mods.damage);
  }

  /** Volatile Cores: runs a beat after the kill so chain reactions ripple instead of happening at once. */
  updateBlasts(dt) {
    for (let i = this.blasts.length - 1; i >= 0; i -= 1) {
      const blast = this.blasts[i];
      blast.delay -= dt;
      if (blast.delay > 0) continue;
      this.blasts.splice(i, 1);
      const radius = 2 + blast.level * 0.6;
      this.ctx.fx.explosion(blast.position, 1.2);
      this.ctx.fx.ring(blast.position, BOSS_ORB, radius * 2, 0.35);
      this.ctx.audio.play("explosion", { at: blast.position, volume: 0.8 });
      for (const enemy of [...this.ctx.enemies.targets()]) {
        if (Vector3.Distance(enemy.center, blast.position) > radius + enemy.radius) continue;
        this.damageEnemy(enemy, 1.5 * blast.level, { blastDepth: blast.depth });
      }
    }
  }

  // --- Enemy orbs ------------------------------------------------------------------------------

  /** Orbs are slow and bright on purpose: the player should read them and lean, duck, shoot or parry. */
  enemyOrb(from, target, damage, { boss = false, delay = 0, homeOnFire = false } = {}) {
    const orb = this.orbs.find((o) => !o.active);
    if (!orb) return;
    orb.active = true;
    orb.reflected = null;
    orb.dodged = false;
    orb.closest = Infinity;
    orb.ttl = PROJECTILE.lifetime;
    orb.damage = damage;
    orb.delay = delay;
    orb.homeOnFire = homeOnFire;
    orb.speed = boss ? PROJECTILE.bossSpeed : PROJECTILE.speed;
    orb.size = PROJECTILE.radius * (boss ? 1.35 : 1);
    orb.color = boss ? BOSS_ORB : ORB;
    orb.position.copyFrom(from);
    this.aimOrb(orb, target);
    if (delay <= 0) this.launch(orb);
  }

  aimOrb(orb, target) {
    target.subtractToRef(orb.position, orb.velocity);
    orb.velocity.normalize().scaleInPlace(orb.speed);
  }

  launch(orb) {
    if (orb.homeOnFire) this.aimOrb(orb, this.ctx.player.head);
    this.paint(orb, orb.color);
    orb.mesh.position.copyFrom(orb.position);
    orb.halo.position.copyFrom(orb.position);
    orb.mesh.scaling.setAll(orb.size);
    orb.halo.scaling.setAll(orb.size * 6.5);
    orb.mesh.setEnabled(true);
    orb.halo.setEnabled(true);
    this.ctx.audio.play("enemyShot", { at: orb.position, volume: 0.5, rate: orb.speed > PROJECTILE.speed ? 0.8 : 1.15 });
  }

  paint(orb, color) {
    tint(orb.mesh, { r: 0.4 + color.r * 0.6, g: 0.4 + color.g * 0.6, b: 0.4 + color.b * 0.6 });
    tint(orb.halo, color, 1.1);
  }

  retire(orb) {
    orb.active = false;
    orb.mesh.setEnabled(false);
    orb.halo.setEnabled(false);
  }

  popOrb(orb, shotDown) {
    this.retire(orb);
    this.ctx.fx.burst("explosion", orb.position, 5);
    this.ctx.fx.ring(orb.position, orb.color, 1.1, 0.22);
    this.ctx.audio.play("orbPop", { at: orb.position, volume: 0.6 });
    if (shotDown) this.ctx.game.addScore(PROJECTILE.score, orb.position, false);
  }

  /** Bats an orb back at the nearest robot. */
  deflect(orb, hand) {
    const { ctx } = this;
    orb.reflected = ctx.enemies.nearest(orb.position, 40);
    orb.speed = 17;
    orb.ttl = 2.5;
    if (orb.reflected) this.aimOrb(orb, orb.reflected.center);
    else orb.velocity.scaleInPlace(-3);
    orb.reflected = orb.reflected || true;
    this.paint(orb, DEFLECTED);
    ctx.fx.ring(orb.position, DEFLECTED, 1.6, 0.25);
    ctx.audio.play("parry", { at: orb.position, volume: 1 });
    ctx.focus.add(FOCUS.perParry);
    ctx.clock.hitStop(0.05);
    ctx.game.addScore(PROJECTILE.parryScore, orb.position, false, "PARRY");
    ctx.rig.rumble(0.9, 90, hand);
  }

  update(dt) {
    this.updateBlasts(dt);
    const { player, rig, game } = this.ctx;
    const { head, chest } = player;
    const swings = rig.parryZones();
    for (const orb of this.orbs) {
      if (!orb.active) continue;
      if (orb.delay > 0) {
        orb.delay -= dt;
        if (orb.delay <= 0) this.launch(orb);
        continue;
      }
      orb.ttl -= dt;
      const enemy = orb.reflected;
      if (enemy?.active && enemy.state !== "dying") this.aimOrb(orb, enemy.center);
      orb.position.addInPlaceFromFloats(orb.velocity.x * dt, orb.velocity.y * dt, orb.velocity.z * dt);
      const p = orb.position;
      if (orb.ttl <= 0 || p.y < -0.2) {
        this.retire(orb);
        continue;
      }
      orb.mesh.position.copyFrom(p);
      orb.halo.position.copyFrom(p);
      orb.halo.scaling.setAll(orb.size * (6 + Math.sin(orb.ttl * 22) * 0.9));

      if (enemy) {
        if (enemy.active && Vector3.Distance(p, enemy.center) < enemy.radius + orb.size + 0.1) {
          this.popOrb(orb, false);
          this.damageEnemy(enemy, PROJECTILE.parryDamage * game.mods.damage, { at: p.clone() });
        }
        continue;
      }
      const swing = swings.find((zone) => Vector3.Distance(zone.position, p) < zone.radius + orb.size);
      if (swing) {
        this.deflect(orb, swing.hand);
        continue;
      }

      const miss = distanceToSegment(p, head, chest);
      if (miss < PLAYER.hitRadius + orb.size) {
        player.damage(orb.damage, p);
        this.popOrb(orb, false);
        continue;
      }
      orb.closest = Math.min(orb.closest, miss);
      // Reward a close dodge once the orb has actually gone past, not when the player first moves aside.
      const v = orb.velocity;
      const passed = v.x * (head.x - p.x) + v.z * (head.z - p.z) < 0;
      if (passed && !orb.dodged) {
        orb.dodged = true;
        if (orb.closest < PROJECTILE.nearMissRadius) game.onDodge(p);
      }
    }
  }

  clear() {
    this.blasts.length = 0;
    for (const orb of this.orbs) this.retire(orb);
  }

  resetStats() {
    this.stats.fired = 0;
    this.stats.hits = 0;
  }

  get accuracy() {
    return this.stats.fired ? this.stats.hits / this.stats.fired : 0;
  }
}
