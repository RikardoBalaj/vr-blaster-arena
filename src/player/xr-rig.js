import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { WebXRState } from "@babylonjs/core/XR/webXRTypes";
import { WebXRFeatureName } from "@babylonjs/core/XR/webXRFeaturesManager";
import { WebXRControllerComponent } from "@babylonjs/core/XR/motionController/webXRControllerComponent";
import "@babylonjs/core/XR/features/WebXRControllerMovement";
import "@babylonjs/core/XR/features/WebXRControllerPointerSelection";
import "@babylonjs/core/Helpers/sceneHelpers";
import { ARENA, PLAYER } from "../config.js";
import { Blaster } from "../weapons/blaster.js";

const SMOOTH_TURN_SPEED = 2.4; // rad/s
const PARRY_SPEED = 1.7; // m/s: a deliberate swat, not ordinary aiming
const PARRY_RADIUS = 0.24;

/**
 * Everything that only exists in the headset: session entry, two blasters on the controllers,
 * stick locomotion with comfort options, haptics, and the laser pointer for the world-space menus.
 */
export class XRRig {
  constructor(ctx) {
    this.ctx = ctx;
    this.xr = null;
    this.supported = false;
    this.inXR = false;
    this.mode = "menu";
    this.controllers = new Map(); // handedness -> { controller, blaster, gamepad }
    this.blasters = [];
    this.turnArmed = true;
    this.turnQuat = new Quaternion();
    this.lastPos = new Vector3();
    this.moving = 0;
    this.seatedApplied = 0;
    this.onStateChange = null;
  }

  async init() {
    const { scene } = this.ctx;
    if (!navigator.xr || !window.isSecureContext) return false;
    try {
      this.supported = await navigator.xr.isSessionSupported("immersive-vr");
    } catch {
      this.supported = false;
    }
    if (!this.supported) return false;

    const xr = await scene.createDefaultXRExperienceAsync({
      disableDefaultUI: true, // we show our own Enter VR button
      disableTeleportation: true,
      disableHandTracking: true, // needs controllers; also skips downloading hand models
      disableNearInteraction: true,
      inputOptions: {
        doNotLoadControllerMeshes: true, // the blasters ARE the hands
      },
      pointerSelectionOptions: {
        enablePointerSelectionOnAllControllers: true,
      },
      optionalFeatures: true,
    });
    this.xr = xr;
    this.camera = xr.baseExperience.camera;

    // Left stick: smooth locomotion, relative to where you look. Turning is handled below.
    this.movement = xr.baseExperience.featuresManager.enableFeature(WebXRFeatureName.MOVEMENT, "latest", {
      xrInput: xr.input,
      movementEnabled: false,
      rotationEnabled: false,
      movementOrientationFollowsViewerPose: true,
      movementSpeed: 0.55,
      movementThreshold: 0.18,
      customRegistrationConfigurations: [
        {
          allowedComponentTypes: [WebXRControllerComponent.THUMBSTICK_TYPE, WebXRControllerComponent.TOUCHPAD_TYPE],
          forceHandedness: "left",
          axisChangedHandler: (axes, state, ctx) => {
            const dead = ctx.movementThreshold;
            state.moveX = Math.abs(axes.x) > dead ? axes.x : 0;
            state.moveY = Math.abs(axes.y) > dead ? axes.y : 0;
          },
        },
      ],
    });

    xr.baseExperience.onStateChangedObservable.add((state) => {
      const was = this.inXR;
      this.inXR = state === WebXRState.IN_XR;
      if (this.inXR && !was) this.onEnter();
      if (!this.inXR && was) this.onExit();
    });

    xr.input.onControllerAddedObservable.add((controller) => this.addController(controller));
    xr.input.onControllerRemovedObservable.add((controller) => this.removeController(controller));
    return true;
  }

  async enter() {
    this.ctx.audio.unlock();
    await this.xr.baseExperience.enterXRAsync("immersive-vr", "local-floor");
  }

  async exit() {
    await this.xr?.baseExperience.exitXRAsync();
  }

  onEnter() {
    this.ctx.player.attachToCamera(this.camera);
    this.seatedApplied = 0;
    this.applySeated();
    this.onStateChange?.(true);
    // The Quest menu, a notification or taking the headset off must not cost the player the run.
    const { session } = this.xr.baseExperience.sessionManager;
    session.addEventListener("visibilitychange", () => {
      if (session.visibilityState !== "visible") this.ctx.game.pause();
    });
  }

