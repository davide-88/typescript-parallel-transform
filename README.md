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
`---ordered` parameter, the output will be similar to the ordered example:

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

### Comparison with `parallel-transform`

`pnpm bench:vs` runs the same scenarios against the
[`parallel-transform`](https://www.npmjs.com/package/parallel-transform) npm
package through an adapter (`bench/adapters/parallel-transform.ts`), with both
sides pinned to `maxConcurrency: 16` and the same interleaved-rounds method as
`bench:compare`. The `parallel-transform` package has no rate limiting, so the
`*-rate-limited` scenarios are skipped, and it has no promise API, so the
adapter wraps promises exactly like `promisifiedParallelTransform`. Results are
written to `vs-parallel-transform.json` (git-ignored) and printed as a markdown
table.

Pull requests to `development` run the same scenarios on Node 22, 24 and 26 for
both the base branch and the PR in the same job. A comment on the PR shows ops/s
for each side and flags scenarios that are more than 20% slower (or faster). It
never fails the build, since shared CI runners are noisy.

## License

Licensed under [MIT License](LICENSE.md).
