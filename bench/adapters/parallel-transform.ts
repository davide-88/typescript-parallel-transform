import type {
  Transform,
  TransformCallback,
  TransformOptions,
} from 'node:stream';
import parallel from 'parallel-transform';

/**
 * Adapter exposing the `parallel-transform` npm package through the same
 * factories as this library, so the benchmark scenarios can run against both.
 * Features the package lacks (rate limiting) are rejected rather than ignored.
 */
export const capabilities = { rateLimit: false };

const DEFAULT_MAX_CONCURRENCY = 16;

type AdapterOptions = TransformOptions & {
  ordered: boolean;
  maxConcurrency?: number;
  rateLimit?: unknown;
};

const assertSupported = ({ rateLimit }: AdapterOptions): void => {
  if (rateLimit) {
    throw new Error('parallel-transform does not support rateLimit');
  }
};

export const parallelTransform = (
  options: AdapterOptions & {
    transform: (
      chunk: never,
      encoding: BufferEncoding,
      done: TransformCallback,
    ) => void;
  },
): Transform => {
  assertSupported(options);
  const {
    ordered,
    maxConcurrency = DEFAULT_MAX_CONCURRENCY,
    objectMode,
    transform,
  } = options;
  const stream: Transform = parallel(
    maxConcurrency,
    { ordered, objectMode },
    (chunk, done) =>
      transform.call(stream, chunk as never, 'buffer' as BufferEncoding, done),
  );
  return stream;
};

export const promisifiedParallelTransform = <Input, Output>(
  options: AdapterOptions & {
    transform: (
      input: Input,
      encoding: BufferEncoding,
    ) => Promise<Output> | Output;
  },
): Transform => {
  const { transform, ...rest } = options;
  // Same promise handling as the library's own factory, so both sides pay the
  // same overhead for the promisified scenarios.
  return parallelTransform({
    ...rest,
    transform: (chunk: Input, encoding, done) => {
      try {
        const transformed = transform(chunk, encoding);
        if (transformed instanceof Promise) {
          transformed.then(projected => done(null, projected)).catch(done);
          return;
        }
        done(null, transformed);
      } catch (e) {
        done(e as Error);
      }
    },
  });
};
