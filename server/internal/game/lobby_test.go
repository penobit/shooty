package game

import "testing"

func TestConfigAndLobby(t *testing.T) {
	config, ok := configOf(map[string]any{"name": "Room", "maxScore": 3000.0, "maxPlayers": 1.0, "mode": "invalid"})
	if !ok || config.MaxScore != 1000 || config.MaxPlayers != 2 || config.Mode != "tdm" || config.Map != "downtown" {
		t.Fatal(config, ok)
	}
	l := lobbyState{Config: config, Phase: "lobby", Players: []playerInfo{{Team: 0}, {Team: 1}}}
	if !canStartLobby(l) {
		t.Fatal("should start")
	}
	l.Players[1].Team = 0
	if canStartLobby(l) {
		t.Fatal("unbalanced teams")
	}
	l.Config.Mode = "ffa"
	if !canStartLobby(l) {
		t.Fatal("ffa should start")
	}
	if got := pickTeam([]playerInfo{{Team: 0}}, nil); got != 1 {
		t.Fatal(got)
	}
}
