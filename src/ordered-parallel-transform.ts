import type { TransformCallback } from 'node:stream';

import {
  ParallelTransform,
  type ParallelTransformOptions,
} from './parallel-transform.ts';
import { LinkedListQueue } from './queue/linked-list-queue.ts';

type ResultContainer = {
  data?: never;
  resolved: boolean;
};
export const resultContainerFactory = {
  create: (): ResultContainer => {
    return {
      resolved: false,
    };
  },
};

/** What `maxConcurrency` limits in an OrderedParallelTransform. */
export const ORDERED_MODE = {
  /** Transforms running plus results waiting to be pushed: memory is capped. */
  CONSTANT_MEMORY: 'constant-memory',
  /** Transforms running only: results waiting to be pushed are not capped. */
  CONSTANT_INFLIGHT: 'constant-inflight',
} as const;

export type OrderedMode = (typeof ORDERED_MODE)[keyof typeof ORDERED_MODE];

export type OrderedParallelTransformOptions = ParallelTransformOptions & {
  /** Defaults to `ORDERED_MODE.CONSTANT_MEMORY`. */
  orderedMode?: OrderedMode;
};

/**
 * A parallel transform stream that pushes resolved data
 * in the order the corresponding chunks they originate
 * from were received.
 *
 * Results that are ready before the ones preceding them are held in memory
 * until they can be pushed. `orderedMode` sets what `maxConcurrency` limits:
 *
 * - `ORDERED_MODE.CONSTANT_MEMORY` (default): running transforms plus held
 *   results, so at most `maxConcurrency` results are in memory. A slow chunk
 *   holds back the chunks after it, so the effective concurrency can be lower
 *   than `maxConcurrency` when transform durations vary a lot.
 * - `ORDERED_MODE.CONSTANT_INFLIGHT`: running transforms only, so
 *   `maxConcurrency` transforms keep running, but held results are not capped:
 *   a slow chunk followed by many fast ones makes memory grow with the stream.
 */
export class OrderedParallelTransform extends ParallelTransform {
  #resultsQueue = new LinkedListQueue<ResultContainer>();
  readonly #orderedMode: OrderedMode;
  constructor({
    orderedMode = ORDERED_MODE.CONSTANT_MEMORY,
    ...options
  }: OrderedParallelTransformOptions) {
    super(options);
    this.#orderedMode = orderedMode;
  }

  get orderedMode(): OrderedMode {
    return this.#orderedMode;
  }

  protected isReadyForNextChunk(): boolean {
    if (this.#orderedMode === ORDERED_MODE.CONSTANT_INFLIGHT) {
      return super.isReadyForNextChunk();
    }
    // Every accepted chunk has an entry until its result is pushed.
    return this.#resultsQueue.size() < this._maxConcurrency;
  }

  protected onUserTransformComplete(): TransformCallback {
    const resultContainer = resultContainerFactory.create();
    this.#resultsQueue.enqueue(resultContainer);
    return (error?: Error | null, data?: never): void => {
      this.inflight--;
      if (error) {
        this.emit('error', error);
        return;
      }
      resultContainer.data = data;
      resultContainer.resolved = true;
      this.#pushResolvedDataOrdered();
      if (this.callbacks.transform && this.isReadyForNextChunk()) {
        const done = this.callbacks.transform;
        this.callbacks.transform = undefined;
        done();
      }
      if (this.inflight === 0 && this.callbacks.flush) {
        this.user.flush.call(
          this,
          this.onUserFlushComplete(this.callbacks.flush),
        );
        this.callbacks.flush = undefined;
      }
    };
  }

  /**
   * It pushes only resolved data in the order the corresponding chunks they originate from were received.
   */
  #pushResolvedDataOrdered(): void {
    let current = this.#resultsQueue.peek();
    while (current?.resolved === true) {
      this.#resultsQueue.dequeue();
      this.push(current.data);
      current = this.#resultsQueue.peek();
    }
  }
}
