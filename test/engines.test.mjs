// Checks that the Go and Blood builds play the same game. Run `make build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import "../public/wasm_exec.js";
import { bloodEngine, goEngine } from "../public/engines.js";

const HEIGHT = 40;
const WIDTH = 57; // Not a multiple of 8 or 16, so the leftover cells are covered too.

const read = (file) => readFile(new URL(`../public/${file}`, import.meta.url));

async function bothEngines() {
    const go = new Go();
    const goBuild = await WebAssembly.instantiate(await read("vita.wasm"), go.importObject);
    go.run(goBuild.instance);
    const bloodBuild = await WebAssembly.instantiate(await read("vita-blood.wasm"), {});
    return [
        goEngine(goBuild.instance.exports, HEIGHT, WIDTH),
        bloodEngine(bloodBuild.instance.exports, HEIGHT, WIDTH),
    ];
}

const alive = (engine) => engine.cells().reduce((sum, cell) => sum + cell, 0);

for (const rule of ["conway", "seeds", "daynight"]) {
    test(`100 generations of ${rule} are the same`, async () => {
        const [go, blood] = await bothEngines();
        go.randomize(50);
        blood.setCells(go.cells());
        for (const engine of [go, blood]) engine.setRule(rule);

        for (let generation = 1; generation <= 100; generation++) {
            for (const engine of [go, blood]) engine.tick();
            assert.deepEqual(blood.cells(), go.cells(), `generation ${generation}`);
        }
    });
}

test("clicks do the same, also at the edges", async () => {
    const [go, blood] = await bothEngines();
    for (const row of [0, 1, 20, HEIGHT - 1]) {
        for (const column of [0, 1, 20, WIDTH - 1]) {
            for (const action of ["toggle", "glider", "pulsar"]) {
                for (const engine of [go, blood]) {
                    if (action === "toggle") engine.toggle(row, column);
                    else engine.place(action, row, column);
                }
                assert.deepEqual(blood.cells(), go.cells(), `${action} at ${row}, ${column}`);
            }
        }
    }
    assert.ok(alive(go) > 0);
});

test("randomize fills about as many cells", async () => {
    for (const engine of await bothEngines()) {
        engine.randomize(0);
        assert.equal(alive(engine), 0);
        engine.randomize(50);
        const share = alive(engine) / (HEIGHT * WIDTH);
        assert.ok(share > 0.3 && share < 0.5, `${share} of the cells are alive`);
    }
});
