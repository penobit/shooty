package maps

import "testing"

func TestEmbeddedMaps(t *testing.T) {
	maps, err := LoadMaps()
	if err != nil {
		t.Fatal(err)
	}
	if len(maps) != 5 {
		t.Fatal(len(maps))
	}
	for key, m := range maps {
		if key != m.ID || m.Size <= 0 || len(m.Walls) < 4 {
			t.Fatal(key, m.ID)
		}
		geometry := m.Geometry()
		if len(geometry.Walls) != len(m.Walls) {
			t.Fatal(key, len(geometry.Walls))
		}
		if sites := m.ResolvedBombSites(); len(sites) != 2 || sites[0].Radius <= 0 || sites[1].Radius <= 0 {
			t.Fatal(key, sites)
		}
	}
}

func TestDowntownBombSites(t *testing.T) {
	maps, err := LoadMaps()
	if err != nil {
		t.Fatal(err)
	}
	sites := maps["downtown"].ResolvedBombSites()
	if sites[0] != (BombSite{"A", 15, 13, 4}) || sites[1] != (BombSite{"B", -15, -15, 4}) {
		t.Fatal(sites)
	}
}

func TestMapSpawnSelection(t *testing.T) {
	maps, err := LoadMaps()
	if err != nil {
		t.Fatal(err)
	}
	for key, m := range maps {
		// A reproducible sequence avoids depending on Go's random-number generator.
		var seed uint64 = 123
		random := func() float64 { seed = seed*6364136223846793005 + 1; return float64(seed>>11) / float64(uint64(1)<<53) }
		if spawn, ok := m.RandomSpawn(random); ok && m.Geometry().Blocked(spawn.X, spawn.Y, spawn.Z, .8) {
			t.Fatal(key, spawn)
		}
		if m.TeamSpawns != nil {
			for team := 0; team < 2; team++ {
				if spawn, ok := m.TeamSpawn(team, 0, random); ok && m.Geometry().Blocked(spawn.X, spawn.Y, spawn.Z, .6) {
					t.Fatal(key, team, spawn)
				}
			}
		}
	}
}
