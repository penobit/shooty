package game

import (
	"math"
	"time"
)

func (r *gameRoom) broadcastExcept(id string, message any) {
	for i := range r.players {
		if r.players[i].id != id {
			r.send(&r.players[i], message)
		}
	}
}

func executionPositionValid(attacker, target map[string]any) bool {
	if attacker == nil || target == nil {
		return false
	}
	ax, aok := attacker["x"].(float64)
	ay, byok := attacker["y"].(float64)
	az, azok := attacker["z"].(float64)
	aw, awok := attacker["yaw"].(float64)
	tx, tok := target["x"].(float64)
	ty, tyok := target["y"].(float64)
	tz, tzok := target["z"].(float64)
	tw, twok := target["yaw"].(float64)
	if !aok || !byok || !azok || !awok || !tok || !tyok || !tzok || !twok {
		return false
	}
	dx, dz := ax-tx, az-tz
	distance := math.Hypot(dx, dz)
	return distance >= .1 && distance <= 1.8 && math.Abs(ay-ty) <= 1 &&
		(dx*math.Sin(tw)+dz*math.Cos(tw))/distance >= .5 &&
		(dx*math.Sin(aw)+dz*math.Cos(aw))/distance >= .5
}

func (r *gameRoom) execute(attacker *gameMember, message map[string]any, now time.Time) {
	if r.phase != "playing" || (r.round != nil && r.round.phase == "pre") || !attacker.info.Alive || attacker.info.Downed || attacker.action != nil {
		return
	}
	id, ok := message["target"].(string)
	if !ok {
		return
	}
	kind, ok := message["kind"].(string)
	if !ok || (kind != "neck-snap" && kind != "kick-pistol" && kind != "knife") {
		return
	}
	target := r.member(id)
	if target == nil || target == attacker || !target.info.Alive || target.info.Downed || (r.config.Mode != "ffa" && target.info.Team == attacker.info.Team) || !executionPositionValid(attacker.pose, target.pose) {
		return
	}
	anchor := func(p map[string]any) map[string]any {
		return map[string]any{"x": p["x"], "y": p["y"], "z": p["z"], "yaw": p["yaw"]}
	}
	r.broadcast(map[string]any{"t": "execution", "attacker": attacker.id, "target": target.id, "kind": kind,
		"start": map[string]any{"attacker": anchor(attacker.pose), "target": anchor(target.pose)}})
	r.die(target, attacker, now, false)
	r.checkElimination(now)
}

func (r *gameRoom) shot(player *gameMember, message map[string]any) {
	if r.phase != "playing" || !player.info.Alive || player.info.Downed {
		return
	}
	weapon, ok := message["weapon"].(string)
	if !ok || weapon == "" {
		return
	}
	out := map[string]any{"t": "shot", "id": player.id, "weapon": weapon}
	for _, key := range []string{"ox", "oy", "oz", "dx", "dy", "dz"} {
		limit := 10000.0
		if key[0] == 'd' {
			limit = 1000
		}
		n, ok := boundedNumber(message[key], limit)
		if !ok {
			return
		}
		out[key] = n
	}
	if hand, exists := message["hand"]; exists {
		if weapon != "elites" || (hand != "left" && hand != "right") {
			return
		}
		out["hand"] = hand
	}
	r.broadcastExcept(player.id, out)
}

func (r *gameRoom) grenade(player *gameMember, message map[string]any, now time.Time) {
	if r.phase != "playing" || !player.info.Alive || player.info.Downed || (r.round != nil && r.round.phase == "pre") {
		return
	}
	kind, _ := message["kind"].(string)
	slot := 1
	if kind == "explosive" {
		slot = 0
	} else if kind != player.grenadeKind {
		return
	}
	if player.grenades[slot] <= 0 {
		return
	}
	out := map[string]any{"t": "grenade", "id": player.id, "kind": kind}
	var nums [6]float64
	for i, key := range []string{"ox", "oy", "oz", "vx", "vy", "vz"} {
		limit := 10000.0
		if i >= 3 {
			limit = 100
		}
		n, ok := boundedNumber(message[key], limit)
		if !ok {
			return
		}
		nums[i] = n
		out[key] = n
	}
	if math.Sqrt(nums[3]*nums[3]+nums[4]*nums[4]+nums[5]*nums[5]) > 20 {
		return
	}
	if player.pose != nil {
		x, _ := player.pose["x"].(float64)
		y, _ := player.pose["y"].(float64)
		z, _ := player.pose["z"].(float64)
		eye := 1.6
		if n, ok := player.pose["eyeHeight"].(float64); ok {
			eye = n
		} else if player.pose["prone"] == true {
			eye = .52
		} else if player.pose["crouched"] == true {
			eye = 1.05
		}
		if math.Sqrt(math.Pow(nums[0]-x, 2)+math.Pow(nums[1]-y-eye, 2)+math.Pow(nums[2]-z, 2)) > 3 {
			return
		}
	}
	player.grenades[slot]--
	if slot == 0 {
		player.lastHE = now
	}
	r.broadcastExcept(player.id, out)
}

