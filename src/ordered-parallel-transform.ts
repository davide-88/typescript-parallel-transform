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

/**
 * A parallel transform stream that pushes resolved data
 * in the order the corresponding chunks they originate
 * from were received.
 *
 * Results that are ready before the ones preceding them are held in memory
 * until they can be pushed. To cap that memory at `maxConcurrency` results, a
 * new chunk is accepted only once a finished transform lets at least one result
 * be pushed, not as soon as any transform finishes. So a slow chunk holds back
 * the chunks after it, and the effective concurrency can be lower than
 * `maxConcurrency` when transform durations vary a lot.
 *
 * Known issue: the cap is not exact yet. The number of held results does not
 * grow with the stream length, but it can exceed `maxConcurrency`.
 * See https://github.com/davide-88/typescript-parallel-transform/issues/598
 */
export class OrderedParallelTransform extends ParallelTransform {
  #resultsQueue = new LinkedListQueue<ResultContainer>();
  constructor(options: ParallelTransformOptions) {
    super(options);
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
      const pushedDataCount = this.#pushResolvedDataOrdered();
      // The delayed transform callback has to be called only if the data was pushed.
      // Otherwise the transform concurrency would be capped to the max concurrency
      // but the size of the queue would exceed the max concurrency.
      if (this.callbacks.transform && pushedDataCount > 0) {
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
   * @returns The number of pushed data.
   */
  #pushResolvedDataOrdered(): number {
    let pushedDataCount = 0;
    let current = this.#resultsQueue.peek();
    while (current?.resolved === true) {
      this.#resultsQueue.dequeue();
      this.push(current.data);
      pushedDataCount++;
      current = this.#resultsQueue.peek();
    }
    return pushedDataCount;
  }
}
