package game

import (
	"math"
	"math/rand"
	"strings"
	"time"

	"shooty/server/internal/maps"
)

func (r *gameRoom) send(player *gameMember, message any) {
	if player.socket != nil {
		player.socket.Send(map[string]any{"type": "game", "message": message})
	}
}

func (r *gameRoom) sendVitals(player *gameMember, now time.Time) {
	player.lastVitals = now
	r.send(player, map[string]any{"t": "vitals", "hp": player.hp, "armor": player.armor, "plates": player.plates})
}

func (r *gameRoom) startMatch(now time.Time) {
	if r.phase != "lobby" {
		return
	}
	var names []string
	for i := range r.players {
		p := &r.players[i]
		if p.id != r.owner && !p.info.Bot && !p.info.Ready {
			names = append(names, p.info.Name)
			r.send(p, map[string]any{"t": "readyNotice", "message": "The host wants to start the match. Please ready up."})
		}
	}
	if len(names) != 0 {
		for i := range r.players {
			if r.players[i].id == r.owner {
				r.send(&r.players[i], map[string]any{"t": "readyNotice", "message": "Waiting for players to ready up: " + strings.Join(names, ", ")})
			}
		}
		return
	}
	if !canStartLobby(r.lobby()) {
		for i := range r.players {
			if r.players[i].id == r.owner {
				r.send(&r.players[i], map[string]any{"t": "readyNotice", "message": "Not enough players to start the match."})
			}
		}
		return
	}
	r.phase = "playing"
	r.scores = [2]int{}
	r.lastTick = now
	r.weaponDrops = nil
	r.grenadeDrops = nil
	r.nextWeaponDrop = 1
	r.nextGrenadeDrop = 0
	for i := range r.players {
		p := &r.players[i]
		p.info.Kills = 0
		p.info.Deaths = 0
		p.info.Alive = true
		p.info.Downed = false
		p.hp = 100
		p.armor = 100
		p.plates = 2
		p.lastDamage = time.Time{}
		p.hitTimes = nil
		p.botShotAt = time.Time{}
		p.grenades = [2]int{2, 2}
		p.grenadeKind = "flash"
		if p.info.Loadout != nil && p.info.Loadout["grenade"] == "smoke" {
			p.grenadeKind = "smoke"
		}
		p.respawnAt = time.Time{}
		p.revision = 0
		p.loadoutUntil = time.Time{}
		r.resetInventory(p)
		p.pose = nil
		p.poseDirty = false
	}
	r.broadcast(map[string]any{"t": "start"})
	if r.config.Mode == "bomb" {
		r.startRound(1, 0, now)
	} else {
		r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
	}
	r.spawnAll(now)
}

func (r *gameRoom) spawnAll(now time.Time) {
	var index [2]int
	for i := range r.players {
		p := &r.players[i]
		r.spawnPlayer(p, index[p.info.Team], now, false)
		index[p.info.Team]++
	}
}

func (r *gameRoom) spawnPlayer(p *gameMember, index int, now time.Time, respawn bool) {
	spawn, ok := r.gameMap.TeamSpawn(p.info.Team, index, rand.Float64)
	if r.config.Mode == "ffa" || !ok {
		if s, found := r.gameMap.RandomSpawn(rand.Float64); found {
			spawn = s
		} else {
			spawn = maps.FallbackSpawns[p.info.Team][index%4]
		}
	}
	if p.info.Bot {
		p.botShotAt = time.Time{}
		p.pose = map[string]any{"x": spawn.X, "y": spawn.Y, "z": spawn.Z, "yaw": spawn.Yaw, "pitch": 0.0, "moving": false, "sprinting": false, "crouched": false, "prone": false, "sliding": false, "weapon": "ar"}
		p.poseDirty = true
	}
	message := map[string]any{"t": "respawn", "id": p.id, "x": spawn.X, "y": spawn.Y, "z": spawn.Z, "yaw": spawn.Yaw, "weaponRevision": p.revision}
	if respawn || now.Before(p.loadoutUntil) {
		message["loadoutWindowMs"] = 15000
	}
	if p.info.Loadout != nil {
		message["loadout"] = []any{p.info.Loadout["secondary"], p.info.Loadout["primary"]}
	}
	r.broadcast(message)
	r.sendVitals(p, now)
}

func (r *gameRoom) returnToLobby() {
	if r.phase == "lobby" {
		return
	}
	r.phase = "lobby"
	r.round = nil
	r.scores = [2]int{}
	r.weaponDrops = nil
	r.grenadeDrops = nil
	for i := range r.players {
		p := &r.players[i]
		p.info.Kills = 0
		p.info.Deaths = 0
		p.info.Alive = true
		p.info.Downed = false
		p.info.Ready = p.info.Bot
		p.hp = 100
		p.armor = 100
		p.plates = 2
		p.pose = nil
		p.poseDirty = false
		p.inventory = nil
		p.loadoutUntil = time.Time{}
	}
	r.broadcast(map[string]any{"t": "lobby", "lobby": r.lobby()})
}

func (r *gameRoom) flushPoses() {
	if r.phase != "playing" {
		return
	}
	for i := range r.players {
		recipient := &r.players[i]
		poses := make(map[string]any)
		for j := range r.players {
			p := &r.players[j]
			if p != recipient && p.poseDirty && p.pose != nil {
				clean := make(map[string]any, len(p.pose)+2)
				for k, v := range p.pose {
					clean[k] = v
				}
				if p.info.Downed {
					clean["downed"] = true
				}
				if p.action != nil {
					clean["action"] = p.action.kind
				}
				poses[p.id] = clean
			}
		}
		if len(poses) > 0 {
			r.send(recipient, map[string]any{"t": "poses", "poses": poses})
		}
	}
	for i := range r.players {
		r.players[i].poseDirty = false
	}
}

func (g *GameRooms) Tick(now time.Time) {
	g.mu.Lock()
	defer g.mu.Unlock()
	for _, r := range g.rooms {
		if r.phase == "playing" {
			r.tickRound(now)
			r.tickActions(now)
			dt := now.Sub(r.lastTick).Seconds() * 1000
			if dt < 0 {
				dt = 0
			}
			r.lastTick = now
			r.tickBots(now, math.Min(dt, 100)/1000)
			for i := range r.players {
				p := &r.players[i]
				if !p.info.Alive || p.info.Downed || p.lastDamage.IsZero() {
					continue
				}
				hp := regenerate(p.hp, 100, now.Sub(p.lastDamage).Seconds()*1000, dt)
				if hp != p.hp {
					p.hp = hp
					if hp >= 100 || now.Sub(p.lastVitals) >= 200*time.Millisecond {
						r.sendVitals(p, now)
					}
				}
			}
			r.tickPlayers(now)
			r.flushPoses()
		}
	}
}
