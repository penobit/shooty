package maps

import "testing"

func TestDerivedBombSites(t *testing.T) {
	sites := derivedBombSites(40, [2][]point{{{x: -10}}, {{x: 10}}})
	if sites[0].ID != "A" || sites[0].X != 0 || sites[0].Z != 10 || sites[1].Z != -10 || sites[0].Radius != 4 {
		t.Fatal(sites)
	}
	sites = derivedBombSites(4, [2][]point{})
	if sites[0].X != 0 || sites[1].X != 0 {
		t.Fatal(sites)
	}
}
