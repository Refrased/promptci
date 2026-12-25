'use strict';

/**
 * Providers. Both return { text, usage|null, latencyMs }.
 *
 * mock — deterministic, offline. Resolution order:
 *   1. mock.responses[case name]
 *   2. first mock.rules[] entry whose `pattern` regex matches the prompt
 *   3. mock.mode: echo  -> returns the rendered prompt
 *   4. mock.default_response
 *   5. built-in fallback string
 * Optional mock.latency_ms simulates latency (actually waits that long).
 *
 * openai-compatible — POST {base_url}/chat/completions via global fetch.
 * The API key is read ONLY from the environment variable named by
 * api_key_env (default OPENAI_API_KEY). It is never taken from the config
 * file, never logged, and never included in reports or error messages.
 */

class ProviderError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ProviderError';
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runMock(config, testCase, rendered) {
  const mock = config.mock || {};
  const started = Date.now();
  const latency = Number(mock.latency_ms ?? 0);
  if (latency > 0) await sleep(latency);

  let text;
  const responses = mock.responses || {};
  if (Object.prototype.hasOwnProperty.call(responses, testCase.name)) {
    text = String(responses[testCase.name]);
  } else if (Array.isArray(mock.rules)) {
    for (const rule of mock.rules) {
      if (!rule || rule.pattern === undefined) continue;
      let re;
      try {
        re = new RegExp(String(rule.pattern));
      } catch (err) {
        throw new ProviderError(`invalid mock rule pattern ${JSON.stringify(String(rule.pattern))}: ${err.message}`);
      }
      if (re.test(rendered.prompt)) {
        text = String(rule.response ?? '');
        break;
      }
    }
  }
  if (text === undefined && mock.mode === 'echo') text = rendered.prompt;
  if (text === undefined && mock.default_response !== undefined) text = String(mock.default_response);
  if (text === undefined) text = 'mock response';

  return { text, usage: null, latencyMs: Date.now() - started };
}

async function runOpenAiCompatible(config, testCase, rendered, fetchImpl) {
  const doFetch = fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') {
    throw new ProviderError('global fetch is unavailable — promptci needs Node.js >= 18');
  }
  const baseUrl = String(config.base_url || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const keyEnv = String(config.api_key_env || 'OPENAI_API_KEY');
  const apiKey = process.env[keyEnv];
  if (!apiKey) {
    throw new ProviderError(
      `environment variable ${keyEnv} is not set — export your API key there (never put it in the config file)`
    );
  }
  const timeoutMs = Number(config.timeout_ms ?? 30000);
  const defaults = config.defaults || {};

  const messages = [];
  if (rendered.system) messages.push({ role: 'system', content: rendered.system });
  messages.push({ role: 'user', content: rendered.prompt });

  const body = { model: config.model, messages };
  const temperature = testCase.temperature ?? defaults.temperature;
  if (temperature !== undefined) body.temperature = Number(temperature);
  const maxTokens = testCase.max_tokens ?? defaults.max_tokens;
  if (maxTokens !== undefined) body.max_tokens = Number(maxTokens);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  let res;
  try {
    res = await doFetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new ProviderError(`request to ${baseUrl} timed out after ${timeoutMs}ms (raise timeout_ms in config if needed)`);
    }
    throw new ProviderError(`request to ${baseUrl} failed: ${err && err.message ? err.message : err}`);
  } finally {
    clearTimeout(timer);
  }
  const latencyMs = Date.now() - started;

  let data = null;
  const raw = await res.text();
  try { data = JSON.parse(raw); } catch { /* handled below */ }

  if (!res.ok) {
    const detail = data && data.error && data.error.message ? data.error.message : raw.slice(0, 200);
    throw new ProviderError(`provider returned HTTP ${res.status}: ${detail}`);
  }
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  const text = choice && choice.message && typeof choice.message.content === 'string'
    ? choice.message.content
    : null;
  if (text === null) {
    throw new ProviderError('provider response had no choices[0].message.content — is base_url an OpenAI-compatible endpoint?');
  }
  return { text, usage: data.usage || null, latencyMs };
}

async function runProvider(config, testCase, rendered, fetchImpl) {
  if (config.provider === 'mock') return runMock(config, testCase, rendered);
  if (config.provider === 'openai-compatible') return runOpenAiCompatible(config, testCase, rendered, fetchImpl);
  throw new ProviderError(`unknown provider "${config.provider}" (use mock or openai-compatible)`);
}

module.exports = { runProvider, runMock, runOpenAiCompatible, ProviderError };
