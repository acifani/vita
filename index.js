import { drip } from "./drip.js?v=e2534c03";
import { loaders } from "./engines.js?v=e2534c03";
import { GIANT, IN_SIGHT, LONGEST_JUMP, MAX_DEPTH, PERIOD, loadZoom } from "./zoom.js?v=e2534c03";

// Pixels from one square to the next, for each position of the grid size slider:
// the smaller the squares, the bigger the grid. They all divide 704, so on a
// wide screen the grid always fills its 705 pixels, the last of which is border.
const STEPS = [32, 22, 16, 11, 8, 4, 2, 1];
const BORDER = 1;

// The biggest that zooming in makes a square, unless there is a game inside, and
// the smallest one with a border.
const MAX_STEP = 64;
const MIN_BORDERED_STEP = 4;

const GRID_COLOR = "#e0e1e4";
// Like #3c4257 and #ffffff, but as the bytes of a pixel: the last one is red.
const ALIVE_PIXEL = 0xff57423c;
const DEAD_PIXEL = 0xffffffff;

const $ = (id) => document.getElementById(id);
const checked = (name) => document.querySelector(`input[name="${name}"]:checked`).id;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const canvas = $("canvas");
const ctx = canvas.getContext("2d");

let step; // One of STEPS
let size; // Rows in the grid, and columns too
let ratio; // Pixels of the screen in each pixel of the page

const engines = {}; // Promises, so that each engine loads once, when first needed
let engine;

const loadEngine = (name) => (engines[name] ??= loaders[name](size, size));

// The whole grid with one pixel per cell. The canvas shows a part of it, enlarged.
const picture = document.createElement("canvas");
const pictureCtx = picture.getContext("2d");
let image;
let pixels; // The same memory as `image`, with one number per pixel

// The part of the grid on the canvas: how many pixels of the screen a cell takes,
// and the column and row at the top left corner, which can be in the middle of a cell.
// Inside a cell of the grid these are about the last layer, see zoom.js.
const view = { scale: 1, x: 0, y: 0 };

const smallestScale = () => step * ratio;

// The games inside the cells. They load when someone first zooms in.
let inside = null;
let loadingInside = null;
let cellsBefore; // The grid one generation ago

const depth = () => inside?.depth ?? 0;

// Giant cells can only play Conway's rules, and for now only in Blood.
const hasInside = () => checked("engine") === "blood" && checked("rules") === "conway";

function loadInside() {
    loadingInside ??= loadZoom(MAX_PICTURE).then((loaded) => {
        inside = loaded;
        zoomFromMiddle(1); // It may go further now
    }).catch((error) => console.error("Could not load the games inside the cells", error));
}

function drawGrid(cells, x, y, scale) {
    for (let i = 0; i < cells.length; i++) pixels[i] = cells[i] ? ALIVE_PIXEL : DEAD_PIXEL;
    pictureCtx.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(picture, -x * scale, -y * scale, size * scale, size * scale);
}

function drawBorders(every, x, y, scale) {
    const border = Math.round(BORDER * ratio);
    ctx.fillStyle = GRID_COLOR;
    for (let i = Math.floor(x / every) * every; (i - x) * scale < canvas.width; i += every) {
        ctx.fillRect(Math.round((i - x) * scale), 0, border, canvas.height);
    }
    for (let i = Math.floor(y / every) * every; (i - y) * scale < canvas.height; i += every) {
        ctx.fillRect(0, Math.round((i - y) * scale), canvas.width, border);
    }
}

function draw() {
    if (depth() > 0) return drawInside();
    const { scale, x, y } = view;
    drawGrid(engine.cells(), x, y, scale);
    // When cells are too small for borders, only the grid has one.
    drawBorders(scale >= MIN_BORDERED_STEP * ratio ? 1 : size, x, y, scale);
}

// A part of a layer, before it is enlarged. Each side has at most MAX_PICTURE pixels.
const MAX_PICTURE = 1024;
const part = document.createElement("canvas");
part.width = part.height = MAX_PICTURE;
const partCtx = part.getContext("2d");

