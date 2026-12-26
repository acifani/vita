import { drip } from "./drip.js?v=23c2ee53";
import { loaders } from "./engines.js?v=23c2ee53";

// Pixels from one square to the next, for each position of the grid size slider:
// the smaller the squares, the bigger the grid. They all divide 704, so on a
// wide screen the grid always fills its 705 pixels, the last of which is border.
const STEPS = [32, 22, 16, 11, 8, 4];
const BORDER = 1;

const GRID_COLOR = "#e0e1e4";
const ALIVE_COLOR = "#3c4257";
const DEAD_COLOR = "#fff";

const $ = (id) => document.getElementById(id);
const checked = (name) => document.querySelector(`input[name="${name}"]:checked`).id;

const canvas = $("canvas");
const ctx = canvas.getContext("2d");

let step; // One of STEPS
let size; // Rows in the grid, and columns too

const engines = {}; // Promises, so that each engine loads once, when first needed
let engine;

const loadEngine = (name) => (engines[name] ??= loaders[name](size, size));

// What is on the canvas now. Most cells stay the same from one generation to
// the next, so only the ones that changed are drawn again.
let shown;

function draw() {
    const cells = engine.cells();
    for (let i = 0; i < cells.length; i++) {
        if (cells[i] === shown[i]) continue;
        shown[i] = cells[i];
        const column = i % size;
        const row = (i - column) / size;
        ctx.fillStyle = cells[i] ? ALIVE_COLOR : DEAD_COLOR;
        ctx.fillRect(column * step + BORDER, row * step + BORDER, step - BORDER, step - BORDER);
    }
}

// Picks the size of the grid: as many squares as fit in the page, which is
// narrower on a phone. Returns whether anything changed.
function measure() {
    const newStep = STEPS[$("grid-size").value];
    const newSize = Math.floor(($("board").clientWidth - BORDER) / newStep);
    if (newStep === step && newSize === size) return false;
    step = newStep;
    size = newSize;
    return true;
}

function drawEmptyGrid() {
    canvas.width = canvas.height = size * step + BORDER;
    ctx.fillStyle = GRID_COLOR;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    shown = new Uint8Array(size * size).fill(255);

    const text = `${size} × ${size}`;
    $("grid-size-text").textContent = text;
    $("grid-size").ariaValueText = text;
}

// The game goes on in the middle of the new grid. If that one is smaller, the
// cells near the edges are lost.
function resize() {
    const oldSize = size;
    if (!measure()) return;

    const from = engine.cells();
    const to = new Uint8Array(size * size);
    const shift = Math.floor((size - oldSize) / 2);
    for (let row = Math.max(0, shift); row < Math.min(size, oldSize + shift); row++) {
        for (let column = Math.max(0, shift); column < Math.min(size, oldSize + shift); column++) {
            to[row * size + column] = from[(row - shift) * oldSize + column - shift];
        }
    }
    engine.resize(size, size);
    engine.setCells(to);
    drawEmptyGrid();
    draw();
}

// Generations per second for each position of the speed slider. MAX is more than
// any computer can do, so the time limit below decides.
const MAX = 1e9;
const SPEEDS = [5, 15, 30, 60, 250, 1000, 10_000, MAX];

// How long the engine can run before each frame, in milliseconds. At 60 frames
// per second this leaves about 4 for drawing and for the rest of the page.
const TIME_LIMIT = 12;

// How many generations to run between looks at the clock. Hashlife needs it to be
// a multiple of 16.
const BATCH = 16;

let animation = null;
let speed;
let due; // Generations to run, with the fraction left over from the last frame
let lastFrame;
let ticks; // Since lastCount
let lastCount;

function setSpeed() {
    speed = SPEEDS[$("speed").value];
    const text = speed === MAX ? "Max" : `${speed.toLocaleString("en")} per second`;
    $("speed-control").classList.toggle("max", speed === MAX);
    $("speed-text").textContent = text;
    $("speed").ariaValueText = text;
}

