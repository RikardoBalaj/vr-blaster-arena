import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import { Button } from "@babylonjs/gui/2D/controls/button";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Ellipse } from "@babylonjs/gui/2D/controls/ellipse";
import { AUTHOR, DIFFICULTY } from "../config.js";
import { UPGRADES } from "../game/upgrades.js";
import { bar, CYAN, FONT, GREEN, ORANGE, RED, spacer, text, VIOLET } from "./widgets.js";

const PANEL_BG = "rgba(8, 10, 26, 0.9)";

/**
 * All UI. Menus are panels in the world so they work the same with a VR laser pointer and a mouse.
 * In VR the stats live on a wrist display; on desktop they're a screen overlay.
 */
export class UI {
  constructor(ctx) {
    this.ctx = ctx;
    this.scene = ctx.scene;
    this.handlers = {};
    this.buildMenu();
    this.buildAnnouncer();
    this.buildTag();
    this.buildBossBar();
    this.buildDesktopHud();
    this.buildWristHud();
    this.lastHud = "";
  }

  on(name, handler) {
    this.handlers[name] = handler;
  }

  emit(name, value) {
    this.ctx.audio.play("uiClick", { volume: 0.7 });
    this.handlers[name]?.(value);
  }

  // --- Menu panel ------------------------------------------------------------------------
  buildMenu() {
    const mesh = MeshBuilder.CreatePlane("menuPanel", { width: 1.8, height: 1.15 }, this.scene);
    mesh.renderingGroupId = 2;
    this.menuMesh = mesh;
    this.menuMesh.setEnabled(false); // showMenu places it when it goes from hidden to shown
    const adt = AdvancedDynamicTexture.CreateForMesh(mesh, 1440, 920, true);
    this.menuAdt = adt;

    const frame = new Rectangle("menuFrame");
    frame.thickness = 4;
    frame.color = CYAN;
    frame.background = PANEL_BG;
    frame.cornerRadius = 26;
    adt.addControl(frame);

    this.pages = {};
    this.content = new StackPanel("menuContent");
    this.content.width = "1300px";
    this.content.verticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    frame.addControl(this.content);
  }

  button(label, onClick, { width = 620, height = 92, color = CYAN, primary = false } = {}) {
    const b = Button.CreateSimpleButton(`btn-${label}`, label);
    b.width = `${width}px`;
    b.height = `${height}px`;
    b.color = primary ? "#04121a" : color;
    b.background = primary ? color : "rgba(94, 242, 255, 0.08)";
    b.thickness = 4;
    b.cornerRadius = 18;
    b.paddingTop = "10px";
    b.paddingBottom = "10px";
    b.fontFamily = FONT;
    b.fontSize = 40;
    b.fontWeight = "800";
    b.hoverCursor = "pointer";
    b.onPointerEnterObservable.add(() => {
      b.background = primary ? "#ffffff" : "rgba(94, 242, 255, 0.28)";
      this.ctx.audio.play("uiHover", { volume: 0.25 });
    });
    b.onPointerOutObservable.add(() => {
      b.background = primary ? color : "rgba(94, 242, 255, 0.08)";
    });
    b.onPointerUpObservable.add(() => {
      this.ctx.audio.unlock();
      onClick();
    });
    return b;
  }

  setPage(controls) {
    this.content.clearControls();
    for (const control of controls) this.content.addControl(control);
  }

  showMenu(page, data = {}) {
    this.page = page;
    const pages = {
      main: () => this.mainPage(),
      settings: () => this.settingsPage(data.back || "main"),
      howto: () => this.howToPage(),
      credits: () => this.creditsPage(),
      scores: () => this.scoresPage(),
      gameover: () => this.gameOverPage(data),
      pause: () => this.pausePage(),
    };
    this.setPage(pages[page]());
    this.announceTime = 0;
    this.announcer.setEnabled(false);
    // Flipping between pages keeps the panel where it is; opening one puts it in front of the player.
    if (!this.menuMesh.isEnabled()) this.placeMenu();
    this.menuMesh.setEnabled(true);
  }