// `up` is 0 for the last layer, and 1 for the one above it.
function drawLayer(up, x, y, scale) {
    // When cells are smaller than a pixel, each pixel is for 2^shrink of them.
    const smallest = Math.max(1, canvas.width / (MAX_PICTURE - 2));
    const shrink = Math.max(0, Math.ceil(Math.log2(smallest / scale)));
    const cells = 2 ** shrink;
    const pixel = scale * cells;
    const side = Math.ceil(canvas.width / pixel) + 1;
    const row = Math.floor(y / cells);
    const column = Math.floor(x / cells);
    const bytes = inside.draw(side, row, column, shrink, up, ALIVE_PIXEL & 0xffffff);
    partCtx.putImageData(new ImageData(bytes, side), 0, 0);
    ctx.imageSmoothingEnabled = shrink > 0;
    ctx.drawImage(
        part, 0, 0, side, side,
        (column * cells - x) * scale, (row * cells - y) * scale, side * pixel, side * pixel,
    );
}

let nextDraw = null;

// Each cell of the layer above starts as a plain square, and then fades into the
// game inside it.
function drawInside() {
    const isDone = inside.prepare(PREPARE_LIMIT);
    if (!isDone && animation === null) nextDraw ??= requestAnimationFrame(() => {
        nextDraw = null;
        draw();
    });

    const { scale, x, y } = view;
    const giant = scale * GIANT;
    const doublings = Math.log2((giant * IN_SIGHT) / canvas.width);
    const fade = inside.isReady() ? clamp(doublings / 1.2, 0, 1) : 0;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (fade < 1) {
        ctx.globalAlpha = 1 - fade;
        const { row, column } = inside.placeOf(depth() - 1);
        const left = column + x / GIANT;
        const top = row + y / GIANT;
        if (depth() > 1) drawLayer(1, left, top, giant);
        else drawGrid(inside.isEarly() ? cellsBefore : engine.cells(), left, top, giant);
        drawBorders(1, left, top, giant);
    }
    if (fade > 0) {
        ctx.globalAlpha = fade;
        drawLayer(0, x, y, scale);
        if (scale >= MIN_BORDERED_STEP * ratio) drawBorders(1, x, y, scale);
    }
    ctx.globalAlpha = 1;
}

// Gives the grid to the layers inside, as if it had always been like this.
function shareGrid() {
    cellsBefore = engine.cells().slice();
    inside.setGrid(cellsBefore, cellsBefore, size);
}

// Moves the grid on by one generation, for the layers inside.
function tickGrid() {
    cellsBefore = engine.cells().slice();
    engine.tick();
    inside.setGrid(engine.cells(), cellsBefore, size);
}

// Call it when the grid changes in any other way than by playing.
function onGridChange() {
    if (depth() > 0) {
        shareGrid();
        inside.restart();
    }
    draw();
}

function enter() {
    const row = Math.floor(view.y + canvas.height / 2 / view.scale);
    const column = Math.floor(view.x + canvas.width / 2 / view.scale);
    if (depth() === 0) shareGrid();
    inside.enter(row, column);
    view.y = (view.y - row) * GIANT;
    view.x = (view.x - column) * GIANT;
    view.scale /= GIANT;
}

function leave() {
    const { row, column } = inside.placeOf(depth() - 1);
    inside.leave();
    view.y = row + view.y / GIANT;
    view.x = column + view.x / GIANT;
    view.scale *= GIANT;
}

// Never shows anything outside the grid. Far from its edges the distances are not
// exact, but then they don't matter.
function stayInGrid() {
    const start = { row: 0, column: 0 };
    const end = { row: size, column: size };
    for (let layer = 0; layer < depth(); layer++) {
        const place = inside.placeOf(layer);
        for (const axis of ["row", "column"]) {
            start[axis] = (start[axis] - place[axis]) * GIANT;
            end[axis] = (end[axis] - place[axis]) * GIANT;
        }
    }
    const shown = (canvas.width - Math.round(BORDER * ratio)) / view.scale;
    view.x = Math.max(start.column, Math.min(end.column - shown, view.x));
    view.y = Math.max(start.row, Math.min(end.row - shown, view.y));
}

