import { settings } from './settings';

const KP_NOW = 'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json';
const KP_3H = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json';
const WIND = 'https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json';
const MAG = 'https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json';
const CLOUD = 'https://api.open-meteo.com/v1/forecast';

const MINUTE = 60_000;
const TIMEOUT = 15_000;
const CACHE_KEY = 'live-aurora-canvas:readings';

type Metric = 'kp' | 'bz' | 'wind' | 'cloud';

interface Reading {
  value: number;
  /** When it was measured, in epoch ms. */
  at: number;
  /** Rounded coordinates, for cloud cover only. */
  place?: string;
}

interface Feed {
  every: number;
  /** After this age a reading no longer counts as live. */
  maxAge: number;
  load(signal: AbortSignal): Promise<Reading>;
  nextAt: number;
  failures: number;
  request?: AbortController;
}

export interface Conditions {
  /** True when no NOAA reading is usable and kp, bz and wind are simulated. */
  demo: boolean;
  kp: number | null;
  bz: number | null;
  wind: number | null;
  cloud: number | null;
}

type Row = Record<string, unknown>;

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Newest row of a NOAA product with a plausible value. NOAA times are UTC, with or without a Z. */
function newest(data: unknown, field: string, min: number, max: number): Reading {
  let best: Reading | undefined;
  for (const row of Array.isArray(data) ? (data as Row[]) : []) {
    const raw = row?.[field];
    if (raw === null || raw === undefined || raw === '') continue;
    const value = Number(raw);
    const at = Date.parse(String(row['time_tag']).replace(' ', 'T').replace(/Z?$/, 'Z'));
    if (!(value >= min && value <= max) || Number.isNaN(at)) continue;
    if (!best || at > best.at) best = { value, at };
  }
  if (!best) throw new Error(`No usable ${field}`);
  return best;
}

/** Two decimals is about a kilometre: enough for cloud cover, and no more precise than needed. */
const place = () => `${settings.latitude.toFixed(2)},${settings.longitude.toFixed(2)}`;

const feeds: Record<Metric, Feed> = {
  kp: {
    every: 5 * MINUTE,
    maxAge: 360 * MINUTE,
    nextAt: 0,
    failures: 0,
    async load(signal) {
      try {
        return newest(await getJson(KP_NOW, signal), 'estimated_kp', 0, 9);
      } catch (error) {
        if (signal.aborted) throw error;
        return newest(await getJson(KP_3H, signal), 'Kp', 0, 9);
      }
    },
  },
  bz: {
    every: 3 * MINUTE,
    maxAge: 120 * MINUTE,
    nextAt: 0,
    failures: 0,
    load: async (signal) => newest(await getJson(MAG, signal), 'bz_gsm', -200, 200),
  },
  wind: {
    every: 3 * MINUTE,
    maxAge: 120 * MINUTE,
    nextAt: 0,
    failures: 0,
    load: async (signal) => newest(await getJson(WIND, signal), 'proton_speed', 100, 4000),
  },
  cloud: {
    every: 20 * MINUTE,
    maxAge: 180 * MINUTE,
    nextAt: 0,
    failures: 0,
    async load(signal) {
      const where = place();
      const [latitude, longitude] = where.split(',');
      const url = `${CLOUD}?latitude=${latitude}&longitude=${longitude}&current=cloud_cover`;
      const data = (await getJson(url, signal)) as { current?: { cloud_cover?: unknown } };
      const value = data?.current?.cloud_cover;
      if (typeof value !== 'number') throw new Error('No cloud cover');
      return { value: Math.min(100, Math.max(0, value)), at: Date.now(), place: where };
    },
  },
};

const METRICS = Object.keys(feeds) as Metric[];
const readings: Partial<Record<Metric, Reading>> = loadCache();

function loadCache(): Partial<Record<Metric, Reading>> {
  const cached: Partial<Record<Metric, Reading>> = {};
  try {
    const stored = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, Reading>;
    for (const metric of METRICS) {
      const entry = stored?.[metric];
      if (Number.isFinite(entry?.value) && Number.isFinite(entry?.at)) cached[metric] = entry;
    }
  } catch {
    // Storage can be blocked or corrupt; the next fetch replaces it.
  }
  return cached;
}

function saveCache(): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(readings));
  } catch {
    // Without storage only the instant first paint is lost.
  }
}

async function refresh(metric: Metric): Promise<void> {
  const feed = feeds[metric];
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), TIMEOUT);
  feed.request = request;
  try {
    const reading = await feed.load(request.signal);
    if (feed.request !== request) return;
    readings[metric] = reading;
    feed.failures = 0;
    feed.nextAt = Date.now() + feed.every;
    saveCache();
  } catch {
    if (feed.request !== request) return;
    // Back off from 1 to 32 minutes, spread out so that clients do not retry in step.
    const wait = MINUTE * 2 ** Math.min(feed.failures++, 5);
    feed.nextAt = Date.now() + wait * (0.8 + Math.random() * 0.4);
  } finally {
    clearTimeout(timer);
    if (feed.request === request) feed.request = undefined;
  }
}

/** Fetches whichever feeds are due. Call it often; it is cheap when nothing is. */
export async function poll(): Promise<void> {
  const now = Date.now();
  await Promise.all(METRICS.filter((m) => !feeds[m].request && now >= feeds[m].nextAt).map(refresh));
}

/** Call after the coordinates change: drops any request for the old place. */
export function relocate(): void {
  const { cloud } = feeds;
  cloud.request?.abort();
  cloud.request = undefined;
  cloud.failures = 0;
  cloud.nextAt = 0;
}

function live(metric: Metric): number | null {
  const reading = readings[metric];
  if (!reading || Date.now() - reading.at > feeds[metric].maxAge) return null;
  if (metric === 'cloud' && reading.place !== place()) return null;
  return reading.value;
}

/** Swells from a quiet night into a storm and back about every ten minutes, or holds `level` (0 to 1). */
function simulate(level?: number): { kp: number; bz: number; wind: number } {
  const t = (Date.now() / MINUTE) * Math.PI * 2;
  const swell = level ?? 0.5 + 0.35 * Math.sin(t / 10) + 0.15 * Math.sin(t / 3.7);
  return { kp: 1.5 + swell * 4.5, bz: 3 - swell * 12, wind: 360 + swell * 260 };
}

export function conditions(forceDemo: boolean, demoLevel?: number): Conditions {
  const cloud = live('cloud');
  const [kp, bz, wind] = forceDemo ? [null, null, null] : [live('kp'), live('bz'), live('wind')];
  if (kp === null && bz === null && wind === null) return { demo: true, ...simulate(demoLevel), cloud };
  return { demo: false, kp, bz, wind, cloud };
}

export function describe({ demo, kp, bz, wind, cloud }: Conditions): string {
  const show = (value: number | null, digits = 0) => (value === null ? '--' : value.toFixed(digits));
  const parts = [
    `KP ${show(kp, 1)}`,
    `BZ ${show(bz, 1)}`,
    `WIND ${show(wind)}`,
    `CLOUD ${cloud === null ? '--' : `${show(cloud)}%`}`,
  ];
  return (demo ? ['DEMO', ...parts] : parts).join(' // ');
}
