// The tree is an illustration. DNA bases are read from the selected coding
// sequence, with its complementary strand drawn on the other side of the helix.
import {} from "./ribosome-scene.js";
function surface(canvas) {
    const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * d))
        canvas.width = Math.round(w * d);
    if (canvas.height !== Math.round(h * d))
        canvas.height = Math.round(h * d);
    const ctx = canvas.getContext('2d');
    if (!ctx)
        throw new Error('Canvas unavailable');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
}
const tau = 2 * Math.PI;
function light(c, x, y, size, colour) {
    const fill = c.createRadialGradient(x, y, 0, x, y, size);
    fill.addColorStop(0, colour);
    fill.addColorStop(1, colour.slice(0, 7) + '00');
    c.fillStyle = fill;
    c.fillRect(x - size, y - size, 2 * size, 2 * size);
}
export function ancestry(canvas, time, camera, tips) {
    const { ctx: c, w, h } = surface(canvas);
    if (w === 0 || h === 0)
        return;
    const angle = camera.yaw + 0.22 * (1 - time), zoom = camera.zoom;
    const tilt = Math.max(0.08, Math.min(0.65, 0.24 + camera.tilt));
    const top = h * (0.55 - 0.19 * time), base = h * (1.25 - 0.55 * time);
    const span = Math.min(0.26 * w, 0.79 * h) * zoom;
    function project(x, z, t) {
        const depth = z * Math.cos(angle) + x * Math.sin(angle);
        const scale = 1 / (1 - 0.11 * depth);
        return {
            x: w / 2 + span * (x * Math.cos(angle) - z * Math.sin(angle)) * scale,
            y: top + (base - top) * t + depth * h * 0.3 * tilt * zoom,
            scale,
        };
    }
    // A series of horizontal slices through the two branches.
    c.lineWidth = 1;
    for (let j = 0; j <= 6; j++) {
        const t = j / 6;
        c.beginPath();
        for (let i = 0; i <= 100; i++) {
            const a = (i * tau) / 100, r = 1.4 - 0.87 * t;
            const p = project(r * Math.cos(a), r * Math.sin(a), t);
            c.lineTo(p.x, p.y);
        }
        c.strokeStyle = j === 6 ? '#ffdd924f' : '#9cf5ed20';
        c.stroke();
    }
    c.lineCap = 'round';
    tips.forEach((tip, i) => {
        const sign = i === 1 ? 1 : -1, colour = i === 1 ? '#ffc579' : '#70f6d3';
        function branch(t, offset = 0) {
            const x = 1 - t * t * (3 - 2 * t), bend = Math.sin(t * Math.PI);
            return project(sign * (x + offset * bend), sign * 0.38 * bend, t);
        }
        const start = branch(0);
        tip.style.left = String(start.x) + 'px';
        tip.style.top = String(start.y) + 'px';
        tip.style.setProperty('--size', String(Math.max(20, Math.min(start.y - 66 + 13 * time, start.scale * zoom * h * (0.35 - 0.14 * time)))) + 'px');
        light(c, start.x, start.y, Math.min(w * 0.22, h * 0.4), colour + '49');
        for (let j = -3; j <= 3; j++) {
            c.beginPath();
            for (let n = 0; n <= 80; n++) {
                const p = branch(n / 80, j * 0.053);
                c.lineTo(p.x, p.y);
            }
            c.strokeStyle = colour + (j !== 0 ? '32' : '9a');
            c.lineWidth = j !== 0 ? 1 : 2;
            c.stroke();
        }
        c.beginPath();
        for (let n = 0; n <= 90; n++) {
            const p = branch((time * n) / 90);
            c.lineTo(p.x, p.y);
        }
        c.shadowColor = colour;
        c.shadowBlur = 14;
        c.strokeStyle = colour;
        c.lineWidth = 3.2;
        c.stroke();
        c.shadowBlur = 0;
        const p = branch(time);
        light(c, p.x, p.y, 28, colour);
        c.fillStyle = '#fffbe5';
        c.beginPath();
        c.arc(p.x, p.y, 5, 0, tau);
        c.fill();
    });
    if (time > 0.7) {
        c.globalAlpha = (time - 0.7) / 0.3;
        light(c, w / 2, base, 84, '#ffcb62bb');
        for (const r of [9, 15, 22]) {
            c.beginPath();
            c.arc(w / 2, base, r, 0, tau);
            c.strokeStyle = '#ffe5aa';
            c.lineWidth = r === 9 ? 3 : 1;
            c.stroke();
        }
        c.globalAlpha = 1;
    }
}
const complement = { A: 'T', T: 'A', G: 'C', C: 'G' };
export function helix(canvas, dna, start, other, camera) {
    const { ctx: c, w, h } = surface(canvas);
    const spacing = Math.min(w / 13, h * 0.22) * camera.zoom;
    if (spacing === 0)
        return 0;
    const radius = Math.min(h * 0.32, spacing * 1.52);
    const count = Math.ceil(w / spacing / 2) + 2;
    const paint = [];
    const point = (i, strand) => {
        const a = camera.yaw + (i * tau) / 10.5 + strand * Math.PI;
        const z = Math.sin(a), y = Math.cos(a);
        return { x: w / 2 + i * spacing + camera.tilt * z * spacing * 0.35, y: h / 2 + radius * y, z };
    };
    function bond(a, b, colour, width) {
        paint.push({
            z: (a.z + b.z) / 2 - 0.04,
            draw: () => {
                c.lineCap = 'round';
                c.beginPath();
                c.moveTo(a.x, a.y);
                c.lineTo(b.x, b.y);
                c.lineWidth = width;
                c.strokeStyle = colour;
                c.stroke();
            },
        });
    }
    for (let i = -count; i <= count; i++) {
        const n = start + i, base = dna.charAt(n);
        if (!base)
            continue;
        const focus = Math.abs(i) <= 1;
        const key = base === other[i + 1] ? '#ffda84' : '#ff8d75';
        const size = Math.min(20, spacing * 0.41);
        if (focus)
            light(c, w / 2 + i * spacing, h / 2, Math.min(h * 0.48, spacing * 2), key + '40');
        for (const strand of [0, 1]) {
            const p = point(i, strand), tint = strand === 1 ? '#78bde3' : '#73e6c7';
            if (n + 1 < dna.length) {
                for (let j = 0; j < 5; j++) {
                    const a = point(i + j / 5, strand), b = point(i + (j + 1) / 5, strand);
                    bond(a, b, tint + (a.z > 0 ? 'ed' : '77'), size * (0.31 + 0.08 * a.z));
                }
            }
            const selected = focus && strand === 0;
            const colour = selected ? key : tint;
            bond(p, { x: w / 2 + i * spacing, y: h / 2, z: 0 }, colour + '90', size * 0.24);
            paint.push({
                z: p.z + (selected ? 3 : 0),
                draw: () => {
                    const r = size * (selected ? 1 : strand === 1 ? 0.57 : 0.78) * (1 + 0.08 * p.z);
                    const fill = c.createRadialGradient(p.x - r * 0.25, p.y - r * 0.38, 0, p.x, p.y, r);
                    fill.addColorStop(0, '#fffce3');
                    fill.addColorStop(0.43, colour);
                    fill.addColorStop(1, selected ? colour : '#37696d');
                    c.globalAlpha = selected ? 1 : Math.min(1, 0.68 + p.z * 0.29);
                    c.beginPath();
                    c.arc(p.x, p.y, r, 0, tau);
                    c.fillStyle = fill;
                    c.fill();
                    if (selected || r > 8) {
                        c.fillStyle = '#0a3034';
                        c.textAlign = 'center';
                        c.textBaseline = 'middle';
                        c.font = 'bold ' + String(Math.round(r * 1.17)) + 'px system-ui';
                        c.fillText(strand === 1 ? (complement[base] ?? '') : base, p.x, p.y);
                    }
                    c.globalAlpha = 1;
                },
            });
        }
    }
    paint
        .sort((a, b) => a.z - b.z)
        .forEach(p => {
        p.draw();
    });
    return spacing;
}
