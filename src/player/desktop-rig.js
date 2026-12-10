import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { ARENA, PLAYER } from "../config.js";
import { Blaster } from "../weapons/blaster.js";

/**
 * Mouse + keyboard fallback so people without a headset (most portfolio visitors) can still play.
 * WASD to move, mouse to aim, hold left button to fire, Esc to pause.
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

    this.blaster = new Blaster(ctx, { modelKey: "blaster-j", name: "desktopBlaster", length: 0.3 });
    this.blaster.root.parent = camera;
    this.blaster.root.position.set(0.17, -0.17, 0.4);
    // Converge on the crosshair 15 m ahead so shots go where the player looks.
    this.blaster.root.rotation.set(Math.atan2(0.17, 15), Math.atan2(-0.17, 15), 0);
    this.blasters = [this.blaster];

    this.active = true;
    this.mode = "menu";
    this.lastPos = camera.position.clone();
    this.moving = 0;

    this.canvas.addEventListener("pointerdown", (event) => {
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
    });
    document.addEventListener("pointerlockerror", () => (this.noLock = true));
    document.addEventListener("pointerlockchange", () => {
      if (!this.active) return;
      if (document.pointerLockElement !== this.canvas && this.mode === "play") {
        this.blaster.setTrigger(false);
        this.ctx.game.pause();
      }
    });
    window.addEventListener("keydown", (event) => {
      if (!this.active) return;
      if (event.code !== "Escape") return;
      // With pointer lock, Esc releases the lock and the lock handler pauses; without it, pause here.
      if (this.mode === "play" && this.noLock) this.ctx.game.pause();
      else if (this.mode !== "play") this.ctx.game.resume?.();
    });
  }

  /** Menus: free mouse cursor, no movement, gun lowered. */
  enterMenuMode() {
    this.mode = "menu";
    this.blaster.setTrigger(false);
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
      result?.catch?.(() => (this.noLock = true));
    } catch {
      this.noLock = true;
    }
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

  hitFeedback() {}

  update(dt) {
    if (!this.active) return;
    const cam = this.camera;
    cam.position.y = PLAYER.eyeHeight;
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
    this.blaster.update(dt);
  }
}
