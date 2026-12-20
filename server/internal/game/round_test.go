package game

import (
	"testing"
	"time"

	"shooty/server/internal/maps"
)

func TestRoundClock(t *testing.T) {
	maps, err := maps.LoadMaps()
	if err != nil {
		t.Fatal(err)
	}
	r := &gameRoom{phase: "playing", config: roomConfig{Mode: "bomb"}, gameMap: maps["foundry"]}
	now := time.Unix(100, 0)
	r.startRound(1, 0, now)
	r.tickRound(now.Add(5 * time.Second))
	if r.round.phase != "live" {
		t.Fatal(r.round)
	}
	r.tickRound(now.Add(5*time.Second + 5*time.Minute))
	if r.round.phase != "post" || r.scores[1] != 1 {
		t.Fatal(r.round, r.scores)
	}
	r.tickRound(now.Add(11*time.Second + 5*time.Minute))
	if r.round.number != 2 || r.round.attackers != 1 || r.round.phase != "pre" {
		t.Fatal(r.round)
	}
}

func TestPlantAndDefuse(t *testing.T) {
	maps, err := maps.LoadMaps()
	if err != nil {
		t.Fatal(err)
	}
	a, b := &fakeGameSocket{}, &fakeGameSocket{}
	r := &gameRoom{phase: "playing", config: roomConfig{Mode: "bomb"}, gameMap: maps["downtown"], players: []gameMember{
		{id: "a", socket: a, info: playerInfo{ID: "a", Team: 0, Alive: true}, pose: map[string]any{"x": 15.0, "y": 0.0, "z": 13.0}},
		{id: "b", socket: b, info: playerInfo{ID: "b", Team: 1, Alive: true}, pose: map[string]any{"x": 15.0, "y": 0.0, "z": 13.0}},
	}}
	now := time.Unix(100, 0)
	r.startRound(1, 0, now)
	r.tickRound(now.Add(5 * time.Second))
	now = now.Add(5 * time.Second)
	r.startAction(&r.players[0], map[string]any{"kind": "plant"}, now)
	r.tickActions(now.Add(4 * time.Second))
	if r.round.phase != "planted" {
		t.Fatal(r.round)
	}
	now = now.Add(4 * time.Second)
	r.startAction(&r.players[1], map[string]any{"kind": "defuse"}, now)
	r.tickActions(now.Add(7 * time.Second))
	if r.round.phase != "post" || r.scores[1] != 1 || r.round.reason != "defused" {
		t.Fatal(r.round, r.scores)
	}
}
