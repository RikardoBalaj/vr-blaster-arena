import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { PLAYER } from "../config.js";

/**
 * Health, shield, rapid-fire timer and the on-face feedback (red damage vignette, blue shield
 * flash, comfort vignette while moving). Works with whichever camera is active (desktop or XR).
 */
export class Player {
  constructor(ctx) {
    this.ctx = ctx;
    this.head = new Vector3(0, PLAYER.eyeHeight, 0);
    this.chest = new Vector3(0, PLAYER.eyeHeight - PLAYER.torsoLength, 0);
    this.forward = new Vector3(0, 0, 1);
    this.health = PLAYER.maxHealth;
    this.shield = false;
    this.rapidFire = 0;
    this.invulnerable = 0;
    this.overlayMaterial = this.makeOverlay();
    this.flash = 0;
    this.flashColor = new Color3(1, 0, 0);
    this.comfort = 0;
  }

  /** A quad 12 cm in front of the eyes, textured with a soft vignette; tinted per effect. */
  makeOverlay() {
    const { scene } = this.ctx;
    const size = 256;
    const texture = new DynamicTexture("vignetteTex", { width: size, height: size }, scene, false);
    const g = texture.getContext();
    const gradient = g.createRadialGradient(size / 2, size / 2, size * 0.18, size / 2, size / 2, size * 0.5);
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

    this.overlay = MeshBuilder.CreatePlane("faceOverlay", { size: 0.34 }, scene);
    this.overlay.material = material;
    this.overlay.isPickable = false;
    this.overlay.renderingGroupId = 3;
    this.overlay.position.z = 0.12;
    return material;
  }

  attachToCamera(camera) {
    this.overlay.parent = camera;
    this.overlay.position.set(0, 0, 0.12);
    this.overlay.rotation.set(0, 0, 0);
  }

  reset() {
    this.health = PLAYER.maxHealth;
    this.shield = false;
    this.rapidFire = 0;
    this.invulnerable = 0;
    this.flash = 0;
  }

  /** Called every frame by the active rig with the real head pose. */
  setPose(head, forward) {
    this.head.copyFrom(head);
    this.forward.copyFrom(forward);
    this.chest.set(head.x, head.y - PLAYER.torsoLength, head.z);
  }

  damage(amount, from) {
    const { ctx } = this;
    if (!ctx.game.isPlaying() || this.invulnerable > 0) return;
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
    this.health = Math.max(0, this.health - amount);
    this.invulnerable = PLAYER.invulnerableAfterHit;
    this.flashColor.set(1, 0.05, 0.02);
    this.flash = Math.min(1, 0.55 + amount / 30);
    ctx.audio.play("playerHurt", { volume: 1 });
    ctx.rig.rumble(1, 180);
    ctx.game.onPlayerHurt(amount);
    if (this.health <= 0) ctx.game.gameOver();
  }

  heal(amount) {
    this.health = Math.min(PLAYER.maxHealth, this.health + amount);
    this.flashColor.set(0.2, 1, 0.45);
    this.flash = 0.5;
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

    // Damage/heal flash wins over the comfort vignette when both are showing.
    if (this.flash > 0.02) {
      this.overlayMaterial.emissiveColor.copyFrom(this.flashColor);
      this.overlayMaterial.alpha = this.flash;
    } else {
      this.overlayMaterial.emissiveColor.set(0, 0, 0);
      this.overlayMaterial.alpha = this.comfort * 0.92;
    }
    this.overlay.isVisible = this.overlayMaterial.alpha > 0.01;
  }
}
