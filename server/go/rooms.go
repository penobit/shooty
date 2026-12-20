package main

import (
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
)

const roomTTL = 8 * time.Second

var roomCode = regexp.MustCompile(`^[A-Z0-9]{4}$`)

type roomListing struct {
	Code       string `json:"code"`
	Name       string `json:"name"`
	Phase      string `json:"phase"`
	Net        string `json:"net"`
	Visibility string `json:"visibility"`
	Mode       string `json:"mode"`
	Map        string `json:"map"`
	Camera     string `json:"camera"`
	Players    int    `json:"players"`
	MaxPlayers int    `json:"maxPlayers"`
	MaxScore   int    `json:"maxScore"`
}

type roomEntry struct {
	listing roomListing
	updated time.Time
}

type roomDirectory struct {
	mu    sync.Mutex
	rooms map[string]roomEntry
	games *gameRooms
}

func newRoomDirectory() *roomDirectory { return &roomDirectory{rooms: make(map[string]roomEntry)} }

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func roomError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func (d *roomDirectory) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/lan/rooms" && r.Method == http.MethodGet {
		net := "lan"
		if values, exists := r.URL.Query()["net"]; exists {
			net = values[0]
		}
		if net != "lan" && net != "internet" {
			roomError(w, 400, "invalid net")
			return
		}
		list := make([]roomListing, 0)
		if d.games != nil {
			list = append(list, d.games.listings(net)...)
		}
		d.mu.Lock()
		for code, room := range d.rooms {
			if time.Since(room.updated) > roomTTL {
				delete(d.rooms, code)
				continue
			}
			if room.listing.Net == net && (d.games == nil || !d.games.has(code)) {
				list = append(list, room.listing)
			}
		}
		d.mu.Unlock()
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, 200, list)
		return
	}
	code := strings.TrimPrefix(r.URL.Path, "/lan/rooms/")
	if code == r.URL.Path || strings.Contains(code, "/") || code == "" {
		http.NotFound(w, r)
		return
	}
	if d.games != nil && d.games.has(code) {
		roomError(w, 409, "authoritative room")
		return
	}
	if r.Method == http.MethodDelete {
		d.mu.Lock()
		delete(d.rooms, code)
		d.mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPut {
		http.NotFound(w, r)
		return
	}
	if !roomCode.MatchString(code) {
		roomError(w, 400, "invalid room code")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 2048)
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			roomError(w, 413, "bad request")
		} else {
			roomError(w, 400, "bad request")
		}
		return
	}
	var body map[string]any
	if err := json.Unmarshal(raw, &body); err != nil {
		roomError(w, 400, "bad request")
		return
	}
	listing, ok := sanitizeRoom(code, body)
	if !ok {
		roomError(w, 400, "invalid room listing")
		return
	}
	d.mu.Lock()
	d.rooms[code] = roomEntry{listing, time.Now()}
	d.mu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}

func sanitizeRoom(code string, body map[string]any) (roomListing, bool) {
	name, nameOK := body["name"].(string)
	phase, phaseOK := body["phase"].(string)
	if !nameOK || !phaseOK || body["code"] != code || (phase != "lobby" && phase != "playing" && phase != "ended") {
		return roomListing{}, false
	}
	if v, ok := body["visibility"]; ok && v != "public" {
		return roomListing{}, false
	}
	net := "lan"
	if v, ok := body["net"]; ok {
		var valid bool
		net, valid = v.(string)
		if !valid || (net != "lan" && net != "internet") {
			return roomListing{}, false
		}
	}
	number := func(key string, max int) (int, bool) {
		v, ok := body[key].(float64)
		if !ok || math.IsNaN(v) || math.IsInf(v, 0) {
			return 0, false
		}
		return int(math.Max(0, math.Min(float64(max), math.Floor(v+0.5)))), true
	}
	players, ok1 := number("players", 8)
	maxPlayers, ok2 := number("maxPlayers", 8)
	maxScore, ok3 := number("maxScore", 1000)
	if !ok1 || !ok2 || !ok3 {
		return roomListing{}, false
	}
	if maxPlayers < 1 {
		maxPlayers = 1
	}
	if maxScore < 1 {
		maxScore = 1
	}
	choose := func(key, fallback string, allowed ...string) string {
		v, _ := body[key].(string)
		for _, a := range allowed {
			if v == a {
				return v
			}
		}
		return fallback
	}
	runes := []rune(name)
	if len(runes) > 40 {
		name = string(runes[:40])
	}
	return roomListing{Code: code, Name: name, Phase: phase, Net: net, Visibility: "public", Players: players, MaxPlayers: maxPlayers, MaxScore: maxScore, Mode: choose("mode", "tdm", "tdm", "ffa", "bomb"), Map: choose("map", "downtown", "downtown", "foundry", "courtyard", "bunker", "jungle"), Camera: choose("camera", "free", "free", "tpp", "fpp")}, true
}