// Keeps the middle of the canvas in the giant cell that we look into.
function followMiddle() {
    const half = canvas.width / 2 / view.scale;
    const rows = Math.floor((view.y + half) / GIANT);
    const columns = Math.floor((view.x + half) / GIANT);
    inside.move(rows, columns, Math.min(IN_SIGHT / 2, Math.ceil(half / GIANT)));
    view.y -= rows * GIANT;
    view.x -= columns * GIANT;
}

// Changes the zoom and keeps the same cell under a point of the canvas, which is in
// pixels of the screen.
function zoom(factor, left, top) {
    if (!hasInside()) while (depth() > 0) leave();
    const canEnter = () => inside && hasInside() && depth() < MAX_DEPTH;
    const smallest = depth() > 0 ? 0 : smallestScale();
    const biggest = canEnter() ? Infinity : MAX_STEP * ratio;
    const scale = clamp(view.scale * factor, smallest, biggest);
    view.x += left / view.scale - left / scale;
    view.y += top / view.scale - top / scale;
    view.scale = scale;

    const enough = canvas.width / IN_SIGHT;
    while (depth() > 0 && view.scale * GIANT < enough) leave();
    if (depth() === 0) view.scale = Math.max(view.scale, smallestScale());
    stayInGrid();
    while (canEnter() && view.scale >= enough && (depth() > 0 || view.scale > smallestScale())) {
        enter();
    }
    if (depth() > 0) followMiddle();

    const isWhole = depth() === 0 && view.scale <= smallestScale();
    if (!isWhole && hasInside()) loadInside();
    $("zoom-text").textContent = describeZoom((view.scale / smallestScale()) * GIANT ** depth());
    $("zoom-out").disabled = $("zoom-all").disabled = isWhole;
    $("zoom-in").disabled = view.scale >= biggest;
    canvas.classList.toggle("inside", depth() > 0);
}

function describeZoom(times) {
    if (times < 10) return `${Math.round(100 * times)}%`;
    if (times < 1e6) return `${Math.round(times).toLocaleString("en")}×`;
    const power = String(Math.floor(Math.log10(times)));
    return `10${power.replace(/\d/g, (digit) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[digit])}×`;
}

function showAll() {
    while (depth() > 0) leave();
    view.scale = smallestScale();
    zoom(1, 0, 0);
}

function zoomFromMiddle(factor) {
    zoom(factor, canvas.width / 2, canvas.height / 2);
    draw();
}

function move(left, top) {
    view.x -= left / view.scale;
    view.y -= top / view.scale;
    zoom(1, 0, 0);
}

// Picks the size of the grid: as many squares as fit in the page, which is
// narrower on a phone. Returns whether anything changed.
function measure() {
    const newStep = STEPS[$("grid-size").value];
    const newSize = Math.floor(($("board").clientWidth - BORDER) / newStep);
    const newRatio = Math.max(1, devicePixelRatio);
    if (newStep === step && newSize === size && newRatio === ratio) return false;
    step = newStep;
    size = newSize;
    ratio = newRatio;
    return true;
}

