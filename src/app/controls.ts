import {
  DEFAULT_PARAMS,
  PARAM_DEFS,
  PARAM_GROUPS,
  type BifoldParams,
  type Issue,
  type ParamDef,
  type ParamKey,
} from '../core/index.ts';
import type { DesignStore } from './state.ts';

interface Field {
  def: ParamDef;
  row: HTMLElement;
  /** Push a value from the store into the inputs. */
  show(value: number): void;
}

const GROUP_NOTES: Record<string, string> = {
  Size: 'Measured with the wallet closed.',
  Cards: 'Slots load from the top and fan out like a leather wallet.',
  'ID window': 'Show an ID through the front slot on one side. Sized for a California licence.',
  Cash: 'Bills sit between the outer shell and the liner.',
  Fold: 'How it sits on the print bed, how tightly it closes, and how easily it bends.',
  Walls: 'Keep these to multiples of your line width.',
  Edges: 'Rounding where the wallet meets your hand.',
  Printing: 'Extras that are there for the printer and come off afterwards.',
};

/** Builds the parameter form from the schema and keeps it in step with the store. */
export class Controls {
  private readonly fields = new Map<ParamKey, Field>();

  constructor(
    private readonly form: HTMLFormElement,
    private readonly store: DesignStore,
  ) {
    form.addEventListener('submit', (event) => event.preventDefault());
    for (const group of PARAM_GROUPS) form.append(this.buildGroup(group));
    this.sync(store.get());
    store.subscribe((params) => this.sync(params));
  }

  setAdvanced(show: boolean): void {
    this.form.classList.toggle('show-advanced', show);
  }

  /** Mark the fields each issue points at. */
  setIssues(issues: Issue[]): void {
    for (const field of this.fields.values()) delete field.row.dataset.level;
    // Errors last, so they win where a field has both.
    for (const level of ['warning', 'error'] as const) {
      for (const issue of issues.filter((i) => i.level === level)) {
        for (const key of issue.keys) {
          const field = this.fields.get(key);
          if (!field) continue;
          field.row.dataset.level = level;
          // Make sure a flagged field is not hidden inside a closed group.
          const group = field.row.closest('details');
          if (group && level === 'error') group.open = true;
        }
      }
    }
  }

  private sync(params: BifoldParams): void {
    for (const [key, field] of this.fields) {
      field.show(params[key]);
      // Fields that do nothing in the current design are put away.
      field.row.hidden = field.def.showIf ? !field.def.showIf(params) : false;
      field.row.classList.toggle('changed', Math.abs(params[key] - DEFAULT_PARAMS[key]) > 1e-9);
    }
  }

  private buildGroup(group: string): HTMLElement {
    const details = el('details', 'group');
    details.open = ['Size', 'Cards', 'ID window', 'Cash', 'Printing'].includes(group);
    const summary = el('summary');
    summary.append(el('span', 'group-title', group), el('span', 'group-note', GROUP_NOTES[group] ?? ''));
    details.append(summary);
    for (const def of PARAM_DEFS.filter((d) => d.group === group)) {
      const field = def.integer ? this.buildChoice(def) : this.buildSlider(def);
      this.fields.set(def.key, field);
      details.append(field.row);
    }
    return details;
  }

  private buildRow(def: ParamDef): { row: HTMLElement; head: HTMLElement; id: string } {
    const id = `p-${def.key}`;
    const row = el('div', 'field');
    row.dataset.key = def.key;
    if (def.advanced) row.classList.add('advanced');

    const head = el('div', 'field-head');
    const label = el('label', '', def.label);
    label.htmlFor = id;

    const reset = el('button', 'field-reset', 'Reset');
    reset.type = 'button';
    const fallback = def.options?.[Math.round((def.default - def.min) / def.step)] ?? format(def, def.default);
    reset.title = `Back to ${fallback}${def.unit ? ' ' + def.unit : ''}`;
    reset.addEventListener('click', () => this.store.set(def.key, def.default));

    head.append(label, reset);
    row.append(head);
    return { row, head, id };
  }

  private buildSlider(def: ParamDef): Field {
    const { row, head, id } = this.buildRow(def);

    const number = el('input', 'field-number');
    number.type = 'number';
    number.id = id;
    number.min = String(def.min);
    number.max = String(def.max);
    number.step = String(def.step);
    number.inputMode = 'decimal';
    const box = el('span', 'field-value');
    box.append(number);
    if (def.unit) box.append(el('span', 'unit', def.unit));
    head.append(box);

    const range = el('input', 'field-range');
    range.type = 'range';
    range.min = String(def.min);
    range.max = String(def.max);
    range.step = String(def.step);
    range.tabIndex = -1;
    range.setAttribute('aria-hidden', 'true');

    const help = el('p', 'field-help', def.help);
    help.id = `${id}-help`;
    number.setAttribute('aria-describedby', help.id);
    row.append(range, help);

    range.addEventListener('input', () => this.store.set(def.key, Number(range.value)));
    // While typing, apply values that are already valid; tidy the rest on commit.
    number.addEventListener('input', () => {
      const v = Number(number.value);
      if (number.value.trim() !== '' && Number.isFinite(v) && v >= def.min && v <= def.max) this.store.set(def.key, v);
    });
    number.addEventListener('change', () => {
      const v = Number(number.value);
      if (number.value.trim() !== '' && Number.isFinite(v)) this.store.set(def.key, v);
      number.value = format(def, this.store.get()[def.key]);
    });

    return {
      def,
      row,
      show: (value) => {
        range.value = String(value);
        range.style.setProperty('--fill', `${((value - def.min) / (def.max - def.min)) * 100}%`);
        // Leave a field alone while it is being typed in, unless it now disagrees.
        if (document.activeElement !== number || Number(number.value) !== value) number.value = format(def, value);
      },
    };
  }

  /** A short row of buttons, for small whole-number choices such as slot count. */
  private buildChoice(def: ParamDef): Field {
    const { row, id } = this.buildRow(def);
    const group = el('div', 'field-choice');
    group.id = id;
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', def.label);

    if (def.options) group.classList.add('named');
    if (def.options && def.options.length > 3) group.classList.add('wrap');

    const buttons: HTMLButtonElement[] = [];
    for (let v = def.min; v <= def.max; v += def.step) {
      const button = el('button', '', def.options?.[Math.round((v - def.min) / def.step)] ?? String(v));
      button.type = 'button';
      button.dataset.value = String(v);
      button.setAttribute('role', 'radio');
      button.addEventListener('click', () => this.store.set(def.key, v));
      buttons.push(button);
      group.append(button);
    }
    row.append(group, el('p', 'field-help', def.help));

    return {
      def,
      row,
      show: (value) => {
        for (const button of buttons) button.setAttribute('aria-checked', String(Number(button.dataset.value) === value));
      },
    };
  }
}

/** Decimals a value needs, going by the step it moves in. */
export function format(def: Pick<ParamDef, 'step'>, value: number): string {
  const decimals = (String(def.step).split('.')[1] ?? '').length;
  return value.toFixed(decimals);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
