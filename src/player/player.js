import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { DIFFICULTY, PLAYER } from "../config.js";
import { wrapAngle } from "../game/rules.js";

/**
 * Health, shield, rapid-fire timer and the on-face feedback: damage and heal flashes, a pulse when the
 * hull is critical, the comfort vignette while moving, and arcs that point at whatever hit you or is
 * sneaking up. Works with whichever camera is active (desktop or XR).
 */
export class Player {
  constructor(ctx) {
    this.ctx = ctx;
    this.head = new Vector3(0, PLAYER.eyeHeight, 0);
    this.chest = new Vector3(0, PLAYER.eyeHeight - PLAYER.torsoLength, 0);
    this.forward = new Vector3(0, 0, 1);
    this.standing = 0;
    this.health = PLAYER.maxHealth;
    this.shield = false;
    this.rapidFire = 0;
    this.invulnerable = 0;
    this.overlayMaterial = this.makeOverlay();
    this.flash = 0;
    this.flashColor = new Color3(1, 0, 0);
    this.comfort = 0;
    this.time = 0;
    this.hurtArc = this.makeArc("hurtArc", new Color3(1, 0.12, 0.08));
    this.threatArc = this.makeArc("threatArc", new Color3(1, 0.6, 0.15));
  }

  get maxHealth() {
    return PLAYER.maxHealth + this.ctx.game.mods.maxHealth;
  }

  /** A curved streak near the edge of view; rolling its pivot points it at a bearing. */
  makeArc(name, color) {
    const { scene } = this.ctx;
    const pivot = new TransformNode(`${name}Pivot`, scene);
    const material = new StandardMaterial(`${name}Mat`, scene);
    material.disableLighting = true;
    material.emissiveColor = color;
    material.opacityTexture = new Texture(`${import.meta.env.BASE_URL}assets/particles/slash_02.png`, scene);
    material.alphaMode = 1;
    material.fogEnabled = false;
    material.backFaceCulling = false;
    material.disableDepthWrite = true;
    const mesh = MeshBuilder.CreatePlane(name, { size: 0.24 }, scene);
    mesh.material = material;
    mesh.parent = pivot;
    mesh.position.y = 0.13;
    mesh.isPickable = false;
    mesh.renderingGroupId = 3;
    mesh.setEnabled(false);
    return { pivot, mesh, material, power: 0, bearing: 0 };
  }

  /** Bearing of a point relative to where the player looks: 0 ahead, + to the right. */
  bearingTo(point) {
    const yaw = Math.atan2(this.forward.x, this.forward.z);
    return wrapAngle(Math.atan2(point.x - this.head.x, point.z - this.head.z) - yaw);
  }

  updateArcs(dt) {
    const hurt = this.hurtArc;
    hurt.power = Math.max(0, hurt.power - dt * 1.1);

    // The closest robot outside the view, unless it's far enough away not to matter yet.
    const threat = this.threatArc;
    let nearest = 10;
    if (this.ctx.game.isPlaying()) {
      for (const enemy of this.ctx.enemies.targets()) {
        const distance = Vector3.Distance(enemy.center, this.head);
        const bearing = this.bearingTo(enemy.center);
        if (distance < nearest && Math.abs(bearing) > 0.95) {
          nearest = distance;
          threat.bearing = bearing;
        }
      }
    }
    const want = nearest < 10 ? 0.35 + (1 - nearest / 10) * 0.6 : 0;
    threat.power += (want - threat.power) * Math.min(1, dt * 6);

    for (const arc of [hurt, threat]) {
      arc.pivot.rotation.z = -arc.bearing;
      arc.material.alpha = arc.power;
      arc.mesh.setEnabled(arc.power > 0.03 && this.ctx.game.isPlaying());
    }
  }

  /** A quad 12 cm in front of the eyes, wide enough to cover a headset's full view, textured with a soft vignette; tinted per effect. */
  makeOverlay() {
    const { scene } = this.ctx;
    const size = 256;
    const texture = new DynamicTexture("vignetteTex", { width: size, height: size }, scene, false);
    const g = texture.getContext();
    const gradient = g.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.28);
    gradient.addColorStop(0, "rgba(255,255,255,0)");
    gradient.addColorStop(1, "rgba(255,255,255,1)");
    g.fillStyle = gradient;
    g.fillRect(0, 0, size, size);
    texture.update();
    texture.hasAlpha = true;

    const material = new StandardMaterial("overlayMat", scene);
    material.disableLighting = true;
    material.emissiveColor = new Color3(1, 0, 0);
    material.opacityTexture = texture;
    material.alpha = 0;
    material.disableDepthWrite = true;
    material.fogEnabled = false;
    material.backFaceCulling = false;