func (r *gameRoom) hit(shooter *gameMember, message map[string]any, now time.Time) {
	if r.phase != "playing" || (r.round != nil && r.round.phase == "pre") {
		return
	}
	id, ok := message["target"].(string)
	if !ok || id == "" {
		return
	}
	var target *gameMember
	for i := range r.players {
		if r.players[i].id == id {
			target = &r.players[i]
			break
		}
	}
	grenade := message["grenade"] == true
	if target == nil || !target.info.Alive || (!grenade && (target == shooter || !shooter.info.Alive || shooter.info.Downed || (r.config.Mode != "ffa" && target.info.Team == shooter.info.Team))) {
		return
	}
	damage, ok := boundedNumber(message["damage"], 1e6)
	if !ok || damage < 1 {
		return
	}
	if grenade && (damage > 150 || shooter.lastHE.IsZero() || now.Sub(shooter.lastHE) > 5*time.Second) {
		return
	}
	if !grenade && shooter.inventory != nil && shooter.inventory.equipped == "knife" {
		if shooter.pose == nil {
			return
		}
		if target.pose == nil || damage > 120 {
			return
		}
		sx, _ := shooter.pose["x"].(float64)
		sy, _ := shooter.pose["y"].(float64)
		sz, _ := shooter.pose["z"].(float64)
		tx, _ := target.pose["x"].(float64)
		ty, _ := target.pose["y"].(float64)
		tz, _ := target.pose["z"].(float64)
		if math.Abs(sy-ty) > 1.5 || math.Hypot(sx-tx, sz-tz) > 2.35 {
			return
		}
	}
	active := shooter.hitTimes[:0]
	for _, t := range shooter.hitTimes {
		if now.Sub(t) < time.Second {
			active = append(active, t)
		}
	}
	shooter.hitTimes = active
	if len(active) >= 20 {
		return
	}
	shooter.hitTimes = append(active, now)
	if !grenade {
		damage = math.Min(120, damage)
	} else {
		damage = math.Min(150, damage)
	}
	if target.info.Downed {
		target.bleedHP = applyDownedDamage(target.bleedHP, damage)
		r.broadcast(map[string]any{"t": "damage", "target": target.id, "attacker": shooter.id, "hp": target.bleedHP, "zoneKill": false, "armor": 0, "downed": true})
		if target.bleedHP <= 0 {
			r.die(target, shooter, now, message["headshot"] == true)
			r.checkElimination(now)
		}
		return
	}
	result := applyDamage(vitals{target.hp, target.armor}, damage)
	target.hp = result.hp
	target.armor = result.armor
	target.lastDamage = now
	knock := target.hp <= 0 && r.config.Mode == "bomb"
	out := map[string]any{"t": "damage", "target": target.id, "attacker": shooter.id, "hp": target.hp, "zoneKill": false, "armor": target.armor}
	if result.armorBroke {
		out["armorBroke"] = true
	}
	if knock {
		out["hp"] = 100
		out["downed"] = true
	}
	r.broadcast(out)
	if target.hp > 0 {
		return
	}
	if knock {
		r.cancelAction(target, now, true)
		target.info.Downed = true
		target.bleedHP = 100
		target.bleedUntil = now.Add(30 * time.Second)
		target.downedBy = shooter.id
		target.poseDirty = true
		r.broadcast(map[string]any{"t": "downed", "victim": target.id, "attacker": shooter.id, "bleedMs": 30000})
		r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
		r.checkElimination(now)
		return
	}
	r.die(target, shooter, now, message["headshot"] == true)
	r.checkElimination(now)
}

