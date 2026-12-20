package game

import "time"

type gameRound struct {
	number, attackers int
	phase             string
	endsAt            time.Time
	bomb              any
	winner            *int
	reason            any
}

func (r *gameRoom) roundSnapshot(now time.Time) any {
	if r.round == nil {
		return nil
	}
	remaining := r.round.endsAt.Sub(now).Milliseconds()
	if remaining < 0 {
		remaining = 0
	}
	var action any
	for i := range r.players {
		p := &r.players[i]
		if p.action != nil && p.action.kind != "revive" {
			left := p.action.endsAt.Sub(now).Milliseconds()
			if left < 0 {
				left = 0
			}
			action = map[string]any{"kind": p.action.kind, "player": p.id, "remainingMs": left}
			break
		}
	}
	return roundState{Number: r.round.number, Attackers: r.round.attackers, Phase: r.round.phase, RemainingMS: remaining, Wins: r.scores, Sites: r.gameMap.ResolvedBombSites(), Bomb: r.round.bomb, Action: action, Winner: r.round.winner, Reason: r.round.reason}
}

func (r *gameRoom) broadcastRound(now time.Time) {
	if r.round != nil {
		r.broadcast(map[string]any{"t": "round", "round": r.roundSnapshot(now)})
	}
}

func (r *gameRoom) startRound(number, attackers int, now time.Time) {
	r.round = &gameRound{number: number, attackers: attackers, phase: "pre", endsAt: now.Add(5 * time.Second)}
	hadWeapons, hadGrenades := len(r.weaponDrops) > 0, len(r.grenadeDrops) > 0
	r.weaponDrops = nil
	r.grenadeDrops = nil
	if hadWeapons {
		r.broadcastWeaponDrops()
	}
	if hadGrenades {
		r.broadcastGrenadeDrops()
	}
	r.broadcastRound(now)
	r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
}

func (r *gameRoom) endRound(winner int, reason string, now time.Time) {
	if r.round == nil || (r.round.phase != "live" && r.round.phase != "planted") {
		return
	}
	r.round.phase = "post"
	r.round.endsAt = now.Add(6 * time.Second)
	r.round.winner = &winner
	r.round.reason = reason
	r.scores[winner]++
	for i := range r.players {
		r.cancelAction(&r.players[i], now, false)
	}
	r.broadcastRound(now)
	r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
}

func (r *gameRoom) tickRound(now time.Time) {
	round := r.round
	if round == nil || now.Before(round.endsAt) {
		return
	}
	switch round.phase {
	case "pre":
		round.phase = "live"
		round.endsAt = now.Add(5 * time.Minute)
		r.broadcastRound(now)
		r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
	case "live":
		r.endRound(1-round.attackers, "time", now)
	case "planted":
		r.endRound(round.attackers, "detonated", now)
	case "post":
		if r.scores[0] >= 3 || r.scores[1] >= 3 || round.number >= 5 {
			winner := 1 - round.attackers
			if r.scores[0] > r.scores[1] {
				winner = 0
			} else if r.scores[1] > r.scores[0] {
				winner = 1
			}
			r.phase = "ended"
			for i := range r.players {
				r.players[i].info.Ready = false
				r.players[i].respawnAt = time.Time{}
			}
			r.broadcast(map[string]any{"t": "end", "winner": winner, "scores": r.scores})
			r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
		} else {
			for i := range r.players {
				p := &r.players[i]
				p.info.Alive = true
				p.info.Downed = false
				p.hp = 100
				p.armor = 100
				p.plates = 2
				p.action = nil
				p.pose = nil
				p.revision++
				p.loadoutUntil = now.Add(15 * time.Second)
				p.grenades = [2]int{2, 2}
				r.resetInventory(p)
			}
			r.startRound(round.number+1, 1-round.attackers, now)
			r.spawnAll(now)
		}
	}
}
