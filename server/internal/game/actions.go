package game

import (
	"math"
	"time"

	"shooty/server/internal/maps"
)

type holdAction struct {
	kind, target string
	endsAt       time.Time
}

func (r *gameRoom) member(id string) *gameMember {
	for i := range r.players {
		if r.players[i].id == id {
			return &r.players[i]
		}
	}
	return nil
}

func (r *gameRoom) hasReviver(id string) bool {
	for i := range r.players {
		if a := r.players[i].action; a != nil && a.kind == "revive" && a.target == id {
			return true
		}
	}
	return false
}

func distance(a, b map[string]any) float64 {
	ax, _ := a["x"].(float64)
	ay, _ := a["y"].(float64)
	az, _ := a["z"].(float64)
	bx, _ := b["x"].(float64)
	by, _ := b["y"].(float64)
	bz, _ := b["z"].(float64)
	return math.Sqrt(math.Pow(ax-bx, 2) + math.Pow(ay-by, 2) + math.Pow(az-bz, 2))
}

func (r *gameRoom) siteAt(pose map[string]any, slack float64) *maps.BombSite {
	x, _ := pose["x"].(float64)
	z, _ := pose["z"].(float64)
	for _, site := range r.gameMap.ResolvedBombSites() {
		if math.Hypot(x-site.X, z-site.Z) <= site.Radius+slack {
			return &site
		}
	}
	return nil
}

func (r *gameRoom) actionValid(player *gameMember, action *holdAction, slack float64) bool {
	if r.phase != "playing" || !player.info.Alive || player.info.Downed || player.pose == nil {
		return false
	}
	if action.kind == "revive" {
		target := r.member(action.target)
		return target != nil && target != player && target.info.Team == player.info.Team && target.info.Alive && target.info.Downed && target.pose != nil && distance(player.pose, target.pose) <= 2+slack
	}
	if r.config.Mode != "bomb" || r.round == nil {
		return false
	}
	if action.kind == "plant" {
		return r.round.phase == "live" && player.info.Team == r.round.attackers && r.siteAt(player.pose, slack) != nil
	}
	bomb, ok := r.round.bomb.(map[string]any)
	return action.kind == "defuse" && r.round.phase == "planted" && player.info.Team != r.round.attackers && ok && distance(player.pose, bomb) <= 2+slack
}

func (r *gameRoom) startAction(player *gameMember, message map[string]any, now time.Time) {
	if player.action != nil {
		return
	}
	kind, _ := message["kind"].(string)
	target, _ := message["target"].(string)
	if kind != "revive" && kind != "plant" && kind != "defuse" {
		return
	}
	if kind != "revive" {
		target = ""
	}
	action := &holdAction{kind: kind, target: target}
	if !r.actionValid(player, action, 0) {
		return
	}
	if kind == "revive" {
		for i := range r.players {
			if a := r.players[i].action; a != nil && a.kind == "revive" && a.target == target {
				return
			}
		}
		downed := r.member(target)
		downed.bleedPaused = downed.bleedUntil.Sub(now)
		if downed.bleedPaused < 0 {
			downed.bleedPaused = 0
		}
		action.endsAt = now.Add(5 * time.Second)
		player.action = action
		player.poseDirty = true
		r.broadcast(map[string]any{"t": "revive", "target": target, "reviver": player.id, "remainingMs": 5000})
		return
	}
	for i := range r.players {
		if a := r.players[i].action; a != nil && a.kind != "revive" {
			return
		}
	}
	duration := 4 * time.Second
	if kind == "defuse" {
		duration = 7 * time.Second
	}
	action.endsAt = now.Add(duration)
	player.action = action
	player.poseDirty = true
	r.broadcastRound(now)
}

func (r *gameRoom) cancelAction(player *gameMember, now time.Time, announce bool) {
	action := player.action
	if action == nil {
		return
	}
	player.action = nil
	player.poseDirty = true
	if action.kind != "revive" {
		if announce {
			r.broadcastRound(now)
		}
		return
	}
	remaining := time.Duration(0)
	if target := r.member(action.target); target != nil {
		remaining = target.bleedPaused
		target.bleedUntil = now.Add(remaining)
		target.bleedPaused = 0
	}
	if announce {
		r.broadcast(map[string]any{"t": "revive", "target": action.target, "reviver": nil, "remainingMs": remaining.Milliseconds()})
	}
}

func (r *gameRoom) tickActions(now time.Time) {
	for i := range r.players {
		p := &r.players[i]
		a := p.action
		if a == nil {
			continue
		}
		if !r.actionValid(p, a, .75) {
			r.cancelAction(p, now, true)
			continue
		}
		if now.Before(a.endsAt) {
			continue
		}
		p.action = nil
		p.poseDirty = true
		switch a.kind {
		case "revive":
			target := r.member(a.target)
			if target == nil {
				continue
			}
			target.info.Downed = false
			target.hp = 50
			target.armor = 0
			target.lastDamage = now
			target.bleedPaused = 0
			target.poseDirty = true
			r.broadcast(map[string]any{"t": "revived", "target": target.id, "reviver": p.id, "hp": 50})
			r.sendVitals(target, now)
			r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
		case "defuse":
			r.endRound(1-r.round.attackers, "defused", now)
		case "plant":
			site := r.siteAt(p.pose, .75)
			if site == nil {
				continue
			}
			r.round.phase = "planted"
			r.round.endsAt = now.Add(90 * time.Second)
			r.round.bomb = map[string]any{"site": site.ID, "x": p.pose["x"], "y": p.pose["y"], "z": p.pose["z"]}
			r.broadcastRound(now)
			r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
		}
	}
}
