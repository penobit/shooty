package game

import (
	"encoding/json"
	"strings"
	"testing"
)

type fakeGameSocket struct{ messages []map[string]any }

func (s *fakeGameSocket) Send(v any) { s.messages = append(s.messages, v.(map[string]any)) }
func (s *fakeGameSocket) Close()     {}
func sendGame(t *testing.T, g *GameRooms, s *fakeGameSocket, v any) {
	t.Helper()
	data, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	g.Message(s, data)
}

func TestGameRoomCreateJoinAndOwnerTransfer(t *testing.T) {
	g := NewGameRooms()
	g.Random = strings.NewReader("abcd")
	a, b := &fakeGameSocket{}, &fakeGameSocket{}
	sendGame(t, g, a, map[string]any{"type": "create", "mode": "lan", "name": "A", "playerId": "a", "config": map[string]any{"name": "Room", "maxScore": 30, "maxPlayers": 8}})
	if len(a.messages) != 2 || a.messages[0]["type"] != "created" {
		t.Fatal(a.messages)
	}
	code := a.messages[0]["code"].(string)
	if listings := g.Listings("lan"); len(listings) != 1 || listings[0].Code != code {
		t.Fatal(listings)
	}
	if listings := g.Listings("internet"); len(listings) != 0 {
		t.Fatal(listings)
	}
	sendGame(t, g, b, map[string]any{"type": "join", "mode": "lan", "name": "B", "playerId": "b", "code": code})
	if len(b.messages) != 3 || b.messages[0]["type"] != "joined" {
		t.Fatal(b.messages)
	}
	if g.rooms[code].players[1].info.Team != 1 {
		t.Fatal("team not balanced")
	}
	g.Close(a)
	if g.rooms[code].owner != "b" || b.messages[3]["type"] != "owner" {
		t.Fatal(b.messages)
	}
	g.Close(b)
	if len(g.rooms) != 0 {
		t.Fatal("empty room remains")
	}
}

func TestGameRoomRejectsDuplicateIdentity(t *testing.T) {
	g := NewGameRooms()
	g.Random = strings.NewReader("abcd")
	a, b := &fakeGameSocket{}, &fakeGameSocket{}
	create := map[string]any{"type": "create", "mode": "lan", "name": "A", "playerId": "a", "config": map[string]any{"name": "Room", "maxScore": 30, "maxPlayers": 8}}
	sendGame(t, g, a, create)
	sendGame(t, g, b, create)
	if b.messages[0]["message"] != "Player ID already in use" {
		t.Fatal(b.messages)
	}
}

func TestGameRoomLobbyControls(t *testing.T) {
	g := NewGameRooms()
	g.Random = strings.NewReader("abcd")
	a, b := &fakeGameSocket{}, &fakeGameSocket{}
	sendGame(t, g, a, map[string]any{"type": "create", "mode": "lan", "name": "A", "playerId": "a", "config": map[string]any{"name": "Room", "maxScore": 30, "maxPlayers": 8}})
	code := a.messages[0]["code"].(string)
	sendGame(t, g, b, map[string]any{"type": "join", "mode": "lan", "name": "B", "playerId": "b", "code": code})
	sendGame(t, g, b, map[string]any{"type": "game", "message": map[string]any{"t": "ready", "ready": true}})
	if !g.rooms[code].players[1].info.Ready {
		t.Fatal("ready not set")
	}
	sendGame(t, g, a, map[string]any{"type": "command", "command": "addBot", "team": 1})
	if len(g.rooms[code].players) != 3 || !g.rooms[code].players[2].info.Bot {
		t.Fatal("bot not added")
	}
	sendGame(t, g, b, map[string]any{"type": "command", "command": "removeBot", "team": 1})
	if b.messages[len(b.messages)-1]["message"] != "Owner only" {
		t.Fatal(b.messages)
	}
	sendGame(t, g, a, map[string]any{"type": "command", "command": "removeBot", "team": 1})
	if len(g.rooms[code].players) != 2 {
		t.Fatal("bot not removed")
	}
}

func TestOwnerConfiguresAndKicks(t *testing.T) {
	g := NewGameRooms()
	g.Random = strings.NewReader("abcd")
	a, b := &fakeGameSocket{}, &fakeGameSocket{}
	sendGame(t, g, a, map[string]any{"type": "create", "mode": "lan", "name": "A", "playerId": "a", "config": map[string]any{"name": "Room", "maxScore": 30, "maxPlayers": 8}})
	code := a.messages[0]["code"].(string)
	sendGame(t, g, b, map[string]any{"type": "join", "mode": "lan", "name": "B", "playerId": "b", "code": code})
	command := map[string]any{"type": "command", "command": "configure", "mode": "ffa", "map": "foundry"}
	sendGame(t, g, b, command)
	if g.rooms[code].config.Mode == "ffa" {
		t.Fatal("non-owner configured room")
	}
	sendGame(t, g, a, command)
	if g.rooms[code].config.Mode != "ffa" || g.rooms[code].config.Map != "foundry" {
		t.Fatal("configuration not applied")
	}
	sendGame(t, g, b, map[string]any{"type": "command", "command": "kick", "playerId": "a"})
	if len(g.rooms[code].players) != 2 {
		t.Fatal("non-owner kicked player")
	}
	sendGame(t, g, a, map[string]any{"type": "command", "command": "kick", "playerId": "b"})
	if len(g.rooms[code].players) != 1 || g.members[b] != nil || g.ids["b"] {
		t.Fatal("player not removed")
	}
}
