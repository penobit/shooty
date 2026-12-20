# Shooty

Shooty is a browser-based, 3D first-person shooter built with Three.js and TypeScript. Fight waves of AI enemies in solo play or host/join a team deathmatch with other players on your local network. The game runs in a modern desktop browser and uses pointer lock for mouse aiming.

## Features

- **Solo arena combat:** Take on a changing group of six to ten AI enemies, earn score, and try to survive. A run ends when your health reaches zero; start another run from the menu.
- **LAN multiplayer:** Host or discover rooms on the same local network. Matches use two teams, configurable score limits, player scoreboards, kill feed, headshot indicators, and in-game pings. The host chooses the map and match settings.
- **Five arenas:** Downtown, Foundry, Courtyard, Bunker, and Jungle, each with its own layout, cover, and visual theme. Your selected map is remembered in the browser.
- **Weapon selection and handling:** Choose from a broad catalog of pistols, shotguns, SMGs, rifles, sniper rifles, and machine guns. Weapons have distinct damage, magazine size, firing rate, spread, reload, and handling characteristics. Switch weapons, reload, aim down sights, and inspect your weapon.
- **Kits and loadouts:** Choose a kit and use the opening buy period to select an eligible weapon. Weapons can also be picked up or dropped during play.
- **Movement and combat options:** Sprint, jump, crouch, slide, and go prone. Use armor plates to add protection. Some weapons support scoped aiming.
- **First- and third-person cameras:** Switch between first person and an over-the-shoulder third-person view with `Z`. Third-person aiming tucks the camera in behind the weapon shoulder, with full body walk, aim, crouch, prone, slide, knife, and firing poses.
- **Combat feedback and interface:** Health and armor HUD, ammo display, minimap, weapon pickup prompts, hit effects, death camera, and optional FPS counter.
- **3D presentation and audio:** Three.js-rendered maps, procedural weapon and character models, lighting, spatial sound effects, and footsteps.

## Getting started

### Requirements

