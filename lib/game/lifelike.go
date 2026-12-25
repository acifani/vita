package game

import (
	"encoding/binary"
)

// LifeLike is a rule that depends only on whether a cell is alive and on how
// many of its eight neighbors are. Bit n of Birth is set if a dead cell with n
// live neighbors is born, and bit n of Survive if a live one stays alive.
// See https://conwaylife.com/wiki/Life-like_cellular_automaton
type LifeLike struct {
	Birth   uint16
	Survive uint16
}

var (
	// Conway is B3/S23, the classic Game of Life.
	Conway = LifeLike{Birth: 1 << 3, Survive: 1<<2 | 1<<3}
	// Seeds is B2/S.
	Seeds = LifeLike{Birth: 1 << 2}
	// DayAndNight is B3678/S34678.
	DayAndNight = LifeLike{
		Birth:   1<<3 | 1<<6 | 1<<7 | 1<<8,
		Survive: 1<<3 | 1<<4 | 1<<6 | 1<<7 | 1<<8,
	}
)

// Next returns the next state of a cell with the given number of live neighbors.
func (l LifeLike) Next(cell uint8, liveNeighbors uint8) uint8 {
	counts := l.Birth
	if cell != Dead {
		counts = l.Survive
	}
	return uint8(counts >> liveNeighbors & 1)
}

// everyLane has a 1 in each of the eight bytes of a word. Multiplying a byte by
// it copies that byte into all of them.
const everyLane = 0x0101010101010101

// laneRule is what a LifeLike says about cells with one number of live
// neighbors, repeated in each byte of a word.
type laneRule struct {
	neighbors uint64
	birth     uint64
	survive   uint64
}

// lanes returns the part of the rule that leaves cells alive.
func (l LifeLike) lanes() []laneRule {
	rules := make([]laneRule, 0, 9)
	for n := uint64(0); n <= 8; n++ {
		rule := laneRule{
			neighbors: n * everyLane,
			birth:     uint64(l.Birth>>n&1) * everyLane,
			survive:   uint64(l.Survive>>n&1) * everyLane,
		}
		if rule.birth|rule.survive != 0 {
			rules = append(rules, rule)
		}
	}
	return rules
}

// TickLifeLike moves the universe on by one generation. It gives the same
// result as Tick with the matching rule, and is much faster because it works
// on eight cells at a time. Every cell must be either Dead or Alive. Cells past
// the edge count as dead, and u.Rules is not used, so a ParallelUniverse or
// DistributedUniverse has to keep using Tick to see its neighbors.
func (u *Universe) TickLifeLike(rule LifeLike) {
	width := int(u.width)
	rules := rule.lanes()

	// columns[c+1] is the number of live cells in column c of the rows above, at
	// and below the current one. The spare zero at each end stands for the
	// columns past the edge.
	if len(u.columns) != width+2 {
		u.columns = make([]uint8, width+2)
	}
	columns := u.columns

	changed := uint64(0)
	for start := 0; start < len(u.cells); start += width {
		row := u.cells[start : start+width]
		next := u.newCells[start : start+width]
		u.sumColumns(start)

		c := 0
		for ; c+8 <= width; c += 8 {
			cells := binary.LittleEndian.Uint64(row[c:])
			// Bytes never carry into each other: they are at most 9 here.
			neighbors := binary.LittleEndian.Uint64(columns[c:]) +
				binary.LittleEndian.Uint64(columns[c+1:]) +
				binary.LittleEndian.Uint64(columns[c+2:]) - cells

			alive := uint64(0)
			for i := range rules {
				r := &rules[i]
				// 1 in each byte where the number of neighbors differs.
				differs := ((neighbors ^ r.neighbors) + 0x7f*everyLane) >> 7
				alive |= (r.survive&cells | r.birth&^cells) &^ differs
			}
			binary.LittleEndian.PutUint64(next[c:], alive)
			changed |= alive ^ cells
		}
		for ; c < width; c++ {
			neighbors := columns[c] + columns[c+1] + columns[c+2] - row[c]
			next[c] = rule.Next(row[c], neighbors)
			changed |= uint64(next[c] ^ row[c])
		}
	}

	u.stable = changed == 0
	u.Generation++
	u.cells, u.newCells = u.newCells, u.cells
}

// sumColumns fills u.columns for the row whose first cell is at start.
func (u *Universe) sumColumns(start int) {
	width := int(u.width)
	sums := u.columns[1 : width+1]
	copy(sums, u.cells[start:start+width])
	if start > 0 {
		addCells(sums, u.cells[start-width:start])
	}
	if start+width < len(u.cells) {
		addCells(sums, u.cells[start+width:start+2*width])
	}
}

// addCells adds each cell to the sum at the same position.
func addCells(sums, cells []uint8) {
	i := 0
	for ; i+8 <= len(sums); i += 8 {
		sum := binary.LittleEndian.Uint64(sums[i:]) + binary.LittleEndian.Uint64(cells[i:])
		binary.LittleEndian.PutUint64(sums[i:], sum)
	}
	for ; i < len(sums); i++ {
		sums[i] += cells[i]
	}
}
