//go:build wasm && !simd

package main

import "github.com/acifani/vita/lib/game"

type Universe = game.Universe

var newUniverse = game.NewUniverse
