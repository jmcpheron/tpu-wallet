import {
  POT_PRESETS,
  POT_SCHEMA,
  computePotLayout,
  sameParams,
  summarizePot,
  toStl,
  toThreeMf,
  type PotIssue,
  type PotParams,
  type SolidStats,
} from '../core/index.ts';
import type { PotJob } from '../worker/protocol.ts';
import { Controls } from './controls.ts';
import { GeometryClient, type BuildResult } from './geometry-client.ts';
import { $, mountColourPicker, save } from './shared.ts';
import { DesignStore } from './state.ts';
import { Viewer } from './viewer.ts';

const GROUP_NOTES: Record<string, string> = {
  Size: 'As it stands on the bed.',
  Pleats: 'The rings of triangles that make the wall, and how far they zigzag.',
  Walls: 'Thick panels joined by thin creases, so it bends where it is meant to.',
  'Rim and base': 'The two parts that stay stiff.',
};

const store = new DesignStore(POT_SCHEMA);
const viewer = new Viewer($<HTMLCanvasElement>('view'));
const controls = new Controls($<HTMLFormElement>('controls'), store, {
  schema: POT_SCHEMA,
  notes: GROUP_NOTES,
  open: ['Size', 'Pleats', 'Walls'],
});

const issuesBox = $('issues');
const loading = $('loading');
const statsBox = $('stats');
const mathsBox = $('maths');
const cut = $<HTMLInputElement>('cut');
const cutValue = $('cut-value');
const press = $<HTMLInputElement>('press');
const pressValue = $('press-value');
const download3mf = $<HTMLButtonElement>('download-3mf');
const downloadStl = $<HTMLButtonElement>('download-stl');

let section = false;
let latest: BuildResult<PotJob> | null = null;
let busy = false;
let invalid = false;

const client = new GeometryClient<PotJob>({
  onReady: () => {
    loading.textContent = 'Folding the pot…';
  },
  onBusy: (state) => {
    busy = state;
    updateActions();
  },
  onBuilt: (result) => {
    latest = result;
    loading.hidden = true;
    viewer.setMesh(result.display);
    renderStats();
    updateActions();
  },
  onFailed: (message) => {
    loading.hidden = true;
    renderIssues([{ level: 'error', message: `Could not build this design: ${message}`, keys: [] }]);
  },
});

// --- Design changes ---------------------------------------------------------

function pressed(): number {
  return Number(press.value) / 100;
}

function refresh(): void {
  const params = store.get();
  const { issues } = computePotLayout(params);
  invalid = issues.some((issue) => issue.level === 'error');

  renderIssues(issues);
  controls.setIssues(issues);
  renderStats();
  renderPresets();
  syncCutRange(params);
  applyPress();

  if (invalid) {
    client.cancelWaiting();
    // Nothing is coming, so do not leave "loading" up over an empty stage.
    if (!latest) loading.hidden = true;
  } else client.request({ model: 'pot', params, press: pressed(), section });
  updateActions();
}

function renderIssues(issues: PotIssue[]): void {
  issuesBox.replaceChildren(
    ...issues.map((issue) => {
      const item = document.createElement('p');
      item.className = `issue ${issue.level}`;
      item.textContent = issue.message;
      return item;
    }),
  );
}

const mm = (v: number, digits = 1) => v.toFixed(digits).replace(/\.0$/, '');

