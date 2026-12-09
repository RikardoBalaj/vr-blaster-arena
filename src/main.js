import "./styles.css";

import {
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  Engine,
  GlowLayer,
  HemisphericLight,
  Matrix,
  MeshBuilder,
  PointerEventTypes,
  Ray,
  Scene,
  StandardMaterial,
  TransformNode,
  UniversalCamera,
  Vector3,
  WebXRState,
} from "@babylonjs/core";
import "@babylonjs/core/Audio/audioEngine";
import "@babylonjs/core/Helpers/sceneHelpers";
import { WebXRFeatureName } from "@babylonjs/core/XR/webXRFeaturesManager";
import { WebXRControllerComponent } from "@babylonjs/core/XR/motionController/webXRControllerComponent";
import "@babylonjs/core/XR/features/WebXRControllerMovement";
import { createIcons, Maximize, RotateCcw, Volume2, VolumeX } from "lucide";

const canvas = document.querySelector("#renderCanvas");
const scoreEl = document.querySelector("#score");
const waveEl = document.querySelector("#wave");
const healthEl = document.querySelector("#health");
const energyBar = document.querySelector("#energyBar");
const resultPanel = document.querySelector("#resultPanel");
const resultLabel = document.querySelector("#resultLabel");
const resultScore = document.querySelector("#resultScore");
const restartBtn = document.querySelector("#restartBtn");
const fullscreenBtn = document.querySelector("#fullscreenBtn");
const muteBtn = document.querySelector("#muteBtn");
const playAgainBtn = document.querySelector("#playAgainBtn");
const enterVrBtn = document.querySelector("#enterVrBtn");
const xrStatus = document.querySelector("#xrStatus");

createIcons({
  icons: {
    Maximize,
    RotateCcw,
    Volume2,
    VolumeX,
  },
});

const engine = new Engine(canvas, true, {
  antialias: true,
  preserveDrawingBuffer: true,
  stencil: true,
});

const scene = new Scene(engine);
scene.clearColor = new Color4(0.02, 0.018, 0.015, 1);
scene.collisionsEnabled = true;

const state = {
  score: 0,
  wave: 1,
  health: 100,
  energy: 100,
  heatDrain: 13,
  energyRegen: 26,
  shotCooldown: 125,
  lastShotAt: 0,
  running: true,
  muted: false,
  inXR: false,
  xrMovement: null,
  xrExperience: null,
  xrSupported: false,
};

const ARENA_HALF_SIZE = 16;
const XR_MOVE_SPEED = 1.45;
const XR_TURN_SPEED = 2.15;
const XR_MOVE_DEADZONE = 0.16;
const XR_TURN_DEADZONE = 0.34;

const navObstacles = [];
const visualBursts = [];
const controllerBlasters = new Map();
const playerAudio = {
  lastPosition: null,
  stride: 0,
  stepSide: 0,
};
let audioContext = null;
const tmpRay = new Ray(Vector3.Zero(), Vector3.Forward());

const materials = createMaterials(scene);
createSkybox(scene);
const arena = createArena(scene, materials);
const camera = createCamera(scene);
const desktopWeapon = createDesktopPistol(camera);
createLighting(scene);
createAmbientParticles(scene, materials);
const vrHud = createVrHud(scene);

const sounds = createSounds();
wireDomControls();
wireDesktopControls();
setupXR(scene, arena.ground).catch((error) => {
  console.warn("WebXR setup failed:", error);
});
registerServiceWorker();

resetMatch();

engine.runRenderLoop(() => {
  const delta = Math.min(engine.getDeltaTime() / 1000, 0.05);
  updateGame(delta);
  scene.render();
});

window.addEventListener("resize", () => engine.resize());

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) {
    return;
  }

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.warn("Service worker registration failed:", error);
    });
  });
}

function createCamera(gameScene) {
  const cam = new UniversalCamera("playerCamera", new Vector3(0, 1.75, -7.6), gameScene);
  cam.minZ = 0.05;
  cam.speed = 0.44;
  cam.angularSensibility = 3600;
  cam.inertia = 0.4;
  cam.checkCollisions = true;
  cam.applyGravity = false;
  cam.ellipsoid = new Vector3(0.42, 0.9, 0.42);
  cam.keysUp.push(87);
  cam.keysDown.push(83);
  cam.keysLeft.push(65);
  cam.keysRight.push(68);
  cam.attachControl(canvas, true);
  cam.setTarget(new Vector3(0, 1.7, 3));
  gameScene.activeCamera = cam;
  return cam;
}

function createLighting(gameScene) {
  gameScene.fogMode = Scene.FOGMODE_EXP2;
  gameScene.fogColor = new Color3(0.08, 0.095, 0.105);
  gameScene.fogDensity = 0.012;

  const hemi = new HemisphericLight("softAmbient", new Vector3(-0.3, 1, 0.4), gameScene);
  hemi.intensity = 0.62;
  hemi.diffuse = new Color3(0.78, 0.86, 0.92);
  hemi.groundColor = new Color3(0.23, 0.19, 0.15);

  const key = new DirectionalLight("arenaKey", new Vector3(-0.4, -0.9, 0.35), gameScene);
  key.position = new Vector3(7, 11, -4);
  key.intensity = 1.25;

  const glow = new GlowLayer("neonGlow", gameScene);
  glow.intensity = 0.5;
}

function createSkybox(gameScene) {
  const skyTexture = new DynamicTexture("proceduralSkyboxTexture", { width: 2048, height: 1024 }, gameScene, false);
  const ctx = skyTexture.getContext();
  const gradient = ctx.createLinearGradient(0, 0, 0, 1024);
  gradient.addColorStop(0, "#10182a");
  gradient.addColorStop(0.42, "#244457");
  gradient.addColorStop(0.72, "#655a54");
  gradient.addColorStop(1, "#151614");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 2048, 1024);

  ctx.fillStyle = "rgba(255, 248, 223, 0.82)";
  for (let i = 0; i < 360; i += 1) {
    const x = Math.random() * 2048;
    const y = Math.random() * 460;
    const r = Math.random() * 1.7 + 0.35;
    ctx.globalAlpha = Math.random() * 0.55 + 0.18;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 14; i += 1) {
    const x = randomBetween(0, 2048);
    const y = randomBetween(610, 840);
    const radius = randomBetween(90, 220);
    const haze = ctx.createRadialGradient(x, y, 0, x, y, radius);
    haze.addColorStop(0, "rgba(48, 214, 183, 0.12)");
    haze.addColorStop(1, "rgba(48, 214, 183, 0)");
    ctx.fillStyle = haze;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  skyTexture.update();

  const skyMaterial = new StandardMaterial("proceduralSkyboxMaterial", gameScene);
  skyMaterial.backFaceCulling = false;
  skyMaterial.disableDepthWrite = true;
  skyMaterial.disableLighting = true;
  skyMaterial.diffuseTexture = skyTexture;
  skyMaterial.emissiveTexture = skyTexture;
  skyMaterial.specularColor = Color3.Black();

  const skybox = MeshBuilder.CreateBox("proceduralSkybox", { size: 220 }, gameScene);
  skybox.material = skyMaterial;
  skybox.infiniteDistance = true;
  skybox.isPickable = false;
  skybox.renderingGroupId = 0;
  return skybox;
}

