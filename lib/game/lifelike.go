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

// lanes lists the cells that the rule leaves alive. Each one is a state in bit
// 4 and a number of live neighbors in the bits below, repeated in every byte.
// Only the first count are set. It is an array so that it can stay on the stack.
func (l LifeLike) lanes() (lanes [18]uint64, count int) {
	for n := uint64(0); n <= 8; n++ {
		if l.Birth>>n&1 == 1 {
			lanes[count] = (Dead<<4 | n) * everyLane
			count++
		}
		if l.Survive>>n&1 == 1 {
			lanes[count] = (Alive<<4 | n) * everyLane
			count++
		}
	}
	return lanes, count
}

// TickLifeLike gives the same result as Tick with the matching rule, and is
// much faster because it works on eight cells at a time. Every cell must be
// either Dead or Alive. Cells past the edge count as dead, and u.Rules is not
// used, so a ParallelUniverse or DistributedUniverse has to keep using Tick to
// see its neighbors.
func (u *Universe) TickLifeLike(rule LifeLike) {
	width := int(u.width)
	allLanes, count := rule.lanes()
	lanes := allLanes[:count]

	// columns[c+1] is the number of live cells in column c of the rows above, at
	// and below the current one. The spare zero at each end stands for the
	// columns past the edge. It is kept from one tick to the next so that a tick
	// allocates nothing: some builds never free memory.
	if len(u.columns) != width+2 {
		u.columns = make([]uint8, width+2)
	}
	columns := u.columns

	changed := uint64(0)
	for start := 0; start < len(u.cells); start += width {
		row := u.cells[start : start+width]
		next := u.newCells[start : start+width]
		u.sumColumns(columns[1:width+1], start)

		c := 0
		for ; c+8 <= width; c += 8 {
			cells := binary.LittleEndian.Uint64(row[c : c+8])
			// Bytes never carry into each other: they are at most 9 here.
			neighbors := binary.LittleEndian.Uint64(columns[c:c+8]) +
				binary.LittleEndian.Uint64(columns[c+1:c+9]) +
				binary.LittleEndian.Uint64(columns[c+2:c+10]) - cells

			state := cells<<4 | neighbors
			dead := uint64(everyLane)
			for _, lane := range lanes {
				// Bit 0 of each byte stays 1 where the state differs from the lane.
				dead &= ((state ^ lane) + 0x7f*everyLane) >> 7
			}
			alive := dead ^ everyLane
			binary.LittleEndian.PutUint64(next[c:c+8], alive)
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

// Advance gives the same result as calling TickLifeLike count times.
func (u *Universe) Advance(count uint32, rule LifeLike) {
	for range count {
		u.TickLifeLike(rule)
	}
}

func (u *Universe) sumColumns(sums []uint8, start int) {
	width := len(sums)
	copy(sums, u.cells[start:start+width])
	if start > 0 {
		addCells(sums, u.cells[start-width:start])
	}
	if start+width < len(u.cells) {
		addCells(sums, u.cells[start+width:start+2*width])
	}
}

func addCells(sums, cells []uint8) {
	i := 0
	for ; i+8 <= len(sums); i += 8 {
		sum := binary.LittleEndian.Uint64(sums[i:i+8]) + binary.LittleEndian.Uint64(cells[i:i+8])
		binary.LittleEndian.PutUint64(sums[i:i+8], sum)
	}
	for ; i < len(sums); i++ {
		sums[i] += cells[i]
	}
}
