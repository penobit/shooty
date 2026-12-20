package game

import (
	"crypto/rand"
	"encoding/hex"
	"time"
)

const MaxVoicePacketBytes = 256

// VoiceSocket queues media without blocking room updates or gameplay.
type VoiceSocket interface {
	OfferVoice([]byte)
	Close()
}

type voiceMember struct {
	socket VoiceSocket
	mode   string
	muted  map[string]bool
	budget float64
	last   time.Time
}

func newVoiceToken() (string, error) {
	var token [24]byte
	_, err := rand.Read(token[:])
	return hex.EncodeToString(token[:]), err
}

// voicePlayer is called only with the room lock held. Tokens are issued only
// to the corresponding gameplay socket and are invalidated when it leaves.
func (g *GameRooms) voicePlayer(token string) (*gameRoom, *gameMember) {
	socket := g.voiceTokens[token]
	if room := g.members[socket]; room != nil {
		for i := range room.players {
			if room.players[i].socket == socket {
				return room, &room.players[i]
			}
		}
	}
	return nil, nil
}

func (g *GameRooms) AttachVoice(token string, socket VoiceSocket) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	_, player := g.voicePlayer(token)
	if player == nil {
		return false
	}
	if player.voice != nil {
		player.voice.socket.Close()
	}
	player.voice = &voiceMember{socket: socket, budget: 8, last: time.Now()}
	return true
}

func (g *GameRooms) DetachVoice(token string, socket VoiceSocket) {
	g.mu.Lock()
	defer g.mu.Unlock()
	_, player := g.voicePlayer(token)
	if player != nil && player.voice != nil && player.voice.socket == socket {
		player.voice = nil
	}
}

func (g *GameRooms) SetVoice(token string, socket VoiceSocket, mode string, muted []string) {
	if (mode != "mute" && mode != "team" && mode != "all") || len(muted) > 8 {
		return
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	room, player := g.voicePlayer(token)
	if player == nil || player.voice == nil || player.voice.socket != socket {
		return
	}
	player.voice.mode = mode
	player.voice.muted = make(map[string]bool)
	for _, id := range muted {
		for _, member := range room.players {
			if member.socket != nil && member.id == id {
				player.voice.muted[id] = true
			}
		}
	}
}

func (g *GameRooms) RelayVoice(token string, socket VoiceSocket, packet []byte) {
	if len(packet) == 0 || len(packet) > MaxVoicePacketBytes {
		return
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	room, player := g.voicePlayer(token)
	if player == nil || player.voice == nil || player.voice.socket != socket {
		return
	}
	voice := player.voice
	if voice.mode != "all" && (voice.mode != "team" || room.config.Mode == "ffa") {
		return
	}
	now := time.Now()
	// 50 packets/sec is nominal; allow a small burst for normal network jitter.
	voice.budget = min(8, voice.budget+now.Sub(voice.last).Seconds()*55)
	voice.last = now
	if voice.budget < 1 {
		return
	}
	voice.budget--
	var frame []byte
	for i := range room.players {
		other := &room.players[i]
		if other == player || other.voice == nil || other.voice.mode == "" || other.voice.muted[player.id] ||
			(voice.mode == "team" && other.info.Team != player.info.Team) {
			continue
		}
		if frame == nil {
			// Sender IDs are validated ASCII and at most 128 bytes.
			frame = make([]byte, 1+len(player.id)+len(packet))
			frame[0] = byte(len(player.id))
			copy(frame[1:], player.id)
			copy(frame[1+len(player.id):], packet)
		}
		other.voice.socket.OfferVoice(frame)
	}
}
