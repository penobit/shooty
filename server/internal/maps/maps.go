package maps

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
)

//go:embed maps.json
var mapJSON []byte

type mapRect struct {
	MinX float64 `json:"minX"`
	MaxX float64 `json:"maxX"`
	MinZ float64 `json:"minZ"`
	MaxZ float64 `json:"maxZ"`
}

func (r mapRect) rect() rect { return rect{r.MinX, r.MaxX, r.MinZ, r.MaxZ} }

type mapSlab struct {
	X        float64   `json:"x"`
	Z        float64   `json:"z"`
	Width    float64   `json:"width"`
	Depth    float64   `json:"depth"`
	Base     float64   `json:"base"`
	Top      float64   `json:"top"`
	Openings []mapRect `json:"openings"`
}
type mapRamp struct {
	mapRect
	Axis    string  `json:"axis"`
	YMin    float64 `json:"yMin"`
	YMax    float64 `json:"yMax"`
	Reverse bool    `json:"reverse"`
}
type mapProp struct {
	Kind  string   `json:"kind"`
	X     float64  `json:"x"`
	Z     float64  `json:"z"`
	Y     float64  `json:"y"`
	Rot   float64  `json:"rot"`
	Scale *float64 `json:"scale"`
}
type mapRail struct {
	X1 float64 `json:"x1"`
	Z1 float64 `json:"z1"`
	X2 float64 `json:"x2"`
	Z2 float64 `json:"z2"`
	Y1 float64 `json:"y1"`
	Y2 float64 `json:"y2"`
}
type mapSpawn struct {
	X   float64 `json:"x"`
	Z   float64 `json:"z"`
	Yaw float64 `json:"yaw"`
}
type MapDefinition struct {
	ID         string         `json:"id"`
	Size       float64        `json:"size"`
	Walls      [][]float64    `json:"walls"`
	Slabs      []mapSlab      `json:"slabs"`
	Ramps      []mapRamp      `json:"ramps"`
	Pits       []mapRect      `json:"pits"`
	Props      []mapProp      `json:"props"`
	Rails      []mapRail      `json:"rails"`
	TeamSpawns *[2][]mapSpawn `json:"teamSpawns"`
	BombSites  []BombSite     `json:"bombSites"`
}

func (m MapDefinition) ResolvedBombSites() []BombSite {
	if len(m.BombSites) > 0 {
		result := append([]BombSite(nil), m.BombSites...)
		for i := range result {
			if result[i].Radius == 0 {
				result[i].Radius = 4
			}
		}
		return result
	}
	var teams [2][]point
	if m.TeamSpawns != nil {
		for team, spawns := range m.TeamSpawns {
			for _, spawn := range spawns {
				teams[team] = append(teams[team], point{spawn.X, spawn.Z})
			}
		}
	} else {
		teams = [2][]point{{{-18, 18}, {-10, 20}, {-20, 10}, {-14, 14}}, {{18, -18}, {10, -20}, {20, -10}, {14, -14}}}
	}
	sites := derivedBombSites(m.Size, teams)
	return sites[:]
}

type spawnSpot struct{ X, Y, Z, Yaw float64 }

var FallbackSpawns = [2][]spawnSpot{
	{{-18, 0, 18, 0}, {-10, 0, 20, 0}, {-20, 0, 10, 0}, {-14, 0, 14, 0}},
	{{18, 0, -18, math.Pi}, {10, 0, -20, math.Pi}, {20, 0, -10, math.Pi}, {14, 0, -14, math.Pi}},
}

func (m MapDefinition) TeamSpawn(team, index int, random func() float64) (spawnSpot, bool) {
	if team < 0 || team > 1 || m.TeamSpawns == nil {
		return spawnSpot{}, false
	}
	spots := (*m.TeamSpawns)[team]
	if len(spots) == 0 {
		return spawnSpot{}, false
	}
	if index < 0 {
		index = -index
	}
	geometry := m.Geometry()
	for i := 0; i < len(spots); i++ {
		p := spots[(index+i)%len(spots)]
		x, z := p.X, p.Z
		if index >= len(spots) {
			x += (random()*2 - 1) * 1.2
			z += (random()*2 - 1) * 1.2
		}
		if !geometry.Blocked(x, 0, z, .6) {
			return spawnSpot{x, 0, z, p.Yaw}, true
		}
		top := geometry.Ground(x, z, 0)
		if top > 0 && !geometry.Blocked(x, top, z, .6) {
			return spawnSpot{x, top, z, p.Yaw}, true
		}
	}
	return spawnSpot{}, false
}

