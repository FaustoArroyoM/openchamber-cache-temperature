import assert from 'node:assert/strict';
import { test } from 'node:test';
import { temperature } from './temperature.js';

test('temperature follows the share of the lifetime that is left', () => {
  const hour = 3_600_000;
  assert.deepEqual(
    [hour, hour / 2 + 1, hour / 2, hour / 5 + 1, hour / 5, 1, 0, -5].map((left) => temperature(left, hour)),
    ['hot', 'hot', 'warm', 'warm', 'cooling', 'cooling', 'cold', 'cold'],
  );
});
