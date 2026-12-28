import { deepEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ORDERED_MODE } from '../ordered-parallel-transform.ts';

import {
  eventsSimulation,
  type EventsSimulationOptions,
  type TimedEventNode,
} from './events-simulation.ts';

type TestCase = {
  description: string;
  input: EventsSimulationOptions;
  expected: TimedEventNode[];
};

describe('Given eventsSimulation', () => {
  describe('When computing ticks and timeouts for a ParallelTransform', () => {
    const testCases: TestCase[] = [
      {
        description:
          'When input is an empty array, it should return an empty array',
        input: {
          eventsDuration: [],
          maxConcurrency: 1,
          ordered: false,
        },
        expected: [],
      },
      {
        description:
          'When input events duration is [1], ' +
          'it should return [{eventTimeout: 0, ticksToNextEvent: 1 }]',
        input: {
          eventsDuration: [1],
          maxConcurrency: 1,
          ordered: false,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 1,
          },
        ] satisfies TimedEventNode[],
      },
      {
        description:
          'When input events duration is [1,2] and ' +
          'max concurrency is 1, ' +
          'it should return [' +
          '{eventTimeout: 0, ticksToNextEvent: 1 }, ' +
          '{eventTimeout: 1, ticksToNextEvent: 2 }]',
        input: {
          eventsDuration: [1, 2],
          maxConcurrency: 1,
          ordered: false,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 1,
          },
          {
            eventTimeout: 1,
            ticksToNextEvent: 2,
          },
        ] satisfies TimedEventNode[],
      },
      {
        description:
          'When input events duration is [1,2] and ' +
          'max concurrency is 2, ' +
          'it should return [' +
          '{eventTimeout: 0, ticksToNextEvent: 1 }, ' +
          '{eventTimeout: 1, ticksToNextEvent: 1 }]',
        input: {
          eventsDuration: [1, 2],
          maxConcurrency: 2,
          ordered: false,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 1,
          },
          {
            eventTimeout: 1,
            ticksToNextEvent: 1,
          },
        ] satisfies TimedEventNode[],
      },
      {
        description:
          'When input events duration is [1,1] and ' +
          'max concurrency is 2, ' +
          'it should return [{eventTimeout: 0, ticksToNextEvent: 1 }]',
        input: {
          eventsDuration: [1, 1],
          maxConcurrency: 2,
          ordered: false,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 1,
          },
        ] satisfies TimedEventNode[],
      },
      {
        description:
          'When input events duration is [1,1] and ' +
          'max concurrency is 1, ' +
          'it should return [' +
          '{eventTimeout: 0, ticksToNextEvent: 1 }, ' +
          '{eventTimeout: 1, ticksToNextEvent: 1 }]',
        input: {
          eventsDuration: [1, 1],
          maxConcurrency: 1,
          ordered: false,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 1,
          },
          {
            eventTimeout: 1,
            ticksToNextEvent: 1,
          },
        ] satisfies TimedEventNode[],
      },
      {
        description:
          'When input events duration is [2,1] and ' +
          'max concurrency is 2, ' +
          'it should return [' +
          '{eventTimeout: 0, ticksToNextEvent: 1 }, ' +
          '{eventTimeout: 1, ticksToNextEvent: 1 }]',
        input: {
          eventsDuration: [2, 1],
          maxConcurrency: 2,
          ordered: false,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 1,
          },
          {
            eventTimeout: 1,
            ticksToNextEvent: 1,
          },
        ] satisfies TimedEventNode[],
      },
      {
        description:
          'When input events duration is [2,1] and ' +
          'max concurrency is 1, ' +
          'it should return [' +
          '{eventTimeout: 0, ticksToNextEvent: 2 }, ' +
          '{eventTimeout: 2, ticksToNextEvent: 1 }]',
        input: {
          eventsDuration: [2, 1],
          maxConcurrency: 1,
          ordered: false,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 2,
          },
          {
            eventTimeout: 2,
            ticksToNextEvent: 1,
          },
        ] satisfies TimedEventNode[],
      },
      {
        description:
          'When input events duration is [3,1,2,5,4,4] and ' +
          'max concurrency is 2, ' +
          'it should start each event as soon as a slot frees up ' +
          '(events end at 1, 3, 3, 7, 8, 11)',
        input: {
          eventsDuration: [3, 1, 2, 5, 4, 4],
          maxConcurrency: 2,
          ordered: false,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 1,
          },
          {
            eventTimeout: 1,
            ticksToNextEvent: 2,
          },
          {
            eventTimeout: 3,
            ticksToNextEvent: 4,
          },
          {
            eventTimeout: 7,
            ticksToNextEvent: 1,
          },
          {
            eventTimeout: 8,
            ticksToNextEvent: 3,
          },
        ] satisfies TimedEventNode[],
      },
    ];
    testCases.forEach(({ input, expected, description }) => {
      it(description, () => {
        const result = eventsSimulation.computeTicksAndTimeouts(input);
        deepEqual(result.toArray(), expected);
      });
    });
  });
  describe('When computing ticks and timeouts for an OrderedParallelTransform in constant memory mode', () => {
    const testCases: TestCase[] = [
      {
        description:
          'When input events duration is [1000,200,100] and ' +
          'max concurrency is 2, ' +
          'it should start the third event only when the first one ends, ' +
          'since the second result cannot be pushed before it ' +
          '(events end at 200, 1000, 1100)',
        input: {
          eventsDuration: [1000, 200, 100],
          maxConcurrency: 2,
          ordered: true,
          orderedMode: ORDERED_MODE.CONSTANT_MEMORY,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 200,
          },
          {
            eventTimeout: 200,
            ticksToNextEvent: 800,
          },
          {
            eventTimeout: 1000,
            ticksToNextEvent: 100,
          },
        ] satisfies TimedEventNode[],
      },
      {
        description:
          'When input events duration is [3,1,2,5,4,4] and ' +
          'max concurrency is 2, ' +
          'it should admit a new event only when results can be pushed in order ' +
          '(events end at 1, 3, 5, 8, 9, 12)',
        input: {
          eventsDuration: [3, 1, 2, 5, 4, 4],
          maxConcurrency: 2,
          ordered: true,
          orderedMode: ORDERED_MODE.CONSTANT_MEMORY,
        },
        expected: [
          {
            eventTimeout: 0,
            ticksToNextEvent: 1,
          },
          {
            eventTimeout: 1,
            ticksToNextEvent: 2,
          },
          {
            eventTimeout: 3,
            ticksToNextEvent: 2,
          },
          {
            eventTimeout: 5,
            ticksToNextEvent: 3,
          },
          {
            eventTimeout: 8,
            ticksToNextEvent: 1,
          },
          {
            eventTimeout: 9,
            ticksToNextEvent: 3,
          },
        ] satisfies TimedEventNode[],
      },
      {
        description:
          'When input events duration is [5,10,1,10,10] and ' +
          'max concurrency is 3, ' +
          'it should count results waiting to be pushed toward the limit ' +
          '(events end at 1, 5, 10, 15, 20)',
        input: {
          eventsDuration: [5, 10, 1, 10, 10],
          maxConcurrency: 3,
          ordered: true,
          orderedMode: ORDERED_MODE.CONSTANT_MEMORY,
        },
        expected: [
          { eventTimeout: 0, ticksToNextEvent: 1 },
          { eventTimeout: 1, ticksToNextEvent: 4 },
          { eventTimeout: 5, ticksToNextEvent: 5 },
          { eventTimeout: 10, ticksToNextEvent: 5 },
          { eventTimeout: 15, ticksToNextEvent: 5 },
        ],
      },
    ];
    testCases.forEach(({ input, expected, description }) => {
      it(description, () => {
        const result = eventsSimulation.computeTicksAndTimeouts(input);
        deepEqual(result.toArray(), expected);
      });
    });
  });
  describe('When computing ticks and timeouts for an OrderedParallelTransform in constant inflight mode', () => {
    const testCases: TestCase[] = [
      {
        description:
          'When input events duration is [5,10,1,10,10] and ' +
          'max concurrency is 3, ' +
          'it should admit a new event as soon as any transform finishes ' +
          '(events end at 1, 5, 10, 11, 15)',
        input: {
          eventsDuration: [5, 10, 1, 10, 10],
          maxConcurrency: 3,
          ordered: true,
          orderedMode: ORDERED_MODE.CONSTANT_INFLIGHT,
        },
        expected: [
          { eventTimeout: 0, ticksToNextEvent: 1 },
          { eventTimeout: 1, ticksToNextEvent: 4 },
          { eventTimeout: 5, ticksToNextEvent: 5 },
          { eventTimeout: 10, ticksToNextEvent: 1 },
          { eventTimeout: 11, ticksToNextEvent: 4 },
        ],
      },
    ];
    testCases.forEach(({ input, expected, description }) => {
      it(description, () => {
        const result = eventsSimulation.computeTicksAndTimeouts(input);
        deepEqual(result.toArray(), expected);
      });
    });
  });
});