function renderStats(): void {
  const params = store.get();
  const { layout } = computePotLayout(params);
  const s = summarizePot(params, layout);
  // Weight comes from the built solid, so only show it when it matches what is on screen.
  const stats: SolidStats | null = latest && sameParams(latest.job.params, params) ? latest.stats : null;

  const rows: [string, string][] = [
    ['Size', `${mm(s.widest, 0)} mm across, ${mm(s.height)} mm tall`],
    ['Holds', `about ${Math.round(s.volumeMl / 5) * 5} ml, ${mm(s.opening, 0)} mm opening`],
    s.fold.nests ? ['Folds to', `about ${mm(s.fold.height, 0)} mm`] : ['Presses to', `about ${mm(s.pressedHeight, 0)} mm`],
    ['Filament', stats ? `${Math.round(stats.massGrams)} g, about ${stats.filamentMetres.toFixed(1)} m` : '…'],
  ];
  statsBox.replaceChildren(...rows.map(([term, value]) => entry(term, value)));

  const panels = 2 * params.sides * params.levels;
  const maths: [string, string, string][] = [
    [
      'Triangles',
      `${panels} panels on ${params.levels + 1} rings`,
      `Each ring is a ${params.sides}-sided polygon turned half a side from the one below, so joining two takes 2 × ${params.sides} triangles.`,
    ],
    [
      'Steepest overhang',
      `${s.steepestLean.toFixed(0)}° from upright`,
      `The angle whose tangent is how far a panel runs sideways over how far it rises: ${mm(s.levelHeight)} mm a level here. 45° is the most a printer builds over air.`,
    ],
    [
      'Creases against panels',
      s.hingeRatio > 1.01 ? `${s.hingeRatio.toFixed(1).replace(/\.0$/, '')} times easier to bend` : 'no easier to bend',
      `Bending stiffness goes with thickness cubed: (${mm(Math.max(params.wall, layout.skin), 2)} ÷ ${mm(layout.skin, 2)})³.`,
    ],
    s.fold.nests
      ? [
          'Folds flat',
          `yes, to about ${mm(s.fold.height, 0)} mm`,
          `Turn a level upside down and every length in it is the same, so every other level can go inside out and lie down beside the one below, like a collapsible cup. There is ${mm(s.fold.room, 1)} mm between them where the panels need ${mm(s.fold.needed, 1)}. On the way over a level has to pass through flat, and the rings give about ${(s.fold.snap * 100).toFixed(0)}% to let it.${
            params.start === 0 ? ' With First fold set to In, the levels that turn are the ones that lean, which takes less.' : ''
          }`,
        ]
      : [
          'Folds flat',
          `no: squashes ${mm(s.height - s.pressedHeight, 0)} mm with ${(s.hoopStretch * 100).toFixed(0)}% stretch`,
          `If every fold line keeps its length, the rings have to change size by that much for the pleats to close: paper cannot, TPU can, a little. To lie flat without stretching, every other level has to turn inside out and lie down beside the one below, and that takes flare: ${mm(s.fold.needed, 1)} mm a level for these panels, where this pot has ${mm(s.fold.room, 1)}. Raise Flare or lower Levels, or thin the panels.`,
        ],
  ];
  mathsBox.replaceChildren(
    ...maths.flatMap(([term, value, rule]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      const small = document.createElement('small');
      dt.textContent = term;
      dd.textContent = value;
      small.textContent = rule;
      dd.append(small);
      return [dt, dd];
    }),
  );
}

function entry(term: string, value: string): HTMLElement {
  const wrap = document.createElement('div');
  const dt = document.createElement('dt');
  const dd = document.createElement('dd');
  dt.textContent = term;
  dd.textContent = value;
  wrap.append(dt, dd);
  return wrap;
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
const presetButtons = POT_PRESETS.map((preset) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = preset.name;
  button.addEventListener('click', () => store.replace(preset.params));
  presetBox.append(button);
  return { preset, button };
});

function activePreset() {
  return POT_PRESETS.find((preset) => sameParams(preset.params, store.get()));
}

function renderPresets(): void {
  const active = activePreset();
  for (const { preset, button } of presetButtons) button.setAttribute('aria-pressed', String(preset === active));
  presetBlurb.textContent = active ? active.blurb : 'Your own design. The link in the address bar always reopens it.';
}

// --- Viewport tools ---------------------------------------------------------

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-section]')) {
  button.addEventListener('click', () => {
    const next = button.dataset.section === 'on';
    if (next === section) return;
    section = next;
    for (const other of document.querySelectorAll<HTMLButtonElement>('[data-section]')) {
      other.setAttribute('aria-pressed', String(other === button));
    }
    refresh();
  });
}

/** The press slider only changes the picture: the file is always the pot as printed. */
function applyPress(): void {
  const share = Number(press.value);
  const folds = computePotLayout(store.get()).layout.fold.nests;
  pressValue.textContent = share === 0 ? 'As printed' : `${share}% ${folds ? 'folded' : 'pressed'}`;
  press.style.setProperty('--fill', `${share}%`);
}
press.addEventListener('input', () => {
  applyPress();
  refresh();
});
applyPress();

$('reset-view').addEventListener('click', () => viewer.frameModel());

/** The top of the slider's travel means "no cut", with a little slack so it is easy to hit. */
function cutIsOff(): boolean {
  return Number(cut.value) > Number(cut.max) - 0.6;
}

function syncCutRange(params: PotParams): void {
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

mountColourPicker($('colours'), viewer);

// --- Panel footer -----------------------------------------------------------

const advanced = $<HTMLInputElement>('advanced');
advanced.addEventListener('change', () => controls.setAdvanced(advanced.checked));
// A reload can bring the box back already ticked, without a change event.
controls.setAdvanced(advanced.checked);
$('reset').addEventListener('click', () => store.replace(POT_PRESETS[0]!.params));

const repoUrl = import.meta.env.VITE_REPO_URL as string | undefined;
if (repoUrl) {
  const link = $<HTMLAnchorElement>('repo-link');
  link.href = repoUrl;
  link.hidden = false;
}

// --- Downloads --------------------------------------------------------------

function fileStem(params: PotParams): string {
  const name = activePreset()?.id ?? 'custom';
  return `tpu-pot-${name}-${params.baseDiameter}x${params.height}`;
}

download3mf.addEventListener('click', () => {
  if (!latest) return;
  const params = latest.job.params;
  const extra = Object.fromEntries(Object.entries(params).map(([key, value]) => [`tpu-pot:${key}`, String(value)]));
  const bytes = toThreeMf(latest.print, {
    title: 'TPU Pot, pleated',
    description: `Print standing on its base, as loaded. No supports. Design: ${store.shareUrl()}`,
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
