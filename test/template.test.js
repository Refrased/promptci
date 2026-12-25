'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { renderTemplate, TemplateError } = require('../lib/template');

test('renders {{var}} placeholders', () => {
  assert.equal(renderTemplate('Hello {{name}}, order {{ id }}', { name: 'Alex', id: 42 }), 'Hello Alex, order 42');
});

test('leaves text without placeholders untouched', () => {
  assert.equal(renderTemplate('plain prompt', {}), 'plain prompt');
});

test('missing variable is an error, not silently shipped', () => {
  assert.throws(() => renderTemplate('Hi {{name}}', {}), TemplateError);
  assert.throws(() => renderTemplate('Hi {{name}}', {}), /missing variable/);
});
