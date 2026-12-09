import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { ARENA, PICKUPS } from "../config.js";

const TYPES = {
  health: { model: "pickup-health", label: "+HEALTH", color: "#7dffa8" },
  rapid: { model: "pickup-thunder", label: "RAPID FIRE", color: "#ffb347" },
  shield: { model: "pickup-sphere", label: "SHIELD", color: "#7fd4ff" },
};

/** Floating power-ups. Grab them with a hand, walk into them, or shoot them. */
export class Pickups {
  constructor(ctx) {
    this.ctx = ctx;
    this.items = [];
    for (const [type, def] of Object.entries(TYPES)) {
      for (let i = 0; i < 2; i += 1) {
        const { root } = ctx.models.spawnCharacter(def.model, 0.32, "center");
        const hitbox = MeshBuilder.CreateSphere(`pickupHit-${type}${i}`, { diameter: 0.6, segments: 6 }, ctx.scene);
        hitbox.isVisible = false;
        hitbox.isPickable = false;
        hitbox.parent = root;
        hitbox.scaling.setAll(1 / root.scaling.x);
        const item = { type, def, root, hitbox, active: false, ttl: 0, t: 0, base: Vector3.Zero() };
        hitbox.metadata = { shootable: true, pickup: item };
        root.setEnabled(false);
        this.items.push(item);
      }
    }
  }

  /** Drops a pickup somewhere on the deck (or at `at`, pulled onto the deck). */
  drop(type, at = null) {
    const item = this.items.find((p) => !p.active && p.type === type);
    if (!item) return;
    let pos = at ? at.clone() : null;
    if (!pos || Math.hypot(pos.x, pos.z) > ARENA.deckRadius - 0.6) {
      const angle = Math.random() * Math.PI * 2;
      const r = 1.2 + Math.random() * (ARENA.deckRadius - 2);
      pos = new Vector3(Math.sin(angle) * r, 0, Math.cos(angle) * r);
    }
    pos.y = 1.15;
    item.base.copyFrom(pos);
    item.root.position.copyFrom(pos);
    item.active = true;
    item.ttl = 22;
    item.t = Math.random() * 6;
    item.root.setEnabled(true);
    this.ctx.fx.burst("pickup", pos, 20);
  }

  dropRandom(at) {
    const player = this.ctx.player;
    const weights = [
      ["health", player.health < 60 ? 3 : 1],
      ["rapid", 2],
      ["shield", player.shield ? 0.3 : 1.5],
    ];
    const total = weights.reduce((s, [, w]) => s + w, 0);
    let roll = Math.random() * total;
    for (const [type, w] of weights) {
      roll -= w;
      if (roll <= 0) return this.drop(type, at);
    }
  }

  collect(item) {
    if (!item.active) return;
    item.active = false;
    item.root.setEnabled(false);
    const { player, fx, audio } = this.ctx;
    if (item.type === "health") player.heal(PICKUPS.health);
    if (item.type === "rapid") player.rapidFire = PICKUPS.rapidFireSeconds;
    if (item.type === "shield") player.giveShield();
    fx.pickup(item.root.position);
    fx.popup(item.root.position.add(new Vector3(0, 0.35, 0)), item.def.label, item.def.color, 0.8);
    audio.play("pickup", { at: item.root.position });
  }

  update(dt) {
    const touchPoints = this.ctx.rig.touchPoints();
    for (const item of this.items) {
      if (!item.active) continue;
      item.t += dt;
      item.ttl -= dt;
      item.root.position.y = item.base.y + Math.sin(item.t * 2.2) * 0.08;
      item.root.rotation.y += dt * 1.6;
      if (item.ttl < 4) item.root.setEnabled(Math.floor(item.ttl * 6) % 2 === 0);
      if (item.ttl <= 0) {
        item.active = false;
        item.root.setEnabled(false);
        continue;
      }
      for (const point of touchPoints) {
        if (Vector3.Distance(point, item.root.position) < 0.35) {
          this.collect(item);
          break;
        }
      }
    }
  }

  clear() {
    for (const item of this.items) {
      item.active = false;
      item.root.setEnabled(false);
    }
  }
}
