package maps

import "math"

// Rectangles use strict edges, matching the authoritative TypeScript geometry.
type rect struct{ minX, maxX, minZ, maxZ float64 }

func (r rect) Contains(x, z float64) bool {
	return x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ
}

func subtractRect(r, opening rect) []rect {
	x0, x1 := math.Max(r.minX, opening.minX), math.Min(r.maxX, opening.maxX)
	z0, z1 := math.Max(r.minZ, opening.minZ), math.Min(r.maxZ, opening.maxZ)
	if x0 >= x1 || z0 >= z1 {
		return []rect{r}
	}
	result := make([]rect, 0, 4)
	if r.minZ < z0 {
		result = append(result, rect{r.minX, r.maxX, r.minZ, z0})
	}
	if z1 < r.maxZ {
		result = append(result, rect{r.minX, r.maxX, z1, r.maxZ})
	}
	if r.minX < x0 {
		result = append(result, rect{r.minX, x0, z0, z1})
	}
	if x1 < r.maxX {
		result = append(result, rect{x1, r.maxX, z0, z1})
	}
	return result
}

type slab struct {
	x, z, width, depth, Base, Top float64
	openings                      []rect
}

func (s slab) bounds() rect {
	return rect{s.x - s.width/2, s.x + s.width/2, s.z - s.depth/2, s.z + s.depth/2}
}
func (s slab) Contains(x, z float64) bool {
	if !s.bounds().Contains(x, z) {
		return false
	}
	for _, o := range s.openings {
		if o.Contains(x, z) {
			return false
		}
	}
	return true
}
func (s slab) sections() []rect {
	result := []rect{s.bounds()}
	for _, o := range s.openings {
		next := make([]rect, 0, len(result))
		for _, r := range result {
			next = append(next, subtractRect(r, o)...)
		}
		result = next
	}
	return result
}

type ramp struct {
	rect
	yMin, yMax float64
	axis       string
	reverse    bool
}

func (r ramp) height(x, z float64) float64 {
	t := (z - r.minZ) / (r.maxZ - r.minZ)
	if r.axis == "x" {
		t = (x - r.minX) / (r.maxX - r.minX)
	}
	if r.reverse {
		t = 1 - t
	}
	return r.yMin + (r.yMax-r.yMin)*math.Max(0, math.Min(1, t))
}

type geometryBox struct {
	rect
	Y0, Y1 float64
	noTop  bool
}
type geometryCylinder struct{ X, Z, Radius, Y0, Y1 float64 }
type wall struct{ X, Z, Width, Depth, Y0, Y1 float64 }
type roomGeometry struct {
	Slabs     []slab
	ramps     []ramp
	pits      []rect
	Boxes     []geometryBox
	Cylinders []geometryCylinder
	Walls     []wall
}

func (g roomGeometry) Blocked(x, y, z, radius float64) bool {
	head := y + 1.8
	for _, s := range g.Slabs {
		if s.Contains(x, z) && y < s.Top-0.3 && head > s.Base {
			return true
		}
	}
	for _, r := range g.ramps {
		if x >= r.minX-radius && x <= r.maxX+radius && z >= r.minZ-radius && z <= r.maxZ+radius && y < r.height(x, z)-0.35 && head > math.Min(r.yMin, r.yMax)-0.2 {
			return true
		}
	}
	for _, b := range g.Boxes {
		if y < b.Y1-0.3 && head > b.Y0 && x > b.minX-radius && x < b.maxX+radius && z > b.minZ-radius && z < b.maxZ+radius {
			return true
		}
	}
	for _, c := range g.Cylinders {
		if y < c.Y1-0.3 && head > c.Y0 && math.Hypot(x-c.X, z-c.Z) < c.Radius+radius {
			return true
		}
	}
	for _, w := range g.Walls {
		if y < w.Y1-0.05 && head > w.Y0 && math.Abs(x-w.X) < w.Width/2+radius && math.Abs(z-w.Z) < w.Depth/2+radius {
			return true
		}
	}
	return false
}

func (g roomGeometry) Ground(x, z, y float64) float64 {
	best := 0.0
	if y < -0.5 {
		best = math.Inf(-1)
	}
	for _, pit := range g.pits {
		if pit.Contains(x, z) {
			best = math.Inf(-1)
			break
		}
	}
	reach := y + 0.6
	for _, s := range g.Slabs {
		if s.Top <= reach && s.Top > best && s.Contains(x, z) {
			best = s.Top
		}
	}
	for _, b := range g.Boxes {
		if !b.noTop && b.Y1 <= reach && b.Y1 > best && b.Contains(x, z) {
			best = b.Y1
		}
	}
	for _, c := range g.Cylinders {
		if c.Y1 <= reach && c.Y1 > best && math.Hypot(x-c.X, z-c.Z) <= c.Radius {
			best = c.Y1
		}
	}
	for _, r := range g.ramps {
		if r.Contains(x, z) {
			h := r.height(x, z)
			if h <= reach && h > best {
				best = h
			}
		}
	}
	for _, w := range g.Walls {
		if w.Y1 <= reach && w.Y1 > best && math.Abs(x-w.X) < w.Width/2 && math.Abs(z-w.Z) < w.Depth/2 {
			best = w.Y1
		}
	}
	if math.IsInf(best, -1) {
		return 0
	}
	return best
}
