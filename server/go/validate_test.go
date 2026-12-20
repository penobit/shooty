package main

import (
	"math"
	"testing"
)

func TestValidationHelpers(t *testing.T) {
	if got := cleanName("  <Player>\n "); got != "Player" {
		t.Fatal(got)
	}
	if got := cleanName(nil); got != "Player" {
		t.Fatal(got)
	}
	if got := cleanName("abcdefghijklmnopq"); got != "abcdefghijklmnop" {
		t.Fatal(got)
	}
	if n, ok := boundedNumber(10001.0, 10000); !ok || n != 10000 {
		t.Fatal(n, ok)
	}
	if _, ok := boundedNumber(math.Inf(1), 100); ok {
		t.Fatal("infinity accepted")
	}
	if n, ok := parseTeam(1.0); !ok || n != 1 {
		t.Fatal(n, ok)
	}
	if _, ok := parseTeam(2.0); ok {
		t.Fatal("invalid team accepted")
	}
}

func TestParsePose(t *testing.T) {
	input := map[string]any{"x": 10001.0, "y": 0.0, "z": 0.0, "yaw": 0.0, "pitch": 0.0, "weapon": "ar", "eyeHeight": 0.1, "traversal": map[string]any{"kind": "vault", "t": 2.0}}
	got, ok := parsePose(input)
	if !ok || got["x"] != 10000.0 || got["eyeHeight"] != .4 || got["moving"] != false {
		t.Fatal(got, ok)
	}
	if got["traversal"].(map[string]any)["t"] != 1.0 {
		t.Fatal(got)
	}
	delete(input, "weapon")
	if _, ok := parsePose(input); ok {
		t.Fatal("missing weapon accepted")
	}
}

func TestParseView(t *testing.T) {
	view := map[string]any{
		"position": []any{10.0, 0.0, 0.0}, "rotation": []any{0.0, 0.0, 0.0},
		"cameraOffset": []any{0.0, 0.0, 0.0}, "cameraRotation": []any{0.0, 0.0, 0.0},
		"fov": 1.0, "ads": -1.0, "reload": 0.0, "bolt": 0.0, "knifeSwing": 0.0,
		"hand": -0.5, "visible": true, "reloadBolt": false,
	}
	result, ok := parseView(view)
	if !ok || result["fov"] != 5.0 || result["ads"] != 0.0 || result["hand"] != -1.0 || result["position"].([3]float64)[0] != 5 {
		t.Fatal(result, ok)
	}
	delete(view, "visible")
	if _, ok := parseView(view); ok {
		t.Fatal("invalid view accepted")
	}
}
