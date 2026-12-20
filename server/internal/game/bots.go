package game

import (
	"math"
	"time"
)

func poseNumber(p map[string]any, key string) float64 { v, _ := p[key].(float64); return v }
func eyeY(p map[string]any) float64 {
	eye := 1.6
	if n, ok := p["eyeHeight"].(float64); ok {
		eye = n
	} else if p["prone"] == true {
		eye = .52
	} else if p["crouched"] == true {
		eye = 1.05
	}
	return poseNumber(p, "y") + eye
}

func (r *gameRoom) tickBots(now time.Time, dt float64) {
	if r.round != nil && (r.round.phase == "pre" || r.round.phase == "post") {
		return
	}
	geometry := r.gameMap.Geometry()
	for i := range r.players {
		bot := &r.players[i]
		if !bot.info.Bot || !bot.info.Alive || bot.info.Downed || bot.pose == nil {
			continue
		}
		var target *gameMember
		closest := math.Inf(1)
		for j := range r.players {
			p := &r.players[j]
			if p == bot || !p.info.Alive || p.pose == nil || (r.config.Mode != "ffa" && p.info.Team == bot.info.Team) {
				continue
			}
			d := math.Hypot(poseNumber(p.pose, "x")-poseNumber(bot.pose, "x"), poseNumber(p.pose, "z")-poseNumber(bot.pose, "z"))
			if d < closest {
				closest = d
				target = p
			}
		}
		if target == nil {
			continue
		}
		x, y, z := poseNumber(bot.pose, "x"), poseNumber(bot.pose, "y"), poseNumber(bot.pose, "z")
		dx, dz := poseNumber(target.pose, "x")-x, poseNumber(target.pose, "z")-z
		visible := true
		steps := int(math.Ceil(closest / .5))
		for j := 1; j < steps; j++ {
			t := float64(j) / float64(steps)
			if geometry.Blocked(x+dx*t, y+(poseNumber(target.pose, "y")-y)*t, z+dz*t, .35) {
				visible = false
				break
			}
		}
		moving := closest > 8 || !visible
		if moving && closest > .01 {
			step, angle := math.Min(closest, 3*dt), math.Atan2(dz, dx)
			for _, offset := range []float64{0, math.Pi / 4, -math.Pi / 4, math.Pi / 2, -math.Pi / 2} {
				nx, nz := x+math.Cos(angle+offset)*step, z+math.Sin(angle+offset)*step
				if !geometry.Blocked(nx, y, nz, .35) {
					bot.pose["x"] = nx
					bot.pose["z"] = nz
					bot.pose["y"] = geometry.Ground(nx, nz, y)
					break
				}
			}
		}
		bot.pose["yaw"] = math.Atan2(-dx, -dz)
		bot.pose["pitch"] = math.Atan2(eyeY(target.pose)-eyeY(bot.pose), math.Max(closest, .01))
		bot.pose["moving"] = moving
		bot.poseDirty = true
		if visible && closest < 20 && !now.Before(bot.botShotAt) {
			bot.botShotAt = now.Add(800 * time.Millisecond)
			length := closest
			if length == 0 {
				length = 1
			}
			r.shot(bot, map[string]any{"weapon": bot.pose["weapon"], "ox": poseNumber(bot.pose, "x"), "oy": eyeY(bot.pose), "oz": poseNumber(bot.pose, "z"), "dx": dx / length, "dy": 0.0, "dz": dz / length})
			r.hit(bot, map[string]any{"target": target.id, "damage": 22.0}, now)
			if r.phase != "playing" {
				return
			}
		}
	}
}
