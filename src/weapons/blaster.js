import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { BLASTER } from "../config.js";

const FORWARD = new Vector3(0, 0, 1);
const HOT = new Color3(1, 0.18, 0.05);

/**
 * One hand-held blaster: heat and overheat, hold-to-fire, recoil. Runs on real time, so in Focus the
 * guns keep their full fire rate while the world crawls.
 * Combat decides what a shot hits; the blaster only knows where it points.
 */
export class Blaster {
  constructor(ctx, { modelKey, name, length = 0.26 }) {
    this.ctx = ctx;
    this.name = name;
    this.root = new TransformNode(`${name}Root`, ctx.scene);
    this.recoilNode = new TransformNode(`${name}Recoil`, ctx.scene);
    this.recoilNode.parent = this.root;

    const { models } = ctx;
    // The Quaternius guns point along X; turn the barrel onto +Z, the controller's forward axis.
    const model = models.spawnCharacter(modelKey, 1, "center").root;
    const bounds = models.measure(modelKey);
    const scale = length / (bounds.max.x - bounds.min.x);
    const height = (bounds.max.y - bounds.min.y) * scale;
    model.scaling.setAll(scale);
    model.rotation.y = Math.PI / 2;
    model.parent = this.recoilNode;
    // The handle is at the back: push the gun forward and up so the hand closes around it.
    model.position.set(0, height * 0.28, length * 0.34);
    this.model = model;

    this.materials = [];
    for (const mesh of model.getChildMeshes(false)) {
      mesh.isPickable = false;
      mesh.renderingGroupId = 1;
      mesh.alwaysSelectAsActiveMesh = true;
      if (mesh.material && !this.materials.includes(mesh.material)) this.materials.push(mesh.material);
    }
    for (const material of this.materials) {
      material.emissiveColor = material.emissiveColor || new Color3();
    }

    this.muzzle = new TransformNode(`${name}Muzzle`, ctx.scene);
    this.muzzle.parent = this.recoilNode;
    this.muzzle.position.set(0, height * 0.28 + height * 0.18, length * 0.86);

    this.heat = 0;
    this.overheated = false;
    this.triggerHeld = false;
    this.cooldown = 0;
    this.pendingShot = false;
    this.recoil = 0;
    this.enabled = true;
    this.onFire = null; // set by the rig: haptics etc.
    this.onHit = null; // (killed) => feedback for the hand that fired
    this.aim = null; // desktop: () => ray through the crosshair. VR aims down the barrel.
  }

  get heatRatio() {
    return Math.min(1, this.heat / BLASTER.overheatAt);
  }

  setTrigger(held) {
    // A press always produces a shot on the next frame, even if it is released before then.
    if (held && !this.triggerHeld) this.pendingShot = true;
    this.triggerHeld = held;
  }

  /** Drops the trigger and any queued shot, so a click made before a menu can't fire after it. */
  release() {
    this.triggerHeld = false;
    this.pendingShot = false;
  }

  update(dt) {
    const rapid = this.ctx.player.rapidFire > 0;
    const { mods } = this.ctx.game;
    this.cooldown -= dt;
    this.heat = Math.max(0, this.heat - BLASTER.coolPerSecond * dt * (this.triggerHeld ? 0.45 : 1));
    if (this.overheated && this.heat <= BLASTER.overheatRecoverAt) this.overheated = false;

    const wantsShot = this.triggerHeld || this.pendingShot;
    if (this.enabled && wantsShot && this.cooldown <= 0 && !this.overheated && this.ctx.game.canShoot()) {
      this.pendingShot = false;
      this.fire(rapid);
      this.cooldown = (rapid ? BLASTER.rapidFireInterval : BLASTER.fireInterval) / mods.fireRate;
    }

    // Recoil: kick back and up, ease out.
    this.recoil = Math.max(0, this.recoil - dt * 9);
    const k = this.recoil * this.recoil;
    this.recoilNode.position.set(0, k * 0.012, -k * 0.045);
    this.recoilNode.rotation.x = -k * 0.22;

    // Heat glow: the gun turns red as it heats up.
    const glow = this.overheated ? 0.55 + Math.sin(performance.now() * 0.02) * 0.25 : Math.max(0, this.heatRatio - 0.45) * 0.9;
    for (const material of this.materials) {
      Color3.LerpToRef(Color3.BlackReadOnly, HOT, glow, material.emissiveColor);
    }
  }

  fire(rapid) {
    this.muzzle.computeWorldMatrix(true);
    const origin = this.muzzle.getAbsolutePosition().clone();
    const direction = Vector3.TransformNormal(FORWARD, this.muzzle.getWorldMatrix()).normalize();
    const shot = this.ctx.combat.playerShot(this.aim?.() || { origin, direction }, origin, rapid);
    if (shot.hit) this.onHit?.(shot.killed);

    this.recoil = 1;
    if (!rapid) this.heat += BLASTER.heatPerShot * this.ctx.game.mods.heat;
    if (this.heat >= BLASTER.overheatAt) {
      this.overheated = true;
      this.ctx.audio.play("overheat", { at: origin, volume: 0.8 });
    }
    this.onFire?.(rapid);
  }

  setVisible(visible) {
    this.root.setEnabled(visible);
  }

  reset() {
    this.heat = 0;
    this.overheated = false;
    this.cooldown = 0;
    this.triggerHeld = false;
    this.pendingShot = false;
  }
}
