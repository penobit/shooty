package transport

import (
	"io/fs"
	"net/http"
	"strings"

	"shooty/server/internal/game"
)

func NewServerHandler(files fs.FS, rooms *game.GameRooms) http.Handler {
	directory := newRoomDirectory()
	directory.games = rooms
	game := newGameSocketHandler(rooms)
	voice := newVoiceSocketHandler(rooms)
	static := staticHandler(files)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/net/game":
			game.ServeHTTP(w, r)
		case r.URL.Path == "/net/voice":
			voice.ServeHTTP(w, r)
		case r.URL.Path == "/lan/rooms" || strings.HasPrefix(r.URL.Path, "/lan/rooms/"):
			directory.ServeHTTP(w, r)
		default:
			static.ServeHTTP(w, r)
		}
	})
}
