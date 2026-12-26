//go:build wasm && simd

package main

import "github.com/acifani/vita/lib/experimental/simd"

type Universe = simd.Universe

var newUniverse = simd.NewUniverse
