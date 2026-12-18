// Orthographic projection. Texture sampling and evidence markers use inverse transforms.
import { asset, el, put, fmt } from "./ui.js";
const cave = [84.7, 51.4];
const ink = { human: '#78ffe2', neandertal: '#ffc063', denisovan: '#deb4ff' };
const labels = { human: 'Homo sapiens', neandertal: 'Neandertals', denisovan: 'Denisovans' };
const steps = [
    { age: 160000, title: 'High on the Tibetan Plateau', text: 'A jaw from Xiahe places Denisovans here at least this early. We do not know which path they took to reach the plateau.', url: 'https://www.nature.com/articles/s41586-019-1139-x' },
    { age: 90000, title: 'Two lineages meet in Siberia', text: 'At Denisova Cave, Denny’s DNA connects both groups. A shared site tells us they met, but cannot trace their journeys.', url: 'https://pubmed.ncbi.nlm.nih.gov/30135579/' },
    { age: 60000, title: 'Separate journeys east', text: 'Stone tools suggest a Neandertal movement from Europe towards the Altai. Around this time, ancestors of many living people dispersed from Africa into southwest Asia.', url: 'https://www.nature.com/articles/s41467-024-46161-7' },
    { age: 45000, title: 'Across Eurasia', text: 'By this time Homo sapiens had reached both Europe and western Siberia. The lines show possible connections between regions. Earlier finds remain on the globe.', url: 'https://www.nature.com/articles/nature13810' },
];
const rad = Math.PI / 180;
function globe(label, overlay) {
    const canvas = el('canvas', { width: 600, height: 600, tabindex: 0, role: 'img', 'aria-label': label + '. Drag or use arrow keys to rotate.' });
    const ctx = canvas.getContext('2d');
    const image = new Image();
    let texture;
    let lon = 63, lat = 30, frame = 0, xStart = 0, yStart = 0;
    function draw() {
        if (!ctx || !texture)
            return;
        const c = ctx, out = c.createImageData(600, 600), sin = Math.sin(lat * rad), cos = Math.cos(lat * rad);
        for (let j = 0; j < 600; j++) {
            const y = (300 - j) / 292;
            for (let i = 0; i < 600; i++) {
                const x = (i - 300) / 292, z2 = 1 - x * x - y * y;
                if (z2 < 0)
                    continue;
                const z = Math.sqrt(z2);
                const u = (Math.atan2(x, z * cos - y * sin) / rad + lon + 540) % 360;
                const v = 90 - Math.asin(Math.min(1, Math.max(-1, y * cos + z * sin))) / rad;
                const t = 4 * (Math.min(719, Math.floor(v * 4)) * 1440 + Math.floor(u * 4));
                const k = 4 * (j * 600 + i);
                const light = 0.55 + 0.54 * z + 0.24 * y - 0.2 * x;
                const grid = u % 15 < 0.23 || v % 15 < 0.23 ? 15 : 0;
                const haze = 80 * (1 - z) ** 4 + grid;
                for (let ch = 0; ch < 3; ch++)
                    out.data[k + ch] = (texture[t + ch] ?? 0) * light + haze;
                out.data[k + 3] = 255;
            }
        }
        c.putImageData(out, 0, 0);
        function project([lng, phi]) {
            const d = (lng - lon) * rad, h = phi * rad, p = Math.cos(h) * Math.cos(d);
            return p * cos + Math.sin(h) * sin < 0 ? null : [300 + 292 * Math.cos(h) * Math.sin(d), 300 - 292 * (Math.sin(h) * cos - p * sin)];
        }
        overlay(c, project);
    }
    function refresh() {
        if (frame === 0)
            frame = requestAnimationFrame(() => { frame = 0; draw(); });
    }
    image.onload = () => {
        const surface = el('canvas', { width: 1440, height: 720 }).getContext('2d');
        if (!surface)
            return;
        surface.drawImage(image, 0, 0);
        texture = surface.getImageData(0, 0, 1440, 720).data;
        refresh();
    };
    image.onerror = () => { canvas.replaceWith(el('p', {}, 'The coastline map could not load.')); };
    image.src = asset('earth.svg');
    function turn(dx, dy) {
        lon = (lon + dx + 360) % 360;
        lat = Math.max(-85, Math.min(85, lat + dy));
        refresh();
    }
    canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); xStart = e.clientX; yStart = e.clientY; };
    canvas.onpointermove = e => { if (canvas.hasPointerCapture(e.pointerId)) {
        turn((xStart - e.clientX) * 0.45, (e.clientY - yStart) * 0.45);
        xStart = e.clientX;
        yStart = e.clientY;
    } };
    canvas.onkeydown = e => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key))
            return;
        e.preventDefault();
        turn(e.key === 'ArrowLeft' ? -10 : e.key === 'ArrowRight' ? 10 : 0, e.key === 'ArrowUp' ? 10 : e.key === 'ArrowDown' ? -10 : 0);
    };
    return { canvas, refresh, recenter: () => { lon = 63; lat = 30; refresh(); } };
}
/** Project a keyboard-accessible button at the same site as the Altai marker. */
export function caveGlobe(pin) {
    pin.hidden = true;
    return globe('Denisova Cave in Siberia', (_, project) => {
        const p = project(cave);
        pin.hidden = !p;
        if (!p)
            return;
        pin.style.left = String(p[0] / 6) + '%';
        pin.style.top = String(p[1] / 6) + '%';
        pin.dataset['edge'] = p[0] < 195 ? 'left' : p[0] > 405 ? 'right' : 'center';
        pin.dataset['low'] = String(p[1] > 430);
    });
}
export function migrations(a, b, q, save) {
    const caption = el('div', { class: 'atlas-caption', 'aria-live': 'polite' });
    const year = el('strong');
    const rail = el('input', { type: 'range', min: 0, max: steps.length - 1, step: 1, 'aria-label': 'Migration period' });
    const initial = steps.findIndex(s => String(s.age) === q.get('era'));
    let index = initial < 0 ? 3 : initial;
    const show = (id) => id === a || id === b;
    const { canvas, refresh, recenter } = globe('Migration globe', (c, project) => {
        function dot(point, id, label, dx = 0, dy = -18) {
            const p = project(point);
            if (!p)
                return;
            c.fillStyle = show(id) ? ink[id] : '#dde4e2';
            c.strokeStyle = '#102f2b';
            c.lineWidth = 4;
            c.beginPath();
            c.arc(p[0], p[1], 8, 0, 2 * Math.PI);
            c.stroke();
            c.fill();
            c.font = 'bold 22px system-ui';
            c.textAlign = 'center';
            c.lineJoin = 'round';
            const x = Math.max(70, Math.min(530, p[0] + dx)), y = Math.max(24, Math.min(588, p[1] + dy));
            c.strokeText(label, x, y);
            c.fillText(label, x, y);
        }
        function route(id, points) {
            if (!show(id))
                return;
            c.strokeStyle = ink[id];
            c.lineWidth = 5;
            c.setLineDash([9, 6]);
            c.beginPath();
            let last = null;
            for (const [n, end] of points.entries()) {
                const start = points[n - 1];
                if (!start)
                    continue;
                for (let j = 0; j <= 30; j++) {
                    const t = j / 30;
                    const p = project([start[0] * (1 - t) + end[0] * t, start[1] * (1 - t) + end[1] * t]);
                    if (p) {
                        if (last)
                            c.lineTo(...p);
                        else
                            c.moveTo(...p);
                    }
                    last = p;
                }
            }
            c.stroke();
            c.setLineDash([]);
            const tip = points.at(-1), prior = points.at(-2);
            if (tip && prior) {
                const p = project(tip), prev = project(prior);
                if (p && prev) {
                    c.save();
                    c.translate(...p);
                    c.rotate(Math.atan2(p[1] - prev[1], p[0] - prev[0]));
                    c.fillStyle = ink[id];
                    c.beginPath();
                    c.moveTo(8, 0);
                    c.lineTo(-12, 9);
                    c.lineTo(-12, -9);
                    c.fill();
                    c.restore();
                }
            }
        }
        if (index >= 2) {
            route('human', [[32, 9], [32, 29], [37, 33], [51, 29]]);
            route('neandertal', [[18, 47], [40, 49], [65, 52], [84, 51]]);
        }
        if (index >= 3) {
            route('human', [[51, 29], [42, 37], [27, 41], [11, 51]]);
            route('human', [[51, 29], [63, 38], [72, 57]]);
        }
        dot([102.6, 35.5], 'denisovan', 'Xiahe', 20, 33);
        if (index >= 1)
            dot(cave, show('denisovan') ? 'denisovan' : 'neandertal', 'Altai', 29);
        if (index >= 2)
            dot([32, 9], 'human', 'Africa', -10, 34);
        if (index >= 3) {
            dot([11, 51], 'human', 'Ranis', -14);
            dot([72, 57], 'human', 'Siberia', -21, -23);
        }
    });
    function select(i) {
        const s = steps[i];
        if (!s)
            return;
        index = i;
        rail.value = String(i);
        year.textContent = fmt(s.age) + ' years ago';
        rail.setAttribute('aria-valuetext', year.textContent);
        put(caption, el('h2', {}, s.title), el('p', {}, s.text), el('a', { href: s.url }, 'Study ↗'), s.age === 90000 ? el('a', { href: '#/denny' }, 'Explore Denny’s cave →') : null, i >= 2 ? el('a', { href: 'https://www.pnas.org/content/117/6/2879' }, 'Altai evidence ↗') : null);
        q.set('era', String(s.age));
        save();
        refresh();
    }
    rail.oninput = () => { select(rail.valueAsNumber); };
    select(index);
    return el('div', { class: 'atlas-panel' }, el('div', { class: 'atlas-night globe' }, el('div', { class: 'orbit-tools' }, year, el('button', { type: 'button', onclick: recenter }, 'Recenter')), canvas, el('div', { class: 'globe-key' }, [a, b].map(id => el('span', { style: 'color:' + ink[id] }, '● ' + labels[id]))), rail, el('div', { class: 'atlas-scale' }, '160,000 years ago', el('span', {}, '45,000 years ago'))), caption, el('p', { class: 'fine' }, 'Drag to rotate. Dots mark places, pale dots give context. Dashed arrows suggest broad movements for the selected groups. Denisovan routes remain uncertain. Dates are approximate. Modern coastlines from Natural Earth.'));
}
