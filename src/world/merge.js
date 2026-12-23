import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";

/** Both kits are painted for daylight; pull them down so the outpost sits in the night scene. */
const TEXTURED = new Color3(0.2, 0.2, 0.26);
const FLAT = new Color3(0.55, 0.53, 0.68);

/**
 * Bakes placed props into as few meshes as possible. The Space Kit gives every colour its own primitive,
 * so the outpost used to cost 54 draw calls; here each colour is written into the vertices instead and
 * everything that shares a texture (or has none) becomes one mesh.
 */
export function mergeStatics(scene, holders) {
  const groups = new Map();
  for (const holder of holders) {
    holder.computeWorldMatrix(true);
    for (const mesh of holder.getChildMeshes(false)) {
      const source = mesh.sourceMesh || mesh;
      const positions = source.getVerticesData(VertexBuffer.PositionKind);
      if (!positions) continue;
      const matrix = mesh.computeWorldMatrix(true);
      const texture = source.material?.albedoTexture || null;
      const count = positions.length / 3;

      const data = new VertexData();
      data.positions = Float32Array.from(positions);
      data.normals = Float32Array.from(source.getVerticesData(VertexBuffer.NormalKind));
      data.indices = Array.from(source.getIndices());
      data.uvs = texture ? Float32Array.from(source.getVerticesData(VertexBuffer.UVKind)) : new Float32Array(count * 2);
      const own = texture ? Color3.White() : source.material?.albedoColor || Color3.White();
      const { r, g, b } = own.multiply(texture ? TEXTURED : FLAT);
      data.colors = new Float32Array(count * 4);
      for (let i = 0; i < count; i += 1) data.colors.set([r, g, b, 1], i * 4);
      data.transform(matrix);

      const key = texture ? texture.name : "flat";
      if (!groups.has(key)) groups.set(key, { texture, parts: [] });
      groups.get(key).parts.push(data);
    }
    holder.dispose(false, false);
  }

  return [...groups.entries()].map(([key, { texture, parts }]) => {
    const [first, ...rest] = parts;
    first.merge(rest, true);
    const mesh = new Mesh(`static-${key}`, scene);
    first.applyToMesh(mesh);
    const material = new PBRMaterial(`static-${key}`, scene);
    material.albedoTexture = texture;
    material.metallic = 0.1;
    material.roughness = 0.62;
    material.backFaceCulling = false;
    mesh.material = material;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    return mesh;
  });
}