function createMaterials(gameScene) {
  const floor = new StandardMaterial("floorMat", gameScene);
  floor.diffuseColor = new Color3(0.21, 0.22, 0.2);
  floor.specularColor = new Color3(0.08, 0.07, 0.05);

  const wall = new StandardMaterial("wallMat", gameScene);
  wall.diffuseColor = new Color3(0.3, 0.325, 0.32);
  wall.specularColor = new Color3(0.18, 0.18, 0.16);
  wall.alpha = 1;
  wall.backFaceCulling = false;

  const wallTrim = new StandardMaterial("wallTrimMat", gameScene);
  wallTrim.diffuseColor = new Color3(0.48, 0.42, 0.32);
  wallTrim.specularColor = new Color3(0.75, 0.64, 0.44);
  wallTrim.alpha = 1;
  wallTrim.backFaceCulling = false;

  const darkPanel = new StandardMaterial("darkPanelMat", gameScene);
  darkPanel.diffuseColor = new Color3(0.14, 0.17, 0.175);
  darkPanel.specularColor = new Color3(0.14, 0.18, 0.18);
  darkPanel.alpha = 1;
  darkPanel.backFaceCulling = false;

  const distant = new StandardMaterial("distantStructureMat", gameScene);
  distant.diffuseColor = new Color3(0.09, 0.11, 0.12);
  distant.emissiveColor = new Color3(0.015, 0.03, 0.035);
  distant.specularColor = Color3.Black();

  const bronze = new StandardMaterial("bronzeMat", gameScene);
  bronze.diffuseColor = new Color3(0.48, 0.32, 0.18);
  bronze.specularColor = new Color3(0.58, 0.39, 0.18);

  const pistolFrame = new StandardMaterial("pistolFrameMat", gameScene);
  pistolFrame.diffuseColor = new Color3(0.08, 0.095, 0.1);
  pistolFrame.specularColor = new Color3(0.48, 0.54, 0.54);
  pistolFrame.fogEnabled = false;

  const pistolSlide = new StandardMaterial("pistolSlideMat", gameScene);
  pistolSlide.diffuseColor = new Color3(0.34, 0.38, 0.38);
  pistolSlide.specularColor = new Color3(0.74, 0.78, 0.74);
  pistolSlide.fogEnabled = false;

  const pistolGrip = new StandardMaterial("pistolGripMat", gameScene);
  pistolGrip.diffuseColor = new Color3(0.075, 0.07, 0.062);
  pistolGrip.specularColor = new Color3(0.22, 0.19, 0.15);
  pistolGrip.fogEnabled = false;

  const pistolAccent = new StandardMaterial("pistolAccentMat", gameScene);
  pistolAccent.diffuseColor = new Color3(0.28, 0.8, 0.74);
  pistolAccent.emissiveColor = new Color3(0.05, 0.26, 0.23);
  pistolAccent.specularColor = new Color3(0.5, 0.9, 0.84);
  pistolAccent.fogEnabled = false;

  const target = new StandardMaterial("targetMat", gameScene);
  target.diffuseColor = new Color3(0.08, 0.36, 1);
  target.emissiveColor = new Color3(0.02, 0.16, 0.62);
  target.specularColor = new Color3(0.5, 0.75, 1);

  const targetCore = new StandardMaterial("targetCoreMat", gameScene);
  targetCore.diffuseColor = new Color3(0.45, 0.9, 1);
  targetCore.emissiveColor = new Color3(0.1, 0.58, 1);

  const laser = new StandardMaterial("laserMat", gameScene);
  laser.diffuseColor = new Color3(1, 0.82, 0.34);
  laser.emissiveColor = new Color3(1, 0.46, 0.12);
  laser.alpha = 0.92;
  laser.disableLighting = true;
  laser.fogEnabled = false;

  const impact = new StandardMaterial("impactMat", gameScene);
  impact.diffuseColor = new Color3(1, 0.88, 0.46);
  impact.emissiveColor = new Color3(1, 0.42, 0.12);
  impact.disableLighting = true;
  impact.fogEnabled = false;

  const shield = new StandardMaterial("shieldMat", gameScene);
  shield.diffuseColor = new Color3(0.3, 0.85, 0.76);
  shield.emissiveColor = new Color3(0.08, 0.5, 0.44);
  shield.alpha = 0.32;

  const glass = new StandardMaterial("glassMat", gameScene);
  glass.diffuseColor = new Color3(0.09, 0.44, 0.46);
  glass.emissiveColor = new Color3(0.02, 0.14, 0.15);
  glass.specularColor = new Color3(0.22, 0.42, 0.42);
  glass.alpha = 1;
  glass.backFaceCulling = false;

  return {
    floor,
    wall,
    wallTrim,
    darkPanel,
    distant,
    bronze,
    pistolFrame,
    pistolSlide,
    pistolGrip,
    pistolAccent,
    target,
    targetCore,
    laser,
    impact,
    shield,
    glass,
  };
}

