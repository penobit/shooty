package main

import "math"

type vitals struct{ hp, armor float64 }
type damageResult struct {
	vitals
	dealt      float64
	armorBroke bool
}

func finiteDamage(damage float64) float64 {
	if math.IsNaN(damage) || math.IsInf(damage, 0) {
		return 0
	}
	return math.Max(0, damage)
}

func applyDamage(v vitals, damage float64) damageResult {
	amount := finiteDamage(damage)
	absorbed := math.Min(v.armor, amount)
	armor := v.armor - absorbed
	hpLoss := math.Min(v.hp, amount-absorbed)
	return damageResult{vitals: vitals{hp: v.hp - hpLoss, armor: armor}, dealt: absorbed + hpLoss, armorBroke: v.armor > 0 && armor <= 0}
}

func applyDownedDamage(hp, damage float64) float64 {
	return math.Max(0, hp-math.Min(30, finiteDamage(damage)))
}

func regenerate(hp, maxHP, sinceDamageMS, elapsedMS float64) float64 {
	if hp <= 0 || hp >= maxHP {
		return hp
	}
	regenMS := math.Min(elapsedMS, sinceDamageMS-3000)
	if regenMS <= 0 {
		return hp
	}
	return math.Min(maxHP, hp+12*regenMS/1000)
}

func applyPlate(armor float64) float64 { return math.Min(100, armor+50) }