// Makes everything as big as the grid, and shows all of it.
function fit() {
    const width = size * step + BORDER;
    canvas.style.width = canvas.style.height = `${width}px`;
    canvas.width = canvas.height = Math.round(width * ratio);
    picture.width = picture.height = size;
    image = pictureCtx.createImageData(size, size);
    pixels = new Uint32Array(image.data.buffer);
    showAll();

    const text = `${size} × ${size}`;
    $("grid-size-text").textContent = text;
    $("grid-size").ariaValueText = text;

    $("gun").disabled = size < PATTERNS.gun.width;
    if ($("gun").disabled && $("gun").checked) $("draw").checked = true;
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
    fit();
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

// How long to work on the layers inside before each frame, in milliseconds
const PREPARE_LIMIT = 6;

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

// The same for the last layer inside.
function runInside(count) {
    if (!inside.isReady()) return 0;
    const end = performance.now() + TIME_LIMIT;
    let done = 0;
    while (done < count && performance.now() < end) {
        const batch = Math.min(LONGEST_JUMP, count - done);
        inside.advance(batch, tickGrid);
        done += batch;
    }
    return done;
}

// Generations that a layer plays while the grid would play one. The smaller its
// cells look, the more it takes to see anything move.
const paceOf = (width) => clamp((8 / width) ** 1.19, 1, 512);

// How much faster than the speed slider to play. Cells that look big slow down, so
// that on the way into one there is no sudden change.
function pace() {
    if (!inside || !hasInside()) return 1;
    const width = view.scale / ratio;
    const calm = depth() > 0 ? 20 : Math.max(20, step);
    if (width <= calm) return depth() > 0 ? paceOf(width) : 1;
    const biggest = Math.max(canvas.width / ratio / IN_SIGHT, calm + 1);
    const slowest = paceOf(biggest / GIANT) / PERIOD;
    return slowest ** (Math.log(width / calm) / Math.log(biggest / calm));
}

// The screen shows only the last generation of each frame, so the game can go
// faster than the screen.
function frame(now) {
    animation = requestAnimationFrame(frame);

    // Frames stop while the tab is hidden. Don't catch up on all that time.
    const rate = speed * pace();
    due += (rate * Math.min(now - lastFrame, 100)) / 1000;
    lastFrame = now;
    // Nor on the time that drawing takes: the game waits for it.
    if (stroke) due = 0;

    // Inside, powers of two are faster.
    const isInside = depth() > 0;
    const unit = isInside ? 2 ** Math.floor(Math.log2(clamp(rate / 60, 1, LONGEST_JUMP))) : 1;
    const count = Math.floor(due / unit) * unit;
    const done = isInside ? runInside(count) : run(count);
    // Forget what did not fit, or it would pile up.
    due = done < count ? 0 : due - count;
    if (done > 0 || isInside) draw();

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

function tick() {
    if (animation !== null) pause();
    if (depth() > 0) runInside(1);
    else engine.tick();
    draw();
}

function showLiveCells() {
    const text = `${$("live-population").value}%`;
    $("live-population-text").textContent = text;
    $("live-population").ariaValueText = text;
}

function randomize() {
    engine.randomize(Number($("live-population").value));
    onGridChange();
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
        zoomFromMiddle(1); // Not every engine has games inside the cells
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

const PATTERNS = {
    glider: { height: 3, width: 3 },
    pulsar: { height: 13, width: 13 },
    gun: { height: 9, width: 36 },
};

// Where an event is on the canvas, in pixels of the screen
function positionOf(event) {
    const box = canvas.getBoundingClientRect();
    return {
        left: ((event.clientX - box.left) * canvas.width) / box.width,
        top: ((event.clientY - box.top) * canvas.height) / box.height,
    };
}

function cellAt({ left, top }) {
    return {
        row: Math.floor(view.y + top / view.scale),
        column: Math.floor(view.x + left / view.scale),
    };
}

const isInGrid = ({ row, column }) => row >= 0 && row < size && column >= 0 && column < size;

// Adds a pattern with its middle in the cell that was clicked, or as near as it
// fits. In a grid that is too small, the rest is left out.
function onClick(event) {
    const pattern = PATTERNS[checked("action")];
    const cell = cellAt(positionOf(event));
    if (!pattern || !isInGrid(cell) || depth() > 0) return;
    const near = (position, length) => {
        const before = Math.floor(length / 2);
        return clamp(position, before, size - length + before);
    };
    engine.place(checked("action"), near(cell.row, pattern.height), near(cell.column, pattern.width));
    draw();
}

// The fingers on the canvas, or the mouse while a button is down
const pointers = new Map();
let stroke = null; // What is being drawn: its color, the last cell, and all that changed
let moving = false;

// Colors the cells between the last one and this one: a fast pointer skips some.
function drawTo(cell) {
    const { color, last, changed } = stroke;
    const rows = cell.row - last.row;
    const columns = cell.column - last.column;
    const steps = Math.max(Math.abs(rows), Math.abs(columns), 1);
    const cells = engine.cells().slice();
    for (let i = 0; i <= steps; i++) {
        const row = last.row + Math.round((i * rows) / steps);
        const column = last.column + Math.round((i * columns) / steps);
        const index = row * size + column;
        if (!isInGrid({ row, column }) || cells[index] === color) continue;
        cells[index] = color;
        changed.push({ row, column });
        engine.toggle(row, column);
    }
    stroke.last = cell;
    draw();
}

function onPointerDown(event) {
    const isMiddleButton = event.pointerType === "mouse" && event.button === 1;
    if (event.button !== 0 && !isMiddleButton) return;
    if (isMiddleButton) event.preventDefault(); // Or some browsers start to scroll
    canvas.setPointerCapture(event.pointerId);
    const position = positionOf(event);
    pointers.set(event.pointerId, position);

    if (pointers.size > 1) {
        // The first finger was not drawing after all.
        for (const { row, column } of stroke?.changed ?? []) engine.toggle(row, column);
        stroke = null;
        moving = false;
        draw();
    } else if (isMiddleButton || checked("action") === "move" || depth() > 0) {
        // Only the grid itself can change. The games inside follow it.
        moving = true;
    } else if (checked("action") === "draw") {
        const cell = cellAt(position);
        if (!isInGrid(cell)) return;
        const color = 1 - engine.cells()[cell.row * size + cell.column];
        stroke = { color, last: cell, changed: [] };
        drawTo(cell);
    }
}

// Two fingers move the grid with them, and zoom by how far apart they are.
const middle = ([a, b]) => ({ left: (a.left + b.left) / 2, top: (a.top + b.top) / 2 });
const distance = ([a, b]) => Math.hypot(a.left - b.left, a.top - b.top);

function onPointerMove(event) {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const position = positionOf(event);
    const fingers = [...pointers.values()];
    pointers.set(event.pointerId, position);

    if (pointers.size === 2) {
        const now = [...pointers.values()];
        const from = middle(fingers);
        const to = middle(now);
        move(to.left - from.left, to.top - from.top);
        zoom(distance(now) / Math.max(1, distance(fingers)), to.left, to.top);
        draw();
    } else if (moving) {
        move(position.left - before.left, position.top - before.top);
        draw();
    } else if (stroke) {
        drawTo(cellAt(position));
    }
}

function onPointerEnd(event) {
    pointers.delete(event.pointerId);
    stroke = null;
    moving = false;
}

// Pinching on a trackpad counts as turning the wheel with Ctrl. Without it, the
// wheel scrolls the page as usual.
function onWheel(event) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const { left, top } = positionOf(event);
    zoom(Math.exp(-clamp(event.deltaY, -30, 30) / 100), left, top);
    draw();
}

function clear() {
    engine.setCells(new Uint8Array(size * size));
    onGridChange();
}

async function start() {
    measure();
    fit();

    $("status").textContent = "Loading the game…";
    await switchEngine();
    if (!engine) {
        $("status").textContent = "Could not load the game. Reload the page to try again.";
        return;
    }
    showLiveCells();
    randomize();
    setSpeed();

    for (const input of document.querySelectorAll('input[name="engine"]')) {
        input.addEventListener("change", onEngineChange);
    }
    for (const input of document.querySelectorAll('input[name="rules"]')) {
        input.addEventListener("change", () => {
            engine.setRule(checked("rules"));
            zoomFromMiddle(1);
        });
    }
    for (const id of GO_OPTIONS) $(id).addEventListener("change", onGoOptionChange);
    $("hashlife").addEventListener("change", switchEngine);
    $("engine").addEventListener("click", onToggleClick);
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerEnd);
    canvas.addEventListener("pointercancel", onPointerEnd);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    $("zoom-in").addEventListener("click", () => zoomFromMiddle(2));
    $("zoom-out").addEventListener("click", () => zoomFromMiddle(1 / 2));
    $("zoom-all").addEventListener("click", () => {
        showAll();
        draw();
    });
    $("play-pause").addEventListener("click", () => (animation === null ? play() : pause()));
    $("step").addEventListener("click", tick);
    $("clear").addEventListener("click", clear);
    $("randomize").addEventListener("click", randomize);
    $("live-population").addEventListener("input", showLiveCells);
    $("speed").addEventListener("input", setSpeed);
    $("grid-size").addEventListener("input", resize);
    window.addEventListener("resize", resize);

    play();
}

start();
