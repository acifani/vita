// Checks that all the builds of the Go and Blood engines play the same game. Run `make build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import "../public/wasm_exec.js";
import { loaders } from "../public/engines.js";

const HEIGHT = 40;
const WIDTH = 57; // Not a multiple of 8 or 16, so the leftover cells are covered too.

// Node cannot fetch files.
globalThis.fetch = async (url) =>
    new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });

const allEngines = () =>
    Promise.all(Object.values(loaders).map((load) => load(HEIGHT, WIDTH)));

const alive = (engine) => engine.cells().reduce((sum, cell) => sum + cell, 0);

// The next generation of the Seeds rule, one cell at a time.
function seeds(cells, height, width) {
    return cells.map((cell, i) => {
        const column = i % width;
        const row = (i - column) / width;
        let neighbors = -cell;
        for (let r = Math.max(0, row - 1); r <= Math.min(height - 1, row + 1); r++) {
            for (let c = Math.max(0, column - 1); c <= Math.min(width - 1, column + 1); c++) {
                neighbors += cells[r * width + c];
            }
        }
        return cell === 0 && neighbors === 2 ? 1 : 0;
    });
}

for (const rule of ["conway", "seeds", "daynight"]) {
    test(`100 generations of ${rule} are the same`, async () => {
        const engines = await allEngines();
        const [go, ...others] = engines;
        go.randomize(50);
        for (const engine of others) engine.setCells(go.cells());
        for (const engine of engines) engine.setRule(rule);

        for (let generation = 1; generation <= 100; generation++) {
            for (const engine of engines) engine.tick();
            for (const engine of others) {
                assert.deepEqual(engine.cells(), go.cells(), `generation ${generation}`);
            }
        }
    });
}

test("many generations at once are the same as one by one", async () => {
    const engines = await allEngines();
    const [go] = engines;
    go.randomize(50);
    let cells = go.cells().slice();

    for (const count of [0, 1, 2, 3, 15, 16, 21, 100]) {
        go.setCells(cells);
        for (let i = 0; i < count; i++) go.tick();
        const expected = go.cells().slice();
        for (const engine of engines) {
            engine.setCells(cells);
            engine.advance(count);
            assert.deepEqual(engine.cells(), expected, `${count} generations`);
        }
        cells = expected;
    }
});

test("a new size starts empty and keeps the rule", async () => {
    const engines = await allEngines();
    const [go, ...others] = engines;
    for (const engine of engines) engine.setRule("seeds");

    for (const [height, width] of [[704, 704], [10, 13], [88, 88]]) {
        for (const engine of engines) {
            engine.randomize(50);
            engine.resize(height, width);
            assert.equal(engine.cells().length, height * width);
            assert.equal(alive(engine), 0);
        }

        go.randomize(50);
        for (const engine of others) engine.setCells(go.cells());
        const expected = seeds(go.cells().slice(), height, width);
        for (const engine of engines) {
            engine.tick();
            assert.deepEqual(engine.cells(), expected, `${height} x ${width}`);
        }
    }
});

test("clicks do the same, also at the edges", async () => {
    const engines = await allEngines();
    const [go, ...others] = engines;
    for (const row of [0, 1, 20, HEIGHT - 1]) {
        for (const column of [0, 1, 20, WIDTH - 1]) {
            for (const action of ["toggle", "glider", "pulsar", "gun"]) {
                for (const engine of engines) {
                    if (action === "toggle") engine.toggle(row, column);
                    else engine.place(action, row, column);
                }
                for (const engine of others) {
                    assert.deepEqual(engine.cells(), go.cells(), `${action} at ${row}, ${column}`);
                }
            }
        }
    }
    assert.ok(alive(go) > 0);
});

// The unsafe builds never free memory, so advancing must not allocate any.
for (const name of Object.keys(loaders).filter((name) => name.includes("unsafe"))) {
    test(`${name} does not run out of memory`, async (t) => {
        const instantiate = t.mock.method(WebAssembly, "instantiateStreaming");
        const engine = await loaders[name](HEIGHT, WIDTH);
        const { instance } = await instantiate.mock.calls[0].result;
        const used = () => instance.exports.memory.buffer.byteLength;
        engine.randomize(50);
        engine.tick();
        const before = used();
        engine.advance(100_000);
        assert.equal(used(), before);

        // Seeds never settles, so this fills the memory of hashlife many times.
        engine.setRule("seeds");
        for (let i = 0; i < 100; i++) {
            engine.randomize(50);
            engine.advance(100);
        }
        assert.equal(used(), before);

        // A new size does allocate, but no more than its cells need.
        for (let i = 0; i < 100; i++) {
            engine.resize(HEIGHT, WIDTH + (i % 2));
            engine.randomize(50);
            engine.tick();
        }
        assert.ok(used() - before < 2 ** 20, `${used() - before} bytes more`);
    });
}

test("randomize fills about as many cells", async () => {
    for (const engine of await allEngines()) {
        engine.randomize(0);
        assert.equal(alive(engine), 0);
        engine.randomize(50);
        const share = alive(engine) / (HEIGHT * WIDTH);
        assert.ok(share > 0.43 && share < 0.57, `${share} of the cells are alive`);
    }
});
