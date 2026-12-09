import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Ray } from "@babylonjs/core/Culling/ray";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { BLASTER, PLAYER, PROJECTILE } from "../config.js";

const tmpA = new Vector3();
const tmpB = new Vector3();

/** Distance from point p to segment ab. */
function distanceToSegment(p, a, b) {
  b.subtractToRef(a, tmpA);
  p.subtractToRef(a, tmpB);
  const t = Math.max(0, Math.min(1, Vector3.Dot(tmpB, tmpA) / Math.max(tmpA.lengthSquared(), 1e-6)));
  return Vector3.Distance(p, a.add(tmpA.scale(t)));
}

/**
 * Resolves every shot in the game: the player's hitscan lasers, and the enemies' slow plasma orbs.
 * Orbs are deliberately slow and bright so the player can read them and dodge by leaning or ducking.
 */
export class Combat {
  constructor(ctx) {
    this.ctx = ctx;
    this.scene = ctx.scene;
    this.ray = new Ray(Vector3.Zero(), Vector3.Forward(), BLASTER.range);
    this.stats = { fired: 0, hits: 0 };

    this.orbMaterial = this.glowMaterial("orbMat", new Color3(1, 0.25, 0.55));
    this.bossOrbMaterial = this.glowMaterial("bossOrbMat", new Color3(1, 0.5, 0.1));
    this.coreMaterial = this.glowMaterial("coreMat", new Color3(1, 0.85, 0.2));
    this.orbs = [];
    for (let i = 0; i < 40; i += 1) this.orbs.push(this.makeOrb(i));
  }

  glowMaterial(name, color) {
    const material = new StandardMaterial(name, this.scene);
    material.disableLighting = true;
    material.emissiveColor = color;
    material.fogEnabled = false;
    return material;
  }

  makeOrb(i) {
    const mesh = MeshBuilder.CreateSphere(`orb${i}`, { diameter: PROJECTILE.radius * 2, segments: 10 }, this.scene);
    mesh.isPickable = false;
    mesh.metadata = { shootable: true, orb: null };
    const halo = MeshBuilder.CreatePlane(`orbHalo${i}`, { size: PROJECTILE.radius * 5 }, this.scene);
    halo.parent = mesh;
    halo.billboardMode = 7;
    halo.isPickable = false;
    halo.material = this.haloMaterial || (this.haloMaterial = this.makeHaloMaterial());
    mesh.setEnabled(false);
    const orb = { mesh, velocity: Vector3.Zero(), ttl: 0, damage: 0, delay: 0, active: false };
    mesh.metadata.orb = orb;
    return orb;
  }

  makeHaloMaterial() {
    const material = new StandardMaterial("orbHaloMat", this.scene);
    material.disableLighting = true;
    material.emissiveTexture = this.ctx.fx.textures.flare;
    material.opacityTexture = this.ctx.fx.textures.flare;
    material.emissiveColor = new Color3(1, 0.4, 0.7);
    material.alphaMode = 1; // additive
    material.backFaceCulling = false;
    material.fogEnabled = false;
    return material;
  }