func (r *gameRoom) checkElimination(now time.Time) {
	if r.config.Mode != "bomb" || r.phase != "playing" || r.round == nil || (r.round.phase != "live" && r.round.phase != "planted") {
		return
	}
	var up [2]bool
	for i := range r.players {
		p := &r.players[i]
		if p.info.Alive && !p.info.Downed {
			up[p.info.Team] = true
		}
	}
	for team := 0; team < 2; team++ {
		if up[team] {
			continue
		}
		for i := range r.players {
			p := &r.players[i]
			if p.info.Team == team && p.info.Alive && p.info.Downed {
				r.die(p, r.member(p.downedBy), now, false)
			}
		}
	}
	attackers := r.round.attackers
	defenders := 1 - attackers
	if !up[attackers] && r.round.phase == "planted" {
		return
	}
	if !up[defenders] {
		r.endRound(attackers, "eliminated", now)
	} else if !up[attackers] && r.round.phase == "live" {
		r.endRound(defenders, "eliminated", now)
	}
}

func (r *gameRoom) die(target, killer *gameMember, now time.Time, headshot bool) {
	r.cancelAction(target, now, true)
	for i := range r.players {
		if a := r.players[i].action; a != nil && a.kind == "revive" && a.target == target.id {
			r.cancelAction(&r.players[i], now, true)
		}
	}
	target.info.Alive = false
	target.loadoutUntil = time.Time{}
	target.info.Downed = false
	target.info.Deaths++
	target.hp = 0
	target.armor = 0
	if target.inventory != nil && r.dropWeapon(target, target.inventory.equipped, false, nil) {
		r.broadcastWeaponDrops()
	}
	if target.pose != nil {
		x, y, z := poseNumber(target.pose, "x"), poseNumber(target.pose, "y"), poseNumber(target.pose, "z")
		r.addGrenadeDrop("explosive", target.grenades[0], x-.3, y, z)
		r.addGrenadeDrop(target.grenadeKind, target.grenades[1], x+.3, y, z)
		r.broadcastGrenadeDrops()
	}
	target.pose = nil
	target.poseDirty = false
	credited := killer != nil && killer != target && (r.config.Mode == "ffa" || killer.info.Team != target.info.Team)
	if credited {
		killer.info.Kills++
		if r.config.Mode == "tdm" {
			r.scores[killer.info.Team]++
		}
	}
	killerID := target.id
	var weapon any
	if killer != nil {
		killerID = killer.id
		if killer.pose != nil {
			weapon = killer.pose["weapon"]
		}
	}
	scores := r.scores
	if r.config.Mode == "ffa" {
		scores = [2]int{}
	}
	r.broadcast(map[string]any{"t": "kill", "victim": target.id, "killer": killerID, "scores": scores, "weapon": weapon, "headshot": headshot})
	if credited && ((r.config.Mode == "tdm" && r.scores[killer.info.Team] >= r.config.MaxScore) || (r.config.Mode == "ffa" && killer.info.Kills >= r.config.MaxScore)) {
		r.phase = "ended"
		for i := range r.players {
			r.players[i].info.Ready = false
			r.players[i].respawnAt = time.Time{}
			r.players[i].action = nil
		}
		end := map[string]any{"t": "end", "winner": killer.info.Team, "scores": r.scores}
		if r.config.Mode == "ffa" {
			end["winnerId"] = killer.id
		}
		r.broadcast(end)
	} else if r.config.Mode != "bomb" {
		target.respawnAt = now.Add(3 * time.Second)
	}
	r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
}

func (r *gameRoom) tickPlayers(now time.Time) {
	for i := range r.players {
		p := &r.players[i]
		if !p.respawnAt.IsZero() && !now.Before(p.respawnAt) {
			p.respawnAt = time.Time{}
			p.info.Alive = true
			p.hp = 100
			p.armor = 100
			p.plates = 2
			p.lastDamage = time.Time{}
			p.grenades = [2]int{2, 2}
			r.resetInventory(p)
			p.revision++
			p.loadoutUntil = now.Add(15 * time.Second)
			r.spawnPlayer(p, 0, now, true)
			r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
		}
		if p.info.Downed && !r.hasReviver(p.id) && !now.Before(p.bleedUntil) {
			var killer *gameMember
			for j := range r.players {
				if r.players[j].id == p.downedBy {
					killer = &r.players[j]
					break
				}
			}
			r.die(p, killer, now, false)
		}
	}
}
