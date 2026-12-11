import {
  PRESETS,
  computeLayout,
  summarize,
  toStl,
  toThreeMf,
  type BifoldLayout,
  type BifoldParams,
  type Issue,
  type SolidStats,
} from '../core/index.ts';
import { Controls } from './controls.ts';
import { GeometryClient, type BuildResult } from './geometry-client.ts';
import { DesignStore, sameParams } from './state.ts';
import { Viewer } from './viewer.ts';

type Pose = 'printed' | 'open';

/** How far the "opened up" preview spreads the halves, in degrees. */
const OPEN_ANGLE = 116;

interface Filament {
  id: string;
  name: string;
  hex: string;
  /** Below 1 the preview draws the wallet as translucent filament. */
  opacity?: number;
  /** CSS background for the picker, when a flat colour would not read. */
  swatch?: string;
}

const COLOURS: Filament[] = [
  { id: 'gray', name: 'Gray', hex: '#8a8e93' },
  { id: 'neon-green', name: 'Neon green', hex: '#63e62c' },
  { id: 'powder-blue', name: 'Powder blue', hex: '#a6c9e6' },
  {
    id: 'clear',
    name: 'Clear',
    hex: '#e6edf0',
    opacity: 0.34,
    swatch: 'repeating-conic-gradient(#c3cace 0% 25%, #ffffff 0% 50%) 50% / 10px 10px',
  },
  { id: 'pink', name: 'Pink', hex: '#f48cb4' },
];
const COLOUR_KEY = 'tpu-wallet.colour';

const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
};

const store = new DesignStore();
const viewer = new Viewer($<HTMLCanvasElement>('view'));
const controls = new Controls($<HTMLFormElement>('controls'), store);

const issuesBox = $('issues');
const loading = $('loading');
const statsBox = $('stats');
const cut = $<HTMLInputElement>('cut');
const cutValue = $('cut-value');
const download3mf = $<HTMLButtonElement>('download-3mf');
const downloadStl = $<HTMLButtonElement>('download-stl');

let pose: Pose = 'printed';
let showContents = true;
let latest: BuildResult | null = null;
let busy = false;
let invalid = false;
let reframe = false;

const client = new GeometryClient({
  onReady: () => {
    loading.textContent = 'Shaping the wallet…';
  },
  onBusy: (state) => {
    busy = state;
    updateActions();
  },
  onBuilt: (result) => {
    latest = result;
    loading.hidden = true;
    viewer.setMesh(result.display);
    viewer.setContents(showContents ? displayLayout(result) : null);
    if (reframe) {
      reframe = false;
      viewer.frameModel();
    }
    renderStats();
    updateActions();
  },
  onFailed: (message) => {
    loading.hidden = true;
    renderIssues([{ level: 'error', message: `Could not build this design: ${message}`, keys: [] }]);
  },
});

// --- Design changes ---------------------------------------------------------

function refresh(): void {
  const params = store.get();
  const { issues } = computeLayout(params);
  invalid = issues.some((issue) => issue.level === 'error');

  renderIssues(issues);
  controls.setIssues(issues);
  renderStats();
  renderPresets();
  syncCutRange(params);

  if (invalid) {
    client.cancelWaiting();
    // Nothing is coming, so do not leave "loading" up over an empty stage.
    if (!latest) loading.hidden = true;
  } else client.request({ params, displayAngle: pose === 'open' ? OPEN_ANGLE : undefined });
  updateActions();
}

/** The layout the preview mesh was built from, for placing cards and cash in it. */
function displayLayout(result: BuildResult): BifoldLayout {
  const { layout } = computeLayout(result.job.params);
  const angle = result.job.displayAngle;
  return angle === undefined ? layout : { ...layout, halfAngle: (angle * Math.PI) / 360, brace: null };
}

function renderIssues(issues: Issue[]): void {
  issuesBox.replaceChildren(
    ...issues.map((issue) => {
      const item = document.createElement('p');
      item.className = `issue ${issue.level}`;
      item.textContent = issue.message;
      return item;
    }),
  );
}

function renderStats(): void {
  const params = store.get();
  const { layout } = computeLayout(params);
  const s = summarize(params, layout);
  // Weight comes from the built solid, so only show it when it matches what is on screen.
  const stats: SolidStats | null = latest && sameParams(latest.job.params, params) ? latest.stats : null;
  const mm = (v: number, digits = 1) => v.toFixed(digits).replace(/\.0$/, '');

  const rows: [string, string][] = [
    ['Closed', `${mm(s.foldedWidth)} × ${mm(s.height)} × ${mm(s.foldedThickness)} mm`],
    ['Holds', `${s.cardCapacity} ${s.cardCapacity === 1 ? 'card' : 'cards'} and folded bills`],
    ['On the bed', `${mm(s.printLength, 0)} × ${mm(s.printDepth, 0)} mm, ${mm(s.height)} mm tall`],
    ['Filament', stats ? `${Math.round(stats.massGrams)} g, about ${stats.filamentMetres.toFixed(1)} m` : '…'],
  ];
  statsBox.replaceChildren(
    ...rows.map(([term, value]) => {
      const wrap = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = term;
      dd.textContent = value;
      wrap.append(dt, dd);
      return wrap;
    }),
  );
}

function updateActions(): void {
  const ready = !!latest && !invalid && !busy && sameParams(latest.job.params, store.get());
  download3mf.disabled = !ready;
  downloadStl.disabled = !ready;
  document.body.classList.toggle('stale', invalid);
}

