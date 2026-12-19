# Multiplayer networking

- The host runs `bun run dev` (or `bun start`) on their machine. Development uses Vite for the game page and proxies `/net` and `/lan` to the Bun server. `bun start` serves the built page and multiplayer endpoints directly from Bun.
- On startup the server prints one `LAN multiplayer: http://<ip>:<port>` line per non-internal IPv4 interface. Players on the same network open one of those URLs.
- Signalling for both modes is PeerJS at `/net/peerjs` (peer discovery at `/net/peerjs/peers`). Match traffic runs over WebRTC data channels, with the host as the hub of a star topology.
- Online mode uses this same signalling endpoint on the game server. All players must open the same server URL; the room code identifies the host on that server. The game does not contact the public PeerJS server or any third-party STUN/TURN service.
- For internet play, expose the `bun start` URL to players and allow inbound HTTP/WebSocket traffic on its port. The WebRTC data channels also need a direct path between players and the room host; exposing the web port alone does not guarantee that path across NATs.
- On a LAN, every player must be able to reach the host machine's URL and connect to other players without client isolation.
- The host's OS firewall must allow inbound connections on the printed port (5173 by default). Development also starts a Bun listener on an available port for the Vite proxy; set `LAN_PORT` to choose that port.
- No STUN/TURN servers are configured (`iceServers: []`), so WebRTC works only where peers can connect directly. Behind strict NAT, or across VPNs, it may fail in either mode.

## Room directory (server browser and quick match)

- Rooms are `public` (default) or `private` (`RoomConfig.visibility`). Private rooms are never listed; players join them by code only.
- Browsers cannot scan the network, so discovery goes through the server. One in-memory registry holds public rooms of both modes, tagged with `net: 'lan' | 'internet'`:
  - `GET /lan/rooms?net=lan|internet` lists public rooms of that network (`net` defaults to `lan`; any other value is a 400).
  - `PUT /lan/rooms/:code` registers or refreshes a listing. The host sends it every 3s and on every lobby change. The body is a `RoomListing` with `net` and `visibility: 'public'`; a `private` listing or unknown `net` is rejected with 400. Bodies over 2 KB are rejected with 413.
  - `DELETE /lan/rooms/:code` removes the listing when the host leaves.
  - Entries expire 8s after the last heartbeat. Listings are lost when the server restarts.
- `listRooms(mode)` returns the public rooms for `mode`, for both LAN and internet.
- Quick match (`findMatch` in `js/net/matchmaking.ts`) polls `listRooms` every 1.5s. Candidates are public rooms that are not full, are in the `lobby` (preferred) or `playing` phase, and match the preferred mode (unless the mode is `any`). Fuller rooms are tried first. A failed join moves on to the next candidate. After 8s with no joinable room, it creates a public room from the fallback config so others can find it. `cancel()` stops the search and rejects with `Error('cancelled')`. A session that connects after the cancel is left immediately.
- Hosts currently reject joins once the match has started, so a `playing` room only becomes joinable after it returns to the lobby.

## Lobby: loadouts and ready-up

- There is no buy menu. Each player picks a loadout (kit, primary, secondary; see `js/weapons/loadout.ts`) before the match. `Session.setLoadout` sends it to the host as `{t:'loadout'}`, and it shows in `PlayerInfo.loadout`. The host ignores loadouts that fail `isValidLoadout`.
- The host also accepts `{t:'loadout'}` during a match. A new loadout takes effect at the player's next spawn, never mid-life.
- At every spawn the host builds the player's inventory from `loadoutWeapons(loadout)`, and `respawn.loadout` carries those slots. If a player has not sent a loadout, the first pose of a life (`WeaponPose.loadout`) decides it. The host repairs an invalid pose loadout with `normalizeLoadout`, so an unknown kit becomes `DEFAULT_LOADOUT`.
- `Session.setReady` toggles `PlayerInfo.ready`, which can only change in the lobby. A lobby can start (`canStartLobby`) with at least 2 players in FFA, or in team modes with at least 2 players and someone on each team.
- When a lobby can start and every player is ready, the host starts a 10s countdown (`LOBBY_COUNTDOWN_MS`). It broadcasts `LobbyState.countdownMs` (ms left at send time) once per second. If anyone un-readies, joins or leaves so the conditions no longer hold, the countdown is cancelled (`countdownMs: null`). When it expires, the match starts. The host can also force-start at any time; the UI should enable START MATCH only while `canStartLobby` holds.
- When a match ends, every player's ready flag resets. The host can call `Session.returnToLobby()` (optional, host only) to return everyone to the lobby with scores reset for the next match.
- The host can add or remove bots from the lobby. Bots take room slots, are automatically ready, and are simulated by the host; their poses, shots, damage, scores and respawns use the normal multiplayer messages. In team modes the host chooses a team; free-for-all bots fight everyone. Their navigation and combat are deliberately basic, and they do not plant, defuse or revive in bomb mode.
