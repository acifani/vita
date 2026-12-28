// The games inside the cells of the grid: zooming into a cell shows that it is
// made of cells too, and so on. See docs/zoom.md.
//
// Layer 0 is the grid of the page, which any engine can play. The layers inside
// it are played here. A place in a layer is a row and a column, in cells from the
// corner of the giant cell that we look into.

// These five have to agree with zoom.blood.

// Cells in each row and column of a giant cell
export const GIANT = 2048;
// Generations that a giant cell takes for one of its own
export const PERIOD = 35328;
// The most giant cells that can be in sight, in each row and column
export const IN_SIGHT = 8;
export const MAX_DEPTH = 64;
// Advancing is fastest in multiples of this.
export const LONGEST_JUMP = 2048;

// A power of two. With half of them, playing takes 10 times longer.
const NODES = 2 ** 20;

const GRID_IS_DUE = 0x80000000;
const TOO_SMALL = 0xffffffff;

const load = async (file) => {
    const response = await fetch(new URL(file, import.meta.url));
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    return response;
};

// `picture` is the most pixels on a side that draw() can fill.
export async function loadZoom(picture) {
    const [{ instance }, tiles] = await Promise.all([
        WebAssembly.instantiateStreaming(load("./vita-blood-zoom.wasm?v=e2534c03"), {}),
        load("./giant-cell/cells.bin?v=e2534c03").then((response) => response.arrayBuffer()),
    ]);
    return new Zoom(instance.exports, new Uint16Array(tiles), picture);
}

class Zoom {
    depth = 0; // How many layers there are inside the grid
    #blood;
    #memory; // Each buffer is an address and a length
    #layers;
    #picture;
    #now;
    #before;
    #size;

    constructor(blood, tiles, picture) {
        this.#blood = blood;
        blood.__wasm_call_ctors?.();
        this.#memory = this.#allocate(blood.vita_memory_len(NODES) >>> 0, 4);
        this.#layers = this.#allocate(blood.vita_layers_len(NODES) >>> 0, 4);
        this.#picture = this.#allocate(picture * picture, 4);
        const copy = this.#allocate(tiles.length, 2);
        new Uint16Array(blood.memory.buffer, ...copy).set(tiles);
        blood.vita_start(...this.#memory, ...this.#layers, ...copy);
        blood.blood_free(copy[0], 2 * copy[1]);
    }

    #allocate(length, bytes) {
        const address = this.#blood.blood_alloc(length * bytes, 16) >>> 0;
        if (address === 0) throw new Error("Blood ran out of memory");
        return [address, length];
    }

    // The grid, now and one generation ago. Call it again after each generation.
    setGrid(now, before, size) {
        if (this.#size !== size) {
            for (const [address, length] of [this.#now, this.#before].filter(Boolean)) {
                this.#blood.blood_free(address, length);
            }
            this.#now = this.#allocate(size * size, 1);
            this.#before = this.#allocate(size * size, 1);
            this.#size = size;
        }
        new Uint8Array(this.#blood.memory.buffer, ...this.#now).set(now);
        new Uint8Array(this.#blood.memory.buffer, ...this.#before).set(before);
    }

    // Adds a layer inside the cell at a place of the last one.
    enter(row, column) {
        this.#blood.vita_enter(...this.#layers, row, column);
        this.depth++;
    }

    // Removes the last layer.
    leave() {
        this.#blood.vita_leave(...this.#layers);
        this.depth--;
    }

    // The cell that we look into to see a layer: its place in the layer above.
    placeOf(layer) {
        return {
            row: this.#blood.vita_row(...this.#layers, layer) | 0,
            column: this.#blood.vita_col(...this.#layers, layer) | 0,
        };
    }

    // Makes every layer again. Call it after setGrid(), if the grid changed in any
    // other way than by playing.
    restart() {
        this.#blood.vita_restart(...this.#layers);
    }

    // Looks into another giant cell, that many further down and to the right.
    // `reach` is how many are in sight on each side of it.
    move(rows, columns, reach) {
        this.#blood.vita_move(...this.#layers, rows, columns, reach);
    }

    // Makes the patches that are missing, and stops after about that many
    // milliseconds. Call it before each frame. Returns whether all is done.
    prepare(milliseconds) {
        const end = performance.now() + milliseconds;
        let state;
        do {
            const buffers = [...this.#memory, ...this.#layers, ...this.#now, ...this.#before];
            state = this.#blood.vita_prepare(...buffers, this.#size);
            if (state === 2) throw new Error("The zoom ran out of memory");
        } while (state === 1 && performance.now() < end);
        return state === 0;
    }

    // Whether the last layer can be drawn and moved on
    isReady() {
        return this.#blood.vita_is_ready(...this.#layers) === 1;
    }

    // Whether giant cells still show what the layer above was one generation ago
    isEarly() {
        return this.#blood.vita_is_early(...this.#layers) === 1;
    }

    // Moves the last layer on. When the grid is due for a generation, it calls
    // `tickGrid`, which has to play it and call setGrid().
    advance(count, tickGrid) {
        let left = count;
        while (left > 0) {
            const result = this.#blood.vita_advance(...this.#memory, ...this.#layers, left) >>> 0;
            if (result === TOO_SMALL) throw new Error("The zoom ran out of memory");
            if (result < GRID_IS_DUE) return;
            left = result - GRID_IS_DUE;
            tickGrid();
        }
    }

    // Draws a square of `side` pixels, each for 2^zoom cells, from a place given in
    // pixels. `up` is 0 for the last layer, and 1 for the one above it. Use the
    // result before calling anything else here, which can overwrite it.
    draw(side, row, column, zoom, up, color) {
        const [address] = this.#picture;
        const picture = [address, side * side];
        const { memory, vita_draw } = this.#blood;
        vita_draw(...this.#memory, ...this.#layers, ...picture, side, up, row, column, zoom, color);
        return new Uint8ClampedArray(memory.buffer, address, 4 * side * side);
    }
}