  /** Re-centres an open menu, e.g. after switching between desktop and headset. */
  recenterMenu() {
    if (this.menuMesh.isEnabled()) this.placeMenu();
  }

  hideMenu() {
    this.menuMesh.setEnabled(false);
    this.page = null;
  }

  /** Puts the panel in front of where the player is looking: 2.2 m away in VR, closer on a flat screen. */
  placeMenu() {
    const { head, forward } = this.ctx.player;
    const flat = new Vector3(forward.x, 0, forward.z);
    if (flat.lengthSquared() < 0.01) flat.set(0, 0, 1);
    flat.normalize();
    const pos = head.add(flat.scale(this.ctx.rig.kind === "xr" ? 2.2 : 1.55));
    pos.y = Math.max(1.1, head.y - (this.ctx.rig.kind === "xr" ? 0.12 : 0.05));
    this.menuMesh.position.copyFrom(pos);
    this.menuMesh.rotation.set(0, Math.atan2(flat.x, flat.z), 0);
  }

  /** Two or more buttons side by side. */
  row(...buttons) {
    const panel = new StackPanel();
    panel.isVertical = false;
    panel.height = "92px";
    for (const b of buttons) {
      b.paddingLeft = "8px";
      b.paddingRight = "8px";
      panel.addControl(b);
    }
    return panel;
  }

  difficultyButton(width) {
    const { settings } = this.ctx;
    const keys = Object.keys(DIFFICULTY);
    return this.button(`DIFFICULTY:  ${DIFFICULTY[settings.difficulty].label}`, () => {
      settings.difficulty = keys[(keys.indexOf(settings.difficulty) + 1) % keys.length];
      this.ctx.saveSettings();
      this.ctx.audio.play("uiToggle", { volume: 0.5 });
      this.showMenu("main");
    }, { width, color: ORANGE });
  }

  mainPage() {
    const { best } = this.ctx.game;
    const title = text("VR BLASTER ARENA", 92, CYAN, "900");
    title.height = "130px";
    const vr = this.ctx.rig.kind === "xr";
    return [
      title,
      text("Hold the outpost. Duck, dodge and parry. Build the perfect blaster.", 31, "#c8d6ff", "500"),
      spacer(14),
      text(best ? `BEST SCORE  ${best.toLocaleString()}` : "NO SCORE YET. BE THE FIRST", 34, ORANGE),
      spacer(20),
      this.button("START MISSION", () => this.emit("start"), { primary: true, width: 820 }),
      this.difficultyButton(820),
      this.row(
        this.button("HOW TO PLAY", () => this.showMenu("howto"), { width: 410 }),
        this.button("HIGH SCORES", () => this.showMenu("scores"), { width: 410 })
      ),
      this.row(
        this.button("SETTINGS", () => this.showMenu("settings", { back: "main" }), { width: 410 }),
        this.button("CREDITS", () => this.showMenu("credits"), { width: 410 })
      ),
      ...(vr ? [this.button("EXIT VR", () => this.emit("exitVR"), { color: "#9aa7c7", width: 410 })] : []),
    ];
  }

  scoresPage() {
    const { scores } = this.ctx.game;
    const lines = scores.length
      ? scores.map((s, i) => {
          const where = s.wave ? `WAVE ${s.wave}   ${DIFFICULTY[s.difficulty]?.label || ""}` : "";
          return text(`${i + 1}.   ${s.score.toLocaleString()}   ${where}`, 42, i ? "#e6ecff" : ORANGE, "700");
        })
      : [text("No runs yet. Go make some.", 38, "#e6ecff", "500")];
    return [
      text("HIGH SCORES", 64, CYAN, "900"),
      spacer(16),
      ...lines,
      spacer(24),
      this.button("BACK", () => this.showMenu("main")),
    ];
  }

