# Hashlife for vita

How the hashlife algorithm works, and how vita uses it in Go and in Blood. It plays exactly the same games as the other engines, so the website can swap it in the middle of a game.

The code is in `lib/experimental/hashlife` and `blood/vita/hashlife`. Some decisions were made with throwaway prototypes. Where a number comes from one of those, the text says so.

## In short

- **It fits.** Textbook hashlife assumes an endless plane, and vita's grid has dead edges. Marking the cells past the edge as "wall" solves this exactly, for jumps of any length.
- **It pays off only when it jumps.** Advancing 16 generations at a time, it catches up with the fastest engine after roughly 3,000 generations of a random Conway grid, and after that costs almost nothing. One generation at a time, it is much slower than the others until the grid settles.
- **It is a bad fit for Seeds.** That rule stays chaotic, so there is little to remember. Hashlife stays 3 to 5 times slower than Go with SIMD and Blood there, even with jumps.
- **It needs to be asked for many generations at once.** Every engine has `advance(count)` for this.

## How the algorithm works

The current engines do the same work for every cell in every generation. Hashlife notices that most of that work is repeated: an empty area, a block or a blinker looks the same wherever it is, and always has the same future. It works out each future once and remembers it.

It needs three ideas.

### 1. The grid is a tree of squares

A square of 2^k × 2^k cells is a **node of level k**. It has four children of level k−1: `nw`, `ne`, `sw` and `se`. At the bottom are the **leaves**, small squares that hold the cells themselves. Ours are 8×8, so they are level 3, and their cells fit in one 64-bit number.

### 2. Equal squares are the same node

Before making a node, look for one with the same four children in a hash table, and use that one if it exists. Two squares are then equal exactly when their node numbers are, and an empty grid of any size takes one node per level. Nodes never change after they are made.

### 3. Each node remembers its future

The cells outside a square affect the ones inside, and this effect moves at most one cell per generation. So the future of a whole square cannot be known from the square alone, but the future of its middle can, for a while.

The **result** of a node of level k is its middle square, of level k−1, up to 2^(k−2) generations later. It is stored in the node, so it is worked out once.

```
+---------------+
|               |     A 16×16 node (level 4).
|   +-------+   |     Its result is the 8×8 middle (level 3),
|   | result|   |     up to 4 generations later: the outside
|   |       |   |     is 4 cells away, so it can't arrive sooner.
|   +-------+   |
|               |
+---------------+
```

### Working out a result

For a node of level 5 or more, with step 2^j:

1. Cut it into **nine overlapping squares** of level k−1, three by three. The corners are the children, and the others are joined from grandchildren:

   ```
   nw                               (nw.ne, ne.nw, nw.se, ne.sw)   ne
   (nw.sw, nw.se, sw.nw, sw.ne)     (nw.se, ne.sw, sw.ne, se.nw)   (ne.sw, ne.se, se.nw, se.ne)
   sw                               (sw.ne, se.nw, sw.se, se.sw)   se
   ```

2. Turn each of the nine into its middle, of level k−2:
   - **Full jump** (k−2 ≤ j): take its *result*. This moves on half of the time.
   - **Partial jump** (k−2 > j): take its middle as it is now. No time passes.
3. Join the nine into **four overlapping squares** of level k−1: (0,1,3,4), (1,2,4,5), (3,4,6,7) and (4,5,7,8), counting row by row.
4. Take the result of each of the four, and join them. That is the answer.

A full jump moves on 2^(k−2) generations, half in step 2 and half in step 4. A partial jump moves on 2^j, all in step 4.

A 16×16 node (level 4) has four leaves for children, and is the **base case**: play 1, 2 or 4 generations directly with bit operations and keep the middle 8×8.

### Why it is fast, and when it isn't

Without memory, this is slower than the plain method: up to 13 recursive calls per node. All the gain comes from asking for the same node again. Settled grids repeat almost everything. Random ones repeat almost nothing, so they pay for the hash tables and get little back.

## What is different in vita

### Dead edges

**Problem.** A remembered result must hold wherever the square is. But a cell past the edge of our grid is always dead, so a square on the edge has a different future from an identical one in the middle. Clearing the cells outside after each jump is wrong for jumps longer than one generation: a cell born outside would already have affected the ones inside.

