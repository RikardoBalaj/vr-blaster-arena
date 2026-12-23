import "./styles.css";

import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import "@babylonjs/core/Materials/Textures/Loaders/envTextureLoader";
import "@babylonjs/core/Culling/ray";

import { DIFFICULTY, STORAGE_KEYS } from "./config.js";
import { loadModels } from "./core/assets.js";
import { AudioSystem } from "./audio/audio.js";
import { buildArena } from "./world/arena.js";
import { Effects } from "./fx/effects.js";
import { Combat } from "./combat/combat.js";
import { EnemyManager } from "./enemies/enemies.js";
import { WaveDirector } from "./game/waves.js";
import { UpgradeCards } from "./game/cards.js";
import { Focus } from "./game/focus.js";
import { Clock } from "./core/clock.js";
import { Pickups } from "./game/pickups.js";
import { Game } from "./game/game.js";
import { Player } from "./player/player.js";
import { DesktopRig } from "./player/desktop-rig.js";
import { XRRig } from "./player/xr-rig.js";
import { UI } from "./ui/ui.js";

const $ = (id) => document.getElementById(id);
const DEFAULT_SETTINGS = { difficulty: "veteran", aimAssist: true, turn: "snap30", locomotion: "smooth", vignette: true, seated: false, music: 0.5, sfx: 0.85 };

function loadSettings() {
  try {
    const settings = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) || "{}") };
    if (!DIFFICULTY[settings.difficulty]) settings.difficulty = DEFAULT_SETTINGS.difficulty;
    return settings;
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

  // The GUI draws text into textures once; make sure the font is ready first.
  await Promise.race([document.fonts.load("800 40px Orbitron"), new Promise((r) => setTimeout(r, 3000))]);

  const settings = loadSettings();
  const audio = new AudioSystem();
  // Dev only: `?silent` turns every sound off, for automated test runs.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("silent")) {
    audio.unlock = () => {};
    audio.play = () => {};
    audio.playMusic = () => {};
    audio.setSlowMotion = () => {};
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
  ctx.clock = new Clock();
  ctx.fx = new Effects(scene);
  ctx.game = new Game(ctx);
  ctx.focus = new Focus(ctx);
  ctx.player = new Player(ctx);
  ctx.combat = new Combat(ctx);
  ctx.enemies = new EnemyManager(ctx);
  ctx.waves = new WaveDirector(ctx, world.gates);
  ctx.pickups = new Pickups(ctx);
  ctx.cards = new UpgradeCards(ctx);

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
  const hasXR = await xr.init().catch((error) => {
    console.warn("WebXR unavailable:", error);
    return false;
  });

  xr.onStateChange = (inXR) => {
    // Switching view mid-run always lands on the pause menu, whatever the run was doing.
    const inRun = ctx.game.isPlaying() || ctx.game.state === "paused";
    if (inXR) {
      desktop.enterMenuMode();
      desktop.setActive(false);
      ctx.rig = xr;
      ctx.ui.setDesktopHud(false);
      ctx.ui.setDesktopLayer(false);
      setFoveation(xr);
      document.getElementById("landing").classList.add("is-gone");
      if (inRun) ctx.game.pause();
      else ctx.game.showMenu();
      xr.enterMenuMode();
    } else {
      ctx.rig = desktop;
      ctx.ui.setDesktopLayer(true);
      desktop.setActive(true);
      ctx.player.attachToCamera(desktop.camera);
      if (inRun) ctx.game.pause();
      else ctx.game.showMenu();
      desktop.enterMenuMode();
      desktop.faceMenu();
    }
    ctx.ui.recenterMenu();
  };

  await warmUp(ctx);
  setProgress(1, "Ready.");
  ctx.game.showMenu();

  /** Advances the whole game by one frame. Head, hands, guns and menus use real time; the fight uses sim time. */
  function tick(realDt) {
    const { game, clock, focus, fx } = ctx;
    ctx.rig.update(realDt);
    const live = game.isPlaying();
    if (live) focus.update(realDt, ctx.rig.focusHeld);
    const simDt = live ? clock.step(realDt, focus.active) : realDt;
    const paused = game.state === "paused";
    scene.animationTimeScale = paused ? 0 : simDt / Math.max(realDt, 1e-4);
    fx.setTimeScale(live ? clock.scale : 1);
    ctx.player.update(realDt, ctx.rig.moving || 0);
    if (live) {
      game.update(simDt);
      ctx.enemies.update(simDt);
      ctx.combat.update(simDt);
      ctx.pickups.update(simDt);
    }
    if (!paused) {
      ctx.cards.update(realDt);
      fx.update(simDt);
      world.portals.update(simDt);
    }
    ctx.ui.update(realDt);
    audio.setListener(ctx.player.head, ctx.player.forward);
  }

  const frame = () => {
    tick(Math.min(engine.getDeltaTime() / 1000, 0.05));
    scene.render();
  };
  engine.runRenderLoop(frame);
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
    spawn: (kind, x = 0, z = 10, elite = false) => ctx.enemies.spawn(kind, new Vector3(x, 0, z), ctx.game.wave || 1, elite),
    damage: (amount) => ctx.player.damage(amount, ctx.player.head),
    shootAt: (target) => {
      const { origin } = ctx.rig.aims()[0];
      return ctx.combat.playerShot({ origin, direction: target.subtract(origin).normalize() }, origin, false);
    },
    killAll: () => {
      for (const enemy of [...ctx.enemies.targets()]) ctx.combat.damageEnemy(enemy, 9999);
    },
    /** Takes over from the render loop and runs `n` fixed steps as fast as the machine allows. */
    step: (dt = 1 / 60, n = 1, each = null) => {
      engine.stopRenderLoop(frame);
      scene.useConstantAnimationDeltaTime = true;
      for (let i = 0; i < n; i += 1) {
        tick(dt);
        scene.render();
        if (each?.(i) === false) return i;
      }
      return n;
    },
    resumeLoop: () => {
      scene.useConstantAnimationDeltaTime = false;
      engine.runRenderLoop(frame);
    },
  };

  if (new URLSearchParams(location.search).has("autostart")) {
    $("landing").classList.add("is-gone");
    ctx.game.start();
  }
}

/**
 * Draws one of everything behind the landing page. Shaders compile the first time something is visible,
 * and on a headset that's a visible hitch, so it had better not happen mid-fight.
 */
async function warmUp(ctx) {
  const { enemies, fx, combat, cards, scene, player } = ctx;
  let x = -5;
  for (const kind of Object.keys(enemies.pools)) enemies.spawn(kind, new Vector3((x += 1.6), 0, 9), 1);
  const at = new Vector3(0, 2, 8);
  combat.enemyOrb(at, player.head, 0);
  fx.explosion(at, 1);
  fx.pickup(at);
  fx.shield(at);
  fx.muzzle(at);
  fx.popup(at, "READY");
  fx.ring(at, { r: 1, g: 1, b: 1 }, 1, 0.2);
  fx.tracer(at, player.head, { r: 1, g: 1, b: 1 });
  fx.stretch(fx.beams.items[0], at, player.head, 0.02, { r: 1, g: 1, b: 1 });
  cards.offer({});
  for (const item of ctx.pickups.items) item.root.setEnabled(true);
  await scene.whenReadyAsync();
  scene.render();
  fx.beams.items[0].setEnabled(false);
  fx.update(10);
  enemies.clear();
  combat.clear();
  cards.hide();
  ctx.pickups.clear();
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
