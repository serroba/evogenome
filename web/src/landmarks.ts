// Approximate teaching regions, not anthropometric points for measurement.
import type { Human } from './human-atlas.ts';

export const features = [
  {
    key: 'brow', label: 'Brow', name: 'Brow ridge', angle: 54,
    cue: 'Look just above the eye sockets. How far does the bone project before the forehead rises?',
    human: 'A smaller ridge leads into a steeper forehead.',
    neandertal: 'A heavy double arch projects over the eyes.',
    denisovan: 'A thick ridge spans a particularly wide face.',
    why: 'The brow bridges the gap between the eye sockets and the braincase. Their positions matter, but models suggest that space and chewing loads alone cannot explain every large brow. Its evolutionary role is still debated.',
    study: 'Godinho et al. (2018)', url: 'https://www.nature.com/articles/s41559-018-0528-0',
  },
  {
    key: 'jaw', label: 'Jaw', name: 'Upper jaw', angle: 90,
    cue: 'Trace the bone below the nose, above the tooth sockets. Compare how far it reaches in front of the brow.',
    human: 'The upper jaw sits farther under the forehead.',
    neandertal: 'The middle of the face projects forward.',
    denisovan: 'The face is wide, with flatter bone beside the nose.',
    why: 'As a child grows, bone is added in some places and removed in others. Researchers found more bone formation on the front of young Neandertal upper jaws where modern children often lose bone. This helps explain forward growth. We lack equivalent evidence for Harbin.',
    study: 'Lacruz et al. (2015)', url: 'https://pubmed.ncbi.nlm.nih.gov/26639346/',
  },
  {
    key: 'vault', label: 'Vault', name: 'Roof of the braincase', angle: 72,
    cue: 'Follow the upper curve from the forehead towards the back. Compare height with length.',
    human: 'The roof curves up into a more rounded dome.',
    neandertal: 'The vault stretches farther back and stays relatively low.',
    denisovan: 'The long, low vault curves smoothly across the top.',
    why: 'The bones of the vault grow around the developing brain. In our lineage, a more rounded shape emerged gradually as patterns of early growth changed. Shape alone cannot tell us how intelligent an individual was.',
    study: 'Neubauer et al. (2018)', url: 'https://pubmed.ncbi.nlm.nih.gov/29376123/',
  },
  {
    key: 'rear', label: 'Rear', name: 'Back of the skull', angle: 108,
    cue: 'Look for a bulge where the roof curves down towards the neck. Anatomists call a pronounced bulge an occipital bun.',
    human: 'The back rounds off. Some early Homo sapiens also had a bulge here.',
    neandertal: 'The rear of the braincase projects into a distinct bun.',
    denisovan: 'The back curves down without the typical Neandertal bun.',
    why: 'The bones of the skull grow together. A projecting back often accompanies a flatter roof and a different position of the bones near the ears. A bun alone cannot identify a species or prove interbreeding.',
    study: 'Gunz & Harvati (2007)', url: 'https://pubmed.ncbi.nlm.nih.gov/17097133/',
  },
] as const;
export type Feature = typeof features[number];
type Key = Feature['key'];
type Point = readonly [number, number];
type Vertex = readonly [number, number, number];

// Paired surface samples in aligned millimetres, before camera yaw and pitch.
// Use the nearer side. The hemisphere limits avoid pointing through the skull.
const castPoints: Record<Exclude<Human, 'denisovan'>, Record<Key, readonly [Vertex, Vertex]>> = {
  human: {
    brow: [[-21,9,94],[22,11,95]], jaw: [[-16,-56,100],[16,-56,100]],
    vault: [[-44,61,-15],[44,61,-14]], rear: [[-20,-16,-101],[20,-16,-102]],
  },
  neandertal: {
    brow: [[-22,22,94],[23,22,96]], jaw: [[-16,-55,104],[15,-55,102]],
    vault: [[-44,70,-17],[44,70,-17]], rear: [[-20,-13,-105],[21,-13,-106]],
  },
};

// Hand-marked on Ni et al. S1 at 255 × 197, every fifth frame. Rows start at
// front and follow each side towards the back. Interpolate only visible spans.
const movie: Record<Key, { start: number; right: Point[]; left: Point[] }> = {
  brow: { start: 0, right: [[94,71],[118,72],[145,72],[171,75],[192,76],[201,77]],
    left: [[152,71],[122,72],[99,74],[76,76],[56,76],[46,77]] },
  jaw: { start: 0, right: [[102,163],[137,164],[166,162],[191,160],[204,153],[204,149]],
    left: [[138,163],[103,163],[80,161],[61,158],[48,152],[41,149]] },
  vault: { start: 0, right: [[84,34],[74,36],[76,39],[84,40],[91,40],[102,39],[115,37],[132,36],[147,34],[158,32],[164,32]],
    left: [[160,34],[170,36],[169,39],[164,40],[155,40],[143,39],[128,37],[111,36],[95,34],[86,32],[82,32]] },
  rear: { start: 5, right: [[23,108],[29,108],[39,107],[59,106],[86,105],[110,105]],
    left: [[222,108],[219,108],[203,107],[184,106],[159,105],[134,105]] },
};
export const harbinPixelsPerMm = 405/221.3;

function recordedPoint(key: Key, yaw: number): Point | null {
  const row = movie[key], series = yaw < 0 ? row.left : row.right;
  const index = Math.abs(yaw)/18 - row.start;
  const i = Math.floor(index), a = series[i], b = series[i+1] ?? a;
  if (!a || !b || index > series.length - 1) return null;
  const t = index-i;
  return [((a[0]*(1-t)+b[0]*t)*2-255)/harbinPixelsPerMm, (197-(a[1]*(1-t)+b[1]*t)*2)/harbinPixelsPerMm];
}

/** Project a visible feature to fractions of its square viewport, origin at top left. */
export function projectFeature(id: Human, key: Key, yaw: number, pitch: number, field: number): Point | null {
  let x: number, y: number;
  if (id === 'denisovan') {
    const p = recordedPoint(key,yaw);
    if (!p) return null;
    [x,y] = p;
  } else {
    const a = yaw*Math.PI/180, b = pitch*Math.PI/180;
    const [u,v,w] = castPoints[id][key][yaw < 0 ? 1 : 0];
    const depth = w*Math.cos(a)-u*Math.sin(a);
    x = u*Math.cos(a)+w*Math.sin(a);
    y = v*Math.cos(b)-depth*Math.sin(b);
    const facing = v*Math.sin(b)+depth*Math.cos(b);
    if (facing < 3 || (key === 'vault' && pitch < -25) || (key === 'jaw' && pitch > 32)) return null;
  }
  return Math.abs(x) >= field/2 || Math.abs(y) >= field/2 ? null : [.5+x/field,.5-y/field];
}
