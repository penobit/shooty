package main

import (
	"math"
	"testing"
)

func TestVitals(t *testing.T) {
	result := applyDamage(vitals{hp: 100, armor: 40}, 70)
	if result.hp != 70 || result.armor != 0 || result.dealt != 70 || !result.armorBroke {
		t.Fatalf("damage: %+v", result)
	}
	if result := applyDamage(vitals{hp: 100, armor: 20}, math.NaN()); result.dealt != 0 {
		t.Fatal(result)
	}
	if got := applyDownedDamage(100, 200); got != 70 {
		t.Fatal(got)
	}
	if got := regenerate(50, 100, 3500, 1000); got != 56 {
		t.Fatal(got)
	}
	if got := applyPlate(80); got != 100 {
		t.Fatal(got)
	}
}
