# Shooty

Shooty is a browser-based, 3D first-person shooter built with Three.js and TypeScript. Fight waves of AI enemies in solo play or host/join a team deathmatch with other players on your local network. The game runs in a modern desktop browser and uses pointer lock for mouse aiming.

## Features

- **Solo arena combat:** Take on a changing group of six to ten AI enemies, earn score, and try to survive. A run ends when your health reaches zero; start another run from the menu.
- **LAN multiplayer:** Host or discover rooms on the same local network. Matches use two teams, configurable score limits, player scoreboards, kill feed, headshot indicators, and in-game pings. The host chooses the map and match settings.
- **Six arenas:** Downtown, Foundry, Courtyard, Bunker, Jungle, and Sirocco, each with its own layout, cover, and visual theme. Sirocco is a sunlit desert town with a long open lane, a middle doorway, a roofed tunnel, and two raised courtyards; its two halves are identical (rotated), so neither team has the better side. Your selected map is remembered in the browser.
- **Weapon selection and handling:** Choose from a broad catalog of pistols, shotguns, SMGs, rifles, sniper rifles, and machine guns. Weapons have distinct damage, magazine size, firing rate, spread, reload, and handling characteristics. Switch weapons, reload, aim down sights, and inspect your weapon.
- **Kits and loadouts:** Choose a kit and use the opening buy period to select an eligible weapon. In multiplayer, every respawn opens a shorter 10-second buy window. Weapons can also be picked up or dropped during play.
- **Grenades:** Every life starts with one HE grenade, two flashbangs, and one smoke grenade, thrown instantly with `5`, `6`, and `7`. Grenades bounce off walls and floors. HE grenades deal blast damage that falls off with distance and is blocked by walls; flashbangs white out anyone with a view of the blast (worst when facing it); smoke grenades leave a cloud that blocks vision, including AI enemies' line of sight.
- **Movement and combat options:** Sprint, jump, crouch, slide, and go prone. Use armor plates to add protection. Some weapons support scoped aiming.
- **First- and third-person cameras:** Switch between first person and an over-the-shoulder third-person view with `Z`. Third-person aiming tucks the camera in behind the weapon shoulder, with full body walk, aim, crouch, prone, slide, knife, and firing poses.
- **Combat feedback and interface:** Health and armor HUD, ammo display, minimap, weapon pickup prompts, hit effects, death camera, and optional FPS counter.
- **3D presentation and audio:** Three.js-rendered maps, procedural weapon and character models, lighting, spatial sound effects, and footsteps.

## Getting started

### Requirements

- [Bun](https://bun.sh/)
- A modern desktop browser with WebGL support

### Install and run

```sh
bun install
bun run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`). Click **Start** to enter a match. The browser will capture the mouse; press **Esc** to release it and return to the menu.

### Production build

```sh
bun run build
bun start
```

The production files are generated in `dist/`. `bun start` serves that build and multiplayer signalling directly with Bun.

## Controls

| Input                     | Action                                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| `W` `A` `S` `D`           | Move                                                                                      |
| Mouse                     | Look / aim                                                                                |
| Left mouse button         | Fire or use melee weapon                                                                  |
| Right mouse button (hold) | Aim down sights; scope support depends on weapon                                          |
| `Shift`                   | Sprint                                                                                    |
| `Space`                   | Jump                                                                                      |
| `C`                       | Crouch / slide                                                                            |
| `Ctrl`                    | Go prone                                                                                  |
| `1`                       | Equip primary weapon                                                                      |
| `2`                       | Equip sidearm                                                                             |
| `3`                       | Equip knife                                                                               |
| `Q`                       | Cycle to another weapon                                                                   |
| `R`                       | Reload; restart a solo run after defeat                                                   |
| `4`                       | Use armor                                                                                 |
| `5` / `6` / `7`           | Throw an HE grenade / flashbang / smoke grenade                                           |
| `B`                       | Open the weapon buy menu during the buy period (match start and each multiplayer respawn) |
| `F`                       | Pick up or interact with a nearby dropped weapon                                          |
| `G`                       | Drop your current firearm                                                                 |
| `E`                       | Inspect your current weapon                                                               |
| `H`                       | Switch weapon hand                                                                        |
| `Z`                       | Switch between first and third person (free camera rooms/solo)                            |
| Middle mouse button       | Ping the location at the crosshair (multiplayer)                                          |
| `Tab`                     | Show/hide the multiplayer scoreboard                                                      |
| `Esc`                     | Release pointer lock and open the menu                                                    |

## Multiplayer

The host starts the game with `bun run dev` or `bun start`. On startup, the terminal prints a `LAN multiplayer: http://<ip>:<port>` address for each available network interface. Share the appropriate address with players on the same LAN or Wi-Fi. In the multiplayer menu, host a room or join a listed room/code. When creating a room, the host chooses the camera mode: **free** (players switch with `Z`), **third person**, or **first person**.

Both LAN and Online modes use PeerJS signalling on the same Bun server as the game; neither mode contacts public PeerJS, STUN, or TURN services. Match state is exchanged over direct WebRTC data channels. Every player must open the same game server URL, and Online players join with a room code. To share the game across the internet, make the `bun start` URL reachable to players. Signalling alone cannot make peers behind restrictive NATs connect: no TURN relay is included, so direct WebRTC connections may fail across networks. Room listings live in memory and disappear when the server restarts. For setup details and troubleshooting, see [MULTIPLAYER.md](MULTIPLAYER.md).

## Development

```sh
bun lint          # lint and TypeScript checks
bun format        # format source files
bun run test      # run the Vitest suite
bun run build     # create a production build
```

The project uses strict TypeScript. UI is built with Web Components, and Vitest tests live alongside the modules they cover.

## Project structure

| Path           | Purpose                                                                      |
| -------------- | ---------------------------------------------------------------------------- |
| `js/main.ts`   | Application entry point                                                      |
| `js/core/`     | Three.js scene, lighting, and raycasting                                     |
| `js/entities/` | Player, enemies, pickups, and combat effects                                 |
| `js/systems/`  | Input, game loop, combat, AI, movement, armor, and match flow                |
| `js/weapons/`  | Weapon catalog, kits, inventory, and weapon behavior data                    |
| `js/models/`   | Weapon, character, armor, and view models                                    |
| `js/maps/`     | Arena definitions and map selection                                          |
| `js/world/`    | Map construction, collision, and spawn logic                                 |
| `js/net/`      | Multiplayer protocol, host/client sessions, and transport                    |
| `js/ui/`       | HUD, menus, map picker, multiplayer UI, and Web Components                   |
| `js/audio/`    | Sound effects and spatial audio                                              |
| `server/`      | LAN room directory and PeerJS signalling for both multiplayer modes          |
| `assets/`      | Styles, textures, audio, and model assets; see the READMEs in this directory |

## Technology

- [Three.js](https://threejs.org/) 0.160
- TypeScript
- [Vite](https://vite.dev/)
- [PeerJS](https://peerjs.com/) and WebRTC for multiplayer
- Bun and Vitest
