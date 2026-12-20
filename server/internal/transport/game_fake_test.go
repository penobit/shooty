package transport

import (
	"encoding/json"
	"testing"

	"shooty/server/internal/game"
)

type fakeGameSocket struct{ messages []map[string]any }

func (s *fakeGameSocket) Send(v any) { s.messages = append(s.messages, v.(map[string]any)) }
func (s *fakeGameSocket) Close()     {}

func sendGame(t *testing.T, g *game.GameRooms, s *fakeGameSocket, v any) {
	t.Helper()
	data, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	g.Message(s, data)
}
