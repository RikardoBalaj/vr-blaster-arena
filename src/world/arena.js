import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { HDRCubeTexture } from "@babylonjs/core/Materials/Textures/hdrCubeTexture";
import { PhotoDome } from "@babylonjs/core/Helpers/photoDome";
import { Scene } from "@babylonjs/core/scene";
import { ARENA } from "../config.js";

/** Deterministic random so the arena looks the same on every visit. */
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Builds the outpost: a raised station deck the player stands on, a ring of spawn gates,
 * outpost buildings and rocks for scale, a night sky with planets.
 * Returns what the game needs from the world: spawn gates, floor meshes, the deck height.
 */
export function buildArena(scene, models) {
  setupSkyAndLight(scene);

  const statics = [];
  const place = (key, opts) => {
    const node = models.place(key, opts);
    statics.push(node);
    return node;
  };

  // --- Ground --------------------------------------------------------------------------
  const ground = place("terrain", { scale: ARENA.groundSize, position: new Vector3(0, -0.02, 0) });
  const groundMeshes = ground.getChildMeshes(false);
  groundMeshes.forEach((mesh) => (mesh.isPickable = true));

  // --- Player deck: 6x6 station floor tiles, 2 m each, top surface at y = 0 ------------
  const tile = 2;
  const deckTiles = 3; // tiles from centre to edge
  for (let ix = -deckTiles; ix < deckTiles; ix += 1) {
    for (let iz = -deckTiles; iz < deckTiles; iz += 1) {
      const edge = ix === -deckTiles || iz === -deckTiles || ix === deckTiles - 1 || iz === deckTiles - 1;
      const key = edge ? "floor-detail" : "floor";
      const node = place(key, {
        position: new Vector3((ix + 0.5) * tile, -0.6, (iz + 0.5) * tile),
        scale: tile,
      });
      node.getChildMeshes(false).forEach((mesh) => (mesh.isPickable = true));
    }
  }

  // Command console behind the player and a planet hologram table, so the deck feels like a base.
  place("console", { position: new Vector3(0, 0, -5.1), scale: 1.6, rotationY: 0 });
  place("table-planet", { position: new Vector3(-4.2, 0, -4.2), scale: 1.5, rotationY: Math.PI / 4 });
  place("container-tall", { position: new Vector3(4.4, 0, -4.4), scale: 1.4 });
  place("container", { position: new Vector3(3.4, 0, -4.8), scale: 1.2 });
  place("pipe-ring", { position: new Vector3(-4.8, 0, 3.6), scale: 2 });

  // --- Spawn gates ---------------------------------------------------------------------
  const gates = [];
  const gateAngles = [-75, -40, -12, 12, 40, 75, 140, 220].map((deg) => (deg * Math.PI) / 180);
  for (const angle of gateAngles) {
    const position = new Vector3(Math.sin(angle) * ARENA.gateRadius, 0, Math.cos(angle) * ARENA.gateRadius);
    const facing = Math.atan2(-position.x, -position.z);
    place("gate", { position, scale: 4, rotationY: facing });
    place("platform-large", { position: position.add(new Vector3(0, 0.01, 0)), scale: 3.2, rotationY: facing });
    gates.push({ position, angle, facing, front: angle > -1.4 && angle < 1.4 });
  }

  // --- Outpost buildings (outside the gate ring) ----------------------------------------
  stackRocket(place, new Vector3(-27, 0, 31), 4);
  place("hangar-large", { position: new Vector3(32, 0, 24), scale: 4.5, rotationY: -2.3 });
  place("hangar-round", { position: new Vector3(-36, 0, -6), scale: 5, rotationY: 1.4 });
  place("hangar-glass", { position: new Vector3(25, 0, -30), scale: 5, rotationY: -0.8 });
  place("cargo-ship", { position: new Vector3(6, 0, 40), scale: 5, rotationY: 2.6 });
  place("speeder", { position: new Vector3(-12, 0, -26), scale: 3, rotationY: 0.7 });
  place("dish", { position: new Vector3(-20, 0, -33), scale: 6, rotationY: 0.4 });
  place("dish", { position: new Vector3(40, 0, -5), scale: 5, rotationY: -1.9 });
  place("structure", { position: new Vector3(-24, 0, 12), scale: 4 });
  place("structure", { position: new Vector3(-24, 4, 12), scale: 4 });
  place("turret", { position: new Vector3(-24, 8, 12), scale: 4, rotationY: 2.2 });
  place("supports", { position: new Vector3(23, 0, 8), scale: 4 });
  place("turret", { position: new Vector3(23, 4, 8), scale: 3.5, rotationY: -2 });
  place("generator", { position: new Vector3(9, 0, -10), scale: 2.2, rotationY: 0.3 });
  place("wireless", { position: new Vector3(-9, 0, -10), scale: 2.2, rotationY: -0.4 });
  place("barrels", { position: new Vector3(11, 0, -7), scale: 2.5 });
  place("crate-wide", { position: new Vector3(-10.5, 0, -7.5), scale: 1.6, rotationY: 0.5 });
  place("crate-medium", { position: new Vector3(-11, 0.37, -7.4), scale: 1.4, rotationY: 0.2 });
  place("container-wide", { position: new Vector3(7.6, 0, -11.5), scale: 2 });

  // Rocks and crystals: two rings, deterministic layout.
  const rand = seeded(1337);
  const rockKeys = ["rock-a", "rock-b", "rock-a", "crystals-a", "crystals-b", "meteor"];
  for (let i = 0; i < 46; i += 1) {
    const angle = rand() * Math.PI * 2;
    const radius = 26 + rand() * 70;
    const key = rockKeys[Math.floor(rand() * rockKeys.length)];
    const position = new Vector3(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
    if (position.length() < 24) continue;
    place(key, { position, scale: 3 + rand() * (key.startsWith("crystals") ? 4 : 7), rotationY: rand() * Math.PI * 2 });
  }

  // Planets hanging in the sky.
  placePlanet(models, statics, "planet-a", new Vector3(-260, 150, 420), 140, 0.2);
  placePlanet(models, statics, "planet-b", new Vector3(380, 90, -120), 70, 1.1);
  placePlanet(models, statics, "planet-c", new Vector3(120, 240, -520), 110, 2.3);

  // Static scenery never moves: freeze matrices so the CPU skips them every frame.
  for (const node of statics) {
    node.computeWorldMatrix(true);
    for (const mesh of node.getChildMeshes(false)) {
      mesh.freezeWorldMatrix();
      mesh.doNotSyncBoundingInfo = true;
    }
  }

  const floorMeshes = statics
    .flatMap((node) => node.getChildMeshes(false))
    .filter((mesh) => mesh.isPickable);

  return { gates, floorMeshes, groundMeshes };
}

function stackRocket(place, base, scale) {
  let y = 0;
  const parts = [
    ["rocket-base", 1.6],
    ["rocket-fuel", 0.5],
    ["rocket-sides", 1],
    ["rocket-fuel", 0.5],
    ["rocket-top", 0.8],
  ];
  place("rocket-fins", { position: base.clone(), scale });
  for (const [key, height] of parts) {
    place(key, { position: base.add(new Vector3(0, y * scale, 0)), scale });
    y += height;
  }
}

function placePlanet(models, statics, key, position, size, spin) {
  const scale = models.heightScale(key, size);
  const node = models.place(key, { position, scale, rotationY: spin });
  node.getChildMeshes(false).forEach((mesh) => {
    mesh.applyFog = false;
    if (mesh.material) mesh.material.fogEnabled = false;
  });
  statics.push(node);
}

function setupSkyAndLight(scene) {
  scene.clearColor = new Color4(0.02, 0.03, 0.06, 1);
  scene.ambientColor = new Color3(0.25, 0.27, 0.35);

  // Sky: Poly Haven's tonemapped panorama on a dome, and the HDR version for reflections.
  const dome = new PhotoDome("sky", `${import.meta.env.BASE_URL}assets/hdri/kloppenheim_02_puresky_4k.jpg`, { resolution: 48, size: 1500 }, scene);
  dome.mesh.isPickable = false;
  dome.mesh.applyFog = false;
  dome.material.fogEnabled = false;
  dome.imageMode = PhotoDome.MODE_MONOSCOPIC;

  const env = new HDRCubeTexture(`${import.meta.env.BASE_URL}assets/hdri/kloppenheim_02_puresky_1k.hdr`, scene, 128, false, true, false, true);
  scene.environmentTexture = env;
  scene.environmentIntensity = 0.9;

  // A night sky gives almost no light, so the flat-coloured Kenney models need real lights.
  const hemi = new HemisphericLight("skyFill", new Vector3(0.2, 1, -0.3), scene);
  hemi.intensity = 0.85;
  hemi.diffuse = new Color3(0.78, 0.84, 1);
  hemi.groundColor = new Color3(0.32, 0.22, 0.2);

  const moon = new DirectionalLight("moonKey", new Vector3(-0.45, -0.8, 0.4), scene);
  moon.intensity = 1.6;
  moon.diffuse = new Color3(1, 0.93, 0.85);

  const deckLight = new PointLight("deckLight", new Vector3(0, 4, 0), scene);
  deckLight.intensity = 18;
  deckLight.diffuse = new Color3(0.55, 0.85, 1);
  deckLight.range = 14;

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.006;
  scene.fogColor = new Color3(0.06, 0.08, 0.14);
}
