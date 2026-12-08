# Multiplayer networking

- The host runs `bun run dev` (or `bun start`) on their machine. Development uses Vite for the game page and proxies `/net` and `/lan` to the Bun server. `bun start` serves the built page and multiplayer endpoints directly from Bun.
- On startup the server prints one `LAN multiplayer: http://<ip>:<port>` line per non-internal IPv4 interface. Players on the same network open one of those URLs.
- Browsers cannot scan the network, so discovery goes through the server: `GET /lan/rooms` lists rooms, and the host refreshes its entry with `PUT /lan/rooms/:code` every 3s. Entries expire 8s after the last heartbeat.
- Signalling for both modes is PeerJS at `/net/peerjs` (peer discovery at `/net/peerjs/peers`). LAN room discovery remains at `/lan/rooms`. Match traffic runs over WebRTC data channels, with the host as the hub of a star topology.
- Online mode uses this same signalling endpoint on the game server. All players must open the same server URL; the room code identifies the host on that server. The game does not contact the public PeerJS server or any third-party STUN/TURN service.
- For internet play, expose the `bun start` URL to players and allow inbound HTTP/WebSocket traffic on its port. The WebRTC data channels also need a direct path between players and the room host; exposing the web port alone does not guarantee that path across NATs.
- On a LAN, every player must be able to reach the host machine's URL and connect to other players without client isolation.
- The host's OS firewall must allow inbound connections on the printed port (5173 by default). Development also starts a Bun listener on an available port for the Vite proxy; set `LAN_PORT` to choose that port.
- No STUN/TURN servers are configured (`iceServers: []`), so WebRTC works only where peers can connect directly. Behind strict NAT, or across VPNs, it may fail in either mode.
- Room listings are in memory only and are lost when the server restarts.
