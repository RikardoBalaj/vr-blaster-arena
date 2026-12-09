import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { ARENA, ENEMIES } from "../config.js";

const FLASH = new Color3(1, 1, 1);
const BOSS_TINT = new Color3(0.45, 0.02, 0.05);
const tmp = new Vector3();

function rand(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * One enemy. Four kinds share this class; `kind` picks the behaviour in update():
 *   rusher  – small flyer that weaves straight at your head and explodes on contact
 *   shooter – flyer that circles at range and lobs slow plasma orbs you can dodge or shoot
 *   walker  – heavy that walks to the deck edge and fires from its arm cannon
 *   boss    – a giant walker with a glowing weak point, orb volleys and rusher summons
 */
export class Enemy {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    this.cfg = ENEMIES[kind];
    this.flying = kind === "rusher" || kind === "shooter";

    const { root, animations } = ctx.models.spawnCharacter(this.cfg.model, this.cfg.height, this.flying ? "center" : "feet");
    this.root = root;
    this.anims = animations;
    this.materials = [];
    for (const mesh of root.getChildMeshes(false)) {
      if (mesh.material && !this.materials.includes(mesh.material)) this.materials.push(mesh.material);
    }
    for (const material of this.materials) {
      material.emissiveColor = material.emissiveColor || new Color3();
      material.emissiveColor.copyFrom(kind === "boss" ? BOSS_TINT : Color3.BlackReadOnly);
    }
    this.baseScale = root.scaling.x;

    // Invisible hit volumes: cheap to ray-test, unlike skinned meshes.
    this.hitbox = MeshBuilder.CreateSphere(`${kind}Hitbox`, { diameter: this.cfg.hitRadius * 2, segments: 6 }, ctx.scene);
    this.hitbox.isVisible = false;
    this.hitbox.isPickable = false;
    this.hitbox.metadata = { shootable: true, enemy: this };
    this.hitbox.parent = root;
    this.hitbox.scaling.setAll(1 / this.baseScale);
    this.hitbox.position.y = this.flying ? 0 : (this.cfg.height * 0.5) / this.baseScale;

    if (kind === "boss") {
      // Glowing core on the chest: shots there deal triple damage.
      this.weakPoint = MeshBuilder.CreateSphere("bossCore", { diameter: 0.9, segments: 12 }, ctx.scene);
      this.weakPoint.material = ctx.combat.coreMaterial;
      this.weakPoint.parent = root;
      this.weakPoint.scaling.setAll(1 / this.baseScale);
      this.weakPoint.position.set(0, (this.cfg.height * 0.62) / this.baseScale, (0.75) / this.baseScale);
      this.weakPoint.isPickable = false;
      this.weakPoint.metadata = { shootable: true, enemy: this, weak: true };
    }

    root.setEnabled(false);
    this.active = false;
  }

  spawn(position, wave) {
    this.active = true;
    this.state = "spawning";
    this.timer = 0;
    this.flash = 0;
    this.maxHp = this.kind === "boss" ? Math.round(this.cfg.hp * (1 + (wave - 5) * 0.12)) : this.cfg.hp + (this.kind === "walker" ? Math.floor(wave / 4) : 0);
    this.hp = this.maxHp;
    this.speed = this.cfg.speed * (1 + Math.min(wave, 15) * 0.025) * rand(0.9, 1.1);
    this.phase = Math.random() * Math.PI * 2;
    this.orbitDir = Math.random() < 0.5 ? -1 : 1;
    this.fireTimer = this.cfg.fireEvery ? rand(...this.cfg.fireEvery) * 0.7 : 0;
    this.attackCount = 0;
    this.velocity = Vector3.Zero();

    this.root.position.copyFrom(position);
    if (this.flying) this.root.position.y = rand(1.8, 3.2);
    this.root.scaling.setAll(this.baseScale * 0.01);
    this.root.setEnabled(true);
    this.faceTowards(this.ctx.player.head, 1);
    this.play(this.flying ? "Flying_Idle" : "Walk");
    this.ctx.audio.play("spawn", { at: position, volume: this.kind === "boss" ? 1 : 0.5 });
    this.ctx.fx.burst("pickup", position.add(new Vector3(0, 1, 0)), 16);
  }

  play(name, loop = true, speed = 1) {
    const group = this.anims[name];
    if (!group || this.currentAnim === group) return;
    this.currentAnim?.stop();
    group.start(loop, speed);
    this.currentAnim = group;
  }

  get center() {
    return this.hitbox.getAbsolutePosition();
  }

  faceTowards(target, amount) {
    const dx = target.x - this.root.position.x;
    const dz = target.z - this.root.position.z;
    const want = Math.atan2(dx, dz);
    let diff = want - this.root.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.root.rotation.y += diff * Math.min(1, amount);
  }

  update(dt) {
    if (!this.active) return;
    this.timer += dt;

    // Hit flash fades out.
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 8);
      const base = this.kind === "boss" ? BOSS_TINT : Color3.BlackReadOnly;
      for (const material of this.materials) Color3.LerpToRef(base, FLASH, this.flash, material.emissiveColor);
    }

    if (this.state === "spawning") {
      const t = Math.min(1, this.timer / 0.6);
      this.root.scaling.setAll(this.baseScale * (t < 1 ? 1 - Math.pow(1 - t, 3) : 1));
      if (t >= 1) {
        this.state = "active";
        this.timer = 0;
      }
      return;
    }

    if (this.state === "dying") {
      if (this.flying) this.root.position.y = Math.max(0.3, this.root.position.y - dt * 4);
      if (this.timer > (this.kind === "boss" ? 2.2 : 1.1)) {
        this.ctx.fx.explosion(this.center, this.kind === "boss" ? 3 : this.kind === "walker" ? 1.6 : 1);
        this.deactivate();
      }
      return;
    }

    const head = this.ctx.player.head;
    switch (this.kind) {
      case "rusher":
        this.updateRusher(dt, head);
        break;
      case "shooter":
        this.updateShooter(dt, head);
        break;
      default:
        this.updateWalker(dt, head);
    }
  }

  updateRusher(dt, head) {
    this.play("Fast_Flying");
    const pos = this.root.position;
    head.subtractToRef(pos, tmp);
    const dist = tmp.length();
    tmp.normalize();
    // Weave sideways so it's harder to hit, less as it gets close.
    const weave = Math.sin(this.timer * 3.2 + this.phase) * Math.min(1, dist / 6) * 1.4;
    const side = Vector3.Cross(tmp, Vector3.Up()).normalize();
    pos.addInPlace(tmp.scale(this.speed * dt)).addInPlace(side.scale(weave * dt));
    pos.y += Math.cos(this.timer * 2.4 + this.phase) * dt * 0.6;
    this.faceTowards(head, dt * 10);

    if (dist < 0.65) {
      this.ctx.player.damage(this.cfg.contactDamage, pos);
      this.ctx.fx.explosion(pos.clone(), 0.8);
      this.ctx.audio.play("explosion", { at: pos });
      this.deactivate();
    }
  }

  updateShooter(dt, head) {
    const pos = this.root.position;
    const flat = new Vector3(pos.x - head.x, 0, pos.z - head.z);
    const dist = flat.length();
    const want = 8.5 + Math.sin(this.phase) * 1.5;
    flat.normalize();
    const tangent = new Vector3(-flat.z, 0, flat.x).scale(this.orbitDir);
    const radial = flat.scale((want - dist) * 0.8);
    const targetY = 2.4 + Math.sin(this.timer * 0.9 + this.phase) * 0.9;
    const move = tangent.scale(this.speed * 0.55).add(radial);
    move.y = (targetY - pos.y) * 1.5;
    pos.addInPlace(move.scale(dt));
    this.faceTowards(head, dt * 6);

    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && dist < want + 4) {
      this.fireTimer = rand(...this.cfg.fireEvery);
      this.play("Headbutt", false);
      this.anims.Headbutt?.onAnimationGroupEndObservable.addOnce(() => this.play("Flying_Idle"));
      this.ctx.combat.enemyOrb(this.center.add(new Vector3(0, -0.1, 0)), head, this.cfg.orbDamage, false);
    }
  }

  updateWalker(dt, head) {
    const boss = this.kind === "boss";
    const pos = this.root.position;
    const flat = new Vector3(head.x - pos.x, 0, head.z - pos.z);
    const dist = flat.length();
    const stopAt = boss ? 13 : ARENA.deckRadius + 2.2 + (this.phase % 1.5);

    if (dist > stopAt) {
      flat.normalize();
      pos.addInPlace(flat.scale(this.speed * dt));
      this.play(boss ? "Walk" : "Run", true, boss ? 0.8 : 1);
      this.faceTowards(head, dt * 4);
      this.fireTimer -= dt * 0.5;
    } else {
      if (this.currentAnim === this.anims.Run || this.currentAnim === this.anims.Walk) this.play("Idle");
      this.faceTowards(head, dt * 3);
      this.fireTimer -= dt;
    }

    if (this.fireTimer <= 0) {
      this.fireTimer = rand(...this.cfg.fireEvery);
      this.attack(head, boss);
    }
  }

  attack(head, boss) {
    this.attackCount += 1;
    this.play("Weapon", false, boss ? 0.8 : 1.2);
    this.anims.Weapon?.onAnimationGroupEndObservable.addOnce(() => {
      if (this.state === "active") this.play("Idle");
    });
    const muzzle = this.root.position.add(new Vector3(0, this.cfg.height * 0.62, 0));
    const forward = new Vector3(Math.sin(this.root.rotation.y), 0, Math.cos(this.root.rotation.y));
    muzzle.addInPlace(forward.scale(this.cfg.height * 0.25));

    if (!boss) {
      this.ctx.combat.enemyOrb(muzzle, head, this.cfg.orbDamage, false);
      return;
    }

    if (this.attackCount % 3 === 0) {
      // Summon: two rushers burst out of the boss.
      this.ctx.waves.summon("rusher", 2, this.root.position);
      this.ctx.audio.play("bossAlarm", { at: muzzle });
      return;
    }
    // Volley: a fan of orbs, aimed so you have to step or duck, not just stand.
    const spread = this.attackCount % 2 === 0 ? 5 : 3;
    for (let i = 0; i < spread; i += 1) {
      const offset = (i - (spread - 1) / 2) * 0.9;
      const right = new Vector3(forward.z, 0, -forward.x);
      const target = head.add(right.scale(offset)).add(new Vector3(0, (i % 2) * 0.35 - 0.15, 0));
      this.ctx.combat.enemyOrb(muzzle.clone(), target, this.cfg.orbDamage, true, i * 0.08);
    }
  }

  /** Returns true if the hit killed it. */
  hit(damage, weak) {
    if (!this.active || this.state === "dying") return false;
    this.hp -= damage * (weak ? 3 : 1);
    this.flash = 1;
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    if (this.kind !== "rusher" && Math.random() < (this.kind === "boss" ? 0.12 : 0.35)) {
      this.play("HitReact", false);
      this.anims.HitReact?.onAnimationGroupEndObservable.addOnce(() => {
        if (this.state === "active") this.play(this.flying ? "Flying_Idle" : "Idle");
      });
    }
    return false;
  }

  die() {
    this.state = "dying";
    this.timer = 0;
    this.play("Death", false);
    this.hitbox.metadata.shootable = false;
    if (this.weakPoint) this.weakPoint.metadata.shootable = false;
    this.ctx.audio.play(this.kind === "boss" ? "bigExplosion" : "explosion", { at: this.center, volume: this.kind === "boss" ? 1 : 0.8 });
  }

  deactivate() {
    this.active = false;
    this.state = "inactive";
    this.currentAnim?.stop();
    this.currentAnim = null;
    this.root.setEnabled(false);
    this.hitbox.metadata.shootable = true;
    if (this.weakPoint) this.weakPoint.metadata.shootable = true;
  }
}

