// The game exists in Go and in Blood, and the Makefile builds each of them in
// several ways. All the engines below have the same methods, so the page can swap
// one for another in the middle of a game.
//
// `cells()` returns one byte per cell, row by row, where 1 is alive. Read it
// again after every other call: the engines move their memory around.
//
// `advance(count)` moves on that many generations, and `tick()` is short for
// `advance(1)`.
//
// `resize()` starts over with an empty grid, and keeps the rule.

const RULES = { conway: 0, seeds: 1, daynight: 2 };
const FIGURES = { glider: 0, pulsar: 1, gun: 2 };

// Paths are relative to this file, so they work from a subfolder and in tests.
const load = (file, imports) =>
    WebAssembly.instantiateStreaming(fetch(new URL(file, import.meta.url)), imports);

// Each one takes a height and a width.
export const loaders = {
    go: goLoader("./vita.wasm?v=ccbe6434"),
    "go-simd": goLoader("./vita-simd.wasm?v=ccbe6434"),
    "go-unsafe": goLoader("./vita-unsafe.wasm?v=ccbe6434"),
    "go-simd-unsafe": goLoader("./vita-simd-unsafe.wasm?v=ccbe6434"),
    "go-hashlife": goLoader("./vita-hashlife.wasm?v=ccbe6434"),
    "go-hashlife-unsafe": goLoader("./vita-hashlife-unsafe.wasm?v=ccbe6434"),
    blood: bloodLoader("./vita-blood.wasm?v=ccbe6434"),
    "blood-hashlife": bloodLoader("./vita-blood-hashlife.wasm?v=ccbe6434"),
};

function goLoader(file) {
    return async (height, width) => {
        const go = new Go(); // From wasm_exec.js
        const { instance } = await load(file, go.importObject);
        go.run(instance);
        return goEngine(instance.exports, height, width);
    };
}

function bloodLoader(file) {
    return async (height, width) => {
        const { instance } = await load(file, {});
        return bloodEngine(instance.exports, height, width);
    };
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
        advance: (count) => go.advance(count),
        tick: () => go.tick(),
        toggle: (row, column) => go.toggle(row, column),
        place: (figure, row, column) => go.place(FIGURES[figure], row, column),
        randomize: (livePopulation) => go.randomize(livePopulation),
    };
}

function bloodEngine(blood, height, width) {
    blood.__wasm_call_ctors?.();
    let size;
    let cells;
    let memory; // The engine's own, and the number of items in it
    let memoryLength;
    let rule = RULES.conway;
    const allocate = (bytes) => {
        const address = blood.blood_alloc(bytes, 16) >>> 0;
        if (address === 0) throw new Error("Blood ran out of memory");
        new Uint8Array(blood.memory.buffer, address, bytes).fill(0);
        return address;
    };
    const resize = (newHeight, newWidth) => {
        if (cells) {
            blood.blood_free(cells, size);
            blood.blood_free(memory, 4 * memoryLength);
        }
        height = newHeight;
        width = newWidth;
        size = height * width;
        cells = allocate(size);
        memoryLength = blood.vita_memory_len(height, width) >>> 0;
        memory = allocate(4 * memoryLength);
    };
    // Hashlife keeps the grid in its own memory, and has to bring the cells up to
    // date before anything reads or changes them.
    const sync = () => blood.vita_sync?.(cells, size, memory, memoryLength, height, width);
    const buffer = () => {
        sync();
        return new Uint8Array(blood.memory.buffer, cells, size);
    };
    resize(height, width);

    return {
        resize,
        cells: buffer,
        setCells: (from) => buffer().set(from),
        setRule(name) {
            rule = RULES[name];
        },
        advance(count) {
            blood.vita_advance(cells, size, memory, memoryLength, height, width, count, rule);
        },
        tick() {
            this.advance(1);
        },
        toggle(row, column) {
            sync();
            blood.vita_toggle(cells, size, width, row, column);
        },
        place(figure, row, column) {
            sync();
            blood.vita_place(cells, size, height, width, row, column, FIGURES[figure]);
        },
        randomize(livePopulation) {
            // Browsers refuse to fill more than 64 KiB at once.
            const bytes = buffer();
            for (let i = 0; i < size; i += 65536) {
                crypto.getRandomValues(bytes.subarray(i, i + 65536));
            }
            blood.vita_populate(cells, size, livePopulation);
        },
    };
}
