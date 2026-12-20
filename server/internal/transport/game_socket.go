package transport

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"shooty/server/internal/game"

	"github.com/gorilla/websocket"
)

type websocketGameSocket struct {
	conn *websocket.Conn
	mu   sync.Mutex
}

func (s *websocketGameSocket) Send(v any) {
	s.mu.Lock()
	defer s.mu.Unlock()
	_ = s.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	if s.conn.WriteJSON(v) != nil {
		_ = s.conn.Close()
	}
}

func (s *websocketGameSocket) Close() { _ = s.conn.Close() }

type gameSocketHandler struct {
	rooms       *game.GameRooms
	upgrader    websocket.Upgrader
	mu          sync.Mutex
	connections int
}

func newGameSocketHandler(rooms *game.GameRooms) *gameSocketHandler {
	return &gameSocketHandler{rooms: rooms, upgrader: websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}}
}

func (h *gameSocketHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h.mu.Lock()
	if h.connections >= 256 {
		h.mu.Unlock()
		roomError(w, 503, "game socket limit reached")
		return
	}
	h.connections++
	h.mu.Unlock()
	defer func() { h.mu.Lock(); h.connections--; h.mu.Unlock() }()
	conn, err := h.upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	socket := &websocketGameSocket{conn: conn}
	defer socket.Close()
	defer h.rooms.Close(socket)
	conn.SetReadLimit(64 * 1024)
	for {
		kind, data, err := conn.ReadMessage()
		if err != nil {
			return
		}
		if kind != websocket.TextMessage {
			game.GameError(socket, "Invalid message")
			continue
		}
		var probe struct {
			Type string `json:"type"`
			ID   uint64 `json:"id"`
		}
		if json.Unmarshal(data, &probe) == nil && probe.Type == "latencyProbe" {
			socket.Send(map[string]any{"type": "latencyReply", "id": probe.ID})
			continue
		}
		h.rooms.Message(socket, data)
	}
}