function createArena(gameScene, mats) {
  const ground = MeshBuilder.CreateGround("ground", { width: 42, height: 42, subdivisions: 32 }, gameScene);
  ground.material = mats.floor;
  ground.checkCollisions = true;

  const gridTexture = new DynamicTexture("floorGrid", { width: 1024, height: 1024 }, gameScene, false);
  const ctx = gridTexture.getContext();
  ctx.fillStyle = "#262a27";
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.strokeStyle = "rgba(255, 248, 223, 0.08)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 1024; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(48, 214, 183, 0.22)";
  ctx.lineWidth = 4;
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.arc(512, 512, 92 + i * 86, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255, 209, 102, 0.2)";
  ctx.lineWidth = 5;
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(512, 512);
    ctx.lineTo(512 + Math.cos(angle) * 470, 512 + Math.sin(angle) * 470);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(48, 214, 183, 0.45)";
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 988, 988);
  gridTexture.update();
  mats.floor.diffuseTexture = gridTexture;
  mats.floor.diffuseTexture.uScale = 3;
  mats.floor.diffuseTexture.vScale = 3;

  const wallTexture = new DynamicTexture("wallTexture", { width: 1024, height: 512 }, gameScene, false);
  const wallCtx = wallTexture.getContext();
  wallCtx.fillStyle = "#465052";
  wallCtx.fillRect(0, 0, 1024, 512);
  wallCtx.strokeStyle = "rgba(255, 248, 223, 0.1)";
  wallCtx.lineWidth = 4;
  for (let x = 0; x <= 1024; x += 128) {
    wallCtx.beginPath();
    wallCtx.moveTo(x, 0);
    wallCtx.lineTo(x, 512);
    wallCtx.stroke();
  }
  for (let y = 0; y <= 512; y += 96) {
    wallCtx.beginPath();
    wallCtx.moveTo(0, y);
    wallCtx.lineTo(1024, y);
    wallCtx.stroke();
  }
  wallCtx.strokeStyle = "rgba(48, 214, 183, 0.32)";
  wallCtx.lineWidth = 6;
  wallCtx.strokeRect(28, 28, 968, 456);
  wallCtx.strokeStyle = "rgba(0, 0, 0, 0.26)";
  wallCtx.lineWidth = 12;
  wallCtx.strokeRect(4, 4, 1016, 504);
  wallTexture.update();
  mats.wall.diffuseTexture = wallTexture;
  mats.wall.diffuseTexture.uScale = 2;
  mats.wall.diffuseTexture.vScale = 1;

  const wallHeight = 7.3;
  const wallThickness = 0.72;
  const wallLength = ARENA_HALF_SIZE * 2 + 2;
  const faceOffset = wallThickness / 2 + 0.045;
  const wallSpecs = [
    { name: "northWall", x: 0, z: ARENA_HALF_SIZE, width: wallLength, depth: wallThickness, axis: "x", normal: -1 },
    { name: "southWall", x: 0, z: -ARENA_HALF_SIZE, width: wallLength, depth: wallThickness, axis: "x", normal: 1 },
    { name: "westWall", x: -ARENA_HALF_SIZE, z: 0, width: wallThickness, depth: wallLength, axis: "z", normal: 1 },
    { name: "eastWall", x: ARENA_HALF_SIZE, z: 0, width: wallThickness, depth: wallLength, axis: "z", normal: -1 },
  ];

  for (const spec of wallSpecs) {
    const wall = MeshBuilder.CreateBox(spec.name, { width: spec.width, height: wallHeight, depth: spec.depth }, gameScene);
    wall.position.set(spec.x, wallHeight / 2, spec.z);
    wall.material = mats.wall;
    wall.checkCollisions = true;
    wall.isPickable = false;

    const innerPlate = MeshBuilder.CreateBox(`${spec.name}InnerPlate`, makeWallPartSize(spec.axis, wallLength - 0.3, wallHeight - 0.45, 0.16), gameScene);
    setWallPartPosition(innerPlate, spec, wallHeight / 2, faceOffset + 0.01);
    innerPlate.material = mats.darkPanel;
    innerPlate.checkCollisions = true;
    innerPlate.isPickable = false;

    const armorPlate = MeshBuilder.CreateBox(`${spec.name}ArmorPlate`, makeWallPartSize(spec.axis, wallLength - 1.1, wallHeight - 1.15, 0.1), gameScene);
    setWallPartPosition(armorPlate, spec, wallHeight / 2 - 0.06, faceOffset + 0.055);
    armorPlate.material = mats.wall;
    armorPlate.checkCollisions = true;
    armorPlate.isPickable = false;

    const lightStrip = MeshBuilder.CreateBox(`${spec.name}LightStrip`, makeWallPartSize(spec.axis, wallLength - 2.4, 0.08, 0.08), gameScene);
    setWallPartPosition(lightStrip, spec, 4.85, faceOffset + 0.035);
    lightStrip.material = mats.laser;

    const topRail = MeshBuilder.CreateBox(`${spec.name}TopRail`, makeWallPartSize(spec.axis, wallLength + 0.6, 0.34, 0.28), gameScene);
    setWallPartPosition(topRail, spec, wallHeight - 0.18, faceOffset);
    topRail.material = mats.wallTrim;

    const bottomRail = MeshBuilder.CreateBox(`${spec.name}BottomRail`, makeWallPartSize(spec.axis, wallLength + 0.2, 0.24, 0.22), gameScene);
    setWallPartPosition(bottomRail, spec, 0.42, faceOffset);
    bottomRail.material = mats.wallTrim;

    for (let i = -14; i <= 14; i += 4) {
      const panel = MeshBuilder.CreateBox(`${spec.name}InsetPanel${i}`, makeWallPartSize(spec.axis, 2.7, 2.55, 0.08), gameScene);
      setWallPartPosition(panel, spec, 2.75, faceOffset + 0.015, i);
      panel.material = mats.darkPanel;

      const rib = MeshBuilder.CreateBox(`${spec.name}Rib${i}`, makeWallPartSize(spec.axis, 0.16, wallHeight + 0.25, 0.22), gameScene);
      setWallPartPosition(rib, spec, wallHeight / 2, faceOffset + 0.04, i + 1.8);
      rib.material = mats.wallTrim;
    }
  }

  for (let i = 0; i < 20; i += 1) {
    const angle = (i / 20) * Math.PI * 2;
    const post = MeshBuilder.CreateCylinder(`arenaPost${i}`, { height: 4.8, diameter: 0.24, tessellation: 8 }, gameScene);
    post.position.set(Math.cos(angle) * 14.1, 2.4, Math.sin(angle) * 14.1);
    post.material = i % 2 === 0 ? mats.wallTrim : mats.glass;
  }

  const coverSpecs = [
    [-8.8, -5.2, 3.8, 1.05, 0.85],
    [-4.5, 6.4, 2.4, 0.9, 2.4],
    [5.2, -7.1, 2.9, 0.9, 1.8],
    [8.5, 4.8, 3.5, 1.05, 0.85],
  ];

  for (const [x, z, width, height, depth] of coverSpecs) {
    const cover = MeshBuilder.CreateBox(`coverBlock${x}${z}`, { width, height, depth }, gameScene);
    cover.position.set(x, height / 2, z);
    cover.rotation.y = randomBetween(-0.18, 0.18);
    cover.material = mats.darkPanel;
    cover.checkCollisions = true;
    registerNavObstacle(x, z, width, depth, 0.55, cover.rotation.y);

    const trim = MeshBuilder.CreateBox(`coverTrim${x}${z}`, { width: width + 0.08, height: 0.08, depth: depth + 0.08 }, gameScene);
    trim.position.set(x, height + 0.05, z);
    trim.rotation.y = cover.rotation.y;
    trim.material = mats.wallTrim;
  }

  const cornerPositions = [
    [-14.5, -14.5],
    [-14.5, 14.5],
    [14.5, -14.5],
    [14.5, 14.5],
  ];

  for (const [x, z] of cornerPositions) {
    const tower = MeshBuilder.CreateCylinder("cornerTower", { height: 5.4, diameter: 0.72, tessellation: 10 }, gameScene);
    tower.position.set(x, 2.7, z);
    tower.material = mats.wallTrim;
    tower.checkCollisions = true;
    registerNavObstacle(x, z, 1.25, 1.25, 0.35);

    const beacon = MeshBuilder.CreateTorus("cornerBeacon", { diameter: 0.92, thickness: 0.035, tessellation: 36 }, gameScene);
    beacon.position.set(x, 5.55, z);
    beacon.rotation.x = Math.PI / 2;
    beacon.material = mats.laser;
  }

  for (let i = 0; i < 8; i += 1) {
    const z = -12 + i * 3.4;
    const cable = MeshBuilder.CreateTube(
      `overheadCable${i}`,
      {
        path: [
          new Vector3(-ARENA_HALF_SIZE + 0.7, 6.8 + Math.sin(i) * 0.25, z),
          new Vector3(-4.2, 7.55 + Math.cos(i) * 0.28, z + 0.35),
          new Vector3(4.2, 7.35 + Math.sin(i * 0.6) * 0.22, z - 0.35),
          new Vector3(ARENA_HALF_SIZE - 0.7, 6.8 + Math.cos(i) * 0.25, z),
        ],
        radius: 0.035,
        tessellation: 8,
      },
      gameScene
    );
    cable.material = i % 2 === 0 ? mats.darkPanel : mats.glass;
  }

  const base = MeshBuilder.CreateCylinder("baseRing", { height: 0.08, diameter: 4.4, tessellation: 96 }, gameScene);
  base.position.y = 0.045;
  base.material = mats.shield;

  const pad = MeshBuilder.CreateTorus("spawnPad", { diameter: 3.8, thickness: 0.055, tessellation: 96 }, gameScene);
  pad.position.y = 0.11;
  pad.material = mats.laser;

  createDistantStructures(gameScene, mats);

  return { ground };
}

function makeWallPartSize(axis, length, height, thickness) {
  return axis === "x"
    ? { width: length, height, depth: thickness }
    : { width: thickness, height, depth: length };
}

function setWallPartPosition(mesh, spec, y, inset, along = 0) {
  if (spec.axis === "x") {
    mesh.position.set(along, y, spec.z + spec.normal * inset);
    return;
  }

  mesh.position.set(spec.x + spec.normal * inset, y, along);
}

function registerNavObstacle(x, z, width, depth, padding = 0, rotationY = 0) {
  const cos = Math.abs(Math.cos(rotationY));
  const sin = Math.abs(Math.sin(rotationY));
  navObstacles.push({
    x,
    z,
    halfWidth: (width * cos + depth * sin) / 2 + padding,
    halfDepth: (width * sin + depth * cos) / 2 + padding,
  });
}

function createDistantStructures(gameScene, mats) {
  for (let i = 0; i < 32; i += 1) {
    const angle = (i / 32) * Math.PI * 2 + randomBetween(-0.04, 0.04);
    const radius = randomBetween(25, 42);
    const height = randomBetween(5.5, 17);
    const width = randomBetween(0.7, 2.2);
    const tower = MeshBuilder.CreateBox(`distantTower${i}`, { width, height, depth: randomBetween(0.7, 2.6) }, gameScene);
    tower.position.set(Math.cos(angle) * radius, height / 2 - 0.3, Math.sin(angle) * radius);
    tower.rotation.y = -angle + randomBetween(-0.18, 0.18);
    tower.material = mats.distant;
    tower.isPickable = false;

    if (i % 3 === 0) {
      const beacon = MeshBuilder.CreateBox(`distantBeacon${i}`, { width: width * 0.7, height: 0.08, depth: 0.08 }, gameScene);
      beacon.position.copyFrom(tower.position);
      beacon.position.y += height / 2 + 0.05;
      beacon.rotation.y = tower.rotation.y;
      beacon.material = i % 2 === 0 ? mats.laser : mats.glass;
      beacon.isPickable = false;
    }
  }
}

