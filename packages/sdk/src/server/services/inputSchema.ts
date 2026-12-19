/**
 * Checking a query's or mutation's input (spec `dataHooks.md` section 3.1). Takes any Standard
 * Schema v1 (zod 3.24+, valibot 1, arktype 2) or a plain function that throws to refuse, so no
 * schema library becomes a dependency here. The interface below is the published one from
 * https://standardschema.dev, which is meant to be copied.
 */

export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => StandardResult<Output> | Promise<StandardResult<Output>>;
    readonly types?: { readonly input: Input; readonly output: Output } | undefined;
  };
}

type StandardResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<StandardIssue> };

interface StandardIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

/** What `input` may be on a query or mutation. */
export type InputSpec = StandardSchemaV1<any, any> | ((raw: any) => unknown);

/** The checked input's type: the schema's output, the function's return, or `undefined`. */
export type InputOf<S> = S extends StandardSchemaV1<any, infer O>
  ? O
  : S extends (raw: any) => infer O
    ? Awaited<O>
    : undefined;

/** One refused field, as the browser sees it. `path` is dotted, `''` for the whole input. */
export interface InputIssue {
  path: string;
  message: string;
}

export type CheckedInput = { ok: true; value: unknown } | { ok: false; issues: InputIssue[] };

export async function checkInput(spec: InputSpec | undefined, raw: unknown): Promise<CheckedInput> {
  if (spec === undefined) {
    return raw === undefined || raw === null
      ? { ok: true, value: undefined }
      : { ok: false, issues: [{ path: '', message: 'This takes no input.' }] };
  }

  // A Standard Schema first: arktype's schemas are functions that also carry '~standard'.
  if (!isStandardSchema(spec)) {
    try {
      return { ok: true, value: await spec(raw) };
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : 'The input was refused.';
      return { ok: false, issues: [{ path: '', message }] };
    }
  }

  const result = await spec['~standard'].validate(raw);
  if (result.issues) {
    return { ok: false, issues: result.issues.map((i) => ({ path: dotted(i.path), message: i.message })) };
  }
  return { ok: true, value: result.value };
}

function isStandardSchema(spec: InputSpec): spec is StandardSchemaV1<any, any> {
  return (typeof spec === 'object' || typeof spec === 'function') && spec !== null && '~standard' in spec;
}

function dotted(path: StandardIssue['path']): string {
  if (!path) return '';
  return path.map((p) => String(typeof p === 'object' && p !== null ? p.key : p)).join('.');
}