  howToPage() {
    const vr = this.ctx.rig.kind === "xr";
    const controls = vr
      ? [
          ["TRIGGERS", "fire. Each gun has its own heat"],
          ["GRIP", "Focus: slow motion while you hold it"],
          ["SWAT AN ORB", "parry it back at the robots"],
          ["LEFT STICK / RIGHT STICK", "move / turn"],
          ["B OR Y", "pause"],
        ]
      : [
          ["MOUSE", "aim, hold left button to fire"],
          ["SHIFT OR RIGHT BUTTON", "Focus: slow motion"],
          ["F", "parry orbs back at the robots"],
          ["WASD  /  C OR SPACE", "move  /  duck"],
          ["ESC", "pause"],
        ];
    const tips = [
      "Kills, close dodges and parries fill your Focus meter.",
      "When a laser locks onto you, move. When the Titan sweeps, duck.",
      "After each wave, shoot a card to upgrade your blasters.",
    ];
    return [
      text("HOW TO PLAY", 64, CYAN, "900"),
      spacer(10),
      ...controls.map(([key, what]) => text(`${key}:  ${what}`, 32, "#e6ecff", "600")),
      spacer(14),
      ...tips.map((line) => text(line, 29, ORANGE, "500")),
      spacer(18),
      this.button("BACK", () => this.showMenu("main")),
    ];
  }

  settingsPage(back) {
    const s = this.ctx.settings;
    const turnLabel = { snap30: "SNAP 30°", snap45: "SNAP 45°", smooth: "SMOOTH" };
    const row = (label, value, onClick) => this.button(`${label}:  ${value}`, () => {
      onClick();
      this.ctx.saveSettings();
      this.ctx.audio.play("uiToggle", { volume: 0.5 });
      this.showMenu("settings", { back });
    }, { width: 900, height: 84 });
    const pct = (v) => `${Math.round(v * 100)}%`;
    const step = (v) => (v >= 1 ? 0 : Math.round((v + 0.25) * 100) / 100);
    return [
      text("SETTINGS", 64, CYAN, "900"),
      spacer(8),
      row("TURNING", turnLabel[s.turn], () => {
        s.turn = s.turn === "snap30" ? "snap45" : s.turn === "snap45" ? "smooth" : "snap30";
      }),
      row("STICK MOVEMENT", s.locomotion === "smooth" ? "ON" : "OFF (ROOM-SCALE)", () => {
        s.locomotion = s.locomotion === "smooth" ? "roomscale" : "smooth";
      }),
      row("COMFORT VIGNETTE", s.vignette ? "ON" : "OFF", () => (s.vignette = !s.vignette)),
      row("SEATED MODE", s.seated ? "ON" : "OFF", () => {
        s.seated = !s.seated;
        this.ctx.rig.applySeated?.();
      }),
      row("AIM ASSIST", s.aimAssist ? "ON" : "OFF", () => (s.aimAssist = !s.aimAssist)),
      row("MUSIC", pct(s.music), () => {
        s.music = step(s.music);
        this.ctx.audio.setMusicVolume(s.music);
      }),
      row("EFFECTS", pct(s.sfx), () => {
        s.sfx = step(s.sfx);
        this.ctx.audio.setSfxVolume(s.sfx);
      }),
      spacer(10),
      this.button("BACK", () => this.showMenu(back)),
    ];
  }

  creditsPage() {
    const lines = [
      `Design & code: ${AUTHOR}`,
      "Robots, guns, pickups, planets: Quaternius (CC0)",
      "Outpost, sounds, particles: Kenney (CC0)",
      "Sky and ground: Poly Haven. Greg Zaal, Jarod Guest, Dimitrios Savva, Dario Barresi (CC0)",
      "Upgrade icons, recoloured, from game-icons.net: Lorc, Willdabeast, sbed, Skoll (CC BY 3.0), Zeromancer (CC0)",
      "Music: yd, ansimuz via OpenGameArt (CC0)",
      "Font: Orbitron (OFL)   •   Engine: Babylon.js",
    ];
    return [
      text("CREDITS", 64, CYAN, "900"),
      spacer(8),
      ...lines.map((line) => {
        const t = text(line, 29, "#e6ecff", "500");
        if (line.length > 72) t.height = "80px";
        return t;
      }),
      spacer(18),
      this.button("BACK", () => this.showMenu("main")),
    ];
  }

