// Package hashlife plays the same games as package game with another algorithm:
// it remembers what became of every square of cells it has seen. It is an
// experiment, so its names can change at any time.
//
// It is very fast once a grid has settled, and slow while it is chaotic. It
// needs many generations per call to Advance, ideally a multiple of 16.
// See docs/hashlife.md for how it works.
package hashlife

import (
	"math/bits"

	"github.com/acifani/vita/lib/experimental/internal/grid"
	"github.com/acifani/vita/lib/game"
)

const (
	// Enough for 176 x 176 cells, in about 2 MB. More nodes are not faster.
	startNodes = 1 << 16
	// The first jumps are of 2^4 generations.
	startStep = 4
)

// Universe has the methods of game.Universe that the website needs.
type Universe struct {
	cells grid.Grid
	tree  tree
	rule  game.LifeLike

	// root is the grid as a node of the tree, and level is its level. If root is
	// none, the grid is in cells. Otherwise, cells is out of date.
	root  id
	level uint32

	// step is the longest jump to try, as a power of two. It goes up when jumps
	// need little memory, and down when they don't fit.
	step uint32
	// cleared is whether the tree was cleared after the last jump that did fit.
	cleared bool
}

func NewUniverse(height, width uint32) *Universe {
	return newUniverse(height, width, startNodes)
}

func newUniverse(height, width uint32, nodes int) *Universe {
	u := &Universe{tree: newTree(nodes)}
	u.setRule(game.Conway)
	u.Resize(height, width)
	return u
}

// Resize starts over with an empty grid. It keeps the memory of the tree, so
// unlike NewUniverse it can be used many times in builds that never free any.
func (u *Universe) Resize(height, width uint32) {
	u.cells = grid.New(height, width)
	u.root = none
	u.step = startStep
	u.level = baseLevel
	for 1<<u.level < max(height, width) {
		u.level++
	}
}

func (u *Universe) Size() int {
	return u.cells.Size()
}

func (u *Universe) Read(p []byte) (n int, err error) {
	if u.root == none || len(p) != u.Size() {
		return u.cells.Read(p)
	}
	u.unpack(p, u.root, 0, 0, u.level)
	return len(p), nil
}

// Write takes cells that are either Dead or Alive.
func (u *Universe) Write(p []byte) (n int, err error) {
	return u.edit().Write(p)
}

func (u *Universe) ToggleCellAt(row, column uint32) {
	u.edit().ToggleCellAt(row, column)
}

// SetRectangle leaves out values that fall outside the universe, and the start
// can be outside too, like in package game.
func (u *Universe) SetRectangle(startingRow, startingColumn uint32, values [][]uint8) {
	u.edit().SetRectangle(startingRow, startingColumn, values)
}

// Randomize makes roughly livePopulation percent of the cells alive.
func (u *Universe) Randomize(livePopulation int) {
	u.edit().Randomize(livePopulation)
}

// edit moves the grid out of the tree and into cells, where it can be changed.
// What the tree remembers is still true.
func (u *Universe) edit() *grid.Grid {
	if u.root != none {
		u.unpack(u.cells.Cells, u.root, 0, 0, u.level)
		u.root = none
	}
	return &u.cells
}

// TickLifeLike moves on to the next generation. Advance is much faster for more
// than one.
func (u *Universe) TickLifeLike(rule game.LifeLike) {
	u.Advance(1, rule)
}

// Advance moves on count generations. Cells past the edge count as dead.
func (u *Universe) Advance(count uint32, rule game.LifeLike) {
	if rule != u.rule {
		u.edit()
		u.tree.clear()
		u.setRule(rule)
	}
	for count > 0 {
		step := min(uint32(bits.Len32(count))-1, u.step)
		if u.root == none {
			u.root = u.pack(0, 0, u.level)
		}
		used := u.tree.used
		next := u.jump(step)
		if next == none {
			u.makeRoom(step)
			continue
		}
		u.root = next
		u.cleared = false
		count -= 1 << step
		if step == u.step && u.tree.used-used < len(u.tree.nodes)/4 {
			u.step++
		}
	}
}

// makeRoom is for when a jump of 2^step generations did not fit in memory. It
// forgets everything but the grid, so that the jump can be tried again.
func (u *Universe) makeRoom(step uint32) {
	u.edit()
	if u.cleared {
		// It was all forgotten already, so trying again would not help.
		if step <= startStep {
			// Even a short jump doesn't fit. The website never gets here, because
			// its grids are small.
			u.tree = newTree(2 * len(u.tree.nodes))
			u.tree.setRule(u.rule)
			return
		}
		u.step = step - 1
	}
	u.tree.clear()
	u.cleared = true
}

// jump returns the grid after 2^step generations, or none if it doesn't fit.
func (u *Universe) jump(step uint32) id {
	root, level := u.root, u.level
	// The result of a node is its middle, so the grid needs walls around it, and
	// more of them for a longer jump.
	for level == u.level || level-2 < step {
		root = u.tree.surround(root, level)
		level++
		if root == none {
			return none
		}
	}
	root = u.tree.result(root, level, step)
	level--
	for ; root != none && level > u.level; level-- {
		root = u.tree.middle(root, level)
	}
	return root
}

// pack makes a node out of the cells from the given one, down and to the right.
func (u *Universe) pack(row, column, level uint32) id {
	if level > leafLevel {
		half := uint32(1) << (level - 1)
		return u.tree.join(
			u.pack(row, column, level-1), u.pack(row, column+half, level-1),
			u.pack(row+half, column, level-1), u.pack(row+half, column+half, level-1))
	}

	var cells, inside uint64
	for r := uint32(0); r < 8 && row+r < u.cells.Rows; r++ {
		for c := uint32(0); c < 8 && column+c < u.cells.Columns; c++ {
			bit := 8*r + c
			cells |= uint64(u.cells.Cells[(row+r)*u.cells.Columns+column+c]) << bit
			inside |= 1 << bit
		}
	}
	return u.tree.leaf(cells, inside)
}

// unpack is the opposite of pack.
func (u *Universe) unpack(to []uint8, n id, row, column, level uint32) {
	if row >= u.cells.Rows || column >= u.cells.Columns {
		return
	}
	node := &u.tree.nodes[n]
	if level > leafLevel {
		half := uint32(1) << (level - 1)
		u.unpack(to, node.nw, row, column, level-1)
		u.unpack(to, node.ne, row, column+half, level-1)
		u.unpack(to, node.sw, row+half, column, level-1)
		u.unpack(to, node.se, row+half, column+half, level-1)
		return
	}

	cells := node.cells()
	for r := uint32(0); r < 8 && row+r < u.cells.Rows; r++ {
		for c := uint32(0); c < 8 && column+c < u.cells.Columns; c++ {
			to[(row+r)*u.cells.Columns+column+c] = uint8(cells >> (8*r + c) & 1)
		}
	}
}

func (u *Universe) setRule(rule game.LifeLike) {
	u.rule = rule
	u.tree.setRule(rule)
}
