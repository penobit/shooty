package game

type RoomListing struct {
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
