// Transparent teaching models. Project organelles in 3D, painting distant
// objects first. Each panel fits a single cell, irrespective of its real size.
import { cells } from "./cell-model.js";
import { species } from "./tree-model.js";
const tau = 2 * Math.PI;
// Touch targets overlap when a whole cell fits in half a phone screen.
// Prefer a direct hit over the edge of a nearby target, then the nearer layer.
export function featureAt(spots, x, y) {
    let best, score = 1;
    for (const spot of spots) {
        const distance = Math.hypot(spot.x - x, spot.y - y) / spot.radius;
        if (distance < score) {
            score = distance;
            best = spot.feature;
        }
    }
    return best;
}
function paint(c, path, color, stroke, width) {
    c.fillStyle = color;
    c.fill(path);
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke(path);
}
function oval(x, y, a, b = a) {
    const path = new Path2D();
    path.ellipse(x, y, a, b, 0, 0, tau);
    return path;
}
function light(c, x, y, r, inside, outside) {
    const gradient = c.createRadialGradient(x - .24 * r, y - .4 * r, 0, x, y, r);
    gradient.addColorStop(0, inside);
    gradient.addColorStop(1, outside);
    return gradient;
}
function hull(points) {
    const sorted = points.sort((a, b) => a.x - b.x);
    function side(row) {
        const line = [];
        for (const p of row) {
            while (line.length > 1) {
                const a = line.at(-2), b = line.at(-1);
                if (!a || !b || (b.x - a.x) * (p.y - a.y) > (b.y - a.y) * (p.x - a.x))
                    break;
                line.pop();
            }
            line.push(p);
        }
        return line;
    }
    return [...side(sorted), ...side(sorted.reverse())];
}
function energyBody(c, angle, green, selected) {
    c.save();
    c.rotate(angle);
    const edge = selected ? '#fff3ab' : green ? '#c6f682' : '#ffb898';
    const path = oval(0, 0, 20, 9);
    paint(c, path, light(c, 0, 0, 19, green ? '#86de62' : '#fd9560', green ? '#19623a' : '#8c3c42'), edge, selected ? 2.5 : 1.3);
    c.strokeStyle = green ? '#245537' : '#ffdda6';
    c.lineWidth = 1.6;
    c.beginPath();
    if (green) {
        for (let i = -12; i < 16; i += 9)
            for (let j = -4; j <= 4; j += 2.5) {
                c.moveTo(i - 3, j);
                c.lineTo(i + 3, j);
            }
    }
    else {
        c.moveTo(-16, 0);
        for (let i = 0; i < 7; i++)
            c.lineTo(-13 + i * 4.4, (i % 2 === 0 ? -1 : 1) * (i === 0 || i === 6 ? 3 : 5));
        c.lineTo(16, 0);
    }
    c.stroke();
    c.restore();
}
export function drawCell(canvas, id, focus, camera) {
    const c = canvas.getContext('2d'), w = canvas.clientWidth, h = canvas.clientHeight;
    const hits = [];
    if (!c || w === 0 || h === 0)
        return hits;
    const dpi = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * dpi))
        canvas.width = Math.round(w * dpi);
    if (canvas.height !== Math.round(h * dpi))
        canvas.height = Math.round(h * dpi);
    const scale = Math.min(w / 326, h / 274);
    c.setTransform(dpi * scale, 0, 0, dpi * scale, w * dpi / 2, h * dpi / 2);
    c.clearRect(-w / (2 * scale), -h / (2 * scale), w / scale, h / scale);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const kind = cells[id].kind;
    const seed = species.indexOf(id);
    const plant = kind === 'plant', rod = kind === 'bacterium', archaeon = kind === 'archaeon';
    const nucleus = !rod && !archaeon;
    const [rx, ry, rz] = plant ? [118, 98, 78] : rod ? [64, 64, 64] : archaeon ? [100, 97, 100]
        : kind === 'yeast' ? [116, 93, 95] : [122 - seed % 4 * 3, 96 + seed % 5 * 3, 85];
    const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw), ct = Math.cos(camera.tilt), st = Math.sin(camera.tilt);
    function project(x, y, z) {
        const side = x * cy + z * sy, depth = z * cy - x * sy;
        const up = y * ct - depth * st;
        return { x: side * .983 + up * .185, y: up * .983 - side * .185, z: depth * ct + y * st };
    }
    function hit(p, radius, feature) {
        hits.push({ x: p.x * scale + w / 2, y: p.y * scale + h / 2, radius: Math.max(9, radius * scale), feature });
    }
    const membrane = [];
    const unit = (n) => plant ? Math.sign(n) * Math.pow(Math.abs(n), .38) : n;
    for (let i = 0; i < 42; i++) {
        const t = tau * i / 42;
        for (let j = -10; j <= 10; j++) {
            const u = Math.PI * j / 20;
            const drift = kind === 'animal' ? 1 + .044 * Math.sin(3 * t + seed) * Math.cos(u) + .04 * Math.sin(4 * u + seed) : 1;
            const x = rx * unit(Math.cos(t) * Math.cos(u)) + (rod ? Math.sign(Math.cos(t)) * 60 : 0);
            membrane.push(project(x * drift, ry * unit(Math.sin(u)) * drift, rz * unit(Math.sin(t) * Math.cos(u)) * drift));
        }
    }
    const shell = new Path2D(), outline = hull(membrane);
    // Include the long, straight sides of the bacterium in the touch area.
    let last = outline[0];
    for (const p of outline) {
        shell.lineTo(p.x, p.y);
        if (last) {
            const dx = p.x - last.x, dy = p.y - last.y, steps = Math.ceil(Math.hypot(dx, dy) / 9);
            for (let i = 0; i < steps; i++)
                hit({ x: last.x + i * dx / steps, y: last.y + i * dy / steps, z: 0 }, 9, 'boundary');
        }
        last = p;
    }
    shell.closePath();
    const rim = focus === 'boundary' || !nucleus && focus === 'energy';
    const skin = plant ? '#aaee8b' : archaeon ? '#dbaef3' : kind === 'yeast' ? '#efbe8e' : '#89ddd1';
    const wall = rim ? '#ffe48f' : skin;
    if (!nucleus) {
        const end = project(rod ? -122 : -88, 0, 0);
        for (let i = -1; i <= 1; i++) {
            const path = new Path2D();
            path.moveTo(end.x, end.y);
            path.bezierCurveTo(end.x - 70, 8 + i * 14, end.x - 10, 77 + i * 12, end.x + 10, 87 + i * 12);
            path.quadraticCurveTo(end.x + 60, 115 + i * 15, 20, 100 + i * 12);
            c.strokeStyle = skin + '88';
            c.lineWidth = 1.3;
            c.stroke(path);
        }
    }
    if (kind !== 'animal') {
        c.strokeStyle = wall + '99';
        c.lineWidth = plant ? 17 : 12;
        c.stroke(shell);
        c.strokeStyle = '#0b4142';
        c.lineWidth = plant ? 10 : 6;
        c.stroke(shell);
    }
    const shade = plant ? '#337d57' : archaeon ? '#784d8c' : kind === 'yeast' ? '#915c54' : '#257f87';
    paint(c, shell, light(c, 0, 0, 126, shade, '#0c353e'), wall, rim ? 6 : 2.6);
    c.save();
    c.clip(shell);
    const objects = [];
    const add = (xyz, feature, r, fn) => {
        const p = project(...xyz);
        const lit = feature === focus;
        objects.push({ p, draw() {
                c.save();
                c.translate(p.x, p.y);
                c.globalAlpha = lit ? 1 : (.56 + p.z * .0025);
                if (lit) {
                    const glow = c.createRadialGradient(0, 0, 0, 0, 0, r * 1.6);
                    glow.addColorStop(0, '#ffd48675');
                    glow.addColorStop(1, '#ffd48600');
                    c.fillStyle = glow;
                    c.fill(oval(0, 0, r * 1.6));
                }
                fn();
                c.restore();
                hit(p, r, feature);
            } });
    };
    if (plant || kind === 'yeast') {
        const p = project(28, -8, -14);
        paint(c, oval(p.x, p.y, plant ? 55 : 31, plant ? 63 : 35), light(c, p.x, p.y, 60, '#8ddcf288', '#16536f55'), '#8ceae19a', 1.6);
    }
    if (nucleus) {
        const n = plant ? [-57, 3, 16] : kind === 'yeast' ? [-33, 0, 18] : [-13, -5, 9];
        const size = plant ? 32 : kind === 'yeast' ? 37 : 48;
        add(n, 'dna', size, () => {
            paint(c, oval(0, 0, size), light(c, 0, 0, size, '#b87da4', '#653762'), focus === 'dna' ? '#ffe0a3' : '#f7bfd4', 3);
            c.setLineDash([1, 6]);
            c.strokeStyle = '#ffaaba';
            c.lineWidth = 2;
            c.stroke(oval(0, 0, size - 4));
            c.setLineDash([]);
            const chromatin = new Path2D();
            for (let i = 0; i <= 260; i++) {
                const t = i * tau / 260, p = project(.52 * size * Math.sin(3 * t), .47 * size * Math.sin(5 * t + .4), .48 * size * Math.cos(7 * t));
                chromatin.lineTo(p.x, p.y);
            }
            c.strokeStyle = '#ffda82';
            c.lineWidth = 1.9;
            c.stroke(chromatin);
            paint(c, oval(size * .25, -size * .31, size * .2), light(c, size * .25, -size * .31, size * .2, '#ffacc4', '#9e4265'), '#ffaec4', 1);
        });
        for (let i = 0; i < (plant ? 9 : 7); i++) {
            const angle = i * tau / (plant ? 9 : 7) + seed * .14;
            const green = plant && i % 3 !== 0;
            const p = [Math.cos(angle) * (plant ? 92 : 81), Math.sin(angle) * (plant ? 77 : 68), Math.sin(angle * 3 + seed) * 28];
            if (plant && p[0] < -58 && Math.abs(p[1]) < 40)
                continue;
            add(p, 'energy', 19, () => { energyBody(c, angle + 1.21 + camera.yaw * .38, green, focus === 'energy'); });
        }
    }
    else {
        add([0, 0, 0], 'dna', rod ? 72 : 66, () => {
            const coil = new Path2D();
            for (let i = 0; i <= 440; i++) {
                const t = tau * i / 440;
                const p = project((rod ? 64 : 32) * Math.cos(t) + 19 * Math.sin(t * 9), (rod ? 15 : 33) * Math.sin(t * 3) + 15 * Math.cos(8 * t), 24 * Math.sin(7 * t));
                coil.lineTo(p.x, p.y);
            }
            c.strokeStyle = '#542f48';
            c.lineWidth = 5;
            c.stroke(coil);
            c.strokeStyle = '#ffdb81';
            c.lineWidth = 2.6;
            c.stroke(coil);
        });
    }
    for (let i = 0; i < 44; i++) {
        const a = i * 2.39996 + seed, y = 1 - (i + .5) / 22;
        const radius = Math.sqrt(1 - y * y) * .88;
        const xyz = [(rx + (rod ? 44 : 0)) * Math.cos(a) * radius, ry * y * .89, rz * Math.sin(a) * radius];
        add(xyz, 'ribosomes', 5, () => {
            const size = focus === 'ribosomes' ? 4.3 : 2.6;
            paint(c, oval(0, 0, size), light(c, 0, 0, size, '#ffffd9', '#87dccc'), '#baffed', .65);
            paint(c, oval(1.3, -size, size * .63), focus === 'ribosomes' ? '#ffe89b' : '#99d5cd', '#28525a', .5);
        });
    }
    objects.sort((a, b) => a.p.z - b.p.z);
    for (const o of objects)
        o.draw();
    c.restore();
    c.strokeStyle = wall + 'b5';
    c.lineWidth = rim ? 3 : 1.5;
    c.setLineDash([1, 4]);
    c.stroke(shell);
    c.setLineDash([]);
    return hits.reverse();
}
