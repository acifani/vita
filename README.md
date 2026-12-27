# vita

[Conway's Game of Life](https://en.wikipedia.org/wiki/Conway%27s_Game_of_Life) in WebAssembly, written in Go and in [Blood](https://github.com/anomalyco/blood).

Try it at https://acifani.github.io/vita/. You can switch between Go and Blood in the middle of a game, and turn on [hashlife](docs/hashlife.md) under "Engine options". With Blood, you can zoom into a cell to see [a game inside it](docs/zoom.md).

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

To manage the memory yourself, call `vita.tick` and the other functions on your own slices of cells.

### Hashlife

[Hashlife](docs/hashlife.md) is another algorithm for the same games. Once a grid settles, it takes less than 0.1 µs per generation. Advance at least 16 generations per call, because one at a time is slower than the plain version until then.

In Go, import `github.com/acifani/vita/lib/experimental/hashlife` and call `u.Advance(16, game.Conway)`. Its names can still change.

In Blood, add this package and use `vita.hashlife.Universe` instead of `vita.Universe`:

```shell
blood pkg add github:acifani/vita@blood-v0.2.0 --path=blood/vita/hashlife --name vita.hashlife
```

## Related

Vita is also used in [Cloudlife](https://github.com/deadprogram/cloudlife), and shown in the 2024 GoLab talk [Closing keynote: "Life, the Universe, and everything GO" - Ron Evans](https://www.youtube.com/watch?v=GkS7iLYcRsM).

## License

[MIT](LICENSE), except for [`public/giant-cell`](public/giant-cell/README.txt). That folder has Brice Due's OTCA metapixel, which comes from [Golly](https://golly.sourceforge.io) and is under the GNU General Public License, version 2 or later. Only the website uses it.
