package hashlife

import (
	"math/bits"

	"github.com/acifani/vita/lib/game"
)

// id is the index of a node in the tree. Equal squares always have the same one.
type id uint32

// none stands for a node that didn't fit in memory. Everything made out of it is
// none too.
const none id = 0

// A node of level n is a square of 2^n x 2^n cells.
const (
	leafLevel = 3 // The leaves, of 8 x 8 cells
	baseLevel = 4 // The smallest nodes with a result
)

// node has four squares half its size. A leaf has cells instead, one per bit and
// row by row: nw and ne are the cells that are alive, and sw and se the ones that
// are inside the grid. The others are wall, which is always dead. That makes a
// square at the edge different from the same cells in the middle, so what is
// remembered about one is never used for the other.
type node struct {
	nw, ne, sw, se id
	// full is the middle of the node after 2^(level-2) generations, or none if it
	// isn't known yet.
	full id
	next id // The next node in the same slot of the hash table
}

func (n *node) cells() uint64  { return uint64(n.nw) | uint64(n.ne)<<32 }
func (n *node) inside() uint64 { return uint64(n.sw) | uint64(n.se)<<32 }

// partial is the middle of a node after 2^step generations, if that is fewer
// than in full.
type partial struct {
	of     id
	step   uint32
	result id
}

// tree has every node, and what is remembered about them. Its memory never
// grows: when it is full, new nodes are none.
type tree struct {
	nodes []node
	used  int

	// The first node of every slot. Leaves have their own table, so that their
	// bits are never taken for the children of a node.
	leaves, squares []id
	partials        []partial // A new one replaces the one in its slot
	walls           [36]id    // Squares outside the grid, by level

	counts     [9]count // How the rule treats each number of neighbors
	countsUsed int
}

// newTree takes a power of two.
func newTree(nodes int) tree {
	return tree{
		nodes:    make([]node, nodes),
		used:     1, // Node 0 is none
		leaves:   make([]id, nodes/4),
		squares:  make([]id, nodes),
		partials: make([]partial, nodes/4),
	}
}

func (t *tree) clear() {
	t.used = 1
	clear(t.leaves)
	clear(t.squares)
	clear(t.partials)
	clear(t.walls[:])
}

func (t *tree) leaf(cells, inside uint64) id {
	return t.find(t.leaves, id(cells), id(cells>>32), id(inside), id(inside>>32))
}

func (t *tree) join(nw, ne, sw, se id) id {
	if nw == none || ne == none || sw == none || se == none {
		return none
	}
	return t.find(t.squares, nw, ne, sw, se)
}

// find returns the node with these children, and makes it if there isn't one.
func (t *tree) find(table []id, nw, ne, sw, se id) id {
	slot := &table[hash(nw, ne, sw, se)&uint32(len(table)-1)]
	for i := *slot; i != none; i = t.nodes[i].next {
		n := &t.nodes[i]
		if n.nw == nw && n.ne == ne && n.sw == sw && n.se == se {
			return i
		}
	}
	if t.used == len(t.nodes) {
		return none
	}
	i := id(t.used)
	t.used++
	t.nodes[i] = node{nw: nw, ne: ne, sw: sw, se: se, next: *slot}
	*slot = i
	return i
}

func hash(nw, ne, sw, se id) uint32 {
	h := uint64(nw)*0x9e3779b97f4a7c15 ^
		bits.RotateLeft64(uint64(ne)*0xc2b2ae3d27d4eb4f, 17) ^
		bits.RotateLeft64(uint64(sw)*0x165667b19e3779f9, 31) ^
		bits.RotateLeft64(uint64(se)*0xd6e8feb86659fd93, 47)
	h ^= h >> 32
	h *= 0xd6e8feb86659fd93
	return uint32(h >> 32)
}

