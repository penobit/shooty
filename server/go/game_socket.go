package main

import (
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type websocketGameSocket struct {
	conn *websocket.Conn
	mu   sync.Mutex
}

func (s *websocketGameSocket) send(v any) {
	s.mu.Lock()
	defer s.mu.Unlock()
	_ = s.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	if s.conn.WriteJSON(v) != nil {
		_ = s.conn.Close()
	}
}

func (s *websocketGameSocket) close() { _ = s.conn.Close() }

type gameSocketHandler struct {
	rooms       *gameRooms
	upgrader    websocket.Upgrader
	mu          sync.Mutex
	connections int
}

func newGameSocketHandler(rooms *gameRooms) *gameSocketHandler {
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
	defer socket.close()
	defer h.rooms.close(socket)
	conn.SetReadLimit(64 * 1024)
	for {
		kind, data, err := conn.ReadMessage()
		if err != nil {
			return
		}
		if kind != websocket.TextMessage {
			gameError(socket, "Invalid message")
			continue
		}
		h.rooms.message(socket, data)
	}
}
