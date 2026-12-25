SHELL=/bin/bash

test: test_go test_blood

test_go:
	tinygo test -v ./lib/game/

test_blood:
	cd blood && blood test && blood test --seeds 300 'vita.tick agrees with the rule written out'

# Plays the same games with both builds and compares every generation.
test_engines: build
	node --test test/engines.test.mjs

# Both builds favor speed over size: -opt=2 for Go, and Blood's default.
build_go: test_go
	tinygo build -o ./public/vita.wasm -target wasm -buildmode=c-shared -scheduler=none -no-debug -panic=trap -opt=2 .

build_blood: test_blood
	cd blood && blood build vita --emit cdylib --emit-header .blood/vita.h --target wasm32-unknown-unknown -o ../public/vita-blood.wasm

copy_wasm_exec:
	cp "`tinygo env TINYGOROOT`/targets/wasm_exec.js" ./public/

build: build_go build_blood copy_wasm_exec

run: build
	go run ./serve

.PHONY: test test_go test_blood test_engines build_go build_blood copy_wasm_exec build run
