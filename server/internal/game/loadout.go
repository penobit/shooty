package game

type firearm struct {
	category string
	magazine int
}

var firearms = map[string]firearm{
	"glock": {"pistol", 20}, "usp": {"pistol", 12}, "p228": {"pistol", 13}, "pistol": {"pistol", 7}, "elites": {"pistol", 30}, "fiveseven": {"pistol", 20},
	"m3": {"shotgun", 8}, "xm1014": {"shotgun", 7},
	"mac10": {"smg", 30}, "tmp": {"smg", 30}, "mp5": {"smg", 30}, "ump45": {"smg", 25}, "p90": {"smg", 50},
	"galil": {"rifle", 35}, "famas": {"rifle", 25}, "ak47": {"rifle", 30}, "ar": {"rifle", 35}, "sg552": {"rifle", 30}, "aug": {"rifle", 30},
	"scout": {"sniper", 10}, "sniper": {"sniper", 5}, "sg550": {"sniper", 30}, "g3sg1": {"sniper", 20}, "m249": {"machinegun", 100},
}

var customizationOptions = map[string]map[string]bool{
	"camo":   values("default", "desert", "woodland", "urban", "field-moss", "bubblegum", "crimson", "shadow-slate", "glacier", "sunburst", "emerald", "amethyst"),
	"barrel": values("default", "long", "short"), "scope": values("default", "reflex", "magnified"),
	"stock": values("default", "heavy", "light", "none"), "grip": values("default", "vertical", "angled"), "magazine": values("default", "extended", "fast"),
}

func values(items ...string) map[string]bool {
	result := make(map[string]bool, len(items))
	for _, item := range items {
		result[item] = true
	}
	return result
}

func validCustomization(value any) bool {
	obj, ok := value.(map[string]any)
	if !ok {
		return false
	}
	for key, allowed := range customizationOptions {
		s, ok := obj[key].(string)
		if !ok || !allowed[s] {
			return false
		}
	}
	return true
}

func validLoadout(value any) bool {
	obj, ok := value.(map[string]any)
	if !ok {
		return false
	}
	kit, _ := obj["kit"].(string)
	primary, _ := obj["primary"].(string)
	secondary, _ := obj["secondary"].(string)
	p, ok := firearms[primary]
	if !ok {
		return false
	}
	s, ok := firearms[secondary]
	if !ok || s.category != "pistol" {
		return false
	}
	switch kit {
	case "assault":
		if p.category != "rifle" {
			return false
		}
	case "recon":
		if p.category != "sniper" {
			return false
		}
	case "engineer":
		if p.category != "smg" && p.category != "shotgun" {
			return false
		}
	case "medic":
		if p.category != "machinegun" {
			return false
		}
	default:
		return false
	}
	if grenade, exists := obj["grenade"]; exists && grenade != "flash" && grenade != "smoke" {
		return false
	}
	if custom, exists := obj["customization"]; exists {
		builds, ok := custom.(map[string]any)
		if !ok {
			return false
		}
		for slot, build := range builds {
			if (slot != "primary" && slot != "secondary") || !validCustomization(build) {
				return false
			}
		}
	}
	return true
}
