package simd

import (
	"bytes"
	"testing"

	"github.com/acifani/vita/lib/game"
)

var rules = map[string]game.LifeLike{
	"Conway":      game.Conway,
	"Seeds":       game.Seeds,
	"DayAndNight": game.DayAndNight,
	"Nothing":     {},
	"Everything":  {Birth: 0x1ff, Survive: 0x1ff},
}

// Sizes with and without cells left over after the groups of 16.
var sizes = [][2]uint32{{1, 1}, {1, 20}, {20, 1}, {7, 15}, {9, 16}, {24, 33}, {40, 57}}

func cellsOf(t *testing.T, u interface {
	Size() int
	Read([]byte) (int, error)
}) []uint8 {
	t.Helper()
	cells := make([]uint8, u.Size())
	if _, err := u.Read(cells); err != nil {
		t.Fatal(err)
	}
	return cells
}

func TestSameGameAsPackageGame(t *testing.T) {
	for name, rule := range rules {
		t.Run(name, func(t *testing.T) {
			for _, size := range sizes {
				expected := game.NewUniverse(size[0], size[1])
				expected.Randomize(50)
				u := NewUniverse(size[0], size[1])
				if _, err := u.Write(cellsOf(t, expected)); err != nil {
					t.Fatal(err)
				}

				for generation := 1; generation <= 50; generation++ {
					expected.TickLifeLike(rule)
					u.TickLifeLike(rule)
					if !bytes.Equal(cellsOf(t, u), cellsOf(t, expected)) {
						t.Fatalf("%d x %d: generation %d is different", size[0], size[1], generation)
					}
				}
			}
		})
	}
}

func TestAdvance(t *testing.T) {
	expected, u := game.NewUniverse(24, 33), NewUniverse(24, 33)
	expected.Randomize(50)
	if _, err := u.Write(cellsOf(t, expected)); err != nil {
		t.Fatal(err)
	}
	for _, count := range []uint32{0, 1, 2, 15, 16} {
		expected.Advance(count, game.Conway)
		u.Advance(count, game.Conway)
		if !bytes.Equal(cellsOf(t, u), cellsOf(t, expected)) {
			t.Fatalf("different after advancing %d generations", count)
		}
	}
}

func TestSameEditsAsPackageGame(t *testing.T) {
	const height, width = 20, 30
	expected, u := game.NewUniverse(height, width), NewUniverse(height, width)
	pulsar := game.Pulsar()
	for _, row := range []uint32{0, 10, height - 1} {
		for _, column := range []uint32{0, 10, width - 1} {
			top, left := row-pulsar.DeltaX(), column-pulsar.DeltaY()
			expected.SetRectangle(top, left, pulsar.Values())
			u.SetRectangle(top, left, pulsar.Values())
			expected.ToggleCellAt(row, column)
			u.ToggleCellAt(row, column)
			if !bytes.Equal(cellsOf(t, u), cellsOf(t, expected)) {
				t.Fatalf("different after the edits at %d, %d", row, column)
			}
		}
	}
}

func TestRandomize(t *testing.T) {
	u := NewUniverse(100, 100)
	for _, tc := range []struct{ population, min, max int }{{0, 0, 0}, {50, 3000, 5000}, {101, 10000, 10000}} {
		u.Randomize(tc.population)
		if alive := bytes.Count(cellsOf(t, u), []byte{game.Alive}); alive < tc.min || alive > tc.max {
			t.Errorf("population %d: %d of 10000 cells are alive", tc.population, alive)
		}
	}
}

func TestWrongLength(t *testing.T) {
	u := NewUniverse(4, 4)
	if _, err := u.Read(make([]byte, 15)); err == nil {
		t.Error("Read took a buffer that is too short")
	}
	if _, err := u.Write(make([]byte, 17)); err == nil {
		t.Error("Write took a buffer that is too long")
	}
}
