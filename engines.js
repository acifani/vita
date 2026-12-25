// The game exists twice, in Go and in Blood. Both engines below have the same
// methods, so the page can swap one for the other in the middle of a game.
//
// `cells()` returns one byte per cell, row by row, where 1 is alive. Read it
// again after every other call: the engines move their memory around.

const RULES = { conway: 0, seeds: 1, daynight: 2 };
const FIGURES = { glider: 0, pulsar: 1 };

// Paths are relative to this file, so they work from a subfolder and in tests.
const load = (file, imports) =>
    WebAssembly.instantiateStreaming(fetch(new URL(file, import.meta.url)), imports);

export async function loadGo(height, width) {
    const go = new Go(); // From wasm_exec.js
    const { instance } = await load("./vita.wasm?v=14497e9d", go.importObject);
    go.run(instance);
    return goEngine(instance.exports, height, width);
}

export async function loadBlood(height, width) {
    const { instance } = await load("./vita-blood.wasm?v=14497e9d", {});
    return bloodEngine(instance.exports, height, width);
}

function goEngine(go, height, width) {
    const address = go.create(height, width);
    const buffer = () => new Uint8Array(go.memory.buffer, address, height * width);

    return {
        cells() {
            go.save();
            return buffer();
        },
        setCells(cells) {
            buffer().set(cells);
            go.load();
        },
        setRule: (rule) => go.setRule(RULES[rule]),
        tick: () => go.tick(),
        toggle: (row, column) => go.toggle(row, column),
        place: (figure, row, column) => go.place(FIGURES[figure], row, column),
        randomize: (livePopulation) => go.randomize(livePopulation),
    };
}

function bloodEngine(blood, height, width) {
    blood.__wasm_call_ctors?.();
    const size = height * width;
    const allocate = () => {
        const address = blood.blood_alloc(size, 16) >>> 0;
        if (address === 0) throw new Error("Blood ran out of memory");
        return address;
    };
    let current = allocate();
    let next = allocate();
    let rule = RULES.conway;
    const cells = () => new Uint8Array(blood.memory.buffer, current, size);
    cells().fill(0);

    return {
        cells,
        setCells: (from) => cells().set(from),
        setRule(name) {
            rule = RULES[name];
        },
        tick() {
            blood.vita_tick(current, size, next, size, height, width, rule);
            [current, next] = [next, current];
        },
        toggle: (row, column) => blood.vita_toggle(current, size, width, row, column),
        place: (figure, row, column) =>
            blood.vita_place(current, size, height, width, row, column, FIGURES[figure]),
        randomize(livePopulation) {
            // Browsers refuse to fill more than 64 KiB at once.
            const bytes = cells();
            for (let i = 0; i < size; i += 65536) {
                crypto.getRandomValues(bytes.subarray(i, i + 65536));
            }
            blood.vita_populate(current, size, livePopulation);
        },
    };
}