function createAmbientParticles(gameScene, mats) {
  for (let i = 0; i < 42; i += 1) {
    const spark = MeshBuilder.CreateSphere(`dust${i}`, { diameter: 0.035 + Math.random() * 0.04, segments: 8 }, gameScene);
    spark.position.set(randomBetween(-14, 14), randomBetween(1.2, 5), randomBetween(-14, 14));
    spark.material = i % 3 === 0 ? mats.impact : mats.glass;
    spark.metadata = {
      drift: randomBetween(0.15, 0.55),
      phase: Math.random() * Math.PI * 2,
    };
    visualBursts.push({ mesh: spark, ttl: Number.POSITIVE_INFINITY, maxTtl: 1, ambient: true });
  }
}

function createVrHud(gameScene) {
  const texture = new DynamicTexture("vrHudTexture", { width: 1024, height: 256 }, gameScene, true);
  texture.hasAlpha = true;

  const material = new StandardMaterial("vrHudMaterial", gameScene);
  material.diffuseTexture = texture;
  material.emissiveTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.backFaceCulling = false;
  material.disableLighting = true;

  const panel = MeshBuilder.CreatePlane("vrHudPanel", { width: 2.8, height: 0.7 }, gameScene);
  panel.material = material;
  panel.isVisible = false;
  panel.renderingGroupId = 2;

  return { panel, texture, lastText: "" };
}

function createSounds() {
  return {
    shot: { kind: "shot" },
    hit: { kind: "hit" },
    explosion: { kind: "explosion" },
    footstep: { kind: "footstep" },
  };
}

function wireDomControls() {
  restartBtn.addEventListener("click", resetMatch);
  playAgainBtn.addEventListener("click", resetMatch);
  enterVrBtn.addEventListener("click", enterVrFromPanel);

  fullscreenBtn.addEventListener("click", () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
      return;
    }
    document.documentElement.requestFullscreen?.();
  });

  muteBtn.addEventListener("click", () => {
    state.muted = !state.muted;
    const icon = state.muted ? "volume-x" : "volume-2";
    muteBtn.innerHTML = `<i data-lucide="${icon}"></i>`;
    createIcons({ icons: { Volume2, VolumeX } });
  });
}

function wireDesktopControls() {
  scene.onPointerObservable.add((pointerInfo) => {
    if (pointerInfo.type !== PointerEventTypes.POINTERDOWN || pointerInfo.event.button !== 0) {
      return;
    }

    unlockAudioContext();

    if (!state.inXR) {
      canvas.requestPointerLock?.();
      fireFromCamera();
    }
  });

  window.addEventListener("keydown", (event) => {
    unlockAudioContext();

    if (event.code === "Space" && !state.inXR) {
      fireFromCamera();
    }

    if (event.code === "KeyR") {
      resetMatch();
    }
  });
}

async function setupXR(gameScene, floorMesh) {
  const xr = await gameScene.createDefaultXRExperienceAsync({
    floorMeshes: [floorMesh],
    disableTeleportation: true,
    uiOptions: {
      sessionMode: "immersive-vr",
      referenceSpaceType: "local-floor",
    },
    optionalFeatures: true,
  });
  state.xrExperience = xr;

  state.xrMovement = xr.baseExperience.featuresManager.enableFeature(WebXRFeatureName.MOVEMENT, "stable", {
    xrInput: xr.input,
    movementEnabled: true,
    movementOrientationFollowsViewerPose: true,
    movementOrientationFollowsController: false,
    movementSpeed: XR_MOVE_SPEED,
    movementThreshold: XR_MOVE_DEADZONE,
    rotationEnabled: true,
    rotationSpeed: XR_TURN_SPEED,
    rotationThreshold: XR_TURN_DEADZONE,
    customRegistrationConfigurations: createQuestMovementControls(),
  });

  xr.baseExperience.onStateChangedObservable.add((xrState) => {
    state.inXR = xrState === WebXRState.IN_XR;
    document.body.classList.toggle("is-xr", state.inXR);
    setVrPanelState(state.xrSupported, state.inXR ? "In VR" : state.xrSupported ? "Quest Link ready" : "Headset not exposed");
    if (state.xrMovement) {
      state.xrMovement.movementEnabled = state.inXR;
      state.xrMovement.rotationEnabled = state.inXR;
    }
  });

  xr.input.onControllerAddedObservable.add((controller) => {
    addControllerBlaster(controller);

    controller.onMotionControllerInitObservable.add((motionController) => {
      const trigger =
        motionController.getComponent("xr-standard-trigger") ||
        motionController.getComponent("trigger");

      trigger?.onButtonStateChangedObservable.add(() => {
        if (trigger.changes.pressed && trigger.pressed) {
          fireFromController(controller);
        }
      });
    });
  });

  xr.input.onControllerRemovedObservable.add((controller) => {
    const blaster = controllerBlasters.get(controller.uniqueId);
    blaster?.dispose();
    controllerBlasters.delete(controller.uniqueId);
  });

  await refreshVrAvailability();
}

async function refreshVrAvailability() {
  if (!state.xrExperience?.baseExperience?.sessionManager) {
    setVrPanelState(false, "VR helper not ready");
    return;
  }

  if (!window.isSecureContext) {
    setVrPanelState(false, "Open from localhost");
    return;
  }

  if (!navigator.xr) {
    setVrPanelState(false, "Browser has no WebXR");
    return;
  }

  try {
    const supported = await state.xrExperience.baseExperience.sessionManager.isSessionSupportedAsync("immersive-vr");
    state.xrSupported = supported;
    setVrPanelState(supported, supported ? "Quest Link ready" : "Headset not exposed");
  } catch (error) {
    state.xrSupported = false;
    setVrPanelState(false, "VR check failed");
    console.warn("WebXR support check failed:", error);
  }
}

function setVrPanelState(enabled, message) {
  enterVrBtn.disabled = !enabled;
  enterVrBtn.textContent = state.inXR ? "Exit" : "VR";
  xrStatus.textContent = message;
}

async function enterVrFromPanel() {
  if (!state.xrExperience?.baseExperience || !state.xrSupported) {
    await refreshVrAvailability();
    return;
  }

  try {
    if (state.inXR) {
      await state.xrExperience.baseExperience.exitXRAsync();
      return;
    }

    await state.xrExperience.baseExperience.enterXRAsync("immersive-vr", "local-floor", state.xrExperience.renderTarget, {
      optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking", "layers"],
    });
  } catch (error) {
    setVrPanelState(false, "Could not enter VR");
    console.warn("Could not enter VR:", error);
    window.setTimeout(refreshVrAvailability, 1500);
  }
}

function createQuestMovementControls() {
  const thumbControls = [WebXRControllerComponent.THUMBSTICK_TYPE, WebXRControllerComponent.TOUCHPAD_TYPE];

  return [
    {
      allowedComponentTypes: thumbControls,
      forceHandedness: "left",
      axisChangedHandler: (axes, movementState) => {
        movementState.moveX = normalizeThumbstickAxis(axes.x, XR_MOVE_DEADZONE);
        movementState.moveY = normalizeThumbstickAxis(axes.y, XR_MOVE_DEADZONE);
      },
    },
    {
      allowedComponentTypes: thumbControls,
      forceHandedness: "right",
      axisChangedHandler: (axes, movementState) => {
        movementState.rotateX = normalizeThumbstickAxis(axes.x, XR_TURN_DEADZONE);
        movementState.rotateY = 0;
      },
    },
  ];
}

function normalizeThumbstickAxis(value, deadzone) {
  const magnitude = Math.abs(value);
  if (magnitude <= deadzone) {
    return 0;
  }

  const scaled = (magnitude - deadzone) / (1 - deadzone);
  return Math.sign(value) * Math.min(scaled, 1);
}

