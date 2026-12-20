package maps

import "math"

type point struct{ x, z float64 }
type BombSite struct {
	ID     string  `json:"id"`
	X      float64 `json:"x"`
	Z      float64 `json:"z"`
	Radius float64 `json:"radius"`
}

func derivedBombSites(size float64, teams [2][]point) [2]BombSite {
	centroid := func(points []point) point {
		var result point
		if len(points) == 0 {
			return result
		}
		for _, p := range points {
			result.x += p.x
			result.z += p.z
		}
		result.x /= float64(len(points))
		result.z /= float64(len(points))
		return result
	}
	a, b := centroid(teams[0]), centroid(teams[1])
	mid := point{(a.x + b.x) / 2, (a.z + b.z) / 2}
	length := math.Hypot(b.x-a.x, b.z-a.z)
	px, pz := 1.0, 0.0
	if length > 1e-6 {
		px, pz = -(b.z-a.z)/length, (b.x-a.x)/length
	}
	offset, limit := size*0.25, math.Max(0, size/2-5)
	clamp := func(v float64) float64 { return math.Max(-limit, math.Min(limit, v)) }
	return [2]BombSite{{"A", clamp(mid.x + px*offset), clamp(mid.z + pz*offset), 4}, {"B", clamp(mid.x - px*offset), clamp(mid.z - pz*offset), 4}}
}
