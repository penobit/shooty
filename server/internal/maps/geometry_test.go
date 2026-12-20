package maps

import "testing"

func TestSlabSectionsAndRamp(t *testing.T) {
	s := slab{width: 10, depth: 10, openings: []rect{{-1, 1, -1, 1}}}
	if s.Contains(0, 0) || !s.Contains(3, 0) || len(s.sections()) != 4 {
		t.Fatal("slab opening")
	}
	for _, section := range s.sections() {
		if section.Contains(0, 0) {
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
		Slabs: []slab{{width: 4, depth: 4, Base: 1, Top: 2}},
		pits:  []rect{{10, 20, 10, 20}},
		Boxes: []geometryBox{{rect: rect{4, 6, 4, 6}, Y0: 0, Y1: 1}},
		Walls: []wall{{X: 8, Z: 8, Width: 1, Depth: 1, Y1: 5}},
	}
	if !g.Blocked(0, 0, 0, .35) || g.Blocked(0, 2, 0, .35) {
		t.Fatal("slab blocking")
	}
	if got := g.Ground(0, 0, 2); got != 2 {
		t.Fatal(got)
	}
	if got := g.Ground(5, 5, 1); got != 1 {
		t.Fatal(got)
	}
	if !g.Blocked(8, 0, 8, .35) {
		t.Fatal("wall blocking")
	}
	if got := g.Ground(15, 15, 0); got != 0 {
		t.Fatal(got)
	}
}
