import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { FresnelParameters } from "@babylonjs/core/Materials/fresnelParameters";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import "@babylonjs/core/Meshes/instancedMesh";

/**
 * A pool of GPU instances that share one unlit material, each with its own colour.
 * However many are on screen, the whole batch costs one draw call: glows, orbs, tracers, portals
 * and blob shadows all go through this, which is most of how the game stays inside the Quest budget.
 */
export class InstanceBatch {
  constructor(scene, { name, mesh, texture = null, additive = true, group = 0, alphaIndex }) {
    this.source = mesh;
    this.name = name;
    mesh.isVisible = false;
    mesh.isPickable = false;
    mesh.renderingGroupId = group;
    if (alphaIndex !== undefined) mesh.alphaIndex = alphaIndex;

    const material = new StandardMaterial(`${name}Mat`, scene);
    material.disableLighting = true;
    material.emissiveColor = Color3.White();
    material.fogEnabled = false;
    material.backFaceCulling = false;
    if (texture) material.opacityTexture = texture;
    if (additive) material.alphaMode = 1;
    if (additive || texture) material.disableDepthWrite = true;
    if (additive && !texture) material.alpha = 0.999; // forces the blended pass
    this.material = material;
    mesh.material = material;

    mesh.registerInstancedBuffer("color", 4);
    mesh.instancedBuffers.color = new Color4(1, 1, 1, 1);
    this.items = [];
    this.next = 0;
  }

  /** Brighter in the middle, darker towards the rim, so a flat-coloured ball reads as a hot core. */
  hotCore(center, rim) {
    this.material.emissiveFresnelParameters = fresnel(rim, center, 1.5);
    return this;
  }

  /** Fades out where the surface turns away from the eye: makes a plain cylinder look like light. */
  softEdges() {
    this.material.alpha = 0.01;
    this.material.opacityFresnelParameters = fresnel(0.4, 1, 1.2);
    return this;
  }

  /** Creates one more instance, hidden. */
  add(billboard = false) {
    const instance = this.source.createInstance(`${this.name}${this.items.length}`);
    instance.isPickable = false;
    instance.renderingGroupId = this.source.renderingGroupId;
    instance.alphaIndex = this.source.alphaIndex;
    instance.instancedBuffers.color = new Color4(1, 1, 1, 1);
    if (billboard) instance.billboardMode = 7;
    instance.setEnabled(false);
    this.items.push(instance);
    return instance;
  }

  fill(count, billboard) {
    for (let i = 0; i < count; i += 1) this.add(billboard);
    return this;
  }

  /** Next instance in the ring; the oldest one is recycled when all are busy. */
  take() {
    const item = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    return item;
  }
}

function fresnel(rim, center, power) {
  const params = new FresnelParameters();
  params.leftColor = new Color3(rim, rim, rim);
  params.rightColor = new Color3(center, center, center);
  params.power = power;
  return params;
}

export function quad(scene, name, size = 1) {
  return MeshBuilder.CreatePlane(name, { size }, scene);
}

/** Sets an instance's tint; `power` scales brightness, which on additive batches also fades it out. */
export function tint(instance, color, power = 1) {
  instance.instancedBuffers.color.set(color.r * power, color.g * power, color.b * power, 1);
}