Golly, the reference program, has this limit. On a bounded grid it goes back to one generation at a time and cleans the border after each ([`wxcontrol.cpp`](https://raw.githubusercontent.com/AlephAlpha/golly/master/gui-wx/wxcontrol.cpp), `StepPattern`).

**Choice.** Give each cell a second bit, *inside* or *wall*. Wall cells are dead and stay dead. A leaf is then two 64-bit numbers, `cells` and `inside`, and both are part of its identity in the hash table. The base case needs one more operation per generation: `next & inside`.

Now an edge square and a middle square are different nodes, and every remembered result is right again. The cost is small: only squares that touch an edge are stored separately, and `inside` moves along unchanged.

We found no other project that does this, so there is nothing to compare it with except our own tests. Those compare every cell with the plain engines.

It also makes the tree simple. The grid sits in the top left of the smallest square of 2^k that holds it (at least 16×16), and the rest is wall. To jump, surround that square with walls so that it becomes the middle of a square twice as big, and take the result. The grid never grows, so the tree never does either.

### Any number of generations

Split the count into powers of two, largest first: 21 = 16 + 4 + 1. If 2^j is more than the square allows, surround it with more walls first.

Results have to be remembered per step, and there are two kinds:

- **Full** results don't depend on the step, so each node has one field for them that is never out of date.
- **Partial** results do. Keep them in a separate table, looked up by node *and* step. A newer entry simply replaces an older one in the same slot.

Don't use one partial field per node, labelled with its step. The first prototype did, and 15 generations at a time (8 + 4 + 2 + 1) was about 180 times slower than 16 on a settled grid, because each step erased what the others had remembered.

### Memory

**Problem.** Every new square makes nodes. A random 176×176 grid made 880,000 in 2,000 generations when advancing one at a time, and 100,000 when advancing 16 at a time. Seeds never stops making them. The unsafe Go builds never free memory, and in Blood the memory belongs to JavaScript.

**Choice.** One block of memory of a fixed size, reserved at the start, with nodes numbered by 32-bit integers. Number 0 means "none". When the block is full, write the grid out to bytes, empty everything, and build the tree again from the bytes.

This forgets every remembered result, where Golly's garbage collector keeps the useful ones. Emptying is far simpler, works the same in both languages, and costs little here because the grid is small. The size hardly matters either:

| Nodes | Memory | Per generation, one at a time | Per generation, 16 at a time |
|---|---|---|---|
| 16,384 | 0.5 MB | 44–48 µs | 8–9 µs |
| **65,536** | **2.1 MB** | **41–42 µs** | **7–8 µs** |
| 262,144 | 8.4 MB | 43–50 µs | 7–8 µs |
| 1,048,576 | 34 MB | 63–80 µs | 8–9 µs |

(First 1,024 generations of Conway, 176×176, six random grids, prototype in native Go.) More memory is even slower one at a time, probably because it no longer fits in the processor's cache. So both versions start with 65,536 nodes.

Three rules follow:

- **It can fill up in the middle of a jump.** Then every function returns 0, and nothing half-done is remembered. Empty, rebuild and try again. If it still doesn't fit, try a smaller step. If even 16 generations don't fit in empty memory, the grid is too big for it: `Universe` doubles the memory, and the Blood function under it reports how many generations are left.
- **Node numbers are only valid until the next emptying.** The partial results and the ready-made wall nodes must be emptied too.
- **Keep the block when the grid changes size.** `create` runs each time the size slider moves. A new block each time would leak 2.1 MB per move in the unsafe builds.

How far to jump at once follows from the memory too. Start with 16 generations, and double that each time a jump makes few new nodes (less than a quarter of the total).

### Rules and edits

- **Another rule:** every remembered result is wrong. Empty everything and rebuild. The nodes themselves are still valid, but emptying is simpler.
- **Edits** (`toggle`, `place`, `load`, `randomize`): change the bytes and rebuild the tree before the next jump. Old nodes and results stay valid, so there is nothing to empty.
- **Reading:** write the bytes out only when the page asks. This took 13 µs for 176×176 in the prototype.
- **B0 rules** (dead cells with no neighbours are born) are not a problem as long as walls stay dead, but none of our rules is one, and we didn't test it.

## The data

Everything is 32-bit integers, so the same layout works for Go slices and for one block of memory in Blood.

| Part | Entries | Each |
|---|---|---|
| Nodes | N | 6 words: 4 children, full result, next in chain |
| Hash table for nodes | N | 1 word: first node of the chain |
| Hash table for leaves | N / 4 | 1 word |
| Partial results | N / 4 | 3 words: node, step, result |

That is 32 bytes per node in total. In Blood it is all one block, with a header for the current grid, the rule and the ready-made walls.

A leaf uses the same four words as the children of a node: two for `cells`, two for `inside`. It needs its own hash table, because the same four numbers could also be a valid list of children.

Compare all four words on every lookup, never just the hash. A collision then costs time, but never gives a wrong game.

## The base case

This matters more than it looks. The literature says hash lookups dominate, but that is about huge patterns. In the first prototype, 87% of the time went here. Working on four rows at a time instead of one made chaotic grids three times faster in WebAssembly.

Keep the 16×16 cells in four 64-bit words, four rows of 16 bits each, and count neighbours with bitwise adders:

```go
// above and below are the cells shifted by one row, across the words.
s0, s1 := above^below, above&below   // the two cells above and below, as a 2-bit number
t0, t1 := s0^here, s1|s0&here        // the whole column of three
l0, l1, r0, r1 := t0<<1, t1<<1, t0>>1, t1>>1 // the columns on each side

x := l0 ^ r0
n0 := x ^ s0                         // n3 n2 n1 n0 is the number of neighbours, 0 to 8
c0 := l0&r0 | x&s0
y, z := l1^r1, s1^c0
n1 := y ^ z
p, q, v := l1&r1, s1&c0, y&z
n2 := p ^ q ^ v
n3 := p&q | p&v | q&v
```

Then, for each neighbour count that keeps or creates a cell in the current rule, select the cells with that count. This works for any rule without a table. Prepare the masks for the counts once per rule.

The one-column shifts leak bits into the first and last column of the next row. That is harmless: those columns are already wrong after one generation, and the error moves in one column per generation, so after 4 it hasn't reached the middle.

A 65,536-entry table of all 4×4 squares is the usual alternative. It has to be rebuilt for each rule and handles fewer cells at a time.

**SIMD doesn't help yet.** Building the prototype with SIMD turned on changed nothing measurable. With four rows at a time, the base case is about 60% of the time on a chaotic grid, so hand-written SIMD could gain something, but not a lot.

## Speed

176×176, average of three random grids with 40% alive, WebAssembly in Node.js 26 on an i5-13600KF. Microseconds per generation, so lower is better. These are the builds of the website. The plain engines take the same time however many generations they get at once.

**Conway.** The grid gets calmer from left to right.

| Engine | 0–128 | 128–1,024 | 1,024–4,096 | 4,096–16,384 | First 4,096, total |
|---|---|---|---|---|---|
| Go | 23.6 | 21.2 | 21.2 | 21.2 | 87 ms |
| Go, SIMD | 8.0 | 5.5 | 5.2 | 5.1 | 22 ms |
| Blood | 5.8 | 3.6 | 3.5 | 3.6 | 15 ms |
| Go hashlife, 1 at a time | 80.6 | 46.8 | 5.7 | 0.05 | 70 ms |
| Go hashlife, 16 at a time | 16.1 | 7.5 | 0.79 | < 0.01 | 11 ms |
| Blood hashlife, 1 at a time | 102.9 | 61.0 | 7.2 | 0.10 | 90 ms |
| Blood hashlife, 16 at a time | 17.2 | 8.1 | 0.85 | 0.01 | 12 ms |

**Seeds** never settles, so the times stay the same for the whole game: Go 19, Go with SIMD 5.0, Blood 3.5, and hashlife by 16 about 15 in Go and 16 in Blood. One at a time it is 73 and 91.

**Day & Night** settles sooner. By 16, Go hashlife goes from 23 to 6.8, then 0.69, then almost nothing. Go with SIMD stays at 8.0 and Blood at 3.5.

In Chrome at full speed, a settled grid runs at about 90 million generations per second in Go and 60 million in Blood.

These are single runs on one computer. Trust the big differences, not the last digit.

## In vita

### Go

`hashlife.Universe` has the same methods as `simd.Universe`, plus `Resize`. `universe_hashlife.go` picks it with the `hashlife` build tag.

The algorithm is one more choice next to SIMD and safety, but hashlife with SIMD gains nothing today, so there is no such build.

**Build options.** They hardly change the speed, so the smallest file wins, and hashlife is built like the plain engine. These are microseconds per generation for the prototype, over the first 1,024 of a random Conway grid. Each is the best of 7 runs.

| Build | Size | 1 at a time | 16 at a time |
|---|---|---|---|
| Safe, `-opt=2` | 26.1 KB | 49 | 8.7 |
| Safe, `-opt=2`, SIMD on | 26.2 KB | 48 | 8.7 |
| **Safe, `-opt=z` and `wasm-opt -Oz`** | **18.3 KB** | **51** | **8.9** |
| Unsafe, `-opt=2` | 15.4 KB | 43 | 8.1 |
| **Unsafe, `-opt=z` and `wasm-opt -Oz`** | **10.6 KB** | **44** | **8.4** |

The final builds are slightly bigger: 19.7 KB safe and 11.9 KB unsafe. Unsafe is a little faster, mostly because it leaves out the index checks. The garbage collector has almost nothing to do, because the memory is reserved once.

### Blood

There are two layers:

- **`vita.hashlife.advance` and `sync`** work on memory that the caller owns. The website needs this: Blood has no global variables, so an export can't keep anything until the next call.
- **`vita.hashlife.Universe`** owns its memory. It has the same methods as `vita.Universe`, so a program switches by changing one name. `read` copies the cells into a buffer instead of lending them, because hashlife keeps them in a tree.

It is a package of its own, so whoever only wants `vita` doesn't get it. The website's build is a separate file for the same reason: it is 25 KB, and the plain one is 9 KB.

Good to know when changing it:

- The hash functions are marked `@overflow(wrap)`. Otherwise, arithmetic that overflows stops the program.
- Tests with random input run in an interpreter with a memory limit. 32,768 nodes were too many, so they use small grids and little memory.

### Website

- **The "Hashlife" checkbox** works for Go and for Blood. While it is on, SIMD is greyed out. "Go (fast)" stays SIMD and unsafe, because hashlife isn't always faster.
- **The batch size.** The page runs 16 generations between looks at the clock. When the time for a frame is up, it runs a single one more. That makes the total odd: blinkers repeat every two generations, so after an even number they would look frozen.
- **A jump can't be stopped halfway.** On a chaotic 176×176 grid, 16 generations take about 0.3 ms, which is fine within a frame.

## Mistakes to avoid

| Mistake | What happens |
|---|---|
| Using old results after the rule changes | A wrong game, only in areas seen before |
| Looking up a partial result without its step | The wrong number of generations |
| Remembering a result when memory ran out halfway | Broken nodes later on |
| Keeping node numbers after emptying | Points to unrelated squares |
| One hash table for both nodes and leaves | Cells read as children |
| Leaving `inside` out of a leaf's identity | Edges behave like the middle |

## Testing

The tests play the same game with `lib/game` or `vita`, and compare every cell. The cases that matter:

- Sizes one cell more than a power of two, smaller than the smallest node, and much wider than tall.
- Jumps of different lengths mixed in one game.
- All three rules, plus unusual ones.
- Changing the rule and editing cells between jumps.
- Very little memory, so that it fills up often, and grids too big for it.

`make test_engines` compares the WebAssembly builds with each other, and checks that the memory of the unsafe ones doesn't grow, also while the grid changes size.

To see if the Go tests catch mistakes, we put nine into the code on purpose. Eight made them fail. The ninth, one hash table for both nodes and leaves, did not, because it takes an unlikely clash to go wrong. The same goes for a partial result whose step picks the slot but isn't compared. So take care with those two: the tests won't warn you.

## Sources

Read directly, or in code:

- [Golly's `hlifealgo.cpp`](https://raw.githubusercontent.com/AlephAlpha/golly/master/gollybase/hlifealgo.cpp) (a mirror): 8×8 leaves, one result per node, garbage collection. It clears the affected results when the step changes.
- [copy/life](https://raw.githubusercontent.com/copy/life/master/life.js), in JavaScript: easy to read, handles any rule, and does partial jumps the way described above.
- [Tony Finch's `hashlife.c`](https://dotat.at/prog/life/hashlife.c): very well commented.
- [hilife](https://github.com/merefield/hilife), in Go: about 200 lines, with Go maps, for an endless plane.
- [Tomas Rokicki, "Life Algorithms"](https://www.gathering4gardner.org/g4g13gift/math/RokickiTomas-GiftExchange-LifeAlgorithms-G4G13.pdf), 2018: compares many algorithms on huge grids.

Read through summaries, so check the details before relying on them:

- [Rokicki's Dr. Dobb's article](https://jacobfilipp.com/DrDobbs/articles/DDJ/2006/0604/0604b/0604b.html), 2006, and [johnhw's tutorial](https://johnhw.github.io/hashlife/index.md.html).
- [Eric Lippert's series](https://ericlippert.com/2020/09/14/life-part-35/). In the chaotic phase of his test, hashlife was about 16 times slower than QuickLife.

Not read: Bill Gosper's original paper, "Exploiting regularities in large cellular spaces" (Physica D 10, 1984), and the ConwayLife wiki and forum, which refused automated access.