// Runs up to `count` generations, and returns how many fit in the time limit.
function run(count) {
    const end = performance.now() + TIME_LIMIT;
    let done = 0;
    while (count - done > BATCH && performance.now() < end) {
        engine.advance(BATCH);
        done += BATCH;
    }
    // If the time is up, run just one more. That makes the total odd, so that
    // blinkers, which repeat every two generations, don't look frozen.
    const rest = count - done > BATCH ? 1 : count - done;
    engine.advance(rest);
    return done + rest;
}

// The screen shows only the last generation of each frame, so the game can go
// faster than the screen.
function frame(now) {
    animation = requestAnimationFrame(frame);

    // Frames stop while the tab is hidden. Don't catch up on all that time.
    due += (speed * Math.min(now - lastFrame, 100)) / 1000;
    lastFrame = now;

    const count = Math.floor(due);
    const done = run(count);
    // Forget what did not fit, or it would pile up.
    due = done < count ? 0 : due - count;
    if (done > 0) draw();

    ticks += done;
    if (now - lastCount >= 1000) {
        const perSecond = Math.round(ticks / ((now - lastCount) / 1000));
        $("gps").textContent = perSecond.toLocaleString("en");
        lastCount = now;
        ticks = 0;
    }
}

function play() {
    $("play-pause").textContent = "Pause";
    animation = requestAnimationFrame((now) => {
        // Half a generation of slack: when the speed matches the screen, frames
        // that come slightly early or late still get one generation each.
        due = 0.5;
        lastFrame = lastCount = now;
        ticks = 0;
        frame(now);
    });
}

function pause() {
    $("play-pause").textContent = "Play";
    cancelAnimationFrame(animation);
    animation = null;
}

function randomize() {
    engine.randomize(Number($("live-population").value));
    draw();
}

const GO_OPTIONS = ["simd", "unsafe"];
const goOptions = () => GO_OPTIONS.filter((id) => $(id).checked);
const labelOf = (id) => document.querySelector(`label[for="${id}"]`).textContent;

const broken = new Set(); // Options that could not load
let problem = ""; // To tell the user once

// Which options have no effect on the current choice
const unused = (id) =>
    (checked("engine") === "blood" && id !== "hashlife") || (id === "simd" && $("hashlife").checked);

// One of the names in `loaders`
function chosenEngine() {
    const language = checked("engine") === "blood" ? "blood" : "go";
    const options = ["hashlife", "simd", "unsafe"].filter((id) => $(id).checked && !unused(id));
    return [language, ...options].join("-");
}

// "Go (fast)" has all the Go options on, so with "Go" there is at most one.
function describeEngine() {
    const option = checked("engine") === "go" && goOptions().find((id) => !unused(id));
    const name = labelOf(option || checked("engine"));
    return $("hashlife").checked ? `${name} with hashlife` : name;
}

// Turns off what could not load. If it is still the current choice, picks
// another one. Returns whether there is one.
function giveUpOn(name) {
    if (name === "go" || name === "blood") {
        problem = `. ${labelOf(name)} could not be loaded.`;
        $(name).disabled = true;
        if (name !== chosenEngine()) return true;
        const other = ["go", "blood"].find((id) => !$(id).disabled);
        if (!other) return false;
        $(other).checked = true;
        for (const id of GO_OPTIONS) $(id).checked = false;
        return true;
    }
    // Old browsers have no SIMD, so if two options are on, blame that one.
    const option = ["simd", "hashlife", "unsafe"].find((id) => name.includes(id));
    problem = `. ${labelOf(option)} could not be loaded.`;
    broken.add(option);
    $(option).checked = false;
    if (option === "hashlife") return true;
    $("go-fast").disabled = true;
    if (checked("engine") === "go-fast") $("go").checked = true;
    return true;
}

