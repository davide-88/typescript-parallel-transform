/** The median of `values`, in any order. Throws on an empty list. */
export const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  const lower = sorted.length % 2 === 1 ? upper : sorted[middle - 1];
  if (upper === undefined || lower === undefined) {
    throw new Error('Cannot compute the median of an empty list');
  }
  return (lower + upper) / 2;
};