/** Keeps a pool of each enemy kind so spawning mid-fight never builds new skinned meshes. */
export class EnemyManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.pools = { rusher: [], shooter: [], walker: [], boss: [] };
    const warm = { rusher: 10, shooter: 6, walker: 4, boss: 1 };
    for (const [kind, count] of Object.entries(warm)) {
      for (let i = 0; i < count; i += 1) this.pools[kind].push(new Enemy(ctx, kind));
    }
  }

  spawn(kind, position, wave) {
    let enemy = this.pools[kind].find((e) => !e.active);
    if (!enemy) {
      enemy = new Enemy(this.ctx, kind);
      this.pools[kind].push(enemy);
    }
    enemy.spawn(position, wave);
    return enemy;
  }

  get alive() {
    let count = 0;
    for (const pool of Object.values(this.pools)) for (const e of pool) if (e.active && e.state !== "dying") count += 1;
    return count;
  }

  get boss() {
    return this.pools.boss.find((e) => e.active && e.state !== "dying") || null;
  }

  update(dt) {
    for (const pool of Object.values(this.pools)) for (const e of pool) e.update(dt);
  }

  clear() {
    for (const pool of Object.values(this.pools)) for (const e of pool) if (e.active) e.deactivate();
  }

  /** Every live enemy's hitbox — the combat raycast tests only these. */
  *targets() {
    for (const pool of Object.values(this.pools)) {
      for (const e of pool) {
        if (!e.active || e.state === "dying") continue;
        yield e;
      }
    }
  }
}
