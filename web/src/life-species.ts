// Legacy species links can redirect without loading the alignment and gene code.
export const storeRelatives = ['bonobo', 'fly', 'honeybee', 'monarch', 'fireant', 'housespider', 'yeast', 'arabidopsis', 'ecoli'] as const;
export const relatives = [...storeRelatives, 'mouse', 'zebrafish'] as const;
export type Relative = typeof relatives[number];
