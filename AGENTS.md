# vita

Conway's Game of Life in WebAssembly, written twice: in Go and in [Blood](https://github.com/anomalyco/blood). The website can swap one for the other in the middle of a game, so both have to behave the same.

## Layout

- `lib/game`: the game as a Go library, `github.com/acifani/vita/lib/game`. Other projects import it, so keep its exported names working.
- `main.go`: the Go build of the website's engine
- `blood`: the game and the website's engine in Blood
- `public`: the website. `engines.js` gives both builds the same interface, and `index.js` draws the grid.

## Development

You need Go, [TinyGo](https://tinygo.org/getting-started/install/), Blood with `clang` and `wasm-ld`, and Node.js for `make test_engines`.

```shell
make test          # test the Go and Blood code
make test_engines  # build both and check that they play the same games
make run           # build and serve the website on http://localhost:8080
```

Pushing to `main` deploys the website.

## Versions

- **Go:** `toolchain` in `go.mod` is the version we build with. `go` is the oldest one that users of the library can have.
- **TinyGo:** set in both files in `.github/workflows`. Each release only works up to a certain Go version, so update the two together.
- **Blood:** `toolchain` in `blood/package.blood`. It is pre-alpha, and any update can break the code.