function addControllerBlaster(controller) {
  const handedness = controller.inputSource?.handedness || "right";
  const pistol = createPistolModel(`controllerPistol-${controller.uniqueId}`, {
    handedness,
    scale: 0.92,
  });

  pistol.root.parent = controller.grip || controller.pointer;
  pistol.root.position.set(handedness === "left" ? -0.015 : 0.015, -0.045, 0.085);
  pistol.root.rotation.set(0.02, 0, handedness === "left" ? 0.08 : -0.08);
  pistol.basePosition.copyFrom(pistol.root.position);
  pistol.baseRotation.copyFrom(pistol.root.rotation);
  controllerBlasters.set(controller.uniqueId, pistol);
}

function createDesktopPistol(cam) {
  const pistol = createPistolModel("desktopPistol", {
    handedness: "right",
    scale: 1.35,
    desktop: true,
  });
  pistol.root.parent = cam;
  pistol.root.position.set(0.46, -0.34, 0.78);
  pistol.root.rotation.set(-0.06, -0.2, -0.02);
  pistol.basePosition.copyFrom(pistol.root.position);
  pistol.baseRotation.copyFrom(pistol.root.rotation);
  return pistol;
}

function createPistolModel(name, options = {}) {
  const root = new TransformNode(`${name}Root`, scene);
  const recoilRoot = new TransformNode(`${name}RecoilRoot`, scene);
  const scale = options.scale || 1;
  const handednessSign = options.handedness === "left" ? -1 : 1;

  root.scaling.setAll(scale);
  root.renderingGroupId = 2;
  recoilRoot.parent = root;

  const frame = createPistolBox(`${name}Frame`, { width: 0.18, height: 0.105, depth: 0.34 }, materials.pistolFrame, recoilRoot);
  frame.position.set(0, 0.005, 0.08);

  const slide = createPistolBox(`${name}Slide`, { width: 0.19, height: 0.082, depth: 0.42 }, materials.pistolSlide, recoilRoot);
  slide.position.set(0, 0.085, 0.105);

  const slideGrooves = [];
  for (let i = 0; i < 5; i += 1) {
    const groove = createPistolBox(`${name}SlideGroove${i}`, { width: 0.198, height: 0.006, depth: 0.018 }, materials.darkPanel, recoilRoot);
    groove.position.set(0, 0.115 - i * 0.013, -0.075 - i * 0.014);
    slideGrooves.push(groove);
  }

  const barrel = MeshBuilder.CreateCylinder(`${name}Barrel`, { height: 0.39, diameter: 0.052, tessellation: 24 }, scene);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.083, 0.205);
  barrel.material = materials.pistolFrame;
  configureWeaponMesh(barrel);
  barrel.parent = recoilRoot;

  const muzzleRing = MeshBuilder.CreateTorus(`${name}MuzzleRing`, { diameter: 0.078, thickness: 0.01, tessellation: 28 }, scene);
  muzzleRing.rotation.x = Math.PI / 2;
  muzzleRing.position.set(0, 0.083, 0.425);
  muzzleRing.material = materials.pistolAccent;
  configureWeaponMesh(muzzleRing);
  muzzleRing.parent = recoilRoot;

  const muzzle = new TransformNode(`${name}MuzzlePoint`, scene);
  muzzle.position.set(0, 0.083, 0.48);
  muzzle.parent = recoilRoot;

  const energyCell = MeshBuilder.CreateCylinder(`${name}EnergyCell`, { height: 0.24, diameter: 0.045, tessellation: 20 }, scene);
  energyCell.rotation.x = Math.PI / 2;
  energyCell.position.set(0, -0.02, 0.14);
  energyCell.material = materials.pistolAccent;
  configureWeaponMesh(energyCell);
  energyCell.parent = recoilRoot;

  const energyRing = MeshBuilder.CreateTorus(`${name}EnergyRing`, { diameter: 0.074, thickness: 0.008, tessellation: 24 }, scene);
  energyRing.rotation.x = Math.PI / 2;
  energyRing.position.set(0, -0.02, 0.27);
  energyRing.material = materials.laser;
  configureWeaponMesh(energyRing);
  energyRing.parent = recoilRoot;

  const grip = createPistolBox(`${name}Grip`, { width: 0.13, height: 0.29, depth: 0.135 }, materials.pistolGrip, recoilRoot);
  grip.position.set(0, -0.15, -0.04);
  grip.rotation.x = -0.34;

  const gripPanelLeft = createPistolBox(`${name}GripPanelLeft`, { width: 0.012, height: 0.22, depth: 0.105 }, materials.bronze, recoilRoot);
  gripPanelLeft.position.set(-0.071, -0.15, -0.04);
  gripPanelLeft.rotation.x = grip.rotation.x;

  const gripPanelRight = createPistolBox(`${name}GripPanelRight`, { width: 0.012, height: 0.22, depth: 0.105 }, materials.bronze, recoilRoot);
  gripPanelRight.position.set(0.071, -0.15, -0.04);
  gripPanelRight.rotation.x = grip.rotation.x;

  const triggerGuardFront = createPistolBox(`${name}TriggerGuardFront`, { width: 0.026, height: 0.12, depth: 0.026 }, materials.pistolFrame, recoilRoot);
  triggerGuardFront.position.set(0, -0.082, 0.035);
  triggerGuardFront.rotation.x = -0.18;

  const triggerGuardBottom = createPistolBox(`${name}TriggerGuardBottom`, { width: 0.12, height: 0.024, depth: 0.14 }, materials.pistolFrame, recoilRoot);
  triggerGuardBottom.position.set(0, -0.13, -0.025);
  triggerGuardBottom.rotation.x = -0.18;

  const trigger = createPistolBox(`${name}Trigger`, { width: 0.034, height: 0.09, depth: 0.018 }, materials.bronze, recoilRoot);
  trigger.position.set(0, -0.072, -0.032);
  trigger.rotation.x = -0.42;

  const rearSight = createPistolBox(`${name}RearSight`, { width: 0.11, height: 0.028, depth: 0.034 }, materials.pistolFrame, recoilRoot);
  rearSight.position.set(0, 0.142, -0.095);

  const frontSight = createPistolBox(`${name}FrontSight`, { width: 0.052, height: 0.026, depth: 0.028 }, materials.pistolAccent, recoilRoot);
  frontSight.position.set(0, 0.14, 0.29);

  const sideAccent = createPistolBox(`${name}SideAccent`, { width: 0.012, height: 0.034, depth: 0.2 }, materials.pistolAccent, recoilRoot);
  sideAccent.position.set(0.1 * handednessSign, 0.045, 0.08);

  const muzzleGlow = MeshBuilder.CreateSphere(`${name}MuzzleGlow`, { diameter: 0.13, segments: 16 }, scene);
  muzzleGlow.position.copyFrom(muzzle.position);
  muzzleGlow.material = materials.impact.clone(`${name}MuzzleGlowMat`);
  muzzleGlow.material.fogEnabled = false;
  muzzleGlow.material.disableLighting = true;
  configureWeaponMesh(muzzleGlow);
  muzzleGlow.parent = recoilRoot;
  muzzleGlow.setEnabled(false);

  const pistol = {
    root,
    recoilRoot,
    slide,
    trigger,
    muzzle,
    muzzleGlow,
    energyRing,
    energyCell,
    basePosition: root.position.clone(),
    baseRotation: root.rotation.clone(),
    recoil: 0,
    charge: Math.random() * Math.PI * 2,
    desktop: Boolean(options.desktop),
    handedness: options.handedness || "right",
    dispose() {
      root.getChildMeshes(false).forEach((mesh) => mesh.dispose());
      root.dispose();
    },
  };

  slide.metadata = { baseZ: slide.position.z };
  trigger.metadata = { baseRotationX: trigger.rotation.x };
  muzzleGlow.metadata = { baseDiameter: 0.13 };
  return pistol;
}

function createPistolBox(name, dimensions, material, parent) {
  const mesh = MeshBuilder.CreateBox(name, dimensions, scene);
  mesh.material = material;
  configureWeaponMesh(mesh);
  mesh.parent = parent;
  return mesh;
}

function configureWeaponMesh(mesh) {
  mesh.isPickable = false;
  mesh.renderingGroupId = 2;
  mesh.alwaysSelectAsActiveMesh = true;
}

