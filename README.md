# vita

Naive implementation of [Conway's Game](https://en.wikipedia.org/wiki/Conway%27s_Game_of_Life)
of Life in WebAssembly, written twice: in Go and in [Blood](https://github.com/anomalyco/blood)

Live demo: https://acifani.github.io/vita/. The **Engine** switch swaps Go for Blood in the middle of a game.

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
blood pkg add github:acifani/vita@blood-v0.1.0 --path=blood/vita
```

```blood
let cells = Vec.filled<u8>(400, vita.DEAD)
let next = Vec.filled<u8>(400, vita.DEAD)
vita.place(mut cells, 20, 20, 5, 5, vita.GLIDER)
vita.tick(cells, mut next, 20, 20, vita.CONWAY)
```

## Related

Vita is also used in [Cloudlife](https://github.com/deadprogram/cloudlife), and shown in the 2024 GoLab talk [Closing keynote: "Life, the Universe, and everything GO" - Ron Evans](https://www.youtube.com/watch?v=GkS7iLYcRsM).
