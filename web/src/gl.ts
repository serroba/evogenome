// A very small 3D renderer of our own (WebGL2, no library): beads and rods, drawn with instancing.
// Scenes hand it positions that are already rotated; the camera only looks down the z axis from `dist` away.

const VS = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 iA;
layout(location=2) in vec4 iB;   // rods: far end + radius. beads: unused xyz + radius
layout(location=3) in vec3 iCol;
uniform mat4 uProj; uniform float uDist; uniform bool uRod; uniform mat3 uRot; uniform float uMinR; uniform vec3 uAt;
out vec3 vN; out vec3 vCol; out float vZ;
void main() {
  vec3 pos, n, a = uRot * (iA - uAt);
  float r = max(iB.w, uMinR);
  if (uRod) {
    vec3 d = uRot * (iB.xyz - uAt) - a, z = normalize(d);
    vec3 up = abs(z.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 x = normalize(cross(up, z)), y = cross(z, x);
    vec3 side = x * p.x + y * p.y;
    // p.z of -1 and 2 mark the flat end caps
    n = p.z < 0.0 ? -z : p.z > 1.0 ? z : side; pos = a + side * r + d * clamp(p.z, 0.0, 1.0);
  } else { n = p; pos = a + p * r; }
  vN = n; vCol = iCol; vZ = pos.z;
  gl_Position = uProj * vec4(pos.xy, pos.z - uDist, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vCol; in float vZ;
uniform vec3 uFog; uniform float uDepth; uniform float uFront; uniform float uAlpha; uniform float uFogMax;
out vec4 o;
void main() {
  if (vZ > uFront) discard;               // cut away whatever is nearer than this, to see inside
  vec3 n = normalize(vN);
  float key = max(dot(n, normalize(vec3(0.35, 0.6, 0.72))), 0.0);
  vec3 c = vCol * (0.45 + 0.65 * key);
  c = mix(c, vec3(1.0), 0.22 * pow(key, 14.0));
  float far = clamp(-vZ / uDepth, 0.0, 1.0) * uFogMax;   // the far side fades into the page: a depth cue
  o = vec4(mix(c, uFog, far) * uAlpha, uAlpha);
}`;

function sphere(seg = 18, rings = 12): Float32Array<ArrayBuffer> {
  const v: number[] = [], at = (i: number, j: number): void => { const t = (i / rings) * Math.PI, f = (j / seg) * 2 * Math.PI; v.push(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)); };
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { at(i, j); at(i + 1, j); at(i, j + 1); at(i, j + 1); at(i + 1, j); at(i + 1, j + 1); }
  return new Float32Array(v);
}
function rod(seg = 16): Float32Array<ArrayBuffer> {
  const v: number[] = [], c = (j: number): [number, number] => [Math.cos((j / seg) * 2 * Math.PI), Math.sin((j / seg) * 2 * Math.PI)];
  for (let j = 0; j < seg; j++) { const [a, b] = c(j), [d, e] = c(j + 1); v.push(a, b, 0, d, e, 0, a, b, 1, a, b, 1, d, e, 0, d, e, 1,
    0, 0, -1, d, e, -1, a, b, -1, 0, 0, 2, a, b, 2, d, e, 2); }
  return new Float32Array(v);
}

export function perspective(fovy: number, aspect: number, near: number, far: number): Float32Array<ArrayBuffer> {
  const f = 1 / Math.tan(fovy / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}

/** Flat lists of beads or rods, 10 numbers per item: ax ay az, bx by bz, radius, r g b. */
export type Items = number[] | Float32Array<ArrayBuffer>;
export interface DrawOptions {
  beads?: Items; rods?: Items;
  /** Projection matrix (4x4, column-major) and the camera's distance from the origin. */
  proj: Float32Array<ArrayBuffer>; dist: number;
  /** How far behind the origin things fade fully into the fog colour. */
  depth: number; fog: readonly [number, number, number] | number[];
  /** Turns everything about the origin (3x3, column-major). */
  rot?: readonly number[];
  /** Keeps thin things visible: no radius drawn smaller than this. */
  minR?: number;
  /** Cuts away whatever is nearer than this z. */
  front?: number;
  /** Fades a whole layer. */
  alpha?: number; fogMax?: number;
  /** Draws over the previous call instead of clearing. */
  keep?: boolean;
  /** The point the camera centres on: everything is moved by minus this before it is turned. */
  at?: readonly [number, number, number] | number[];
  /** The Float32Arrays given never change: upload them once and keep them on the graphics card. */
  fixed?: boolean;
  /** Beads drawn with fewer facets: for thousands of small dots, where the fine sphere costs far more than it shows. */
  small?: boolean;
  /** Ranges of items [from, to) to leave out, for beads and for rods. */
  skipBeads?: readonly (readonly [number, number])[]; skipRods?: readonly (readonly [number, number])[];
}
export interface Stage { draw: (o: DrawOptions) => void; lose: () => void }

/** Returns null when the browser has no WebGL2. Throws if the shaders do not compile. */
export function createStage(canvas: HTMLCanvasElement): Stage | null {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!context) return null;
  const gl: WebGL2RenderingContext = context;
  const made = <T>(x: T | null, what: string): T => { if (x === null) throw new Error(`WebGL could not create ${what}`); return x; };
  const sh = (type: number, src: string): WebGLShader => {
    const s = made(gl.createShader(type), 'a shader'); gl.shaderSource(s, src); gl.compileShader(s);
    if (gl.getShaderParameter(s, gl.COMPILE_STATUS) !== true) throw new Error(gl.getShaderInfoLog(s) ?? 'shader did not compile');
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (gl.getProgramParameter(prog, gl.LINK_STATUS) !== true) throw new Error(gl.getProgramInfoLog(prog) ?? 'program did not link');
  const U = (n: string): WebGLUniformLocation | null => gl.getUniformLocation(prog, n);
  const inst = made(gl.createBuffer(), 'a buffer');
  const shape = (verts: Float32Array<ArrayBuffer>): { vao: WebGLVertexArrayObject; count: number } => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (const [loc, n, off] of [[1, 3, 0], [2, 4, 12], [3, 3, 28]] as const) {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 40, off); gl.vertexAttribDivisor(loc, 1);
    }
    return { vao, count: verts.length / 3 };
  };
  const bead = shape(sphere()), pea = shape(sphere(8, 6)), stick = shape(rod());
  const kept = new WeakMap<Float32Array, WebGLBuffer>();
  /** The parts of [0, n) left once the skipped ranges are taken out. */
  const keepRanges = (n: number, skip: readonly (readonly [number, number])[]): [number, number][] => {
    const out: [number, number][] = []; let from = 0;
    for (const [a, b] of [...skip].sort((x, y) => x[0] - y[0])) { if (a > from) out.push([from, Math.min(a, n)]); from = Math.max(from, b); }
    if (from < n) out.push([from, n]);
    return out.filter(([a, b]) => b > a);
  };
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  /**
   * beads and rods are flat number arrays, 10 per item: ax ay az, bx by bz, radius, r g b.
   * Optional: rot (3x3, column-major) turns everything about the origin; minR keeps thin things visible;
   * front cuts away what is nearer than that z; alpha fades a whole layer; keep draws over the previous call.
   */
  function draw({ beads = [], rods = [], proj, dist, depth, fog, rot = IDENTITY, minR = 0, front = 1e30, alpha = 1, fogMax = 0.5, keep = false,
    at = [0, 0, 0], fixed = false, small = false, skipBeads = [], skipRods = [] }: DrawOptions): void {
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (!keep) { gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
    gl.useProgram(prog);
    gl.depthMask(alpha >= 1);            // a fading layer must not hide the finer layer drawn after it
    gl.uniformMatrix4fv(U('uProj'), false, proj); gl.uniform1f(U('uDist'), dist);
    gl.uniform1f(U('uDepth'), depth); gl.uniform3fv(U('uFog'), fog);
    gl.uniformMatrix3fv(U('uRot'), false, rot); gl.uniform1f(U('uMinR'), minR);
    gl.uniform1f(U('uFront'), front); gl.uniform1f(U('uAlpha'), alpha); gl.uniform1f(U('uFogMax'), fogMax);
    gl.uniform3fv(U('uAt'), at);
    for (const [items, s, isRod, skip] of [[beads, small ? pea : bead, 0, skipBeads], [rods, stick, 1, skipRods]] as const) {
      if (items.length === 0) continue;
      gl.bindVertexArray(s.vao);
      if (fixed && items instanceof Float32Array) {      // a list that never changes gets a buffer of its own, filled once
        const own = kept.get(items);
        if (own) gl.bindBuffer(gl.ARRAY_BUFFER, own);
        else { const b = made(gl.createBuffer(), 'a buffer'); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, items, gl.STATIC_DRAW); kept.set(items, b); }
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, inst);
        gl.bufferData(gl.ARRAY_BUFFER, items instanceof Float32Array ? items : new Float32Array(items), gl.DYNAMIC_DRAW);
      }
      gl.uniform1i(U('uRod'), isRod);
      for (const [a, b] of keepRanges(items.length / 10, skip)) {   // each range starts the per-item pointers further along
        for (const [loc, n, off] of [[1, 3, 0], [2, 4, 12], [3, 3, 28]] as const) gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 40, off + a * 40);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, s.count, b - a);
      }
    }
  }
  return { draw, lose: () => { gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