function updateWeapons(delta) {
  desktopWeapon.root.setEnabled(!state.inXR);
  updatePistolAnimation(desktopWeapon, delta);

  for (const pistol of controllerBlasters.values()) {
    pistol.root.setEnabled(true);
    updatePistolAnimation(pistol, delta);
  }
}

function updatePistolAnimation(pistol, delta) {
  if (!pistol) {
    return;
  }

  const time = performance.now() * 0.001;
  pistol.recoil = Math.max(0, pistol.recoil - delta * 7.2);
  pistol.charge += delta * (2.3 + pistol.recoil * 11);

  const kick = easeOutCubic(pistol.recoil);
  const idle = Math.sin(time * 2.1 + pistol.charge * 0.12);
  const secondaryIdle = Math.cos(time * 1.35 + pistol.charge * 0.08);
  const desktopScale = pistol.desktop ? 1 : 0.32;

  pistol.root.position.set(
    pistol.basePosition.x + secondaryIdle * 0.004 * desktopScale,
    pistol.basePosition.y + idle * 0.006 * desktopScale,
    pistol.basePosition.z
  );
  pistol.root.rotation.set(
    pistol.baseRotation.x + idle * 0.008 * desktopScale,
    pistol.baseRotation.y + secondaryIdle * 0.006 * desktopScale,
    pistol.baseRotation.z
  );

  pistol.recoilRoot.position.set(0, kick * 0.012, -kick * 0.075);
  pistol.recoilRoot.rotation.set(-kick * 0.18, 0, 0);

  pistol.slide.position.z = pistol.slide.metadata.baseZ - kick * 0.09;
  pistol.trigger.rotation.x = pistol.trigger.metadata.baseRotationX + kick * 0.46;
  pistol.energyRing.rotation.z += delta * (3.8 + kick * 28);
  pistol.energyRing.scaling.setAll(1 + Math.sin(pistol.charge * 2.4) * 0.035 + kick * 0.14);
  pistol.energyCell.scaling.set(1 + kick * 0.08, 1 + Math.sin(pistol.charge * 2) * 0.04, 1 + kick * 0.08);

  if (kick > 0.015) {
    pistol.muzzleGlow.setEnabled(true);
    pistol.muzzleGlow.scaling.setAll(0.45 + kick * 1.95);
    pistol.muzzleGlow.material.alpha = Math.min(0.92, 0.18 + kick * 0.78);
  } else {
    pistol.muzzleGlow.setEnabled(false);
  }
}

function easeOutCubic(value) {
  const clamped = clamp(value, 0, 1);
  return 1 - Math.pow(1 - clamped, 3);
}

function updateGame(delta) {
  updateVrHudPose();
  updateWeapons(delta);
  constrainPlayerToArena();
  updateWalkingSound(delta);

  if (!state.running) {
    updateVisuals(delta);
    return;
  }

  state.energy = Math.min(100, state.energy + state.energyRegen * delta);

  updateVisuals(delta);
  updateHud();
}

