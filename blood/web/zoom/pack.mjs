// Makes cells.bin from metapixel-galaxy.mc, which comes with Golly:
//
//     cd public/giant-cell
//     node ../../blood/web/zoom/pack.mjs metapixel-galaxy.mc cells.bin
//
// That pattern is a grid of 16 x 16 giant cells. We take ten of them, and share the
// parts that are equal. The format is a list of 16-bit numbers: how many leaves and
// squares there are, the numbers of the ten giant cells, then four numbers for each
// leaf (its 64 cells) and for each square (its parts, which come before it).
import { readFileSync, writeFileSync } from "node:fs";

const LEAF_LEVEL = 3;
const GIANT_LEVEL = 11;
const EMPTY = 0;

const [input, output] = process.argv.slice(2);
if (!output) throw new Error("Usage: node pack.mjs metapixel-galaxy.mc cells.bin");

// Golly's format has a node on each line: 8 x 8 cells as text, or a level and the
// line numbers of its four parts. The last one is the whole pattern.
const nodes = [null];
for (const line of readFileSync(input, "utf8").split(/\r?\n/)) {
    if (line === "" || line[0] === "[" || line[0] === "#") continue;
    if (!".*$".includes(line[0])) {
        nodes.push({ parts: line.split(" ").slice(1).map(Number) });
        continue;
    }
    let cells = 0n;
    line.split("$").forEach((row, r) => {
        [...row].forEach((cell, c) => {
            if (cell === "*") cells |= 1n << BigInt(8 * r + c);
        });
    });
    nodes.push({ cells });
}

function giantCell(row, column) {
    let id = nodes.length - 1;
    for (let half = 8; half >= 1; half /= 2) {
        id = nodes[id].parts[(row & half ? 2 : 0) + (column & half ? 1 : 0)];
    }
    return id;
}

// Off cells for the corners, the edges and the middle, then one that is on
const EDGES = [0, 1, 14];
const giants = EDGES.flatMap((row) => EDGES.map((column) => giantCell(row, column)));
giants.push(giantCell(3, 3));

const partsOf = (id) => (id === EMPTY ? [EMPTY, EMPTY, EMPTY, EMPTY] : nodes[id].parts);
const cellsOf = (id) => (id === EMPTY ? 0n : nodes[id].cells);

const leaves = new Map([[0n, 0]]);
const seen = new Set();
function addLeaves(id, level) {
    if (level === LEAF_LEVEL) {
        if (!leaves.has(cellsOf(id))) leaves.set(cellsOf(id), leaves.size);
        return;
    }
    if (seen.has(`${level} ${id}`)) return;
    seen.add(`${level} ${id}`);
    for (const part of partsOf(id)) addLeaves(part, level - 1);
}
for (const id of giants) addLeaves(id, GIANT_LEVEL);

const squares = [];
const numbers = new Map();
function numberOf(id, level) {
    if (level === LEAF_LEVEL) return leaves.get(cellsOf(id));
    const key = `${level} ${id}`;
    if (!numbers.has(key)) {
        squares.push(partsOf(id).map((part) => numberOf(part, level - 1)));
        numbers.set(key, leaves.size + squares.length - 1);
    }
    return numbers.get(key);
}
const ids = giants.map((id) => numberOf(id, GIANT_LEVEL));

const bits = [...leaves.keys()].flatMap((cells) =>
    [0n, 16n, 32n, 48n].map((shift) => Number((cells >> shift) & 0xffffn)));
writeFileSync(output, Uint16Array.from([leaves.size, squares.length, ...ids, ...bits, ...squares.flat()]));
