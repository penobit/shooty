package game

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"regexp"
	"strings"
	"sync"
	"time"

	"shooty/server/internal/maps"
)

var playerIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
var validSkins = values("soldier", "hello-kitty", "hello-kitty-bangs", "spider-man", "batman", "rick", "morty", "link", "pouria-vali")

type gameSocket interface {
	Send(any)
	Close()
}

type gameRoom struct {
	code, net, owner string
	config           roomConfig
	players          []gameMember
	nextBot          int
	phase            string
	scores           [2]int
	round            *gameRound
	gameMap          maps.MapDefinition
	lastTick         time.Time
	weaponDrops      []weaponDrop
	nextWeaponDrop   int
	grenadeDrops     []grenadeDrop
	nextGrenadeDrop  int
}

type gameMember struct {
	id                     string
	socket                 gameSocket
	voiceToken             string
	voice                  *voiceMember
	info                   playerInfo
	hp, armor              float64
	plates                 int
	pose                   map[string]any
	poseDirty              bool
	lastDamage, lastVitals time.Time
	hitTimes               []time.Time
	lastHE                 time.Time
	grenades               [2]int
	grenadeKind            string
	respawnAt              time.Time
	revision               int
	loadoutUntil           time.Time
	bleedHP                float64
	bleedUntil             time.Time
	downedBy               string
	action                 *holdAction
	bleedPaused            time.Duration
	botShotAt              time.Time
	inventory              *weaponInventory
}

type GameRooms struct {
	mu          sync.Mutex
	rooms       map[string]*gameRoom
	members     map[gameSocket]*gameRoom
	ids         map[string]bool
	voiceTokens map[string]gameSocket
	Random      io.Reader
	maps        map[string]maps.MapDefinition
}

func NewGameRooms() *GameRooms {
	maps, err := maps.LoadMaps()
	if err != nil {
		panic(err)
	}
	return &GameRooms{rooms: make(map[string]*gameRoom), members: make(map[gameSocket]*gameRoom), ids: make(map[string]bool), voiceTokens: make(map[string]gameSocket), Random: rand.Reader, maps: maps}
}

func (r *gameRoom) lobby() lobbyState {
	players := make([]playerInfo, 0, len(r.players))
	for _, member := range r.players {
		players = append(players, member.info)
	}
	lobby := lobbyState{Config: r.config, Players: players, Phase: r.phase, Scores: r.scores}
	if r.config.Mode == "bomb" {
		lobby.Round = r.roundSnapshot(time.Now())
	}
	return lobby
}

func (r *gameRoom) broadcast(message any) {
	for _, player := range r.players {
		if player.socket != nil {
			player.socket.Send(map[string]any{"type": "game", "message": message})
		}
	}
}

func (g *GameRooms) code() (string, error) {
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	for {
		var b [4]byte
		if _, err := io.ReadFull(g.Random, b[:]); err != nil {
			return "", err
		}
		for i := range b {
			b[i] = alphabet[int(b[i])%len(alphabet)]
		}
		code := string(b[:])
		if g.rooms[code] == nil {
			return code, nil
		}
	}
}

func GameError(socket gameSocket, message string) {
	socket.Send(map[string]any{"type": "error", "message": message})
}

