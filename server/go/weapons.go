package main

import "math"

type weaponInventory struct {
	slots         [2]string
	ammo          [2]int
	equipped      string
	customization [2]map[string]any
}
type weaponDrop struct {
	ID            int            `json:"id"`
	Weapon        string         `json:"weapon"`
	Ammo          int            `json:"ammo"`
	Customization map[string]any `json:"customization,omitempty"`
	X             float64        `json:"x"`
	Y             float64        `json:"y"`
	Z             float64        `json:"z"`
	Yaw           float64        `json:"yaw"`
	owner         string
}
type grenadeDrop struct {
	ID    int     `json:"id"`
	Kind  string  `json:"kind"`
	Count int     `json:"count"`
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	Z     float64 `json:"z"`
}

func weaponSlot(weapon string) int {
	if firearms[weapon].category == "pistol" {
		return 0
	}
	return 1
}

func (r *gameRoom) resetInventory(p *gameMember) {
	p.inventory = nil
	if p.info.Loadout == nil {
		return
	}
	primary, _ := p.info.Loadout["primary"].(string)
	secondary, _ := p.info.Loadout["secondary"].(string)
	inv := &weaponInventory{slots: [2]string{secondary, primary}, equipped: primary}
	builds, _ := p.info.Loadout["customization"].(map[string]any)
	for i, slot := range []string{"secondary", "primary"} {
		inv.customization[i], _ = builds[slot].(map[string]any)
		size := float64(firearms[inv.slots[i]].magazine)
		if inv.customization[i]["magazine"] == "extended" {
			size *= 1.5
		}
		inv.ammo[i] = int(math.Ceil(size))
	}
	p.inventory = inv
}

func nonnegativeInt(v any) (int, bool) {
	n, ok := v.(float64)
	if !ok || n < 0 || n > 9007199254740991 || math.Trunc(n) != n {
		return 0, false
	}
	return int(n), true
}

func (r *gameRoom) updateInventoryFromPose(p *gameMember, pose map[string]any, value any) {
	w, ok := value.(map[string]any)
	if !ok {
		r.authorizePoseWeapon(p, pose)
		return
	}
	revision, valid := nonnegativeInt(w["revision"])
	if !valid || revision != p.revision {
		r.authorizePoseWeapon(p, pose)
		return
	}
	ammo, valid := w["ammo"].([]any)
	if !valid || len(ammo) < 2 {
		r.authorizePoseWeapon(p, pose)
		return
	}
	a0, ok0 := nonnegativeInt(ammo[0])
	a1, ok1 := nonnegativeInt(ammo[1])
	if !ok0 || !ok1 {
		r.authorizePoseWeapon(p, pose)
		return
	}
	loadout, ok := w["loadout"].(map[string]any)
	if !ok || !validLoadout(loadout) {
		r.authorizePoseWeapon(p, pose)
		return
	}
	if p.inventory == nil {
		secondary, _ := loadout["secondary"].(string)
		primary, _ := loadout["primary"].(string)
		p.inventory = &weaponInventory{slots: [2]string{secondary, primary}}
	}
	inv := p.inventory
	weapon, _ := pose["weapon"].(string)
	inv.equipped = ""
	if weapon == "knife" || weapon == inv.slots[0] || weapon == inv.slots[1] {
		inv.equipped = weapon
	}
	for i, n := range []int{a0, a1} {
		capacity := float64(firearms[inv.slots[i]].magazine)
		if inv.customization[i]["magazine"] == "extended" {
			capacity *= 1.5
		}
		inv.ammo[i] = int(math.Min(math.Ceil(capacity), float64(n)))
	}
	r.authorizePoseWeapon(p, pose)
}

func (r *gameRoom) authorizePoseWeapon(p *gameMember, pose map[string]any) {
	inv := p.inventory
	if inv == nil {
		return
	}
	pose["weapon"] = inv.equipped
	if inv.equipped == "" {
		pose["weapon"] = "unarmed"
	}
	if inv.equipped != "" && inv.equipped != "knife" {
		if build := inv.customization[weaponSlot(inv.equipped)]; build != nil {
			pose["customization"] = build
		}
	}
}

func poseForDrop(p map[string]any) pose {
	result := pose{x: poseNumber(p, "x"), y: poseNumber(p, "y"), z: poseNumber(p, "z"), yaw: poseNumber(p, "yaw"), pitch: poseNumber(p, "pitch"), prone: p["prone"] == true, crouched: p["crouched"] == true}
	if n, ok := p["eyeHeight"].(float64); ok {
		result.eyeHeight = &n
	}
	return result
}

