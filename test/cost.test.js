'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calculateCost, estimateTokens } = require('../lib/cost');

const pricing = { input_per_1k_usd: 0.001, output_per_1k_usd: 0.002 };

test('cost from real usage tokens', () => {
  const r = calculateCost({ usage: { prompt_tokens: 1000, completion_tokens: 500 }, pricing });
  assert.equal(r.estimated, false);
  assert.ok(Math.abs(r.costUsd - (0.001 + 0.001)) < 1e-12);
});

test('cost estimated from text when usage is absent', () => {
  const r = calculateCost({ usage: null, promptText: 'x'.repeat(400), responseText: 'y'.repeat(200), pricing });
  assert.equal(r.estimated, true);
  assert.equal(r.inputTokens, 100);
  assert.equal(r.outputTokens, 50);
  assert.ok(Math.abs(r.costUsd - (0.0001 + 0.0001)) < 1e-12);
});

test('no pricing means no cost, not zero cost', () => {
  assert.equal(calculateCost({ usage: { prompt_tokens: 10, completion_tokens: 10 } }).costUsd, null);
  assert.equal(estimateTokens(''), 0);
});
