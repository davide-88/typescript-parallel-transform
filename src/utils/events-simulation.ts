import type { TestContext } from 'node:test';

import {
  ORDERED_MODE,
  type OrderedMode,
} from '../ordered-parallel-transform.ts';
import { LinkedListQueue } from '../queue/linked-list-queue.ts';
import type { Queue } from '../queue/queue.ts';

export type TimedEventNode = { eventTimeout: number; ticksToNextEvent: number };

export type EventsSimulationOptions = {
  eventsDuration: number[];
  maxConcurrency: number;
} & (
  | { ordered: false }
  /** Simulate an OrderedParallelTransform instead of a ParallelTransform. */
  | { ordered: true; orderedMode: OrderedMode }
);

type InflightEvent = { index: number; endTime: number };

/**
 * Replays the admission logic of ParallelTransform / OrderedParallelTransform
 * and returns the time at which each event completes, in completion order.
 *
 * Mirrors `isReadyForNextChunk()`: a chunk is accepted while fewer than
 * `maxConcurrency` are held, otherwise the write callback is held until a
 * completion makes room. What counts as held depends on the transform:
 * unfinished transforms, plus results waiting to be pushed in
 * `ORDERED_MODE.CONSTANT_MEMORY`.
 */
const computeEndTimes = (options: EventsSimulationOptions): number[] => {
  const { eventsDuration, maxConcurrency } = options;
  const countsWaitingResults =
    options.ordered && options.orderedMode === ORDERED_MODE.CONSTANT_MEMORY;
  const upcoming = eventsDuration.entries();
  const resolved: boolean[] = [];
  let inflight: InflightEvent[] = [];
  let startedCount = 0;
  let unresolvedCount = 0;
  let pushedCount = 0;

  const isReadyForNextChunk = (): boolean => {
    const heldCount = countsWaitingResults
      ? startedCount - pushedCount
      : unresolvedCount;
    return heldCount < maxConcurrency;
  };

  /** Accepts chunks until the stream is no longer ready for the next one. */
  const admit = (time: number): void => {
    for (
      let entry = upcoming.next();
      entry.done !== true;
      entry = upcoming.next()
    ) {
      const [index, duration] = entry.value;
      inflight.push({ index, endTime: time + duration });
      startedCount++;
      unresolvedCount++;
      if (!isReadyForNextChunk()) return;
    }
  };

  const endTimes: number[] = [];
  admit(0);
  while (inflight.length > 0) {
    const time = Math.min(...inflight.map(({ endTime }) => endTime));
    // Timers due at the same time fire in creation order, i.e. input order.
    const completing = inflight
      .filter(({ endTime }) => endTime === time)
      .sort((left, right) => left.index - right.index);
    inflight = inflight.filter(({ endTime }) => endTime !== time);

    for (const { index } of completing) {
      unresolvedCount--;
      endTimes.push(time);
      resolved[index] = true;
      // Results are pushed in input order, as soon as all earlier ones are.
      while (resolved[pushedCount] === true) pushedCount++;
    }
    // A released write callback makes the stream write the next chunk
    // asynchronously, after every timer due at this time has fired. Counts
    // only go down during completions, so being ready now means a completion
    // released the callback.
    if (isReadyForNextChunk()) admit(time);
  }
  return endTimes;
};

export const eventsSimulation = {
  computeTicksAndTimeouts: (
    options: EventsSimulationOptions,
  ): Queue<TimedEventNode> => {
    const queue = new LinkedListQueue<TimedEventNode>();

    const endTimes = new Set(computeEndTimes(options));

    // Advance the clock from one end time to the next, so every tick lands
    // exactly where a call completes.
    let previous = 0;
    for (const endTime of [...endTimes].sort((left, right) => left - right)) {
      queue.enqueue({
        eventTimeout: previous,
        ticksToNextEvent: endTime - previous,
      });
      previous = endTime;
    }

    return queue;
  },
  simulate: (
    simulationOptions: EventsSimulationOptions,
    context: TestContext,
  ): void => {
    const queue = eventsSimulation.computeTicksAndTimeouts(simulationOptions);
    const first = queue.dequeue();
    if (first === undefined) {
      return;
    }
    process.nextTick(() => context.mock.timers.tick(first.ticksToNextEvent));
    let current = queue.dequeue();
    while (current !== undefined) {
      const ticksToEvent = current.ticksToNextEvent;
      setTimeout(
        () => process.nextTick(() => context.mock.timers.tick(ticksToEvent)),
        current.eventTimeout,
      );
      current = queue.dequeue();
    }
  },
};
