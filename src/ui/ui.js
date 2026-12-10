import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { StackPanel } from "@babylonjs/gui/2D/controls/stackPanel";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { Button } from "@babylonjs/gui/2D/controls/button";
import { Control } from "@babylonjs/gui/2D/controls/control";
import { Ellipse } from "@babylonjs/gui/2D/controls/ellipse";
import { AUTHOR, PLAYER } from "../config.js";

const FONT = "Orbitron, 'Segoe UI', sans-serif";
const CYAN = "#5ef2ff";
const ORANGE = "#ffb347";
const RED = "#ff4d5e";
const PANEL_BG = "rgba(8, 14, 26, 0.88)";

function text(value, size, color = "white", weight = "700") {
  const t = new TextBlock();
  t.text = value;
  t.fontFamily = FONT;
  t.fontSize = size;
  t.fontWeight = weight;
  t.color = color;
  t.resizeToFit = false;
  t.textWrapping = true;
  t.height = `${Math.round(size * 1.5)}px`;
  return t;
}

function bar(width, height, color) {
  const frame = new Rectangle();
  frame.width = `${width}px`;
  frame.height = `${height}px`;
  frame.thickness = 3;
  frame.color = "rgba(255,255,255,0.35)";
  frame.background = "rgba(0,0,0,0.45)";
  frame.cornerRadius = 6;
  const fill = new Rectangle();
  fill.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
  fill.width = 1;
  fill.thickness = 0;
  fill.background = color;
  fill.cornerRadius = 4;
  frame.addControl(fill);
  return { frame, fill, set: (ratio) => (fill.width = Math.max(0, Math.min(1, ratio))) };
}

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

  button(label, onClick, { width = 620, color = CYAN, primary = false } = {}) {
    const b = Button.CreateSimpleButton(`btn-${label}`, label);
    b.width = `${width}px`;
    b.height = "92px";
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

  spacer(px) {
    const r = new Rectangle();
    r.height = `${px}px`;
    r.thickness = 0;
    return r;
  }

  showMenu(page, data = {}) {
    this.page = page;
    const pages = {
      main: () => this.mainPage(),
      settings: () => this.settingsPage(data.back || "main"),
      howto: () => this.howToPage(),
      credits: () => this.creditsPage(),
      gameover: () => this.gameOverPage(data),
      pause: () => this.pausePage(),
    };
    this.setPage(pages[page]());
    this.announceTime = 0;
    this.announcer.setEnabled(false);
    this.placeMenu();
    this.menuMesh.setEnabled(true);
  }

  hideMenu() {
    this.menuMesh.setEnabled(false);
    this.page = null;
  }

  /** Puts the panel 2.2 m in front of where the player is looking, at chest/eye height. */
  placeMenu() {
    const { head, forward } = this.ctx.player;
    const flat = new Vector3(forward.x, 0, forward.z);
    if (flat.lengthSquared() < 0.01) flat.set(0, 0, 1);
    flat.normalize();
    const pos = head.add(flat.scale(2.2));
    pos.y = Math.max(1.1, head.y - 0.12);
    this.menuMesh.position.copyFrom(pos);
    this.menuMesh.rotation.set(0, Math.atan2(flat.x, flat.z), 0);
  }

  mainPage() {
    const best = this.ctx.game.best;
    const title = text("VR BLASTER ARENA", 92, CYAN, "900");
    title.height = "130px";
    const tag = text("Hold the outpost. Survive the waves. Dodge everything.", 34, "#c8d6ff", "500");
    const bestText = text(best ? `BEST SCORE  ${best.toLocaleString()}` : "NO SCORE YET — BE THE FIRST", 36, ORANGE);
    const vr = this.ctx.rig.kind === "xr";
    return [
      title,
      tag,
      this.spacer(18),
      bestText,
      this.spacer(24),
      this.button("START MISSION", () => this.emit("start"), { primary: true }),
      this.button("HOW TO PLAY", () => this.showMenu("howto")),
      this.button("SETTINGS", () => this.showMenu("settings", { back: "main" })),
      this.button("CREDITS", () => this.showMenu("credits")),
      ...(vr ? [this.button("EXIT VR", () => this.emit("exitVR"), { color: "#9aa7c7" })] : []),
    ];
  }

  howToPage() {
    const vr = this.ctx.rig.kind === "xr";
    const lines = vr
      ? [
          "TRIGGERS — fire both blasters (hold for auto)",
          "LEFT STICK — move   •   RIGHT STICK — turn",
          "B / Y — pause",
          "Blasters overheat if you spam: let them cool.",
          "Orbs are slow: lean, duck or shoot them down.",
          "Grab or shoot power-ups. Hit the glowing core on the Titan.",
        ]
      : [
          "MOUSE — aim   •   HOLD LEFT CLICK — fire",
          "WASD — move   •   ESC — pause",
          "The blaster overheats if you spam: let it cool.",
          "Orbs are slow: strafe or shoot them down.",
          "Walk into or shoot power-ups. Hit the glowing core on the Titan.",
        ];
    return [
      text("HOW TO PLAY", 64, CYAN, "900"),
      this.spacer(12),
      ...lines.map((line) => text(line, 32, "#e6ecff", "500")),
      this.spacer(20),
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
    }, { width: 900 });
    const pct = (v) => `${Math.round(v * 100)}%`;
    const step = (v) => (v >= 1 ? 0 : Math.round((v + 0.25) * 100) / 100);
    return [
      text("SETTINGS", 64, CYAN, "900"),
      this.spacer(8),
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
      row("MUSIC", pct(s.music), () => {
        s.music = step(s.music);
        this.ctx.audio.setMusicVolume(s.music);
      }),
      row("EFFECTS", pct(s.sfx), () => {
        s.sfx = step(s.sfx);
        this.ctx.audio.setSfxVolume(s.sfx);
      }),
      this.spacer(10),
      this.button("BACK", () => this.showMenu(back)),
    ];
  }

  creditsPage() {
    const lines = [
      `Design & code — ${AUTHOR}`,
      "Models: Kenney (Blaster, Space, Space Station kits) — CC0",
      "Enemies & pickups: Quaternius (Ultimate Space Kit) — CC0",
      "Sky: Poly Haven, Greg Zaal & Jarod Guest — CC0",
      "Music: yd, ansimuz (OpenGameArt) — CC0",
      "Sound & particles: Kenney — CC0   •   Font: Orbitron (OFL)",
      "Engine: Babylon.js",
    ];
    return [
      text("CREDITS", 64, CYAN, "900"),
      this.spacer(8),
      ...lines.map((line) => text(line, 31, "#e6ecff", "500")),
      this.spacer(18),
      this.button("BACK", () => this.showMenu("main")),
    ];
  }

  gameOverPage({ score, wave, accuracy, best, newBest }) {
    return [
      text("OUTPOST LOST", 84, RED, "900"),
      text(newBest ? "NEW BEST SCORE!" : `BEST  ${best.toLocaleString()}`, 40, ORANGE, "800"),
      this.spacer(10),
      text(score.toLocaleString(), 120, "white", "900"),
      text(`WAVE ${wave}   •   ACCURACY ${Math.round(accuracy * 100)}%`, 38, "#c8d6ff", "600"),
      this.spacer(24),
      this.button("PLAY AGAIN", () => this.emit("start"), { primary: true }),
      this.button("MAIN MENU", () => this.emit("menu")),
    ];
  }

  pausePage() {
    return [
      text("PAUSED", 84, CYAN, "900"),
      this.spacer(20),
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

  announce(title, sub = "", color = CYAN, seconds = 2.6) {
    this.announceTitle.text = title;
    this.announceTitle.color = color;
    this.announceSub.text = sub;
    this.announceTime = seconds;
    this.announceTotal = seconds;
    const { head, forward } = this.ctx.player;
    const flat = new Vector3(forward.x, 0, forward.z).normalize();
    this.announcer.position.copyFrom(head.add(flat.scale(5)));
    this.announcer.position.y = head.y + 0.9;
    this.announcer.setEnabled(true);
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
    this.wHealth = bar(600, 40, "#4dff9a");
    stack.addControl(this.wHealth.frame);
    this.wStatus = text("", 34, ORANGE, "800");
    this.wStatus.height = "60px";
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

  // --- Per-frame -----------------------------------------------------------------------------
  update(dt) {
    const { game, player, rig, enemies } = this.ctx;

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
      this.bossBar.position.y += boss.cfg.height + 0.8;
    }

    const heats = rig.blasters.map((b) => (b.overheated ? 1 : b.heatRatio));
    const status = [
      player.shield ? "SHIELD" : "",
      player.rapidFire > 0 ? `RAPID ${Math.ceil(player.rapidFire)}s` : "",
      rig.blasters.some((b) => b.overheated) ? "OVERHEAT!" : "",
    ]
      .filter(Boolean)
      .join("  ");
    const comboText = game.combo > 1 ? `x${game.combo} COMBO` : "";
    const waveText = game.wave ? `WAVE ${game.wave}` : "";
    const key = [game.score, waveText, Math.round(player.health), status, comboText, heats.map((h) => h.toFixed(2)).join()].join("|");
    if (key === this.lastHud) return;
    this.lastHud = key;

    const hp = player.health / PLAYER.maxHealth;
    const hpColor = hp > 0.5 ? "#4dff9a" : hp > 0.25 ? ORANGE : RED;
    this.dHealth.set(hp);
    this.dHealth.fill.background = hpColor;
    this.dScore.text = game.score.toLocaleString();
    this.dWave.text = waveText;
    this.dCombo.text = comboText;
    this.dStatus.text = status;
    this.dHeat.set(heats[0] || 0);
    this.dHeat.fill.background = rig.blasters[0]?.overheated ? RED : ORANGE;

    this.wScore.text = game.score.toLocaleString();
    this.wWave.text = `${waveText}${comboText ? "   " + comboText : ""}`;
    this.wHealth.set(hp);
    this.wHealth.fill.background = hpColor;
    this.wStatus.text = status;
    // Left heat bar = left gun.
    const ordered = [...rig.blasters].sort((a) => (a.name.startsWith("left") ? -1 : 1));
    ordered.forEach((b, i) => {
      if (!this.wHeat[i]) return;
      this.wHeat[i].set(b.overheated ? 1 : b.heatRatio);
      this.wHeat[i].fill.background = b.overheated ? RED : ORANGE;
    });
  }
}

