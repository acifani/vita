# vita

Naive implementation of [Conway's Game](https://en.wikipedia.org/wiki/Conway%27s_Game_of_Life)
of Life in WebAssembly, written twice: in Go and in [Blood](https://github.com/anomalyco/blood)

Live demo: https://acifani.github.io/vita/. The **Engine** switch swaps Go for Blood in the middle of a game.

## Layout

- `lib/game`: the game as a Go library, `github.com/acifani/vita/lib/game`
- `main.go`: the Go build of the website's engine
- `blood`: the game and the website's engine in Blood
- `public`: the website. `engines.js` gives both builds the same interface, and `index.js` draws the grid

## Development

You need [TinyGo](https://tinygo.org/getting-started/install/), Blood 0.0.22 with `clang` and `wasm-ld`, and Node.js for `make test_engines`.

```shell
make test          # test the Go and Blood code
make test_engines  # build both and check that they play the same games
make run           # build and serve the website on http://localhost:8080
```

Blood is an early pre-alpha language and updates can break this code, so `blood/package.blood` and `.github/actions/setup-blood` pin its version. Change them together.

## Related

Vita is also used in [Cloudlife](https://github.com/deadprogram/cloudlife), and shown in the 2024 GoLab talk [Closing keynote: "Life, the Universe, and everything GO" - Ron Evans](https://www.youtube.com/watch?v=GkS7iLYcRsM).
