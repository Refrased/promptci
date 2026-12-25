'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { validateConfig } = require('../lib/config');
const { runSuite } = require('../lib/runner');
const { main } = require('../lib/cli');

const root = path.join(__dirname, '..');

function mockConfig(overrides = {}) {
  return validateConfig({
    name: 'test-suite',
    provider: 'mock',
    model: 'mock',
    mock: {
      responses: { greeting: 'Hi there! How can I help?' },
      rules: [{ pattern: 'order', response: 'arriving in 2 days' }],
      default_response: 'fallback',
    },
    cases: [
      { name: 'greeting', prompt: 'Say hi to {{name}}', vars: { name: 'Alex' }, assertions: { contains: 'How can I help' } },
      { name: 'shipping', prompt: 'Where is my order?', assertions: { regex: '[0-9] days' } },
      { name: 'other', prompt: 'unmatched', assertions: { contains: 'fallback' } },
    ],
    ...overrides,
  });
}

test('mock run end-to-end: responses, rules and default', async () => {
  const report = await runSuite(mockConfig());
  assert.equal(report.total, 3);
  assert.equal(report.passed, 3);
  assert.equal(report.failed, 0);
});

test('mock echo mode returns the rendered prompt', async () => {
  const config = validateConfig({
    provider: 'mock',
    mock: { mode: 'echo' },
    cases: [{ name: 'e', prompt: 'ping {{x}}', vars: { x: 'pong' }, assertions: { contains: 'ping pong' } }],
  });
  const report = await runSuite(config);
  assert.equal(report.passed, 1);
  assert.equal(report.cases[0].response, 'ping pong');
});

test('assertion failure and missing var are reported per case', async () => {
  const config = validateConfig({
    provider: 'mock',
    mock: { default_response: 'nope' },
    cases: [
      { name: 'bad-assert', prompt: 'hi', assertions: { contains: 'yes' } },
      { name: 'bad-var', prompt: 'hi {{who}}', assertions: {} },
    ],
  });
  const report = await runSuite(config);
  assert.equal(report.failed, 1);
  assert.equal(report.errors, 1);
  assert.match(report.cases[1].error, /missing variable/);
});

test('openai-compatible provider: request shape, usage, key from env only', async () => {
  process.env.PROMPTCI_TEST_KEY = 'test-placeholder-key';
  let seen;
  const fakeFetch = async (url, opts) => {
    seen = { url, opts };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        choices: [{ message: { content: 'hello from model' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
    };
  };
  const config = validateConfig({
    provider: 'openai-compatible',
    model: 'some-model',
    base_url: 'https://example.invalid/v1/',
    api_key_env: 'PROMPTCI_TEST_KEY',
    pricing: { input_per_1k_usd: 1, output_per_1k_usd: 2 },
    cases: [{ name: 'c', prompt: 'hi', system: 'be nice', assertions: { contains: 'hello' } }],
  });
  const report = await runSuite(config, { fetchImpl: fakeFetch });
  assert.equal(report.passed, 1);
  assert.equal(seen.url, 'https://example.invalid/v1/chat/completions');
  assert.equal(seen.opts.headers.Authorization, 'Bearer test-placeholder-key');
  const body = JSON.parse(seen.opts.body);
  assert.equal(body.model, 'some-model');
  assert.deepEqual(body.messages.map((m) => m.role), ['system', 'user']);
  assert.ok(Math.abs(report.cases[0].costUsd - 0.02) < 1e-12);
  delete process.env.PROMPTCI_TEST_KEY;
});

test('openai-compatible provider: missing env key is a clear error', async () => {
  delete process.env.PROMPTCI_MISSING_KEY;
  const config = validateConfig({
    provider: 'openai-compatible',
    model: 'm',
    api_key_env: 'PROMPTCI_MISSING_KEY',
    cases: [{ name: 'c', prompt: 'hi', assertions: {} }],
  });
  const report = await runSuite(config, { fetchImpl: async () => { throw new Error('should not be called'); } });
  assert.equal(report.errors, 1);
  assert.match(report.cases[0].error, /PROMPTCI_MISSING_KEY is not set/);
});

test('config validation rejects bad suites', () => {
  assert.throws(() => validateConfig({ provider: 'nope', cases: [{ name: 'a', prompt: 'x' }] }), /provider must be/);
  assert.throws(() => validateConfig({ provider: 'mock', cases: [] }), /non-empty/);
  assert.throws(
    () => validateConfig({ provider: 'mock', cases: [{ name: 'a', prompt: 'x' }, { name: 'a', prompt: 'y' }] }),
    /duplicate case name/
  );
});

test('CLI exit codes: 0 pass, 1 fail, 2 config/usage error', async () => {
  const sink = () => { let s = ''; return { write: (t) => { s += t; }, get: () => s }; };
  const run = async (argv) => {
    const o = sink(); const e = sink();
    const code = await main(argv, { stdout: o.write, stderr: e.write, isTTY: false });
    return { code, out: o.get(), err: e.get() };
  };
  assert.equal((await run(['run', path.join(root, 'examples/support-bot.promptci.yml')])).code, 0);
  const failing = await run(['run', path.join(root, 'examples/failing.promptci.yml')]);
  assert.equal(failing.code, 1);
  assert.match(failing.out, /FAIL\s+refund-policy/);
  assert.equal((await run(['run', path.join(root, 'does-not-exist.yml')])).code, 2);
  assert.equal((await run(['bogus'])).code, 2);
  assert.equal((await run(['run'])).code, 2);
});

test('CLI --json emits a machine-readable report', async () => {
  let out = '';
  const code = await main(['run', path.join(root, 'examples/support-bot.promptci.yml'), '--json', '--ci'], {
    stdout: (s) => { out += s; }, stderr: () => {}, isTTY: false,
  });
  assert.equal(code, 0);
  const report = JSON.parse(out);
  assert.equal(report.suite, 'support-bot');
  assert.equal(report.passed, report.total);
  assert.ok(report.cases[0].assertions.length > 0);
});

test('CLI init scaffolds a suite that passes, and refuses to overwrite', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptci-'));
  const file = path.join(dir, 'promptci.yml');
  const io = { stdout: () => {}, stderr: () => {}, isTTY: false };
  assert.equal(await main(['init', file], io), 0);
  assert.equal(await main(['init', file], io), 2);
  assert.equal(await main(['run', file], io), 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('bin runs as a real process (node bin/promptci.js)', () => {
  const out = execFileSync(process.execPath, [path.join(root, 'bin/promptci.js'), 'run', 'examples/support-bot.promptci.yml'], {
    cwd: root, encoding: 'utf8',
  });
  assert.match(out, /4\/4 passed/);
});
