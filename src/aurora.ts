import type { Conditions } from './weather';

/** What the renderer draws, each already mapped from the weather. */
export interface Look {
  /** Curtain height, in units of the altitude of its lower edge. */
  height: number;
  brightness: number;
  /** Ripple speed multiplier. */
  speed: number;
  /** 0 to 1: how far colour climbs into the curtain tops. */
  color: number;
  /** 0 to 1: how sharply the vertical rays stand out. */
  rays: number;
  /** 0 to 1: cloud cover. */
  cloud: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function lookFor(now: Conditions): Look {
  // A missing reading falls back to a quiet, ordinary value.
  const kp = clamp01((now.kp ?? 2) / 9);
  const bz = now.bz ?? 0;
  const wind = clamp01(((now.wind ?? 400) - 280) / 520);
  const cloud = clamp01((now.cloud ?? 0) / 100);

  // Southward (negative) Bz opens the magnetosphere; northward closes it.
  const south = clamp01(-bz / 14);
  const north = clamp01(bz / 14);
  const activity = clamp01(0.2 + 0.6 * kp + 0.32 * south + 0.12 * wind - 0.12 * north);

  return {
    height: 0.4 + 0.85 * kp + 0.3 * south,
    // Clouds veil the lights but never empty the wallpaper.
    brightness: (0.45 + 1.15 * activity) * (1 - 0.5 * cloud),
    speed: 0.6 + 1.1 * wind,
    color: clamp01(0.15 + 0.5 * kp + 0.6 * south),
    rays: clamp01(0.35 + 0.35 * wind + 0.4 * south) * (1 - 0.6 * cloud),
    cloud,
  };
}

/** Moves `look` towards `target`, covering about two thirds of the gap every `seconds`. */
export function ease(look: Look, target: Look, dt: number, seconds: number): void {
  const k = 1 - Math.exp(-dt / seconds);
  for (const key of Object.keys(look) as (keyof Look)[]) look[key] += (target[key] - look[key]) * k;
}
