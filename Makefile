SHELL=/bin/bash

test: test_go test_blood

test_go:
	go vet ./cmd/... ./lib/... ./serve
	tinygo test -v ./lib/game/
	tinygo test -v ./lib/experimental/simd/
	tinygo test -v ./lib/experimental/hashlife/

test_blood:
	blood test && blood test --seeds 300

test_engines: build
	node --test test/*.test.mjs

# The Go engine is built in every combination of two choices.
# Nothing here prints anything, so panics just stop the game.
GO_WASM = tinygo build -target wasm -buildmode=c-shared -scheduler=none -no-debug -panic=trap

# 1. The implementation.
# lib/game, kept small. Here -opt=z is also faster than -opt=2.
PLAIN = -opt=z
# lib/experimental/hashlife, kept small too: other options are hardly faster.
HASHLIFE = -tags=hashlife -opt=z
# Makes these two even smaller.
SHRINK = "`tinygo env WASMOPT`" -Oz --converge --strip-producers --strip-target-features \
	--enable-bulk-memory --enable-mutable-globals --enable-nontrapping-float-to-int --enable-sign-ext
# lib/experimental/simd, kept fast.
SIMD = -tags=simd -opt=2 -llvm-features=+simd128

# 2. Safety.
SAFE = -gc=conservative
# Never frees memory, and doesn't check slice indexes, so a bug can corrupt
# memory instead of stopping the game. Advancing must not allocate anything. What
# leaks is up to about 1.5 MB when the grid changes size, and a little when a
# figure is added.
UNSAFE = -gc=leaking -nobounds

build_go: test_go
	$(GO_WASM) $(PLAIN) $(SAFE) -o ./public/vita.wasm .
	$(SHRINK) ./public/vita.wasm -o ./public/vita.wasm
	$(GO_WASM) $(PLAIN) $(UNSAFE) -o ./public/vita-unsafe.wasm .
	$(SHRINK) ./public/vita-unsafe.wasm -o ./public/vita-unsafe.wasm
	$(GO_WASM) $(SIMD) $(SAFE) -o ./public/vita-simd.wasm .
	$(GO_WASM) $(SIMD) $(UNSAFE) -o ./public/vita-simd-unsafe.wasm .
	$(GO_WASM) $(HASHLIFE) $(SAFE) -o ./public/vita-hashlife.wasm .
	$(SHRINK) ./public/vita-hashlife.wasm -o ./public/vita-hashlife.wasm
	$(GO_WASM) $(HASHLIFE) $(UNSAFE) -o ./public/vita-hashlife-unsafe.wasm .
	$(SHRINK) ./public/vita-hashlife-unsafe.wasm -o ./public/vita-hashlife-unsafe.wasm

build_blood: test_blood
	blood build vita.web --emit cdylib --target wasm32-unknown-unknown -o ./public/vita-blood.wasm
	blood build vita.web.hashlife --emit cdylib --target wasm32-unknown-unknown -o ./public/vita-blood-hashlife.wasm
	blood build vita.web.zoom --emit cdylib --target wasm32-unknown-unknown -o ./public/vita-blood-zoom.wasm

copy_wasm_exec:
	cp "`tinygo env TINYGOROOT`/targets/wasm_exec.js" ./public/

build: build_go build_blood copy_wasm_exec

run: build
	go run ./serve

.PHONY: test test_go test_blood test_engines build_go build_blood copy_wasm_exec build run