  onExit() {
    this.onStateChange?.(false);
  }

  addController(controller) {
    controller.onMotionControllerInitObservable.add((motion) => {
      const hand = motion.handedness === "left" ? "left" : "right";
      const blaster = new Blaster(this.ctx, {
        modelKey: hand === "left" ? "pistol-a" : "pistol-c",
        name: `${hand}Blaster`,
        length: 0.26,
      });
      // The pointer ray is where the menu laser points, so aiming the gun matches aiming at UI.
      blaster.root.parent = controller.pointer;
      blaster.root.position.set(0, -0.035, -0.02);
      blaster.onFire = () => this.pulse(controller, 0.35, 35);
      blaster.onHit = (killed) => this.pulse(controller, killed ? 0.9 : 0.55, killed ? 70 : 45);
      const entry = { controller, blaster, hand, squeeze: false, last: new Vector3(), speed: 0 };
      this.controllers.set(controller.uniqueId, entry);
      this.blasters.push(blaster);
      blaster.setVisible(this.mode === "play");

      const trigger = motion.getComponentOfType(WebXRControllerComponent.TRIGGER_TYPE) || motion.getMainComponent();
      trigger?.onButtonStateChangedObservable.add((component) => {
        const held = component.value > 0.55;
        if (held) this.ctx.audio.unlock();
        blaster.setTrigger(held && this.mode === "play");
      });

      // Either grip: Focus.
      motion.getComponentOfType(WebXRControllerComponent.SQUEEZE_TYPE)?.onButtonStateChangedObservable.add((component) => {
        entry.squeeze = component.value > 0.6;
      });

      // B / Y: pause menu.
      for (const id of ["b-button", "y-button"]) {
        motion.getComponent(id)?.onButtonStateChangedObservable.add((component) => {
          if (component.changes.pressed && component.pressed) this.ctx.game.togglePause();
        });
      }

      // Right stick: snap or smooth turn.
      if (hand === "right") {
        const stick = motion.getComponentOfType(WebXRControllerComponent.THUMBSTICK_TYPE);
        stick?.onAxisValueChangedObservable.add((axes) => {
          entry.turnAxis = axes.x;
        });
      }
      if (hand === "left") this.ctx.ui.attachWristHud(controller.grip || controller.pointer);
    });
  }

  removeController(controller) {
    const entry = this.controllers.get(controller.uniqueId);
    if (!entry) return;
    entry.blaster.setVisible(false);
    entry.blaster.root.dispose();
    // Controllers come and go when they sleep; the wrist display has to outlive the one it was on.
    if (entry.hand === "left") this.ctx.ui.detachWristHud();
    this.blasters = this.blasters.filter((b) => b !== entry.blaster);
    this.controllers.delete(controller.uniqueId);
  }

  pulse(controller, intensity, ms) {
    const actuator = controller.inputSource?.gamepad?.hapticActuators?.[0];
    actuator?.pulse?.(intensity, ms)?.catch?.(() => {});
  }

  /** Rumbles both hands, or just one. */
  rumble(intensity, ms, hand = null) {
    for (const entry of this.controllers.values()) {
      if (!hand || entry.hand === hand) this.pulse(entry.controller, intensity, ms);
    }
  }

  get focusHeld() {
    if (this.mode !== "play") return false;
    for (const entry of this.controllers.values()) if (entry.squeeze) return true;
    return false;
  }

  /** A hand swung fast enough bats orbs away. */
  parryZones() {
    const zones = [];
    for (const entry of this.controllers.values()) {
      if (entry.speed > PARRY_SPEED) zones.push({ position: entry.last, radius: PARRY_RADIUS, hand: entry.hand });
    }
    return zones;
  }

  /** Rays along both barrels, for highlighting what's being aimed at. */
  aims() {
    return this.blasters.map(({ muzzle }) => ({
      origin: muzzle.getAbsolutePosition(),
      direction: Vector3.TransformNormal(Vector3.Forward(), muzzle.getWorldMatrix()).normalize(),
    }));
  }

