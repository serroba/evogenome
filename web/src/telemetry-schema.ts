// This is the entire vocabulary shared by the public site and the Pages Function.
const chapters = ['home', 'trail', 'tree', 'cells', 'chromosomes', 'life', 'change', 'variation',
  'cell', 'humans', 'denny', 'skulls'] as const;
const names = ['chapter.open', 'page.load', 'page.first_contentful_paint', 'render.slow_frame',
  'error.route', 'error.script', 'error.resource', 'error.promise', 'error.webgl_lost', 'error.webgl_unavailable',
  'feature.clock', 'feature.tree', 'feature.protein', 'feature.chromosome', 'feature.ancestry'] as const;
export type Chapter = typeof chapters[number];
export type Signal = typeof names[number];
export interface Reading { name: Signal; chapter: Chapter; ms: number }
export const batchSize = 8;
export const isProduction = (origin: string): boolean =>
  origin === 'https://evogenome.bio' || origin === 'https://www.evogenome.bio';
export const isRelease = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{12}$/.test(value);
export const isChapter = (value: unknown): value is Chapter => chapters.some(c => c === value);
export const isReading = (value: unknown): value is Reading =>
  typeof value === 'object' && value !== null && 'name' in value && names.some(n => n === value.name) &&
  'chapter' in value && isChapter(value.chapter) && 'ms' in value && typeof value.ms === 'number' &&
  Number.isInteger(value.ms) && value.ms >= 0 && value.ms <= 60_000;
