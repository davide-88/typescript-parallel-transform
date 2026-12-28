import { deepEqual, equal, ok } from 'node:assert/strict';
import { Readable, type TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { describe, it, type TestContext } from 'node:test';

import {
  ORDERED_MODE,
  OrderedParallelTransform,
  type OrderedMode,
} from './ordered-parallel-transform.ts';
import { AsyncIdentity } from './utils/async-identity.ts';
import { eventsSimulation } from './utils/events-simulation.ts';
import { collect } from './utils/stream/collect.ts';

describe('Given OrderedParallelTransform with rateLimit', () => {
  it('should limit transform calls per window and preserve input order', async context => {
    context.mock.timers.enable({ apis: ['setInterval'] });
    const callTimestamps: number[] = [];
    let currentTime = 0;
    const result: number[] = [];

    const pipelinePromise = pipeline(
      Readable.from([1, 2, 3, 4]),
      new OrderedParallelTransform({
        objectMode: true,
        rateLimit: { maxPerWindow: 2 },
        transform: (
          chunk: number,
          _: BufferEncoding,
          done: TransformCallback,
        ) => {
          callTimestamps.push(currentTime);
          done(null, chunk);
        },
      }),
      collect(result),
    );

    // First 2 should fire immediately (window 0)
    await new Promise(r => process.nextTick(r));
    equal(callTimestamps.length, 2);

    // Tick the interval to release the next window
    currentTime = 1000;
    context.mock.timers.tick(1000);
    await new Promise(r => process.nextTick(r));

    await pipelinePromise;
    deepEqual(callTimestamps, [0, 0, 1000, 1000]);
    // Order should be preserved
    deepEqual(result, [1, 2, 3, 4]);
  });
});

describe('Given OrderedParallelTransform', () => {
  describe('When creating a new instance in a synchronous pipeline of objects', () => {
    describe('When no error occurs in the transform or flush function', () => {
      const testCases: {
        description: string;
        input: number[];
        transform: (
          chunk: number,
          _: BufferEncoding,
          done: TransformCallback,
        ) => void;
        expected: {
          result: number[];
          transform: {
            callCount: number;
          };
        };
      }[] = [
        {
          description:
            'When input is an empty array, it should return an empty array',
          input: [],
          transform: (
            chunk: number,
            _: BufferEncoding,
            done: TransformCallback,
          ) => {
            done(null, chunk);
          },
          expected: {
            result: [],
            transform: {
              callCount: 0,
            },
          },
        },
        {
          description:
            'When input is [1] and transform doubles the input entries, it should return a [2]',
          input: [1],
          transform: (
            chunk: number,
            _: BufferEncoding,
            done: TransformCallback,
          ) => {
            done(null, chunk * 2);
          },
          expected: {
            result: [2],
            transform: {
              callCount: 1,
            },
          },
        },
        {
          description:
            'When input is [1,2] and transform doubles the input entries, it should return a [2,4]',
          input: [1, 2],
          transform: (
            chunk: number,
            _: BufferEncoding,
            done: TransformCallback,
          ): void => {
            done(null, chunk * 2);
          },
          expected: {
            result: [2, 4],
            transform: {
              callCount: 2,
            },
          },
        },
      ];

      for (const { input, expected, description, transform } of testCases) {
        it(description, async context => {
          const result: never[] = [];
          const transformMock =
            context.mock.fn<
              (
                chunk: number,
                _: BufferEncoding,
                done: TransformCallback,
              ) => void
            >(transform);
          const flushMock = context.mock.fn((done: TransformCallback) =>
            done(),
          );
          await pipeline(
            Readable.from(input),
            new OrderedParallelTransform({
              objectMode: true,
              transform: transformMock,
              flush: flushMock,
            }),
            collect(result),
          );
          deepEqual(result, expected.result);
          equal(transformMock.mock.callCount(), expected.transform.callCount);
          equal(flushMock.mock.callCount(), 1);
        });
      }
    });

    describe('When an error occurs in the transform or flush function', () => {
      const testCases = [
        {
          description:
            'When input is an empty array, it should return an empty array since the transform function is never called',
          input: [],
          transform: (
            chunk: number,
            _: BufferEncoding,
            done: TransformCallback,
          ) => {
            done(new Error('some-error'), chunk);
          },
          flush: (done: TransformCallback) => {
            done();
          },
          expected: {
            result: [],
            transform: {
              callCount: 0,
            },
            error: undefined,
          },
        },
        {
          description:
            'When input is [1] and the transform function passes an error to the callback, it should throw the same error',
          input: [1],
          transform: (
            chunk: number,
            _: BufferEncoding,
            done: TransformCallback,
          ) => {
            done(new Error('some-error'), chunk);
          },
          flush: (done: TransformCallback) => {
            done();
          },
          expected: {
            result: ['does-not-matter-since-transform-throws'],
            transform: {
              callCount: 1,
            },
            error: new Error('some-error'),
          },
        },
        {
          description:
            'When input is [1] and the flush function passes an error to the callback, it should throw the same error',
          input: [1],
          transform: (
            chunk: number,
            _: BufferEncoding,
            done: TransformCallback,
          ) => {
            done(null, chunk);
          },
          flush: (done: TransformCallback) => {
            done(new Error('some-error'));
          },
          expected: {
            result: ['does-not-matter-since-transform-throws'],
            transform: {
              callCount: 1,
            },
            error: new Error('some-error'),
          },
        },
      ];

      for (const {
        input,
        expected,
        description,
        transform,
        flush,
      } of testCases) {
        it(description, async context => {
          const result: never[] = [];
          const transformMock = context.mock.fn(transform);
          const flushMock = context.mock.fn(flush);
          try {
            await pipeline(
              Readable.from(input),
              new OrderedParallelTransform({
                objectMode: true,
                transform: transformMock,
                flush: flushMock,
              }),
              collect(result),
            );
            deepEqual(result, expected.result);
            equal(transformMock.mock.callCount(), expected.transform.callCount);
            equal(flushMock.mock.callCount(), 1);
          } catch (error) {
            deepEqual(error, expected.error);
          }
        });
      }
    });
  });

  describe('When creating a new instance in an asynchronous pipeline of objects', () => {
    // Built per run: the Readable inputs can only be consumed once.
    const createTestCases = () => [
      {
        description:
          'When input is an empty array, it should return an empty array',
        input: Readable.from([]),
        eventsDuration: [],
        maxConcurrency: 16,
        expected: {
          result: [],
          transform: {
            callCount: 0,
          },
        },
      },
      {
        description:
          'When input is [1] and transform is an async identity that takes 1000ms, ' +
          'it should return [1]',
        input: Readable.from([1]),
        eventsDuration: [1000],
        maxConcurrency: 16,
        expected: {
          result: [1],
          transform: {
            callCount: 1,
          },
        },
      },
      {
        description:
          'When input is [1,2] and transform is an async identity that takes' +
          '1000ms and 1000ms respectively, ' +
          'it should return [1,2]',
        input: Readable.from([1, 2]),
        eventsDuration: [1000, 1000],
        maxConcurrency: 16,
        expected: {
          result: [1, 2],
          transform: {
            callCount: 2,
          },
        },
      },
      {
        description:
          'When input is [1,2] and transform is an async identity that takes ' +
          '1000ms and 100ms respectively, ' +
          'it should return [1,2] (input order is preserved)',
        input: Readable.from([1, 2]),
        eventsDuration: [1000, 100],
        maxConcurrency: 16,
        expected: {
          result: [1, 2],
          transform: {
            callCount: 2,
          },
        },
      },
      {
        description:
          'When input is [1,2] and transform is an async identity that takes ' +
          '1000ms and 100ms respectively and concurrency is capped to 1, ' +
          'it should return [1,2] (order is preserved since max concurrency is 1)',
        input: Readable.from([1, 2]),
        eventsDuration: [1000, 100],
        maxConcurrency: 1,
        expected: {
          result: [1, 2],
          transform: {
            callCount: 2,
          },
        },
      },
      {
        description:
          'When input is [1,2] and transform is an async identity that takes ' +
          '100ms and 1000ms respectively and concurrency is capped to 1, ' +
          'it should return [1,2] (order is preserved since max concurrency is 1)',
        input: Readable.from([1, 2]),
        eventsDuration: [100, 1000],
        maxConcurrency: 1,
        expected: {
          result: [1, 2],
          transform: {
            callCount: 2,
          },
        },
      },
      {
        description:
          'When input is [1,2,3] and transform is an async identity that takes ' +
          '100ms, 200ms and 1000ms respectively, ' +
          'it should return [1,2,3] (according to computational order)',
        input: Readable.from([1, 2, 3]),
        eventsDuration: [100, 200, 1000],
        maxConcurrency: 16,
        expected: {
          result: [1, 2, 3],
          transform: {
            callCount: 3,
          },
        },
      },
      {
        description:
          'When input is [1,2,3] and transform is an async identity that takes ' +
          '1000ms, 200ms and 100ms respectively, ' +
          'it should return [1,2,3] (input order is preserved)',
        input: Readable.from([1, 2, 3]),
        eventsDuration: [1000, 200, 100],
        maxConcurrency: 16,
        expected: {
          result: [1, 2, 3],
          transform: {
            callCount: 3,
          },
        },
      },
      {
        description:
          'When input is [1,2,3] and transform is an async identity that takes ' +
          '1000ms, 200ms and 100ms respectively and concurrency is capped to 1, ' +
          'it should return [1,2,3] (order is preserved since max concurrency is 1)',
        input: Readable.from([1, 2, 3]),
        eventsDuration: [1000, 200, 100],
        maxConcurrency: 1,
        expected: {
          result: [1, 2, 3],
          transform: {
            callCount: 3,
          },
        },
      },
      {
        description:
          'When input is [1,2,3] and transform is an async identity that takes ' +
          '1000ms, 200ms and 100ms respectively and concurrency is capped to 2, ' +
          'it should return [1,2,3] (order is preserved)',
        input: Readable.from([1, 2, 3]),
        eventsDuration: [1000, 200, 100],
        maxConcurrency: 2,
        expected: {
          result: [1, 2, 3],
          transform: {
            callCount: 3,
          },
        },
      },
      {
        description:
          'When input is [1,2,3] and transform is an async identity that takes ' +
          '1000ms, 800ms and 300ms respectively and concurrency is capped to 2, ' +
          'it should return [1,2,3] (order is preserved)',
        input: Readable.from([1, 2, 3]),
        eventsDuration: [1000, 800, 300],
        maxConcurrency: 2,
        expected: {
          result: [1, 2, 3],
          transform: {
            callCount: 3,
          },
        },
      },
      {
        description:
          'When input is [1,2,3] and transform is an async identity that takes ' +
          '1000ms, 800ms and 300ms respectively and concurrency is capped to 3, ' +
          'it should return [1,2,3] (order is preserved)',
        input: Readable.from([1, 2, 3]),
        eventsDuration: [1000, 800, 300],
        maxConcurrency: 3,
        expected: {
          result: [1, 2, 3],
          transform: {
            callCount: 3,
          },
        },
      },
      {
        description:
          'When input is [1,2,3] and transform is an async identity that takes ' +
          '200ms, 100ms and 1000ms respectively, ' +
          'it should return [1,2,3] (input order is preserved)',
        input: Readable.from([1, 2, 3]),
        eventsDuration: [200, 100, 1000],
        expected: {
          result: [1, 2, 3],
          transform: {
            callCount: 3,
          },
        },
      },
      {
        description:
          'When input is an async generator that never yields, it should return []',
        input: async function* (this: void): AsyncGenerator<number, void> {},
        eventsDuration: [],
        expected: {
          result: [],
          transform: {
            callCount: 0,
          },
        },
      },
      {
        description:
          'When input is an async generator that yields [1] ' +
          'and transform is an async identity that takes 1000ms,' +
          'it should return [1]',
        input: async function* (this: void): AsyncGenerator<number, void> {
          yield 1;
        },
        eventsDuration: [1000],
        expected: {
          result: [1],
          transform: {
            callCount: 1,
          },
        },
      },
      {
        description:
          'When input is an async generator that yields [1,2] ' +
          'and transform is an async identity that takes 100ms, 1000ms respectively, ' +
          'it should return [1,2]',
        input: async function* (this: void): AsyncGenerator<number, void> {
          for (let i = 1; i <= 2; i++) yield i;
        },
        eventsDuration: [100, 1000],
        expected: {
          result: [1, 2],
          transform: {
            callCount: 2,
          },
        },
      },
      {
        description:
          'When input is an async generator that yields [1,2] ' +
          'and transform is an async identity that takes 1000ms, 100ms respectively, ' +
          'it should return [1,2]',
        input: async function* (this: void): AsyncGenerator<number, void> {
          for (let i = 1; i <= 2; i++) yield i;
        },
        eventsDuration: [1000, 100],
        expected: {
          result: [1, 2],
          transform: {
            callCount: 2,
          },
        },
      },
    ];

    for (const orderedMode of Object.values(ORDERED_MODE)) {
      describe(`When orderedMode is ${orderedMode}`, () => {
        for (const {
          input,
          expected,
          description,
          eventsDuration,
          maxConcurrency = 16,
        } of createTestCases()) {
          it(description, async context => {
            const result: never[] = [];
            const asyncTransform = new AsyncIdentity(eventsDuration);
            const transformMock = context.mock.method(
              asyncTransform,
              'transform',
            );
            const flushMock = context.mock.fn((done: TransformCallback) =>
              done(),
            );
            context.mock.timers.enable({ apis: ['setTimeout'] });
            const pipelinePromise = pipeline(
              input,
              new OrderedParallelTransform({
                objectMode: true,
                maxConcurrency,
                orderedMode,
                transform: (
                  chunk: number,
                  bufferEncoding: BufferEncoding,
                  done: TransformCallback,
                ) => {
                  asyncTransform.transform(chunk, bufferEncoding, done);
                },
                flush: flushMock,
              }),
              collect(result),
            );
            eventsSimulation.simulate(
              { eventsDuration, maxConcurrency, ordered: true, orderedMode },
              context,
            );
            await pipelinePromise;
            deepEqual(result, expected.result);
            equal(transformMock.mock.callCount(), expected.transform.callCount);
            equal(flushMock.mock.callCount(), 1);
            ok(
              asyncTransform.getMaxConcurrentCalls() <= maxConcurrency,
              `measured max concurrency ${asyncTransform.getMaxConcurrentCalls()} when ${
                maxConcurrency
              } was expected`,
            );
            context.mock.timers.reset();
          });
        }
      });
    }
  });
});

/**
 * Runs `eventsDuration.length` chunks through an OrderedParallelTransform and
 * measures the most results it held at once: transforms started but whose
 * result has not been pushed yet.
 */
const measureHeldResults = async (
  context: TestContext,
  eventsDuration: number[],
  maxConcurrency: number,
  orderedMode: OrderedMode,
): Promise<{ maxHeld: number; result: number[] }> => {
  const result: number[] = [];
  const asyncTransform = new AsyncIdentity<number>(eventsDuration);
  let startedCount = 0;
  let maxHeld = 0;
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const stream = new OrderedParallelTransform({
    objectMode: true,
    maxConcurrency,
    orderedMode,
    transform: (
      chunk: number,
      bufferEncoding: BufferEncoding,
      done: TransformCallback,
    ) => {
      startedCount++;
      maxHeld = Math.max(maxHeld, startedCount - pushMock.mock.callCount());
      asyncTransform.transform(chunk, bufferEncoding, done);
    },
  });
  const pushMock = context.mock.method(stream, 'push');
  const pipelinePromise = pipeline(
    Readable.from(eventsDuration.map((_, index) => index)),
    stream,
    collect(result),
  );
  eventsSimulation.simulate(
    { eventsDuration, maxConcurrency, ordered: true, orderedMode },
    context,
  );
  await pipelinePromise;
  context.mock.timers.reset();
  return { maxHeld, result };
};

describe('Given OrderedParallelTransform orderedMode', () => {
  it('should default to constant memory', () => {
    equal(
      new OrderedParallelTransform({ objectMode: true }).orderedMode,
      ORDERED_MODE.CONSTANT_MEMORY,
    );
  });

  describe('When orderedMode is constant memory', () => {
    it('should hold at most maxConcurrency results, waiting ones included', async context => {
      // #2 finishes first but waits for #0 and #1: it still takes a slot.
      const { maxHeld, result } = await measureHeldResults(
        context,
        [5, 10, 1, 10, 10],
        3,
        ORDERED_MODE.CONSTANT_MEMORY,
      );
      equal(maxHeld, 3);
      deepEqual(result, [0, 1, 2, 3, 4]);
    });
  });

  describe('When orderedMode is constant inflight', () => {
    it('should keep maxConcurrency transforms running and hold every waiting result', async context => {
      // A slow first chunk: the fast ones keep running and their results pile up.
      const eventsDuration = [100, ...Array.from({ length: 10 }, () => 1)];
      const { maxHeld, result } = await measureHeldResults(
        context,
        eventsDuration,
        2,
        ORDERED_MODE.CONSTANT_INFLIGHT,
      );
      equal(maxHeld, 11);
      deepEqual(
        result,
        eventsDuration.map((_, index) => index),
      );
    });
  });
});
