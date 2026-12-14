/**
 * What a model's parameter schema is made of, whichever model it is.
 *
 * A schema is the single source of truth for a model's parameters: the web UI
 * builds its controls from it, the CLI reads defaults from it, and URLs
 * serialise against it. All lengths are millimetres, angles are degrees.
 */

export interface ParamDef<P> {
  key: keyof P & string;
  label: string;
  group: string;
  unit: 'mm' | '°' | '';
  min: number;
  max: number;
  step: number;
  default: number;
  help: string;
  integer?: boolean;
  /** Names for the values of a whole-number choice, in order from `min`. */
  options?: readonly string[];
  /** Hidden behind the "fine tuning" disclosure in the UI. */
  advanced?: boolean;
  /** When given, the UI only offers this parameter while it has an effect. */
  showIf?: (params: P) => boolean;
}

/** Something about a parameter set that will not work, or may not. */
export interface SchemaIssue<P> {
  level: 'error' | 'warning';
  message: string;
  keys: (keyof P & string)[];
}

export interface Schema<P> {
  defs: readonly ParamDef<P>[];
  groups: readonly string[];
  defaults: P;
  def(key: keyof P & string): ParamDef<P>;
  /**
   * Coerce arbitrary input into a complete, in-range parameter set. Unknown
   * keys are dropped and missing or non-numeric values fall back to defaults,
   * so this is safe to call on URL input.
   */
  normalize(input?: object): P;
  /** Only the values that differ from the defaults, for compact URLs and files. */
  diff(params: P): Partial<P>;
}

export function defineSchema<P extends { [K in keyof P]: number }>(
  defs: readonly ParamDef<P>[],
  groups: readonly string[],
): Schema<P> {
  const defaults = Object.fromEntries(defs.map((d) => [d.key, d.default])) as unknown as P;
  const byKey = new Map(defs.map((d) => [d.key, d]));

  return {
    defs,
    groups,
    defaults,
    def(key) {
      const def = byKey.get(key);
      if (!def) throw new Error(`Unknown parameter: ${key}`);
      return def;
    },
    normalize(input = {}) {
      const source = input as Record<string, unknown>;
      const out = { ...defaults } as Record<string, number>;
      for (const def of defs) {
        const raw = source[def.key];
        const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
        if (typeof n !== 'number' || !Number.isFinite(n)) continue;
        let v = Math.min(def.max, Math.max(def.min, n));
        if (def.integer) v = Math.round(v);
        out[def.key] = v;
      }
      return out as unknown as P;
    },
    diff(params) {
      const out: Partial<P> = {};
      for (const def of defs) {
        if (Math.abs(params[def.key] - def.default) > 1e-9) out[def.key] = params[def.key];
      }
      return out;
    },
  };
}

/** Whether two parameter sets of the same model are the same design. */
export function sameParams<P extends { [K in keyof P]: number }>(a: P, b: P): boolean {
  return (Object.keys(a) as (keyof P)[]).every((key) => Math.abs(a[key] - b[key]) < 1e-9);
}