// --- Presets ----------------------------------------------------------------

const presetBox = $('presets');
const presetBlurb = $('preset-blurb');
const presetButtons = PRESETS.map((preset) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = preset.name;
  button.addEventListener('click', () => store.replace(preset.params));
  presetBox.append(button);
  return { preset, button };
});

function activePreset() {
  return PRESETS.find((preset) => sameParams(preset.params, store.get()));
}

function renderPresets(): void {
  const active = activePreset();
  for (const { preset, button } of presetButtons) button.setAttribute('aria-pressed', String(preset === active));
  presetBlurb.textContent = active ? active.blurb : 'Your own design. The link in the address bar always reopens it.';
}

// --- Viewport tools ---------------------------------------------------------

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-pose]')) {
  button.addEventListener('click', () => {
    const next = button.dataset.pose as Pose;
    if (next === pose) return;
    pose = next;
    for (const other of document.querySelectorAll<HTMLButtonElement>('[data-pose]')) {
      other.setAttribute('aria-pressed', String(other === button));
    }
    viewer.setBedVisible(pose === 'printed');
    viewer.setView(pose === 'open' ? 'inside' : 'three-quarter');
    reframe = true;
    refresh();
  });
}

$<HTMLInputElement>('contents').addEventListener('change', (event) => {
  showContents = (event.target as HTMLInputElement).checked;
  viewer.setContents(showContents && latest ? displayLayout(latest) : null);
});

$('reset-view').addEventListener('click', () => viewer.frameModel());

/** The top of the slider's travel means "no cut", with a little slack so it is easy to hit. */
function cutIsOff(): boolean {
  return Number(cut.value) > Number(cut.max) - 0.6;
}

function syncCutRange(params: BifoldParams): void {
  const wasOff = cutIsOff();
  cut.max = String(params.height);
  if (wasOff) cut.value = cut.max;
  applyCut();
}

function applyCut(): void {
  const z = Number(cut.value);
  const off = cutIsOff();
  viewer.setCut(off ? null : z);
  cutValue.textContent = off ? 'Off' : `${z.toFixed(1)} mm`;
  cut.style.setProperty('--fill', `${(z / Number(cut.max)) * 100}%`);
}
cut.addEventListener('input', applyCut);

/** The page's accent follows the filament; styles.css holds the palettes. */
function applyColour(colour: Filament): void {
  viewer.setColor(colour.hex, colour.opacity);
  document.documentElement.dataset.filament = colour.id;
}

const colourBox = $('colours');
const savedColour = localStorage.getItem(COLOUR_KEY);
const startColour = COLOURS.find((c) => c.id === savedColour) ?? COLOURS[0]!;
for (const colour of COLOURS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('role', 'radio');
  button.setAttribute('aria-label', colour.name);
  button.title = colour.name;
  button.style.setProperty('--swatch', colour.swatch ?? colour.hex);
  button.setAttribute('aria-checked', String(colour === startColour));
  button.addEventListener('click', () => {
    for (const other of colourBox.children) other.setAttribute('aria-checked', String(other === button));
    applyColour(colour);
    localStorage.setItem(COLOUR_KEY, colour.id);
  });
  colourBox.append(button);
}
applyColour(startColour);

// --- Panel footer -----------------------------------------------------------

const advanced = $<HTMLInputElement>('advanced');
advanced.addEventListener('change', () => controls.setAdvanced(advanced.checked));
// A reload can bring the box back already ticked, without a change event.
controls.setAdvanced(advanced.checked);
$('reset').addEventListener('click', () => store.replace(PRESETS[0]!.params));

const repoUrl = import.meta.env.VITE_REPO_URL as string | undefined;
if (repoUrl) {
  const link = $<HTMLAnchorElement>('repo-link');
  link.href = repoUrl;
  link.hidden = false;
}

// --- Downloads --------------------------------------------------------------

function fileStem(params: BifoldParams): string {
  const name = activePreset()?.id ?? 'custom';
  return `tpu-wallet-${name}-${params.width}x${params.height}`;
}

function save(bytes: Uint8Array, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

download3mf.addEventListener('click', () => {
  if (!latest) return;
  const params = latest.job.params;
  const extra = Object.fromEntries(Object.entries(params).map(([key, value]) => [`tpu-wallet:${key}`, String(value)]));
  const bytes = toThreeMf(latest.print, {
    title: 'TPU Wallet, bifold',
    description: `Print standing on its bottom edge, as loaded. No supports. Design: ${store.shareUrl()}`,
    extra,
  });
  save(bytes, `${fileStem(params)}.3mf`, 'model/3mf');
});

downloadStl.addEventListener('click', () => {
  if (!latest) return;
  save(toStl(latest.print), `${fileStem(latest.job.params)}.stl`, 'model/stl');
});

const copyLink = $<HTMLButtonElement>('copy-link');
copyLink.addEventListener('click', async () => {
  const original = 'Copy link';
  try {
    await navigator.clipboard.writeText(store.shareUrl());
    copyLink.textContent = 'Link copied';
  } catch {
    copyLink.textContent = 'Copy it from the address bar';
  }
  setTimeout(() => (copyLink.textContent = original), 1800);
});

// --- Go ---------------------------------------------------------------------

store.subscribe(refresh);
refresh();
