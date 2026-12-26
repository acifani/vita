// Package simd plays the same games as package game, several times faster, when
// it is compiled to WebAssembly in the right way. It is an experiment, so its
// names can change at any time.
//
// Its loops are simple enough for LLVM to turn them into SIMD instructions, 16
// cells at a time. That takes TinyGo with -opt=2 and -llvm-features=+simd128.
// Without SIMD, package game is the faster one.
package simd

import (
	"crypto/rand"
	"errors"

	"github.com/acifani/vita/lib/game"
)

var errInvalidLength = errors.New("invalid length")

// Universe has the methods of game.Universe that the website needs.
type Universe struct {
	height, width uint32
	cells         []uint8
	newCells      []uint8

	// These are used by TickLifeLike, and kept from one tick to the next so that
	// a tick allocates nothing: some builds never free memory.
	columns []uint8 // live cells in each column of three rows, with a zero at each end
	states  []uint8 // see aliveStates
	outside []uint8 // a row of dead cells, for the rows past the edge
}

func NewUniverse(height, width uint32) *Universe {
	return &Universe{
		height:   height,
		width:    width,
		cells:    make([]uint8, height*width),
		newCells: make([]uint8, height*width),
		columns:  make([]uint8, width+2),
		states:   make([]uint8, width),
		outside:  make([]uint8, width),
	}
}

func (u *Universe) Size() int {
	return len(u.cells)
}

func (u *Universe) Read(p []byte) (n int, err error) {
	if len(p) != len(u.cells) {
		return 0, errInvalidLength
	}
	return copy(p, u.cells), nil
}

func (u *Universe) Write(p []byte) (n int, err error) {
	if len(p) != len(u.cells) {
		return 0, errInvalidLength
	}
	return copy(u.cells, p), nil
}

func (u *Universe) ToggleCellAt(row, column uint32) {
	u.cells[row*u.width+column] ^= game.Alive
}

// SetRectangle leaves out values that fall outside the universe, and the start
// can be outside too, like in package game.
func (u *Universe) SetRectangle(startingRow, startingColumn uint32, values [][]uint8) {
	for i, line := range values {
		for j, value := range line {
			row, column := startingRow+uint32(i), startingColumn+uint32(j)
			if row < u.height && column < u.width {
				u.cells[row*u.width+column] = value
			}
		}
	}
}

// Randomize makes roughly livePopulation percent of the cells alive.
func (u *Universe) Randomize(livePopulation int) {
	rand.Read(u.cells)
	for i, number := range u.cells {
		number >>= 1
		if number > 100 {
			number >>= 1
		}
		u.cells[i] = game.Dead
		if int(number) < livePopulation {
			u.cells[i] = game.Alive
		}
	}
}

// TickLifeLike moves on to the next generation. Every cell must be either Dead
// or Alive. Cells past the edge count as dead.
func (u *Universe) TickLifeLike(rule game.LifeLike) {
	width := int(u.width)
	alive, count := aliveStates(rule)

	for start := 0; start < len(u.cells); start += width {
		row := u.cells[start : start+width]
		next := u.newCells[start : start+width]
		above, below := u.outside, u.outside
		if start > 0 {
			above = u.cells[start-width : start]
		}
		if start+width < len(u.cells) {
			below = u.cells[start+width : start+2*width]
		}

		addRows(u.columns[1:width+1], above, row, below)
		// Three states at a time, so that one pass is enough for Conway.
		setAlive(next, u.states, u.columns, row, alive[0], alive[1], alive[2])
		for i := 3; i < count; i += 3 {
			addAlive(next, u.states, alive[i], alive[i+1], alive[i+2])
		}
	}

	u.cells, u.newCells = u.newCells, u.cells
}

// aliveStates lists the cells that the rule leaves alive. A state is a number
// of live neighbors, plus 16 if the cell itself is alive. Only the first count
// are set, and no cell has the state in the others.
func aliveStates(rule game.LifeLike) (states [18]uint8, count int) {
	for n := uint8(0); n <= 8; n++ {
		if rule.Birth>>n&1 == 1 {
			states[count] = n
			count++
		}
		if rule.Survive>>n&1 == 1 {
			states[count] = 16 + n
			count++
		}
	}
	for i := count; i < len(states); i++ {
		states[i] = 0xff
	}
	return states, count
}

// LLVM does the cells left over after the last group of 16 one by one, which is
// slow. So the functions below stop at that group, and then do the last 16 cells
// of the row together. Some of them are done twice, which changes nothing.
//
// A width that is a multiple of 16 has its own branch, because it gets slower if
// it shares the code with the others.

func addRows(sums, above, row, below []uint8) {
	n := len(sums)
	if n <= 16 || n%16 == 0 {
		addRowsLoop(sums, above, row, below)
		return
	}
	addRowsLoop(sums[:n&^15], above, row, below)
	addRowsLoop(sums[n-16:], above[n-16:], row[n-16:], below[n-16:])
}

// setAlive also fills states, for addAlive.
func setAlive(next, states, columns, row []uint8, a, b, c uint8) {
	n := len(next)
	if n <= 16 || n%16 == 0 {
		setAliveLoop(next, states, columns, row, a, b, c)
		return
	}
	setAliveLoop(next[:n&^15], states, columns, row, a, b, c)
	setAliveLoop(next[n-16:], states[n-16:], columns[n-16:], row[n-16:], a, b, c)
}

func addAlive(next, states []uint8, a, b, c uint8) {
	n := len(next)
	if n <= 16 || n%16 == 0 {
		addAliveLoop(next, states, a, b, c)
		return
	}
	addAliveLoop(next[:n&^15], states, a, b, c)
	addAliveLoop(next[n-16:], states[n-16:], a, b, c)
}

// The loops below first cut every row to the same length, so that the compiler
// can tell that no index is out of bounds and leave out the checks.

func addRowsLoop(sums, above, row, below []uint8) {
	n := len(sums)
	above, row, below = above[:n], row[:n], below[:n]
	for i := range sums {
		sums[i] = above[i] + row[i] + below[i]
	}
}

func setAliveLoop(next, states, columns, row []uint8, a, b, c uint8) {
	n := len(next)
	states, row = states[:n], row[:n]
	left, middle, right := columns[:n], columns[1:n+1], columns[2:n+2]
	for i := range next {
		// The columns count the cell itself too: 16 for its state, minus 1.
		state := left[i] + middle[i] + right[i] + row[i]*15
		states[i] = state
		next[i] = equal(state, a) | equal(state, b) | equal(state, c)
	}
}

func addAliveLoop(next, states []uint8, a, b, c uint8) {
	states = states[:len(next)]
	for i := range next {
		state := states[i]
		next[i] |= equal(state, a) | equal(state, b) | equal(state, c)
	}
}

func equal(a, b uint8) uint8 {
	if a == b {
		return 1
	}
	return 0
}
