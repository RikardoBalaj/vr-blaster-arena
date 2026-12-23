import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/loaders/glTF/2.0";

const BASE = `${import.meta.env.BASE_URL}assets/models/`;

/** Every model the game uses, keyed by a short name. Paths are relative to /assets/models. */
export const MODEL_FILES = {
  // Kenney Blaster Kit
  "crate-medium": "kenney-blaster/crate-medium.glb",
  "crate-wide": "kenney-blaster/crate-wide.glb",
  // Kenney Space Kit
  "platform-large": "kenney-space/platform_large.glb",
  "hangar-large": "kenney-space/hangar_largeA.glb",
  "hangar-round": "kenney-space/hangar_roundA.glb",
  "hangar-glass": "kenney-space/hangar_roundGlass.glb",
  "rocket-base": "kenney-space/rocket_baseA.glb",
  "rocket-fuel": "kenney-space/rocket_fuelA.glb",
  "rocket-fins": "kenney-space/rocket_finsA.glb",
  "rocket-sides": "kenney-space/rocket_sidesA.glb",
  "rocket-top": "kenney-space/rocket_topA.glb",
  "dish": "kenney-space/satelliteDish_large.glb",
  "turret": "kenney-space/turret_double.glb",
  "structure": "kenney-space/structure_detailed.glb",
  "generator": "kenney-space/machine_generatorLarge.glb",
  "wireless": "kenney-space/machine_wireless.glb",
  "barrels": "kenney-space/barrels.glb",
  "rock-a": "kenney-space/rock_largeA.glb",
  "rock-b": "kenney-space/rock_largeB.glb",
  "crystals-a": "kenney-space/rock_crystalsLargeA.glb",
  "crystals-b": "kenney-space/rock_crystalsLargeB.glb",
  "cargo-ship": "kenney-space/craft_cargoA.glb",
  "speeder": "kenney-space/craft_speederA.glb",
  "gate": "kenney-space/gate_complex.glb",
  "supports": "kenney-space/supports_high.glb",
  // Kenney Space Station Kit
  "floor": "kenney-station/floor.glb",
  "floor-detail": "kenney-station/floor-detail.glb",
  "container": "kenney-station/container.glb",
  "container-tall": "kenney-station/container-tall.glb",
  "container-wide": "kenney-station/container-wide.glb",
  "console": "kenney-station/computer-wide.glb",
  "table-planet": "kenney-station/table-display-planet.glb",
  "pipe-ring": "kenney-station/pipe-ring-colored.glb",
  // Quaternius Ultimate Space Kit
  "pickup-health": "quaternius/pickup-health.glb",
  "pickup-thunder": "quaternius/pickup-thunder.glb",
  "pickup-sphere": "quaternius/pickup-sphere.glb",
  "planet-a": "quaternius/planet-a.glb",
  "planet-b": "quaternius/planet-b.glb",
  "planet-c": "quaternius/planet-c.glb",
  // Quaternius robots and sci-fi guns
  "robot-flying": "quaternius-robots/flying.glb",
  "robot-flying-gun": "quaternius-robots/flying-gun.glb",
  "robot-legs": "quaternius-robots/legs.glb",
  "robot-legs-gun": "quaternius-robots/legs-gun.glb",
  "robot-large": "quaternius-robots/large.glb",
  "robot-large-gun": "quaternius-robots/large-gun.glb",
  "pistol-a": "quaternius-guns/pistol-a.glb",
  "pistol-c": "quaternius-guns/pistol-c.glb",
};

/** Loads one GLB from any URL into a container. */
export const loadUrl = (url, scene) => LoadAssetContainerAsync(url, scene, { pluginExtension: ".glb" });

/**
 * Loads every model once into an AssetContainer. Static props are later instanced from these,
 * animated characters are cloned with instantiateModelsToScene.
 */
export async function loadModels(scene, onProgress) {
  const entries = Object.entries(MODEL_FILES);
  const containers = {};
  let done = 0;

  await Promise.all(
    entries.map(async ([key, file]) => {
      containers[key] = await loadUrl(BASE + file, scene);
      done += 1;
      onProgress?.(done / entries.length);
    })
  );

  return new ModelLibrary(scene, containers);
}

export class ModelLibrary {
  constructor(scene, containers) {
    this.scene = scene;
    this.containers = containers;
    this.boundsCache = new Map();
  }

  /**
   * Places a static copy of a model, re-centred: the model's footprint is centred on `position`
   * and its lowest point sits on it (the source files have their pivots in a corner).
   * Meshes become GPU instances of the container's meshes, so repeated props are cheap.
   * Returns a holder node; move/rotate/scale that.
   */
  place(key, { position = Vector3.Zero(), rotationY = 0, scale = 1, pickable = false, name } = {}) {
    const entries = this.containers[key].instantiateModelsToScene((n) => `${name || key}:${n}`, false, {
      doNotInstantiate: false,
    });
    const holder = this.wrap(key, entries.rootNodes[0], "feet");
    holder.position.copyFrom(position);
    holder.rotation.y = rotationY;
    holder.scaling.setAll(scale);
    for (const mesh of holder.getChildMeshes(false)) {
      mesh.isPickable = pickable;
    }
    return holder;
  }

  /**
   * Clones an animated character scaled to `height` metres. `anchor` is "feet" (walkers stand on the
   * holder's origin) or "center" (flyers hover around it). Animation groups are keyed by short name
   * ("CharacterArmature|Walk" -> "Walk").
   */
  spawnCharacter(key, height, anchor = "feet") {
    const entries = this.containers[key].instantiateModelsToScene((n) => `${key}:${n}`, true, {
      doNotInstantiate: true,
    });
    const holder = this.wrap(key, entries.rootNodes[0], anchor);
    holder.scaling.setAll(this.heightScale(key, height));

    const animations = {};
    for (const group of entries.animationGroups) {
      group.stop();
      animations[group.name.split(/[|:]/).pop()] = group;
    }
    for (const mesh of holder.getChildMeshes(false)) {
      mesh.isPickable = false;
    }
    return { root: holder, animations, entries };
  }

  wrap(key, root, anchor) {
    const b = this.measure(key);
    const holder = new TransformNode(`${key}:holder`, this.scene);
    root.parent = holder;
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const y = anchor === "center" ? (b.min.y + b.max.y) / 2 : b.min.y;
    root.position.set(root.position.x - cx, root.position.y - y, root.position.z - cz);
    return holder;
  }

  /** Scale that makes this model `height` units tall. */
  heightScale(key, height) {
    const b = this.measure(key);
    const h = b.max.y - b.min.y;
    return h > 0 ? height / h : 1;
  }

  /** World-space bounds of a model as instantiated at the origin. Measured once per model. */
  measure(key) {
    if (!this.boundsCache.has(key)) {
      const probe = this.containers[key].instantiateModelsToScene((n) => `probe:${n}`, false, { doNotInstantiate: true });
      const probeRoot = probe.rootNodes[0];
      probeRoot.computeWorldMatrix(true);
      for (const mesh of probeRoot.getChildMeshes(false)) {
        mesh.computeWorldMatrix(true);
        mesh.refreshBoundingInfo?.({ applySkeleton: true, applyMorph: false });
      }
      const { min, max } = probeRoot.getHierarchyBoundingVectors(true);
      this.boundsCache.set(key, { min: min.clone(), max: max.clone() });
      probe.animationGroups.forEach((group) => group.dispose());
      probe.skeletons.forEach((skeleton) => skeleton.dispose());
      probeRoot.dispose(false, false);
    }
    return this.boundsCache.get(key);
  }
}
