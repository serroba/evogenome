// Explore a cell freely: click any part of it, or pick one from the list, and the view flies there.
// Close up, the part in the middle gains detail: a mitochondrion's folds and DNA, the ribosomes on the rough ER,
// the pores in the nucleus, the nine triplets of a centriole, the two layers of fat in the cell's skin.
// Shapes are simplified models and sizes are typical textbook values; there are far fewer of each part than in a real cell.
// Hand-written teaching text: NOT yet reviewed by a teacher or a biologist.
import { el, put, hex } from "./ui.js?v=2b8e2b06df56";
import { createStage, perspective } from "./gl.js?v=2b8e2b06df56";
import { CELL, NUCLEUS, FOCUS, buildModel, css, add, sub, mul, mix, cross, dot, len, unit, lerp, smooth, rng, nth, widthText, times } from "./journey.js?v=2b8e2b06df56";
import { buildDetail } from "./mito.js?v=2b8e2b06df56";
export const KINDS = ['nucleus', 'nucleolus', 'rer', 'ser', 'golgi', 'mito', 'lyso', 'perox', 'vesicle', 'centrosome', 'ribosome', 'membrane'];
const PARTS = {
    nucleus: { name: 'The nucleus', short: 'Nucleus', fit: 2.7, detail: 14000, many: 'One in each cell.',
        what: 'A bag with a double skin that holds the cell\'s DNA: in your cells, 46 long threads called chromosomes.',
        does: 'It keeps the DNA safe and controls which genes are read. Copies of genes leave through thousands of pores in its skin: the small rings you see close up.',
        size: 'About 6 to 10 thousandths of a mm across. Each pore is about 120 millionths of a mm across.',
        deeper: ['#/cell?stop=2', 'Follow the DNA inside, down to its letters'] },
    nucleolus: { name: 'The nucleolus', short: 'Nucleolus', fit: 3, detail: 0, many: 'One here; a cell can have a few.',
        what: 'A dense patch inside the nucleus. It has no skin of its own: it gathers around the genes it works on.',
        does: 'It builds the two halves of ribosomes, the cell\'s protein-making machines. The halves leave the nucleus through its pores, one by one, and only join up outside.',
        size: 'About 1 to 2 thousandths of a mm across.' },
    rer: { name: 'Rough ER', short: 'Rough ER', fit: 2.4, detail: 4500,
        many: 'Drawn as a few patches of stacked sheets. In a real cell it is one connected network, joined to the skin of the nucleus.',
        what: 'Stacks of flat sacs around the nucleus. Its full name is the rough endoplasmic reticulum: rough because ribosomes stud its surface.',
        does: 'The ribosomes on it make proteins that will leave the cell or sit in its skins. Each new protein is threaded into a sac as it is made, and folds there.',
        size: 'Each sac is about 50 millionths of a mm thick; each ribosome on it about 25.' },
    ser: { name: 'Smooth ER', short: 'Smooth ER', fit: 2.4, detail: 0, many: 'Three tangles here; in life it is joined to the rough ER.',
        what: 'A net of narrow tubes with no ribosomes on them.',
        does: 'It makes fats, including the ones the cell\'s skins are built from, and it stores calcium, which the cell uses as a signal.',
        size: 'The tubes are about 50 millionths of a mm wide.' },
    golgi: { name: 'The Golgi apparatus', short: 'Golgi', fit: 2.6, detail: 0, many: 'Two stacks here, close to the nucleus.',
        what: 'A stack of curved, flat sacs, named after Camillo Golgi, who first described it in 1898.',
        does: 'It finishes proteins made on the rough ER, adds labels to them, and sends them on in small bubbles, called vesicles, to where they are needed.',
        size: 'A stack is about 1 thousandth of a mm across.' },
    mito: { name: 'A mitochondrion', short: 'Mitochondrion', fit: 2.7, detail: 11000, many: '160 in this model; a real cell has hundreds, some kinds of cell thousands.',
        what: 'A power station: a capsule with two skins. The inner skin is folded into shelves called cristae.',
        does: 'It turns the energy in food into a form the cell can use. It keeps a small ring of DNA of its own, in the dark clumps between the shelves.',
        size: 'About half a thousandth of a mm wide and 1 to 4 thousandths long.',
        deeper: ['#/cell?path=mito&stop=2', 'Follow the side path into a power station\'s DNA'] },
    lyso: { name: 'A lysosome', short: 'Lysosome', fit: 3, detail: 2200, many: '30 here; a cell has hundreds.',
        what: 'A small bag of digesting enzymes. Inside, it is far more acid than the rest of the cell.',
        does: 'It breaks down worn-out parts of the cell and things the cell has taken in, so that the pieces can be used again.',
        size: 'About 0.1 to 1 thousandth of a mm across.' },
    perox: { name: 'A peroxisome', short: 'Peroxisome', fit: 3, detail: 1800, many: '25 here; a cell has hundreds.',
        what: 'A small bag of enzymes with a single skin.',
        does: 'It breaks down some kinds of fat, and it gets rid of hydrogen peroxide, a harmful by-product, by turning it into water and oxygen.',
        size: 'About 0.1 to 1 thousandth of a mm across.' },
    vesicle: { name: 'A vesicle', short: 'Vesicle', fit: 3.5, detail: 500, many: 'A few hundred here, many of them near the Golgi.',
        what: 'A tiny bubble of skin with cargo inside.',
        does: 'It carries proteins and fats between the rough ER, the Golgi and the cell\'s outer skin. Motor proteins drag vesicles along the microtubules, like trucks along roads.',
        size: 'About 50 to 100 millionths of a mm across.' },
    centrosome: { name: 'The centrosome', short: 'Centrosome', fit: 2.2, detail: 1600, many: 'One in each cell, beside the nucleus.',
        what: 'Two short barrels at right angles, called centrioles, in a cloud of protein. Each barrel is nine groups of three tubes, and close up each tube is made of 13 strands.',
        does: 'It grows the microtubules: the long, thin rods that run out across the cell, hold its shape and carry cargo. When the cell divides, it is copied, and the two copies help pull the chromosomes apart.',
        size: 'Each barrel is about 250 millionths of a mm wide and 500 long; a microtubule is 25 millionths of a mm wide.' },
    ribosome: { name: 'A ribosome', short: 'Ribosome', fit: 8, w: 110, detail: 400, whole: true, many: '2,500 floating free here; a real cell has millions.',
        what: 'The machine that makes proteins: a large part and a small part, both built of RNA and protein.',
        does: 'It moves along a copy of a gene, the thin dark thread, reads it three letters at a time and joins building blocks into a chain, which folds into a protein.',
        size: 'About 25 to 30 millionths of a mm across.',
        deeper: ['#/cell?stop=9', 'Watch a gene being read, in the guided zoom'] },
    membrane: { name: 'The cell membrane', short: 'Membrane', fit: 1, w: 46, detail: 320, many: 'One skin wraps the whole cell.',
        what: 'The cell\'s outer skin: two layers of fat molecules, tail to tail, with proteins floating in them.',
        does: 'Each fat molecule has a head that mixes with water and two tails that avoid it, so in water they line up in two layers with the tails inside. The skin keeps the inside in, and the proteins in it decide what gets through.',
        size: 'About 5 millionths of a mm thick: roughly a ten-thousandth of the width of this cell.' },
};
const COL = { rer: '#5f8fb0', ser: '#86b3a3', golgi: '#d27d5a', lyso: '#b5485d', perox: '#7aa35a', vesicle: '#d6a77a', centriole: '#3d6f8f',
    pcm: '#c3d0da', tube: '#9fb6c8', ribo: '#4a5f9e', riboSmall: '#8ea2d6', nucleolus: '#5b2a6c', fibrillar: '#9b6aab', pore: '#4f1f5f',
    head: '#6f8f86', tail: '#e0d49a', protein: '#c27ba0' };
