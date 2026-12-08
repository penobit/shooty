# LAN multiplayer

- The host runs `bun run dev` (or `bun start`) on their machine. Development uses Vite for the game page and proxies `/lan` to the Bun LAN server. `bun start` serves the built page and LAN endpoints directly from Bun.
- On startup the server prints one `LAN multiplayer: http://<ip>:<port>` line per non-internal IPv4 interface. Players on the same network open one of those URLs.
- Browsers cannot scan the network, so discovery goes through the server: `GET /lan/rooms` lists rooms, and the host refreshes its entry with `PUT /lan/rooms/:code` every 3s. Entries expire 8s after the last heartbeat.
- Signalling is PeerJS at `/lan/peerjs` (discovery at `/lan/peerjs/peers`). Match traffic runs over WebRTC data channels, with the host as the hub of a star topology.
- Limits: every player must be able to reach the host machine's URL, so this only works on one LAN or Wi-Fi with no client isolation.
- The host's OS firewall must allow inbound connections on the printed port (5173 by default). Development also starts a Bun listener on an available port for the Vite proxy; set `LAN_PORT` to choose that port.
- No STUN/TURN servers are configured (`iceServers: []`), so WebRTC works only where peers can connect directly. Behind strict NAT, or across VPNs, it may fail.
- Room listings are in memory only and are lost when the server restarts.