- [Bun](https://bun.sh/)
- [Go](https://go.dev/) 1.22 or later (for the multiplayer server)
- A modern desktop browser with WebGL support

### Install and run

```sh
bun install
bun run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`). Click **Start** to enter a match. The browser will capture the mouse; press **Esc** to release it and return to the menu.

Development builds and starts the Go multiplayer server automatically. Vite proxies `/lan` and `/net` to it. Changes to Go sources rebuild and restart the server automatically on the same port while `bun run dev` runs; a failed build keeps the running server. Set `LAN_PORT` to choose the Go server port, or leave it unset to use an available port.

### Production build

```sh
bun start
```

`bun start` builds the frontend, compiles the Go multiplayer server with the production assets embedded, and runs the resulting `dist/shooty` executable.

To package the game and multiplayer server into a single executable for the current platform without starting it:

```sh
bun run compile
./dist/shooty
```

The executable embeds the production assets and does not require Bun, Go, or `dist/` at runtime. Use `./dist/shooty --port 1234` or set `PORT` to change the default port (5173); the flag takes precedence. On Windows, the native build is named `dist/shooty.exe`.

To cross-compile a Windows x64 executable from another platform:

```sh
bun run compile:windows
```

This produces `dist/shooty.exe`. Run it on Windows with `shooty.exe --port 1234`.

## Controls

| Input                     | Action                                                         |
| ------------------------- | -------------------------------------------------------------- |
| `W` `A` `S` `D`           | Move                                                           |
| Mouse                     | Look / aim                                                     |
| Left mouse button         | Fire or use melee weapon                                       |
| Right mouse button (hold) | Aim down sights; scope support depends on weapon               |
| `Shift`                   | Sprint                                                         |
| `Space`                   | Jump                                                           |
| `C`                       | Crouch / slide                                                 |
| `Ctrl`                    | Go prone                                                       |
| `1`                       | Equip primary weapon                                           |
| `2`                       | Equip sidearm                                                  |
| `3`                       | Equip knife                                                    |
| `Q`                       | Cycle to another weapon                                        |
| `R`                       | Reload; restart a solo run after defeat                        |
| `4`                       | Use armor                                                      |
| `B`                       | Open the weapon buy menu during the buy period                 |
| `F`                       | Pick up or interact with a nearby dropped weapon               |
| `G`                       | Drop your current firearm                                      |
| `V`                       | Execute a nearby enemy from behind                             |
| `E`                       | Inspect your current weapon                                    |
| `H`                       | Switch weapon hand                                             |
| `Z`                       | Switch between first and third person (free camera rooms/solo) |
| Middle mouse button       | Ping the location at the crosshair (multiplayer)               |
| `Tab`                     | Show/hide the multiplayer scoreboard                           |
| `Esc`                     | Release pointer lock and open the menu                         |

Choose your execution in **Settings → Controls**.

## Multiplayer

The host starts the game with `bun run dev` or `bun start`. On startup, the terminal prints a `LAN multiplayer: http://<ip>:<port>` address for each available network interface. Share the appropriate address with players on the same LAN or Wi-Fi. In the multiplayer menu, host a room or join a listed room/code. When creating a room, the host chooses the camera mode: **free** (players switch with `Z`), **third person**, or **first person**.

Both LAN and Online gameplay use WebSocket connections to the authoritative Go server. Every player must open the same game server URL, and Online players join with a room code. To share the game across the internet, make the `bun start` URL reachable to players. PeerJS signalling remains for direct WebRTC voice only; no public PeerJS, STUN, or TURN services are configured, so voice may fail behind restrictive NATs even when gameplay works. If the room owner leaves, ownership transfers to another player while the server continues the match. Rooms live in memory and disappear when the server restarts. For setup details and troubleshooting, see [MULTIPLAYER.md](MULTIPLAYER.md).

## Development

Run `bun run dev` for Vite's development server. CSS changes update without a page
reload, and edits to `js/systems/update.ts` hot-swap the game update coordinator while
the existing game keeps running. Other TypeScript changes still reload the page: many
modules own state, event listeners, or custom elements that cannot safely be replaced yet.
Changes to test files do not trigger a browser update.

```sh
bun lint          # lint and TypeScript checks
bun format        # format source files
bun run test      # run the Vitest suite
bun run build     # create a production build
```

The project uses strict TypeScript. UI is built with Web Components, and Vitest tests live alongside the modules they cover.

## Project structure

| Path                         | Purpose                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------- |
| `js/main.ts`                 | Application entry point                                                       |
| `js/core/`                   | Three.js scene, lighting, and raycasting                                      |
| `js/entities/`               | Player, enemies, pickups, and combat effects                                  |
| `js/systems/`                | Input, game loop, combat, AI, movement, armor, and match flow                 |
| `js/weapons/`                | Weapon catalog, kits, inventory, and weapon behavior data                     |
| `js/models/`                 | Weapon, character, armor, and view models                                     |
| `js/maps/`                   | Arena definitions and map selection                                           |
| `js/world/`                  | Map construction, collision, and spawn logic                                  |
| `js/net/`                    | Multiplayer protocol, host/client sessions, and transport                     |
| `js/ui/`                     | HUD, menus, map picker, multiplayer UI, and Web Components                    |
| `js/audio/`                  | Sound effects and spatial audio                                               |
| `server/`                    | Go multiplayer server (`main.go`), development launcher, and voice signalling |
| `server/internal/maps/`      | Map definitions, geometry, and spawn data for the Go server                   |
| `server/internal/game/`      | Room, match, round, combat, and weapon simulation                             |
| `server/internal/transport/` | HTTP, WebSocket, peer signalling, and static asset serving                    |
| `assets/`                    | Styles, textures, audio, and model assets; see the READMEs in this directory  |

## Technology

- [Three.js](https://threejs.org/) 0.160
- TypeScript
- [Vite](https://vite.dev/)
- WebSockets for authoritative gameplay; [PeerJS](https://peerjs.com/) and WebRTC for voice
- Bun and Vitest
