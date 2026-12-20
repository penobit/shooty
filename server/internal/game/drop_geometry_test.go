package game

import "testing"

func TestDropGeometry(t *testing.T) {
	p := pose{}
	if got := poseEyeY(p); got != 1.6 {
		t.Fatal(got)
	}
	if !walkingOverDrop(p, dropPosition{x: 0.5}) || walkingOverDrop(p, dropPosition{x: 1}) {
		t.Fatal("walkover")
	}
	if !canTargetDrop(p, dropPosition{y: 1.6, z: -2}) || canTargetDrop(p, dropPosition{y: 1.6, z: 2}) {
		t.Fatal("target")
	}
	if got := defaultDropPosition(p, true); got.z != -1.2 || got.y != 0.1 {
		t.Fatal(got)
	}
}
