# Credits

Every model, texture, sound, music track and font in this game was made by the people below and downloaded from their official pages. Nothing in `assets-src/` was made for this project. Raw downloads live in `assets-src/`; `npm run assets` converts them into `public/assets/`.

| Asset | Used for | Author | Source | License |
|---|---|---|---|---|
| Blaster Kit 2.1 (crates) | Deck props | Kenney | https://kenney.nl/assets/blaster-kit | CC0 1.0 |
| Space Kit (platforms, hangars, rocket, turret, dishes, rocks, ships, gate) | Arena and backdrop | Kenney | https://kenney.nl/assets/space-kit | CC0 1.0 |
| Space Station Kit (floors, containers, consoles, hologram table) | Player deck props | Kenney | https://kenney.nl/assets/space-station-kit | CC0 1.0 |
| Sci-Fi Sounds | Lasers, explosions, shield, spawn, engine hum | Kenney | https://kenney.nl/assets/sci-fi-sounds | CC0 1.0 |
| Impact Sounds | Hits, damage, footsteps | Kenney | https://kenney.nl/assets/impact-sounds | CC0 1.0 |
| Interface Sounds | UI clicks, pickups, wave cues | Kenney | https://kenney.nl/assets/interface-sounds | CC0 1.0 |
| Particle Pack | Muzzle flash, sparks, smoke, glows, rings, gate vortex, damage arcs | Kenney | https://kenney.nl/assets/particle-pack | CC0 1.0 |
| Ultimate Space Kit (pickups, planets) | Pickups, sky planets | Quaternius | https://quaternius.com/packs/ultimatespacekit.html (mirror: https://poly.pizza/bundle/Ultimate-Space-Kit-YWh743lqGX) | CC0 1.0 |
| Robot enemies (flying, flying with gun, legs, legs with gun, large, large with gun) | All enemies and the Titan | Quaternius | https://poly.pizza/m/lF3jeRJwiH, https://poly.pizza/m/UDTM6X1y9a, https://poly.pizza/m/1gNo5ezvmr, https://poly.pizza/m/lFZfDh2hzP, https://poly.pizza/m/mPDR0L5uKx, https://poly.pizza/m/mWojM4i2IH | CC0 1.0 |
| Sci-fi pistols | Player blasters | Quaternius | https://poly.pizza/m/TuHM3CURcC, https://poly.pizza/m/U0Q1BrKL1y | CC0 1.0 |
| Qwantani Night (Pure Sky) HDRI | Sky and image-based lighting | Greg Zaal, Jarod Guest | https://polyhaven.com/a/qwantani_night_puresky | CC0 1.0 |
| Mud Cracked Dry Riverbed 002 | Desert ground | Dario Barresi, Dimitrios Savva | https://polyhaven.com/a/mud_cracked_dry_riverbed_002 | CC0 1.0 |
| Icons: bolter-gun, overdrive, snowflake-2, double-shot, crosshair-arrow, mine-explosion, stopwatch | Upgrade cards | Lorc | https://game-icons.net | CC BY 3.0 |
| Icon: chain-lightning | Upgrade cards | Willdabeast | https://game-icons.net | CC BY 3.0 |
| Icons: health-increase, shield | Upgrade cards | sbed | https://game-icons.net | CC BY 3.0 |
| Icon: bullseye | Upgrade cards | Skoll | https://game-icons.net | CC BY 3.0 |
| Icon: heart-plus | Upgrade cards | Zeromancer | https://game-icons.net | CC0 1.0 |
| "Background space track" (MyVeryOwnDeadShip) | Menu music | yd | https://opengameart.org/content/background-space-track | CC0 1.0 |
| "Cyber Runner Music" | Combat music | ansimuz | https://opengameart.org/content/cyber-runner-music | CC0 1.0 |
| "Boss Fight 2" | Boss music | ansimuz | https://opengameart.org/content/boss-fight-2 | CC0 1.0 |
| Orbitron | UI font | The Orbitron Project Authors (Matt McInerney) | https://github.com/google/fonts/tree/main/ofl/orbitron | SIL OFL 1.1 (see `assets-src/licenses/Orbitron-OFL.txt`) |

## Changes made to the originals

The asset script (`scripts/build-assets.mjs`) recolours the robots and scenery, regrades the sky towards violet, compresses models and sounds, and turns the icons from black SVGs into white PNGs. The CC BY 3.0 licence text is at https://creativecommons.org/licenses/by/3.0/, and the game-icons.net licence file is in `assets-src/licenses/game-icons-license.txt`.

Controller profiles for VR are loaded at runtime from the WebXR Input Profiles repository (https://github.com/immersive-web/webxr-input-profiles, MIT) by Babylon.js.

Engine: Babylon.js (Apache 2.0).

The CC BY icons require attribution. The CC0 assets don't; they're credited here anyway because the authors earned it.
