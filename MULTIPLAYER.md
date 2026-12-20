# Multiplayer networking

- Start the game with `bun run dev` or `bun start`. Development serves the page through Vite and proxies multiplayer endpoints to the Go server; production serves the build and multiplayer service directly from the compiled Go executable.
- The terminal prints `LAN multiplayer: http://<ip>:<port>` for each available network interface. Players on the same network open an appropriate address; all players must use the same game server. Online players can join using a room code.
- Both LAN and Online gameplay connect to the authoritative server over WebSocket. Development and the compiled executable both use the Go server. The server maintains rooms and runs match logic; the room owner controls actions such as starting a match, managing bots and returning to the lobby. If the owner leaves, ownership transfers to another player rather than moving the simulation to a browser.
- Public rooms appear in the server browser; private rooms require a code. Rooms are held in memory and disappear when the server restarts. Matches already in progress are not joinable until they return to the lobby.
- Quick Match searches public LAN rooms on the shared server first, then its Online rooms, regardless of the selected network mode. If no match is available, it creates a public room in the selected mode. This does not discover separate game servers on the network.
- For internet play, expose the game server URL and allow HTTP and WebSocket traffic through the server's firewall or reverse proxy. LAN players must be able to reach the server; allow inbound connections on its printed port (5173 by default). Development starts a Go listener for the Vite proxy; `LAN_PORT` selects its port. Go source changes restart the development server automatically.
- Voice is relayed by the same server on a separate `/net/voice` WebSocket. Allow WebSocket upgrades for both `/net/game` and `/net/voice` on your reverse proxy. Voice uses 20 ms mono Opus packets at a target bitrate of 24 kbps. Use HTTPS for microphone access, including on LAN; browsers generally also allow it on `localhost`. Click or press a key in the game to enable playback. The mic starts muted; press **K** to cycle Team, All, and Mute. In Free For All, use All to speak to the room.

## Lobby and match flow

- Players choose a loadout and ready up in the lobby. The server validates loadouts; changes during a match take effect on the next spawn.
- A match can start with at least two players in free-for-all, or at least two players with someone on each team in team modes. Once the other players are ready, the owner can start the match.
- The owner can add and remove bots in the lobby. Bots occupy slots, are automatically ready, and are simulated by the server. Their navigation and combat are basic; they do not plant, defuse or revive in bomb mode.
- After a match, ready flags reset. The current owner can return everyone to the lobby for another match.
