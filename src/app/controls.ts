import type { Schema, SchemaIssue, SchemaParamDef } from '../core/index.ts';
import type { DesignStore } from './state.ts';

type Numbers<P> = { [K in keyof P]: number };

interface Field<P> {
  def: SchemaParamDef<P>;
  row: HTMLElement;
  /** Push a value from the store into the inputs. */
  show(value: number): void;
}

export interface ControlsOptions<P> {
  schema: Schema<P>;
  /** A line of explanation under each group's title. */
  notes: Record<string, string>;
  /** Groups that start opened. */
  open: readonly string[];
}

/** Whole-number parameters with more values than this get a slider instead of a row of buttons. */
const MOST_BUTTONS = 6;

/** Builds the parameter form from a model's schema and keeps it in step with the store. */
export class Controls<P extends Numbers<P>> {
  private readonly fields = new Map<keyof P & string, Field<P>>();
  private readonly schema: Schema<P>;

  constructor(
    private readonly form: HTMLFormElement,
    private readonly store: DesignStore<P>,
    private readonly options: ControlsOptions<P>,
  ) {
    this.schema = options.schema;
    form.addEventListener('submit', (event) => event.preventDefault());
    for (const group of this.schema.groups) form.append(this.buildGroup(group));
    this.sync(store.get());
    store.subscribe((params) => this.sync(params));
  }

  setAdvanced(show: boolean): void {
    this.form.classList.toggle('show-advanced', show);
  }

  /** Mark the fields each issue points at. */
  setIssues(issues: SchemaIssue<P>[]): void {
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

  private sync(params: P): void {
    for (const [key, field] of this.fields) {
      field.show(params[key]);
      // Fields that do nothing in the current design are put away.
      field.row.hidden = field.def.showIf ? !field.def.showIf(params) : false;
      field.row.classList.toggle('changed', Math.abs(params[key] - this.schema.defaults[key]) > 1e-9);
    }
  }

  private set(key: keyof P & string, value: number): void {
    this.store.set(key, value);
  }

  private buildGroup(group: string): HTMLElement {
    const details = el('details', 'group');
    details.open = this.options.open.includes(group);
    const summary = el('summary');
    summary.append(el('span', 'group-title', group), el('span', 'group-note', this.options.notes[group] ?? ''));
    details.append(summary);
    for (const def of this.schema.defs.filter((d) => d.group === group)) {
      const few = (def.max - def.min) / def.step < MOST_BUTTONS;
      const field = def.integer && few ? this.buildChoice(def) : this.buildSlider(def);
      this.fields.set(def.key, field);
      details.append(field.row);
    }
    return details;
  }

  private buildRow(def: SchemaParamDef<P>): { row: HTMLElement; head: HTMLElement; id: string } {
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
    reset.addEventListener('click', () => this.set(def.key, def.default));

    head.append(label, reset);
    row.append(head);
    return { row, head, id };
  }

  private buildSlider(def: SchemaParamDef<P>): Field<P> {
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

    range.addEventListener('input', () => this.set(def.key, Number(range.value)));
    // While typing, apply values that are already valid; tidy the rest on commit.
    number.addEventListener('input', () => {
      const v = Number(number.value);
      if (number.value.trim() !== '' && Number.isFinite(v) && v >= def.min && v <= def.max) this.set(def.key, v);
    });
    number.addEventListener('change', () => {
      const v = Number(number.value);
      if (number.value.trim() !== '' && Number.isFinite(v)) this.set(def.key, v);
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
  private buildChoice(def: SchemaParamDef<P>): Field<P> {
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
      button.addEventListener('click', () => this.set(def.key, v));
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
export function format(def: { step: number }, value: number): string {
  const decimals = (String(def.step).split('.')[1] ?? '').length;
  return value.toFixed(decimals);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