func (r *gameRoom) dropWeapon(p *gameMember, weapon string, forward bool, position *dropPosition) bool {
	if p.pose == nil || p.inventory == nil || weapon == "" || weapon == "knife" {
		return false
	}
	pos := defaultDropPosition(poseForDrop(p.pose), forward)
	if position != nil {
		pos = *position
	} else {
		pos.x = poseNumber(p.pose, "x")
		pos.z = poseNumber(p.pose, "z")
		g := r.gameMap.geometry()
		if forward {
			bound := r.gameMap.Size/2 - .45
			for _, distance := range []float64{.35, .7, 1.05} {
				nx := math.Max(-bound, math.Min(bound, poseNumber(p.pose, "x")-math.Sin(pos.yaw)*distance))
				nz := math.Max(-bound, math.Min(bound, poseNumber(p.pose, "z")-math.Cos(pos.yaw)*distance))
				if g.blocked(nx, pos.y-.1, nz, .22) {
					break
				}
				pos.x, pos.z = nx, nz
			}
		}
		pos.y = g.ground(pos.x, pos.z, poseNumber(p.pose, "y")) + .1
	}
	slot := weaponSlot(weapon)
	if r.nextWeaponDrop == 0 {
		r.nextWeaponDrop = 1
	}
	drop := weaponDrop{ID: r.nextWeaponDrop, Weapon: weapon, Ammo: p.inventory.ammo[slot], Customization: p.inventory.customization[slot], X: pos.x, Y: pos.y, Z: pos.z, Yaw: pos.yaw}
	r.nextWeaponDrop++
	if forward && walkingOverDrop(poseForDrop(p.pose), pos) {
		drop.owner = p.id
	}
	if len(r.weaponDrops) >= 128 {
		r.weaponDrops = r.weaponDrops[1:]
	}
	r.weaponDrops = append(r.weaponDrops, drop)
	return true
}

func (r *gameRoom) weaponAction(p *gameMember, message map[string]any) {
	revision, ok := nonnegativeInt(message["revision"])
	automatic, autoOK := message["automatic"].(bool)
	if !ok || !autoOK {
		return
	}
	var targetID *int
	if message["targetId"] != nil {
		id, valid := nonnegativeInt(message["targetId"])
		if !valid {
			return
		}
		targetID = &id
	} else if automatic {
		return
	}
	var change any
	if revision == p.revision && r.phase == "playing" && p.info.Alive && !p.info.Downed && p.pose != nil && p.inventory != nil {
		inv := p.inventory
		var picked any
		changed := false
		if targetID != nil {
			index := -1
			for i, d := range r.weaponDrops {
				if d.ID == *targetID {
					index = i
					break
				}
			}
			if index >= 0 {
				d := r.weaponDrops[index]
				slot := weaponSlot(d.Weapon)
				pos := dropPosition{d.X, d.Y, d.Z, d.Yaw}
				allowed := canTargetDrop(poseForDrop(p.pose), pos)
				if automatic {
					allowed = inv.slots[slot] == "" && d.owner != p.id && walkingOverDrop(poseForDrop(p.pose), pos)
				}
				if allowed && !r.dropVisible(p.pose, pos) {
					allowed = false
				}
				if allowed {
					r.weaponDrops = append(r.weaponDrops[:index], r.weaponDrops[index+1:]...)
					r.dropWeapon(p, inv.slots[slot], false, &pos)
					inv.slots[slot] = d.Weapon
					inv.ammo[slot] = d.Ammo
					inv.customization[slot] = d.Customization
					inv.equipped = d.Weapon
					picked = map[string]any{"weapon": d.Weapon, "ammo": d.Ammo}
					if d.Customization != nil {
						picked.(map[string]any)["customization"] = d.Customization
					}
					changed = true
				}
			}
		} else if inv.equipped != "" && inv.equipped != "knife" {
			slot := weaponSlot(inv.equipped)
			r.dropWeapon(p, inv.equipped, true, nil)
			inv.slots[slot] = ""
			inv.ammo[slot] = 0
			inv.customization[slot] = nil
			inv.equipped = inv.slots[1]
			if inv.equipped == "" {
				inv.equipped = inv.slots[0]
			}
			if inv.equipped == "" {
				inv.equipped = "knife"
			}
			changed = true
		}
		if changed {
			p.revision++
			p.pose["weapon"] = inv.equipped
			delete(p.pose, "customization")
			if inv.equipped != "knife" {
				if build := inv.customization[weaponSlot(inv.equipped)]; build != nil {
					p.pose["customization"] = build
				}
			}
			p.poseDirty = true
			slots := []any{nil, nil}
			for i, s := range inv.slots {
				if s != "" {
					slots[i] = s
				}
			}
			change = map[string]any{"slots": slots, "equipped": inv.equipped, "pickedUp": picked}
			r.broadcastWeaponDrops()
		}
	}
	r.send(p, map[string]any{"t": "weaponAction", "revision": p.revision, "change": change})
}

