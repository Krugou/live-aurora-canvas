type Rgb = readonly [number, number, number];

export interface Palette {
  /** Bright lower edge of the curtain. */
  low: Rgb;
  mid: Rgb;
  /** Faint tops, which strengthen with activity. */
  high: Rgb;
}

/** Linear light. Order must match `palette.items` in lively/LivelyProperties.json. */
export const PALETTES: readonly Palette[] = [
  { low: [0.03, 1.0, 0.3], mid: [0.0, 0.6, 0.46], high: [0.15, 0.07, 0.72] },
  { low: [1.35, 0.08, 0.75], mid: [0.65, 0.08, 1.3], high: [0.17, 0.1, 1.1] },
  { low: [0.62, 0.66, 0.7], mid: [0.4, 0.43, 0.47], high: [0.22, 0.24, 0.28] },
];
