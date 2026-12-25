// Blood that runs down the page from an edge. Real blood is thick: a drop swells
// until it is heavy enough to slide, leaves a wet trail behind, and slows down as
// the trail takes its volume away. The lighting and the way drops merge come from
// the SVG filter in index.html.

const STUCK_RADIUS = 2.6; // Smaller drops hold on to the surface
const STEP = 1 / 120;
const DURATION = 5; // As long as the `dry` animation in index.html, which fades the blood out

const random = (min, max) => min + Math.random() * (max - min);

function createDrops(width) {
    const count = 5;
    const heaviest = Math.floor(random(0, count));
    const gaps = Array.from({ length: count + 1 }, () => random(0.2, 1.8));
    const total = gaps.reduce((sum, gap) => sum + gap);
    let x = 0;
    return Array.from({ length: count }, (_, i) => ({
        x: (x += (gaps[i] / total) * width),
        y: 0,
        radius: 0.5,
        // How much blood is still to come from the edge, as an area
        supply: i === heaviest ? random(115, 140) : random(12, 75),
        delay: i === heaviest ? 0 : random(0.05, 0.9),
        drift: random(0, Math.PI * 2),
        speed: 0,
        trail: [],
    }));
}

function move(drop, time) {
    if (time < drop.delay) return;

    const inflow = Math.min(drop.supply, drop.supply * 1.6 * STEP);
    drop.supply -= inflow;
    let area = drop.radius ** 2 + inflow;

    const pull = Math.max(0, drop.radius ** 2 - STUCK_RADIUS ** 2);
    drop.speed += (pull * 7 - drop.speed) * 5 * STEP;
    const distance = drop.speed * STEP;
    drop.y += distance;
    drop.x += Math.sin(drop.y / 11 + drop.drift) * distance * 0.06;

    const last = drop.trail.at(-1);
    if (!last || drop.y - last.y > 1) {
        drop.trail.push({ x: drop.x, y: drop.y, width: drop.radius * 0.7 });
    }
    area -= distance * drop.radius * 0.52;

    // The trail drains into the drop until only a thin film is left.
    for (const point of drop.trail) {
        point.width += (1 - point.width) * 0.8 * STEP;
    }
    drop.radius = Math.sqrt(Math.max(area, 0.25));
}

function outline({ x, y, radius, speed, trail }) {
    const left = trail.map((p) => `${(p.x - p.width).toFixed(2)} ${p.y.toFixed(2)}`);
    const right = trail.map((p) => `${(p.x + p.width).toFixed(2)} ${p.y.toFixed(2)}`).reverse();
    const tail = radius * (1.6 + Math.min(speed / 60, 1.6));
    const r = radius.toFixed(2);
    const top = trail[0] ?? { x, width: radius };
    const depth = Math.min(y, 6);
    return (
        // Surface tension makes the blood wider where it hangs from the edge.
        `M${top.x - top.width - depth} 0Q${top.x - top.width} 1 ${top.x - top.width} ${depth}` +
        `H${top.x + top.width}Q${top.x + top.width} 1 ${top.x + top.width + depth} 0Z` +
        (trail.length > 1 ? `M${left.join("L")}L${x} ${y}L${right.join("L")}Z` : "") +
        // A round bottom, and a top that narrows into the trail
        `M${x - radius} ${y}A${r} ${r} 0 0 0 ${x + radius} ${y}` +
        `C${x + radius} ${y - radius * 0.9} ${x + radius * 0.4} ${y - tail * 0.7} ${x} ${y - tail}` +
        `C${x - radius * 0.4} ${y - tail * 0.7} ${x - radius} ${y - radius * 0.9} ${x - radius} ${y}Z`
    );
}

let animation;

export function spill(svg) {
    stopSpill(svg);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const path = svg.querySelector("path");
    const drops = createDrops(svg.clientWidth);
    let start;
    let time = 0;

    function frame(now) {
        start ??= now;
        const elapsed = (now - start) / 1000;
        if (elapsed > DURATION) return stopSpill(svg);
        for (; time < elapsed; time += STEP) {
            for (const drop of drops) move(drop, time);
        }
        path.setAttribute("d", drops.filter((drop) => time > drop.delay).map(outline).join(""));
        animation = requestAnimationFrame(frame);
    }
    animation = requestAnimationFrame(frame);
}

function stopSpill(svg) {
    cancelAnimationFrame(animation);
    svg.querySelector("path").removeAttribute("d");
}
