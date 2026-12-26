# vita

Implementation of [Conway's Game](https://en.wikipedia.org/wiki/Conway%27s_Game_of_Life)
of Life in WebAssembly, written twice: in Go and in [Blood](https://github.com/anomalyco/blood)

Live demo: https://acifani.github.io/vita/. The **Engine** switch swaps Go for Blood in the middle of a game, and **Hashlife** under **Engine options** swaps the plain algorithm for [one that remembers what it has seen](docs/hashlife.md).

## Use it in your project

In Go:

```shell
go get github.com/acifani/vita/lib/game
```

```go
package main

import (
	"fmt"

	"github.com/acifani/vita/lib/game"
)

func main() {
	u := game.NewUniverse(20, 20)
	u.Randomize(50)
	u.Tick()
	fmt.Println(u)
}
```

In Blood:

```shell
blood pkg add github:acifani/vita@blood-v0.2.0 --path=blood/vita
```

```blood
let u = vita.Universe.new(20, 20)
u.place(5, 5, vita.GLIDER)
u.advance(16, vita.CONWAY)

let cells = Vec.filled(u.size(), vita.DEAD)
u.read(mut cells)
```

If you would rather own the memory, `vita.tick` and the other functions work on plain slices of cells.

### Hashlife

[Hashlife](docs/hashlife.md) plays the same games with another algorithm. It is much faster once a grid has settled, if you advance many generations at once. It is slower on chaotic grids, or one generation at a time.

In Go, import `github.com/acifani/vita/lib/experimental/hashlife` and call `u.Advance(16, game.Conway)`. It is an experiment, so its names can change.

In Blood, add this package too, and use `vita.hashlife.Universe` in place of `vita.Universe`:

```shell
blood pkg add github:acifani/vita@blood-v0.2.0 --path=blood/vita/hashlife --name vita.hashlife
```

## Related

Vita is also used in [Cloudlife](https://github.com/deadprogram/cloudlife), and shown in the 2024 GoLab talk [Closing keynote: "Life, the Universe, and everything GO" - Ron Evans](https://www.youtube.com/watch?v=GkS7iLYcRsM).
