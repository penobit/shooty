package transport

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"shooty/server/internal/game"
)

func TestRoomDirectory(t *testing.T) {
	d := newRoomDirectory()
	request := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRecorder()
		d.ServeHTTP(r, httptest.NewRequest(method, path, strings.NewReader(body)))
		return r
	}
	body := `{"code":"AB12","name":"test","phase":"lobby","players":1,"maxPlayers":8,"maxScore":30}`
	if got := request("PUT", "/lan/rooms/AB12", body).Code; got != 204 {
		t.Fatal(got)
	}
	response := request("GET", "/lan/rooms", "")
	var rooms []game.RoomListing
	if err := json.Unmarshal(response.Body.Bytes(), &rooms); err != nil || len(rooms) != 1 || rooms[0].Mode != "tdm" {
		t.Fatalf("rooms: %s (%v)", response.Body, err)
	}
	if got := request("GET", "/lan/rooms?net=internet", "").Body.String(); strings.TrimSpace(got) != "[]" {
		t.Fatal(got)
	}
	if got := request("PUT", "/lan/rooms/BAD!", body).Code; got != 400 {
		t.Fatal(got)
	}
	if got := request("PUT", "/lan/rooms/AB12", strings.Repeat("x", 2049)).Code; got != 413 {
		t.Fatal(got)
	}
	entry := d.rooms["AB12"]
	entry.updated = time.Now().Add(-roomTTL - time.Second)
	d.rooms["AB12"] = entry
	if got := request("GET", "/lan/rooms", "").Body.String(); strings.TrimSpace(got) != "[]" {
		t.Fatal(got)
	}
}

func TestRoomDirectoryIncludesGameRoomsAndProtectsTheirCodes(t *testing.T) {
	games := game.NewGameRooms()
	games.Random = strings.NewReader("abcd")
	socket := &fakeGameSocket{}
	sendGame(t, games, socket, map[string]any{"type": "create", "mode": "lan", "name": "A", "playerId": "a", "config": map[string]any{"name": "Room", "maxScore": 30, "maxPlayers": 8}})
	code := socket.messages[0]["code"].(string)
	directory := newRoomDirectory()
	directory.games = games
	response := httptest.NewRecorder()
	directory.ServeHTTP(response, httptest.NewRequest("GET", "/lan/rooms", nil))
	var listings []game.RoomListing
	if err := json.Unmarshal(response.Body.Bytes(), &listings); err != nil || len(listings) != 1 || listings[0].Code != code {
		t.Fatal(response.Body.String(), err)
	}
	response = httptest.NewRecorder()
	directory.ServeHTTP(response, httptest.NewRequest("DELETE", "/lan/rooms/"+code, nil))
	if response.Code != 409 || !games.Has(code) {
		t.Fatal(response.Code)
	}
}
