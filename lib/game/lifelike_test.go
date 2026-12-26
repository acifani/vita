package game

import (
	"bytes"
	"testing"
)

var lifeLikeRules = []struct {
	name  string
	rule  LifeLike
	rules func(u *Universe, cell uint8, row, column uint32) uint8
}{
	{"Conway", Conway, (*Universe).ConwayRules},
	{"Seeds", Seeds, (*Universe).SeedsRules},
	{"DayAndNight", DayAndNight, (*Universe).DayAndNightRules},
}

func TestTickLifeLike(t *testing.T) {
	// Widths below, at and above a multiple of eight, and grids with no inside.
	sizes := [][2]uint32{{1, 1}, {1, 9}, {9, 1}, {2, 2}, {3, 7}, {5, 8}, {8, 17}, {24, 32}}

	for _, tc := range lifeLikeRules {
		t.Run(tc.name, func(t *testing.T) {
			for _, size := range sizes {
				slow := NewUniverse(size[0], size[1])
				slow.Rules = func(cell uint8, row, column uint32) uint8 {
					return tc.rules(slow, cell, row, column)
				}
				slow.Randomize(50)
				fast := NewUniverse(size[0], size[1])
				fast.Write(slow.cells)

				for i := 0; i < 20; i++ {
					slow.Tick()
					fast.TickLifeLike(tc.rule)

					if !bytes.Equal(slow.cells, fast.cells) {
						t.Fatalf("%v: generation %d differs, expected\n%v\ngot\n%v", size, i+1, slow, fast)
					}
					if slow.Stable() != fast.Stable() {
						t.Fatalf("%v: expected stable to be %v at generation %d", size, slow.Stable(), i+1)
					}
					if slow.Generation != fast.Generation {
						t.Fatalf("expected generation %d, got %d", slow.Generation, fast.Generation)
					}
				}
			}
		})
	}
}

func TestAdvance(t *testing.T) {
	expected := NewUniverse(24, 33)
	expected.Randomize(50)
	u := NewUniverse(24, 33)
	u.Write(expected.cells)

	for _, count := range []uint32{0, 1, 2, 15, 16} {
		for range count {
			expected.TickLifeLike(Conway)
		}
		u.Advance(count, Conway)

		if !bytes.Equal(u.cells, expected.cells) {
			t.Fatalf("different after advancing %d generations", count)
		}
		if u.Generation != expected.Generation {
			t.Fatalf("expected generation %d, got %d", expected.Generation, u.Generation)
		}
	}
}

func BenchmarkTick(b *testing.B) {
	u := NewUniverse(512, 512)
	u.Randomize(50)
	for i := 0; i < b.N; i++ {
		u.Tick()
	}
}

func BenchmarkTickLifeLike(b *testing.B) {
	u := NewUniverse(512, 512)
	u.Randomize(50)
	for i := 0; i < b.N; i++ {
		u.TickLifeLike(Conway)
	}
}
