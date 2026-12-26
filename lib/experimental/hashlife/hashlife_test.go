package hashlife

import (
	"bytes"
	"fmt"
	"math/rand"
	"testing"

	"github.com/acifani/vita/lib/game"
)

var rules = []struct {
	name string
	rule game.LifeLike
}{
	{"Conway", game.Conway},
	{"Seeds", game.Seeds},
	{"DayAndNight", game.DayAndNight},
	{"Nothing", game.LifeLike{}},
	{"Everything", game.LifeLike{Birth: 0x1ff, Survive: 0x1ff}},
}

// randomCells are the same every time.
func randomCells(height, width uint32) []uint8 {
	random := rand.New(rand.NewSource(int64(height)<<32 | int64(width)))
	cells := make([]uint8, height*width)
	for i := range cells {
		if random.Intn(100) < 40 {
			cells[i] = game.Alive
		}
	}
	return cells
}

func write(t *testing.T, cells []uint8, universes ...interface{ Write([]byte) (int, error) }) {
	t.Helper()
	for _, u := range universes {
		if _, err := u.Write(cells); err != nil {
			t.Fatal(err)
		}
	}
}

func checkSame(t *testing.T, u *Universe, expected *game.Universe, when string) {
	t.Helper()
	got, want := make([]uint8, u.Size()), make([]uint8, expected.Size())
	if _, err := u.Read(got); err != nil {
		t.Fatal(err)
	}
	if _, err := expected.Read(want); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want) {
		t.Fatalf("different %s", when)
	}
}

func TestSameGameAsPackageGame(t *testing.T) {
	// Smaller than the smallest node, exactly a node, one cell more, and long.
	sizes := [][2]uint32{{1, 1}, {1, 20}, {20, 1}, {7, 15}, {8, 8}, {16, 16}, {17, 5}, {40, 57}, {65, 64}, {90, 130}}
	for _, tc := range rules {
		t.Run(tc.name, func(t *testing.T) {
			for _, size := range sizes {
				// The smallest memory fills up all the time, and has to grow.
				for _, nodes := range []int{1 << 8, 1 << 13, startNodes} {
					expected, u := game.NewUniverse(size[0], size[1]), newUniverse(size[0], size[1], nodes)
					write(t, randomCells(size[0], size[1]), expected, u)

					generation := uint32(0)
					for _, count := range []uint32{0, 1, 1, 2, 3, 16, 15, 1, 64, 100, 500, 1} {
						expected.Advance(count, tc.rule)
						u.Advance(count, tc.rule)
						generation += count
						checkSame(t, u, expected, fmt.Sprintf("with %v cells and %d nodes, at generation %d", size, nodes, generation))
					}
				}
			}
		})
	}
}

// A glider that reaches an edge or a corner turns into a block.
func TestGliderHitsTheEdge(t *testing.T) {
	for _, column := range []uint32{2, 6, 7} {
		u := NewUniverse(12, 12)
		u.SetRectangle(2, column, game.Glider().Values())
		u.Advance(1<<31, game.Conway)
		cells := make([]uint8, u.Size())
		u.Read(cells)
		if alive := bytes.Count(cells, []uint8{game.Alive}); alive != 4 {
			t.Errorf("from column %d: %d cells are alive, expected 4", column, alive)
		}
	}
}

func TestEditsAndRuleChanges(t *testing.T) {
	const height, width = 50, 70
	random := rand.New(rand.NewSource(1))
	expected, u := game.NewUniverse(height, width), NewUniverse(height, width)
	write(t, randomCells(height, width), expected, u)

	pulsar := game.Pulsar()
	for i := range 300 {
		rule, count := rules[random.Intn(len(rules)-1)].rule, uint32(random.Intn(40))
		expected.Advance(count, rule)
		u.Advance(count, rule)

		row, column := uint32(random.Intn(height)), uint32(random.Intn(width))
		expected.ToggleCellAt(row, column)
		u.ToggleCellAt(row, column)
		checkSame(t, u, expected, fmt.Sprintf("after toggle %d", i))

		row, column = uint32(random.Intn(height)), uint32(random.Intn(width))
		expected.SetRectangle(row-pulsar.DeltaX(), column-pulsar.DeltaY(), pulsar.Values())
		u.SetRectangle(row-pulsar.DeltaX(), column-pulsar.DeltaY(), pulsar.Values())
		checkSame(t, u, expected, fmt.Sprintf("after pulsar %d", i))
	}
}

func TestResize(t *testing.T) {
	u := NewUniverse(30, 30)
	for _, size := range [][2]uint32{{100, 90}, {10, 13}, {88, 88}} {
		u.Randomize(50)
		u.Advance(20, game.Conway)
		u.Resize(size[0], size[1])
		expected := game.NewUniverse(size[0], size[1])
		checkSame(t, u, expected, "after resizing, when it has to be empty")

		write(t, randomCells(size[0], size[1]), expected, u)
		expected.Advance(50, game.Conway)
		u.Advance(50, game.Conway)
		checkSame(t, u, expected, "after resizing and playing")
	}
}

func TestLongJump(t *testing.T) {
	const height, width = 60, 60
	expected, u := game.NewUniverse(height, width), NewUniverse(height, width)
	write(t, randomCells(height, width), expected, u)

	// By then it repeats every 1, 2, 3 or 4 generations, or a combination of them,
	// so any multiple of 12 further on it is the same.
	expected.Advance(20_000, game.Conway)
	u.Advance(20_000+12*300_000_000, game.Conway)
	checkSame(t, u, expected, "after a long jump")
}

func TestBigUniverseGetsMoreMemory(t *testing.T) {
	const height, width = 700, 700
	expected, u := game.NewUniverse(height, width), NewUniverse(height, width)
	write(t, randomCells(height, width), expected, u)
	expected.Advance(20, game.DayAndNight)
	u.Advance(20, game.DayAndNight)
	if len(u.tree.nodes) <= startNodes {
		t.Error("expected more nodes")
	}
	checkSame(t, u, expected, "in a big universe")
}

func TestRandomize(t *testing.T) {
	u := NewUniverse(100, 100)
	for _, tc := range []struct{ population, min, max int }{{0, 0, 0}, {50, 3000, 5000}, {101, 10000, 10000}} {
		u.Randomize(tc.population)
		cells := make([]uint8, u.Size())
		u.Read(cells)
		if alive := bytes.Count(cells, []uint8{game.Alive}); alive < tc.min || alive > tc.max {
			t.Errorf("population %d: %d of 10000 cells are alive", tc.population, alive)
		}
	}
}

func TestWrongLength(t *testing.T) {
	u := NewUniverse(4, 4)
	for _, generations := range []uint32{0, 1} {
		u.Advance(generations, game.Conway)
		if _, err := u.Read(make([]byte, 15)); err == nil {
			t.Error("Read took a buffer that is too short")
		}
		if _, err := u.Write(make([]byte, 17)); err == nil {
			t.Error("Write took a buffer that is too long")
		}
	}
}

func BenchmarkAdvance(b *testing.B) {
	for _, tc := range rules[:3] {
		b.Run(tc.name, func(b *testing.B) {
			u := NewUniverse(176, 176)
			u.Write(randomCells(176, 176))
			b.ResetTimer()
			for i := 0; i < b.N; i += 16 {
				u.Advance(16, tc.rule)
			}
		})
	}
}
