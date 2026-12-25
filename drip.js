// A drop of blood that falls from the edge at y = 0 and lands on the floor. It
// moves like a real one: it swells while surface tension holds it, hangs from a
// neck that gets thinner until it snaps, then falls faster and faster.
// Times are in seconds and lengths in pixels.

const RADIUS = 5;
const WAIT = 0.25; // For the thumb to arrive
const HANG = 0.8;
const SPLAT = 0.45;
const GRAVITY = 1100; // Real gravity would be too fast to see at this size

const HANG_FROM = -RADIUS - 1;
const SNAP_AT = 3.2 * RADIUS;
const SNAP_SPEED = (3 * (SNAP_AT - HANG_FROM)) / HANG;

const clamp = (value) => Math.min(1, Math.max(0, value));

function hanging(time) {
    const progress = time / HANG;
    const y = HANG_FROM + (SNAP_AT - HANG_FROM) * progress ** 3;
    const stretch = clamp((y - RADIUS * 0.8) / (SNAP_AT - RADIUS * 0.8));
    const neck = RADIUS * (1 - stretch) ** 0.8;
    const neckY = Math.max(0, y * 0.45);
    const reach = Math.min(RADIUS * 0.8, (y - neckY) * 0.55);
    const base = RADIUS + 2.5 * clamp(y / RADIUS + 1);
    if (y < 0) return `M${-RADIUS} ${y}a${RADIUS} ${RADIUS} 0 0 0 ${2 * RADIUS} 0z`;
    return (
        `M${-base} 0C${-neck - 1} 0 ${-neck} ${neckY * 0.4} ${-neck} ${neckY}` +
        `C${-neck} ${neckY + reach * 0.7} ${-RADIUS} ${y - reach} ${-RADIUS} ${y}` +
        `A${RADIUS} ${RADIUS} 0 0 0 ${RADIUS} ${y}` +
        `C${RADIUS} ${y - reach} ${neck} ${neckY + reach * 0.7} ${neck} ${neckY}` +
        `C${neck} ${neckY * 0.4} ${neck + 1} 0 ${base} 0Z`
    );
}

function falling(time, y) {
    // Once the neck snaps, both of its ends are pulled back in, and the drop wobbles.
    const recoil = Math.exp(-time * 22);
    const wobble = 0.13 * Math.exp(-time * 5) * Math.sin(time * 38);
    const width = RADIUS * (1 + wobble);
    const height = RADIUS * (1 - wobble);
    const top = y - height - (SNAP_AT * 0.55 - RADIUS) * recoil;
    const shoulder = width * 0.55 * (1 - recoil);
    const base = (RADIUS + 2.5) * (0.4 + 0.6 * recoil);
    const rest = SNAP_AT * 0.45 * recoil;
    return (
        `M${-base} 0Q0 0 0 ${rest}Q0 0 ${base} 0Z` +
        `M${-width} ${y}A${width} ${height} 0 0 0 ${width} ${y}` +
        `C${width} ${y - height * 0.55} ${shoulder} ${top} 0 ${top}` +
        `C${-shoulder} ${top} ${-width} ${y - height * 0.55} ${-width} ${y}Z`
    );
}

function landed(progress, floor) {
    const spread = 1 - (1 - progress) ** 4;
    const width = RADIUS * (1 + 1.3 * spread);
    const height = RADIUS * (1.6 - 1.35 * spread);
    return `M${-width} ${floor}A${width} ${height} 0 0 1 ${width} ${floor}Z`;
}

let animation;

export function drip(path, floor) {
    cancelAnimationFrame(animation);
    path.removeAttribute("d");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let start;
    function frame(now) {
        start ??= now;
        const hang = (now - start) / 1000 - WAIT;
        const fall = hang - HANG;
        const y = SNAP_AT + SNAP_SPEED * fall + (GRAVITY / 2) * fall ** 2;
        const speed = Math.sqrt(SNAP_SPEED ** 2 + 2 * GRAVITY * (floor - RADIUS - SNAP_AT));
        const splat = (fall - (speed - SNAP_SPEED) / GRAVITY) / SPLAT;

        if (splat >= 1) return path.removeAttribute("d");
        path.setAttribute("opacity", splat > 0 ? 1 - splat ** 2 : 1);
        if (splat > 0) path.setAttribute("d", landed(splat, floor));
        else if (fall > 0) path.setAttribute("d", falling(fall, y));
        else if (hang > 0) path.setAttribute("d", hanging(hang));
        animation = requestAnimationFrame(frame);
    }
    animation = requestAnimationFrame(frame);
}
