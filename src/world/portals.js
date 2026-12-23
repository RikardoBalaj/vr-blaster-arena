import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { InstanceBatch, quad, tint } from "../fx/sprites.js";

const IDLE = new Color3(0.32, 0.16, 0.75);
const HOT = new Color3(1, 0.32, 0.5);
const PARTICLES = `${import.meta.env.BASE_URL}assets/particles/`;
const mixed = new Color3();

/**
 * The swirling energy inside each spawn gate. A gate charges up (brighter, redder, faster) for about
 * a second before anything comes through, so the player always gets to see where the threat will be.
 */
export class Portals {
  constructor(scene, gates, { height, size }) {
    const batch = (name, file, alphaIndex) => {
      const texture = new Texture(PARTICLES + file, scene);
      texture.hasAlpha = true;
      return new InstanceBatch(scene, { name, mesh: quad(scene, `${name}Source`), texture, alphaIndex });
    };
    const layers = [
      { batch: batch("portalGlow", "light_02.png", 1), scale: 1.25, spin: 0.15, power: 0.55 },
      { batch: batch("portalSwirl", "twirl_01.png", 2), scale: 1.12, spin: -0.8, power: 1 },
      { batch: batch("portalCore", "twirl_03.png", 3), scale: 0.72, spin: 1.5, power: 0.9 },
    ];
    this.gates = gates;
    for (const gate of gates) {
      gate.charge = 0;
      gate.charging = 0;
      gate.layers = layers.map(({ batch: b, scale, spin, power }, i) => {
        const mesh = b.add();
        const offset = 0.04 * (i - 1);
        mesh.position.set(
          gate.position.x + Math.sin(gate.facing) * offset,
          height,
          gate.position.z + Math.cos(gate.facing) * offset
        );
        mesh.rotation.y = gate.facing;
        mesh.setEnabled(true);
        return { mesh, scale: scale * size, spin, power };
      });
    }
    this.time = 0;
  }

  update(dt) {
    this.time += dt;
    for (const gate of this.gates) {
      gate.charging = Math.max(0, gate.charging - dt);
      const want = gate.charging > 0 ? 1 : 0;
      gate.charge += (want - gate.charge) * Math.min(1, dt * (want ? 5 : 1.8));
      Color3.LerpToRef(IDLE, HOT, gate.charge, mixed);
      const pulse = 0.85 + Math.sin(this.time * 1.7 + gate.angle * 3) * 0.15;
      for (const layer of gate.layers) {
        layer.mesh.rotation.z += layer.spin * (1 + gate.charge * 4) * dt;
        layer.mesh.scaling.setAll(layer.scale * (1 + gate.charge * 0.12));
        tint(layer.mesh, mixed, layer.power * (pulse + gate.charge * 1.3));
      }
    }
  }
}
