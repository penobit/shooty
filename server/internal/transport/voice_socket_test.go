package transport

import (
	"bytes"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"shooty/server/internal/game"

	"github.com/gorilla/websocket"
)

func TestVoiceWebSocket(t *testing.T) {
	server := httptest.NewServer(NewServerHandler(fstest.MapFS{}, game.NewGameRooms()))
	defer server.Close()
	connect := func(path string) *websocket.Conn {
		t.Helper()
		conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+path, nil)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { conn.Close() })
		_ = conn.SetReadDeadline(time.Now().Add(3 * time.Second))
		return conn
	}
	write := func(conn *websocket.Conn, value any) {
		t.Helper()
		if err := conn.WriteJSON(value); err != nil {
			t.Fatal(err)
		}
	}
	read := func(conn *websocket.Conn) map[string]string {
		t.Helper()
		var result map[string]string
		if err := conn.ReadJSON(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	owner, guest := connect("/net/game"), connect("/net/game")
	write(owner, map[string]any{"type": "create", "mode": "lan", "name": "A", "playerId": "a", "config": map[string]any{"name": "Room", "maxScore": 30, "maxPlayers": 8}})
	created := read(owner)
	write(guest, map[string]any{"type": "join", "mode": "lan", "name": "B", "playerId": "b", "code": created["code"]})
	joined := read(guest)
	openVoice := func(token, mode string) *websocket.Conn {
		t.Helper()
		v := connect("/net/voice")
		write(v, map[string]string{"token": token})
		if read(v)["type"] != "ready" {
			t.Fatal("voice handshake not acknowledged")
		}
		write(v, map[string]string{"mode": mode})
		return v
	}
	listener := openVoice(joined["voiceToken"], "mute")
	sender := openVoice(created["voiceToken"], "all")
	// Give the server an ordered barrier on the listener's connection before sending.
	roomsReady := make(chan struct{})
	listener.SetPongHandler(func(payload string) error {
		if payload == "ready" {
			close(roomsReady)
		}
		return nil
	})
	if err := listener.WriteMessage(websocket.PingMessage, []byte("ready")); err != nil {
		t.Fatal(err)
	}
	type result struct {
		kind int
		data []byte
		err  error
	}
	packet := make(chan result, 1)
	go func() {
		kind, data, err := listener.ReadMessage()
		packet <- result{kind, data, err}
	}()
	select {
	case <-roomsReady:
	case got := <-packet:
		t.Fatalf("listener failed before relaying: %v", got.err)
	}
	if err := sender.WriteMessage(websocket.BinaryMessage, []byte{42}); err != nil {
		t.Fatal(err)
	}
	got := <-packet
	if got.err != nil || got.kind != websocket.BinaryMessage || !bytes.Equal(got.data, []byte{1, 'a', 42}) {
		t.Fatalf("unexpected relayed packet: %+v", got)
	}
	guest.Close()
	if _, _, err := listener.ReadMessage(); err == nil {
		t.Fatal("voice socket stayed open after gameplay disconnected")
	}
}