  gameOverPage({ score, wave, kills, accuracy, place, rank }) {
    const headline = place === 0 ? "NEW BEST SCORE!" : place > 0 ? `NUMBER ${place + 1} ON YOUR BOARD` : `BEST  ${this.ctx.game.best.toLocaleString()}`;
    // The panel opens right where the player was shooting; don't let the next trigger pull skip the score.
    const opened = performance.now();
    const guarded = (event) => () => {
      if (performance.now() - opened > 700) this.emit(event);
    };
    return [
      text("OUTPOST LOST", 76, RED, "900"),
      text(headline, 38, ORANGE, "800"),
      text(score.toLocaleString(), 116, "white", "900"),
      text(`RANK ${rank}`, 66, VIOLET, "900"),
      text(`WAVE ${wave}   •   ${kills} KILLS   •   ${Math.round(accuracy * 100)}% ACCURACY`, 36, "#c8d6ff", "600"),
      spacer(20),
      this.button("PLAY AGAIN", guarded("start"), { primary: true }),
      this.button("MAIN MENU", guarded("menu")),
    ];
  }

  pausePage() {
    return [
      text("PAUSED", 84, CYAN, "900"),
      spacer(20),
      this.button("RESUME", () => this.emit("resume"), { primary: true }),
      this.button("RESTART", () => this.emit("start")),
      this.button("SETTINGS", () => this.showMenu("settings", { back: "pause" })),
      this.button("QUIT TO MENU", () => this.emit("menu")),
    ];
  }

  // --- Wave announcements ------------------------------------------------------------------
  buildAnnouncer() {
    const mesh = MeshBuilder.CreatePlane("announcer", { width: 3.2, height: 1 }, this.scene);
    mesh.isPickable = false;
    mesh.renderingGroupId = 2;
    mesh.billboardMode = 2; // yaw only
    const adt = AdvancedDynamicTexture.CreateForMesh(mesh, 1280, 400, false);
    const stack = new StackPanel();
    this.announceTitle = text("", 150, CYAN, "900");
    this.announceTitle.height = "190px";
    this.announceTitle.outlineWidth = 10;
    this.announceTitle.outlineColor = "#020611";
    this.announceSub = text("", 54, "white", "700");
    this.announceSub.height = "90px";
    this.announceSub.outlineWidth = 8;
    this.announceSub.outlineColor = "#020611";
    stack.addControl(this.announceTitle);
    stack.addControl(this.announceSub);
    adt.addControl(stack);
    this.announcer = mesh;
    this.announceTime = 0;
    mesh.setEnabled(false);
  }

  announce(title, sub = "", color = CYAN, seconds = 2.6, lift = 0.9) {
    this.announceTitle.text = title;
    this.announceTitle.color = color;
    this.announceSub.text = sub;
    this.announceTime = seconds;
    this.announceTotal = seconds;
    const { head, forward } = this.ctx.player;
    const flat = new Vector3(forward.x, 0, forward.z).normalize();
    this.announcer.position.copyFrom(head.add(flat.scale(5)));
    this.announcer.position.y = head.y + lift;
    this.announcer.setEnabled(true);
  }

  // --- Short callouts ("DODGE") just below the centre of view ----------------------------------
  buildTag() {
    const mesh = MeshBuilder.CreatePlane("tag", { width: 0.9, height: 0.2 }, this.scene);
    mesh.isPickable = false;
    mesh.renderingGroupId = 2;
    mesh.billboardMode = 7;
    const adt = AdvancedDynamicTexture.CreateForMesh(mesh, 540, 120, false);
    this.tagText = text("", 76, CYAN, "900");
    this.tagText.outlineWidth = 8;
    this.tagText.outlineColor = "#020611";
    adt.addControl(this.tagText);
    mesh.setEnabled(false);
    this.tag = mesh;
    this.tagTime = 0;
  }

