// The stretch of DNA being read, as a 3D molecule that can be untwisted into the two rows of letters.
// The letters are real data. The shape is the textbook double helix, simplified to beads and rods.
import { el } from "./ui.js";
import { createStage, perspective } from "./gl.js";
// B-form DNA, in nanometres: 0.34 between pairs, 10.5 pairs per turn, 2 across.
const RISE = 0.34, TWIST = (2 * Math.PI) / 10.5, RADIUS = 1, GROOVE = (140 * Math.PI) / 180;
const PAIR = { A: 'T', T: 'A', C: 'G', G: 'C' };
const FOV = (30 * Math.PI) / 180, FLANK = 14;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function cssColour(name) {
    const h = getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace('#', '');
    const at = (i) => parseInt(h.slice(i, i + 2), 16) / 255;
    return [at(0), at(2), at(4)];
}
/** `opt.embedded`: no controls of its own; the owner sets the twist (used inside the chromosome zoom). */
export function mountHelix(host, opt = {}) {
    const embedded = opt.embedded === true;
    const canvas = el('canvas', { class: 'helix', tabindex: embedded ? '-1' : '0', role: 'img' });
    const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
    const untwist = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0, id: 'untwist' });
    let made = null;
    try {
        made = createStage(canvas);
    }
    catch (e) {
        console.warn(e);
    }
    if (!made) {
        host.append(el('p', { class: 'hint' }, 'The 3D view needs WebGL2, which this browser does not offer. The letters below are the same DNA, untwisted.'));
        return { set: () => undefined, untwist: () => undefined, destroy: () => undefined };
    }
    const stage = made;
    if (embedded)
        host.append(el('div', { class: 'helixwrap embedded' }, canvas, over));
    else
        host.append(el('div', { class: 'helixwrap' }, canvas, over), el('div', { class: 'readerbar' }, el('label', { for: 'untwist' }, 'Twisted, as in the cell'), untwist, el('span', {}, 'Untwisted, to read it')), el('p', { class: 'fine' }, 'A model, not a photograph. The letters are this gene\'s real sequence, and the proportions are those of real DNA '
            + '(10.5 pairs per turn, 2 millionths of a millimetre across), but every sugar and phosphate group is simplified to one bead. '
            + 'Drag to turn it. Untwist it and the rungs become the row of DNA letters below.'));
    const col = { A: cssColour('--A'), C: cssColour('--C'), G: cssColour('--G'), T: cssColour('--T') };
    const N = cssColour('--muted'), bone = cssColour('--ink');
    const colour = (b) => col[b] ?? N;
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const g2 = over.getContext('2d');
    let seq = '', from = 0, to = 0, muts = new Set();
    let spin = 0.6, yaw = 0.12, drag = null, raf = 0, last = 0, dirty = true;
    function frame(now) {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const t = +untwist.value;
        const moving = !calm && drag === null && t < 1 && !document.hidden;
        if (moving)
            spin += dt * 0.3;
        if (!moving && !dirty)
            return;
        if (!g2)
            return;
        dirty = false;
        const dpr = Math.min(2, devicePixelRatio > 0 ? devicePixelRatio : 1), w = canvas.clientWidth, h = canvas.clientHeight;
        if (w === 0 || to <= from)
            return;
        for (const c of [canvas, over])
            if (c.width !== Math.round(w * dpr)) {
                c.width = Math.round(w * dpr);
                c.height = Math.round(h * dpr);
            }
        const flat = smooth(0.55, 1, t); // 0 while it is a helix, 1 when it lies flat facing you
        const tw = TWIST * (1 - t), off = lerp(GROOVE, Math.PI, t);
        const rx = spin * (1 - flat), ry = yaw * (1 - flat);
        const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
        const mid = (from + to - 1) / 2;
        const place = (i, angle, r) => {
            const x = (i - mid) * RISE, y0 = r * Math.cos(angle), z0 = r * Math.sin(angle);
            const y = y0 * cx - z0 * sx, z = y0 * sx + z0 * cx; // roll about the helix axis
            return [x * cy + z * sy, y, -x * sy + z * cy]; // then turn a little towards you
        };
        const beads = [], rods = [], labels = [];
        const rungR = lerp(0.1, 0.135, flat), lo = Math.max(0, Math.floor(from) - FLANK), hi = Math.min(seq.length, Math.ceil(to) + FLANK);
        let pa = null, pb = null;
        for (let i = lo; i < hi; i++) {
            const base = seq.charAt(i), mate = PAIR[base] ?? 'N', a = (i - mid) * tw;
            const A = place(i, a, RADIUS), B = place(i, a + off, RADIUS);
            const between = (f) => [lerp(A[0], B[0], f), lerp(A[1], B[1], f), lerp(A[2], B[2], f)];
            const m1 = between(0.47), m2 = between(0.53);
            const r = muts.has(i) ? rungR * 1.5 : rungR;
            beads.push(...A, 0, 0, 0, 0.17, ...bone, ...B, 0, 0, 0, 0.17, ...bone);
            rods.push(...A, ...m1, r, ...colour(base), ...B, ...m2, r, ...colour(mate));
            if (pa && pb)
                rods.push(...pa, ...A, 0.085, ...bone, ...pb, ...B, 0.085, ...bone);
            pa = A;
            pb = B;
            if (flat > 0.3)
                labels.push([between(0.25), base, i], [between(0.75), mate, -1]);
        }
        // far enough back that the stretch being read fills the width
        const aspect = w / h, tan = Math.tan(FOV / 2);
        const dist = Math.max(((to - from) * RISE * (embedded ? 1 : 1.04)) / (2 * tan * aspect), (RADIUS * 2 + 0.7) / (2 * tan));
        stage.draw({ beads, rods, proj: perspective(FOV, aspect, 0.5, 200), dist, depth: RADIUS * 1.3 + Math.abs(sy) * (to - from) * RISE * 0.5, fog: [1, 1, 1] });
        // letters and codon marks, drawn flat on top once the ladder faces you
        g2.setTransform(dpr, 0, 0, dpr, 0, 0);
        g2.clearRect(0, 0, w, h);
        if (flat > 0.3) {
            const scale = (h / 2) / tan, px = ([x, y, z]) => [w / 2 + (x * scale) / (dist - z), h / 2 - (y * scale) / (dist - z)];
            const step = (RISE * scale) / dist;
            g2.globalAlpha = smooth(0.6, 1, flat);
            g2.font = `700 ${Math.min(15, step * 0.62)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
            g2.textAlign = 'center';
            g2.textBaseline = 'middle';
            g2.fillStyle = '#fff';
            if (step >= 11)
                for (const [p, ch] of labels) {
                    const [x, y] = px(p);
                    g2.fillText(ch, x, y + 0.5);
                }
            g2.strokeStyle = ink;
            g2.lineWidth = 1;
            g2.globalAlpha *= 0.35;
            g2.beginPath();
            for (let i = from; i <= to && !embedded; i += 3) { // a faint line between codons
                const [x, y1] = px([(i - 0.5 - mid) * RISE, RADIUS + 0.3, 0]), [, y2] = px([0, -RADIUS - 0.3, 0]);
                g2.moveTo(Math.round(x) + 0.5, y1);
                g2.lineTo(Math.round(x) + 0.5, y2);
            }
            g2.stroke();
            g2.globalAlpha = 1;
        }
    }
    canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
        if (!drag)
            return;
        spin += (e.clientY - drag[1]) * 0.012;
        yaw = Math.max(-0.4, Math.min(0.4, yaw + (e.clientX - drag[0]) * 0.006));
        drag = [e.clientX, e.clientY];
        dirty = true;
    });
    const drop = () => { drag = null; };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
    canvas.addEventListener('keydown', (e) => {
        const keys = { ArrowUp: [-0.2, 0], ArrowDown: [0.2, 0], ArrowLeft: [0, -0.1], ArrowRight: [0, 0.1] };
        const d = keys[e.key];
        if (!d)
            return;
        e.preventDefault();
        spin += d[0];
        yaw = Math.max(-0.4, Math.min(0.4, yaw + d[1]));
        dirty = true;
    });
    untwist.addEventListener('input', () => { dirty = true; });
    const onResize = () => { dirty = true; };
    window.addEventListener('resize', onResize);
    const start = new URLSearchParams(location.search).get('untwist'); // lets a link open the view already untwisted
    if (start !== null && start !== '' && !embedded)
        untwist.value = start;
    raf = requestAnimationFrame(frame);
    return {
        set(s, a, b, changed) {
            seq = s;
            from = a;
            to = b;
            muts = new Set(changed);
            dirty = true;
            canvas.setAttribute('aria-label', `A 3D model of the DNA double helix for letters ${a + 1} to ${b} of this gene's coding sequence: ${s.slice(a, b)}. Arrow keys turn it.`);
        },
        untwist(v) { untwist.value = String(v); dirty = true; },
        destroy() { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); stage.lose(); },
    };
}
