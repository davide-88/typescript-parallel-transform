/**
 * Whether a CLI option value is unusable: absent, or given with an empty value
 * (e.g. `--out=`). Narrows the value to `string` when it returns `false`.
 */
export const isMissing = (value: string | undefined): value is undefined | '' =>
  value === undefined || value === '';
