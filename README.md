# VR Blaster Arena

A WebXR wave-survival shooter for Meta Quest that also runs in any desktop browser. Aliens pour through the gates of a desert outpost; you dual-wield blasters, lean and duck under slow plasma orbs, and hold out against escalating waves led by a Titan every fifth round.

Built with Babylon.js 8 and plain JavaScript. No game engine editor, no paid assets.

**Play it:** https://rikardobalaj.github.io/vr-blaster-arena/ (open the same link in the Meta Quest browser for VR)

| Menu (in-world, laser-pointer clickable) | Combat | Titan fight |
| --- | --- | --- |
| ![Main menu](docs/menu.jpg) | ![Combat](docs/shoot.jpg) | ![Titan](docs/boss.jpg) |

## How to play

| | VR (Quest) | Desktop |
| --- | --- | --- |
| Fire | Triggers, hold for auto | Left mouse button, hold for auto |
| Move | Left stick (or walk, room-scale) | WASD |
| Turn | Right stick (snap 30°/45° or smooth) | Mouse |
| Pause | B / Y | Esc |

- **Heat:** each blaster overheats if you hold the trigger too long. Two guns let you alternate.
- **Orbs:** enemy shots are slow and glowing. Dodge them with your body or shoot them down for points.
- **Combo:** kills within 2.6 s of each other raise a multiplier up to x5. Taking damage resets it.
- **Power-ups:** health, rapid fire and a one-hit shield. Touch them or shoot them.
- **Titan:** every 5th wave. Its glowing core takes triple damage; it fires volleys and summons rushers.

## Enemies

| Enemy | Behaviour |
| --- | --- |
| Rusher | Small and fast, weaves towards you and explodes on contact |
| Shooter | Hovers at mid range, circles and lobs orbs |
| Walker | Heavy, walks to the edge of the deck and fires from there |
| Titan | Boss with a weak-point core, volleys and summons |

## Comfort and accessibility

All of these are in Settings and saved between visits:

- snap turn (30° or 45°) or smooth turn
- stick movement on or off (room-scale only)
- a vignette that narrows your view while you move with the stick
- seated mode, which raises your eye height
- separate music and effects volume

The HUD lives on your left wrist instead of being stuck to your face, and menus are panels in the world that you point at.

## Technical notes

- **One codebase, two rigs.** `DesktopRig` and `XRRig` expose the same interface (`blasters`, `enterPlayMode`, `touchPoints`, `rumble`…), so game code never checks which one is active. Entering or leaving VR mid-match pauses instead of resetting.
- **Hits are raycasts against invisible hitbox spheres**, not against skinned meshes, which keeps picking cheap on the Quest. The Titan's core is tested separately because it sits inside the body hitbox.
- **Everything that spawns is pooled:** enemies, orbs, particle bursts, tracers and score popups. Nothing is created during a fight.
- **Models are loaded once** into asset containers. Static props are GPU instances and get frozen; characters get cloned materials so they can flash on hit.
- **Spatial audio** uses raw Web Audio with HRTF panners, so off-screen spawns are audible from the right direction. Music crossfades between menu, combat and boss tracks.
- **Asset pipeline:** `npm run assets` takes the raw downloads in `assets-src/`, embeds and dedupes glTF textures, converts them to WebP at 512 px with glTF-Transform, and converts audio to MP3 (music is also kept as OGG).
- **Wave director** (`src/game/waves.js`) builds each wave's mix from the wave number. Enemies only come from the front for the first three waves, then from every gate.

```
src/
  main.js            boot, loading screen, rig switching, render loop
  config.js          every tuning number in one place
  core/assets.js     model loading, centring and instancing
  world/arena.js     outpost, sky, lighting
  player/            player state, desktop rig, XR rig
  weapons/blaster.js heat, recoil, firing
  combat/combat.js   player shots, enemy orbs, hit tests
  enemies/enemies.js enemy behaviours and pools
  game/              state machine, wave director, pickups
  fx/effects.js      particles, tracers, score popups
  ui/ui.js           world-space menus, wrist HUD, desktop HUD
  audio/audio.js     spatial sound and music
```

## Running it

```powershell
npm install
npm run dev
```

Open http://127.0.0.1:5173 and press **Play on desktop**.

### On a Quest, standalone

WebXR needs HTTPS. With the PC and headset on the same Wi-Fi:

```powershell
npm run dev:quest
```

```powershell
npm run quest:url
```

Open the printed `https://…:5173` address in the Quest browser, accept the self-signed certificate warning, and press **Enter VR**.

### On a Quest, through Link / Air Link

Start Quest Link, run `npm run dev`, open http://127.0.0.1:5173 in Chrome or Edge on the PC, and press **Enter VR**. If the button stays disabled, check that the Meta OpenXR runtime is active in the Meta Quest Link app.

### Production build

```powershell
npm run build
```

The `dist/` folder is a static site with relative paths, so it works at a domain root or in a subfolder. Every push to `master` deploys it to GitHub Pages through `.github/workflows/deploy.yml`.

## Credits

All third-party art, audio and fonts were downloaded from their authors; none were made for this project. Everything is CC0 except the Orbitron font (SIL Open Font License). The full list with links is in [CREDITS.md](CREDITS.md) and in the in-game Credits panel.

- 3D models, sound effects and particles: [Kenney](https://kenney.nl)
- Enemy and pickup models: [Quaternius](https://quaternius.com)
- Sky: [Poly Haven](https://polyhaven.com)
- Music: yd and ansimuz on [OpenGameArt](https://opengameart.org)
