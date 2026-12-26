//go:build wasm && hashlife

package main

import "github.com/acifani/vita/lib/experimental/hashlife"

type Universe = hashlife.Universe

// newUniverse keeps the memory of the last one, because some builds never free
// any.
func newUniverse(height, width uint32) *Universe {
	if universe == nil {
		return hashlife.NewUniverse(height, width)
	}
	universe.Resize(height, width)
	return universe
}
