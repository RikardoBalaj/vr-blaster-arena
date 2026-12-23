import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { InstanceBatch, quad, tint } from "./sprites.js";

const PARTICLES = `${import.meta.env.BASE_URL}assets/particles/`;

/**
 * All short-lived visual effects. Everything is pooled and created up front: on Quest, allocating
 * meshes/materials mid-fight causes frame hitches (the old prototype cloned a material every shot).
 */
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.textures = {
      spark: this.texture("spark_04.png"),
      flare: this.texture("flare_01.png"),
      smoke: this.texture("smoke_04.png"),
      star: this.texture("star_06.png"),
      circle: this.texture("circle_05.png"),
      magic: this.texture("magic_05.png"),
      ring: this.texture("light_01.png"),
    };
    this.pools = {
      sparks: this.makePool(6, () => this.sparkSystem()),
      explosion: this.makePool(5, () => this.explosionSystem()),
      smoke: this.makePool(5, () => this.smokeSystem()),
      muzzle: this.makePool(4, () => this.muzzleSystem()),
      pickup: this.makePool(2, () => this.pickupSystem()),
      shield: this.makePool(2, () => this.shieldSystem()),
    };
    // Instanced batches: one draw call each, however many are showing.
    const cylinder = (name) => {
      const mesh = MeshBuilder.CreateCylinder(name, { height: 1, diameter: 1, tessellation: 12, cap: 0 }, scene);
      mesh.rotation.x = Math.PI / 2;
      mesh.bakeCurrentTransformIntoVertices();
      return mesh;
    };
    const shadowQuad = quad(scene, "shadowSource");
    shadowQuad.rotation.x = Math.PI / 2;
    shadowQuad.bakeCurrentTransformIntoVertices();
    this.glows = new InstanceBatch(scene, { name: "glow", mesh: quad(scene, "glowSource"), texture: this.textures.circle, alphaIndex: 20 });
    this.rings = new InstanceBatch(scene, { name: "ring", mesh: quad(scene, "ringSource"), texture: this.textures.ring, alphaIndex: 21 }).fill(14, true);
    this.tracers = new InstanceBatch(scene, { name: "tracer", mesh: cylinder("tracerSource"), alphaIndex: 22 }).softEdges().fill(24);
    this.beams = new InstanceBatch(scene, { name: "beam", mesh: cylinder("beamSource"), alphaIndex: 23 }).softEdges().fill(6);
    this.shadows = new InstanceBatch(scene, { name: "shadow", mesh: shadowQuad, texture: this.textures.circle, additive: false, alphaIndex: 5 });
    this.shadows.material.emissiveColor.set(0.01, 0.005, 0.02);
    for (const beam of [...this.tracers.items, ...this.beams.items]) beam.rotationQuaternion = new Quaternion();
    this.popups = this.makePopups(6);
    this.active = [];
  }

  /** Lays a unit cylinder instance between two points. */
  stretch(beam, from, to, width, color, power = 1) {
    const dir = to.subtract(from);
    const length = dir.length();
    beam.position.copyFrom(from).addInPlace(to).scaleInPlace(0.5);
    beam.scaling.set(width, width, length);
    Quaternion.FromLookDirectionLHToRef(dir.scaleInPlace(1 / Math.max(length, 1e-4)), Vector3.Up(), beam.rotationQuaternion);
    tint(beam, color, power);
    beam.setEnabled(true);
  }

  tracer(from, to, color, life = 0.09) {
    const mesh = this.tracers.take();
    this.stretch(mesh, from, to, 0.022, color);
    this.track({ mesh, ttl: life, life, color, kind: "tracer" });
  }

  /** An expanding shockwave ring. `size` is its final diameter. */
  ring(position, color, size, life) {
    const mesh = this.rings.take();
    mesh.position.copyFrom(position);
    mesh.scaling.setAll(0.01);
    mesh.setEnabled(true);
    this.track({ mesh, ttl: life, life, color, size, kind: "ring" });
  }

  /** Registers a timed effect; a recycled mesh drops whatever it was doing before. */
  track(item) {
    const old = this.active.findIndex((other) => other.mesh === item.mesh);
    if (old >= 0) this.active.splice(old, 1);
    this.active.push(item);
  }

  /** Particles have their own clock; keep it in step with slow motion. */
  setTimeScale(scale) {
    if (scale === this.timeScale) return;
    this.timeScale = scale;
    for (const pool of Object.values(this.pools)) for (const ps of pool.items) ps.updateSpeed = 0.0167 * scale;
  }

  texture(file) {
    const texture = new Texture(PARTICLES + file, this.scene);
    texture.hasAlpha = true;
    return texture;
  }

  makePool(count, factory) {
    return { items: Array.from({ length: count }, factory), next: 0 };
  }

  take(pool) {
    const item = pool.items[pool.next];
    pool.next = (pool.next + 1) % pool.items.length;
    return item;
  }

  baseSystem(name, capacity, texture, additive = true) {
    const ps = new ParticleSystem(name, capacity, this.scene);
    ps.particleTexture = texture;
    ps.emitRate = 0;
    ps.blendMode = additive ? ParticleSystem.BLENDMODE_ADD : ParticleSystem.BLENDMODE_STANDARD;
    ps.minEmitBox = Vector3.Zero();
    ps.maxEmitBox = Vector3.Zero();
    ps.renderingGroupId = 1;
    ps.disposeOnStop = false;
    ps.targetStopDuration = 0;
    ps.preventAutoStart = true;
    return ps;
  }

  sparkSystem() {
    const ps = this.baseSystem("sparks", 60, this.textures.spark);
    ps.minSize = 0.03;
    ps.maxSize = 0.09;
    ps.minLifeTime = 0.15;
    ps.maxLifeTime = 0.4;
    ps.minEmitPower = 2;
    ps.maxEmitPower = 6;
    ps.direction1 = new Vector3(-1, -0.4, -1);
    ps.direction2 = new Vector3(1, 1.2, 1);
    ps.gravity = new Vector3(0, -9, 0);
    ps.color1 = new Color4(1, 0.85, 0.4, 1);
    ps.color2 = new Color4(1, 0.5, 0.15, 1);
    ps.colorDead = new Color4(1, 0.2, 0, 0);
    ps.start();
    return ps;
  }

  explosionSystem() {
    const ps = this.baseSystem("explosion", 50, this.textures.flare);
    ps.minSize = 0.4;
    ps.maxSize = 1.2;
    ps.minLifeTime = 0.2;
    ps.maxLifeTime = 0.55;
    ps.minEmitPower = 1;
    ps.maxEmitPower = 4;
    ps.direction1 = new Vector3(-1, -1, -1);
    ps.direction2 = new Vector3(1, 1, 1);
    ps.color1 = new Color4(1, 0.75, 0.3, 1);
    ps.color2 = new Color4(1, 0.35, 0.1, 1);
    ps.colorDead = new Color4(0.4, 0.05, 0, 0);
    ps.addSizeGradient(0, 0.5);
    ps.addSizeGradient(1, 1.6);
    ps.start();
    return ps;
  }

  smokeSystem() {
    const ps = this.baseSystem("smoke", 24, this.textures.smoke, false);
    ps.minSize = 0.6;
    ps.maxSize = 1.4;
    ps.minLifeTime = 0.7;
    ps.maxLifeTime = 1.3;
    ps.minEmitPower = 0.3;
    ps.maxEmitPower = 1.2;
    ps.direction1 = new Vector3(-1, 0.2, -1);
    ps.direction2 = new Vector3(1, 1.5, 1);
    ps.color1 = new Color4(0.25, 0.22, 0.24, 0.65);
    ps.color2 = new Color4(0.12, 0.1, 0.12, 0.5);
    ps.colorDead = new Color4(0.05, 0.05, 0.05, 0);
    ps.minAngularSpeed = -1.5;
    ps.maxAngularSpeed = 1.5;
    ps.addSizeGradient(0, 0.6);
    ps.addSizeGradient(1, 1.8);
    ps.start();
    return ps;
  }

  muzzleSystem() {
    const ps = this.baseSystem("muzzle", 6, this.textures.star);
    ps.minSize = 0.07;
    ps.maxSize = 0.12;
    ps.minLifeTime = 0.05;
    ps.maxLifeTime = 0.08;
    ps.minEmitPower = 0;
    ps.maxEmitPower = 0;
    ps.color1 = new Color4(0.6, 1, 1, 1);
    ps.color2 = new Color4(0.3, 0.8, 1, 1);
    ps.colorDead = new Color4(0, 0.4, 1, 0);
    ps.minInitialRotation = 0;
    ps.maxInitialRotation = Math.PI;
    ps.start();
    return ps;
  }

  pickupSystem() {
    const ps = this.baseSystem("pickupBurst", 40, this.textures.magic);
    ps.minSize = 0.05;
    ps.maxSize = 0.16;
    ps.minLifeTime = 0.3;
    ps.maxLifeTime = 0.7;
    ps.minEmitPower = 1;
    ps.maxEmitPower = 2.5;
    ps.direction1 = new Vector3(-1, -0.2, -1);
    ps.direction2 = new Vector3(1, 1.5, 1);
    ps.color1 = new Color4(0.5, 1, 0.7, 1);
    ps.color2 = new Color4(1, 1, 0.5, 1);
    ps.colorDead = new Color4(0, 0.5, 0.2, 0);
    ps.start();
    return ps;
  }

  shieldSystem() {
    const ps = this.baseSystem("shieldBurst", 30, this.textures.circle);
    ps.minSize = 0.2;
    ps.maxSize = 0.5;
    ps.minLifeTime = 0.2;
    ps.maxLifeTime = 0.4;
    ps.minEmitPower = 0.5;
    ps.maxEmitPower = 1.5;
    ps.direction1 = new Vector3(-1, -1, -1);
    ps.direction2 = new Vector3(1, 1, 1);
    ps.color1 = new Color4(0.4, 0.8, 1, 0.9);
    ps.color2 = new Color4(0.6, 0.6, 1, 0.9);
    ps.colorDead = new Color4(0, 0.2, 1, 0);
    ps.start();
    return ps;
  }

  burst(kind, position, count) {
    const ps = this.take(this.pools[kind]);
    ps.emitter = position.clone();
    ps.manualEmitCount = count;
  }

  sparks(position, count = 14) {
    this.burst("sparks", position, count);
  }

  explosion(position, size = 1) {
    this.burst("explosion", position, Math.round(16 * size));
    this.burst("smoke", position, Math.round(6 * size));
    this.burst("sparks", position, Math.round(18 * size));
  }

  muzzle(position) {
    this.burst("muzzle", position, 2);
  }

  pickup(position) {
    this.burst("pickup", position, 30);
  }

  shield(position) {
    this.burst("shield", position, 18);
  }

  // --- Floating score popups -------------------------------------------------------------
  makePopups(count) {
    const popups = [];
    for (let i = 0; i < count; i += 1) {
      const plane = MeshBuilder.CreatePlane(`popup${i}`, { width: 1.2, height: 0.4 }, this.scene);
      plane.billboardMode = 7;
      plane.isPickable = false;
      plane.renderingGroupId = 1;
      const ui = AdvancedDynamicTexture.CreateForMesh(plane, 384, 128, false);
      const text = new TextBlock();
      text.fontFamily = "Orbitron, sans-serif";
      text.fontSize = 64;
      text.fontWeight = "900";
      text.color = "#ffe27a";
      text.outlineColor = "#2a1300";
      text.outlineWidth = 8;
      ui.addControl(text);
      plane.setEnabled(false);
      popups.push({ mesh: plane, text, ttl: 0 });
    }
    return { items: popups, next: 0 };
  }

  popup(position, label, color = "#ffe27a", size = 1) {
    const item = this.take(this.popups);
    item.mesh.position.copyFrom(position);
    item.mesh.scaling.setAll(size);
    item.text.text = label;
    item.text.color = color;
    item.mesh.visibility = 1;
    item.mesh.setEnabled(true);
    item.ttl = 0.9;
    item.kind = "popup";
    this.track(item);
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i -= 1) {
      const item = this.active[i];
      item.ttl -= dt;
      const left = Math.max(0, item.ttl / (item.life || 1));
      if (item.kind === "popup") {
        item.mesh.position.y += 0.9 * dt;
        item.mesh.visibility = Math.max(0, Math.min(1, item.ttl * 3));
      } else {
        tint(item.mesh, item.color, left);
        if (item.kind === "ring") item.mesh.scaling.setAll(item.size * (1 - left * left));
      }
      if (item.ttl <= 0) {
        item.mesh.setEnabled(false);
        this.active.splice(i, 1);
      }
    }
  }
}
