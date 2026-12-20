package game

import "testing"

func TestLoadoutValidation(t *testing.T) {
	l := map[string]any{"kit": "assault", "primary": "ar", "secondary": "pistol"}
	if !validLoadout(l) {
		t.Fatal("default loadout invalid")
	}
	l["primary"] = "sniper"
	if validLoadout(l) {
		t.Fatal("invalid primary accepted")
	}
	l["kit"] = "recon"
	if !validLoadout(l) {
		t.Fatal("recon loadout invalid")
	}
	l["grenade"] = "explosive"
	if validLoadout(l) {
		t.Fatal("invalid grenade accepted")
	}
}
