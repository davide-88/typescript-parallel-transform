import { throws } from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AsyncIdentity } from './async-identity.ts';

describe('Given AsyncIdentity', () => {
  it('When called more times than configured timeouts, it should throw', context => {
    context.mock.timers.enable({ apis: ['setTimeout'] });
    const identity = new AsyncIdentity<number>([10]);
    const done = (): void => {};

    identity.transform(1, 'utf8', done);

    throws(() => identity.transform(2, 'utf8', done), {
      message: 'AsyncIdentity: no timeout configured for transform call #2',
    });
  });
});
