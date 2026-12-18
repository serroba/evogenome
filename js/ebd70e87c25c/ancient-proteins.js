import { AMINO, codonTable } from "./genetics.js";
import { asset, el, put } from "./ui.js";
// Both inputs are in transcript order and include a terminal stop slot.
// Keep every partly unread codon unknown, including the initiation site.
export function compareCoding(a, b) {
    if (a.length !== b.length || a.length % 3 !== 0 || a.length < 6)
        throw new Error('Unaligned coding sequences');
    const read = (dna) => {
        const chain = [];
        for (let i = 0; i < dna.length - 3; i += 3)
            chain.push(codonTable()[dna.slice(i, i + 3)] ?? 'X');
        return chain.join('');
    };
    const left = read(a), right = read(b), differences = [];
    let shared = 0;
    for (let i = 0; i < left.length; i++) {
        if (left[i] === 'X' || right[i] === 'X')
            continue;
        shared++;
        if (left[i] !== right[i])
            differences.push(i + 1);
    }
    return { left, right, differences, shared };
}
function viewer(data, trace, s) {
    const { left, right, differences, shared } = compareCoding(data.Altai, data.Denisova);
    const { side } = data;
    const panels = [left, right].map((seq, i) => {
        const canvas = el('canvas', {
            width: 640,
            height: 640,
            role: 'img',
            'aria-label': (i === 0 ? 'Altai Neandertal' : 'Denisova 3') + ' ' + s.protein,
        });
        const label = el('strong'), codon = el('small');
        const accent = i === 0 ? '#ffbe68' : '#c9a4ff';
        const panel = el('div', { style: '--accent:' + accent }, el('b', {}, i === 0 ? 'Neandertal' : 'Denisovan'), canvas, label, codon);
        return {
            canvas,
            label,
            codon,
            panel,
            accent,
            seq,
            dna: i === 0 ? data.Altai : data.Denisova,
            branch: i === 0 ? side.altai : side.denisova,
        };
    });
    const centre = [0, 0, 0];
    for (const [, x, y, z] of trace) {
        centre[0] += x / trace.length;
        centre[1] += y / trace.length;
        centre[2] += z / trace.length;
    }
    const radius = Math.max(...trace.map(([, x, y, z]) => Math.hypot(x - centre[0], y - centre[1], z - centre[2])));
    const local = [0, 0, 0];
    const group = [...side.backbone, ...side.altai, ...side.denisova];
    for (const p of group)
        for (const k of [0, 1, 2])
            local[k] += p[k] / group.length;
    const localScale = 260 / Math.max(...group.map(([x, y, z]) => Math.hypot(x - local[0], y - local[1], z - local[2])));
    let yaw = s.gene === 'MC1R' ? 1.56 : -0.28, pitch = s.gene === 'MC1R' ? -0.75 : -0.35, close = false, n = side.site;
    const angle = el('output');
    function draw() {
        angle.textContent = String(Math.round((yaw * 180) / Math.PI)) + '°';
        const origin = close ? local : centre, scale = close ? localScale : 306 / radius;
        const project = ([u, v, w]) => {
            const x = u - origin[0], y = v - origin[1], z = w - origin[2];
            const d = z * Math.cos(yaw) - x * Math.sin(yaw);
            return {
                x: 320 + scale * (x * Math.cos(yaw) + z * Math.sin(yaw)),
                y: 320 - scale * (y * Math.cos(pitch) - d * Math.sin(pitch)),
                z: d * Math.cos(pitch) + y * Math.sin(pitch),
            };
        };
        const points = close ? [] : trace.map(([num, x, y, z]) => ({ num, ...project([x, y, z]) }));
        const lines = points
            .flatMap((a, i) => {
            const b = points[i + 1];
            return b?.num === a.num + 1 ? [{ a, b }] : [];
        })
            .sort((u, v) => u.a.z - v.a.z);
        for (const { canvas, accent, seq, branch } of panels) {
            const ctx = canvas.getContext('2d');
            if (!ctx)
                continue;
            ctx.clearRect(0, 0, 640, 640);
            ctx.lineCap = 'round';
            if (close) {
                const atoms = [...side.backbone, ...branch].map(project);
                const parent = s.gene === 'MC1R' ? [-1, 0, 1, 2, 1, 4, 4, 5] : [-1, 0, 1, 2, 1, 4, 5, seq.charAt(n - 1) === 'L' ? 5 : 6];
                const paint = [];
                atoms.forEach((p, i) => {
                    const q = atoms[parent[i] ?? -1];
                    if (q)
                        paint.push({
                            z: Math.min(q.z, p.z) - 0.01,
                            run: () => {
                                ctx.beginPath();
                                ctx.moveTo(q.x, q.y);
                                ctx.lineTo(p.x, p.y);
                                ctx.lineWidth = 17;
                                ctx.strokeStyle = '#8ea49f';
                                ctx.stroke();
                            },
                        });
                    const sulfur = i === 6 && seq.charAt(n - 1) === 'M';
                    const colour = i === 0 ? '#6ba5ff' : i === 3 ? '#ff7671' : i < 4 ? '#b7c8c8' : sulfur ? '#ffe24b' : accent;
                    paint.push({
                        z: p.z,
                        run: () => {
                            const r = (sulfur ? 46 : 38) + p.z * 1.4;
                            const light = ctx.createRadialGradient(p.x - r * 0.32, p.y - r * 0.4, 1, p.x, p.y, r);
                            light.addColorStop(0, 'white');
                            light.addColorStop(0.34, colour);
                            light.addColorStop(1, '#263334');
                            ctx.fillStyle = light;
                            ctx.beginPath();
                            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
                            ctx.fill();
                            if (sulfur) {
                                ctx.fillStyle = '#201c00';
                                ctx.font = 'bold 32px sans-serif';
                                ctx.fillText('S', p.x - 10, p.y + 10);
                            }
                        },
                    });
                });
                for (const op of paint.sort((a, b) => a.z - b.z))
                    op.run();
                continue;
            }
            for (const { a, b } of lines) {
                const unknown = seq[a.num - 1] === 'X' || seq[b.num - 1] === 'X';
                const light = Math.round(50 + (30 * a.z) / radius);
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.lineWidth = scale * 1.8 + 3;
                ctx.strokeStyle = '#081b1d';
                ctx.stroke();
                ctx.lineWidth -= 3;
                ctx.strokeStyle = unknown ? '#526063' : Math.abs(a.num - n) < 4 ? accent : 'hsl(171 55% ' + String(light) + '%)';
                ctx.stroke();
            }
            const p = points.find((a) => a.num === n);
            if (p) {
                ctx.beginPath();
                ctx.arc(p.x, p.y, 24, 0, Math.PI * 2);
                ctx.fillStyle = accent;
                ctx.fill();
                ctx.lineWidth = 5;
                ctx.strokeStyle = 'white';
                ctx.stroke();
                ctx.fillStyle = '#102222';
                ctx.font = 'bold 32px sans-serif';
                ctx.fillText(seq.charAt(n - 1), p.x - 10, p.y + 11);
            }
        }
    }
    for (const { canvas } of panels) {
        let x = 0, y = 0;
        canvas.onpointerdown = (e) => {
            canvas.setPointerCapture(e.pointerId);
            x = e.clientX;
            y = e.clientY;
        };
        canvas.onpointermove = (e) => {
            if (!canvas.hasPointerCapture(e.pointerId))
                return;
            yaw += (e.clientX - x) * 0.015;
            pitch += (e.clientY - y) * 0.015;
            x = e.clientX;
            y = e.clientY;
            draw();
        };
    }
    const note = el('p', { 'aria-live': 'polite' }), status = el('small');
    const zoom = el('button', {
        type: 'button',
        onclick: () => {
            close = !close;
            update();
        },
    }, 'Zoom to site');
    const tabs = differences.map((pos) => el('button', {
        type: 'button',
        onclick: () => {
            n = pos;
            close = false;
            update();
        },
    }, left.charAt(pos - 1) + ' ' + String(pos) + ' ' + right.charAt(pos - 1)));
    function update() {
        const located = n === side.site;
        tabs.forEach((button, i) => {
            button.setAttribute('aria-pressed', String(n === differences[i]));
        });
        for (const { seq, dna, label, codon } of panels) {
            const aa = seq.charAt(n - 1);
            label.textContent = AMINO[aa]?.[1] ?? aa;
            codon.textContent = dna.slice(3 * n - 3, 3 * n) + ' → ' + aa + ' · ' + String(n);
        }
        zoom.disabled = !located;
        zoom.textContent = close ? 'Full view' : 'Zoom to site';
        status.textContent = close
            ? 'Illustrative side chains · drag either model'
            : located
                ? 'Linked rotation · drag either protein'
                : 'Sequence only · site outside the resolved structure';
        note.textContent = !located
            ? 'Both genomes have a readable codon here. The experimental structure lacks this position, so there is no reliable place for a marker.'
            : close
                ? (s.gene === 'MC1R'
                    ? 'Isoleucine has one extra carbon compared with valine. Look for the longer branch on the left.'
                    : 'Leucine branches into two arms. Methionine has a longer chain with a sulfur atom marked S.') +
                    ' These are possible arrangements, not measured ancient shapes.'
                : 'Both views use the same human backbone. Colour marks the substitution at ' +
                    String(n) +
                    '.' +
                    (shared < left.length ? ' Grey shows incomplete DNA.' : '') +
                    ' Zoom in to compare the side chains.';
        draw();
    }
    update();
    const rotate = (delta) => {
        yaw += delta;
        draw();
    };
    const rows = el('div', { class: 'ancient-seq' });
    const slider = el('input', {
        type: 'range',
        min: 1,
        max: left.length,
        value: n,
        'aria-label': 'Inspect amino acid alignment',
    });
    function align() {
        const pos = slider.valueAsNumber;
        put(rows, el('small', {}, 'Position ' + String(pos) + ' of ' + String(left.length)), panels.map(({ seq }, i) => el('div', {}, el('b', {}, i === 0 ? 'Altai' : 'Denisova 3'), Array.from({ length: 9 }, (_, j) => {
            const k = pos + j - 4;
            return el('span', { class: differences.includes(k) ? 'diff' : j === 4 ? 'middle' : '' }, seq.charAt(k - 1).replace('X', '?') || ' ');
        }))));
    }
    slider.oninput = align;
    align();
    tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => {
            slider.value = String(differences[i]);
            align();
        });
    });
    return el('section', { class: 'ancient-protein' }, el('div', { class: 'ancient-sites' }, tabs), el('div', { class: 'protein-stage' }, el('div', { class: 'ancient-pair' }, panels.map((p) => p.panel)), status, el('div', { class: 'orbit-tools' }, el('button', {
        type: 'button',
        'aria-label': 'Turn left',
        onclick: () => {
            rotate(-0.5);
        },
    }, '↶'), zoom, el('button', {
        type: 'button',
        'aria-label': 'Turn right',
        onclick: () => {
            rotate(0.5);
        },
    }, '↷'), angle)), note, el('strong', {}, String(differences.length) +
        (differences.length === 1 ? ' difference' : ' differences') +
        ' across ' +
        String(shared) +
        ' comparable positions'), rows, slider, el('p', { class: 'fine' }, 'Altai Neandertal and Denisova 3 · ' +
        data.transcript +
        ' · ' +
        (shared < left.length ? '? means an incomplete codon. ' : '') +
        'Human template ', el('a', { href: 'https://www.rcsb.org/structure/' + String(s.pdb) }, String(s.pdb)), '. ', el('a', { href: asset('proteins/sources.txt') }, 'Reconstruction methods')));
}
export function ancientProteins(s) {
    const slot = el('div', {}, 'Loading ancient sequences…');
    void Promise.all([
        fetch(asset('proteins/' + s.gene + '.json')).then(async (r) => (await r.json())),
        fetch(asset('proteins/' + String(s.pdb) + '.json')).then(async (r) => (await r.json())),
    ])
        .then(([data, trace]) => {
        put(slot, viewer(data, trace, s));
    })
        .catch(() => {
        put(slot, 'Ancient DNA or structure unavailable.');
    });
    return slot;
}
