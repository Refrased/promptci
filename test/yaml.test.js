'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseYaml, YamlError } = require('../lib/yaml');

test('parses nested mappings and scalars', () => {
  const doc = parseYaml(`
name: support-bot
provider: mock
pricing:
  input_per_1k_usd: 0.00015
  output_per_1k_usd: 0.0006
enabled: true
nothing: null
count: -3
`);
  assert.equal(doc.name, 'support-bot');
  assert.equal(doc.pricing.input_per_1k_usd, 0.00015);
  assert.equal(doc.enabled, true);
  assert.equal(doc.nothing, null);
  assert.equal(doc.count, -3);
});

test('parses sequences of mappings (cases)', () => {
  const doc = parseYaml(`
cases:
  - name: greeting
    prompt: "Say hello"
    assertions:
      contains: "hi"
  - name: bye
    prompt: Say bye
`);
  assert.equal(doc.cases.length, 2);
  assert.equal(doc.cases[0].assertions.contains, 'hi');
  assert.equal(doc.cases[1].prompt, 'Say bye');
});

test('parses flow sequences and mappings', () => {
  const doc = parseYaml(`
required: [intent, confidence]
types: {intent: string, confidence: number}
empty: []
`);
  assert.deepEqual(doc.required, ['intent', 'confidence']);
  assert.deepEqual(doc.types, { intent: 'string', confidence: 'number' });
  assert.deepEqual(doc.empty, []);
});

test('parses block scalars, quoted strings and comments', () => {
  const doc = parseYaml(`
# a comment
prompt: |
  line one
  line two
folded: >
  some long
  text here
quoted: "has: colon and # hash"
single: 'it''s fine'
plain: value # trailing comment
`);
  assert.equal(doc.prompt, 'line one\nline two\n');
  assert.equal(doc.folded, 'some long text here\n');
  assert.equal(doc.quoted, 'has: colon and # hash');
  assert.equal(doc.single, "it's fine");
  assert.equal(doc.plain, 'value');
});

test('parses sequences at parent indent and nested lists', () => {
  const doc = parseYaml(`
rules:
- pattern: "order"
  response: "on its way"
tags:
  - alpha
  - beta
`);
  assert.equal(doc.rules[0].response, 'on its way');
  assert.deepEqual(doc.tags, ['alpha', 'beta']);
});

test('rejects tabs, anchors and bad indentation with line numbers', () => {
  assert.throws(() => parseYaml('a:\n\tb: 1'), YamlError);
  assert.throws(() => parseYaml('a: &anchor 1'), /not supported/);
  assert.throws(() => parseYaml('a: "unterminated'), /unterminated/);
});
