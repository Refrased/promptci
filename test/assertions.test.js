'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAssertions } = require('../lib/assertions');

const ctx = (over = {}) => ({ response: 'You can get a refund within 30 days.', latencyMs: 120, costUsd: 0.001, ...over });

test('contains / not_contains, single and list', () => {
  assert.equal(runAssertions({ contains: '30 days' }, ctx())[0].passed, true);
  assert.equal(runAssertions({ contains: '60 days' }, ctx())[0].passed, false);
  const list = runAssertions({ contains: ['refund', '30 days'], not_contains: ['no refunds'] }, ctx());
  assert.equal(list.length, 3);
  assert.ok(list.every((a) => a.passed));
});

test('regex assertion', () => {
  assert.equal(runAssertions({ regex: 'within [0-9]+ days' }, ctx())[0].passed, true);
  assert.equal(runAssertions({ regex: '^Sorry' }, ctx())[0].passed, false);
  assert.equal(runAssertions({ regex: '([' }, ctx())[0].passed, false);
});

test('json and json_schema assertions', () => {
  const good = ctx({ response: '{"intent":"refund","confidence":0.9}' });
  assert.equal(runAssertions({ json: true }, good)[0].passed, true);
  assert.equal(runAssertions({ json: true }, ctx())[0].passed, false);
  const schema = runAssertions(
    { json_schema: { required: ['intent', 'missing'], types: { intent: 'string', confidence: 'string' } } },
    good
  );
  assert.deepEqual(schema.map((a) => a.passed), [true, false, true, false]);
});

test('length, latency and cost bounds', () => {
  assert.equal(runAssertions({ min_length: 5, max_length: 500 }, ctx()).every((a) => a.passed), true);
  assert.equal(runAssertions({ max_length: 5 }, ctx())[0].passed, false);
  assert.equal(runAssertions({ max_latency_ms: 100 }, ctx())[0].passed, false);
  assert.equal(runAssertions({ max_cost_usd: 0.01 }, ctx())[0].passed, true);
  assert.equal(runAssertions({ max_cost_usd: 0.0001 }, ctx())[0].passed, false);
  // No pricing configured -> cost assertion fails loudly instead of passing silently.
  assert.equal(runAssertions({ max_cost_usd: 1 }, ctx({ costUsd: null }))[0].passed, false);
});

test('unknown assertion fails with a helpful message', () => {
  const [r] = runAssertions({ vibes: 'good' }, ctx());
  assert.equal(r.passed, false);
  assert.match(r.message, /unknown assertion/);
});
