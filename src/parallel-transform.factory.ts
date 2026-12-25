import type { TransformCallback } from 'node:stream';

import {
  OrderedParallelTransform,
  type OrderedMode,
} from './ordered-parallel-transform.ts';
import {
  ParallelTransform,
  type ParallelTransformOptions,
} from './parallel-transform.ts';

/** `orderedMode` only applies to (and is only accepted for) ordered transforms. */
export type OrderingOptions =
  { ordered: false } | { ordered: true; orderedMode?: OrderedMode };

export type CreateParallelTransformOptions = ParallelTransformOptions &
  OrderingOptions;

export interface AsyncTransform<Input, Output> {
  (input: Input, encoding: BufferEncoding): Promise<Output>;
}

export interface SyncTransform<Input, Output> {
  (input: Input, encoding: BufferEncoding): Output;
}

export type CreatePromisifiedParallelTransformOptions<Input, Output> = Omit<
  ParallelTransformOptions,
  'transform'
> & {
  transform: AsyncTransform<Input, Output> | SyncTransform<Input, Output>;
} & OrderingOptions;

export const parallelTransform = ({
  ordered,
  ...options
}: CreateParallelTransformOptions): ParallelTransform =>
  ordered
    ? new OrderedParallelTransform(options)
    : new ParallelTransform(options);

export const promisifiedParallelTransform = <Input, Output>(
  options: CreatePromisifiedParallelTransformOptions<Input, Output>,
): ParallelTransform => {
  const { transform, ...rest } = options;
  return parallelTransform({
    ...rest,
    transform: (
      chunk: Input,
      encoding: BufferEncoding,
      done: TransformCallback,
    ) => {
      try {
        const transformed = transform(chunk, encoding);
        if (transformed instanceof Promise) {
          transformed
            .then(projected => {
              done(null, projected);
            })
            .catch((error: unknown) => {
              done(error as Error | null | undefined);
            });
          return;
        }
        done(null, transformed);
      } catch (e) {
        done(e as Error | null | undefined);
      }
    },
  });
};
