import { drip } from "./drip.js?v=14497e9d";
import { loadBlood, loadGo } from "./engines.js?v=14497e9d";

const HEIGHT = 64;
const WIDTH = 64;
const CELL = 10;
const BORDER = 1;
const STEP = CELL + BORDER;

const GRID_COLOR = "#e0e1e4";
const ALIVE_COLOR = "#3c4257";
const DEAD_COLOR = "#fff";

const $ = (id) => document.getElementById(id);
const checked = (name) => document.querySelector(`input[name="${name}"]:checked`).id;

const canvas = $("canvas");
canvas.width = WIDTH * STEP + BORDER;
canvas.height = HEIGHT * STEP + BORDER;
const ctx = canvas.getContext("2d");

const loaders = { go: loadGo, blood: loadBlood };
const engines = {}; // Promises, so that each engine loads once, when first needed
let engine;

const loadEngine = (name) => (engines[name] ??= loaders[name](HEIGHT, WIDTH));

// What is on the canvas now. Most cells stay the same from one generation to
// the next, so only the ones that changed are drawn again.
const shown = new Uint8Array(HEIGHT * WIDTH).fill(255);

function draw() {
    const cells = engine.cells();
    for (let i = 0; i < cells.length; i++) {
        if (cells[i] === shown[i]) continue;
        shown[i] = cells[i];
        const column = i % WIDTH;
        const row = (i - column) / WIDTH;
        ctx.fillStyle = cells[i] ? ALIVE_COLOR : DEAD_COLOR;
        ctx.fillRect(column * STEP + BORDER, row * STEP + BORDER, CELL, CELL);
    }
}

let animation = null;
let skippedFrames = 0;
let ticks = 0;
let lastCount = 0;

function frame() {
    animation = requestAnimationFrame(frame);

    skippedFrames++;
    if (skippedFrames <= 5 - $("rendering-speed").value) return;
    skippedFrames = 0;

    engine.tick();
    draw();

    ticks++;
    if (ticks === 20) {
        const now = performance.now();
        $("gps").textContent = Math.floor(ticks / ((now - lastCount) / 1000));
        lastCount = now;
        ticks = 0;
    }
}

function play() {
    $("play-pause").textContent = "Pause";
    lastCount = performance.now();
    ticks = 0;
    animation = requestAnimationFrame(frame);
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

async function switchEngine() {
    const name = checked("engine");
    $("engine").ariaBusy = true;
    let next;
    try {
        next = await loadEngine(name);
    } catch (error) {
        console.error(`Could not load the ${name} engine`, error);
        $(name).disabled = true;
        const other = name === "go" ? "blood" : "go";
        if ($(other).disabled) return;
        $(other).checked = true;
        return switchEngine();
    }
    // Another choice may have been made while this one was loading.
    if (name !== checked("engine")) return switchEngine();
    $("engine").ariaBusy = false;
    if (next === engine) return;

    if (engine) next.setCells(engine.cells());
    next.setRule(checked("rules"));
    engine = next;
    $("status").textContent = `Running in ${document.querySelector(`label[for="${name}"]`).textContent}`;
}

// The drop lands on the border of the box below, which runs through the middle
// of its legend.
function dripOnBox() {
    const legend = $("floor").getBoundingClientRect();
    const edge = $("drip").ownerSVGElement.getBoundingClientRect().top;
    drip($("drip"), legend.top + legend.height / 2 - edge);
}

function onEngineChange() {
    if (checked("engine") === "blood") dripOnBox();
    switchEngine();
}

// Clicking the side that is already on flips the toggle too, like a real switch.
function onToggleClick(event) {
    const input = event.target.control;
    if (!input?.checked) return;
    event.preventDefault();
    $(input.id === "go" ? "blood" : "go").click();
}

function onCanvasClick(event) {
    const box = canvas.getBoundingClientRect();
    const column = Math.floor(((event.clientX - box.left) * canvas.width) / box.width / STEP);
    const row = Math.floor(((event.clientY - box.top) * canvas.height) / box.height / STEP);
    // The last pixel of the canvas is border, not a cell.
    if (row < 0 || row >= HEIGHT || column < 0 || column >= WIDTH) return;

    const action = checked("action");
    if (action === "toggle") {
        engine.toggle(row, column);
    } else {
        engine.place(action, row, column);
    }
    draw();
}

function reset() {
    engine.setCells(new Uint8Array(HEIGHT * WIDTH));
    draw();
}

async function start() {
    ctx.fillStyle = GRID_COLOR;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    $("status").textContent = "Loading the game…";
    await switchEngine();
    if (!engine) {
        $("status").textContent = "Could not load the game";
        return;
    }
    randomize();

    for (const input of document.querySelectorAll('input[name="engine"]')) {
        input.addEventListener("change", onEngineChange);
    }
    for (const input of document.querySelectorAll('input[name="rules"]')) {
        input.addEventListener("change", () => engine.setRule(checked("rules")));
    }
    $("engine").addEventListener("click", onToggleClick);
    canvas.addEventListener("click", onCanvasClick);
    $("play-pause").addEventListener("click", () => (animation === null ? play() : pause()));
    $("reset").addEventListener("click", reset);
    $("randomize").addEventListener("click", randomize);
    $("live-population").addEventListener("change", randomize);

    play();
}

start();
