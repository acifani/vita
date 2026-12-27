// Checks the games inside the cells. Run `make build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import "../public/wasm_exec.js";
import { loaders } from "../public/engines.js";
import { GIANT, PERIOD, loadZoom } from "../public/zoom.js";

const SIZE = 64;

// Node cannot fetch files.
globalThis.fetch = async (url) =>
    new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });

// A grid with a zoom, and what moves both on
async function start() {
    const [zoom, engine] = await Promise.all([loadZoom(1024), loaders.blood(SIZE, SIZE)]);
    // The same grid each time, after it has calmed down a bit
    let seed = 5;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    engine.setCells(Uint8Array.from({ length: SIZE * SIZE }, () => (random() < 0.35 ? 1 : 0)));
    engine.advance(50);
    zoom.setGrid(engine.cells(), engine.cells(), SIZE);
    const tick = () => {
        const before = engine.cells().slice();
        engine.tick();
        zoom.setGrid(engine.cells(), before, SIZE);
    };
    return { zoom, engine, tick, random };
}

function prepareAll(zoom) {
    while (!zoom.prepare(1000));
    assert.ok(zoom.isReady());
}

// One cell per byte
const cellsOf = (zoom, side, row, column, up = 0) =>
    Uint8Array.from({ length: side * side }, function (_, i) {
        return this[4 * i + 3] > 0 ? 1 : 0;
    }, zoom.draw(side, row, column, 0, up, 0).slice());

const sum = (cells) => cells.reduce((total, cell) => total + cell, 0);

test("cells inside follow the rules", async () => {
    const { zoom, tick } = await start();
    zoom.enter(30, 30);
    prepareAll(zoom);
    const side = 600;
    const count = 100;
    const go = await loaders.go(side, side);
    // Around the corner of a giant cell, where most happens
    go.setCells(cellsOf(zoom, side, -300, -300));
    assert.ok(sum(go.cells()) > 1000);

    zoom.advance(count, tick);
    go.advance(count);

    // Cells near the edge of the small grid miss some neighbors.
    const middle = (cells) => cells.filter((_, i) => {
        const row = Math.floor(i / side);
        const column = i % side;
        return Math.min(row, column) >= count && Math.max(row, column) < side - count;
    });
    assert.deepEqual(middle(cellsOf(zoom, side, -300, -300)), middle(go.cells()));
});

test("giant cells play the same game as the layer above", async () => {
    const { zoom, engine, tick, random } = await start();
    let row = 30;
    let column = 30;
    for (let layer = 1; layer <= 4; layer++) {
        zoom.enter(row, column);
        prepareAll(zoom);
        for (let generation = 0; generation < 12; generation++) {
            const above = layer > 1 && cellsOf(zoom, 8, row - 4, column - 4, 1);
            let alive = 0;
            for (let r = 0; r < 8; r++) {
                for (let c = 0; c < 8; c++) {
                    const expected = above
                        ? above[8 * r + c]
                        : engine.cells()[(row + r - 4) * SIZE + column + c - 4];
                    // The middle of a giant cell is full of spaceships, or empty.
                    const half = GIANT / 32 / 2;
                    const top = (r - 4) * 2 * half + half / 2;
                    const left = (c - 4) * 2 * half + half / 2;
                    const pixels = zoom.draw(half, top, left, 5, 0, 0);
                    let filled = 0;
                    for (let i = 3; i < pixels.length; i += 4) filled += pixels[i] > 0 ? 1 : 0;
                    const isOn = filled > (half * half) / 4 ? 1 : 0;
                    assert.equal(isOn, expected, `layer ${layer}, generation ${generation}`);
                    alive += expected;
                }
            }
            if (generation === 0) assert.ok(alive > 0, `layer ${layer} is empty`);
            // The page also prepares between frames, as patches get worse at the edges.
            for (let i = 0; i < 2; i++) {
                zoom.advance(PERIOD / 2, tick);
                prepareAll(zoom);
            }
        }
        // Look into the busiest of some places.
        let most = -1;
        for (let i = 0; i < 300; i++) {
            const r = 20 + Math.floor(random() * 2000);
            const c = 20 + Math.floor(random() * 2000);
            const alive = sum(cellsOf(zoom, 8, r - 4, c - 4));
            if (alive > most) [most, row, column] = [alive, r, c];
        }
    }
});

test("a new patch goes on like the old one", async () => {
    const { zoom, tick } = await start();
    for (const phase of [0, 3000, 10000]) {
        zoom.enter(30, 30);
        prepareAll(zoom);
        zoom.advance(PERIOD - 8192 + phase, tick);
        const before = cellsOf(zoom, 1000, GIANT, -500);
        zoom.move(1, 0, 4); // Too close to the edge to keep the patch
        prepareAll(zoom);
        const after = cellsOf(zoom, 1000, 0, -500);
        const changed = before.filter((cell, i) => cell !== after[i]).length;
        assert.ok(sum(before) > 1000);
        assert.ok(changed <= 50, `${changed} cells changed at ${phase}`);
        zoom.leave();
    }
});

test("moving to another cell changes the place in the layers above", async () => {
    const { zoom } = await start();
    zoom.enter(30, 30);
    zoom.enter(1, GIANT - 1);
    zoom.move(-3, 2, 1);
    assert.deepEqual(zoom.placeOf(1), { row: GIANT - 2, column: 1 });
    assert.deepEqual(zoom.placeOf(0), { row: 29, column: 31 });
    zoom.leave();
    assert.equal(zoom.depth, 1);
});

test("a changed grid changes the games inside", async () => {
    const { zoom, tick } = await start();
    zoom.enter(30, 30);
    prepareAll(zoom);
    const empty = new Uint8Array(SIZE * SIZE);
    zoom.setGrid(empty, empty, SIZE);
    zoom.restart();
    assert.ok(!zoom.isReady());
    prepareAll(zoom);
    zoom.advance(10, tick);
    assert.equal(sum(cellsOf(zoom, 500, 750, 750)), 0);
});
