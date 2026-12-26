# Hashlife

Hashlife plays the same games as the other engines with another algorithm. The code is in `lib/experimental/hashlife` (Go) and `blood/vita/hashlife` (Blood). This page explains the algorithm and the decisions behind our version.

## When to use it

Use it for grids that settle, and advance many generations per call, ideally a multiple of 16. These are microseconds per generation in WebAssembly, for a random 176×176 Conway grid:

| Engine | Generations 0 to 128 | 128 to 1,024 | 1,024 to 4,096 | 4,096 to 16,384 |
|---|---|---|---|---|
| Go | 23.6 | 21.2 | 21.2 | 21.2 |
| Go, SIMD | 8.0 | 5.5 | 5.2 | 5.1 |
| Blood | 5.8 | 3.6 | 3.5 | 3.6 |
| Go hashlife, 16 per call | 16.1 | 7.5 | 0.79 | < 0.01 |
| Go hashlife, 1 per call | 80.6 | 46.8 | 5.7 | 0.05 |
| Blood hashlife, 16 per call | 17.2 | 8.1 | 0.85 | 0.01 |
| Blood hashlife, 1 per call | 102.9 | 61.0 | 7.2 | 0.10 |

Seeds never settles. With that rule, hashlife takes about 15 µs with 16 generations per call, against 5.0 for Go with SIMD and 3.5 for Blood.

These are averages of three grids, measured once in Node.js 26 on an i5-13600KF.

## How it works

The grid is a tree of squares. A node of level k is a square of 2^k × 2^k cells, made of four nodes of level k−1. The leaves are 8×8 cells, which is level 3.

Equal squares are the same node. Before making a node, `find` looks in a hash table for one with the same four children.

Each node remembers its **result**, which is its middle square up to 2^(k−2) generations later. Cells outside the node can't affect the middle sooner than that, because changes spread by one cell per generation.

```
+---------------+
|   +-------+   |     A 16×16 node, and its 8×8 result
|   | result|   |     up to 4 generations later.
|   +-------+   |
+---------------+
```

To work out the result of a node after 2^j generations:

1. Cut it into nine overlapping squares of level k−1.
2. If k−2 ≤ j, take the result of each, which is half of the time. This is a full jump. Otherwise take the middle of each as it is now, which is a partial jump.
3. Join the nine into four overlapping squares, take the result of each, and join those.

A 16×16 node is the base case. `play` works out its generations directly, four rows at a time.

## Decisions

### Cells past the edge are wall

A remembered result has to hold wherever the square is. Our cells past the edge are always dead, so a square at the edge has a different future from the same cells in the middle.

Each leaf therefore has two 64-bit numbers. One says which cells are alive, the other which are inside the grid. Both identify the leaf, so a square at the edge is a different node. `play` keeps the cells outside dead in every generation.

Clearing the outside after each jump would be wrong, because a cell born there could already have affected the ones inside. Golly avoids this by going [one generation at a time](https://raw.githubusercontent.com/AlephAlpha/golly/master/gui-wx/wxcontrol.cpp) on bounded grids.

### Partial results have their own table

The result of a full jump doesn't depend on j, so the node stores it. The result of a partial jump does, so it goes in a table looked up by node and step. A first version kept one partial result per node, and the steps of a call kept erasing each other's results. 15 generations per call were 180 times slower than 16.

### Memory has a fixed size

The unsafe Go builds never free memory, so hashlife reserves one block at the start. When it is full, the engine writes the grid out to bytes, forgets every node, and tries again. If a jump doesn't fit in empty memory either, it tries a shorter one. If not even 16 generations fit, `Universe` doubles the memory.

The block has 65,536 nodes, about 2 MB. On a 176×176 grid, more memory was no faster, and 16 times more was slower. The website gives Blood four times as much for its biggest grid, 704×704, because a random one doesn't fit in less than twice the usual.

`Resize` in Go keeps the block, because the page calls it each time the size slider moves.

### Build options are those of the plain engine

In a prototype, building for speed with `-opt=2` made the file over 40% bigger and at most 5% faster. SIMD made no difference, so there is no build with both.

### Blood has two layers

A Blood export can't keep anything until the next call, so the website has to own the memory. It calls `advance` and `sync`, which work on memory they are given. `Universe` is for other programs, and owns its memory.

## What the tests miss

The tests compare every cell with the plain engines. Two mistakes still pass them, because they only go wrong when two hashes clash:

- Using one hash table for both leaves and larger nodes. The bits of a leaf could match the children of a node.
- Choosing the slot of a partial result by its step, without also comparing the step.

## Further reading

- [Tomas Rokicki, "Life Algorithms"](https://www.gathering4gardner.org/g4g13gift/math/RokickiTomas-GiftExchange-LifeAlgorithms-G4G13.pdf) compares many algorithms on huge grids.
- [copy/life](https://raw.githubusercontent.com/copy/life/master/life.js) is a readable version in JavaScript.
- [Tony Finch's `hashlife.c`](https://dotat.at/prog/life/hashlife.c) has detailed comments.
- [Golly's `hlifealgo.cpp`](https://raw.githubusercontent.com/AlephAlpha/golly/master/gollybase/hlifealgo.cpp) is the reference program. It frees unused nodes instead of forgetting them all.
