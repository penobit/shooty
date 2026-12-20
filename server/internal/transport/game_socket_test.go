package transport

import (
	"net/http/httptest"
	"strings"
	"testing"

	"shooty/server/internal/game"

	"github.com/gorilla/websocket"
)

func TestGameSocketCreate(t *testing.T) {
	rooms := game.NewGameRooms()
	server := httptest.NewServer(newGameSocketHandler(rooms))
	defer server.Close()
	conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err := conn.WriteJSON(map[string]any{"type": "create", "mode": "lan", "name": "A", "playerId": "a", "config": map[string]any{"name": "Room", "maxScore": 30, "maxPlayers": 8}}); err != nil {
		t.Fatal(err)
	}
	var response map[string]any
	if err := conn.ReadJSON(&response); err != nil || response["type"] != "created" {
		t.Fatal(response, err)
	}
	if err := conn.ReadJSON(&response); err != nil || response["type"] != "game" {
		t.Fatal(response, err)
	}
}

func TestGameSocketLatencyProbe(t *testing.T) {
	server := httptest.NewServer(newGameSocketHandler(game.NewGameRooms()))
	defer server.Close()
	conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err := conn.WriteJSON(map[string]any{"type": "latencyProbe", "id": 42}); err != nil {
		t.Fatal(err)
	}
	var response map[string]any
	if err := conn.ReadJSON(&response); err != nil || response["type"] != "latencyReply" || response["id"] != float64(42) {
		t.Fatal(response, err)
	}
}