func (t *tree) wall(level uint32) id {
	if t.walls[level] == none {
		if level == leafLevel {
			t.walls[level] = t.leaf(0, 0)
		} else {
			w := t.wall(level - 1)
			t.walls[level] = t.join(w, w, w, w)
		}
	}
	return t.walls[level]
}

// surround puts walls around a node, which makes it twice as big.
func (t *tree) surround(i id, level uint32) id {
	if i == none {
		return none
	}
	n := t.nodes[i]
	w := t.wall(level - 1)
	return t.join(
		t.join(w, w, w, n.nw), t.join(w, w, n.ne, w),
		t.join(w, n.sw, w, w), t.join(n.se, w, w, w))
}

// middle returns the middle of a node, half its size, as it is now.
func (t *tree) middle(i id, level uint32) id {
	n := &t.nodes[i]
	nw, ne, sw, se := &t.nodes[n.nw], &t.nodes[n.ne], &t.nodes[n.sw], &t.nodes[n.se]
	if level == baseLevel {
		return t.leaf(
			middleBits(nw.cells(), ne.cells(), sw.cells(), se.cells()),
			middleBits(nw.inside(), ne.inside(), sw.inside(), se.inside()))
	}
	return t.join(nw.se, ne.sw, sw.ne, se.nw)
}

// middleBits does the same with four blocks of 8 x 8 bits.
func middleBits(nw, ne, sw, se uint64) uint64 {
	const left, right = 0x0f0f0f0f0f0f0f0f, 0xf0f0f0f0f0f0f0f0
	return nw&right>>36 | ne&left>>28 | sw&right<<28 | se&left<<36
}

// result returns the middle of a node after 2^step generations, or after
// 2^(level-2) if that is fewer: further on, cells outside of the node matter.
func (t *tree) result(i id, level, step uint32) id {
	if i == none {
		return none
	}
	n := &t.nodes[i]
	full := level-2 <= step
	known := &t.partials[(uint32(i)*0x9e3779b1^step*0x85ebca6b)>>7&uint32(len(t.partials)-1)]
	if full {
		if n.full != none {
			return n.full
		}
	} else if known.of == i && known.step == step {
		return known.result
	}

	var r id
	if level == baseLevel {
		r = t.play(n, 1<<min(step, baseLevel-2))
	} else {
		nw, ne, sw, se := &t.nodes[n.nw], &t.nodes[n.ne], &t.nodes[n.sw], &t.nodes[n.se]
		// Nine squares half the size of the node, which overlap by half.
		s := [9]id{
			n.nw, t.join(nw.ne, ne.nw, nw.se, ne.sw), n.ne,
			t.join(nw.sw, nw.se, sw.nw, sw.ne), t.join(nw.se, ne.sw, sw.ne, se.nw), t.join(ne.sw, ne.se, se.nw, se.ne),
			n.sw, t.join(sw.ne, se.nw, sw.se, se.sw), n.se,
		}
		for j, square := range s {
			if square == none {
				return none
			}
			if full {
				// Half of the generations here, and the other half below.
				s[j] = t.result(square, level-1, step)
			} else {
				s[j] = t.middle(square, level-1)
			}
		}
		r = t.join(
			t.result(t.join(s[0], s[1], s[3], s[4]), level-1, step),
			t.result(t.join(s[1], s[2], s[4], s[5]), level-1, step),
			t.result(t.join(s[3], s[4], s[6], s[7]), level-1, step),
			t.result(t.join(s[4], s[5], s[7], s[8]), level-1, step))
	}

	if r == none {
		return none
	}
	if full {
		n.full = r
	} else {
		*known = partial{i, step, r}
	}
	return r
}

// count is a number of neighbors that leaves some cells alive. Every field is
// either all zeros or all ones.
type count struct {
	birth, survive uint64
	// Whether each bit of the number is 0.
	not1, not2, not4, not8 uint64
}

