package transport

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"shooty/server/internal/game"

	"github.com/gorilla/websocket"
)

func TestServerRoutes(t *testing.T) {
	h := NewServerHandler(fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("index")}}, game.NewGameRooms(), NewPeerDirectory())
	for _, c := range []struct {
		path   string
		status int
		body   string
	}{
		{"/", 200, "index"}, {"/lan/rooms", 200, "[]"}, {"/net/peerjs/peers", 200, "[]"},
	} {
		r := httptest.NewRecorder()
		h.ServeHTTP(r, httptest.NewRequest(http.MethodGet, c.path, nil))
		if r.Code != c.status || strings.TrimSpace(r.Body.String()) != c.body {
			t.Fatal(c.path, r.Code, r.Body.String())
		}
	}
}

func TestServerGameLifecycle(t *testing.T) {
	rooms := game.NewGameRooms()
	server := httptest.NewServer(NewServerHandler(fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("index")}}, rooms, NewPeerDirectory()))
	defer server.Close()
	connect := func() *websocket.Conn {
		conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"/net/game", nil)
		if err != nil {
			t.Fatal(err)
		}
		return conn
	}
	owner, guest := connect(), connect()
	defer owner.Close()
	defer guest.Close()
	if err := owner.WriteJSON(map[string]any{"type": "create", "mode": "lan", "name": "Owner", "voiceId": "owner", "config": map[string]any{"name": "Room", "mode": "tdm", "maxScore": 1, "maxPlayers": 4, "map": "foundry"}}); err != nil {
		t.Fatal(err)
	}
	readType := func(conn *websocket.Conn, typ string) map[string]any {
		t.Helper()
		_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
		for {
			var value map[string]any
			if err := conn.ReadJSON(&value); err != nil {
				t.Fatal(err)
			}
			if value["type"] == typ {
				return value
			}
		}
	}
	created := readType(owner, "created")
	code := created["code"].(string)
	if err := guest.WriteJSON(map[string]any{"type": "join", "mode": "lan", "name": "Guest", "voiceId": "guest", "code": code}); err != nil {
		t.Fatal(err)
	}
	readType(guest, "joined")
	resp, err := http.Get(server.URL + "/lan/rooms")
	if err != nil {
		t.Fatal(err)
	}
	var listings []game.RoomListing
	err = json.NewDecoder(resp.Body).Decode(&listings)
	resp.Body.Close()
	if err != nil || len(listings) != 1 || listings[0].Players != 2 {
		t.Fatal(listings, err)
	}
	if err := guest.WriteJSON(map[string]any{"type": "game", "message": map[string]any{"t": "ready", "ready": true}}); err != nil {
		t.Fatal(err)
	}
	// Wait for the ready state to reach the owner before sending start.
	_ = owner.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		var envelope map[string]any
		if err := owner.ReadJSON(&envelope); err != nil {
			t.Fatal(err)
		}
		m, _ := envelope["message"].(map[string]any)
		lobby, _ := m["lobby"].(map[string]any)
		players, _ := lobby["players"].([]any)
		if len(players) == 2 {
			p, _ := players[1].(map[string]any)
			if p["ready"] == true {
				break
			}
		}
	}
	if err := owner.WriteJSON(map[string]any{"type": "command", "command": "startMatch"}); err != nil {
		t.Fatal(err)
	}
	_ = owner.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		var envelope map[string]any
		if err := owner.ReadJSON(&envelope); err != nil {
			t.Fatal(err)
		}
		m, _ := envelope["message"].(map[string]any)
		if m["t"] == "start" {
			break
		}
	}
	if err := owner.WriteJSON(map[string]any{"type": "game", "message": map[string]any{"t": "hit", "target": "guest", "damage": 120}}); err != nil {
		t.Fatal(err)
	}
	if err := owner.WriteJSON(map[string]any{"type": "game", "message": map[string]any{"t": "hit", "target": "guest", "damage": 120}}); err != nil {
		t.Fatal(err)
	}
	for {
		var envelope map[string]any
		if err := owner.ReadJSON(&envelope); err != nil {
			t.Fatal(err)
		}
		m, _ := envelope["message"].(map[string]any)
		if m["t"] == "end" {
			if m["winner"] != float64(0) {
				t.Fatal(m)
			}
			break
		}
	}
}