function getPlayerPosition() {
  const activeCamera = scene.activeCamera || camera;
  if (typeof activeCamera.getAbsolutePosition === "function") {
    return activeCamera.getAbsolutePosition().clone();
  }

  const position = activeCamera.globalPosition || activeCamera.position || camera.position;
  return position.clone();
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function constrainPlayerToArena() {
  if (!state.inXR || !scene.activeCamera) {
    return;
  }

  const maxPosition = ARENA_HALF_SIZE - 0.9;
  scene.activeCamera.position.x = clamp(scene.activeCamera.position.x, -maxPosition, maxPosition);
  scene.activeCamera.position.z = clamp(scene.activeCamera.position.z, -maxPosition, maxPosition);
}

function updateWalkingSound(delta) {
  const currentPosition = getPlayerPosition();

  if (!state.running || delta <= 0) {
    playerAudio.lastPosition = currentPosition;
    playerAudio.stride = 0;
    return;
  }

  if (!playerAudio.lastPosition) {
    playerAudio.lastPosition = currentPosition;
    return;
  }

  const planarDistance = Vector3.Distance(
    new Vector3(currentPosition.x, 0, currentPosition.z),
    new Vector3(playerAudio.lastPosition.x, 0, playerAudio.lastPosition.z)
  );
  const movementSpeed = planarDistance / delta;

  if (movementSpeed > 0.18) {
    playerAudio.stride += planarDistance;
  } else {
    playerAudio.stride = Math.max(0, playerAudio.stride - delta * 0.45);
  }

  const strideLength = state.inXR ? 0.58 : 0.82;
  if (playerAudio.stride >= strideLength) {
    playerAudio.stride = 0;
    playerAudio.stepSide = 1 - playerAudio.stepSide;
    playSound(sounds.footstep, { side: playerAudio.stepSide, speed: movementSpeed });
  }

  playerAudio.lastPosition = currentPosition;
}

function updateVisuals(delta) {
  for (const item of [...visualBursts]) {
    if (item.ambient) {
      item.mesh.metadata.phase += delta * item.mesh.metadata.drift;
      item.mesh.position.y += Math.sin(item.mesh.metadata.phase) * delta * 0.08;
      item.mesh.rotation.y += delta * 0.2;
      continue;
    }

    item.ttl -= delta;
    const life = Math.max(item.ttl / item.maxTtl, 0);
    item.mesh.scaling.setAll(Math.max(life, 0.001));

    if (item.mesh.material) {
      item.mesh.material.alpha = life;
    }

    if (item.ttl <= 0) {
      item.mesh.dispose(false, true);
      visualBursts.splice(visualBursts.indexOf(item), 1);
    }
  }
}

function createBot(index = 0, total = state.botsInWave) {
  const spawnPosition = getBotSpawnPosition(index, total);

  const bodyDiameter = randomBetween(0.54, 0.82);
  const body = MeshBuilder.CreateSphere("botBody", { diameter: bodyDiameter, segments: 24 }, scene);
  body.position.copyFrom(spawnPosition);
  body.material = materials.target;
  body.metadata = {
    bot: true,
    botRoot: body,
    bodyRadius: bodyDiameter / 2,
    hp: state.wave >= 5 ? 2 : 1,
  };

  const core = MeshBuilder.CreateSphere("botCore", { diameter: 0.22, segments: 18 }, scene);
  core.parent = body;
  core.position.z = -0.34;
  core.material = materials.targetCore;
  core.metadata = { bot: true, botRoot: body };

  const ring = MeshBuilder.CreateTorus("botRing", { diameter: 0.78, thickness: 0.028, tessellation: 36 }, scene);
  ring.parent = body;
  ring.rotation.x = Math.PI / 2;
  ring.material = materials.laser;
  ring.metadata = { bot: true, botRoot: body };

  body.metadata.age = 0;
  body.metadata.core = core;
  body.metadata.ring = ring;
  body.metadata.phase = Math.random() * Math.PI * 2;
  body.metadata.velocity = Vector3.Zero();
  body.metadata.path = [];
  body.metadata.pathIndex = 0;
  body.metadata.pathTimer = 0;
  body.metadata.lastPathTarget = null;
  body.metadata.speed = Math.min(randomBetween(2.15, 2.65) + state.wave * 0.13, 4.35);
  body.metadata.turnResponse = randomBetween(5.2, 7.5);
  body.metadata.bobSpeed = randomBetween(1.4, 2.45);
  body.metadata.rotationSpeed = randomBetween(-3.8, 3.8);

  activeBots.add(body);
}

function getBotSpawnPosition(index, total) {
  const playerPosition = getPlayerPosition();
  const angle = (index / Math.max(total, 1)) * Math.PI * 2 + randomBetween(-0.16, 0.16);
  const distance = randomBetween(10.5, 14.5);
  const x = clamp(playerPosition.x + Math.cos(angle) * distance, -ARENA_HALF_SIZE + 1.4, ARENA_HALF_SIZE - 1.4);
  const z = clamp(playerPosition.z + Math.sin(angle) * distance, -ARENA_HALF_SIZE + 1.4, ARENA_HALF_SIZE - 1.4);
  const y = clamp(playerPosition.y + randomBetween(-0.2, 0.65), 1.15, 3.25);

  return new Vector3(x, y, z);
}

function fireFromCamera() {
  const weapon = getShotWeapon(null);
  const cameraRay = camera.getForwardRay(80);
  const aimPoint = cameraRay.origin.add(cameraRay.direction.scale(80));
  const origin = getWeaponMuzzlePosition(weapon) || camera.globalPosition.clone();
  const forward = aimPoint.subtract(origin).normalize();
  fire(origin, forward, null);
}

function fireFromController(controller) {
  unlockAudioContext();
  const weapon = getShotWeapon(controller.uniqueId);
  const ray = getWeaponRay(weapon) || getControllerRay(controller);
  pulseController(controller);
  fire(ray.origin, ray.direction, controller.uniqueId);
}

function getControllerRay(controller) {
  if (typeof controller.getWorldPointerRayToRef === "function") {
    controller.getWorldPointerRayToRef(tmpRay);
    return {
      origin: tmpRay.origin.clone(),
      direction: tmpRay.direction.clone().normalize(),
    };
  }

  const pointer = controller.pointer || controller.grip;
  const origin = pointer?.getAbsolutePosition?.() || Vector3.Zero();
  const matrix = pointer?.getWorldMatrix?.() || Matrix.Identity();
  const direction = Vector3.TransformNormal(Vector3.Forward(), matrix).normalize();
  return { origin, direction };
}

function fire(origin, direction, controllerId) {
  const now = performance.now();
  if (!state.running || now - state.lastShotAt < state.shotCooldown || state.energy < state.heatDrain) {
    return;
  }

  state.lastShotAt = now;
  state.energy = Math.max(0, state.energy - state.heatDrain);
  playSound(sounds.shot);
  const weapon = getShotWeapon(controllerId);
  kickPistol(weapon);

  const shotDirection = direction.normalize();
  const visualStart = getWeaponMuzzlePosition(weapon) || origin;
  const end = visualStart.add(shotDirection.scale(38));

  createLaserBeam(visualStart, end);
  createMuzzleFlash(visualStart, shotDirection, weapon);
}

function getShotWeapon(controllerId) {
  const rightHandWeapon = getRightHandWeapon();

  if (controllerId) {
    const controllerWeapon = controllerBlasters.get(controllerId);
    return controllerWeapon?.handedness === "right" ? controllerWeapon : rightHandWeapon || controllerWeapon;
  }

  return desktopWeapon;
}

function getRightHandWeapon() {
  for (const weapon of controllerBlasters.values()) {
    if (weapon.handedness === "right") {
      return weapon;
    }
  }

  return null;
}

function getBotRoot(mesh) {
  const bot = mesh?.metadata?.botRoot || mesh;
  return activeBots.has(bot) && !bot.isDisposed() ? bot : null;
}

function getWeaponMuzzlePosition(weapon) {
  return weapon?.muzzle?.getAbsolutePosition?.() || null;
}

function getWeaponRay(weapon) {
  if (!weapon?.muzzle) {
    return null;
  }

  const direction = Vector3.TransformNormal(Vector3.Forward(), weapon.muzzle.getWorldMatrix()).normalize();
  const origin = weapon.muzzle.getAbsolutePosition();
  return { origin, direction };
}

function kickPistol(weapon) {
  if (!weapon) {
    return;
  }

  weapon.recoil = 1;
  weapon.charge += Math.PI * 0.6;
  weapon.muzzleGlow.setEnabled(true);
}

function shootBot(bot, point) {
  bot.metadata.hp -= 1;
  playSound(sounds.hit);
  createImpact(point);

  if (bot.metadata.hp > 0) {
    bot.material = materials.targetCore;
    return;
  }

  const distanceBonus = Math.floor(Vector3.Distance(getPlayerPosition(), bot.position) * 4);
  state.score += 100 + state.wave * 15 + distanceBonus;
  playSound(sounds.explosion);
  explodeBot(bot);
  disposeBot(bot);
}

function damagePlayerFromBot(bot) {
  playSound(sounds.explosion);
  explodeBot(bot);
  createImpact(bot.position);
  createImpact(getPlayerPosition());
  state.health = Math.max(0, state.health - CONTACT_DAMAGE);
  disposeBot(bot);
  updateHud();

  if (state.health <= 0) {
    finishMatch(false);
  }
}

function finishMatch(won) {
  state.running = false;
  resultLabel.textContent = won ? "Mission Complete" : "Mission Failed";
  resultScore.textContent = String(state.score);
  resultPanel.classList.remove("is-hidden");
}

function resetMatch() {
  for (const bot of [...activeBots]) {
    disposeBot(bot);
  }
  state.score = 0;
  state.wave = 1;
  state.health = 100;
  state.energy = 100;
  state.running = true;
  playerAudio.lastPosition = null;
  playerAudio.stride = 0;
  resultPanel.classList.add("is-hidden");
  // startBotWave(); // Bots disabled
  updateHud();
}

function updateHud() {
  scoreEl.textContent = String(state.score);
  waveEl.textContent = String(state.wave);
  healthEl.textContent = String(state.health);
  energyBar.style.transform = `scaleX(${state.energy / 100})`;
  updateVrHudTexture();
}

function updateVrHudPose() {
  if (!state.inXR || !scene.activeCamera) {
    vrHud.panel.isVisible = false;
    return;
  }

  if (vrHud.panel.parent !== scene.activeCamera) {
    vrHud.panel.parent = scene.activeCamera;
  }

  vrHud.panel.isVisible = true;
  vrHud.panel.position.set(0, -0.46, 2.25);
  vrHud.panel.rotation.set(0, Math.PI, 0);
}

function updateVrHudTexture() {
  const text = `${state.score}|${state.wave}|${state.health}|${Math.round(state.energy)}|${state.running}`;
  if (vrHud.lastText === text) {
    return;
  }

  vrHud.lastText = text;
  const ctx = vrHud.texture.getContext();
  ctx.clearRect(0, 0, 1024, 256);
  ctx.fillStyle = "rgba(17, 17, 15, 0.78)";
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = "rgba(48, 214, 183, 0.78)";
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 1000, 232);
  ctx.fillStyle = "#b7b0a1";
  ctx.font = "700 34px system-ui, sans-serif";
  ctx.fillText("SCORE", 58, 70);
  ctx.fillText("WAVE", 330, 70);
  ctx.fillText("HEALTH", 560, 70);
  ctx.fillText("ENERGY", 795, 70);
  ctx.fillStyle = "#fff8df";
  ctx.font = "800 76px system-ui, sans-serif";
  ctx.fillText(String(state.score), 58, 166);
  ctx.fillText(String(state.wave), 330, 166);
  ctx.fillText(String(state.health), 560, 166);

  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(795, 118, 170, 42);
  const energyWidth = Math.max(0, Math.min(170, 170 * (state.energy / 100)));
  ctx.fillStyle = state.energy > 35 ? "#30d6b7" : "#ff5d73";
  ctx.fillRect(795, 118, energyWidth, 42);
  vrHud.texture.update();
}

function createLaserBeam(start, end) {
  if (end.subtract(start).lengthSquared() < 0.0025) {
    return;
  }

  const path = [start, end];
  const beam = MeshBuilder.CreateTube("laserBeam", { path, radius: 0.024, tessellation: 8 }, scene);
  beam.material = materials.laser.clone(`laserMat${performance.now()}`);
  beam.material.fogEnabled = false;
  beam.material.disableLighting = true;
  beam.isPickable = false;
  beam.renderingGroupId = 2;
  beam.alwaysSelectAsActiveMesh = true;
  visualBursts.push({ mesh: beam, ttl: 0.12, maxTtl: 0.12 });
}

function createMuzzleFlash(origin, direction, weapon) {
  const position = weapon ? origin : origin.add(direction.scale(0.45));
  const flash = MeshBuilder.CreateSphere("muzzleFlash", { diameter: 0.18, segments: 12 }, scene);
  flash.position.copyFrom(position);
  flash.material = materials.impact.clone(`flashMat${performance.now()}`);
  flash.material.fogEnabled = false;
  flash.material.disableLighting = true;
  flash.isPickable = false;
  flash.renderingGroupId = 2;
  flash.alwaysSelectAsActiveMesh = true;
  visualBursts.push({ mesh: flash, ttl: 0.09, maxTtl: 0.09 });
}

