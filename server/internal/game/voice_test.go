package game

import (
	"bytes"
	"strings"
	"testing"
)

type testVoiceSocket struct {
	frames [][]byte
	closed bool
}

func (s *testVoiceSocket) OfferVoice(frame []byte) { s.frames = append(s.frames, frame) }
func (s *testVoiceSocket) Close()                  { s.closed = true }

func TestVoiceRouting(t *testing.T) {
	g := NewGameRooms()
	a, b, c, outsider := &fakeGameSocket{}, &fakeGameSocket{}, &fakeGameSocket{}, &fakeGameSocket{}
	create := func(socket *fakeGameSocket, id string) {
		sendGame(t, g, socket, map[string]any{"type": "create", "mode": "lan", "name": id, "playerId": id, "config": map[string]any{"name": "Room", "maxScore": 30, "maxPlayers": 8}})
	}
	create(a, "a")
	for socket, id := range map[*fakeGameSocket]string{b: "b", c: "c"} {
		sendGame(t, g, socket, map[string]any{"type": "join", "mode": "lan", "name": id, "playerId": id, "code": g.members[a].code})
	}
	create(outsider, "outside")
	attach := func(socket *fakeGameSocket) (string, *testVoiceSocket) {
		t.Helper()
		for _, player := range g.members[socket].players {
			if player.socket == socket {
				voice := &testVoiceSocket{}
				if !g.AttachVoice(player.voiceToken, voice) {
					t.Fatal("valid voice token rejected")
				}
				g.SetVoice(player.voiceToken, voice, "mute", nil)
				return player.voiceToken, voice
			}
		}
		t.Fatal("player not found")
		return "", nil
	}
	if g.AttachVoice(strings.Repeat("0", 48), &testVoiceSocket{}) {
		t.Fatal("invalid voice token accepted")
	}
	at, av := attach(a)
	bt, bv := attach(b)
	_, cv := attach(c)
	_, outside := attach(outsider)
	room, bPlayer := g.voicePlayer(bt)
	_, aPlayer := g.voicePlayer(at)
	aPlayer.info.Team = 0
	bPlayer.info.Team = 0
	for i := range room.players {
		if room.players[i].socket == c {
			room.players[i].info.Team = 1
		}
	}
	g.RelayVoice(at, av, []byte{99}) // muted sender
	g.SetVoice(at, av, "team", nil)
	g.RelayVoice(at, av, []byte{1})
	if len(bv.frames) != 1 || !bytes.Equal(bv.frames[0], []byte{1, 'a', 1}) || len(cv.frames) != 0 {
		t.Fatalf("incorrect team routing: %v %v", bv.frames, cv.frames)
	}
	g.SetVoice(bt, bv, "mute", []string{"a"})
	g.SetVoice(at, av, "all", nil)
	g.RelayVoice(at, &testVoiceSocket{}, []byte{99}) // not the bound socket
	g.RelayVoice(at, av, make([]byte, MaxVoicePacketBytes+1))
	g.RelayVoice(at, av, []byte{2})
	if len(bv.frames) != 1 || len(cv.frames) != 1 || !bytes.Equal(cv.frames[0], []byte{1, 'a', 2}) || len(av.frames) != 0 || len(outside.frames) != 0 {
		t.Fatal("incorrect all/mute routing or room isolation")
	}
	room.config.Mode = "ffa"
	g.SetVoice(at, av, "team", nil)
	g.RelayVoice(at, av, []byte{3})
	if len(cv.frames) != 1 {
		t.Fatal("team voice must not relay in FFA")
	}
	g.Close(a)
	if !av.closed || g.AttachVoice(at, &testVoiceSocket{}) {
		t.Fatal("voice must close and its token become invalid on room exit")
	}
}
