'use strict';

const { renderTemplate } = require('./template');
const { runProvider } = require('./providers');
const { runAssertions } = require('./assertions');
const { calculateCost } = require('./cost');

/**
 * Run every case sequentially (deterministic order, friendly to rate limits).
 * Returns a report object; rendering/exit codes live in the CLI layer.
 */
async function runSuite(config, options = {}) {
  const started = Date.now();
  const defaults = config.defaults || {};
  const caseResults = [];

  for (const testCase of config.cases) {
    const vars = { ...(defaults.vars || {}), ...(testCase.vars || {}) };
    let rendered;
    try {
      rendered = {
        prompt: renderTemplate(testCase.prompt, vars),
        system: testCase.system !== undefined
          ? renderTemplate(testCase.system, vars)
          : defaults.system !== undefined
            ? renderTemplate(String(defaults.system), vars)
            : undefined,
      };
    } catch (err) {
      caseResults.push({
        name: testCase.name, status: 'error', latencyMs: 0, costUsd: null,
        costEstimated: false, response: null, assertions: [], error: err.message,
      });
      continue;
    }

    try {
      const { text, usage, latencyMs } = await runProvider(config, testCase, rendered, options.fetchImpl);
      const cost = calculateCost({
        usage,
        promptText: `${rendered.system || ''}\n${rendered.prompt}`,
        responseText: text,
        pricing: config.pricing,
      });
      const assertions = runAssertions(testCase.assertions || {}, {
        response: text, latencyMs, costUsd: cost.costUsd,
      });
      const passed = assertions.every((a) => a.passed);
      caseResults.push({
        name: testCase.name,
        status: passed ? 'passed' : 'failed',
        latencyMs,
        costUsd: cost.costUsd,
        costEstimated: cost.estimated,
        inputTokens: cost.inputTokens,
        outputTokens: cost.outputTokens,
        response: text,
        assertions,
        error: null,
      });
    } catch (err) {
      caseResults.push({
        name: testCase.name, status: 'error', latencyMs: 0, costUsd: null,
        costEstimated: false, response: null, assertions: [], error: err.message,
      });
    }
  }

  const passed = caseResults.filter((c) => c.status === 'passed').length;
  const failed = caseResults.filter((c) => c.status === 'failed').length;
  const errors = caseResults.filter((c) => c.status === 'error').length;
  const totalCost = caseResults.reduce((sum, c) => sum + (c.costUsd || 0), 0);

  return {
    suite: config.name,
    provider: config.provider,
    model: config.model,
    total: caseResults.length,
    passed,
    failed,
    errors,
    durationMs: Date.now() - started,
    totalCostUsd: config.pricing ? totalCost : null,
    cases: caseResults,
  };
}

module.exports = { runSuite };
