// Checks that all the Go builds and the Blood one play the same game. Run `make build` first.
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

test("a new size starts empty and keeps the rule", async () => {
    const engines = await allEngines();
    const [go, ...others] = engines;
    for (const engine of engines) engine.setRule("seeds");

    for (const [height, width] of [[176, 176], [10, 13], [88, 88]]) {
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
            for (const action of ["toggle", "glider", "pulsar"]) {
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

// The unsafe builds never free memory, so a tick must not allocate any.
for (const name of ["go-unsafe", "go-simd-unsafe"]) {
    test(`${name} does not run out of memory`, async (t) => {
        const instantiate = t.mock.method(WebAssembly, "instantiateStreaming");
        const engine = await loaders[name](HEIGHT, WIDTH);
        const { instance } = await instantiate.mock.calls[0].result;
        engine.randomize(50);
        engine.tick();
        const before = instance.exports.memory.buffer.byteLength;
        for (let i = 0; i < 100_000; i++) engine.tick();
        assert.equal(instance.exports.memory.buffer.byteLength, before);
    });
}

test("randomize fills about as many cells", async () => {
    for (const engine of await allEngines()) {
        engine.randomize(0);
        assert.equal(alive(engine), 0);
        engine.randomize(50);
        const share = alive(engine) / (HEIGHT * WIDTH);
        assert.ok(share > 0.3 && share < 0.5, `${share} of the cells are alive`);
    }
});
