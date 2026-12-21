import { equal } from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isMissing } from './is-missing.ts';

describe('isMissing', () => {
  it('should treat an absent value as missing', () => {
    equal(isMissing(undefined), true);
  });

  it('should treat an empty value as missing', () => {
    equal(isMissing(''), true);
  });

  it('should not treat a non-empty value as missing', () => {
    equal(isMissing('lib/index.mjs'), false);
  });
});
