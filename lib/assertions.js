'use strict';

/**
 * Assertions. Each returns { type, passed, message }.
 * Supported keys (in a case's `assertions:` map):
 *   contains: "text" | ["a", "b"]        response must include each
 *   not_contains: "text" | ["a", "b"]    response must include none
 *   regex: "pattern" | ["p1", "p2"]      each must match (JS RegExp, flags via (?i) unsupported — use [Aa] etc.)
 *   json: true                           response must parse as JSON
 *   json_schema: { required: [keys], types: { key: "string|number|boolean|object|array|null" } }
 *   min_length / max_length: n           response character length bounds
 *   max_latency_ms: n
 *   max_cost_usd: n                      needs pricing in config
 */

const KNOWN = new Set([
  'contains', 'not_contains', 'regex', 'json', 'json_schema',
  'min_length', 'max_length', 'max_latency_ms', 'max_cost_usd',
]);

function asList(v) {
  return Array.isArray(v) ? v : [v];
}

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v; // string | number | boolean | object | undefined
}

function tryParseJson(text) {
  try {
    return { ok: true, value: JSON.parse(String(text).trim()) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function runAssertions(assertions, ctx) {
  const { response, latencyMs, costUsd } = ctx;
  const results = [];
  if (!assertions) return results;

  for (const [type, expected] of Object.entries(assertions)) {
    if (!KNOWN.has(type)) {
      results.push({ type, passed: false, message: `unknown assertion "${type}" (known: ${[...KNOWN].join(', ')})` });
      continue;
    }
    switch (type) {
      case 'contains':
        for (const needle of asList(expected)) {
          const passed = response.includes(String(needle));
          results.push({
            type, passed,
            message: passed ? `contains ${JSON.stringify(String(needle))}` : `missing ${JSON.stringify(String(needle))}`,
          });
        }
        break;
      case 'not_contains':
        for (const needle of asList(expected)) {
          const passed = !response.includes(String(needle));
          results.push({
            type, passed,
            message: passed ? `does not contain ${JSON.stringify(String(needle))}` : `must not contain ${JSON.stringify(String(needle))}, but it does`,
          });
        }
        break;
      case 'regex':
        for (const pattern of asList(expected)) {
          let passed = false;
          let message;
          try {
            passed = new RegExp(String(pattern)).test(response);
            message = passed ? `matches /${pattern}/` : `does not match /${pattern}/`;
          } catch (err) {
            message = `invalid regex /${pattern}/: ${err.message}`;
          }
          results.push({ type, passed, message });
        }
        break;
      case 'json': {
        if (expected === false) break;
        const parsed = tryParseJson(response);
        results.push({
          type, passed: parsed.ok,
          message: parsed.ok ? 'valid JSON' : `not valid JSON (${parsed.error})`,
        });
        break;
      }
      case 'json_schema': {
        const parsed = tryParseJson(response);
        if (!parsed.ok) {
          results.push({ type, passed: false, message: `not valid JSON (${parsed.error})` });
          break;
        }
        const value = parsed.value;
        const required = expected && Array.isArray(expected.required) ? expected.required : [];
        const types = (expected && expected.types) || {};
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
          results.push({ type, passed: false, message: `expected a JSON object, got ${typeOf(value)}` });
          break;
        }
        for (const key of required) {
          const passed = Object.prototype.hasOwnProperty.call(value, key);
          results.push({ type, passed, message: passed ? `has required key "${key}"` : `missing required key "${key}"` });
        }
        for (const [key, want] of Object.entries(types)) {
          const got = typeOf(value[key]);
          const passed = got === want;
          results.push({
            type, passed,
            message: passed ? `"${key}" is ${want}` : `"${key}" should be ${want}, got ${got}`,
          });
        }
        if (!required.length && !Object.keys(types).length) {
          results.push({ type, passed: false, message: 'json_schema needs required: and/or types:' });
        }
        break;
      }
      case 'min_length': {
        const passed = response.length >= Number(expected);
        results.push({ type, passed, message: `length ${response.length} ${passed ? '>=' : '<'} min_length ${expected}` });
        break;
      }
      case 'max_length': {
        const passed = response.length <= Number(expected);
        results.push({ type, passed, message: `length ${response.length} ${passed ? '<=' : '>'} max_length ${expected}` });
        break;
      }
      case 'max_latency_ms': {
        const passed = latencyMs <= Number(expected);
        results.push({ type, passed, message: `latency ${Math.round(latencyMs)}ms ${passed ? '<=' : '>'} max_latency_ms ${expected}` });
        break;
      }
      case 'max_cost_usd': {
        if (costUsd === null || costUsd === undefined) {
          results.push({ type, passed: false, message: 'max_cost_usd set but no pricing: in config, so cost cannot be estimated' });
        } else {
          const passed = costUsd <= Number(expected);
          results.push({
            type, passed,
            message: `cost $${costUsd.toFixed(6)} ${passed ? '<=' : '>'} max_cost_usd ${expected}`,
          });
        }
        break;
      }
      default:
        break;
    }
  }
  return results;
}

module.exports = { runAssertions, KNOWN_ASSERTIONS: KNOWN };