  flashTag(label, color = CYAN) {
    const { head, forward } = this.ctx.player;
    this.tagText.text = label;
    this.tagText.color = color;
    this.tagTime = 0.7;
    this.tag.position.set(head.x + forward.x * 2.6, head.y + forward.y * 2.6 - 0.5, head.z + forward.z * 2.6);
    this.tag.setEnabled(true);
  }

  // --- Boss health bar (floats above the Titan) ------------------------------------------------
  buildBossBar() {
    const mesh = MeshBuilder.CreatePlane("bossBar", { width: 3, height: 0.42 }, this.scene);
    mesh.isPickable = false;
    mesh.billboardMode = 7;
    const adt = AdvancedDynamicTexture.CreateForMesh(mesh, 900, 126, false);
    const stack = new StackPanel();
    const label = text("TITAN", 60, ORANGE, "900");
    label.height = "72px";
    stack.addControl(label);
    this.bossHp = bar(860, 40, RED);
    stack.addControl(this.bossHp.frame);
    adt.addControl(stack);
    this.bossBar = mesh;
    mesh.setEnabled(false);
  }

  // --- Desktop HUD -----------------------------------------------------------------------------
  buildDesktopHud() {
    const adt = AdvancedDynamicTexture.CreateFullscreenUI("desktopHud", true, this.scene);
    adt.idealHeight = 900;
    adt.renderAtIdealSize = false;
    this.desktopAdt = adt;

    const left = new StackPanel();
    left.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    left.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    left.left = "28px";
    left.top = "34px";
    left.width = "360px";
    const hpLabel = text("HULL", 22, "#c8d6ff");
    hpLabel.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    hpLabel.height = "30px";
    left.addControl(hpLabel);
    this.dHealth = bar(340, 26, "#4dff9a");
    left.addControl(this.dHealth.frame);
    this.dStatus = text("", 22, ORANGE);
    this.dStatus.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    this.dStatus.height = "40px";
    left.addControl(this.dStatus);
    // Which upgrades this run has collected.
    this.dBuild = text("", 17, "#a9b6dd", "600");
    this.dBuild.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    this.dBuild.textVerticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    this.dBuild.height = "220px";
    left.addControl(this.dBuild);
    adt.addControl(left);

    const center = new StackPanel();
    center.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    center.top = "18px";
    this.dScore = text("0", 52, "white", "900");
    this.dScore.height = "66px";
    this.dWave = text("", 24, CYAN);
    this.dWave.height = "34px";
    this.dCombo = text("", 30, ORANGE, "900");
    this.dCombo.height = "40px";
    center.addControl(this.dScore);
    center.addControl(this.dWave);
    center.addControl(this.dCombo);
    adt.addControl(center);

    const right = new StackPanel();
    right.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    right.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
    right.left = "-28px";
    right.top = "-28px";
    right.width = "300px";
    const focusLabel = text("FOCUS  [SHIFT]", 22, "#c8d6ff");
    focusLabel.height = "30px";
    focusLabel.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    right.addControl(focusLabel);
    this.dFocus = bar(280, 22, VIOLET);
    right.addControl(this.dFocus.frame);
    const heatLabel = text("HEAT", 22, "#c8d6ff");
    heatLabel.height = "30px";
    heatLabel.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    right.addControl(heatLabel);
    this.dHeat = bar(280, 22, ORANGE);
    right.addControl(this.dHeat.frame);
    adt.addControl(right);

    const cross = new Ellipse();
    cross.width = "14px";
    cross.height = "14px";
    cross.thickness = 3;
    cross.color = CYAN;
    cross.isVisible = false;
    adt.addControl(cross);
    this.crosshair = cross;

    // Four ticks around the crosshair that flash when a shot lands.
    this.hitTicks = [45, 135, 225, 315].map((degrees) => {
      const tick = new Rectangle();
      const angle = (degrees * Math.PI) / 180;
      tick.width = "15px";
      tick.height = "3px";
      tick.thickness = 0;
      tick.rotation = angle;
      tick.left = `${Math.cos(angle) * 20}px`;
      tick.top = `${Math.sin(angle) * 20}px`;
      tick.isVisible = false;
      adt.addControl(tick);
      return tick;
    });
    this.hitTime = 0;

    for (const label of [hpLabel, this.dStatus, this.dBuild, this.dScore, this.dWave, this.dCombo, focusLabel, heatLabel]) {
      label.outlineWidth = 5;
      label.outlineColor = "#0a0c1e";
    }
    this.desktopHudControls = [left, center, right];
    this.setDesktopHud(false);
  }

