# typescript-parallel-transform

[![Coverage](https://img.shields.io/endpoint?url=https://gist.githubusercontent.com/davide-88/65d2902ee8ce727a2377e6313486408f/raw/coverage-badge.json)](https://github.com/davide-88/typescript-parallel-transform)

A typescript first implementation of a Node.js
[Transform stream](https://nodejs.org/api/stream.html#class-streamtransform)
with concurrency control.

## Install

To install middy you can use NPM:

```bash
npm install --save @dvd-88/typescript-parallel-transform
```

## Usage

There are two main classes that extends the Node.js Transform stream and allows
you to control the concurrency of the stream in this package:

- `ParallelTransform`: the order of the data is not preserved. Data is pushed to
  the next step as soon as it is available.
- `OrderedParallelTransform`: the order of the data is preserved. Data is pushed
  to the next step in the same order as the chunk it originates from was
  received.

### ParallelTransform

Usage example: [Parallel Transform](src/examples/parallel-transform.ts)

```bash
npx tsx src/examples/parallel-transform.ts
```

Running this example will output something similar to this:

```
Elapsed time: 1004.164841ms
Result: [
  10, 9, 8, 7, 6,
   5, 4, 3, 2, 1
]
```

The elapsed time is around 1 second because it processed 10 items concurrently
(the default max concurrency is 16) and the slowest took 1 second to be
processed. Moreover the order of the items in the result array is reversed since
the computational time of each item is inversely proportional to its value and
the input array is sorted in ascending order.

### OrderedParallelTransform

Usage example:
[Ordered parallel Transform](src/examples/ordered-parallel-transform.ts)

```bash
npx tsx src/examples/ordered-parallel-transform.ts
```

Running this example will output something similar to this:

```
Elapsed time: 1004.970725ms
Result: [
  1, 2, 3, 4,  5,
  6, 7, 8, 9, 10
]
```

The elapsed time is around 1 second because it processed 10 items concurrently
and the slowest took 1 second to be processed. Moreover the order of the items
in the result array is equal to the input one.

#### Concurrency and memory

To preserve the order, a result that is ready before the ones that precede it
has to be held in an internal queue until they are ready too. If a new chunk
were accepted every time a transform finished, a single slow chunk followed by
many fast ones would make that queue grow with the length of the stream.

To keep memory bounded, by default `OrderedParallelTransform` counts both
running transforms and results waiting to be pushed toward `maxConcurrency`, so
it never holds more than `maxConcurrency` results. A fast transform that
finishes before a slower one received earlier therefore does not free its slot
until its result is pushed:

```
maxConcurrency: 2, transform durations: 1000ms, 200ms, 100ms

ParallelTransform          the third chunk starts at 200ms  → done at 1000ms
OrderedParallelTransform   the third chunk starts at 1000ms → done at 1100ms
```

As a result, when transform durations vary a lot, the effective concurrency can
be lower than `maxConcurrency`, and the total time longer than with
`ParallelTransform`.

#### orderedMode

The `orderedMode` option chooses what `maxConcurrency` limits:

| `orderedMode`                            | Counts toward `maxConcurrency`                    | Memory                                                   | Throughput                                |
| ---------------------------------------- | ------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------- |
| `ORDERED_MODE.CONSTANT_MEMORY` (default) | running transforms + results waiting to be pushed | at most `maxConcurrency` results                         | lower when transform durations vary a lot |
| `ORDERED_MODE.CONSTANT_INFLIGHT`         | running transforms only                           | grows with the stream when an early chunk is much slower | `maxConcurrency` transforms keep running  |

Use `CONSTANT_INFLIGHT` only when results are small or the input is short, so
the results waiting behind a slow chunk fit in memory:

```ts
import {
  ORDERED_MODE,
  OrderedParallelTransform,
} from '@dvd-88/typescript-parallel-transform';

new OrderedParallelTransform({
  objectMode: true,
  maxConcurrency: 16,
  orderedMode: ORDERED_MODE.CONSTANT_INFLIGHT,
  transform: (chunk, _, done) => done(null, chunk),
});
```

### Rate-limited ParallelTransform

Usage example:
[Rate-limited Parallel Transform](src/examples/rate-limited-parallel-transform.ts)

```bash
npx tsx src/examples/rate-limited-parallel-transform.ts
```

Running this example will output something similar to this:

```
Elapsed time: 3119.824332ms
Result: [
  1, 2, 3, 4,  5,
  6, 7, 8, 9, 10
]
```

The elapsed time is around 3 seconds because the rate limiter allows only 3
items per 1-second window. With 10 items and each taking 100ms to process, the
throughput is gate-kept by the rate limit rather than the concurrency limit.

While a chunk waits for the next window, no new chunk is accepted, so
backpressure reaches the source instead of chunks piling up in the rate limiter.

### Rate-limited OrderedParallelTransform

Usage example:
[Rate-limited Ordered Parallel Transform](src/examples/rate-limited-ordered-parallel-transform.ts)

```bash
npx tsx src/examples/rate-limited-ordered-parallel-transform.ts
```

Running this example will output something similar to this:

```
Elapsed time: 3118.652241ms
Result: [
  1, 2, 3, 4,  5,
  6, 7, 8, 9, 10
]
```

Same as above but the output order matches the input order.

### ParallelTransformFactory

Usage example:
[Parallel Transform Factory](src/examples/parallel-transform-factory.ts)

```bash
npx tsx src/examples/parallel-transform-factory.ts --ordered
```

Since we selected the ordered parallel transform implementation by passing the
`---ordered` parameter, the output will be similar to the ordered example. With
`ordered: true`, the factories also accept [`orderedMode`](#orderedmode);
passing it with `ordered: false` is a type error.

```
Elapsed time: 1007.248033ms
Result: [
  1, 2, 3, 4,  5,
  6, 7, 8, 9, 10
]
```

### ParallelTransformFactory (Promisified)

Usage example:
[Parallel Transform Factory (promisified)](src/examples/promisified-parallel-transform-factory.ts)

```bash
npx tsx src/examples/promisified-parallel-transform-factory.ts --ordered
```

Since we selected the ordered parallel transform implementation by passing the
`---ordered` parameter, the output will be similar to the ordered example:

```
Elapsed time: 1006.521075ms
Result: [
  1, 2, 3, 4,  5,
  6, 7, 8, 9, 10
]
```

## Benchmarks

The benchmarks run `parallelTransform` and `promisifiedParallelTransform`
(ordered and unordered) against the built `lib/` with a synchronous transform, a
microtask transform and a rate-limited transform.

```bash
pnpm bench                                      # build, then run on the current Node
fnm exec --using=22 pnpm bench                  # compare Node versions locally (also 24, 26)
pnpm build:bundle && node bench/compare.ts \
  --base <path to another lib/index.mjs> --head ./lib/index.mjs --out compare.json
```

Pull requests to `development` run the same scenarios on Node 22, 24 and 26 for
both the base branch and the PR in the same job. A comment on the PR shows ops/s
for each side and flags scenarios that are more than 20% slower (or faster). It
never fails the build, since shared CI runners are noisy.

## License

Licensed under [MIT License](LICENSE.md).