func (t *tree) setRule(rule game.LifeLike) {
	mask := func(set bool) uint64 {
		if set {
			return ^uint64(0)
		}
		return 0
	}
	t.countsUsed = 0
	for n := 0; n <= 8; n++ {
		birth, survive := rule.Birth>>n&1 == 1, rule.Survive>>n&1 == 1
		if birth || survive {
			t.counts[t.countsUsed] = count{
				mask(birth), mask(survive),
				mask(n&1 == 0), mask(n&2 == 0), mask(n&4 == 0), mask(n&8 == 0),
			}
			t.countsUsed++
		}
	}
}

// play works out the generations of a node of 16 x 16 cells one by one, and
// returns its middle after the last one. There can be at most four.
//
// It works on four rows at a time, with 16 bits each. The shifts to the left and
// right also move bits from one row to the next, but only into the outer
// columns. Those are wrong anyway, because the cells next to them are missing.
// The mistakes move in by one cell per generation, and never reach the middle.
func (t *tree) play(n *node, generations int) id {
	nw, ne, sw, se := &t.nodes[n.nw], &t.nodes[n.ne], &t.nodes[n.sw], &t.nodes[n.se]
	cells := rows(nw.cells(), ne.cells(), sw.cells(), se.cells())
	inside := rows(nw.inside(), ne.inside(), sw.inside(), se.inside())
	counts := t.counts[:t.countsUsed]

	for ; generations > 0; generations-- {
		above := [4]uint64{cells[0] << 16, cells[1]<<16 | cells[0]>>48, cells[2]<<16 | cells[1]>>48, cells[3]<<16 | cells[2]>>48}
		below := [4]uint64{cells[0]>>16 | cells[1]<<48, cells[1]>>16 | cells[2]<<48, cells[2]>>16 | cells[3]<<48, cells[3] >> 16}
		for i := range cells {
			here := cells[i]
			// Every number is spread over several words, one per binary digit. First
			// the live cells above and below, and then the whole column of three.
			pair1, pair2 := above[i]^below[i], above[i]&below[i]
			column1, column2 := pair1^here, pair2|pair1&here
			left1, left2, right1, right2 := column1<<1, column2<<1, column1>>1, column2>>1

			// The neighbors are the pair and the columns on each side.
			sides1 := left1 ^ right1
			n1 := sides1 ^ pair1
			carry2 := left1&right1 | sides1&pair1
			sides2, middle2 := left2^right2, pair2^carry2
			n2 := sides2 ^ middle2
			a, b, c := left2&right2, pair2&carry2, sides2&middle2
			n4 := a ^ b ^ c
			n8 := a&b | a&c | b&c

			next := uint64(0)
			for j := range counts {
				k := &counts[j]
				next |= (k.birth&^here | k.survive&here) &
					(n1 ^ k.not1) & (n2 ^ k.not2) & (n4 ^ k.not4) & (n8 ^ k.not8)
			}
			cells[i] = next & inside[i]
		}
	}

	return t.leaf(
		narrow(cells[1]>>4)|narrow(cells[2]>>4)<<32,
		middleBits(nw.inside(), ne.inside(), sw.inside(), se.inside()))
}

// rows turns four blocks of 8 x 8 bits into 16 rows of 16 bits.
func rows(nw, ne, sw, se uint64) [4]uint64 {
	return [4]uint64{
		widen(nw) | widen(ne)<<8, widen(nw>>32) | widen(ne>>32)<<8,
		widen(sw) | widen(se)<<8, widen(sw>>32) | widen(se>>32)<<8,
	}
}

// widen puts a zero byte after each of the four lowest bytes, and narrow drops
// every second byte.
func widen(x uint64) uint64 {
	x &= 0x00000000ffffffff
	x = (x | x<<16) & 0x0000ffff0000ffff
	return (x | x<<8) & 0x00ff00ff00ff00ff
}

func narrow(x uint64) uint64 {
	x &= 0x00ff00ff00ff00ff
	x = (x | x>>8) & 0x0000ffff0000ffff
	return (x | x>>16) & 0x00000000ffffffff
}