function createImpact(position) {
  for (let i = 0; i < 7; i += 1) {
    const shard = MeshBuilder.CreateBox("impactShard", { size: randomBetween(0.045, 0.12) }, scene);
    shard.position.copyFrom(position);
    shard.position.addInPlace(new Vector3(randomBetween(-0.12, 0.12), randomBetween(-0.12, 0.12), randomBetween(-0.12, 0.12)));
    shard.rotation.set(randomBetween(0, Math.PI), randomBetween(0, Math.PI), randomBetween(0, Math.PI));
    shard.material = materials.impact.clone(`impactMat${performance.now()}${i}`);
    visualBursts.push({ mesh: shard, ttl: randomBetween(0.18, 0.35), maxTtl: 0.35 });
  }
}

function pulseController(controller) {
  const actuator = controller.inputSource?.gamepad?.hapticActuators?.[0];
  actuator?.pulse?.(0.55, 45).catch(() => {});
}

function unlockAudioContext() {
  if (state.muted) {
    return;
  }

  try {
    const audioContext = getAudioContext();
    if (audioContext && audioContext.state === "suspended") {
      void audioContext.resume();
    }
  } catch {
    // Some browsers block audio until the first user gesture.
  }
}

function getAudioContext() {
  const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextCtor) {
    return null;
  }

  audioContext ||= new AudioContextCtor();
  return audioContext;
}

function playSound(sound, options = {}) {
  if (state.muted || !sound) {
    return;
  }

  try {
    const audioContext = getAudioContext();
    if (!audioContext) {
      return;
    }

    if (audioContext.state === "suspended") {
      void audioContext.resume();
    }

    const now = audioContext.currentTime;

    if (sound.kind === "shot") {
      playShotSound(audioContext, now);
    } else if (sound.kind === "hit") {
      playHitSound(audioContext, now);
    } else if (sound.kind === "explosion") {
      playExplosionSound(audioContext, now);
    } else if (sound.kind === "footstep") {
      playFootstepSound(audioContext, now, options);
    }
  } catch {
    // Some browsers block audio until the first user gesture.
  }
}

function playShotSound(audioContext, now) {
  const laserGain = audioContext.createGain();
  laserGain.gain.setValueAtTime(0.0001, now);
  laserGain.gain.exponentialRampToValueAtTime(0.075, now + 0.006);
  laserGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

  const laserOscillator = audioContext.createOscillator();
  laserOscillator.type = "sawtooth";
  laserOscillator.frequency.setValueAtTime(980, now);
  laserOscillator.frequency.exponentialRampToValueAtTime(230, now + 0.12);
  laserOscillator.connect(laserGain).connect(audioContext.destination);
  laserOscillator.start(now);
  laserOscillator.stop(now + 0.15);

  const clickGain = audioContext.createGain();
  clickGain.gain.setValueAtTime(0.035, now);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

  const click = audioContext.createOscillator();
  click.type = "square";
  click.frequency.setValueAtTime(1680, now);
  click.connect(clickGain).connect(audioContext.destination);
  click.start(now);
  click.stop(now + 0.035);

  const noise = createNoiseSource(audioContext, 0.04);
  const filter = audioContext.createBiquadFilter();
  const noiseGain = audioContext.createGain();
  filter.type = "highpass";
  filter.frequency.setValueAtTime(1400, now);
  noiseGain.gain.setValueAtTime(0.02, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
  noise.connect(filter).connect(noiseGain).connect(audioContext.destination);
  noise.start(now);
  noise.stop(now + 0.045);
}

function playHitSound(audioContext, now) {
  const gain = audioContext.createGain();
  gain.gain.setValueAtTime(0.05, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

  const oscillator = audioContext.createOscillator();
  oscillator.type = "triangle";
  oscillator.frequency.setValueAtTime(280, now);
  oscillator.frequency.exponentialRampToValueAtTime(86, now + 0.085);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.1);

  const noise = createNoiseSource(audioContext, 0.035);
  const filter = audioContext.createBiquadFilter();
  const noiseGain = audioContext.createGain();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(900, now);
  filter.Q.setValueAtTime(2.4, now);
  noiseGain.gain.setValueAtTime(0.022, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
  noise.connect(filter).connect(noiseGain).connect(audioContext.destination);
  noise.start(now);
  noise.stop(now + 0.04);
}

function playExplosionSound(audioContext, now) {
  const blast = createNoiseSource(audioContext, 0.55);
  const blastFilter = audioContext.createBiquadFilter();
  const blastGain = audioContext.createGain();
  blastFilter.type = "lowpass";
  blastFilter.frequency.setValueAtTime(1550, now);
  blastFilter.frequency.exponentialRampToValueAtTime(120, now + 0.48);
  blastGain.gain.setValueAtTime(0.16, now);
  blastGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
  blast.connect(blastFilter).connect(blastGain).connect(audioContext.destination);
  blast.start(now);
  blast.stop(now + 0.56);

  const rumbleGain = audioContext.createGain();
  rumbleGain.gain.setValueAtTime(0.12, now + 0.015);
  rumbleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

  const rumble = audioContext.createOscillator();
  rumble.type = "sine";
  rumble.frequency.setValueAtTime(92, now);
  rumble.frequency.exponentialRampToValueAtTime(34, now + 0.55);
  rumble.connect(rumbleGain).connect(audioContext.destination);
  rumble.start(now);
  rumble.stop(now + 0.62);

  for (let i = 0; i < 3; i += 1) {
    const crackleAt = now + i * 0.035;
    const crackle = createNoiseSource(audioContext, 0.035);
    const crackleFilter = audioContext.createBiquadFilter();
    const crackleGain = audioContext.createGain();
    crackleFilter.type = "highpass";
    crackleFilter.frequency.setValueAtTime(2100 + i * 320, crackleAt);
    crackleGain.gain.setValueAtTime(0.025, crackleAt);
    crackleGain.gain.exponentialRampToValueAtTime(0.0001, crackleAt + 0.032);
    crackle.connect(crackleFilter).connect(crackleGain).connect(audioContext.destination);
    crackle.start(crackleAt);
    crackle.stop(crackleAt + 0.04);
  }
}

function playFootstepSound(audioContext, now, options) {
  const volume = clamp(0.025 + (options.speed || 0) * 0.006, 0.025, 0.055);
  const output = audioContext.createGain();
  output.gain.setValueAtTime(volume, now);
  output.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

  const panner = audioContext.createStereoPanner?.();
  if (panner) {
    panner.pan.setValueAtTime(options.side === 1 ? 0.18 : -0.18, now);
    output.connect(panner).connect(audioContext.destination);
  } else {
    output.connect(audioContext.destination);
  }

  const thump = audioContext.createOscillator();
  thump.type = "sine";
  thump.frequency.setValueAtTime(92 + (options.side === 1 ? 9 : 0), now);
  thump.frequency.exponentialRampToValueAtTime(48, now + 0.085);
  thump.connect(output);
  thump.start(now);
  thump.stop(now + 0.11);

  const scrape = createNoiseSource(audioContext, 0.06);
  const scrapeFilter = audioContext.createBiquadFilter();
  const scrapeGain = audioContext.createGain();
  scrapeFilter.type = "lowpass";
  scrapeFilter.frequency.setValueAtTime(520, now);
  scrapeGain.gain.setValueAtTime(volume * 0.6, now);
  scrapeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
  scrape.connect(scrapeFilter).connect(scrapeGain).connect(output);
  scrape.start(now);
  scrape.stop(now + 0.065);
}

function createNoiseSource(audioContext, duration) {
  const sampleCount = Math.max(1, Math.floor(audioContext.sampleRate * duration));
  const buffer = audioContext.createBuffer(1, sampleCount, audioContext.sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < sampleCount; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }

  const source = audioContext.createBufferSource();
  source.buffer = buffer;
  return source;
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}
