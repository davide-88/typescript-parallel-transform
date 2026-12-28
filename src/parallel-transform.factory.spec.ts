import { deepEqual, equal, ok } from 'node:assert/strict';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { describe, it } from 'node:test';

import {
  ORDERED_MODE,
  OrderedParallelTransform,
  ParallelTransform,
  parallelTransform,
  promisifiedParallelTransform,
} from './index.ts';
import { collect } from './utils/stream/collect.ts';

describe('Given parallelTransform factory', () => {
  describe('When ordered is false', () => {
    it('should create a ParallelTransform that processes data', async () => {
      const result: number[] = [];
      const transform = parallelTransform({
        objectMode: true,
        ordered: false,
        transform: (chunk: number, _, callback) => callback(null, chunk * 2),
      });
      ok(transform instanceof ParallelTransform);
      equal(transform.maxConcurrency, 16);
      equal(transform.rateLimit, undefined);
      await pipeline(Readable.from([1, 2, 3]), transform, collect(result));
      deepEqual(result, [2, 4, 6]);
    });
  });

  describe('When ordered is true', () => {
    it('should create an OrderedParallelTransform that preserves order', async () => {
      const result: number[] = [];
      const transform = parallelTransform({
        objectMode: true,
        ordered: true,
        transform: (chunk: number, _, callback) => callback(null, chunk * 2),
      });
      ok(transform instanceof OrderedParallelTransform);
      equal(transform.maxConcurrency, 16);
      equal(transform.rateLimit, undefined);
      equal(transform.orderedMode, ORDERED_MODE.CONSTANT_MEMORY);
      await pipeline(Readable.from([1, 2, 3]), transform, collect(result));
      deepEqual(result, [2, 4, 6]);
    });

    it('should pass orderedMode to the OrderedParallelTransform', () => {
      const transform = parallelTransform({
        objectMode: true,
        ordered: true,
        orderedMode: ORDERED_MODE.CONSTANT_INFLIGHT,
      });
      ok(transform instanceof OrderedParallelTransform);
      equal(transform.orderedMode, ORDERED_MODE.CONSTANT_INFLIGHT);
    });
  });

  describe('When ordered is only known at runtime', () => {
    // Type-level check: a plain boolean is still accepted without orderedMode.
    const create = (ordered: boolean) =>
      parallelTransform({ objectMode: true, ordered });

    it('should create the matching transform', () => {
      ok(create(true) instanceof OrderedParallelTransform);
      ok(!(create(false) instanceof OrderedParallelTransform));
    });
  });

  describe('When orderedMode is passed with ordered false', () => {
    it('should be rejected by the type checker', () => {
      const transform = parallelTransform({
        objectMode: true,
        ordered: false,
        // @ts-expect-error: orderedMode only applies to ordered transforms
        orderedMode: ORDERED_MODE.CONSTANT_INFLIGHT,
      });
      ok(!(transform instanceof OrderedParallelTransform));
    });
  });
});

describe('Given parallelTransform factory with rateLimit', () => {
  describe('When ordered is false', () => {
    it('should create a ParallelTransform with rate limiting', async () => {
      const result: number[] = [];
      const transform = parallelTransform({
        objectMode: true,
        ordered: false,
        rateLimit: { maxPerWindow: 10 },
        transform: (chunk: number, _, callback) => callback(null, chunk * 2),
      });
      ok(transform instanceof ParallelTransform);
      equal(transform.maxConcurrency, 16);
      deepEqual(transform.rateLimit, { maxPerWindow: 10, windowMs: 1_000 });
      await pipeline(Readable.from([1, 2, 3]), transform, collect(result));
      deepEqual(result, [2, 4, 6]);
    });
  });

  describe('When ordered is true', () => {
    it('should create an OrderedParallelTransform with rate limiting', async () => {
      const result: number[] = [];
      const transform = parallelTransform({
        objectMode: true,
        ordered: true,
        rateLimit: { maxPerWindow: 10 },
        transform: (chunk: number, _, callback) => callback(null, chunk * 2),
      });
      ok(transform instanceof OrderedParallelTransform);
      equal(transform.maxConcurrency, 16);
      deepEqual(transform.rateLimit, { maxPerWindow: 10, windowMs: 1_000 });
      await pipeline(Readable.from([1, 2, 3]), transform, collect(result));
      deepEqual(result, [2, 4, 6]);
    });
  });
});

