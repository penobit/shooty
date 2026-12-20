package transport

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"shooty/server/internal/game"

	"github.com/gorilla/websocket"
)

type websocketVoiceSocket struct {
	conn  *websocket.Conn
	queue chan []byte
	done  chan struct{}
	once  sync.Once
}

func (s *websocketVoiceSocket) OfferVoice(frame []byte) {
	select {
	case s.queue <- frame:
		return
	default:
	}
	// Drop the oldest queued packet instead of letting playback lag grow.
	select {
	case <-s.queue:
	default:
	}
	select {
	case s.queue <- frame:
	default:
	}
}

func (s *websocketVoiceSocket) Close() {
	s.once.Do(func() {
		close(s.done)
		_ = s.conn.Close()
	})
}

func (s *websocketVoiceSocket) write() {
	defer s.Close()
	ping := time.NewTicker(20 * time.Second)
	defer ping.Stop()
	for {
		select {
		case <-s.done:
			return
		case frame := <-s.queue:
			_ = s.conn.SetWriteDeadline(time.Now().Add(time.Second))
			if s.conn.WriteMessage(websocket.BinaryMessage, frame) != nil {
				return
			}
		case <-ping.C:
			if s.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(time.Second)) != nil {
				return
			}
		}
	}
}

func newVoiceSocketHandler(rooms *game.GameRooms) http.Handler {
	// Gorilla's default origin check requires the page and socket to share a host.
	upgrader := websocket.Upgrader{}
	connections := make(chan struct{}, 512)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case connections <- struct{}{}:
			defer func() { <-connections }()
		default:
			roomError(w, 503, "voice socket limit reached")
			return
		}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		socket := &websocketVoiceSocket{conn: conn, queue: make(chan []byte, 8), done: make(chan struct{})}
		defer socket.Close()
		conn.SetReadLimit(2048)
		_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
		var auth struct{ Token string }
		kind, data, err := conn.ReadMessage()
		if err != nil || kind != websocket.TextMessage || json.Unmarshal(data, &auth) != nil ||
			len(auth.Token) != 48 || !rooms.AttachVoice(auth.Token, socket) {
			_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(1008, "Voice session unavailable"), time.Now().Add(time.Second))
			return
		}
		defer rooms.DetachVoice(auth.Token, socket)
		_ = conn.SetWriteDeadline(time.Now().Add(time.Second))
		if conn.WriteJSON(map[string]string{"type": "ready"}) != nil {
			return
		}
		_ = conn.SetReadDeadline(time.Now().Add(45 * time.Second))
		conn.SetPongHandler(func(string) error { return conn.SetReadDeadline(time.Now().Add(45 * time.Second)) })
		go socket.write()
		for {
			kind, data, err := conn.ReadMessage()
			if err != nil {
				return
			}
			switch kind {
			case websocket.BinaryMessage:
				rooms.RelayVoice(auth.Token, socket, data)
			case websocket.TextMessage:
				var state struct {
					Mode  string
					Muted []string
				}
				if json.Unmarshal(data, &state) == nil {
					rooms.SetVoice(auth.Token, socket, state.Mode, state.Muted)
				}
			}
		}
	})
}
