package main

import "testing"

func TestSlabSectionsAndRamp(t *testing.T) {
	s := slab{width: 10, depth: 10, openings: []rect{{-1, 1, -1, 1}}}
	if s.contains(0, 0) || !s.contains(3, 0) || len(s.sections()) != 4 {
		t.Fatal("slab opening")
	}
	for _, section := range s.sections() {
		if section.contains(0, 0) {
			t.Fatal("opening covered")
		}
	}
	r := ramp{rect: rect{0, 10, 0, 10}, yMax: 4, axis: "x"}
	if got := r.height(5, 0); got != 2 {
		t.Fatal(got)
	}
	r.reverse = true
	if got := r.height(0, 0); got != 4 {
		t.Fatal(got)
	}
}

func TestRoomGeometryGroundAndBlocked(t *testing.T) {
	g := roomGeometry{
		slabs: []slab{{width: 4, depth: 4, base: 1, top: 2}},
		pits:  []rect{{10, 20, 10, 20}},
		boxes: []geometryBox{{rect: rect{4, 6, 4, 6}, y0: 0, y1: 1}},
		walls: []wall{{x: 8, z: 8, width: 1, depth: 1, y1: 5}},
	}
	if !g.blocked(0, 0, 0, .35) || g.blocked(0, 2, 0, .35) {
		t.Fatal("slab blocking")
	}
	if got := g.ground(0, 0, 2); got != 2 {
		t.Fatal(got)
	}
	if got := g.ground(5, 5, 1); got != 1 {
		t.Fatal(got)
	}
	if !g.blocked(8, 0, 8, .35) {
		t.Fatal("wall blocking")
	}
	if got := g.ground(15, 15, 0); got != 0 {
		t.Fatal(got)
	}
}
