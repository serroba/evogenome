import { comparison } from './fossil-view.ts';
// Source-hosted specimens. Nothing contacts the providers until the reader asks.
import type { Human } from './human-atlas.ts';
import { el, put } from './ui.ts';

const scans = {
  human: {
    name: 'Mladeč 1', lineage: 'Homo sapiens', place: 'Czechia', type: 'Surface scan',
    id: '509f150ada6d4e92962bba97d50fffe7', credit: 'Natural History Museum Vienna',
    note: 'Stadlmayr, Haider and Winkler scanned the fossil with structured light. Museum number NHMW-ANTHRO-OSTE-5454.',
    license: 'by-nc',
  },
  neandertal: {
    name: 'Guattari 1', lineage: 'Neandertals', place: 'Italy', type: 'CT model',
    id: '793f3265779a4114803f698d8544ca79', credit: 'paleoGlasnost',
    note: 'The uploader identifies this as a CT model from the Neanderthal Museum digital archive. This is a third-party upload.',
    license: 'by',
  },
  denisovan: {
    name: 'Harbin', lineage: 'Denisovans', place: 'China', type: 'CT rotation',
    credit: 'Ni et al. (2021)', note: 'The researchers published two views used here, turning and tilting the cranium. You can scrub these recordings along each axis. They do not provide a freely rotatable mesh.',
    license: 'by-nc-nd',
  },
} as const;
const article = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8454562/';
const external = (href: string, text: string): HTMLAnchorElement =>
  el('a', { href, target: '_blank', rel: 'noreferrer noopener' }, text);

function harbin(): HTMLElement {
  const player = el('video', { controls: true, playsinline: true, preload: 'auto', muted: true, 'aria-label': 'Harbin cranium CT rotation' });
  const status = el('div', { class: 'scan-status', 'aria-live': 'polite' });
  const axis = ['Turn', 'Tilt'].map((label, i) => el('button', { type: 'button', onclick: () => { load(i); } }, label));
  function load(i: number): void {
    axis.forEach((button, j) => { button.setAttribute('aria-pressed', String(i === j)); });
    player.onerror = () => { put(status, 'Video unavailable. ', external(article + '#mmc' + String(i+2), 'Open the paper ↗')); };
    player.onloadedmetadata = () => { player.currentTime = i === 0 ? 3.5 : 0; };
    player.onloadeddata = () => { put(status); };
    put(status, 'Loading CT video…');
    player.src = 'https://pmc-oa-opendata.s3.amazonaws.com/PMC8454562.1/mmc' + String(i+2) + '.mp4';
  }
  load(0);
  return el('div', {}, player, status, el('div', { class: 'scan-axis' }, axis),
    el('details', {}, el('summary', {}, 'Free rotation option'),
      el('p', {}, 'A third party reconstructed a mesh from the published videos. It has no scale and may introduce errors.'),
      external('https://sketchfab.com/3d-models/harbin-cranium-gaussian-splatting-reconstruction-dff416464f91482d86d91caf384a3d63',
        'View the video-derived model ↗')));
}

function specimen(id: Human, loaded: boolean): HTMLElement {
  const s = scans[id];
  const source = 'id' in s ? 'https://sketchfab.com/models/' + s.id : article;
  const card = el('section', { class: 'scan-card ' + id },
    el('strong', {}, s.lineage), el('h2', {}, s.name), el('small', {}, s.place + ' · ' + s.type));
  if (loaded) {
    card.append('id' in s ? el('iframe', {
      src: source + '/embed?autostart=0&dnt=1',
      title: s.name + ' interactive 3D scan', allow: 'fullscreen', referrerpolicy: 'strict-origin',
    }) : harbin());
  }
  card.append(external(source, 'Open original ↗'),
    el('details', {}, el('summary', {}, 'Scan details'), el('p', {}, s.note), el('p', {}, s.credit, ' · ',
      external('https://creativecommons.org/licenses/' + s.license + '/4.0/', 'CC ' + s.license.toUpperCase()))));
  return card;
}

export function skulls3D(a: Human, b: Human, initial: string | null, rememberFeature: (key: string) => void): HTMLElement {
  const grid = el('div', { class: 'scan-grid' });
  const control = el('button', { type: 'button', class: 'scan-load' });
  let loaded = false;
  function show(): void {
    put(grid, specimen(a, loaded), specimen(b, loaded));
    control.textContent = loaded ? 'Close viewers' : 'Load specimen previews';
  }
  control.onclick = () => { loaded = !loaded; show(); };
  show();
  return el('div', {}, comparison(a,b,initial,rememberFeature), el('details', { class: 'specimens' }, el('summary', {}, 'Other specimens and external viewers'), grid, control,
    el('p', { class: 'fine' }, 'Loading contacts Sketchfab' + (b === 'denisovan' ? ' and the NCBI archive on AWS' : '') +
      '. Tap play to start 3D. Each viewer has its own scale and controls. If a viewer fails, open its source or choose Drawings.'),
    el('h2', {}, 'Compare shape, not size'),
    el('p', {}, b === 'denisovan' ? 'Turn both crania to profile. Trace the vault from the brow to the back of the head. Check which parts of the face survive before comparing them.'
      : 'Turn both skulls to profile. Follow the slope above the eyes and the curve at the back of the braincase. Then look straight at the brow ridges.'),
    el('p', {}, 'Each fossil represents one person. Missing bone, damage and reconstruction can all affect the outline.'),
    b === 'denisovan' ? external('https://pubmed.ncbi.nlm.nih.gov/40920634/', 'How DNA linked Harbin to Denisovans ↗') : null));
}
