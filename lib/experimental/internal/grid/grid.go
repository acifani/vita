// Package grid has the parts of a universe that don't depend on how it moves on
// to the next generation, for the experimental packages to share.
package grid

import (
	"crypto/rand"
	"errors"

	"github.com/acifani/vita/lib/game"
)

// Browsers refuse to give more random bytes than this at once.
const maxRandomBytes = 65536

var errInvalidLength = errors.New("invalid length")

// Grid has one byte per cell, row by row, and each one is Dead or Alive. Its
// methods do the same as those of game.Universe.
type Grid struct {
	Rows, Columns uint32
	Cells         []uint8
}

func New(height, width uint32) Grid {
	return Grid{Rows: height, Columns: width, Cells: make([]uint8, height*width)}
}

func (g *Grid) Size() int {
	return len(g.Cells)
}

func (g *Grid) Read(p []byte) (n int, err error) {
	if len(p) != len(g.Cells) {
		return 0, errInvalidLength
	}
	return copy(p, g.Cells), nil
}

func (g *Grid) Write(p []byte) (n int, err error) {
	if len(p) != len(g.Cells) {
		return 0, errInvalidLength
	}
	return copy(g.Cells, p), nil
}

func (g *Grid) ToggleCellAt(row, column uint32) {
	g.Cells[row*g.Columns+column] ^= game.Alive
}

// SetRectangle leaves out values that fall outside the grid, and the start can
// be outside too, like in package game.
func (g *Grid) SetRectangle(startingRow, startingColumn uint32, values [][]uint8) {
	for i, line := range values {
		for j, value := range line {
			row, column := startingRow+uint32(i), startingColumn+uint32(j)
			if row < g.Rows && column < g.Columns {
				g.Cells[row*g.Columns+column] = value
			}
		}
	}
}

// Randomize makes roughly livePopulation percent of the cells alive.
func (g *Grid) Randomize(livePopulation int) {
	for i := 0; i < len(g.Cells); i += maxRandomBytes {
		rand.Read(g.Cells[i:min(i+maxRandomBytes, len(g.Cells))])
	}
	for i, number := range g.Cells {
		g.Cells[i] = game.Dead
		if int(number)*100/256 < livePopulation {
			g.Cells[i] = game.Alive
		}
	}
}
