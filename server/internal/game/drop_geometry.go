package game

import "math"

type pose struct {
	x, y, z, yaw, pitch float64
	eyeHeight           *float64
	prone, crouched     bool
}
type dropPosition struct{ x, y, z, yaw float64 }

func poseEyeY(p pose) float64 {
	if p.eyeHeight != nil {
		return p.y + *p.eyeHeight
	}
	if p.prone {
		return p.y + 0.52
	}
	if p.crouched {
		return p.y + 1.05
	}
	return p.y + 1.6
}

func walkingOverDrop(p pose, d dropPosition) bool {
	return math.Hypot(p.x-d.x, p.z-d.z) <= 0.65 && math.Abs(p.y-d.y) <= 0.75
}

func canTargetDrop(p pose, d dropPosition) bool {
	dx, dy, dz := d.x-p.x, d.y-poseEyeY(p), d.z-p.z
	distance := math.Sqrt(dx*dx + dy*dy + dz*dz)
	if distance > 2.8 {
		return false
	}
	horizontal := math.Cos(p.pitch)
	projected := -dx*math.Sin(p.yaw)*horizontal + dy*math.Sin(p.pitch) - dz*math.Cos(p.yaw)*horizontal
	return projected >= distance*0.9
}

func defaultDropPosition(p pose, forward bool) dropPosition {
	distance := 0.0
	if forward {
		distance = 1.2
	}
	return dropPosition{x: p.x - math.Sin(p.yaw)*distance, y: p.y + 0.1, z: p.z - math.Cos(p.yaw)*distance, yaw: p.yaw}
}
