// Depth-buffered molecular view. A tube follows the published C-alpha
// positions. The ribosome context is a coarser cloud in the same frame.
import {} from "./ribosome-model.js";
const colours = [
    [82, 126, 154], [142, 168, 203], [103, 132, 153], [67, 215, 184], [255, 120, 99], [255, 203, 83],
];
const mix = (a, b, t) => a + (b - a) * t;
const limit = (x) => Math.min(1, Math.max(0, x));
function bounds(points, margin) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of points) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
    }
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, width: x1 - x0 + margin, height: y1 - y0 + margin };
}
export function project(model, camera, selected) {
    const { yaw, tilt, detail, zoom } = camera;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    function rotate(x, y, z) {
        const depth = z * cy - x * sy;
        // Positive y is up. Positive depth is towards the visitor.
        return [x * cy + z * sy, depth * st - y * ct, depth * ct + y * st];
    }
    const trace = model.shape.trace.map(([x, y, z]) => rotate(x / 10, y / 10, z / 10));
    const cloud = detail < 1 ? model.shape.cloud.map(([x, y, z]) => rotate(x, y, z)) : [];
    const part = bounds(trace, 12), whole = cloud.length > 0 ? bounds(cloud, 28) : part;
    const site = trace[selected];
    const focus = limit(1 - 1 / zoom);
    const frame = {
        cx: mix(mix(whole.cx, part.cx, focus), mix(part.cx, site?.[0] ?? part.cx, focus), detail),
        cy: mix(mix(whole.cy, part.cy, focus), mix(part.cy, site?.[1] ?? part.cy, focus), detail),
        width: mix(whole.width, part.width, detail), height: mix(whole.height, part.height, detail),
    };
    return { trace, cloud, frame };
}
// All sizes are physical distances in angstroms until the shared camera is applied.
export function scaleFor(frames, width, height, zoom) {
    return zoom * Math.min(...frames.map(({ frame }) => Math.min(width / frame.width, height / frame.height)));
}
// Choose an initial comparison the visitor can see from both sides.
export function exposed(trace, index) {
    const p = trace[index];
    return !!p && !trace.some(([x, y, z]) => z > p[2] && Math.hypot(x - p[0], y - p[1]) < 3);
}
function curve(a, b, c, d, t) {
    return b + .5 * t * ((c - a) + t * ((2 * a - 5 * b + 4 * c - d) + t * (3 * (b - c) + d - a)));
}
export function molecularCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx)
        throw new Error('Canvas is not supported');
    const pen = ctx;
    let w = 0, h = 0, dpi = 1;
    let buffer = new Float32Array(), ink = new Uint8Array(), ids = new Int16Array();
    let image;
    let previous;
    // Splat a sphere into the depth buffer. Neighbouring samples overlap
    // along the interpolated backbone, so crossings hide the far strand.
    function sphere(x, y, z, r, colour, index) {
        const hi = Math.min(h - 1, Math.floor(y + r));
        for (let j = Math.max(0, Math.ceil(y - r)); j <= hi; j++) {
            const v = r * r - (j - y) * (j - y);
            const span = Math.sqrt(v), end = Math.min(w - 1, Math.floor(x + span));
            for (let i = Math.max(0, Math.ceil(x - span)); i <= end; i++) {
                const k = j * w + i, depth = z + Math.sqrt(v - (i - x) * (i - x));
                if (depth > (buffer[k] ?? -Infinity)) {
                    buffer[k] = depth;
                    ink[k] = colour;
                    ids[k] = index;
                }
            }
        }
    }
    function shade(fade, scale) {
        const rgba = image.data;
        const jump = Math.max(3, Math.round(2.4 * scale));
        for (let k = 0; k < buffer.length; k++) {
            const z = buffer[k] ?? -Infinity, off = k * 4;
            if (z === -Infinity) {
                rgba[off + 3] = 0;
                continue;
            }
            const colour = ink[k] ?? 0, rgb = colours[colour];
            if (!rgb)
                continue;
            const dx = ((buffer[k - 1] ?? z) - (buffer[k + 1] ?? z)) * .5;
            const dy = ((buffer[k - w] ?? z) - (buffer[k + w] ?? z)) * .5;
            const edge = !Number.isFinite(dx + dy);
            const normal = edge ? 0 : 1 / Math.sqrt(1 + dx * dx + dy * dy);
            const light = edge ? .3 : Math.max(0, (.78 - .36 * dx - .51 * dy) * normal);
            // Same specular exponent, without calling pow for each lit pixel.
            const glint = edge ? 0 : Math.max(0, (.945 - .18 * dx - .27 * dy) * normal);
            const square = glint * glint, fourth = square * square, eighth = fourth * fourth;
            const spec = eighth * eighth * eighth * square;
            const shadow = ((buffer[k - jump] ?? 0) > z + jump ? .12 : 0) + ((buffer[k - jump * w] ?? 0) > z + jump ? .14 : 0);
            const strength = (.35 + .71 * light - shadow) * (colour < 2 ? .82 : 1);
            const shine = 80 * spec + 23 * (1 - normal);
            rgba[off] = rgb[0] * strength + shine;
            rgba[off + 1] = rgb[1] * strength + shine;
            rgba[off + 2] = rgb[2] * strength + shine;
            rgba[off + 3] = colour < 2 ? 255 * fade : 255;
        }
    }
    function paint(proj, model, sites, side, selected, camera, scale, moving) {
        dpi = moving ? 1 : Math.min(2, Math.max(1.5, devicePixelRatio));
        const width = Math.round(canvas.clientWidth * dpi), height = Math.round(canvas.clientHeight * dpi);
        if (width === 0 || height === 0)
            return false;
        // The guided journey also uses this canvas for cells and DNA.
        if (w !== width || h !== height || canvas.width !== width || canvas.height !== height) {
            previous = undefined;
            w = canvas.width = width;
            h = canvas.height = height;
            buffer = new Float32Array(w * h);
            ink = new Uint8Array(w * h);
            ids = new Int16Array(w * h);
            image = pen.createImageData(w, h);
        }
        pen.resetTransform();
        const { detail, yaw, tilt } = camera;
        const s = scale * dpi;
        // At overview zoom the selected residue doesn't move the camera. Restore
        // the shaded pixels and move just the ring when stepping between sites.
        const stable = !moving && detail === 1 && camera.zoom <= 1;
        if (stable && previous?.model === model && previous.sites === sites && previous.side === side &&
            previous.yaw === yaw && previous.tilt === tilt && previous.scale === s) {
            return highlight(selected, previous.trace, previous.hue, previous.radius);
        }
        previous = undefined;
        buffer.fill(-Infinity);
        ids.fill(-1);
        const pixel = ([x, y, z]) => [w / 2 + (x - proj.frame.cx) * s, h / 2 + (y - proj.frame.cy) * s, z * s];
        const fade = 1 - limit(detail * 1.25);
        if (fade > 0)
            proj.cloud.forEach((p, i) => {
                // Keep uS3 visible through the context, including from the back.
                const [x, y, z] = pixel(p);
                sphere(x, y, z - 400 * s, 7.4 * s, model.shape.cloud[i]?.[3] ?? 0, -1);
            });
        const trace = proj.trace.map(pixel);
        const hue = new Uint8Array(trace.length).fill(2);
        for (const site of sites)
            hue[site.indices[side]] = site.same ? 3 : 4;
        const radius = mix(2.65, 1.25, detail) * s;
        // At high zoom nine samples already overlap by more than 80% of the
        // diameter. An odd cap keeps the residue boundary halfway between samples.
        const n = Math.min(9, Math.max(2, Math.ceil(4 * s / (moving ? 2.1 : 1.25))));
        trace.forEach((b, i) => {
            const a = trace[i - 1] ?? b, c = trace[i + 1] ?? b, d = trace[i + 2] ?? c;
            for (let j = 0; j < n; j++) {
                const t = j / n, idx = t < .5 || i === trace.length - 1 ? i : i + 1;
                const x = curve(a[0], b[0], c[0], d[0], t);
                const y = curve(a[1], b[1], c[1], d[1], t);
                const z = curve(a[2], b[2], c[2], d[2], t);
                sphere(x, y, z, radius, detail < .8 ? 5 : hue[idx] ?? 2, idx);
            }
        });
        shade(fade, s);
        if (stable)
            previous = { model, sites, side, yaw, tilt, scale: s, trace, hue, radius };
        return highlight(detail > .95 ? selected : -1, trace, hue, radius);
    }
    function highlight(selected, trace, hue, radius) {
        pen.putImageData(image, 0, 0);
        const mark = trace[selected];
        if (mark) {
            const [x, y] = mark, r = Math.max(7 * dpi, radius * 1.6);
            const covered = ids[Math.round(y) * w + Math.round(x)] !== selected;
            pen.save();
            pen.beginPath();
            pen.arc(x, y, r, 0, 2 * Math.PI);
            pen.lineWidth = 4 * dpi;
            pen.strokeStyle = '#052426';
            pen.stroke();
            if (covered) {
                pen.fillStyle = '#052426db';
                pen.fill();
                pen.setLineDash([3 * dpi, 2 * dpi]);
            }
            pen.lineWidth = 2 * dpi;
            pen.strokeStyle = '#ffe299';
            pen.stroke();
            pen.beginPath();
            pen.arc(x, y, covered ? r * .55 : 2.6 * dpi, 0, 2 * Math.PI);
            pen.fillStyle = covered ? (hue[selected] === 3 ? '#43d7b8' : '#ff7863') : '#fff2b8';
            pen.fill();
            pen.restore();
            return covered;
        }
        return false;
    }
    function pick(x, y) {
        const px = Math.round(x * dpi), py = Math.round(y * dpi);
        let distance = (10 * dpi) ** 2, found = -1;
        const range = Math.ceil(Math.sqrt(distance));
        for (let j = Math.max(0, py - range); j <= Math.min(h - 1, py + range); j++) {
            for (let i = Math.max(0, px - range); i <= Math.min(w - 1, px + range); i++) {
                const id = ids[j * w + i] ?? -1, score = (i - px) ** 2 + (j - py) ** 2;
                if (id >= 0 && score < distance) {
                    found = id;
                    distance = score;
                }
            }
        }
        return found;
    }
    return { paint, pick };
}