  // --- Player shots ----------------------------------------------------------------------
  playerShot(origin, direction, rapid) {
    const { ctx } = this;
    this.stats.fired += 1;
    this.ray.origin.copyFrom(origin);
    this.ray.direction.copyFrom(direction);
    this.ray.length = BLASTER.range;

    const pick = this.scene.pickWithRay(
      this.ray,
      (mesh) => mesh.isEnabled() && (mesh.metadata?.shootable === true || mesh.isPickable === true)
    );

    let end = origin.add(direction.scale(BLASTER.range));
    if (pick?.hit && pick.pickedPoint) {
      end = pick.pickedPoint;
      let meta = pick.pickedMesh.metadata || {};
      // The Titan's core sits inside its body hitbox, so test it explicitly.
      const core = meta.enemy?.weakPoint;
      if (core && !meta.weak && core.isEnabled()) {
        const coreHit = this.ray.intersectsMesh(core, false);
        if (coreHit.hit) {
          meta = core.metadata;
          end = coreHit.pickedPoint;
        }
      }
      if (meta.enemy) {
        this.stats.hits += 1;
        const enemy = meta.enemy;
        const killed = enemy.hit(BLASTER.damage, meta.weak === true);
        ctx.fx.sparks(end, meta.weak ? 22 : 12);
        ctx.audio.play("hit", { at: end, volume: 0.7, rate: meta.weak ? 1.3 : 1 });
        ctx.rig.hitFeedback?.();
        if (meta.weak) ctx.fx.popup(end.add(new Vector3(0, 0.4, 0)), "CRIT", "#ff9c3a", 0.8);
        if (killed) ctx.game.onEnemyKilled(enemy);
      } else if (meta.orb) {
        this.stats.hits += 1;
        this.popOrb(meta.orb, true);
      } else if (meta.pickup) {
        ctx.pickups.collect(meta.pickup);
      } else {
        ctx.fx.sparks(end, 6);
      }
    }

    ctx.fx.tracer(origin, end, rapid);
    ctx.fx.muzzle(origin);
    ctx.audio.play(rapid ? "rapidShot" : "shot", { at: origin, volume: 0.55 });
  }

  // --- Enemy orbs -------------------------------------------------------------------------
  enemyOrb(from, target, damage, boss, delay = 0) {
    const orb = this.orbs.find((o) => !o.active);
    if (!orb) return;
    const speed = boss ? PROJECTILE.bossSpeed : PROJECTILE.speed;
    orb.active = true;
    orb.ttl = PROJECTILE.lifetime;
    orb.damage = damage;
    orb.delay = delay;
    orb.mesh.position.copyFrom(from);
    target.subtractToRef(from, orb.velocity);
    orb.velocity.normalize().scaleInPlace(speed);
    orb.mesh.material = boss ? this.bossOrbMaterial : this.orbMaterial;
    orb.mesh.scaling.setAll(boss ? 1.4 : 1);
    orb.mesh.setEnabled(delay <= 0);
    if (delay <= 0) this.ctx.audio.play("enemyShot", { at: from, volume: 0.5, rate: boss ? 0.8 : 1.15 });
  }

  popOrb(orb, shotDown) {
    orb.active = false;
    orb.mesh.setEnabled(false);
    this.ctx.fx.burst("explosion", orb.mesh.position, 6);
    this.ctx.audio.play("orbPop", { at: orb.mesh.position, volume: 0.6 });
    if (shotDown) {
      this.ctx.game.addScore(PROJECTILE.score, orb.mesh.position, false);
    }
  }

  update(dt) {
    const player = this.ctx.player;
    const head = player.head;
    const chest = player.chest;
    for (const orb of this.orbs) {
      if (!orb.active) continue;
      if (orb.delay > 0) {
        orb.delay -= dt;
        if (orb.delay <= 0) {
          orb.mesh.setEnabled(true);
          this.ctx.audio.play("enemyShot", { at: orb.mesh.position, volume: 0.4, rate: 0.85 });
        }
        continue;
      }
      orb.ttl -= dt;
      orb.mesh.position.addInPlace(orb.velocity.scale(dt));
      const p = orb.mesh.position;
      if (orb.ttl <= 0 || p.y < -0.2) {
        orb.active = false;
        orb.mesh.setEnabled(false);
        continue;
      }
      if (distanceToSegment(p, head, chest) < PLAYER.hitRadius + PROJECTILE.radius) {
        player.damage(orb.damage, p);
        this.popOrb(orb, false);
      }
    }
  }

  clear() {
    for (const orb of this.orbs) {
      orb.active = false;
      orb.mesh.setEnabled(false);
    }
  }

  resetStats() {
    this.stats.fired = 0;
    this.stats.hits = 0;
  }

  get accuracy() {
    return this.stats.fired ? this.stats.hits / this.stats.fired : 0;
  }
}
