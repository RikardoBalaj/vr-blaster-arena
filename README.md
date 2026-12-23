# VR Blaster Arena

A WebXR wave-survival shooter for Meta Quest that also runs in any desktop browser. Robots pour through the gates of a desert outpost. You dual-wield blasters, lean out of the way of plasma orbs, swat them back with your hands, slow time when it gets too much, and shoot an upgrade card after every wave. A Titan leads every fifth one.

Built with Babylon.js 8 and plain JavaScript. No game engine editor, no paid assets.

**Play it:** https://rikardobalaj.github.io/vr-blaster-arena/ (open the same link in the Meta Quest browser for VR)

| ![VR view with both blasters](docs/vr.jpg) | ![Combat](docs/shoot.jpg) |
| --- | --- |
| In the headset (emulated Quest 3) | Combat |
| ![Titan](docs/boss.jpg) | ![Upgrade cards](docs/upgrade.jpg) |
| The Titan and its sweep beam | Upgrade cards: shoot the one you want |

## How to play

| | VR (Quest) | Desktop |
| --- | --- | --- |
| Fire | Triggers, hold for auto | Left mouse button, hold for auto |
| Focus (slow motion) | Hold either grip | Shift or right mouse button |
| Parry an orb | Swat it with your hand | F |
| Duck | Duck | C or Space |
| Move | Left stick (or walk, room-scale) | WASD |
| Turn | Right stick (snap 30°/45° or smooth) | Mouse |
| Pause | B / Y | Esc |

- **Focus** slows the fight but not you. Kills, close dodges and parries refill it.
- **Heat:** each blaster overheats if you hold the trigger too long. Two guns let you alternate.
- **Orbs** are slow and bright so you can read them. Dodge, shoot or parry; a parried orb homes in on the nearest robot.
- **Upgrades:** twelve of them, most stack. Piercing shots, chain lightning, exploding kills and extra barrels combine into very different builds.
- **Combo:** kills within 2.6 s of each other raise a multiplier up to x5. Taking damage resets it.
- **Power-ups:** health, rapid fire and a one-hit shield. Touch them or shoot them.
- Three difficulty levels, a rank for each run and a local top five.

## Enemies

| Enemy | From wave | Behaviour |
| --- | --- | --- |
| Rusher | 1 | Small flyer that weaves towards you and explodes on contact |
| Gunship | 2 | Circles at mid range and lobs orbs |
| Stalker | 3 | Runs to the deck edge, crouches, then leaps at where you are standing |
| Sniper | 4 | Tracks you with a laser that locks before it fires. Move after the lock |
| Walker | 6 | Armoured, marches in and fires three-orb bursts |
| Titan | 5, 10, 15… | Three phases: orb fans, summoned rushers, and a sweeping beam you have to duck under. Its core takes triple damage |

Gold elites start showing up at wave 6: tougher, larger, worth double, and they always drop a power-up.

## Comfort and accessibility

All of these are in Settings and saved between visits:

- snap turn (30° or 45°) or smooth turn
- stick movement on or off (room-scale only)
- a vignette that narrows your view while you move with the stick
- seated mode, which raises your eye height
- aim assist, on or off
- separate music and effects volume

The HUD lives on your left wrist instead of being stuck to your face, and menus are panels in the world that you point at.

## Technical notes

- **One codebase, two rigs.** `DesktopRig` and `XRRig` expose the same interface (`blasters`, `enterPlayMode`, `touchPoints`, `rumble`…), so game code never checks which one is active. Entering or leaving VR mid-match pauses instead of resetting.
- **Two clocks.** Your head, hands, guns and menus run on real time; enemies, orbs and effects run on simulation time. Slow motion and hit-stop only bend the second one, because a view that lags behind your head makes people sick.
- **Hits are maths, not mesh picking.** Targets are spheres tested analytically, and a shot builds one sorted hit list, which makes piercing and aim assist simple.
- **About 12 draw calls for the empty arena and 41 with ten robots.** Static scenery is merged into vertex-coloured meshes at load. Glows, orbs, beams, rings, shadows and portals are GPU instances, one draw call per kind. (Mono view; VR draws each eye.)
- **Everything that spawns is pooled,** and one of each is drawn behind the landing page so shaders don't compile mid-fight.
- **Rules are pure functions** (`src/game/rules.js`, `upgrades.js`) covered by `npm test`, which has to pass before a deploy.
- **Attacks run on timers, not animation events,** so attacks behave the same in slow motion and in fast-forwarded automated runs.
- **Spatial audio** uses raw Web Audio with HRTF panners, so off-screen spawns are audible from the right direction. Music crossfades between menu, combat and boss tracks.
- **Asset pipeline:** `npm run assets` takes the raw downloads in `assets-src/`, bakes flat materials into vertex colours, shrinks textures to WebP with glTF-Transform, grades the sky, and converts audio to MP3 (music is also kept as OGG).
- **Wave director** (`src/game/waves.js`) builds each wave's mix from the wave number. Enemies only come from the front for the first three waves, then from every gate.

```
src/
  main.js            boot, loading screen, rig switching, main loop
  config.js          every tuning number in one place
  core/              model loading, real/sim clock
  world/             outpost, gates, scenery merging
  player/            player state, desktop rig, XR rig
  weapons/blaster.js heat, recoil, firing
  combat/combat.js   shots, orbs, parries, damage
  enemies/enemies.js enemy behaviours and pools
  game/              state machine, waves, upgrades, Focus, pickups, rules
  fx/                particles, instanced sprites and beams
  ui/                world-space menus, wrist HUD, desktop HUD
  audio/audio.js     spatial sound and music
test/                rules, waves and sound table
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

All third-party art, audio and fonts were downloaded from their authors; none were made for this project. Everything is CC0 except the Orbitron font (SIL Open Font License) and most of the upgrade icons (CC BY 3.0). The full list with links is in [CREDITS.md](CREDITS.md) and in the in-game Credits panel.

- 3D models, sound effects and particles: [Kenney](https://kenney.nl)
- Robots, guns, pickups and planets: [Quaternius](https://quaternius.com)
- Sky and ground: [Poly Haven](https://polyhaven.com)
- Upgrade icons: Lorc, Willdabeast, sbed, Skoll and Zeromancer on [game-icons.net](https://game-icons.net)
- Music: yd and ansimuz on [OpenGameArt](https://opengameart.org)
