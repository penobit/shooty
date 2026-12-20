package game

import (
	"math"
	"strings"
	"unicode/utf16"
)

// cleanName follows JavaScript's UTF-16 slice semantics.
func cleanName(value any) string {
	name, ok := value.(string)
	if !ok {
		return "Player"
	}
	name = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 || r == '<' || r == '>' {
			return -1
		}
		return r
	}, name)
	name = strings.TrimSpace(name)
	units := utf16.Encode([]rune(name))
	if len(units) > 16 {
		units = units[:16]
	}
	name = string(utf16.Decode(units))
	if name == "" {
		return "Player"
	}
	return name
}

func boundedNumber(value any, limit float64) (float64, bool) {
	n, ok := value.(float64)
	if !ok || math.IsInf(n, 0) || math.IsNaN(n) {
		return 0, false
	}
	return math.Max(-limit, math.Min(limit, n)), true
}

func parseTeam(value any) (int, bool) {
	n, ok := value.(float64)
	if !ok || (n != 0 && n != 1) {
		return 0, false
	}
	return int(n), true
}

func parsePose(value any) (map[string]any, bool) {
	v, ok := value.(map[string]any)
	if !ok {
		return nil, false
	}
	result := make(map[string]any)
	for _, key := range []string{"x", "y", "z", "yaw", "pitch"} {
		limit := 10000.0
		if key == "yaw" || key == "pitch" {
			limit = 1e6
		}
		n, valid := boundedNumber(v[key], limit)
		if !valid {
			return nil, false
		}
		result[key] = n
	}
	weapon, ok := v["weapon"].(string)
	if !ok || weapon == "" {
		return nil, false
	}
	units := utf16.Encode([]rune(weapon))
	if len(units) > 32 {
		weapon = string(utf16.Decode(units[:32]))
	}
	result["weapon"] = weapon
	if eye, ok := boundedNumber(v["eyeHeight"], 1.65); ok {
		result["eyeHeight"] = math.Max(.4, eye)
	}
	for _, key := range []string{"moving", "sprinting", "crouched", "prone", "sliding"} {
		result[key] = v[key] == true
	}
	if validCustomization(v["customization"]) {
		result["customization"] = v["customization"]
	}
	if view, ok := parseView(v["view"]); ok {
		result["view"] = view
	}
	if tr, ok := v["traversal"].(map[string]any); ok {
		kind, _ := tr["kind"].(string)
		t, valid := boundedNumber(tr["t"], 1e6)
		if valid && (kind == "vault" || kind == "climb" || kind == "window") {
			result["traversal"] = map[string]any{"kind": kind, "t": math.Max(0, math.Min(1, t))}
		}
	}
	if v["downed"] == true {
		result["downed"] = true
	}
	if action, ok := v["action"].(string); ok && (action == "revive" || action == "plant" || action == "defuse") {
		result["action"] = action
	}
	return result, true
}

func parseView(value any) (map[string]any, bool) {
	v, ok := value.(map[string]any)
	if !ok {
		return nil, false
	}
	out := make(map[string]any)
	for key, limit := range map[string]float64{"position": 5, "rotation": 10, "cameraOffset": 5, "cameraRotation": 1e6} {
		vector, ok := v[key].([]any)
		if !ok || len(vector) != 3 {
			return nil, false
		}
		var result [3]float64
		for i, item := range vector {
			n, valid := boundedNumber(item, limit)
			if !valid {
				return nil, false
			}
			result[i] = n
		}
		out[key] = result
	}
	for key, limit := range map[string]float64{"fov": 120, "ads": 1, "reload": 1, "bolt": 1, "knifeSwing": 1, "hand": 1} {
		n, valid := boundedNumber(v[key], limit)
		if !valid {
			return nil, false
		}
		switch key {
		case "fov":
			n = math.Max(5, n)
		case "hand":
			if n < 0 {
				n = -1
			} else {
				n = 1
			}
		default:
			n = math.Max(0, n)
		}
		out[key] = n
	}
	for _, key := range []string{"visible", "reloadBolt"} {
		b, ok := v[key].(bool)
		if !ok {
			return nil, false
		}
		out[key] = b
	}
	if grenade, ok := v["grenade"].(map[string]any); ok {
		kind, _ := grenade["kind"].(string)
		n, valid := boundedNumber(grenade["t"], 1)
		if valid && (kind == "explosive" || kind == "flash" || kind == "smoke") {
			out["grenade"] = map[string]any{"kind": kind, "t": math.Max(0, n)}
		}
	}
	if grip, ok := v["grip"].(map[string]any); ok {
		clean := make(map[string]any)
		valid := true
		for _, key := range []string{"obstacleTopY", "gripX", "gripZ", "dirX", "dirZ"} {
			limit := 10000.0
			if key == "dirX" || key == "dirZ" {
				limit = 1
			}
			n, ok := boundedNumber(grip[key], limit)
			if !ok {
				valid = false
				break
			}
			clean[key] = n
		}
		if valid {
			out["grip"] = clean
		}
	}
	return out, true
}
