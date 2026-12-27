# vita

Conway's Game of Life in WebAssembly, in Go and in [Blood](https://github.com/anomalyco/blood). The website swaps engines in the middle of a game, so all of them must play identical games.

## Layout

- `lib/game`: the Go library. Other projects import it, so keep its exported names working.
- `lib/experimental`: other implementations in Go, one package each. Their names can change.
- `main.go`: the website's engine in Go. The `Makefile` builds every implementation, which `universe*.go` picks with a build tag, both safe and unsafe. Unsafe builds never free memory, so `advance` must allocate nothing.
- `blood/vita`: the Blood library. Other projects add it, so keep its public names working. Keep native code and `@export` in `blood/web`: a library that has them needs its users' approval.
- `blood/vita/hashlife`: a second public Blood package, `vita.hashlife`, under the same constraints. Its `Universe` has the same methods as `vita.Universe`. Change both together.
- `blood/web`, `blood/web/hashlife`: the website's engines in Blood. They export the same functions, and `hashlife` adds `vita_sync`. Exports can't keep state between calls, so JavaScript owns the memory.
- `blood/vita/hashlife/zoom.blood`, `blood/web/zoom`, `public/zoom.js`, `public/giant-cell`: the game inside each cell, which the website shows when you zoom in with Blood. Read `docs/zoom.md` before changing any of them. `public/giant-cell` is GPL, so only the website can use it.
- `workspace.blood`: must stay at the top of the repository, or other projects can't add `vita.hashlife`.
- `public`: the website. `engines.js` gives all the builds one interface.

Read `docs/hashlife.md` before changing either hashlife package. It has the reasons behind the design, and the mistakes that the tests miss.

## Development

You need Go, [TinyGo](https://tinygo.org/getting-started/install/), Blood with `clang` and `wasm-ld`, and Node.js for `make test_engines`.

```shell
make test          # test the Go and Blood code
make test_engines  # build the engines and the zoom, and check that they play the same games
make run           # build and serve the website on http://localhost:8080
```

Run `make test_engines` after changing any engine. Pushing to `main` deploys the website.

## Versions

- **Go:** `toolchain` in `go.mod` is the version we build with. `go` is the oldest one that users of the library can have.
- **TinyGo:** set in both files in `.github/workflows`. Each release only works up to a certain Go version, so update the two together.
- **Blood:** `toolchain` in `workspace.blood`. It is pre-alpha, and any update can break the code.

## Releases

The Go and Blood libraries have separate tags: `v1.2.3` releases Go, and `blood-v1.2.3` releases both Blood packages. For Blood, first set the version in `blood/vita/package.blood`, `blood/vita/hashlife/package.blood` and the README.
