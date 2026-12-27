//go:build wasm

// Command vita is the Go build of the game that the website runs. The page
// calls the exported functions below and draws the cells itself, so nothing
// here touches the DOM.
//
// The universe*.go files pick the implementation of the game with a build tag.
package main

import (
	"unsafe"

	"github.com/acifani/vita/lib/game"
)

var (
	universe *Universe
	cells    []uint8 // where the page reads and writes the universe
	rule     = game.Conway
)

func main() {}

// create starts an empty universe and returns the address of the buffer that
// load and save copy. The page calls it once, before anything else.
//
//go:wasmexport create
func create(height, width uint32) unsafe.Pointer {
	universe = newUniverse(height, width)
	cells = make([]uint8, universe.Size())
	return unsafe.Pointer(unsafe.SliceData(cells))
}

//go:wasmexport load
func load() {
	universe.Write(cells)
}

//go:wasmexport save
func save() {
	universe.Read(cells)
}

// advance moves on count generations.
//
//go:wasmexport advance
func advance(count uint32) {
	universe.Advance(count, rule)
}

// tick is short for advance(1).
//
//go:wasmexport tick
func tick() {
	advance(1)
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
	switch id {
	case 1:
		figure = game.Pulsar()
	case 2:
		figure = game.GliderGun()
	}
	universe.SetRectangle(row-figure.DeltaX(), column-figure.DeltaY(), figure.Values())
}

//go:wasmexport randomize
func randomize(livePopulation uint32) {
	universe.Randomize(int(livePopulation))
}
