# vita

Conway's Game of Life in WebAssembly, written twice: in Go and in [Blood](https://github.com/anomalyco/blood). The website can swap one for the other in the middle of a game, so both have to behave the same.

## Layout

- `lib/game`: the game as a Go library, `github.com/acifani/vita/lib/game`. Other projects import it, so keep its exported names working.
- `lib/experimental`: other implementations of the game in Go, one package each. Their names can change. `simd` is the only one so far.
- `main.go`: the website's engine in Go. The `Makefile` builds it in every combination of two independent choices: the implementation, which `universe*.go` picks with a build tag, and safe or unsafe, which is only about compiler options. Unsafe builds never free memory, so a tick must not allocate any.
- `blood/vita`: the game as a Blood package. Other projects can add it, so keep its public names working and don't give it native code or `@export`: they would have to approve it.
- `blood/web`: the website's engine in Blood
- `public`: the website. `engines.js` gives all the builds the same interface, `index.js` draws the grid, and `drip.js` animates the drop that falls from the engine switch.

## Development

You need Go, [TinyGo](https://tinygo.org/getting-started/install/), Blood with `clang` and `wasm-ld`, and Node.js for `make test_engines`.

```shell
make test          # test the Go and Blood code
make test_engines  # build all the engines and check that they play the same games
make run           # build and serve the website on http://localhost:8080
```

Pushing to `main` deploys the website.

## Versions

- **Go:** `toolchain` in `go.mod` is the version we build with. `go` is the oldest one that users of the library can have.
- **TinyGo:** set in both files in `.github/workflows`. Each release only works up to a certain Go version, so update the two together.
- **Blood:** `toolchain` in `blood/workspace.blood`. It is pre-alpha, and any update can break the code.

## Releases

The two libraries share this repository, so their tags differ: `v1.2.3` for Go and `blood-v0.1.0` for Blood. A plain `v` tag always releases the Go library. The Blood version is also in `blood/vita/package.blood` and in the README.