async function switchEngine() {
    const name = chosenEngine();
    for (const id of [...GO_OPTIONS, "hashlife"]) $(id).disabled = unused(id) || broken.has(id);
    $("engine").ariaBusy = true;
    let next;
    try {
        next = await loadEngine(name);
    } catch (error) {
        console.error(`Could not load the ${name} engine`, error);
        if (giveUpOn(name)) return switchEngine();
        return;
    }
    // Another choice may have been made while this one was loading.
    if (name !== chosenEngine()) return switchEngine();
    $("engine").ariaBusy = false;
    if (next !== engine) {
        // The grid may have changed size since this engine last ran, or while it
        // loaded. Otherwise keep its memory: the unsafe builds never free it.
        if (next.cells().length !== size * size) next.resize(size, size);
        if (engine) next.setCells(engine.cells());
        next.setRule(checked("rules"));
        engine = next;
    }
    $("status").textContent = `Running in ${describeEngine()}${problem}`;
    problem = "";
}

// The drop lands on the border of the box below.
function dripOnBox() {
    const edge = $("drip").ownerSVGElement.getBoundingClientRect().top;
    drip($("drip"), $("floor").getBoundingClientRect().top - edge);
}

// "Go" and "Go (fast)" are shortcuts: they turn all the options off or on.
function onEngineChange() {
    const name = checked("engine");
    if (name === "blood") dripOnBox();
    else for (const id of GO_OPTIONS) $(id).checked = name === "go-fast";
    switchEngine();
}

function onGoOptionChange() {
    $(goOptions().length === GO_OPTIONS.length ? "go-fast" : "go").checked = true;
    switchEngine();
}

// Clicking the engine that is already on moves the toggle to the next one. If it
// is Go with an option, it first goes back to plain Go.
function onToggleClick(event) {
    const input = event.target.control;
    if (!input?.checked) return;
    event.preventDefault();
    if (input.id === "go" && goOptions().length > 0) return onEngineChange();
    const inputs = [...document.querySelectorAll('input[name="engine"]:enabled')];
    inputs[(inputs.indexOf(input) + 1) % inputs.length].click();
}

function onCanvasClick(event) {
    const box = canvas.getBoundingClientRect();
    const column = Math.floor(((event.clientX - box.left) * canvas.width) / box.width / step);
    const row = Math.floor(((event.clientY - box.top) * canvas.height) / box.height / step);
    // The last pixel of the canvas is border, not a cell.
    if (row < 0 || row >= size || column < 0 || column >= size) return;

    const action = checked("action");
    if (action === "toggle") {
        engine.toggle(row, column);
    } else {
        engine.place(action, row, column);
    }
    draw();
}

function reset() {
    engine.setCells(new Uint8Array(size * size));
    draw();
}

async function start() {
    measure();
    drawEmptyGrid();

    $("status").textContent = "Loading the game…";
    await switchEngine();
    if (!engine) {
        $("status").textContent = "Could not load the game";
        return;
    }
    randomize();
    setSpeed();

    for (const input of document.querySelectorAll('input[name="engine"]')) {
        input.addEventListener("change", onEngineChange);
    }
    for (const input of document.querySelectorAll('input[name="rules"]')) {
        input.addEventListener("change", () => engine.setRule(checked("rules")));
    }
    for (const id of GO_OPTIONS) $(id).addEventListener("change", onGoOptionChange);
    $("hashlife").addEventListener("change", switchEngine);
    $("engine").addEventListener("click", onToggleClick);
    canvas.addEventListener("click", onCanvasClick);
    $("play-pause").addEventListener("click", () => (animation === null ? play() : pause()));
    $("reset").addEventListener("click", reset);
    $("randomize").addEventListener("click", randomize);
    $("live-population").addEventListener("change", randomize);
    $("speed").addEventListener("input", setSpeed);
    $("grid-size").addEventListener("input", resize);
    window.addEventListener("resize", resize);

    play();
}

start();
