import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { ARENA, PLAYER } from "../config.js";
import { Blaster } from "../weapons/blaster.js";

const PARRY_WINDOW = 0.22;
const PARRY_COOLDOWN = 0.75;

/**
 * Mouse + keyboard fallback so people without a headset (most portfolio visitors) can still play.
 * WASD to move, mouse to aim, hold left button to fire, C or Space to duck, Shift or right button for
 * Focus, F to parry, Esc to pause.
 */
export class DesktopRig {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene } = ctx;
    this.canvas = scene.getEngine().getRenderingCanvas();

    const camera = new UniversalCamera("desktopCamera", new Vector3(0, PLAYER.eyeHeight, -1.2), scene);
    camera.setTarget(new Vector3(0, 1.6, 10));
    camera.minZ = 0.05;
    camera.maxZ = 2000;
    camera.fov = 1.05;
    camera.speed = 0.12;
    camera.inertia = 0.6;
    camera.angularSensibility = 1800;
    camera.keysUp = [87, 38];
    camera.keysDown = [83, 40];
    camera.keysLeft = [65, 37];
    camera.keysRight = [68, 39];
    camera.attachControl(this.canvas, true);
    scene.activeCamera = camera;
    this.camera = camera;

    this.blaster = new Blaster(ctx, { modelKey: "pistol-c", name: "desktopBlaster", length: 0.34 });
    this.blaster.root.parent = camera;
    this.gunRest = new Vector3(0.19, -0.23, 0.32);
    this.blaster.root.position.copyFrom(this.gunRest);
    this.blaster.root.rotation.set(-0.02, -0.035, 0);
    // Shots go exactly where the crosshair is; only the bolt is drawn from the gun.
    this.blaster.aim = () => this.aims()[0];
    this.blaster.onHit = (killed) => ctx.ui.hitMarker(killed);
    this.blasters = [this.blaster];

    this.active = true;
    this.mode = "menu";
    this.lastPos = camera.position.clone();
    this.moving = 0;
    this.keys = new Set();
    this.focusButton = false;
    this.eye = PLAYER.eyeHeight;
    this.parry = 0;
    this.parryCooldown = 0;

    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    this.canvas.addEventListener("pointerdown", (event) => {
      if (this.active && event.button === 2) this.focusButton = true;
      if (!this.active || event.button !== 0) return;
      this.ctx.audio.unlock();
      if (this.mode === "play") {
        if (!this.noLock && document.pointerLockElement !== this.canvas) {
          this.lockPointer();
          return;
        }
        this.blaster.setTrigger(true);
      }
    });
    window.addEventListener("pointerup", (event) => {
      if (event.button === 0) this.blaster.setTrigger(false);
      if (event.button === 2) this.focusButton = false;
    });
    document.addEventListener("pointerlockerror", () => this.lockRefused());
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement === this.canvas) this.everLocked = true;
      if (!this.active) return;
      if (document.pointerLockElement !== this.canvas && this.mode === "play") {
        this.blaster.setTrigger(false);
        this.ctx.game.pause();
      }
    });
    window.addEventListener("keyup", (event) => this.keys.delete(event.code));
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.focusButton = false;
      this.blaster.setTrigger(false);
    });
    window.addEventListener("keydown", (event) => {
      if (!this.active) return;
      this.keys.add(event.code);
      if (event.code === "Space") event.preventDefault();
      if (event.code === "KeyF" && this.mode === "play" && this.parryCooldown <= 0) {
        this.parry = PARRY_WINDOW;
        this.parryCooldown = PARRY_COOLDOWN;
      }
      if (event.code !== "Escape") return;
      // With pointer lock, Esc releases the lock and the lock handler pauses; without it, pause here.
      if (this.mode === "play" && document.pointerLockElement !== this.canvas) this.ctx.game.pause();
      else if (this.mode !== "play") this.ctx.game.resume?.();
    });
  }

  /** Menus: free mouse cursor, no movement, gun lowered. */
  enterMenuMode() {
    this.mode = "menu";
    this.blaster.release();
    this.camera.detachControl();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.blaster.setVisible(false);
    this.ctx.ui.setCrosshair(false);
  }

  enterPlayMode() {
    this.mode = "play";
    this.camera.attachControl(this.canvas, true);
    this.blaster.setVisible(true);
    this.lockPointer();
    this.ctx.ui.setCrosshair(true);
  }

  /**
   * Mouse-look works best with pointer lock, but embedded pages (iframes, some portfolio hosts)
   * refuse it. Then we fall back to drag-to-look and fire on click.
   */
  lockPointer() {
    if (this.noLock || !this.canvas.requestPointerLock) return;
    try {
      const result = this.canvas.requestPointerLock();
      result?.catch?.(() => this.lockRefused());
    } catch {
      this.lockRefused();
    }
  }

  /**
   * Chrome refuses a new lock for about a second after Esc. If it has worked before, that's all this is,
   * and the next click on the game locks again; only a page that never allowed it gets the fallback.
   */
  lockRefused() {
    if (!this.everLocked) this.noLock = true;
  }

  /** Point the camera at the menu panel. */
  faceMenu() {
    this.camera.position.set(0, PLAYER.eyeHeight, -1.2);
    this.camera.setTarget(new Vector3(0, 1.55, 2.4));
  }

  setActive(active) {
    this.active = active;
    this.blaster.setVisible(active && this.mode === "play");
    if (!active) this.camera.detachControl();
  }

  touchPoints() {
    return [this.ctx.player.chest];
  }

  rumble() {}

  /** Rays the player is currently aiming along, for highlighting what's under the crosshair. */
  aims() {
    return [{ origin: this.camera.position.clone(), direction: this.camera.getDirection(Vector3.Forward()) }];
  }

  /** While a parry is swinging, orbs in a bubble in front of the player are batted back. */
  parryZones() {
    if (this.parry <= 0) return [];
    const position = this.camera.position.add(this.camera.getDirection(Vector3.Forward()).scale(0.9));
    return [{ position, radius: 1, hand: "right" }];
  }

  get focusHeld() {
    return this.mode === "play" && (this.focusButton || this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"));
  }

  update(dt) {
    if (!this.active) return;
    const cam = this.camera;
    const ducking = this.keys.has("KeyC") || this.keys.has("Space");
    this.eye += ((ducking ? PLAYER.crouchHeight : PLAYER.eyeHeight) - this.eye) * Math.min(1, dt * 13);
    cam.position.y = this.eye;
    // Stay on the deck.
    const r = Math.hypot(cam.position.x, cam.position.z);
    if (r > ARENA.deckRadius) {
      cam.position.x *= ARENA.deckRadius / r;
      cam.position.z *= ARENA.deckRadius / r;
    }
    const speed = Vector3.Distance(cam.position, this.lastPos) / Math.max(dt, 1e-3);
    this.lastPos.copyFrom(cam.position);
    this.moving = Math.min(1, speed / 3);
    this.ctx.player.setPose(cam.position, cam.getDirection(Vector3.Forward()));
    this.animateGun(dt);
    this.blaster.update(dt);
  }

  /** A little sway while walking, and a sideways bash for the parry. */
  animateGun(dt) {
    this.parry = Math.max(0, this.parry - dt);
    this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    this.stride = (this.stride || 0) + dt * 9 * this.moving;
    const swing = Math.sin((this.parry / PARRY_WINDOW) * Math.PI);
    const { root } = this.blaster;
    root.position.set(
      this.gunRest.x + Math.cos(this.stride * 0.5) * 0.006 * this.moving - swing * 0.2,
      this.gunRest.y - Math.abs(Math.sin(this.stride * 0.5)) * 0.008 * this.moving + swing * 0.07,
      this.gunRest.z + swing * 0.1
    );
    root.rotation.z = swing * 0.9;
  }
}
