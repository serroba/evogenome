import { features, harbinPixelsPerMm, projectFeature } from "./landmarks.js";
// Local cast scans use an orthographic camera. Harbin has an independent, recorded yaw axis.
import { asset, el, publicPreview, put } from "./ui.js";
export const samples = {
    human: { name: 'Cro-Magnon 1', label: 'Homo sapiens', file: 'cro-magnon', length: 203, span: 197.614, yaw: -59.5, roll: 6, pitch: 5.32, offset: 3,
        url: 'https://sketchfab.com/models/08da3a757e5f4a1a9650fec387143ace' },
    neandertal: { name: 'La Ferrassie 1', label: 'Neandertal', file: 'la-ferrassie', length: 209, span: 200.795, yaw: -56, roll: 1, pitch: 11.05, offset: -4,
        url: 'https://sketchfab.com/models/deee9c36d66548ef82a7ae32c25a707b' },
    denisovan: { name: 'Harbin', label: 'Denisovan', length: 221.3, url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8454562/' },
};
const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
uniform vec4 alignment;
uniform vec3 camera;
uniform float offset;
out vec3 n;
out vec3 p;
mat2 rotate(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }
vec3 turn(vec3 v, float shift) {
  v.zx = rotate(alignment.x) * v.zx;
  v.xy = rotate(alignment.y) * v.xy;
  v.x -= shift;
  v.yz = rotate(alignment.z) * v.yz;
  v.zx = rotate(camera.x) * v.zx;
  v.yz = rotate(camera.y) * v.yz;
  return v;
}
void main() {
  n=turn(normal,0.);
  p=turn(position*.01,offset)*alignment.w;
  gl_Position=vec4(p.xy*camera.z,-p.z/200.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 n;
in vec3 p;
out vec4 pixel;
void main(){
  vec3 N=normalize(n);
  float key=max(dot(N,normalize(vec3(-.45,.82,.65))),0.);
  float fill=max(dot(N,normalize(vec3(.6,.13,.75))),0.);
  float edge=pow(1.-abs(N.z),3.);
  float depth=clamp(.66+p.z*.004,.27,1.);
  vec3 bone=mix(vec3(.75,.54,.37),vec3(1.,.89,.71),depth);
  pixel=vec4(bone*(.23+.72*key+.24*fill)*depth+edge*.15*vec3(.55,.79,.72),1.);
}`;
const rad = Math.PI / 180;
function renderer(gl, raw, id) {
    const program = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(kind);
        if (!shader)
            throw new Error('Shader unavailable');
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true)
        throw new Error('Shader compilation failed');
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    const count = new DataView(raw).getUint32(0, true);
    const indices = new Uint32Array(raw, 4 + count * 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Int16Array(raw, 4, count * 6), gl.STATIC_DRAW);
    for (let j = 0; j < 2; j++) {
        gl.enableVertexAttribArray(j);
        gl.vertexAttribPointer(j, 3, gl.SHORT, false, 12, j * 6);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    const s = samples[id], camera = gl.getUniformLocation(program, 'camera');
    // Keep the brow-to-occiput line about 8 degrees above horizontal as in Harbin's profile.
    gl.uniform4f(gl.getUniformLocation(program, 'alignment'), s.yaw * rad, s.roll * rad, (s.pitch - 8) * rad, s.length / s.span);
    gl.uniform1f(gl.getUniformLocation(program, 'offset'), s.offset);
    return (yaw, pitch, field) => {
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform3f(camera, yaw * rad, pitch * rad, 2 / field);
        gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0);
    };
}
export function cast(id, box, ready) {
    const canvas = el('canvas', { width: 800, height: 800, role: 'img', 'aria-label': samples[id].name + ' 3D cast scan' });
    const load = async () => {
        try {
            // Skip the large mesh download on devices that can only show the stills.
            const gl = canvas.getContext('webgl2', { antialias: true });
            if (!gl)
                throw new Error('WebGL2 unavailable');
            const r = await fetch(asset('fossils/' + samples[id].file + (publicPreview ? '.bin.gz' : '.bin')));
            if (!r.ok)
                throw new Error('Missing scan');
            let bytes = await r.arrayBuffer();
            // Some static hosts already decode gzip using Content-Encoding.
            if (publicPreview && new DataView(bytes).getUint16(0) === 0x1f8b) {
                const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
                bytes = await new Response(stream).arrayBuffer();
            }
            if (!box.isConnected)
                return;
            const draw = renderer(gl, bytes, id);
            put(box, canvas);
            ready(draw);
        }
        catch {
            ready(null);
            put(box, el('span', {}, 'Scan unavailable. Check WebGL2 or try Drawings.'));
        }
    };
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ready(null); });
    canvas.addEventListener('webglcontextrestored', () => { void load(); });
    void load();
}
// S1 is a 7 fps turntable, with the repeated endpoint at frame 100.
// Read the original video directly and seek to the closest available view.
function harbin(box, ready) {
    const video = el('video', { src: asset('fossils/harbin.mp4'), preload: 'auto', playsinline: true, muted: true,
        'aria-label': 'Harbin CT rotation, Ni et al. (2021)' });
    video.muted = true;
    video.onseeked = () => { box.classList.remove('seeking'); };
    video.onerror = () => { ready(null); put(box, el('span', {}, 'This browser could not play the CT video.')); };
    video.onloadedmetadata = () => {
        ready((yaw, _pitch, field) => {
            const frame = (25 + Math.round(yaw / 3.6) + 100) % 100;
            const time = (frame + 0.25) / 7;
            if (Math.abs(video.currentTime - time) > .01) {
                box.classList.add('seeking');
                video.currentTime = time;
            }
            // Approximate calibration at the right profile: 405 pixels from brow to occiput.
            video.style.width = String(100 * video.videoWidth / harbinPixelsPerMm / field) + '%';
        });
    };
    put(box, video);
}
export function comparison(a, b, initial, rememberFeature) {
    const recorded = b === 'denisovan';
    const draws = new Map();
    const stage = el('div', { class: 'cast-stage' });
    const angle = el('output');
    const rail = el('input', { type: 'range', min: -180, max: 180, step: recorded ? 3.6 : 1, value: 0, 'aria-label': 'Turn both specimens' });
    const bar = el('span', { class: 'cast-ruler' }, '5 cm');
    const status = el('span', { class: 'cast-status', 'aria-live': 'polite' }, 'Loading…');
    const explanation = el('section', { class: 'feature-note', 'aria-live': 'polite' });
    const choices = el('div', { class: 'feature-choices', role: 'group', 'aria-label': 'Find an anatomical feature' });
    const markers = [];
    let selected = features.find(f => f.key === initial) ?? features[0];
    let visible = true;
    const toggle = el('button', { type: 'button', class: 'feature-toggle', 'aria-pressed': 'true', onclick: () => {
            visible = !visible;
            draw();
        } }, 'Hide markers');
    const buttons = features.map((feature, i) => el('button', { type: 'button',
        onclick: () => { pitch = 0; zoom = 1; yaw = feature.angle; select(feature); } }, el('span', {}, String(i + 1)), feature.label));
    choices.append(...buttons);
    function describe() {
        const f = selected;
        const third = ['human', 'neandertal', 'denisovan'].find(id => id !== a && id !== b);
        put(explanation, el('h2', {}, f.name), el('p', {}, f.cue), el('dl', {}, [a, b, third].map(id => id ? el('div', { class: id }, el('dt', {}, samples[id].name, el('small', {}, samples[id].label)), el('dd', {}, f[id])) : null)), el('h3', {}, 'Why might they differ?'), el('p', {}, f.why), el('p', { class: 'fine' }, 'Each fossil is one individual. Harbin alone cannot tell us how all Denisovans looked.'), el('div', { class: 'human-links' }, el('a', { href: f.url }, f.study), el('a', { href: samples.denisovan.url }, 'Harbin anatomy')));
    }
    function select(f) {
        selected = f;
        visible = true;
        describe();
        draw();
        rememberFeature(f.key);
    }
    function addMarkers(id, box) {
        for (const [i, feature] of features.entries()) {
            const pin = el('button', { type: 'button', class: 'feature-pin', 'data-point': feature.key,
                'aria-label': samples[id].name + ' · ' + feature.name, title: feature.name,
                onclick: () => { select(feature); } }, el('span', {}, String(i + 1)));
            box.append(pin);
            markers.push({ id, feature, pin });
        }
    }
    function positionMarkers(rotation, field) {
        toggle.textContent = visible ? 'Hide markers' : 'Show markers';
        toggle.setAttribute('aria-pressed', String(visible));
        buttons.forEach((button, i) => { button.setAttribute('aria-pressed', String(features[i] === selected)); });
        for (const { id, feature, pin } of markers) {
            const point = visible ? projectFeature(id, feature.key, rotation, pitch, field) : null;
            pin.setAttribute('aria-pressed', String(feature === selected));
            pin.hidden = point === null;
            if (!point)
                continue;
            pin.style.left = String(point[0] * 100) + '%';
            pin.style.top = String(point[1] * 100) + '%';
        }
    }
    let yaw = initial === null ? 90 : selected.angle, pitch = 0, zoom = 1;
    function draw() {
        const field = 270 / zoom;
        const rotation = recorded ? Math.round(yaw / 3.6) * 3.6 : yaw;
        for (const render of draws.values())
            render(rotation, pitch, field);
        positionMarkers(rotation, field);
        rail.value = String(rotation);
        angle.textContent = String(Number(rotation.toFixed(1))) + '°';
        bar.style.width = String(50 / field * 100) + '%';
        if (draws.size === 2)
            status.textContent = 'Linked rotation';
    }
    const pair = el('div', { class: 'cast-pair' });
    for (const id of [a, b]) {
        const s = samples[id], box = el('div', { class: 'cast-box' }, 'Loading…');
        pair.append(el('section', { class: 'cast-item ' + id }, el('strong', {}, s.label), el('h2', {}, s.name), box, el('small', {}, id === 'denisovan' ? 'CT video' : '3D cast scan')));
        const ready = (fn) => {
            for (let i = markers.length - 1; i >= 0; i--) {
                if (markers[i]?.id === id)
                    markers.splice(i, 1)[0]?.pin.remove();
            }
            if (!fn) {
                draws.delete(id);
                status.textContent = 'Comparison unavailable';
                return;
            }
            addMarkers(id, box);
            draws.set(id, fn);
            draw();
        };
        if (id === 'denisovan')
            harbin(box, ready);
        else
            cast(id, box, ready);
    }
    function turn(next) {
        yaw = next > 180 ? next - 360 : next < -180 ? next + 360 : next;
        draw();
    }
    rail.oninput = () => { turn(rail.valueAsNumber); };
    let x = 0, y = 0;
    pair.onpointerdown = e => { if (e.target instanceof Element && e.target.closest('button'))
        return; pair.setPointerCapture(e.pointerId); x = e.clientX; y = e.clientY; };
    pair.onpointermove = e => {
        if (!pair.hasPointerCapture(e.pointerId))
            return;
        if (!recorded)
            pitch = Math.max(-85, Math.min(85, pitch + (e.clientY - y) * .5));
        turn(yaw + (e.clientX - x) * .7);
        x = e.clientX;
        y = e.clientY;
    };
    const pose = (label, degrees) => el('button', { type: 'button',
        onclick: () => { pitch = 0; zoom = 1; turn(degrees); } }, label);
    const magnify = el('button', { type: 'button', onclick: () => {
            zoom = zoom === 1 ? 1.5 : 1;
            draw();
        } }, 'Zoom');
    stage.append(el('div', { class: 'feature-heading' }, el('span', {}, 'Tap a number to compare'), toggle), pair, el('div', { class: 'cast-readout' }, status, el('div', {}, bar)), el('div', { class: 'cast-slide' }, rail, angle), el('div', { class: 'orbit-tools' }, pose('Front', 0), pose('¾ view', 45), pose('Profile', 90), pose('Back', 180), magnify));
    const credit = el('details', { class: 'cast-credit' }, el('summary', {}, 'Sources and calibration'), el('p', {}, 'University of Liège, Service de biologie du comportement · ', [a, b].filter(id => id !== 'denisovan').map(id => el('a', { href: samples[id].url }, samples[id].name + ' ')), '· ', el('a', { href: 'https://creativecommons.org/licenses/by/4.0/' }, 'CC BY 4.0'), '. Scans of casts were repacked, aligned and scaled uniformly.'), recorded ? el('p', {}, el('a', { href: samples.denisovan.url }, 'Ni et al. (2021), video S1'), ' · © 2021 The Authors · ', el('a', { href: 'https://creativecommons.org/licenses/by-nc-nd/4.0/' }, 'CC BY-NC-ND 4.0'), '. Unmodified video. One frame every 3.6°. The ruler is approximate for this projection.') : null, el('p', {}, 'Brow to back of braincase, using published maximum cranial lengths. ', [a, b].map(id => samples[id].name + ' · ' + String(samples[id].length) + ' mm. '), el('a', { href: asset('fossils/sources.txt') }, 'Methods and references')));
    describe();
    draw();
    return el('section', { class: 'cast-view' }, stage, choices, explanation, el('p', {}, recorded ? 'Drag sideways to turn both. Harbin follows the CT recording in steps. Its scale and viewing angle are approximate.'
        : 'Drag either skull to turn and tilt both. The ruler uses the same scale for both casts.'), el('p', { class: 'fine' }, 'Markers indicate approximate regions, not measurement points. Harbin’s markers follow manually annotated video frames.'), credit);
}