  setDesktopHud(visible) {
    for (const control of this.desktopHudControls) control.isVisible = visible;
  }

  /**
   * The fullscreen desktop layer must be fully off in VR: even with its controls hidden it still
   * claims pointer events, which stops the controller lasers from pressing menu buttons.
   */
  setDesktopLayer(enabled) {
    this.desktopAdt.rootContainer.isVisible = enabled;
  }

  hitMarker(killed) {
    this.hitTime = killed ? 0.22 : 0.1;
    for (const tick of this.hitTicks) {
      tick.background = killed ? RED : "white";
      tick.isVisible = true;
    }
  }

  setCrosshair(visible) {
    this.crosshair.isVisible = visible;
  }

  // --- Wrist HUD (VR) --------------------------------------------------------------------------
  buildWristHud() {
    const mesh = MeshBuilder.CreatePlane("wristHud", { width: 0.17, height: 0.1 }, this.scene);
    mesh.isPickable = false;
    mesh.renderingGroupId = 2;
    const adt = AdvancedDynamicTexture.CreateForMesh(mesh, 680, 400, false);
    const frame = new Rectangle();
    frame.background = "rgba(6, 12, 24, 0.85)";
    frame.color = CYAN;
    frame.thickness = 5;
    frame.cornerRadius = 24;
    adt.addControl(frame);
    const stack = new StackPanel();
    stack.width = "620px";
    frame.addControl(stack);
    this.wScore = text("0", 82, "white", "900");
    this.wScore.height = "100px";
    this.wWave = text("", 34, CYAN);
    this.wWave.height = "46px";
    stack.addControl(this.wScore);
    stack.addControl(this.wWave);
    this.wHealth = bar(600, 40, GREEN);
    stack.addControl(this.wHealth.frame);
    this.wFocus = bar(600, 24, VIOLET);
    stack.addControl(this.wFocus.frame);
    this.wStatus = text("", 34, ORANGE, "800");
    this.wStatus.height = "48px";
    stack.addControl(this.wStatus);
    this.wHeat = [bar(290, 22, ORANGE), bar(290, 22, ORANGE)];
    const heatRow = new StackPanel();
    heatRow.isVertical = false;
    heatRow.height = "30px";
    this.wHeat[0].frame.paddingRight = "10px";
    heatRow.addControl(this.wHeat[0].frame);
    heatRow.addControl(this.wHeat[1].frame);
    stack.addControl(heatRow);
    this.wristMesh = mesh;
    mesh.setEnabled(false);
  }

  attachWristHud(node) {
    const mesh = this.wristMesh;
    mesh.parent = node;
    // On top of the left wrist, tilted towards the eyes like a watch.
    mesh.position.set(0, 0.045, -0.07);
    mesh.rotation.set(Math.PI / 2.6, 0, 0);
    mesh.setEnabled(true);
  }

  detachWristHud() {
    this.wristMesh.parent = null;
    this.wristMesh.setEnabled(false);
  }