// Approximate line of sight against the map's collision geometry. Rendering-specific prop
// meshes still need parity with the TypeScript raycaster before enabling the Go server.
func (r *gameRoom) dropVisible(p map[string]any, d dropPosition) bool {
	x, y, z := poseNumber(p, "x"), eyeY(p), poseNumber(p, "z")
	dx, dy, dz := d.x-x, d.y-y, d.z-z
	length := math.Sqrt(dx*dx + dy*dy + dz*dz)
	if length <= .025 {
		return true
	}
	g := r.gameMap.geometry()
	steps := int(math.Ceil((length - .025) / .1))
	for i := 1; i < steps; i++ {
		t := float64(i) / float64(steps)
		px, py, pz := x+dx*t, y+dy*t, z+dz*t
		for _, w := range g.walls {
			if py > w.y0 && py < w.y1 && math.Abs(px-w.x) < w.width/2 && math.Abs(pz-w.z) < w.depth/2 {
				return false
			}
		}
		for _, s := range g.slabs {
			if py > s.base && py < s.top && s.contains(px, pz) {
				return false
			}
		}
		for _, b := range g.boxes {
			if py > b.y0 && py < b.y1 && b.contains(px, pz) {
				return false
			}
		}
		for _, c := range g.cylinders {
			if py > c.y0 && py < c.y1 && math.Hypot(px-c.x, pz-c.z) < c.radius {
				return false
			}
		}
	}
	return true
}

func (r *gameRoom) broadcastWeaponDrops() {
	drops := append([]weaponDrop{}, r.weaponDrops...)
	r.broadcast(map[string]any{"t": "weaponDrops", "drops": drops})
}

func (r *gameRoom) addGrenadeDrop(kind string, count int, x, y, z float64) {
	if count <= 0 {
		return
	}
	if len(r.grenadeDrops) >= 128 {
		r.grenadeDrops = r.grenadeDrops[1:]
	}
	r.grenadeDrops = append(r.grenadeDrops, grenadeDrop{r.nextGrenadeDrop, kind, count, x, y, z})
	r.nextGrenadeDrop++
}

func (r *gameRoom) broadcastGrenadeDrops() {
	r.broadcast(map[string]any{"t": "grenadeDrops", "drops": append([]grenadeDrop{}, r.grenadeDrops...)})
}

func (r *gameRoom) pickupGrenade(p *gameMember, message map[string]any) {
	id, ok := nonnegativeInt(message["id"])
	automatic, autoOK := message["automatic"].(bool)
	if !ok || !autoOK || p.pose == nil || r.phase != "playing" || !p.info.Alive || p.info.Downed || (r.round != nil && r.round.phase == "pre") {
		return
	}
	index := -1
	for i, d := range r.grenadeDrops {
		if d.ID == id {
			index = i
			break
		}
	}
	if index < 0 {
		return
	}
	drop := r.grenadeDrops[index]
	if math.Hypot(poseNumber(p.pose, "x")-drop.X, poseNumber(p.pose, "z")-drop.Z) >= 1.5 || math.Abs(poseNumber(p.pose, "y")-drop.Y) >= 1.5 {
		return
	}
	slot := 1
	if drop.Kind == "explosive" {
		slot = 0
	}
	matches := slot == 0 || drop.Kind == p.grenadeKind
	if !matches && automatic {
		return
	}
	if matches && p.grenades[slot] >= 2 {
		return
	}
	if !matches {
		r.addGrenadeDrop(p.grenadeKind, p.grenades[1], drop.X, drop.Y, drop.Z)
		p.grenadeKind = drop.Kind
		p.grenades[1] = 0
	}
	taken := 2 - p.grenades[slot]
	if taken > drop.Count {
		taken = drop.Count
	}
	p.grenades[slot] += taken
	drop.Count -= taken
	if drop.Count == 0 {
		r.grenadeDrops = append(r.grenadeDrops[:index], r.grenadeDrops[index+1:]...)
	} else {
		r.grenadeDrops[index] = drop
	}
	r.send(p, map[string]any{"t": "grenadeInventory", "explosive": p.grenades[0], "secondary": p.grenades[1], "kind": p.grenadeKind})
	r.broadcastGrenadeDrops()
}

func (r *gameRoom) ping(p *gameMember, message map[string]any) {
	if r.phase != "playing" || !p.info.Alive {
		return
	}
	target, ok := message["target"].(map[string]any)
	if !ok {
		return
	}
	clean := make(map[string]any)
	switch target["kind"] {
	case "enemy":
		id, ok := target["id"].(string)
		if !ok || id == "" {
			return
		}
		enemy := r.member(id)
		if enemy == nil || !enemy.info.Alive || enemy == p || (r.config.Mode != "ffa" && enemy.info.Team == p.info.Team) || enemy.pose == nil {
			return
		}
		clean["kind"] = "enemy"
		clean["id"] = id
	case "place":
		if p.pose == nil {
			return
		}
		clean["kind"] = "place"
		for _, key := range []string{"x", "y", "z"} {
			n, ok := boundedNumber(target[key], 10000)
			if !ok {
				return
			}
			clean[key] = n
		}
		if distance(p.pose, clean) > 150 {
			return
		}
	default:
		return
	}
	out := map[string]any{"t": "ping", "player": p.id, "target": clean}
	if r.config.Mode == "ffa" {
		r.send(p, out)
		return
	}
	for i := range r.players {
		if r.players[i].info.Team == p.info.Team {
			r.send(&r.players[i], out)
		}
	}
}
