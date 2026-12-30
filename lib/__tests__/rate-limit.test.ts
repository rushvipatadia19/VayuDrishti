import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../rateLimit';

test('rate limiter allows up to the limit per key, then blocks', () => {
  const isLimited = createRateLimiter(2, 60_000);
  assert.equal(isLimited('a'), false);
  assert.equal(isLimited('a'), false);
  assert.equal(isLimited('a'), true);
  assert.equal(isLimited('b'), false);
});

test('rate limiter caps tracked keys at maxEntries and still enforces limits', () => {
  const isLimited = createRateLimiter(1, 60_000, 2);
  assert.equal(isLimited('a'), false);
  assert.equal(isLimited('b'), false);
  assert.equal(isLimited('c'), false); // evicts oldest key ("a") to store "c"
  assert.equal(isLimited('c'), true);
  assert.equal(isLimited('a'), false); // evicts "b" to store "a"
  assert.equal(isLimited('a'), true);
});
