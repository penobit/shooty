package main

import "math"

// Rectangles use strict edges, matching the authoritative TypeScript geometry.
type rect struct{ minX, maxX, minZ, maxZ float64 }

func (r rect) contains(x, z float64) bool {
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
	x, z, width, depth, base, top float64
	openings                      []rect
}

func (s slab) bounds() rect {
	return rect{s.x - s.width/2, s.x + s.width/2, s.z - s.depth/2, s.z + s.depth/2}
}
func (s slab) contains(x, z float64) bool {
	if !s.bounds().contains(x, z) {
		return false
	}
	for _, o := range s.openings {
		if o.contains(x, z) {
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
	y0, y1 float64
	noTop  bool
}
type geometryCylinder struct{ x, z, radius, y0, y1 float64 }
type wall struct{ x, z, width, depth, y0, y1 float64 }
type roomGeometry struct {
	slabs     []slab
	ramps     []ramp
	pits      []rect
	boxes     []geometryBox
	cylinders []geometryCylinder
	walls     []wall
}

func (g roomGeometry) blocked(x, y, z, radius float64) bool {
	head := y + 1.8
	for _, s := range g.slabs {
		if s.contains(x, z) && y < s.top-0.3 && head > s.base {
			return true
		}
	}
	for _, r := range g.ramps {
		if x >= r.minX-radius && x <= r.maxX+radius && z >= r.minZ-radius && z <= r.maxZ+radius && y < r.height(x, z)-0.35 && head > math.Min(r.yMin, r.yMax)-0.2 {
			return true
		}
	}
	for _, b := range g.boxes {
		if y < b.y1-0.3 && head > b.y0 && x > b.minX-radius && x < b.maxX+radius && z > b.minZ-radius && z < b.maxZ+radius {
			return true
		}
	}
	for _, c := range g.cylinders {
		if y < c.y1-0.3 && head > c.y0 && math.Hypot(x-c.x, z-c.z) < c.radius+radius {
			return true
		}
	}
	for _, w := range g.walls {
		if y < w.y1-0.05 && head > w.y0 && math.Abs(x-w.x) < w.width/2+radius && math.Abs(z-w.z) < w.depth/2+radius {
			return true
		}
	}
	return false
}

func (g roomGeometry) ground(x, z, y float64) float64 {
	best := 0.0
	if y < -0.5 {
		best = math.Inf(-1)
	}
	for _, pit := range g.pits {
		if pit.contains(x, z) {
			best = math.Inf(-1)
			break
		}
	}
	reach := y + 0.6
	for _, s := range g.slabs {
		if s.top <= reach && s.top > best && s.contains(x, z) {
			best = s.top
		}
	}
	for _, b := range g.boxes {
		if !b.noTop && b.y1 <= reach && b.y1 > best && b.contains(x, z) {
			best = b.y1
		}
	}
	for _, c := range g.cylinders {
		if c.y1 <= reach && c.y1 > best && math.Hypot(x-c.x, z-c.z) <= c.radius {
			best = c.y1
		}
	}
	for _, r := range g.ramps {
		if r.contains(x, z) {
			h := r.height(x, z)
			if h <= reach && h > best {
				best = h
			}
		}
	}
	for _, w := range g.walls {
		if w.y1 <= reach && w.y1 > best && math.Abs(x-w.x) < w.width/2 && math.Abs(z-w.z) < w.depth/2 {
			best = w.y1
		}
	}
	if math.IsInf(best, -1) {
		return 0
	}
	return best
}
