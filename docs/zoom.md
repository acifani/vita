# The game inside each cell

With Blood and Conway's rules, zooming into a cell of the website's grid shows the game of Life that it is made of. The cells of that game have games inside them too, up to 64 layers deep.

`blood/vita/hashlife/zoom.blood` plays them, `blood/web/zoom` exports it, `public/zoom.js` owns the memory, and `public/index.js` draws.

## Before you change it

- `public/zoom.js` repeats some numbers of `zoom.blood`: the five constants at the top, and the results of `zoom_prepare` and `zoom_advance`. Change both files together.
- When the grid changes other than by playing, call `setGrid` and then `restart`, or the layers keep showing the old one.
- When you change `cells.bin`, update the date and the description in `public/giant-cell/README.txt`.
- `test/zoom.test.mjs` compares each layer with the one above it. It doesn't cover drawing or speed, so also zoom in a browser.

## Giant cells

A giant cell is Brice Due's [OTCA metapixel](https://conwaylife.com/wiki/OTCA_metapixel), a pattern of 2,048 × 2,048 cells. Giant cells next to each other play Conway's Life, and take 35,328 generations for one of theirs. One that is on is full of spaceships, and one that is off is almost empty.

`blood/web/zoom/pack.mjs` makes `cells.bin`, with the ten that we need, from `metapixel-galaxy.mc`, a file of [Golly](https://golly.sourceforge.io).

### License

We treat the pattern as GPL, version 2 or later. The file has no license of its own, and Golly is GPL but doesn't say whether that covers its patterns. Golly's credits thank Brice Due and others "who allowed us to distribute their fantastic patterns".

The rest of vita stays under MIT, which is [compatible with the GPL](https://www.gnu.org/licenses/license-list.html#Expat). If the website and the pattern count as one program, the website as a whole has to follow the GPL. So `public/giant-cell` has the original file, the GPL and a notice, and the website deploys them with `cells.bin`. The pattern stays in that folder, which keeps the libraries under MIT only.

## Layers and patches

The grid is layer 0, and any engine can play it. Each layer is the games inside the cells of the one above. A whole layer is too big to play: under a 64 × 64 grid, layer 3 has 5 × 10^11 cells on each side.

So a layer only has a **patch** of 16 × 16 giant cells around what is in sight. The 16 × 16 cells above say which of them are on. That is enough to make a patch at any place and time, so we save nothing when you leave.

- **Edges.** Giant cells at the edge of a patch miss some neighbors, so the outer 3 on each side can be wrong, and the 10 in the middle are right. That is why a layer starts when 8 giant cells fill the canvas, and why `zoom_prepare` makes a new patch when the view gets close to an edge.
- **Time.** When a layer has played 35,328 generations, the one above plays one. The cells above are then different, so the layer needs a new patch.
- **Late changes.** Giant cells turn on or off between generations 4,096 and 8,192. Until then they show the generation before. A new layer starts at 8,192, because starting at 0 takes 4 times as many generations.
- **Seams.** A giant cell keeps traces of its past, so two patches of the same place can differ in a few dozen cells out of millions. The tests allow for that.

## Speed and memory

These are from Node.js 26 on an i5-13600KF.

- Playing 512 generations of a patch takes about 0.2 ms on average.
- The tree has 2^20 nodes, and the zoom takes about 43 MB in all. With half the nodes, playing takes 10 times longer, because the memory keeps filling up. With a quarter, it doesn't fit.
- When the memory is full, `sweep` keeps the nodes of the patches and forgets the rest. That takes about 50 ms.
- The first patch takes about 60 ms, and the next ones about 1. `zoom_prepare` does up to 2,048 generations per call, so that the page can draw in between. Until a patch is ready, the page shows the cells above as squares.

The smaller cells look, the faster their layer plays, up to 512 times the speed slider. Cells that look big slow down. This hides the change of speed on the way into a cell.
