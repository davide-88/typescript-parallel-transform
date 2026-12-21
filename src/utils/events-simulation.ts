import type { TestContext } from 'node:test';

import { LinkedListQueue } from '../queue/linked-list-queue.ts';
import type { Queue } from '../queue/queue.ts';

import { chunk } from './array/chunk.ts';

export type TimedEventNode = { eventTimeout: number; ticksToNextEvent: number };

export type EventsSimulationOptions = {
  eventsDuration: number[];
  maxConcurrency: number;
};
export const eventsSimulation = {
  computeTicksAndTimeouts: ({
    eventsDuration,
    maxConcurrency,
  }: EventsSimulationOptions): Queue<TimedEventNode> => {
    const queue = new LinkedListQueue<TimedEventNode>();

    //divide eventsDuration into chunks of maxConcurrency
    const chunks = chunk(eventsDuration, maxConcurrency);

    let totalElapsed = 0;
    for (const chunk of chunks) {
      const sortedEventsDuration = [...new Set(chunk)].sort(
        (left, right) => left - right,
      );
      // Each event fires when the previous (shorter) one in the chunk completes.
      let previous = 0;
      for (const duration of sortedEventsDuration) {
        queue.enqueue({
          eventTimeout: totalElapsed + previous,
          ticksToNextEvent: duration - previous,
        });
        previous = duration;
      }
      totalElapsed += previous;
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
