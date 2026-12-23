import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { HDRCubeTexture } from "@babylonjs/core/Materials/Textures/hdrCubeTexture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PhotoDome } from "@babylonjs/core/Helpers/photoDome";
import { Scene } from "@babylonjs/core/scene";
import { ARENA } from "../config.js";
import { InstanceBatch, quad, tint } from "../fx/sprites.js";
import { mergeStatics } from "./merge.js";
import { Portals } from "./portals.js";

const ASSETS = `${import.meta.env.BASE_URL}assets/`;
/** Where the bright teal glow on the horizon sits; the key light comes from there too. */
const GLOW_YAW = -0.3;
const SKY_YAW = 0.35; // turns the panorama so the glow lands there

const BEACON = new Color3(1, 0.5, 0.12);
const SCREEN = new Color3(0.2, 0.75, 1);
const CRYSTAL = new Color3(0.1, 0.85, 0.7);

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
 * Returns what the game needs from the world: the spawn gates and their portals.
 */
export function buildArena(scene, models) {
  setupSkyAndLight(scene);

  const statics = [];
  const place = (key, opts) => {
    const node = models.place(key, opts);
    statics.push(node);
    return node;
  };

  buildGround(scene);

  // --- Player deck: 6x6 station floor tiles, 2 m each, top surface at y = 0 ------------
  const tile = 2;
  const deckTiles = 3; // tiles from centre to edge
  for (let ix = -deckTiles; ix < deckTiles; ix += 1) {
    for (let iz = -deckTiles; iz < deckTiles; iz += 1) {
      const edge = ix === -deckTiles || iz === -deckTiles || ix === deckTiles - 1 || iz === deckTiles - 1;
      const key = edge ? "floor-detail" : "floor";
      place(key, {
        position: new Vector3((ix + 0.5) * tile, -0.6, (iz + 0.5) * tile),
        scale: tile,
      });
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

  const gateHeight = models.measure("gate").max.y * 4;
  const portals = new Portals(scene, gates, { height: gateHeight * 0.53, size: gateHeight * 0.95 });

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

  // Soft glows: deck corner beacons, landing lights, crystals. [x, y, z, size, colour]
  const lights = [
    [5.9, 0.25, 5.9, 1.3, BEACON],
    [-5.9, 0.25, 5.9, 1.3, BEACON],
    [5.9, 0.25, -5.9, 1.3, BEACON],
    [-5.9, 0.25, -5.9, 1.3, BEACON],
    [0, 1.05, -4.75, 1.5, SCREEN],
    [-27, 20.4, 31, 5, BEACON],
    [-24, 10.5, 12, 3, BEACON],
    [23, 6.2, 8, 3, BEACON],
    [32, 5, 21, 7, SCREEN],
    [-33, 4, -6, 7, SCREEN],
  ];

  // Rocks and crystals: two rings, deterministic layout.
  const rand = seeded(1337);
  const rockKeys = ["rock-a", "rock-b", "rock-a", "crystals-a", "crystals-b", "crystals-b"];
  for (let i = 0; i < 46; i += 1) {
    const angle = rand() * Math.PI * 2;
    const radius = 26 + rand() * 70;
    const key = rockKeys[Math.floor(rand() * rockKeys.length)];
    const position = new Vector3(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
    if (position.length() < 24) continue;
    if (key.startsWith("crystals")) lights.push([position.x * 0.97, 1.6, position.z * 0.97, 9, CRYSTAL]);
    place(key, { position, scale: 3 + rand() * (key.startsWith("crystals") ? 4 : 7), rotationY: rand() * Math.PI * 2 });
  }

  // Far ridges: the same rocks at mountain size, mostly swallowed by the haze.
  for (let i = 0; i < 16; i += 1) {
    const angle = (i / 16) * Math.PI * 2 + rand() * 0.3;
    const radius = 105 + rand() * 45;
    place(i % 2 ? "rock-a" : "rock-b", {
      position: new Vector3(Math.sin(angle) * radius, -2, Math.cos(angle) * radius),
      scale: 26 + rand() * 34,
      rotationY: rand() * Math.PI * 2,
    });
  }

  const glow = new Texture(`${ASSETS}particles/circle_05.png`, scene);
  glow.hasAlpha = true;
  const beacons = new InstanceBatch(scene, { name: "beacon", mesh: quad(scene, "beaconSource"), texture: glow, alphaIndex: 4 });
  for (const [x, y, z, size, color] of lights) {
    const light = beacons.add(true);
    light.position.set(x, y, z);
    light.scaling.setAll(size);
    tint(light, color, 0.6);
    light.setEnabled(true);
  }

  // Planets hanging in the sky.
  placePlanet(models, "planet-a", new Vector3(230, 170, 430), 130, 0.5);
  placePlanet(models, "planet-b", new Vector3(-400, 150, 130), 80, 1.1);
  placePlanet(models, "planet-c", new Vector3(120, 240, -520), 110, 2.3);

  mergeStatics(scene, statics);

  return { gates, portals };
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

function placePlanet(models, key, position, size, spin) {
  const scale = models.heightScale(key, size);
  const node = models.place(key, { position, scale, rotationY: spin });
  node.computeWorldMatrix(true);
  node.getChildMeshes(false).forEach((mesh) => {
    mesh.applyFog = false;
    if (mesh.material) mesh.material.fogEnabled = false;
    mesh.freezeWorldMatrix();
  });
}

/**
 * Cracked riverbed out to the horizon. The rim fades to transparent so the ground melts into the
 * lower half of the sky panorama instead of ending in a hard line.
 */
function buildGround(scene) {
  const size = ARENA.groundSize;
  const ground = MeshBuilder.CreateGround("ground", { width: size, height: size, subdivisions: 72 }, scene);
  ground.position.y = -0.02;
  const positions = ground.getVerticesData(VertexBuffer.PositionKind);
  const colors = [];
  const solid = size * 0.2;
  const rim = size * 0.48;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const z = positions[i + 2];
    const r = Math.hypot(x, z);
    // Broad light/dark patches break up the texture's repetition.
    const patch = 0.8 + 0.2 * Math.sin(x * 0.13 + Math.sin(z * 0.09) * 2) * Math.cos(z * 0.11 + x * 0.04);
    const fade = Math.max(0, Math.min(1, (rim - r) / (rim - solid)));
    colors.push(patch * 0.95, patch * 0.8, patch, fade * fade * (3 - 2 * fade));
  }
  ground.setVerticesData(VertexBuffer.ColorKind, colors);
  ground.hasVertexAlpha = true;
  ground.alphaIndex = 0;
  ground.isPickable = false;

  const material = new PBRMaterial("groundMat", scene);
  const tiled = (kind) => {
    const texture = new Texture(`${ASSETS}textures/mud_cracked_dry_riverbed_002_${kind}_1k.jpg`, scene);
    texture.uScale = texture.vScale = size / 5;
    texture.anisotropicFilteringLevel = 8;
    return texture;
  };
  material.albedoTexture = tiled("diff");
  material.bumpTexture = tiled("nor_gl");
  material.invertNormalMapY = true;
  material.metallic = 0;
  material.roughness = 0.82;
  ground.material = material;
  ground.freezeWorldMatrix();
  return ground;
}

function setupSkyAndLight(scene) {
  scene.clearColor = new Color4(0.05, 0.04, 0.1, 1);
  scene.ambientColor = new Color3(0.2, 0.18, 0.3);
  // Particles, guns and tracers live in group 1; keep the world's depth so nothing shows through walls.
  scene.setRenderingAutoClearDepthStencil(1, false, false, false);
  scene.imageProcessingConfiguration.contrast = 1.15;
  scene.imageProcessingConfiguration.exposure = 1;

  // Sky: Poly Haven's tonemapped panorama on a dome, and the HDR version for reflections.
  const dome = new PhotoDome("sky", `${ASSETS}hdri/qwantani_night_puresky_4k.jpg`, { resolution: 48, size: 1500 }, scene);
  dome.mesh.isPickable = false;
  dome.mesh.applyFog = false;
  dome.material.fogEnabled = false;
  dome.imageMode = PhotoDome.MODE_MONOSCOPIC;
  dome.mesh.rotation.y = SKY_YAW;

  const env = new HDRCubeTexture(`${ASSETS}hdri/qwantani_night_puresky_1k.hdr`, scene, 128, false, true, false, true);
  env.rotationY = SKY_YAW;
  scene.environmentTexture = env;
  scene.environmentIntensity = 0.35;

  // A night sky gives almost no light, so the flat-coloured models need real lights.
  const hemi = new HemisphericLight("skyFill", new Vector3(0, 1, 0), scene);
  hemi.intensity = 0.36;
  hemi.diffuse = new Color3(0.66, 0.6, 1);
  hemi.groundColor = new Color3(0.3, 0.16, 0.26);

  // Warm key from behind the player lights the faces of whatever is coming at them...
  const key = new DirectionalLight("key", new Vector3(0.4, -0.75, 0.75), scene);
  key.intensity = 0.75;
  key.diffuse = new Color3(1, 0.86, 0.74);

  // ...and the teal horizon glow rims them from the front.
  const rim = new DirectionalLight("rim", new Vector3(-Math.sin(GLOW_YAW), -0.3, -Math.cos(GLOW_YAW)), scene);
  rim.intensity = 1.1;
  rim.diffuse = new Color3(0.35, 0.95, 0.95);

  const deckLight = new PointLight("deckLight", new Vector3(0, 3.4, 0), scene);
  deckLight.intensity = 5;
  deckLight.diffuse = new Color3(0.5, 0.85, 1);
  deckLight.range = 16;

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0095;
  scene.fogColor = new Color3(0.17, 0.14, 0.28);
}