// Message serializes room updates; the Go implementation is not yet the release server.
func (g *GameRooms) Message(socket gameSocket, raw []byte) {
	if len(raw) > 65536 {
		GameError(socket, "Invalid message")
		return
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		GameError(socket, "Invalid JSON")
		return
	}
	if m == nil {
		GameError(socket, "Invalid message")
		return
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if room := g.members[socket]; room != nil {
		g.handleMember(room, socket, m)
		return
	}
	typ, _ := m["type"].(string)
	mode, _ := m["mode"].(string)
	name, nameOK := m["name"].(string)
	id, idOK := m["playerId"].(string)
	if (typ != "create" && typ != "join") || (mode != "lan" && mode != "internet") || !nameOK || !idOK || !playerIDPattern.MatchString(id) || strings.HasPrefix(id, "bot-") {
		GameError(socket, "Invalid join request")
		return
	}
	if g.ids[id] {
		GameError(socket, "Player ID already in use")
		return
	}
	voiceToken, err := newVoiceToken()
	if err != nil {
		GameError(socket, "Could not initialize room connection")
		return
	}
	var room *gameRoom
	if typ == "create" {
		config, ok := configOf(m["config"])
		if !ok {
			GameError(socket, "Invalid room configuration")
			return
		}
		code, err := g.code()
		if err != nil {
			GameError(socket, "Could not create room")
			return
		}
		runes := []rune(config.Name)
		if len(runes) > 32 {
			config.Name = string(runes[:32])
		}
		if config.Name == "" {
			config.Name = "Room"
		}
		room = &gameRoom{code: code, net: mode, owner: id, config: config, phase: "lobby", gameMap: g.maps[config.Map]}
		g.rooms[code] = room
	} else {
		code, _ := m["code"].(string)
		room = g.rooms[strings.ToUpper(code)]
		if room == nil || room.net != mode {
			GameError(socket, "Room not found")
			return
		}
		if room.phase != "lobby" {
			GameError(socket, "Match already in progress")
			return
		}
		if len(room.players) >= room.config.MaxPlayers {
			GameError(socket, "Room is full")
			return
		}
	}
	team := pickTeam(room.lobby().Players, nil)
	room.players = append(room.players, gameMember{id: id, socket: socket, voiceToken: voiceToken, info: playerInfo{ID: id, Name: cleanName(name), Team: team, Alive: true}, hp: 100, armor: 100, plates: 2})
	g.members[socket] = room
	g.ids[id] = true
	g.voiceTokens[voiceToken] = socket
	if typ == "create" {
		socket.Send(map[string]any{"type": "created", "code": room.code, "id": id, "ownerId": room.owner, "voiceToken": voiceToken})
	} else {
		socket.Send(map[string]any{"type": "joined", "code": room.code, "id": id, "ownerId": room.owner, "voiceToken": voiceToken})
	}
	socket.Send(map[string]any{"type": "game", "message": map[string]any{"t": "welcome", "you": id, "lobby": room.lobby()}})
	if typ == "join" {
		room.broadcast(map[string]any{"t": "lobby", "lobby": room.lobby()})
	}
}

func (g *GameRooms) handleMember(room *gameRoom, socket gameSocket, m map[string]any) {
	index := -1
	for i := range room.players {
		if room.players[i].socket == socket {
			index = i
			break
		}
	}
	if index < 0 {
		return
	}
	player := &room.players[index]
	switch m["type"] {
	case "game":
		message, ok := m["message"].(map[string]any)
		if !ok {
			return
		}
		switch message["t"] {
		case "ready":
			if room.phase != "lobby" {
				return
			}
			ready, ok := message["ready"].(bool)
			if !ok || ready == player.info.Ready {
				return
			}
			player.info.Ready = ready
		case "setTeam":
			if room.phase != "lobby" {
				return
			}
			team, ok := parseTeam(message["team"])
			if !ok || team == player.info.Team || room.config.Mode == "ffa" {
				return
			}
			var counts [2]int
			for _, p := range room.players {
				counts[p.info.Team]++
			}
			counts[player.info.Team]--
			counts[team]++
			if counts[0]-counts[1] > 1 || counts[1]-counts[0] > 1 {
				return
			}
			player.info.Team = team
		case "loadout":
			if !validLoadout(message["loadout"]) {
				return
			}
			player.info.Loadout = message["loadout"].(map[string]any)
			if room.phase == "playing" && player.info.Alive && !player.info.Downed && time.Now().Before(player.loadoutUntil) {
				room.resetInventory(player)
				player.revision++
				room.send(player, map[string]any{"t": "loadoutChange", "revision": player.revision, "loadout": player.info.Loadout})
			}
		case "skin":
			if room.phase != "lobby" {
				return
			}
			skin, _ := message["skin"].(string)
			if !validSkins[skin] {
				return
			}
			player.info.Skin = skin
		case "returnToLobby":
			if room.phase == "playing" && player.id == room.owner {
				room.returnToLobby()
			}
			return
		case "pose":
			if room.phase != "playing" || !player.info.Alive {
				return
			}
			p, valid := parsePose(message["s"])
			if !valid {
				return
			}
			delete(p, "downed")
			delete(p, "action")
			delete(p, "customization")
			for i := range room.weaponDrops {
				d := &room.weaponDrops[i]
				if d.owner == player.id && !walkingOverDrop(poseForDrop(p), dropPosition{d.X, d.Y, d.Z, d.Yaw}) {
					d.owner = ""
				}
			}
			room.updateInventoryFromPose(player, p, message["weapons"])
			player.pose = p
			player.poseDirty = true
			return
		case "plate":
			if room.phase != "playing" {
				return
			}
			if player.info.Alive && !player.info.Downed && player.plates > 0 && player.armor < 100 {
				player.plates--
				player.armor = applyPlate(player.armor)
			}
			room.sendVitals(player, time.Now())
			return
		case "shot":
			room.shot(player, message)
			return
		case "grenade":
			room.grenade(player, message, time.Now())
			return
		case "hit":
			room.hit(player, message, time.Now())
			return
		case "execute":
			room.execute(player, message, time.Now())
			return
		case "weaponAction":
			room.weaponAction(player, message)
			return
		case "grenadePickup":
			room.pickupGrenade(player, message)
			return
		case "ping":
			room.ping(player, message)
			return
		case "actionStart":
			room.startAction(player, message, time.Now())
			return
		case "actionCancel":
			room.cancelAction(player, time.Now(), true)
			return
		default:
			return
		}
		room.broadcast(map[string]any{"t": "lobby", "lobby": room.lobby()})
	case "command":
		if player.id != room.owner {
			GameError(socket, "Owner only")
			return
		}
		team, ok := parseTeam(m["team"])
		switch m["command"] {
		case "startMatch":
			room.startMatch(time.Now())
			return
		case "returnToLobby":
			room.returnToLobby()
			return
		case "configure":
			mode, modeOK := m["mode"].(string)
			mapKey, mapOK := m["map"].(string)
			gameMap, exists := g.maps[mapKey]
			if room.phase != "lobby" || !modeOK || !mapOK || !exists || (mode != "tdm" && mode != "ffa" && mode != "bomb") {
				return
			}
			if room.config.Mode != mode || room.config.Map != mapKey {
				room.config.Mode, room.config.Map, room.gameMap = mode, mapKey, gameMap
				room.config.MaxScore = 30
				if mode == "ffa" {
					room.config.MaxScore = 20
				}
				for i := range room.players {
					if !room.players[i].info.Bot {
						room.players[i].info.Ready = false
					}
				}
			}
		case "kick":
			id, ok := m["playerId"].(string)
			if room.phase != "lobby" || !ok || id == room.owner {
				return
			}
			for i, target := range room.players {
				if target.id != id {
					continue
				}
				if target.socket != nil {
					target.socket.Send(map[string]any{"type": "game", "message": map[string]any{"t": "reject", "reason": "You were kicked from the room"}})
					delete(g.members, target.socket)
					delete(g.ids, target.id)
					delete(g.voiceTokens, target.voiceToken)
					if target.voice != nil {
						target.voice.socket.Close()
					}
					target.socket.Close()
				}
				room.players = append(room.players[:i], room.players[i+1:]...)
				break
			}
		case "addBot":
			if room.phase != "lobby" || !ok || len(room.players) >= room.config.MaxPlayers {
				return
			}
			count := 0
			for _, p := range room.players {
				if p.info.Team == team {
					count++
				}
			}
			if room.config.Mode != "ffa" && count >= (room.config.MaxPlayers+1)/2 {
				return
			}
			room.nextBot++
			id := fmt.Sprintf("bot-%d", room.nextBot)
			room.players = append(room.players, gameMember{id: id, info: playerInfo{ID: id, Name: fmt.Sprintf("Bot %d", room.nextBot), Team: team, Alive: true, Ready: true, Bot: true}, hp: 100, armor: 100, plates: 2})
		case "removeBot":
			if room.phase != "lobby" || !ok {
				return
			}
			found := -1
			for i := len(room.players) - 1; i >= 0; i-- {
				if room.players[i].info.Bot && room.players[i].info.Team == team {
					found = i
					break
				}
			}
			if found < 0 {
				return
			}
			room.players = append(room.players[:found], room.players[found+1:]...)
		default:
			GameError(socket, "Invalid command")
			return
		}
		room.broadcast(map[string]any{"t": "lobby", "lobby": room.lobby()})
	default:
		GameError(socket, "Already joined")
	}
}

func (g *GameRooms) Close(socket gameSocket) {
	g.mu.Lock()
	defer g.mu.Unlock()
	room := g.members[socket]
	if room == nil {
		return
	}
	delete(g.members, socket)
	for i, player := range room.players {
		if player.socket != socket {
			continue
		}
		delete(g.ids, player.id)
		delete(g.voiceTokens, player.voiceToken)
		if player.voice != nil {
			player.voice.socket.Close()
		}
		roundNow := time.Now()
		room.cancelAction(&room.players[i], roundNow, true)
		for j := range room.players {
			if a := room.players[j].action; a != nil && a.kind == "revive" && a.target == player.id {
				room.cancelAction(&room.players[j], roundNow, true)
			}
		}
		room.players = append(room.players[:i], room.players[i+1:]...)
		humans := 0
		for _, member := range room.players {
			if member.socket != nil {
				humans++
			}
		}
		if humans == 0 {
			delete(g.rooms, room.code)
			return
		}
		if room.owner == player.id {
			for _, member := range room.players {
				if member.socket != nil {
					room.owner = member.id
					break
				}
			}
			for _, member := range room.players {
				if member.socket != nil {
					member.socket.Send(map[string]any{"type": "owner", "ownerId": room.owner})
				}
			}
		}
		room.broadcast(map[string]any{"t": "lobby", "lobby": room.lobby()})
		room.checkElimination(roundNow)
		return
	}
}

func (g *GameRooms) Has(code string) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.rooms[code] != nil
}

func (g *GameRooms) Listings(net string) []RoomListing {
	g.mu.Lock()
	defer g.mu.Unlock()
	result := make([]RoomListing, 0)
	for _, room := range g.rooms {
		if room.net != net || room.config.Visibility == "private" {
			continue
		}
		result = append(result, RoomListing{
			Code: room.code, Name: room.config.Name, Phase: room.phase, Net: room.net,
			Visibility: "public", Mode: room.config.Mode, Map: room.config.Map,
			Camera: room.config.Camera, Players: len(room.players),
			MaxPlayers: room.config.MaxPlayers, MaxScore: room.config.MaxScore,
		})
	}
	return result
}