  trackHands(dt) {
    const head = this.camera.globalPosition;
    for (const entry of this.controllers.values()) {
      const node = entry.controller.grip || entry.controller.pointer;
      const now = node.getAbsolutePosition();
      // Measured relative to the head, so stick movement and turning don't count as a swing.
      const x = now.x - head.x;
      const y = now.y - head.y;
      const z = now.z - head.z;
      if (entry.offset) {
        const o = entry.offset;
        const speed = this.turned ? 0 : Math.hypot(x - o.x, y - o.y, z - o.z) / Math.max(dt, 1e-3);
        entry.speed += (speed - entry.speed) * Math.min(1, dt * 25);
        o.set(x, y, z);
      } else {
        entry.offset = new Vector3(x, y, z);
      }
      entry.last.copyFrom(now);
    }
    this.turned = false;
  }

  enterMenuMode() {
    this.mode = "menu";
    for (const blaster of this.blasters) {
      blaster.release();
      blaster.setVisible(false);
    }
    if (this.movement) this.movement.movementEnabled = false;
    this.setPointer(true);
  }

  enterPlayMode() {
    this.mode = "play";
    for (const blaster of this.blasters) blaster.setVisible(true);
    if (this.movement) this.movement.movementEnabled = this.ctx.settings.locomotion === "smooth";
    this.setPointer(false);
  }

  /** The menu laser only shows while a menu is open, so it never draws over the guns in combat. */
  setPointer(on) {
    const pointer = this.xr?.pointerSelection;
    if (!pointer) return;
    pointer.displayLaserPointer = on;
    pointer.displaySelectionMesh = on;
  }

  applySeated() {
    if (!this.camera) return;
    const want = this.ctx.settings.seated ? PLAYER.seatedOffset : 0;
    this.camera.position.y += want - this.seatedApplied;
    this.seatedApplied = want;
    this.ctx.player.standing = 0;
  }

  /**
   * Yaw the player around their own head. Writing the XR camera's rotation directly makes Babylon
   * offset the reference space by exactly this angle; cameraRotation would add inertia and overshoot.
   */
  turn(angle) {
    const cam = this.camera;
    Quaternion.RotationAxisToRef(Vector3.Up(), angle, this.turnQuat);
    this.turned = true;
    this.turnQuat.multiplyToRef(cam.rotationQuaternion, cam.rotationQuaternion);
  }

  touchPoints() {
    const points = [];
    for (const { controller } of this.controllers.values()) {
      const node = controller.grip || controller.pointer;
      if (node) points.push(node.getAbsolutePosition());
    }
    return points;
  }

  update(dt) {
    if (!this.inXR) return;
    const cam = this.camera;
    const { settings } = this.ctx;

    // Turning.
    for (const entry of this.controllers.values()) {
      if (entry.hand !== "right" || this.mode !== "play") continue;
      const x = entry.turnAxis || 0;
      if (settings.turn === "smooth") {
        if (Math.abs(x) > 0.2) this.turn(x * SMOOTH_TURN_SPEED * dt);
      } else if (this.turnArmed && Math.abs(x) > 0.7) {
        this.turn(Math.sign(x) * (settings.turn === "snap45" ? Math.PI / 4 : Math.PI / 6));
        this.turnArmed = false;
        this.ctx.audio.play("uiToggle", { volume: 0.25 });
      } else if (Math.abs(x) < 0.3) {
        this.turnArmed = true;
      }
    }

    // Keep the player on the deck.
    const pos = cam.position;
    const r = Math.hypot(pos.x, pos.z);
    if (r > ARENA.deckRadius) {
      pos.x *= ARENA.deckRadius / r;
      pos.z *= ARENA.deckRadius / r;
    }

    const head = cam.globalPosition;
    const speed = Math.hypot(head.x - this.lastPos.x, head.z - this.lastPos.z) / Math.max(dt, 1e-3);
    this.lastPos.copyFrom(head);
    // Only stick motion counts for the comfort vignette; walking in your room should not darken the view.
    const stickMoving = this.movement?.movementEnabled && this.mode === "play" && speed > 0.8;
    this.moving = stickMoving ? Math.min(1, speed / 2.5) : 0;

    this.trackHands(dt);
    this.ctx.player.setPose(head, cam.getDirection(Vector3.Forward()));
    for (const blaster of this.blasters) blaster.update(dt);
  }
}
