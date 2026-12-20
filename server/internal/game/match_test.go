package game

import (
	"strings"
	"testing"
	"time"

	"shooty/server/internal/maps"
)

func TestMatchStartAndPoseRelay(t *testing.T) {
	g := NewGameRooms()
	g.Random = strings.NewReader("abcd")
	a, b := &fakeGameSocket{}, &fakeGameSocket{}
	sendGame(t, g, a, map[string]any{"type": "create", "mode": "lan", "name": "A", "playerId": "a", "config": map[string]any{"name": "Room", "maxScore": 30, "maxPlayers": 8}})
	code := a.messages[0]["code"].(string)
	sendGame(t, g, b, map[string]any{"type": "join", "mode": "lan", "name": "B", "playerId": "b", "code": code})
	sendGame(t, g, a, map[string]any{"type": "command", "command": "startMatch"})
	if g.rooms[code].phase != "lobby" {
		t.Fatal("unready match started")
	}
	sendGame(t, g, b, map[string]any{"type": "game", "message": map[string]any{"t": "ready", "ready": true}})
	sendGame(t, g, a, map[string]any{"type": "command", "command": "startMatch"})
	if g.rooms[code].phase != "playing" {
		t.Fatal("match did not start")
	}
	sendGame(t, g, a, map[string]any{"type": "game", "message": map[string]any{"t": "pose", "s": map[string]any{"x": 0, "y": 0, "z": 0, "yaw": 0, "pitch": 0, "weapon": "ar"}}})
	g.Tick(time.Now())
	last := b.messages[len(b.messages)-1]["message"].(map[string]any)
	if last["t"] != "poses" {
		t.Fatal(last)
	}
	sendGame(t, g, a, map[string]any{"type": "command", "command": "returnToLobby"})
	if g.rooms[code].phase != "lobby" {
		t.Fatal("return to lobby failed")
	}
}

func TestCombatDamageAndScore(t *testing.T) {
	g := NewGameRooms()
	g.Random = strings.NewReader("abcd")
	a, b := &fakeGameSocket{}, &fakeGameSocket{}
	sendGame(t, g, a, map[string]any{"type": "create", "mode": "lan", "name": "A", "playerId": "a", "config": map[string]any{"name": "Room", "maxScore": 1, "maxPlayers": 8}})
	code := a.messages[0]["code"].(string)
	sendGame(t, g, b, map[string]any{"type": "join", "mode": "lan", "name": "B", "playerId": "b", "code": code})
	sendGame(t, g, b, map[string]any{"type": "game", "message": map[string]any{"t": "ready", "ready": true}})
	sendGame(t, g, a, map[string]any{"type": "command", "command": "startMatch"})
	sendGame(t, g, a, map[string]any{"type": "game", "message": map[string]any{"t": "hit", "target": "b", "damage": 120}})
	if got := g.rooms[code].players[1].hp; got != 80 {
		t.Fatal(got)
	}
	sendGame(t, g, a, map[string]any{"type": "game", "message": map[string]any{"t": "hit", "target": "b", "damage": 120}})
	if room := g.rooms[code]; room.phase != "ended" || room.scores[0] != 1 || room.players[1].info.Alive {
		t.Fatal(room.phase, room.scores)
	}
}

func TestBotHitsEnemy(t *testing.T) {
	r := &gameRoom{phase: "playing", config: roomConfig{Mode: "tdm", MaxScore: 10}, players: []gameMember{
		{id: "bot-1", info: playerInfo{ID: "bot-1", Team: 0, Alive: true, Bot: true}, hp: 100, armor: 100, pose: map[string]any{"x": 0.0, "y": 0.0, "z": 0.0, "weapon": "ar"}},
		{id: "enemy", info: playerInfo{ID: "enemy", Team: 1, Alive: true}, hp: 100, armor: 100, pose: map[string]any{"x": 4.0, "y": 0.0, "z": 0.0, "weapon": "ar"}},
	}}
	r.tickBots(time.Unix(1, 0), .1)
	if r.players[1].armor != 78 {
		t.Fatal(r.players[1].armor)
	}
}

func TestWeaponDropAndPickup(t *testing.T) {
	socket := &fakeGameSocket{}
	r := &gameRoom{phase: "playing", gameMap: maps.MapDefinition{Size: 48}, nextWeaponDrop: 1}
	p := &gameMember{id: "p", socket: socket, info: playerInfo{ID: "p", Alive: true, Loadout: map[string]any{"kit": "assault", "primary": "ar", "secondary": "pistol"}}, pose: map[string]any{"x": 0.0, "y": 0.0, "z": 0.0, "yaw": 0.0, "pitch": -.5}}
	r.resetInventory(p)
	r.weaponAction(p, map[string]any{"revision": 0.0, "targetId": nil, "automatic": false})
	if p.revision != 1 || len(r.weaponDrops) != 1 || p.inventory.slots[1] != "" {
		t.Fatal(p.revision, r.weaponDrops)
	}
	drop := r.weaponDrops[0]
	p.pose["x"] = drop.X
	p.pose["y"] = drop.Y
	p.pose["z"] = drop.Z
	r.weaponAction(p, map[string]any{"revision": 1.0, "targetId": float64(drop.ID), "automatic": true})
	if p.revision != 2 || len(r.weaponDrops) != 0 || p.inventory.slots[1] != "ar" {
		t.Fatal(p.revision, r.weaponDrops)
	}
}
