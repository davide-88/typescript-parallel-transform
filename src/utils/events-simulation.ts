import type { TestContext } from 'node:test';

import { LinkedListQueue } from '../queue/linked-list-queue.ts';
import type { Queue } from '../queue/queue.ts';

export type TimedEventNode = { eventTimeout: number; ticksToNextEvent: number };

export type EventsSimulationOptions = {
  eventsDuration: number[];
  maxConcurrency: number;
  /** Simulate an OrderedParallelTransform instead of a ParallelTransform. */
  ordered: boolean;
};

type InflightEvent = { index: number; endTime: number };

/**
 * Replays the admission logic of ParallelTransform / OrderedParallelTransform
 * and returns the time at which each event completes, in completion order.
 *
 * Both admit a new chunk while fewer than `maxConcurrency` transforms are
 * unresolved, otherwise they hold the write callback. They differ in when the
 * held callback is released: ParallelTransform on any completion,
 * OrderedParallelTransform only once a completion lets results be pushed in
 * input order.
 */
const computeEndTimes = ({
  eventsDuration,
  maxConcurrency,
  ordered,
}: EventsSimulationOptions): number[] => {
  const upcoming = eventsDuration.entries();
  const resolved: boolean[] = [];
  let inflight: InflightEvent[] = [];
  let unresolvedCount = 0;
  let pushedCount = 0;
  let isWriteHeld = false;

  const admit = (time: number): void => {
    for (
      let entry = upcoming.next();
      entry.done !== true;
      entry = upcoming.next()
    ) {
      const [index, duration] = entry.value;
      inflight.push({ index, endTime: time + duration });
      unresolvedCount++;
      if (unresolvedCount >= maxConcurrency) {
        isWriteHeld = true;
        return;
      }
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

    let isReleased = false;
    for (const { index } of completing) {
      unresolvedCount--;
      endTimes.push(time);
      resolved[index] = true;
      const pushedBefore = pushedCount;
      while (resolved[pushedCount] === true) pushedCount++;
      if (isWriteHeld && (!ordered || pushedCount > pushedBefore)) {
        isWriteHeld = false;
        isReleased = true;
      }
    }
    // The stream writes the next chunk asynchronously, after every timer due
    // at this time has fired.
    if (isReleased) admit(time);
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
