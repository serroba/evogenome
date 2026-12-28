// This is the entire vocabulary shared by the public site and the Pages Function.
const chapters = ['home', 'trail', 'tree', 'cells', 'chromosomes', 'life', 'change', 'variation',
  'cell', 'hormones', 'humans', 'denny', 'skulls'] as const;
const names = ['chapter.open', 'page.load', 'page.first_contentful_paint', 'render.slow_frame',
  'error.route', 'error.script', 'error.resource', 'error.promise', 'error.webgl_lost', 'error.webgl_unavailable',
  'feature.clock', 'feature.tree', 'feature.protein', 'feature.chromosome', 'feature.ancestry'] as const;
export type Chapter = typeof chapters[number];
export type Signal = typeof names[number];
const resources = ['image', 'portrait', 'script', 'stylesheet', 'preload', 'media',
  'drift', 'pieces', 'cave', 'cell', 'skulls', 'faces'] as const;
type Resource = typeof resources[number];
export const isResource = (value: unknown): value is Resource => resources.some(r => r === value);
const sources = ['clock', 'protein', 'other', 'none'] as const;
export interface Frame {
  blockingMs: number;
  scriptMs: number;
  startMs?: number;
  beforeRenderMs?: number;
  source: typeof sources[number];
}
export interface Reading { name: Signal; chapter: Chapter; ms: number; resource?: Resource; frame?: Frame }
export const batchSize = 8;
export const isProduction = (origin: string): boolean =>
  origin === 'https://evogenome.bio' || origin === 'https://www.evogenome.bio';
export const isRelease = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{12}$/.test(value);
export const isChapter = (value: unknown): value is Chapter => chapters.some(c => c === value);
const isDuration = (ms: unknown): ms is number =>
  typeof ms === 'number' && Number.isInteger(ms) && ms >= 0 && ms <= 60_000;
const isFrame = (frame: unknown): frame is Frame =>
  typeof frame === 'object' && frame !== null &&
  'blockingMs' in frame && isDuration(frame.blockingMs) && 'scriptMs' in frame && isDuration(frame.scriptMs) &&
  (!('startMs' in frame) || isDuration(frame.startMs)) &&
  (!('beforeRenderMs' in frame) || isDuration(frame.beforeRenderMs)) &&
  'source' in frame && sources.some(s => s === frame.source);
export const isReading = (value: unknown): value is Reading =>
  typeof value === 'object' && value !== null && 'name' in value && names.some(n => n === value.name) &&
  'chapter' in value && isChapter(value.chapter) && 'ms' in value && isDuration(value.ms) &&
  (!('resource' in value) || (value.name === 'error.resource' && isResource(value.resource))) &&
  (!('frame' in value) || (value.name === 'render.slow_frame' && isFrame(value.frame)));