describe('Given promisifiedParallelTransform factory with rateLimit', () => {
  it('should pass rateLimit through to the transform', async () => {
    const result: number[] = [];
    const transform = promisifiedParallelTransform<number, number>({
      objectMode: true,
      ordered: false,
      rateLimit: { maxPerWindow: 10 },
      transform: (chunk: number) => chunk * 2,
    });
    equal(transform.maxConcurrency, 16);
    deepEqual(transform.rateLimit, { maxPerWindow: 10, windowMs: 1_000 });
    await pipeline(Readable.from([1, 2, 3]), transform, collect(result));
    deepEqual(result, [2, 4, 6]);
  });
});

describe('Given promisifiedParallelTransform factory', () => {
  describe('When transform is a sync function that returns a value', () => {
    it('should transform data and push results', async () => {
      const result: number[] = [];
      const transform = promisifiedParallelTransform<number, number>({
        objectMode: true,
        ordered: false,
        transform: (chunk: number) => chunk * 2,
      });
      await pipeline(Readable.from([1, 2, 3]), transform, collect(result));
      deepEqual(result, [2, 4, 6]);
    });
  });

  describe('When transform is an async function that resolves', () => {
    it('should transform data asynchronously and push results', async () => {
      const result: number[] = [];
      const transform = promisifiedParallelTransform<number, number>({
        objectMode: true,
        ordered: false,
        transform: async (chunk: number) => chunk * 2,
      });
      await pipeline(Readable.from([1, 2, 3]), transform, collect(result));
      deepEqual(result, [2, 4, 6]);
    });
  });

  describe('When transform is a sync function that throws', () => {
    it('should propagate the error through the pipeline', async () => {
      const error = new Error('sync-transform-error');
      const transform = promisifiedParallelTransform<number, number>({
        objectMode: true,
        ordered: false,
        transform: () => {
          throw error;
        },
      });
      try {
        await pipeline(Readable.from([1]), transform, collect([]));
        ok(false, 'Expected pipeline to throw');
      } catch (e) {
        deepEqual(e, error);
      }
    });
  });

  describe('When transform is an async function that rejects', () => {
    it('should propagate the rejection through the pipeline', async () => {
      const error = new Error('async-transform-error');
      const transform = promisifiedParallelTransform<number, number>({
        objectMode: true,
        ordered: false,
        transform: async () => {
          throw error;
        },
      });
      try {
        await pipeline(Readable.from([1]), transform, collect([]));
        ok(false, 'Expected pipeline to throw');
      } catch (e) {
        deepEqual(e, error);
      }
    });
  });

  describe('When ordered is true', () => {
    it('should preserve output order', async () => {
      const result: number[] = [];
      const transform = promisifiedParallelTransform<number, number>({
        objectMode: true,
        ordered: true,
        transform: (chunk: number) => chunk * 2,
      });
      ok(transform instanceof OrderedParallelTransform);
      await pipeline(Readable.from([1, 2, 3]), transform, collect(result));
      deepEqual(result, [2, 4, 6]);
    });

    it('should pass orderedMode to the OrderedParallelTransform', () => {
      const transform = promisifiedParallelTransform<number, number>({
        objectMode: true,
        ordered: true,
        orderedMode: ORDERED_MODE.CONSTANT_INFLIGHT,
        transform: (chunk: number) => chunk * 2,
      });
      ok(transform instanceof OrderedParallelTransform);
      equal(transform.orderedMode, ORDERED_MODE.CONSTANT_INFLIGHT);
    });
  });

  describe('When orderedMode is passed with ordered false', () => {
    it('should be rejected by the type checker', () => {
      const transform = promisifiedParallelTransform<number, number>({
        objectMode: true,
        ordered: false,
        // @ts-expect-error: orderedMode only applies to ordered transforms
        orderedMode: ORDERED_MODE.CONSTANT_INFLIGHT,
        transform: (chunk: number) => chunk * 2,
      });
      ok(!(transform instanceof OrderedParallelTransform));
    });
  });
});