    this.overlay = MeshBuilder.CreatePlane("faceOverlay", { size: 0.6 }, scene);
    this.overlay.material = material;
    this.overlay.isPickable = false;
    this.overlay.renderingGroupId = 3;
    this.overlay.position.z = 0.12;
    return material;
  }

  attachToCamera(camera) {
    this.standing = 0;
    this.overlay.parent = camera;
    this.overlay.position.set(0, 0, 0.12);
    this.overlay.rotation.set(0, 0, 0);
    for (const arc of [this.hurtArc, this.threatArc]) {
      arc.pivot.parent = camera;
      arc.pivot.position.set(0, 0, 0.5);
    }
  }

  reset() {
    this.standing = 0;
    this.health = this.maxHealth;
    this.shield = false;
    this.rapidFire = 0;
    this.invulnerable = 0;
    this.flash = 0;
    this.hurtArc.power = 0;
  }

  /** Called every frame by the active rig with the real head pose. */
  setPose(head, forward) {
    this.head.copyFrom(head);
    this.standing = Math.max(this.standing, head.y); // full height this run, so ducking early still counts
    this.forward.copyFrom(forward);
    this.chest.set(head.x, head.y - PLAYER.torsoLength, head.z);
  }

  damage(amount, from) {
    const { ctx } = this;
    if (!ctx.game.isPlaying() || this.invulnerable > 0) return;
    if (from) {
      this.hurtArc.bearing = this.bearingTo(from);
      this.hurtArc.power = 1;
    }
    if (this.shield) {
      this.shield = false;
      this.invulnerable = PLAYER.invulnerableAfterHit;
      this.flashColor.set(0.3, 0.7, 1);
      this.flash = 0.8;
      ctx.fx.shield(from || this.head);
      ctx.audio.play("shieldBlock", { volume: 0.9 });
      ctx.rig.rumble(0.6, 120);
      return;
    }
    const taken = amount * DIFFICULTY[ctx.settings.difficulty].damage;
    this.health = Math.max(0, this.health - taken);
    this.invulnerable = PLAYER.invulnerableAfterHit;
    this.flashColor.set(1, 0.05, 0.02);
    this.flash = Math.min(1, 0.55 + taken / 30);
    ctx.audio.play("playerHurt", { volume: 1 });
    ctx.rig.rumble(1, 180);
    ctx.game.onPlayerHurt();
    if (this.health <= 0) ctx.game.gameOver();
  }

  heal(amount) {
    this.repair(amount);
    this.flashColor.set(0.2, 1, 0.45);
    this.flash = 0.5;
  }

  /** Restores hull without the green flash. */
  repair(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  giveShield() {
    this.shield = true;
    this.flashColor.set(0.3, 0.7, 1);
    this.flash = 0.6;
    this.ctx.audio.play("shieldUp");
  }

  /** `moving` (0..1) drives the comfort vignette when the setting is on. */
  update(dt, moving = 0) {
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    if (this.rapidFire > 0) this.rapidFire = Math.max(0, this.rapidFire - dt);
    this.flash = Math.max(0, this.flash - dt * 1.8);

    const wantComfort = this.ctx.settings.vignette ? moving : 0;
    this.comfort += (wantComfort - this.comfort) * Math.min(1, dt * 8);

    this.time += dt;
    this.updateArcs(dt);
    this.stride = (this.stride || 0) + dt * moving;
    if (this.stride > 0.36) {
      this.stride = 0;
      this.ctx.audio.play("step", { volume: 0.22 });
    }

    // One quad, one message at a time: a hit or heal, then critical hull, then Focus, then comfort.
    const { game, focus } = this.ctx;
    const material = this.overlayMaterial;
    const critical = game.isPlaying() && this.health <= this.maxHealth * 0.25;
    if (this.flash > 0.02) {
      material.emissiveColor.copyFrom(this.flashColor);
      material.alpha = this.flash;
    } else if (this.comfort > 0.25) {
      material.emissiveColor.set(0, 0, 0);
      material.alpha = this.comfort * 0.92;
    } else if (critical) {
      material.emissiveColor.set(0.9, 0.02, 0.02);
      material.alpha = 0.28 + Math.sin(this.time * 6) * 0.14;
    } else if (focus.active) {
      material.emissiveColor.set(0.1, 0.45, 1);
      material.alpha = 0.32;
    } else {
      material.emissiveColor.set(0, 0, 0);
      material.alpha = this.comfort * 0.92;
    }
    this.overlay.isVisible = material.alpha > 0.01;
  }
}