const NUCLEOLUS = [-1300, 900, -500];
const W_MAX = 130000, W_MIN = 5.6, FOV = (30 * Math.PI) / 180;
const bead = (o, p, r, c) => { o.beads.push(p[0], p[1], p[2], 0, 0, 0, r, c[0], c[1], c[2]); };
const rod = (o, a, b, r, c) => { o.rods.push(a[0], a[1], a[2], b[0], b[1], b[2], r, c[0], c[1], c[2]); };
/** n points spread evenly over a sphere of radius 1. */
const fib = (n, f) => {
    for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996;
        f([q * Math.cos(a), y, q * Math.sin(a)]);
    }
};
/** Two directions at right angles to u and to each other. */
const across = (u) => { const v = unit(cross(u, Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); return [v, cross(u, v)]; };
const dots = (o, c, r, dotR, colour) => {
    fib(Math.max(12, Math.round((4 * Math.PI * r * r) / (dotR * 2.6) ** 2)), (d) => { bead(o, add(c, mul(d, r)), dotR, colour); });
};
const f32 = (a) => new Float32Array(a);
const scaleBy = (a, b) => [a[0] * (b[0] ?? 1), a[1] * (b[1] ?? 1), a[2] * (b[2] ?? 1)];
/** The two centrioles of the centrosome: one looks straight at you when the view arrives, the other lies across it. */
const centrioles = (t) => {
    const a = t.dir ?? [0, 0, 1], b = [1, 0, 0];
    return [[t.c, a], [add(t.c, mul(unit(cross(a, b)), 330)), b]];
};
/** The 27 tubes of one centriole: nine triplets round a barrel, each leaning out from the inner tube to the outer one. */
const triplets = (c, axis) => {
    const [v, w] = across(axis), out = [];
    for (let k = 0; k < 9; k++) {
        const a = (k / 9) * 2 * Math.PI, radial = add(mul(v, Math.cos(a)), mul(w, Math.sin(a))), tangent = add(mul(v, -Math.sin(a)), mul(w, Math.cos(a)));
        const lean = unit(add(mul(tangent, 0.77), mul(radial, 0.64)));
        for (const s of [-1, 0, 1])
            out.push(add(add(c, mul(radial, 100)), mul(lean, s * 21)));
    }
    return out;
};
/** The whole cell, built once: plain shapes for every part, and a list of the parts so they can be found and visited. */
export function buildCell(col) {
    const rnd = rng(31), ball = () => unit([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]);
    const bags = Object.fromEntries(KINDS.map((k) => [k, { beads: [], rods: [] }]));
    const things = [], count = Object.fromEntries(KINDS.map((k) => [k, 0]));
    const thing = (kind, c, r, draw, extra = {}) => {
        const o = bags[kind], b0 = o.beads.length / 10, r0 = o.rods.length / 10;
        draw(o);
        const t = { kind, n: count[kind]++, c, r, beads: [b0, o.beads.length / 10], rods: [r0, o.rods.length / 10], ...extra };
        things.push(t);
        return t;
    };
    const taken = [{ c: [0, 0, 0], r: NUCLEUS + 1350 }]; // the nucleus and the sheets of rough ER round it
    const inside = (p, r, room = 0.9) => {
        const q = sub(p, CELL.c);
        return (q[0] / (CELL.r[0] - r)) ** 2 + (q[1] / (CELL.r[1] - r)) ** 2 + (q[2] / (CELL.r[2] - r)) ** 2 < room * room;
    };
    const clear = (c, r) => inside(c, r) && taken.every((t) => len(sub(c, t.c)) > r + t.r + 80);
    const anywhere = () => add(CELL.c, scaleBy(mul(ball(), Math.cbrt(rnd())), CELL.r));
    const spot = (r, near = anywhere, keep = true) => {
        for (let k = 0; k < 300; k++) {
            const c = near();
            if (clear(c, r)) {
                if (keep)
                    taken.push({ c, r });
                return c;
            }
        }
        return null;
    };
    // the nucleus (drawn from the shared model) and the nucleolus inside it
    thing('nucleus', [0, 0, 0], NUCLEUS, () => undefined);
    thing('nucleolus', NUCLEOLUS, 1000, (o) => {
        for (let i = 0; i < 460; i++)
            bead(o, add(NUCLEOLUS, mul(ball(), Math.cbrt(rnd()) * 860)), 120, hex(COL.nucleolus));
        for (let i = 0; i < 6; i++)
            bead(o, add(NUCLEOLUS, mul(ball(), 420)), 170, hex(COL.fibrillar));
    });
    // rough ER: patches of three stacked sheets wrapped round the nucleus, each split into tiles you can visit
    for (const d0 of [[1, 0.2, 0.1], [-0.8, 0.5, 0.3], [0.1, -1, -0.3], [-0.3, -0.4, -1], [0.2, 0.9, -0.4], [-0.6, -0.5, 0.7]]) {
        const d = unit(d0), [v, w] = across(d);
        const tiles = [d, ...[0, 1, 2, 3, 4, 5].map((j) => unit(add(mul(d, Math.cos(0.3)), mul(add(mul(v, Math.cos(j * 1.047)), mul(w, Math.sin(j * 1.047))), Math.sin(0.3)))))];
        const per = tiles.map(() => []);
        for (const R of [4450, 4750, 5050])
            fib(Math.round((4 * Math.PI * R * R) / 110 ** 2), (p) => {
                if (dot(p, d) < Math.cos(0.5))
                    return;
                let best = 0;
                tiles.forEach((t, i) => { if (dot(p, t) > dot(p, nth(tiles, best)))
                    best = i; });
                nth(per, best).push(mul(p, R));
            });
        tiles.forEach((t, i) => { thing('rer', mul(t, 4750), 1000, (o) => { for (const p of nth(per, i))
            bead(o, p, 42, hex(COL.rer)); }, { dir: t }); });
    }
    // the centrosome beside the nucleus, and the microtubules it grows
    const cs = mul(unit([0.6, -0.7, 0.4]), 6600);
    taken.push({ c: cs, r: 650 });
    const csThing = thing('centrosome', cs, 520, (o) => {
        for (const [c, a] of centrioles({ kind: 'centrosome', n: 0, c: cs, r: 0, dir: [0, Math.sin(0.45), Math.cos(0.45)], beads: [0, 0], rods: [0, 0] }))
            for (const p of triplets(c, a))
                rod(o, sub(p, mul(a, 225)), add(p, mul(a, 225)), 12, hex(COL.centriole));
        for (let i = 0; i < 150; i++)
            bead(o, add(cs, mul(ball(), 230 + rnd() * 200)), 20, hex(COL.pcm));
    }, { dir: [0, Math.sin(0.45), Math.cos(0.45)] });
    const tubes = { beads: [], rods: [] };
    for (let k = 0; k < 46; k++) {
        let p = add(csThing.c, mul(ball(), 320)), d = unit(sub(p, csThing.c));
        for (let s = 0; s < 22; s++) {
            d = unit(add(mul(d, 0.9), mul(ball(), 0.18)));
            let q = add(p, mul(d, 1400));
            if (len(q) < NUCLEUS + 1500) {
                q = mul(unit(q), NUCLEUS + 1500);
                d = unit(sub(q, p));
            } // the tubes bend round the nucleus
            if (!inside(q, 0, 0.97))
                break;
            rod(tubes, p, q, 12.5, hex(COL.tube));
            bead(tubes, q, 12.5, hex(COL.tube));
            p = q;
        }
    }
    // two Golgi stacks, a little further out, facing the nucleus
    for (let g = 0; g < 2; g++) {
        const c = spot(850, () => mul(unit([g === 0 ? -0.9 : 0.5, g === 0 ? -0.5 : 0.8, rnd() - 0.5]), 7000 + rnd() * 600));
        if (!c)
            continue;
        const a = unit(c), [v, w] = across(a);
        thing('golgi', c, 800, (o) => {
            for (let k = 0; k < 6; k++) {
                const R = 560 - Math.abs(k - 2.5) * 50, m = add(c, mul(a, (k - 2.5) * 58));
                rod(o, sub(m, mul(a, 9)), add(m, mul(a, 9)), R, hex(COL.golgi));
                for (let j = 0; j < 22; j++) {
                    const t = (j / 22) * 2 * Math.PI;
                    bead(o, add(add(m, mul(a, 55)), add(mul(v, Math.cos(t) * R), mul(w, Math.sin(t) * R))), 26, hex(COL.golgi));
                }
            }
        });
        for (let i = 0; i < 26; i++) { // vesicles budding off it
            const r = 35 + rnd() * 20, p = spot(r, () => add(c, mul(ball(), 700 + rnd() * 500)));
            if (p)
                thing('vesicle', p, r, (o) => { bead(o, p, r, hex(COL.vesicle)); });
        }
    }
    // mitochondria: the side path's own one first, then the rest wherever there is room
    const capsule = (cap) => {
        const b = cap.half + cap.r;
        thing('mito', cap.c, b, (o) => {
            const a = sub(cap.c, mul(cap.axis, cap.half)), z = add(cap.c, mul(cap.axis, cap.half));
            rod(o, a, z, cap.r, col.mito);
            bead(o, a, cap.r, col.mito);
            bead(o, z, cap.r, col.mito);
        }, { cap });
    };
    taken.push({ c: FOCUS.c, r: FOCUS.half + FOCUS.r });
    capsule(FOCUS);
    for (let n = 1; n < 160; n++) {
        const half = 500 + rnd() * 700, r = 300 + rnd() * 160, c = spot(half + r);
        if (c)
            capsule({ c, axis: ball(), half, r });
    }
    // smooth ER: three tangles of narrow tubes
    for (let k = 0; k < 3; k++) {
        const c = spot(1500);
        if (!c)
            continue;
        thing('ser', c, 1500, (o) => {
            for (let j = 0; j < 22; j++) {
                let p = add(c, mul(ball(), rnd() * 1100)), d = ball();
                for (let s = 0; s < 9; s++) {
                    d = unit(add(mul(d, 0.7), mul(ball(), 0.5)));
                    let q = add(p, mul(d, 170));
                    if (len(sub(q, c)) > 1350)
                        q = add(c, mul(unit(sub(q, c)), 1350));
                    rod(o, p, q, 28, hex(COL.ser));
                    bead(o, q, 28, hex(COL.ser));
                    p = q;
                }
            }
        });
    }
    // lysosomes, peroxisomes and vesicles, scattered
    for (let i = 0; i < 30; i++) {
        const r = 180 + rnd() * 200, c = spot(r);
        if (c)
            thing('lyso', c, r, (o) => { bead(o, c, r, hex(COL.lyso)); });
    }
    for (let i = 0; i < 25; i++) {
        const r = 140 + rnd() * 140, c = spot(r);
        if (c)
            thing('perox', c, r, (o) => { bead(o, c, r, hex(COL.perox)); });
    }
    for (let i = 0; i < 200; i++) {
        const r = 35 + rnd() * 25, c = spot(r);
        if (c)
            thing('vesicle', c, r, (o) => { bead(o, c, r, hex(COL.vesicle)); });
    }
    // free ribosomes: tiny, so they only need to stay out of the larger parts, not out of each other's way
    for (let i = 0; i < 2500; i++) {
        const c = spot(14, anywhere, false);
        if (c)
            thing('ribosome', c, 14, (o) => { bead(o, c, 12, hex(COL.ribo)); });
    }
    // the cell's skin: dots, as on the guided path, and spots on it that can be visited
    fib(2600, (d) => { bead(bags.membrane, add(CELL.c, scaleBy(d, CELL.r)), 300, col.skin); });
    fib(240, (d) => {
        const p = add(CELL.c, scaleBy(d, CELL.r));
        things.push({ kind: 'membrane', n: count.membrane++, c: p, r: 1500, dir: unit([d[0] / CELL.r[0], d[1] / CELL.r[1], d[2] / CELL.r[2]]), beads: [0, 0], rods: [0, 0] });
    });
    const groups = Object.fromEntries(KINDS.map((k) => [k, { beads: f32(bags[k].beads), rods: f32(bags[k].rods) }]));
    return { groups, things, tubes: { beads: f32(tubes.beads), rods: f32(tubes.rods) } };
}
const join = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
/** A close-up of one part, built the first time it is needed. Parts with no close-up give empty lists. */
export function buildDetailOf(t, col) {
    const o = { beads: [], rods: [] }, rnd = rng(1000 + t.n * 7 + KINDS.indexOf(t.kind) * 100003);
    const ball = () => unit([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]), within = (r) => mul(ball(), Math.cbrt(rnd()) * r);
    switch (t.kind) {
        case 'mito': {
            const d = buildDetail(col, t.cap ?? FOCUS, 100 + t.n);
            return { beads: join(d.outer, d.inner), rods: join(d.cristae, d.dna) };
        }
        case 'nucleus': // the pores: rings of eight in the skin
            fib(700, (d) => {
                const [v, w] = across(d), m = mul(d, NUCLEUS + 10);
                for (let k = 0; k < 8; k++) {
                    const a = (k / 8) * 2 * Math.PI;
                    bead(o, add(m, add(mul(v, Math.cos(a) * 48), mul(w, Math.sin(a) * 48))), 16, hex(COL.pore));
                }
                bead(o, m, 13, hex(COL.pore));
            });
            break;
        case 'rer': { // ribosomes on the outside faces of each sheet: the large half against the sheet, the small half on top
            const dir = t.dir ?? unit(t.c);
            for (const R of [4450, 4750, 5050])
                for (const side of [1, -1]) {
                    const Rf = R + side * 22;
                    fib(Math.round((4 * Math.PI * Rf * Rf) / 75 ** 2), (p) => {
                        if (dot(p, dir) < Math.cos(0.19))
                            return;
                        const n = mul(p, side), at = add(mul(p, Rf), mul(n, (rnd() - 0.5) * 6));
                        bead(o, add(at, mul(n, 13)), 12, hex(COL.ribo));
                        bead(o, add(at, mul(n, 29)), 9, hex(COL.riboSmall));
                    });
                }
            break;
        }
        case 'lyso':
            dots(o, t.c, t.r, 7, mix(hex(COL.lyso), [1, 1, 1], 0.25));
            for (let i = 0; i < 150; i++)
                bead(o, add(t.c, within(t.r - 40)), 8 + rnd() * 9, mix(hex(COL.lyso), [0.4, 0.1, 0.15], rnd() * 0.5));
            for (let i = 0; i < 10; i++) {
                const a = add(t.c, within(t.r - 80));
                rod(o, a, add(a, mul(ball(), 60)), 4, hex('#7a5a4a'));
            }
            break;
        case 'perox':
            dots(o, t.c, t.r, 7, mix(hex(COL.perox), [1, 1, 1], 0.2));
            for (let i = 0; i < 220; i++)
                bead(o, add(t.c, within(t.r - 25)), 6, mix(hex(COL.perox), [0.15, 0.3, 0.1], rnd() * 0.5));
            break;
        case 'vesicle':
            dots(o, t.c, t.r, 2.6, hex(COL.vesicle));
            for (let i = 0; i < 12; i++)
                bead(o, add(t.c, within(t.r - 10)), 4, hex('#a87b52'));
            break;
        case 'centrosome': // each tube as its 13 strands (the two outer tubes of a triplet share a wall, so they have 10)
            for (const [c, a] of centrioles(t))
                triplets(c, a).forEach((p, k) => {
                    const [v, w] = across(a), n = k % 3 === 0 ? 13 : 10;
                    for (let j = 0; j < n; j++) {
                        const th = (j / 13) * 2 * Math.PI + (k % 3) * 0.6, off = add(mul(v, Math.cos(th) * 9.5), mul(w, Math.sin(th) * 9.5));
                        rod(o, add(sub(p, mul(a, 225)), off), add(add(p, mul(a, 225)), off), 2.6, hex(COL.centriole));
                    }
                });
            break;
        case 'ribosome': { // a large half and a small half, lumpy; the copy of a gene runs between them; the new chain comes out of the top
            const up = ball(), [v, w] = across(up);
            for (let i = 0; i < 16; i++)
                bead(o, add(add(t.c, mul(up, 4 + (rnd() - 0.5) * 8)), add(mul(v, (rnd() - 0.5) * 18), mul(w, (rnd() - 0.5) * 16))), 6 + rnd() * 1.5, hex(COL.ribo));
            for (let i = 0; i < 10; i++)
                bead(o, add(add(t.c, mul(up, -10 + (rnd() - 0.5) * 3)), add(mul(v, (rnd() - 0.5) * 16), mul(w, (rnd() - 0.5) * 12))), 4.8 + rnd(), hex(COL.riboSmall));
            let prev = null;
            for (let i = 0; i <= 40; i++) {
                const x = -60 + i * 3, p = add(add(t.c, mul(v, x)), add(mul(up, -5 + 2 * Math.sin(x / 9)), mul(w, 3 * Math.cos(x / 13))));
                if (prev)
                    rod(o, prev, p, 1, col.ink);
                prev = p;
            }
            let p = add(t.c, mul(up, 13)), d = up;
            for (let i = 0; i < 14; i++) {
                d = unit(add(mul(d, 0.8), mul(ball(), 0.5)));
                p = add(p, mul(d, 3.4));
                bead(o, p, 1.6, hex('#c98a00'));
            }
            break;
        }
        case 'membrane': { // a patch of the skin: two layers of fat molecules, heads out and tails in, with proteins across it
            const n = t.dir ?? [1, 0, 0], [v, w] = across(n);
            const proteins = [[0, 0], [-19, 14], [21, -9], [-12, -23], [15, 24], [-27, -3]];
            for (const [x, y] of proteins) {
                const m = add(t.c, add(mul(v, x), mul(w, y)));
                for (let k = 0; k < 9; k++) {
                    const a = (k / 9) * 2 * Math.PI, off = add(mul(v, Math.cos(a) * 1.7), mul(w, Math.sin(a) * 1.7)), tilt = add(mul(v, Math.sin(a) * 0.4), mul(w, -Math.cos(a) * 0.4));
                    rod(o, add(add(m, off), add(mul(n, -3.3), tilt)), add(add(m, off), sub(mul(n, 3.3), tilt)), 0.62, hex(COL.protein));
                }
                for (const s of [1, -1])
                    for (let k = 0; k < 7; k++)
                        bead(o, add(m, add(mul(n, s * (3.8 + rnd() * 1.4)), add(mul(v, (rnd() - 0.5) * 3.4), mul(w, (rnd() - 0.5) * 3.4)))), 0.9 + rnd() * 0.5, hex(COL.protein));
            }
            for (const s of [1, -1])
                for (let row = 0, y = -36; y <= 36; row++, y += 0.71)
                    for (let x = -36 + (row % 2) * 0.41; x <= 36; x += 0.82) {
                        const jx = x + (rnd() - 0.5) * 0.25, jy = y + (rnd() - 0.5) * 0.25;
                        if (proteins.some(([px, py]) => Math.hypot(jx - px, jy - py) < 2.7))
                            continue;
                        const foot = add(t.c, add(mul(v, jx), mul(w, jy)));
                        bead(o, add(foot, mul(n, s * 2.15)), 0.42, hex(COL.head));
                        for (const side of [-0.2, 0.2]) {
                            const wob = mul(w, (rnd() - 0.5) * 0.3);
                            rod(o, add(add(foot, mul(n, s * 1.75)), mul(v, side)), add(add(foot, mul(n, s * 0.15)), add(mul(v, side), wob)), 0.16, hex(COL.tail));
                        }
                    }
            break;
        }
        case 'nucleolus':
        case 'ser':
        case 'golgi': break; // no close-up: the plain shape is already the whole story
    }
    return { beads: f32(o.beads), rods: f32(o.rods) };
}
/** Representative molecules at the smallest scales. No sequence or atomic coordinates are implied. */
export function molecularView(kind, col) {
    const o = { beads: [], rods: [] };
    let label;
    if (kind === 'mito' || kind === 'nucleus') {
        label = kind === 'mito' ? 'Mitochondrial DNA' : 'Nuclear DNA';
        const rails = (i, offset) => {
            const a = i * 2 * Math.PI / 10.5 + offset;
            return [0.34 * i, Math.cos(a), Math.sin(a)];
        };
        for (let i = -100; i <= 100; i++) {
            const a = rails(i, 0), b = rails(i, 2.5);
            rod(o, a, b, 0.095, col.mito);
            for (const offset of [0, 2.5]) {
                const q = rails(i, offset);
                bead(o, q, 0.17, col.ink);
                if (i > -100)
                    rod(o, rails(i - 1, offset), q, 0.1, col.ink);
            }
        }
    }
    else if (kind === 'ribosome' || kind === 'nucleolus' || kind === 'rer' || kind === 'centrosome') {
        const protein = kind === 'centrosome';
        label = protein ? 'A folded protein chain' : 'A strand of ribosomal RNA';
        const point = (i) => [i * 0.18, 0.8 * Math.sin(i * 0.27), 0.8 * Math.cos(i * 0.27)];
        for (let i = -180; i <= 180; i++) {
            const q = point(i);
            bead(o, q, 0.19, protein ? col.stain : hex(COL.ribo));
            if (i > -180)
                rod(o, point(i - 1), q, 0.1, col.ink);
            rod(o, q, [q[0], q[1] * 1.8, q[2] * 1.8], 0.12, protein ? col.mito : hex(COL.riboSmall));
        }
    }
    else {
        label = 'A patch of lipid membrane';
        const patch = buildDetailOf({ kind: 'membrane', n: 0, c: [0, 0, 0], dir: [0, 1, 0], r: 40, beads: [0, 0], rods: [0, 0] }, col);
        return { ...patch, label, cut: true };
    }
    return { beads: f32(o.beads), rods: f32(o.rods), label, cut: false };
}
/** The angle equal to a (give or take whole turns) that is nearest to `to`. */
const nearAngle = (a, to) => a + 2 * Math.PI * Math.round((to - a) / (2 * Math.PI));
/**
 * How strongly each kind of part is drawn at view width W: big dots fade away close up, tiny parts appear only close up.
 * The skin also fades when the view is deep inside the cell (`gap` from it), where its far side is only clutter.
 */
export function strength(k, W, gap = 0) {
    switch (k) {
        case 'membrane': return Math.max(smooth(25000, 60000, W), (1 - smooth(W, 2 * W, gap)) * smooth(500, 2000, W));
        case 'nucleus':
        case 'nucleolus': return smooth(150, 500, W);
        case 'rer': return smooth(120, 400, W);
        case 'ribosome': return 1 - smooth(9000, 30000, W);
        case 'vesicle': return 1 - smooth(30000, 70000, W);
        case 'mito':
        case 'lyso':
        case 'perox':
        case 'ser':
        case 'golgi':
        case 'centrosome': return 1;
    }
}
/** For close-ups that take the place of a part's plain shape: which of the plain shapes to leave out. */
const REPLACED = new Set(['mito', 'lyso', 'perox', 'vesicle', 'ribosome']);
/** Turning by pitch (about x) then yaw (about y), as on the guided path; and turning back. */
function turner(pitch, yaw) {
    const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    return {
        rot: [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx],
        turn: ([x, y, z]) => [cy * x + sy * sx * y + sy * cx * z, cx * y - sx * z, -sy * x + cy * sx * y + cy * cx * z],
        unturn: ([x, y, z]) => [cy * x - sy * z, sy * sx * x + cx * y + cy * sx * z, sy * cx * x - sx * y + cy * cx * z],
    };
}
/** The spot on the cell's skin nearest p (along the line from the cell's centre), the way out there, and how far p is from it. */
export function skinNear(p) {
    const q = sub(p, CELL.c), e = (q[0] / CELL.r[0]) ** 2 + (q[1] / CELL.r[1]) ** 2 + (q[2] / CELL.r[2]) ** 2, s = e > 0 ? 1 / Math.sqrt(e) : 1;
    const at = add(CELL.c, mul(q, s));
    return { at, out: unit([q[0] / CELL.r[0] ** 2, q[1] / CELL.r[1] ** 2, q[2] / CELL.r[2] ** 2]), gap: len(sub(p, at)) };
}
export function showExplore(view, params) {
    const canvas = el('canvas', { class: 'helix', tabindex: '0', role: 'img' });
    const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
    const where = el('p', { class: 'where', 'aria-live': 'polite' });
    const panel = el('section', { class: 'step explore' });
    const btn = (label, title, fn) => el('button', { type: 'button', title, onclick: fn }, label);
    const maxZoom = btn('Max zoom', 'See a representative molecule at maximum zoom', () => {
        if (focus) {
            fly = null;
            cam = { ...cam, c: focus.c, lw: Math.log10(W_MIN) };
            dirty = true;
        }
    });
    const fitPart = btn('Fit part', 'Show the selected part again', () => {
        if (focus) {
            fly = null;
            cam = camFor(focus, cam);
            dirty = true;
        }
    });
    put(view, el('section', { class: 'intro tight' }, el('h1', {}, 'Explore a cell'), el('p', {}, 'The same cheek cell as in ', el('a', { href: '#/cell?stop=1' }, 'Inside a cell'), ', with more of its parts. Select a part, then click it again to zoom in or choose Max zoom to see a model of one of its molecules.')), el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, where, btn('+', 'Zoom in a little (+)', () => { zoomAt(null, -0.25); }), btn('−', 'Zoom out a little (-)', () => { zoomAt(null, 0.25); }), maxZoom, fitPart, btn('Whole cell', 'Fly out to the whole cell (Home)', () => { home(); })), el('div', { class: 'helixwrap journey explorewrap' }, canvas, over)), panel);
    let made = null;
    try {
        made = createStage(canvas);
    }
    catch (e) {
        console.warn(e);
    }
    const flatCtx = over.getContext('2d');
    if (!made || !flatCtx) {
        put(panel, el('p', { class: 'warn' }, 'This cell needs WebGL2, which this browser does not offer. You can still ', el('a', { href: '#/genomes' }, 'explore the real genomes'), '.'));
        return null;
    }
    const stage = made, g2 = flatCtx;
    const col = { ink: css('--ink'), stain: css('--stain'), A: css('--A'), C: css('--C'), G: css('--G'), T: css('--T'),
        skin: hex('#7d9188'), mito: hex('#d9b25c'), spool: hex('#b9a0c8'), hidden: hex('#c9d3cc'),
        threads: ['#c9b9d4', '#b9c4d6', '#c4cfc0', '#d6c3bd', '#bfc9cf'].map(hex) };
    const model = buildModel(col), cell = buildCell(col);
    const inkCss = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const details = new Map();
    const detailOf = (t) => {
        const key = t.n >= 0 ? `${t.kind}:${String(t.n)}` : `${t.kind}@${t.c.map((x) => Math.round(x)).join(',')}`;
        let d = details.get(key);
        if (!d) {
            d = buildDetailOf(t, col);
            details.set(key, d);
            if (details.size > 24) {
                const first = details.keys().next().value;
                if (first !== undefined)
                    details.delete(first);
            }
        }
        return d;
    };
    const homeCam = () => {
        const aspect = Math.max(0.3, canvas.clientWidth / Math.max(1, canvas.clientHeight));
        return { c: CELL.c, lw: Math.log10(Math.max(2.25 * CELL.r[0], 2.3 * CELL.r[1] * aspect)), pitch: 0.45, yaw: 0 };
    };
    const clampW = (W) => Math.min(W_MAX, Math.max(W_MIN, W));
    /** Where the view goes to show a part: centred on it, at its own size, turned so that long parts and the skin lie across the view. */
    const camFor = (t, from) => {
        const p = PARTS[t.kind];
        let { pitch, yaw } = from;
        const level = t.kind === 'membrane' ? t.dir : t.kind === 'mito' ? t.cap?.axis : undefined;
        if (t.kind === 'centrosome') {
            pitch = 0.45;
            yaw = nearAngle(0, from.yaw);
        }
        else if (level) {
            const y0 = Math.atan2(Math.sin(pitch) * level[1] + Math.cos(pitch) * level[2], level[0]), a = nearAngle(y0, from.yaw), b = nearAngle(y0 + Math.PI, from.yaw);
            yaw = Math.abs(a - from.yaw) < Math.abs(b - from.yaw) ? a : b;
        }
        return { c: t.c, lw: Math.log10(clampW(p.w ?? t.r * p.fit)), pitch, yaw };
    };
    let cam = homeCam(), fly = null, focus = null, hover = null;
    let last = 0, raf = 0, dirty = true;
    const at = params.get('at'), wanted = KINDS.find((k) => k === at);
    if (wanted) {
        const n = Number(params.get('n') ?? 0), t = cell.things.find((x) => x.kind === wanted && x.n === n) ?? cell.things.find((x) => x.kind === wanted);
        if (t) {
            focus = t;
            cam = camFor(t, cam);
        }
    }
    const molecules = new Map();
    let modelPitch = 0, modelYaw = 0, partLabel = '';
    const inMolecule = () => focus !== null && 10 ** cam.lw <= 32;
    function flyTo(b) {
        if (calm) {
            cam = b;
            fly = null;
            dirty = true;
            return;
        }
        const d = len(sub(b.c, cam.c)), hump = d > 0 ? Math.max(0, Math.log10(2.2 * d) - (cam.lw + b.lw) / 2) : 0;
        fly = { a: { ...cam }, b, s: 0, dur: 1.1 + 0.22 * Math.abs(cam.lw - b.lw) + 0.5 * hump, hump, d };
        dirty = true;
    }
    function visit(t) { focus = t; showPanel(); flyTo(camFor(t, cam)); }
    function home() { focus = null; showPanel(); flyTo({ ...homeCam(), yaw: nearAngle(0, cam.yaw) }); }
    /** The nearest part of a kind, other than the one in view, so pressing the same name again moves on to the next one. */
    function goKind(k) {
        let best = null, bd = Infinity;
        for (const t of cell.things) {
            if (t.kind !== k || t === focus)
                continue;
            const d = len(sub(t.c, cam.c));
            if (d < bd) {
                bd = d;
                best = t;
            }
        }
        if (!best)
            return;
        if (inMolecule()) {
            focus = best;
            cam = { ...camFor(best, cam), lw: cam.lw };
            fly = null;
            dirty = true;
            showPanel();
        }
        else
            visit(best);
    }
    function zoomAt(pt, d) {
        const w = canvas.clientWidth, h = canvas.clientHeight, W = 10 ** cam.lw, nw = clampW(W * 10 ** d);
        if (pt && d < 0 && !focus) {
            const t = pickAt(...pt);
            if (t) {
                focus = t;
                showPanel();
            }
        }
        if (pt && w > 0 && !inMolecule()) { // keep the point under the pointer where it is
            const npp = W / w, P = add(cam.c, turner(cam.pitch, cam.yaw).unturn([(pt[0] - w / 2) * npp, -(pt[1] - h / 2) * npp, 0]));
            cam.c = add(P, mul(sub(cam.c, P), nw / W));
        }
        cam.lw = Math.log10(nw);
        fly = null;
        keepNear();
        dirty = true;
    }
    /** The view may wander, but not far outside the cell. */
    function keepNear() { cam.c = cam.c.map((x, i) => Math.min((CELL.c[i] ?? 0) + 1.2 * (CELL.r[i] ?? 0), Math.max((CELL.c[i] ?? 0) - 1.2 * (CELL.r[i] ?? 0), x))); }
    function showPanel() {
        const t = focus, p = t ? PARTS[t.kind] : null;
        maxZoom.hidden = fitPart.hidden = !t;
        maxZoom.textContent = t?.kind === 'mito' || t?.kind === 'nucleus' ? 'Max zoom to DNA' : 'Max zoom';
        history.replaceState(null, '', t ? `#/cell?path=explore&at=${t.kind}&n=${String(t.n)}` : '#/cell?path=explore');
        modelPitch = 0;
        modelYaw = 0;
        partLabel = p ? `3D model of a cell, close up on ${p.name.toLowerCase()}. ${p.what}` : '3D model of a whole cell. Choose a part from the list below the picture to fly to it.';
        canvas.setAttribute('aria-label', partLabel);
        put(panel, el('h2', {}, p ? p.name : 'A whole cell, to explore'), p ? el('p', { class: 'count' }, p.many) : null, el('div', { class: 'guide' }, el('dl', {}, p
            ? [el('dt', {}, 'What it is'), el('dd', {}, p.what), el('dt', {}, 'What it does'), el('dd', {}, p.does), el('dt', {}, 'How big it is'), el('dd', {}, p.size)]
            : [el('dt', {}, 'How to explore'), el('dd', {}, 'Click any part of the cell, or choose one below, and the view flies to it. Scroll to zoom in towards the pointer, drag to turn the cell, and hold Shift while dragging to slide it. Close up, the part in the middle shows more detail.'),
                el('dt', {}, 'Why it is drawn this way'), el('dd', {}, 'Every part shown is in a real cell, at about its real size. The shapes are simplified, and there are far fewer of each part than in life, so that you can see past them.')])), el('p', { class: 'partlist' }, el('span', {}, 'Fly to: '), KINDS.map((k) => el('button', { type: 'button', class: t?.kind === k ? 'chip on' : 'chip', title: t?.kind === k ? `Another ${PARTS[k].short.toLowerCase()}` : PARTS[k].name, onclick: () => { goKind(k); } }, PARTS[k].short))), el('p', { class: 'sidepath' }, p?.deeper ? el('a', { class: 'go', href: p.deeper[0] }, p.deeper[1]) : null, t ? btn('Whole cell', 'Fly out to the whole cell', () => { home(); }) : el('a', { class: 'go', href: '#/cell?stop=1' }, 'Or take the guided zoom: from a cell to the letters of its DNA')));
    }
    showPanel();
    /** The part under a point of the picture, if any: the nearest one in front, and the smaller one when two are level. */
    function pickAt(mx, my) {
        if (inMolecule())
            return focus;
        const w = canvas.clientWidth, h = canvas.clientHeight, W = 10 ** cam.lw, aspect = w / Math.max(1, h), tan = Math.tan(FOV / 2);
        const dist = W / 2 / (tan * aspect), scale = h / 2 / tan, T = turner(cam.pitch, cam.yaw), cut = cutAt(W, T.turn);
        let best = null, skin = null;
        const skinShown = strength('membrane', W, skinNear(cam.c).gap) > 0.35;
        for (const t of cell.things) {
            const q = T.turn(sub(t.c, cam.c)), z = dist - q[2];
            if (z <= 0 || q[2] - t.r > cut)
                continue;
            const s = scale / z, x = w / 2 + q[0] * s, y = h / 2 - q[1] * s, gap = Math.hypot(mx - x, my - y);
            if (t.kind === 'membrane') {
                if (skinShown && q[2] <= cut + 1 && gap < 70 && (!skin || gap < skin.d))
                    skin = { t, d: gap };
                continue;
            }
            const R = t.r * s;
            if (R < 3 || gap > R + 4 || strength(t.kind, W) < 0.35)
                continue;
            const front = Math.min(q[2] + t.r, cut);
            if (!best || front > best.front + 0.02 * W || (Math.abs(front - best.front) <= 0.02 * W && R < best.R))
                best = { t, front, R };
        }
        return best?.t ?? skin?.t ?? null;
    }
    /** The cut that opens the cell: through the middle of the view, or just in front of a small part seen whole. */
    function cutAt(W, turn) {
        if (!focus || PARTS[focus.kind].whole !== true)
            return 0;
        const fit = PARTS[focus.kind].w ?? focus.r * PARTS[focus.kind].fit;
        return Math.max(0, turn(sub(focus.c, cam.c))[2] + focus.r * 1.6) * (1 - smooth(fit * 3, fit * 6, W));
    }
    function frame(now) {
        raf = requestAnimationFrame(frame);
        const elapsed = (now - last) / 1000, dt = Math.min(0.05, Number.isNaN(elapsed) ? 0 : elapsed);
        last = now;
        if (fly) {
            const f = fly;
            f.s = Math.min(1, f.s + dt / f.dur);
            const s = f.s, e = s * s * (3 - 2 * s);
            cam = { c: cam.c, lw: lerp(f.a.lw, f.b.lw, e) + f.hump * Math.sin(Math.PI * s), pitch: lerp(f.a.pitch, f.b.pitch, e), yaw: lerp(f.a.yaw, f.b.yaw, e) };
            // move across while zoomed out: the start stays in view early on, the end comes into view before the zoom closes in
            const k = f.d > 0 ? (0.3 * 10 ** cam.lw) / f.d : 1, u = s < 0.5 ? Math.min(e, k) : Math.max(e, 1 - k);
            cam.c = mix(f.a.c, f.b.c, Math.min(1, Math.max(0, u)));
            if (s >= 1) {
                cam = { ...f.b };
                fly = null;
            }
            dirty = true;
        }
        if (!dirty)
            return;
        dirty = false;
        const dpr = Math.min(2, devicePixelRatio > 0 ? devicePixelRatio : 1), w = canvas.clientWidth, h = canvas.clientHeight;
        if (w === 0)
            return;
        for (const c of [canvas, over])
            if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
                c.width = Math.round(w * dpr);
                c.height = Math.round(h * dpr);
            }
        const W = 10 ** cam.lw, aspect = w / h, tan = Math.tan(FOV / 2), dist = W / 2 / (tan * aspect), npp = W / w, scale = h / 2 / tan;
        where.textContent = `This picture is ${widthText(W)} wide: about ${times((w * 0.2646 * 1e6) / W)} times life size.`;
        const T = turner(cam.pitch, cam.yaw), cut = cutAt(W, T.turn);
        const base = { proj: perspective(FOV, aspect, dist * 0.05, dist * 40), dist, depth: 0.6 * W + 100, fog: [1, 1, 1], rot: T.rot, keep: true,
            at: cam.c, fixed: true, small: true, front: cut, minR: 0.9 * npp, fogMax: 0.85 };
        const layer = (alpha, o) => { if (alpha > 0.01)
            stage.draw({ ...base, alpha, ...o }); };
        maxZoom.disabled = cam.lw <= Math.log10(W_MIN);
        if (focus && inMolecule()) {
            let molecule = molecules.get(focus.kind);
            if (!molecule) {
                molecule = molecularView(focus.kind, col);
                molecules.set(focus.kind, molecule);
            }
            const label = `${PARTS[focus.kind].short} · ${molecule.label} · simplified model · ${W.toFixed(1)} nm wide`;
            where.textContent = label;
            canvas.setAttribute('aria-label', label);
            g2.clearRect(0, 0, w, h);
            stage.draw({ ...base, beads: molecule.beads, rods: molecule.rods, keep: false, at: [0, 0, 0],
                rot: turner(modelPitch, modelYaw).rot, depth: W, front: molecule.cut ? 0 : 100, minR: 0 });
            return;
        }
        if (canvas.getAttribute('aria-label') !== partLabel)
            canvas.setAttribute('aria-label', partLabel);
        stage.draw({ ...base, keep: false });
        // close-ups: the few parts nearest the middle whose detail shows at this width; and the skin, wherever the view is close to it
        const close = [], sk = skinNear(cam.c);
        if (W < 14000) {
            const near = cell.things.filter((t) => t.kind !== 'membrane' && PARTS[t.kind].detail > W && len(sub(t.c, cam.c)) < 0.7 * W + t.r);
            near.sort((a, b) => len(sub(a.c, cam.c)) - len(sub(b.c, cam.c)));
            close.push(...near.slice(0, 3));
            if (W < PARTS.membrane.detail && sk.gap < 400) {
                const snap = sk.at.map((x) => Math.round(x / 30) * 30);
                close.push({ kind: 'membrane', n: -1, c: snap, r: 40, dir: sk.out, beads: [0, 0], rods: [0, 0] });
            }
        }
        for (const k of KINDS) {
            const g = cell.groups[k], mine = close.filter((t) => t.kind === k);
            layer(strength(k, W, sk.gap), { beads: g.beads, rods: g.rods,
                skipBeads: REPLACED.has(k) ? mine.map((t) => t.beads) : [], skipRods: REPLACED.has(k) || k === 'centrosome' ? mine.map((t) => t.rods) : [] });
        }
        layer(strength('nucleus', W), { beads: model.shell, minR: 1.1 * npp });
        layer(1, { rods: model.threads, minR: 1.0 * npp });
        layer(1, { rods: model.chosen, beads: model.chosenJoints, minR: 1.6 * npp });
        layer(0.85, { rods: cell.tubes.rods, beads: cell.tubes.beads, minR: 0.6 * npp });
        for (const t of close) {
            const d = detailOf(t);
            layer(1, { beads: d.beads, rods: d.rods, minR: 0.5 * npp, fixed: true });
        }
        // names, drawn flat on top: the part under the pointer, and the one being visited
        g2.setTransform(dpr, 0, 0, dpr, 0, 0);
        g2.clearRect(0, 0, w, h);
        const px = (q) => { const [x, y, z] = T.turn(sub(q, cam.c)), s = scale / Math.max(1e-9, dist - z); return [w / 2 + x * s, h / 2 - y * s, s]; };
        g2.textAlign = 'center';
        g2.textBaseline = 'middle';
        g2.lineJoin = 'round';
        g2.font = '600 13px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
        const name = (t, ring) => {
            const [x, y, s] = px(t.c), R = Math.max(6, (t.kind === 'membrane' ? 6 / s : t.r) * s);
            if (x < -R || x > w + R || y < -R || y > h + R)
                return;
            if (ring) {
                g2.setLineDash([4, 4]);
                g2.lineWidth = 1.5;
                g2.strokeStyle = inkCss;
                g2.beginPath();
                g2.arc(x, y, R + 4, 0, 2 * Math.PI);
                g2.stroke();
                g2.setLineDash([]);
            }
            const ty = Math.max(12, Math.min(h - 12, y - R - 16)), text = PARTS[t.kind].short;
            g2.lineWidth = 4;
            g2.strokeStyle = '#fff';
            g2.strokeText(text, x, ty);
            g2.fillStyle = inkCss;
            g2.fillText(text, x, ty);
        };
        if (focus && focus !== hover && !fly && W > (PARTS[focus.kind].w ?? focus.r * PARTS[focus.kind].fit) * 0.6)
            name(focus, false);
        if (hover)
            name(hover, true);
    }
    // ----- clicking, turning, sliding and zooming -----
    let drag = null, moved = 0;
    const fingers = new Map();
    const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); drag = [e.clientX, e.clientY]; moved = 0; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
        if (!fingers.has(e.pointerId)) {
            const t = pickAt(...local(e));
            if (t !== hover) {
                hover = t;
                canvas.style.cursor = t ? 'pointer' : '';
                dirty = true;
            }
            return;
        }
        if (fingers.size === 2) { // pinch, towards the middle of the two fingers
            const [a0, b0] = [...fingers.values()];
            fingers.set(e.pointerId, [e.clientX, e.clientY]);
            const [a1, b1] = [...fingers.values()];
            if (!a0 || !b0 || !a1 || !b1)
                return;
            const before = Math.hypot(a0[0] - b0[0], a0[1] - b0[1]), after = Math.hypot(a1[0] - b1[0], a1[1] - b1[1]), r = canvas.getBoundingClientRect();
            if (before > 0 && after > 0)
                zoomAt([(a1[0] + b1[0]) / 2 - r.left, (a1[1] + b1[1]) / 2 - r.top], Math.log10(before / after));
            moved += 10;
            return;
        }
        fingers.set(e.pointerId, [e.clientX, e.clientY]);
        if (!drag)
            return;
        const dx = e.clientX - drag[0], dy = e.clientY - drag[1], npp = 10 ** cam.lw / Math.max(1, canvas.clientWidth);
        moved += Math.abs(dx) + Math.abs(dy);
        if (inMolecule()) {
            modelPitch += dy * 0.01;
            modelYaw += dx * 0.008;
        }
        else if (e.shiftKey) {
            cam.c = sub(cam.c, turner(cam.pitch, cam.yaw).unturn([dx * npp, -dy * npp, 0]));
            keepNear();
        }
        else {
            cam.pitch += dy * 0.01;
            cam.yaw += dx * 0.008;
        }
        fly = null;
        drag = [e.clientX, e.clientY];
        dirty = true;
    });
    canvas.addEventListener('pointerup', (e) => {
        fingers.delete(e.pointerId);
        const t = drag && moved < 6 && fingers.size === 0 ? pickAt(...local(e)) : null;
        if (t) {
            if (t === focus || cam.lw < camFor(t, cam).lw) {
                if (t !== focus) {
                    focus = t;
                    showPanel();
                }
                zoomAt(local(e), -0.4);
            }
            else
                visit(t);
        }
        drag = null;
    });
    canvas.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); drag = null; });
    canvas.addEventListener('pointerleave', () => { if (hover) {
        hover = null;
        dirty = true;
    } });
    canvas.addEventListener('dblclick', (e) => { if (!pickAt(...local(e)))
        zoomAt(local(e), -0.5); });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(local(e), e.deltaY * (e.ctrlKey ? 0.006 : 0.0012)); }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
        const k = e.key;
        if (k === '+' || k === '=')
            zoomAt(null, -0.2);
        else if (k === '-')
            zoomAt(null, 0.2);
        else if (k === 'Home' || k === 'Escape')
            home();
        else if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
            const dx = k === 'ArrowLeft' ? -0.15 : k === 'ArrowRight' ? 0.15 : 0;
            const dy = k === 'ArrowUp' ? -0.15 : k === 'ArrowDown' ? 0.15 : 0;
            if (inMolecule()) {
                modelPitch += dy;
                modelYaw += dx;
            }
            else {
                cam.pitch += dy;
                cam.yaw += dx;
            }
            fly = null;
            dirty = true;
        }
        else
            return;
        e.preventDefault();
    });
    const onResize = () => { dirty = true; };
    window.addEventListener('resize', onResize);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); stage.lose(); };
}
//# sourceMappingURL=explore.js.map