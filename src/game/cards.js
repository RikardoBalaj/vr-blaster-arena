import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import { Image } from "@babylonjs/gui/2D/controls/image";
import { spacer, text } from "../ui/widgets.js";
import { rollUpgrades } from "./upgrades.js";

const ICONS = `${import.meta.env.BASE_URL}assets/icons/`;
const WIDTH = 0.95;
const HEIGHT = 1.25;
const DISTANCE = 3.1;
const ARM_DELAY = 0.8; // a held trigger from the last fight must not pick a card by accident

/** The upgrade choice between waves: three floating cards, shoot the one you want. */
export class UpgradeCards {
  constructor(ctx) {
    this.ctx = ctx;
    this.shown = false;
    this.cards = [-1, 0, 1].map((slot) => this.build(slot));
  }

  build(slot) {
    const mesh = MeshBuilder.CreatePlane(`card${slot}`, { width: WIDTH, height: HEIGHT }, this.ctx.scene);
    mesh.isPickable = false;
    mesh.renderingGroupId = 1;
    const adt = AdvancedDynamicTexture.CreateForMesh(mesh, 570, 750, false);
    const frame = new Rectangle();
    frame.thickness = 8;
    frame.cornerRadius = 36;
    frame.background = "rgba(9, 12, 30, 0.93)";
    adt.addControl(frame);
    const stack = new StackPanel();
    frame.addControl(stack);
    const icon = new Image(`cardIcon${slot}`, `${ICONS}shield.png`);
    icon.width = "210px";
    icon.height = "210px";
    icon.stretch = Image.STRETCH_UNIFORM;
    const name = text("", 54, "#5ef2ff", "900");
    const info = text("", 38, "#e6ecff", "600");
    info.height = "150px";
    info.width = "470px";
    const level = text("", 32, "#ffb347", "800");
    for (const control of [icon, spacer(24), name, spacer(8), info, level]) stack.addControl(control);
    mesh.setEnabled(false);
    return { slot, mesh, frame, icon, name, info, level, upgrade: null, hover: 0 };
  }

  /** Deals three cards in front of the player. Returns false when everything is already maxed out. */
  offer(owned) {
    const picks = rollUpgrades(owned);
    if (!picks.length) return false;
    const { head, forward } = this.ctx.player;
    const yaw = Math.atan2(forward.x, forward.z);
    this.shown = true;
    this.age = 0;
    this.height = Math.max(1.15, head.y - 0.1);
    for (const card of this.cards) {
      card.upgrade = picks[card.slot + 1] || null;
      if (!card.upgrade) continue;
      const angle = yaw + card.slot * 0.36;
      card.yaw = angle;
      card.mesh.position.set(head.x + Math.sin(angle) * DISTANCE, this.height, head.z + Math.cos(angle) * DISTANCE);
      card.mesh.rotation.set(0, angle, 0);
      card.icon.source = `${ICONS}${card.upgrade.icon}.png`;
      card.name.text = card.upgrade.name;
      card.name.fontSize = card.upgrade.name.length > 11 ? 44 : 54;
      card.info.text = card.upgrade.text;
      const have = owned[card.upgrade.id] || 0;
      card.level.text = card.upgrade.max > 1 ? `LEVEL ${have + 1} / ${card.upgrade.max}` : "UNIQUE";
      card.hover = 0;
    }
    this.setVisible(true);
    return true;
  }

  setVisible(visible) {
    for (const card of this.cards) card.mesh.setEnabled(visible && this.shown && !!card.upgrade);
  }

  hide() {
    this.shown = false;
    this.setVisible(false);
  }

  /** Nearest card a ray passes through, as { t, card }. */
  raycast(origin, direction) {
    if (!this.shown || this.age < ARM_DELAY) return null;
    let best = null;
    for (const card of this.cards) {
      if (!card.upgrade) continue;
      const nx = Math.sin(card.yaw);
      const nz = Math.cos(card.yaw);
      const facing = direction.x * nx + direction.z * nz;
      if (facing < 0.05) continue;
      const c = card.mesh.position;
      const t = ((c.x - origin.x) * nx + (c.z - origin.z) * nz) / facing;
      const across = (origin.x + direction.x * t - c.x) * nz - (origin.z + direction.z * t - c.z) * nx;
      const up = origin.y + direction.y * t - c.y;
      if (t > 0 && Math.abs(across) < WIDTH / 2 && Math.abs(up) < HEIGHT / 2 && (!best || t < best.t)) best = { t, card };
    }
    return best;
  }

  choose(card) {
    const { fx, audio, game } = this.ctx;
    const { upgrade } = card;
    fx.ring(card.mesh.position, { r: 0.37, g: 0.95, b: 1 }, 3.4, 0.45);
    fx.pickup(card.mesh.position);
    audio.play("upgrade", { at: card.mesh.position, volume: 1 });
    this.hide();
    game.applyUpgrade(upgrade);
  }

  update(dt) {
    if (!this.shown) return;
    this.age += dt;
    const aimed = new Set(this.ctx.rig.aims().map((aim) => this.raycast(aim.origin, aim.direction)?.card));
    for (const card of this.cards) {
      const grow = Math.min(1, Math.max(0, (this.age - (card.slot + 1) * 0.12) / 0.35));
      card.hover += ((aimed.has(card) ? 1 : 0) - card.hover) * Math.min(1, dt * 14);
      card.mesh.scaling.setAll(Math.max(0.01, (1 - Math.pow(1 - grow, 3)) * (1 + card.hover * 0.09)));
      card.mesh.position.y = this.height + Math.sin(this.age * 1.6 + card.slot) * 0.025;
      card.frame.color = card.hover > 0.5 ? "#ffffff" : "#5ef2ff";
    }
  }
}
