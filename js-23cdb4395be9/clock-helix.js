// A schematic view of a million positions. Project two 3D double helices onto
// the canvas, drawing the far beads first. Rungs are texture, not single bases.
import { positions } from "./clock-model.js";
const tau = 2 * Math.PI;
const colours = [
    ['#194e51', '#57c9b4', '#d5ffeb'],
    ['#263d65', '#739fe0', '#d3eeff'],
];
export function drawCopies(canvas, phase, changes, selected) {
    const ctx = canvas.getContext('2d');
    const w = canvas.clientWidth, h = canvas.clientHeight, scale = Math.min(2, devicePixelRatio);
    if (!ctx || w === 0 || h === 0)
        return [];
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const radius = Math.min(h * .135, w * .055);
    const pad = radius * .45, span = w - 2 * pad;
    const turns = Math.max(2.7, span / (radius * 5.4));
    const rungs = Math.round(turns * 14);
    const axis = (row, t) => h * (.25 + row * .5) + radius * .29 * Math.sin(t * 1.5 * tau + row * .55 + .4);
    for (const [row, palette] of colours.entries()) {
        const bead = (fraction, side) => {
            const angle = fraction * turns * tau + phase + side * Math.PI;
            const z = Math.cos(angle), size = 1 + z * .085;
            return { x: pad + span * fraction, y: axis(row, fraction) + radius * size * Math.sin(angle), z };
        };
        const dots = [];
        for (let i = 0; i <= rungs; i++) {
            const a = bead(i / rungs, 0), b = bead(i / rungs, 1);
            const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
            grad.addColorStop(0, a.z > 0 ? palette[1] : palette[0]);
            grad.addColorStop(.5, palette[1]);
            grad.addColorStop(1, b.z > 0 ? palette[1] : palette[0]);
            ctx.strokeStyle = grad;
            ctx.lineWidth = radius * .113;
            ctx.globalAlpha = .76;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
            for (const side of [0, 1]) {
                dots.push(bead(i / rungs, side));
                if (i < rungs)
                    dots.push(bead((i + .5) / rungs, side));
            }
        }
        ctx.globalAlpha = 1;
        dots.sort((a, b) => a.z - b.z);
        for (const { x, y, z } of dots) {
            const r = radius * (.135 + .033 * z);
            const light = ctx.createRadialGradient(x - r * .27, y - r * .41, r * .04, x, y, r);
            light.addColorStop(0, palette[2]);
            light.addColorStop(.46, palette[1]);
            light.addColorStop(1, palette[0]);
            ctx.globalAlpha = .69 + z * .31;
            ctx.fillStyle = light;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, tau);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
    const points = changes.map(event => {
        const f = event.position / positions;
        return { x: pad + span * f, y: axis(event.copy, f), z: 0 };
    });
    for (const [i, point] of points.entries()) {
        const { x, y } = point, active = selected === changes[i], r = Math.max(5, radius * .24);
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 3.2 * r);
        glow.addColorStop(0, '#ffda75');
        glow.addColorStop(.35, '#ffb94999');
        glow.addColorStop(1, '#ffab2600');
        ctx.fillStyle = glow;
        ctx.fillRect(x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, tau);
        ctx.fillStyle = '#ffca65';
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = '#382509';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, r * (active ? 1.88 : 1.23), 0, tau);
        ctx.lineWidth = active ? 2.5 : 1;
        ctx.strokeStyle = '#fff2b8';
        ctx.stroke();
    }
    return points;
}
