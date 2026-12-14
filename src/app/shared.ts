/**
 * Pieces of the page that every model's configurator uses the same way.
 */
import type { Viewer } from './viewer.ts';

interface Filament {
  id: string;
  name: string;
  hex: string;
  /** Below 1 the preview draws the model as translucent filament. */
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

export const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
};

/**
 * Fill the filament picker and apply the remembered colour. The page's accent
 * follows the filament; styles.css holds the palettes.
 */
export function mountColourPicker(box: HTMLElement, viewer: Viewer): void {
  const apply = (colour: Filament): void => {
    viewer.setColor(colour.hex, colour.opacity);
    document.documentElement.dataset.filament = colour.id;
  };
  const saved = localStorage.getItem(COLOUR_KEY);
  const start = COLOURS.find((c) => c.id === saved) ?? COLOURS[0]!;
  for (const colour of COLOURS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-label', colour.name);
    button.title = colour.name;
    button.style.setProperty('--swatch', colour.swatch ?? colour.hex);
    button.setAttribute('aria-checked', String(colour === start));
    button.addEventListener('click', () => {
      for (const other of box.children) other.setAttribute('aria-checked', String(other === button));
      apply(colour);
      localStorage.setItem(COLOUR_KEY, colour.id);
    });
    box.append(button);
  }
  apply(start);
}

/** Hand the browser a file to download. */
export function save(bytes: Uint8Array, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