  // --- Per-frame -----------------------------------------------------------------------------
  update(dt) {
    const { game, player, rig, enemies, waves, focus } = this.ctx;

    if (this.tagTime > 0) {
      this.tagTime -= dt;
      this.tag.position.y += dt * 0.25;
      this.tagText.alpha = Math.min(1, Math.max(0, this.tagTime * 4));
      if (this.tagTime <= 0) this.tag.setEnabled(false);
    }
    if (this.hitTime > 0) {
      this.hitTime -= dt;
      if (this.hitTime <= 0) for (const tick of this.hitTicks) tick.isVisible = false;
    }

    if (this.announceTime > 0) {
      this.announceTime -= dt;
      const t = this.announceTime;
      const alpha = Math.min(1, t * 2, (this.announceTotal - t) * 6);
      this.announcer.visibility = alpha;
      this.announceTitle.alpha = alpha;
      this.announceSub.alpha = alpha;
      if (t <= 0) this.announcer.setEnabled(false);
    }

    const boss = enemies.boss;
    this.bossBar.setEnabled(!!boss && game.state === "playing");
    if (boss) {
      this.bossHp.set(boss.hp / boss.maxHp);
      this.bossBar.position.copyFrom(boss.root.position);
      this.bossBar.position.y += boss.cfg.height + 0.35;
    }

    // Every change redraws a texture and uploads it, so numbers refresh 15 times a second, not 90.
    this.hudWait = (this.hudWait || 0) - dt;
    if (this.hudWait > 0) return;
    this.hudWait = 1 / 15;

    const heats = rig.blasters.map((b) => (b.overheated ? 1 : b.heatRatio));
    const status = [
      player.shield ? "SHIELD" : "",
      player.rapidFire > 0 ? `RAPID ${Math.ceil(player.rapidFire)}s` : "",
      rig.blasters.some((b) => b.overheated) ? "OVERHEAT!" : "",
    ]
      .filter(Boolean)
      .join("  ");
    const comboText = game.combo > 1 ? `x${game.combo} COMBO` : "";
    const left = game.state === "playing" ? `   ${waves.remaining} LEFT` : "";
    const waveText = game.wave ? `WAVE ${game.wave}${left}` : "";
    const key = [game.score, waveText, Math.round(player.health), status, comboText, focus.meter.toFixed(2), heats.map((h) => h.toFixed(2)).join()].join("|");
    if (key === this.lastHud) return;
    this.lastHud = key;

    const hp = player.health / player.maxHealth;
    const hpColor = hp > 0.5 ? GREEN : hp > 0.25 ? ORANGE : RED;
    this.dHealth.set(hp);
    this.dHealth.fill.background = hpColor;
    this.dScore.text = game.score.toLocaleString();
    this.dWave.text = waveText;
    this.dCombo.text = comboText;
    this.dStatus.text = status;
    this.dFocus.set(focus.meter);
    this.dBuild.text = Object.entries(game.owned)
      .map(([id, level]) => `${UPGRADES.find((u) => u.id === id).name}${level > 1 ? ` x${level}` : ""}`)
      .join("\n");
    this.dHeat.set(heats[0] || 0);
    this.dHeat.fill.background = rig.blasters[0]?.overheated ? RED : ORANGE;

    this.wScore.text = game.score.toLocaleString();
    this.wWave.text = `${waveText}${comboText ? "   " + comboText : ""}`;
    this.wHealth.set(hp);
    this.wHealth.fill.background = hpColor;
    this.wStatus.text = status;
    this.wFocus.set(focus.meter);
    // Left heat bar = left gun.
    const ordered = [...rig.blasters].sort((a) => (a.name.startsWith("left") ? -1 : 1));
    ordered.forEach((b, i) => {
      if (!this.wHeat[i]) return;
      this.wHeat[i].set(b.overheated ? 1 : b.heatRatio);
      this.wHeat[i].fill.background = b.overheated ? RED : ORANGE;
    });
  }
}

