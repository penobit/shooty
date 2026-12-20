package game

import (
	"math"

	"shooty/server/internal/maps"
)

type roomConfig struct {
	Name       string `json:"name"`
	Mode       string `json:"mode"`
	MaxScore   int    `json:"maxScore"`
	MaxPlayers int    `json:"maxPlayers"`
	Map        string `json:"map"`
	Camera     string `json:"camera"`
	Visibility string `json:"visibility"`
}

func configOf(value any) (roomConfig, bool) {
	v, ok := value.(map[string]any)
	if !ok {
		return roomConfig{}, false
	}
	name, nameOK := v["name"].(string)
	score, scoreOK := v["maxScore"].(float64)
	players, playersOK := v["maxPlayers"].(float64)
	if !nameOK || !scoreOK || !playersOK || math.IsNaN(score) || math.IsInf(score, 0) || math.IsNaN(players) || math.IsInf(players, 0) {
		return roomConfig{}, false
	}
	choice := func(key, fallback string, allowed ...string) string {
		s, _ := v[key].(string)
		for _, a := range allowed {
			if s == a {
				return s
			}
		}
		return fallback
	}
	return roomConfig{
		Name:       name,
		Mode:       choice("mode", "tdm", "tdm", "ffa", "bomb"),
		MaxScore:   int(math.Min(1000, math.Max(1, math.Floor(score)))),
		MaxPlayers: int(math.Min(8, math.Max(2, math.Floor(players)))),
		Map:        choice("map", "downtown", "downtown", "foundry", "courtyard", "bunker", "jungle"),
		Camera:     choice("camera", "free", "free", "tpp", "fpp"),
		Visibility: choice("visibility", "public", "private"),
	}, true
}

type playerInfo struct {
	ID      string         `json:"id"`
	Name    string         `json:"name"`
	Team    int            `json:"team"`
	Kills   int            `json:"kills"`
	Deaths  int            `json:"deaths"`
	Alive   bool           `json:"alive"`
	Downed  bool           `json:"downed,omitempty"`
	Ready   bool           `json:"ready,omitempty"`
	Loadout map[string]any `json:"loadout,omitempty"`
	Skin    string         `json:"skin,omitempty"`
	Bot     bool           `json:"bot,omitempty"`
}

type lobbyState struct {
	Config    roomConfig   `json:"config"`
	Players   []playerInfo `json:"players"`
	Scores    [2]int       `json:"scores"`
	Phase     string       `json:"phase"`
	Countdown any          `json:"countdownMs"`
	Round     any          `json:"round,omitempty"`
}

type roundState struct {
	Number      int             `json:"round"`
	Attackers   int             `json:"attackers"`
	Phase       string          `json:"phase"`
	RemainingMS int64           `json:"remainingMs"`
	Wins        [2]int          `json:"wins"`
	Sites       []maps.BombSite `json:"sites"`
	Bomb        any             `json:"bomb"`
	Action      any             `json:"action"`
	Winner      *int            `json:"winner"`
	Reason      any             `json:"reason"`
}

func canStartLobby(lobby lobbyState) bool {
	if lobby.Phase != "lobby" || len(lobby.Players) < 2 {
		return false
	}
	if lobby.Config.Mode == "ffa" {
		return true
	}
	var teams [2]bool
	for _, p := range lobby.Players {
		if p.Team == 0 || p.Team == 1 {
			teams[p.Team] = true
		}
	}
	return teams[0] && teams[1]
}

func pickTeam(players []playerInfo, requested *int) int {
	var counts [2]int
	for _, p := range players {
		if p.Team == 0 || p.Team == 1 {
			counts[p.Team]++
		}
	}
	if requested != nil && (*requested == 0 || *requested == 1) {
		after := counts
		after[*requested]++
		if math.Abs(float64(after[0]-after[1])) <= 1 {
			return *requested
		}
	}
	if counts[1] < counts[0] {
		return 1
	}
	return 0
}
