import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { BLASTER } from "../config.js";

const FORWARD = new Vector3(0, 0, 1);
const HOT = new Color3(1, 0.18, 0.05);

/**
 * One hand-held blaster: Kenney model, heat/overheat, hold-to-fire, recoil.
 * The game decides what a shot hits (Combat.shoot); the blaster only knows where it points.
 */
export class Blaster {
  constructor(ctx, { modelKey, name, length = 0.26 }) {
    this.ctx = ctx;
    this.name = name;
    this.root = new TransformNode(`${name}Root`, ctx.scene);
    this.recoilNode = new TransformNode(`${name}Recoil`, ctx.scene);
    this.recoilNode.parent = this.root;

    const { models } = ctx;
    const model = models.spawnCharacter(modelKey, 1, "center").root;
    const bounds = models.measure(modelKey);
    const modelLength = bounds.max.z - bounds.min.z;
    const scale = length / modelLength;
    model.scaling.setAll(scale);
    // Kenney blasters already point their barrel down +Z, the controller's forward axis.
    model.parent = this.recoilNode;
    // The grip sits behind the middle of the gun; shift so the hand holds the handle.
    model.position.set(0, 0.03, length * 0.12);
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
    this.muzzle.position.set(0, 0.03 + (bounds.max.y - (bounds.min.y + bounds.max.y) / 2) * scale * 0.45, length * 0.62);

    this.heat = 0;
    this.overheated = false;
    this.triggerHeld = false;
    this.cooldown = 0;
    this.pendingShot = false;
    this.recoil = 0;
    this.enabled = true;
    this.onFire = null; // set by the rig: haptics etc.
  }

  get heatRatio() {
    return Math.min(1, this.heat / BLASTER.overheatAt);
  }

  setTrigger(held) {
    // A press always produces a shot on the next frame, even if it is released before then.
    if (held && !this.triggerHeld) this.pendingShot = true;
    this.triggerHeld = held;
  }

  update(dt) {
    const rapid = this.ctx.player.rapidFire > 0;
    this.cooldown -= dt;
    this.heat = Math.max(0, this.heat - BLASTER.coolPerSecond * dt * (this.triggerHeld ? 0.45 : 1));
    if (this.overheated && this.heat <= BLASTER.overheatRecoverAt) this.overheated = false;

    const wantsShot = this.triggerHeld || this.pendingShot;
    if (this.enabled && wantsShot && this.cooldown <= 0 && !this.overheated && this.ctx.game.canShoot()) {
      this.pendingShot = false;
      this.fire(rapid);
      this.cooldown = rapid ? BLASTER.rapidFireInterval : BLASTER.fireInterval;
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
    const origin = this.muzzle.getAbsolutePosition().clone();
    const direction = Vector3.TransformNormal(FORWARD, this.muzzle.getWorldMatrix()).normalize();
    this.ctx.combat.playerShot(origin, direction, rapid);

    this.recoil = 1;
    if (!rapid) this.heat += BLASTER.heatPerShot;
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
