import "./styles.css";

import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import "@babylonjs/core/Materials/Textures/Loaders/envTextureLoader";
import "@babylonjs/core/Culling/ray";

import { STORAGE_KEYS } from "./config.js";
import { loadModels } from "./core/assets.js";
import { AudioSystem } from "./audio/audio.js";
import { buildArena } from "./world/arena.js";
import { Effects } from "./fx/effects.js";
import { Combat } from "./combat/combat.js";
import { EnemyManager } from "./enemies/enemies.js";
import { WaveDirector } from "./game/waves.js";
import { Pickups } from "./game/pickups.js";
import { Game } from "./game/game.js";
import { Player } from "./player/player.js";
import { DesktopRig } from "./player/desktop-rig.js";
import { XRRig } from "./player/xr-rig.js";
import { UI } from "./ui/ui.js";

const $ = (id) => document.getElementById(id);
const DEFAULT_SETTINGS = { turn: "snap30", locomotion: "smooth", vignette: true, seated: false, music: 0.5, sfx: 0.85 };

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) || "{}") };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function setProgress(ratio, label) {
  $("loadingFill").style.width = `${Math.round(ratio * 100)}%`;
  if (label) $("loadingText").textContent = label;
}

async function boot() {
  // Dev only: `?xremu` installs Meta's WebXR emulator so the VR path can be tested without a headset.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("xremu")) {
    const { XRDevice, metaQuest3 } = await import("iwer");
    const device = new XRDevice(metaQuest3);
    device.installRuntime({ forceInstall: true });
    window.__xrDevice = device;
  }

  const canvas = $("renderCanvas");
  const engine = new Engine(canvas, true, { antialias: true, stencil: true, xrCompatible: true }, true);
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = false;

  // The GUI draws text into textures once; make sure the font is ready first.
  await Promise.race([document.fonts.load("800 40px Orbitron"), new Promise((r) => setTimeout(r, 3000))]);

  const settings = loadSettings();
  const audio = new AudioSystem();
  // Dev only: `?silent` turns every sound off, for automated test runs.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("silent")) {
    audio.unlock = () => {};
    audio.play = () => {};
    audio.playMusic = () => {};
  }
  audio.setMusicVolume(settings.music);
  audio.setSfxVolume(settings.sfx);

  setProgress(0.05, "Loading models…");
  const models = await loadModels(scene, (r) => setProgress(0.05 + r * 0.75, "Loading models…"));
  setProgress(0.82, "Building the outpost…");

  const ctx = {
    scene,
    engine,
    models,
    audio,
    settings,
    saveSettings: () => localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings)),
  };
  const world = buildArena(scene, models);
  ctx.fx = new Effects(scene);
  ctx.player = new Player(ctx);
  ctx.game = new Game(ctx);
  ctx.combat = new Combat(ctx);
  ctx.enemies = new EnemyManager(ctx);
  ctx.waves = new WaveDirector(ctx, world.gates);
  ctx.pickups = new Pickups(ctx);

  const desktop = new DesktopRig(ctx);
  desktop.kind = "desktop";
  ctx.rig = desktop;
  ctx.player.attachToCamera(desktop.camera);
  ctx.player.setPose(desktop.camera.position, desktop.camera.getDirection(Vector3.Forward()));
  ctx.ui = new UI(ctx);
  ctx.ui.on("start", () => ctx.game.start());
  ctx.ui.on("menu", () => ctx.game.showMenu());
  ctx.ui.on("resume", () => ctx.game.resume());
  ctx.ui.on("exitVR", () => xr.exit());

  setProgress(0.92, "Checking for a headset…");
  const xr = new XRRig(ctx);
  xr.kind = "xr";
  const hasXR = await xr.init(world.floorMeshes).catch((error) => {
    console.warn("WebXR unavailable:", error);
    return false;
  });

  xr.onStateChange = (inXR) => {
    const playing = ctx.game.isPlaying() || ctx.game.state === "paused";
    if (inXR) {
      desktop.enterMenuMode();
      desktop.setActive(false);
      ctx.rig = xr;
      ctx.ui.setDesktopHud(false);
      ctx.ui.setDesktopLayer(false);
      setFoveation(xr);
      document.getElementById("landing").classList.add("is-gone");
      if (playing) {
        ctx.game.state = "paused";
        ctx.ui.showMenu("pause");
        xr.enterMenuMode();
      } else {
        ctx.game.showMenu();
      }
    } else {
      ctx.rig = desktop;
      ctx.ui.setDesktopLayer(true);
      desktop.setActive(true);
      ctx.player.attachToCamera(desktop.camera);
      if (playing) ctx.game.pause();
      else ctx.game.showMenu();
    }
  };

  // Warm up: render one frame so shaders compile behind the landing page, not mid-fight.
  scene.render();
  setProgress(1, "Ready.");
  ctx.game.showMenu();

  engine.runRenderLoop(() => {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.05);
    const { game } = ctx;
    ctx.rig.update(dt);
    ctx.player.update(dt, ctx.rig.moving || 0);
    if (game.isPlaying()) {
      game.update(dt);
      ctx.enemies.update(dt);
      ctx.combat.update(dt);
      ctx.pickups.update(dt);
    }
    ctx.fx.update(dt);
    ctx.ui.update(dt);
    audio.setListener(ctx.player.head, ctx.player.forward);
    scene.render();
  });
  window.addEventListener("resize", () => engine.resize());

  // --- Landing page ---------------------------------------------------------------------
  $("loading").classList.add("is-hidden");
  $("actions").classList.remove("is-hidden");
  const vrButton = $("enterVrBtn");
  if (hasXR) {
    vrButton.disabled = false;
    $("xrNote").textContent = "Headset detected. Put it on and press Enter VR.";
  } else {
    $("xrNote").textContent = window.isSecureContext
      ? "No VR headset found. Open this page in the Meta Quest browser to play in VR, or play on desktop now."
      : "VR needs HTTPS. Play on desktop, or open the HTTPS link on your headset.";
  }
  vrButton.addEventListener("click", () => {
    audio.unlock();
    xr.enter().catch((error) => {
      console.warn("Could not enter VR", error);
      $("xrNote").textContent = "Could not start VR. Is the headset awake and Quest Link running?";
    });
  });
  $("desktopBtn").addEventListener("click", () => {
    audio.unlock();
    $("landing").classList.add("is-gone");
    desktop.faceMenu();
    ctx.ui.showMenu("main");
  });

  // --- Test hook (used for automated checks in the browser; harmless in production) --------
  window.__game = {
    xr,
    ctx,
    start: () => ctx.game.start(),
    spawn: (kind, x = 0, z = 10) => ctx.enemies.spawn(kind, new Vector3(x, 0, z), ctx.game.wave || 1),
    damage: (amount) => ctx.player.damage(amount, ctx.player.head),
    shootAt: (target) => {
      const blaster = ctx.rig.blasters[0];
      const origin = blaster.muzzle.getAbsolutePosition().clone();
      ctx.combat.playerShot(origin, target.subtract(origin).normalize(), false);
    },
    killAll: () => {
      for (const enemy of [...ctx.enemies.targets()]) {
        enemy.hit(9999, false);
        ctx.game.onEnemyKilled(enemy);
      }
    },
  };

  if (new URLSearchParams(location.search).has("autostart")) {
    $("landing").classList.add("is-gone");
    ctx.game.start();
  }
}

function setFoveation(xr) {
  try {
    const layer = xr.xr.baseExperience.sessionManager.session.renderState.baseLayer;
    if (layer && "fixedFoveation" in layer) layer.fixedFoveation = 1;
  } catch {
    // Not supported on this browser; nothing to do.
  }
}

boot().catch((error) => {
  console.error(error);
  setProgress(1, `Something went wrong while loading: ${error.message}`);
});
