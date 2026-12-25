//go:build wasm

// Command vita is the Go build of the game that the website runs. The page
// calls the exported functions below and draws the cells itself, so nothing
// here touches the DOM.
package main

import (
	"unsafe"

	"github.com/acifani/vita/lib/game"
)

var (
	universe *game.Universe
	cells    []uint8 // where the page reads and writes the universe
	rule     = game.Conway
)

func main() {}

// create starts an empty universe. The page calls it once, before anything else.
//
//go:wasmexport create
func create(height, width uint32) {
	universe = game.NewUniverse(height, width)
	cells = make([]uint8, universe.Size())
}

// buffer returns the address of the cells that load and save copy.
//
//go:wasmexport buffer
func buffer() unsafe.Pointer {
	return unsafe.Pointer(unsafe.SliceData(cells))
}

// load replaces the universe with the cells in the buffer.
//
//go:wasmexport load
func load() {
	universe.Write(cells)
}

// save copies the universe into the buffer.
//
//go:wasmexport save
func save() {
	universe.Read(cells)
}

//go:wasmexport tick
func tick() {
	universe.TickLifeLike(rule)
}

//go:wasmexport setRule
func setRule(id uint32) {
	switch id {
	case 1:
		rule = game.Seeds
	case 2:
		rule = game.DayAndNight
	default:
		rule = game.Conway
	}
}

//go:wasmexport toggle
func toggle(row, column uint32) {
	universe.ToggleCellAt(row, column)
}

//go:wasmexport place
func place(id, row, column uint32) {
	figure := game.Glider()
	if id == 1 {
		figure = game.Pulsar()
	}
	universe.SetRectangle(row-figure.DeltaX(), column-figure.DeltaY(), figure.Values())
}

//go:wasmexport randomize
func randomize(livePopulation uint32) {
	universe.Randomize(int(livePopulation))
}
