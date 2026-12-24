import { ease, lookFor } from './aurora';
import { bindLively } from './lively';
import { PALETTES } from './palettes';
import { Renderer } from './renderer';
import { applySetting, settings } from './settings';
import { conditions, describe, poll, relocate } from './weather';

const FRAME_MS = 1000 / 30;
const POLL_MS = 15_000;
/** Lively sends a text box on every key press, so wait for typing to stop. */
const TYPING_MS = 1200;

const canvas = document.querySelector<HTMLCanvasElement>('#sky')!;
const readout = document.querySelector<HTMLElement>('#telemetry')!;

const query = new URLSearchParams(location.search);
for (const [name, value] of query) applySetting(name, value);
// ?demo simulates the space weather; ?demo=0 to ?demo=100 holds it at one level, calm to storm.
const forceDemo = query.has('demo');
const demoValue = query.get('demo');
const demoLevel = demoValue && Number.isFinite(Number(demoValue)) ? Math.min(1, Math.max(0, Number(demoValue) / 100)) : undefined;

let renderer: Renderer | undefined;
try {
  renderer = new Renderer(canvas);
} catch (error) {
  console.warn('Aurora disabled:', error);
  document.documentElement.classList.add('no-webgl');
}

let now = conditions(forceDemo, demoLevel);
let target = lookFor(now);
const look = { ...target };
let phase = Math.random() * 5000;
let pausedByHost = false;
let frame = 0;
let last = 0;
let typing: ReturnType<typeof setTimeout> | undefined;

function update(): void {
  now = conditions(forceDemo, demoLevel);
  target = lookFor(now);
  const text = describe(now);
  if (readout.textContent !== text) readout.textContent = text;
  readout.hidden = !settings.telemetry;
}

function tick(time: number): void {
  frame = requestAnimationFrame(tick);
  const elapsed = time - last;
  // A little slack, so that a 60 Hz display settles on every second frame.
  if (elapsed < FRAME_MS - 3) return;
  last = time;
  const dt = Math.min(elapsed / 1000, 0.1);
  ease(look, target, dt, 6);
  // 40 on the slider is normal speed.
  phase += dt * look.speed * (settings.animationSpeed / 40);
  renderer?.draw({
    look,
    phase,
    palette: PALETTES[settings.palette] ?? PALETTES[0]!,
    intensity: (settings.ribbonIntensity / 60) * 2.4,
  });
}

const isPaused = () => pausedByHost || document.hidden;

/** Starts or fully stops the animation loop. */
function syncPlayback(): void {
  if (isPaused()) {
    cancelAnimationFrame(frame);
    frame = 0;
  } else if (!frame) {
    if (renderer) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
    void refresh();
  }
}

async function refresh(): Promise<void> {
  if (isPaused()) return;
  update();
  await poll();
  update();
}

bindLively({
  onProperty(name, value) {
    const before = `${settings.latitude},${settings.longitude}`;
    if (!applySetting(name, value)) return;
    update();
    if (before === `${settings.latitude},${settings.longitude}`) return;
    clearTimeout(typing);
    typing = setTimeout(() => {
      relocate();
      void refresh();
    }, TYPING_MS);
  },
  onPause(paused) {
    pausedByHost = paused;
    syncPlayback();
  },
});

document.addEventListener('visibilitychange', syncPlayback);
window.addEventListener('resize', () => renderer?.resize());
canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
canvas.addEventListener('webglcontextrestored', () => renderer?.setup());

setInterval(() => void refresh(), POLL_MS);
update();
syncPlayback();