func (m MapDefinition) RandomSpawn(random func() float64) (spawnSpot, bool) {
	geometry := m.Geometry()
	span := m.Size/2 - 1.8
	for i := 0; i < 200; i++ {
		x, z := (random()*2-1)*span, (random()*2-1)*span
		if geometry.Blocked(x, 0, z, .8) {
			continue
		}
		bad := false
		for _, s := range geometry.Slabs {
			if s.Top > .5 && s.Contains(x, z) {
				bad = true
				break
			}
		}
		for _, r := range geometry.ramps {
			if r.Contains(x, z) {
				bad = true
				break
			}
		}
		for _, p := range geometry.pits {
			if p.Contains(x, z) {
				bad = true
				break
			}
		}
		if !bad {
			return spawnSpot{x, 0, z, random() * 2 * math.Pi}, true
		}
	}
	return spawnSpot{}, false
}

func LoadMaps() (map[string]MapDefinition, error) {
	var maps map[string]MapDefinition
	if err := json.Unmarshal(mapJSON, &maps); err != nil {
		return nil, fmt.Errorf("decode embedded maps: %w", err)
	}
	return maps, nil
}

func (m MapDefinition) Geometry() roomGeometry {
	var g roomGeometry
	for _, s := range m.Slabs {
		slab := slab{x: s.X, z: s.Z, width: s.Width, depth: s.Depth, Base: s.Base, Top: s.Top}
		for _, o := range s.Openings {
			slab.openings = append(slab.openings, o.rect())
		}
		g.Slabs = append(g.Slabs, slab)
	}
	for _, r := range m.Ramps {
		g.ramps = append(g.ramps, ramp{rect: r.mapRect.rect(), yMin: r.YMin, yMax: r.YMax, axis: r.Axis, reverse: r.Reverse})
	}
	for _, p := range m.Pits {
		g.pits = append(g.pits, p.rect())
	}
	for _, w := range m.Walls {
		if len(w) < 4 {
			continue
		}
		y0, y1 := 0.0, 8.0
		if len(w) > 4 {
			y0 = w[4]
		}
		if len(w) > 5 {
			y1 = w[5]
		}
		g.Walls = append(g.Walls, wall{X: w[0], Z: w[1], Width: w[2], Depth: w[3], Y0: y0, Y1: y1})
	}
	for _, p := range m.Props {
		scale := 1.0
		if p.Scale != nil {
			scale = *p.Scale
		}
		cylinders := map[string][2]float64{"tree": {.35, 2.8}, "rock": {1, 1.05}, "bush": {.62, .85}, "streetlight": {.2, 4.4}, "trashcan": {.33, 1.03}}
		if c, ok := cylinders[p.Kind]; ok {
			g.Cylinders = append(g.Cylinders, geometryCylinder{p.X, p.Z, c[0] * scale, p.Y, p.Y + c[1]*scale})
		}
		boxes := map[string][3]float64{"crate": {.5, .5, 1}, "barrier": {1.1, .225, 1}, "desk": {1, .45, .76}, "chair": {.27, .27, 1}}
		if b, ok := boxes[p.Kind]; ok {
			angle := p.Rot
			if p.Kind == "crate" {
				angle = 0
			}
			ex := (b[0]*math.Abs(math.Cos(angle)) + b[1]*math.Abs(math.Sin(angle))) * scale
			ez := (b[0]*math.Abs(math.Sin(angle)) + b[1]*math.Abs(math.Cos(angle))) * scale
			g.Boxes = append(g.Boxes, geometryBox{rect: rect{p.X - ex, p.X + ex, p.Z - ez, p.Z + ez}, Y0: p.Y, Y1: p.Y + b[2]*scale})
		}
	}
	for _, r := range m.Rails {
		dx, dz, dy := r.X2-r.X1, r.Z2-r.Z1, r.Y2-r.Y1
		length := math.Hypot(dx, dz)
		if length < .01 {
			continue
		}
		count := int(math.Max(1, math.Ceil(length/.5)))
		for i := 0; i < count; i++ {
			a, b := float64(i)/float64(count), float64(i+1)/float64(count)
			g.Boxes = append(g.Boxes, geometryBox{rect: rect{math.Min(r.X1+dx*a, r.X1+dx*b) - .05, math.Max(r.X1+dx*a, r.X1+dx*b) + .05, math.Min(r.Z1+dz*a, r.Z1+dz*b) - .05, math.Max(r.Z1+dz*a, r.Z1+dz*b) + .05}, Y0: math.Min(r.Y1+dy*a, r.Y1+dy*b), Y1: math.Max(r.Y1+dy*a, r.Y1+dy*b) + 1, noTop: true})
		}
	}
	return g
}
