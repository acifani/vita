// The game exists in Go and in Blood, and the Makefile builds the Go one in
// several ways. All the engines below have the same methods, so the page can swap
// one for another in the middle of a game.
//
// `cells()` returns one byte per cell, row by row, where 1 is alive. Read it
// again after every other call: the engines move their memory around.
//
// `resize()` starts over with an empty grid, and keeps the rule.

const RULES = { conway: 0, seeds: 1, daynight: 2 };
const FIGURES = { glider: 0, pulsar: 1 };

// Paths are relative to this file, so they work from a subfolder and in tests.
const load = (file, imports) =>
    WebAssembly.instantiateStreaming(fetch(new URL(file, import.meta.url)), imports);

// Each one takes a height and a width.
export const loaders = {
    go: goLoader("./vita.wasm?v=f1ee101c"),
    "go-simd": goLoader("./vita-simd.wasm?v=f1ee101c"),
    "go-unsafe": goLoader("./vita-unsafe.wasm?v=f1ee101c"),
    "go-simd-unsafe": goLoader("./vita-simd-unsafe.wasm?v=f1ee101c"),
    blood: loadBlood,
};

function goLoader(file) {
    return async (height, width) => {
        const go = new Go(); // From wasm_exec.js
        const { instance } = await load(file, go.importObject);
        go.run(instance);
        return goEngine(instance.exports, height, width);
    };
}

async function loadBlood(height, width) {
    const { instance } = await load("./vita-blood.wasm?v=f1ee101c", {});
    return bloodEngine(instance.exports, height, width);
}

function goEngine(go, height, width) {
    let address;
    let size;
    const buffer = () => new Uint8Array(go.memory.buffer, address, size);
    const resize = (height, width) => {
        address = go.create(height, width);
        size = height * width;
    };
    resize(height, width);

    return {
        resize,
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
    let size;
    let current;
    let next;
    let rule = RULES.conway;
    const cells = () => new Uint8Array(blood.memory.buffer, current, size);
    const allocate = () => {
        const address = blood.blood_alloc(size, 16) >>> 0;
        if (address === 0) throw new Error("Blood ran out of memory");
        return address;
    };
    const resize = (newHeight, newWidth) => {
        if (current) {
            blood.blood_free(current, size);
            blood.blood_free(next, size);
        }
        height = newHeight;
        width = newWidth;
        size = height * width;
        current = allocate();
        next = allocate();
        cells().fill(0);
    };
    resize(height, width);

    return {
        resize,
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
