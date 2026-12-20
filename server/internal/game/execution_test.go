package game

import (
	"math"
	"testing"
	"time"
)

func executionPose(x, y, z, yaw float64) map[string]any {
	return map[string]any{"x": x, "y": y, "z": z, "yaw": yaw}
}

func TestExecutionAuthority(t *testing.T) {
	cases := []struct {
		name  string
		pose  map[string]any
		kind  string
		team  int
		valid bool
	}{
		{"behind", executionPose(0, 0, 1, 0), "knife", 0, true},
		{"front", executionPose(0, 0, -1, 0), "knife", 0, false},
		{"far", executionPose(0, 0, 2, 0), "knife", 0, false},
		{"facing away", executionPose(0, 0, 1, math.Pi), "knife", 0, false},
		{"unknown", executionPose(0, 0, 1, 0), "invalid", 0, false},
		{"friendly", executionPose(0, 0, 1, 0), "knife", 1, false},
		{"no pose", nil, "knife", 0, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			room := &gameRoom{phase: "playing", players: []gameMember{
				{id: "a", info: playerInfo{ID: "a", Alive: true, Team: tc.team}, pose: tc.pose},
				{id: "b", info: playerInfo{ID: "b", Alive: true, Team: 1}, pose: executionPose(0, 0, 0, 0)},
			}}
			room.execute(&room.players[0], map[string]any{"target": "b", "kind": tc.kind}, time.Now())
			if room.players[1].info.Alive == tc.valid {
				t.Fatalf("alive=%v, expected execution=%v", room.players[1].info.Alive, tc.valid)
			}
		})
	}
}
