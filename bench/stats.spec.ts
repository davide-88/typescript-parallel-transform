import { equal, throws } from 'node:assert/strict';
import { describe, it } from 'node:test';

import { median } from './stats.ts';

describe('Given median', () => {
  describe('When the list is empty', () => {
    it('should throw', () => {
      throws(() => median([]), {
        message: 'Cannot compute the median of an empty list',
      });
    });
  });

  describe('When the list has an odd length', () => {
    it('should return the middle value', () => {
      equal(median([3, 1, 2]), 2);
    });
  });

  describe('When the list has an even length', () => {
    it('should return the mean of the two middle values', () => {
      equal(median([4, 1, 3, 2]), 2.5);
    });
  });

  describe('When the list is unsorted', () => {
    it('should not reorder the input', () => {
      const values = [3, 1, 2];
      median(values);
      equal(values.join(), '3,1,2');
    });
  });
});
