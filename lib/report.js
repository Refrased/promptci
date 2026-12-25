'use strict';

function makePainter(enabled) {
  const wrap = (code) => (s) => (enabled ? `\x1b[${code}m${s}\x1b[0m` : String(s));
  return {
    green: wrap('32'),
    red: wrap('31'),
    yellow: wrap('33'),
    dim: wrap('2'),
    bold: wrap('1'),
    accent: wrap('38;2;255;70;85'), // #ff4655
  };
}

function formatCost(costUsd, estimated) {
  if (costUsd === null || costUsd === undefined) return null;
  return `${estimated ? '~' : ''}$${costUsd.toFixed(6)}`;
}

function renderPretty(report, { color = false } = {}) {
  const c = makePainter(color);
  const lines = [];
  lines.push('');
  lines.push(`  ${c.accent('promptci')} ${c.bold(report.suite)} ${c.dim(`(${report.provider} · ${report.model})`)}`);
  lines.push('');

  for (const testCase of report.cases) {
    const meta = [`${Math.round(testCase.latencyMs)}ms`];
    const cost = formatCost(testCase.costUsd, testCase.costEstimated);
    if (cost) meta.push(cost);
    if (testCase.status === 'passed') {
      lines.push(`  ${c.green('PASS')}  ${testCase.name} ${c.dim(`(${meta.join(' · ')})`)}`);
    } else if (testCase.status === 'failed') {
      lines.push(`  ${c.red('FAIL')}  ${testCase.name} ${c.dim(`(${meta.join(' · ')})`)}`);
      for (const a of testCase.assertions) {
        if (!a.passed) lines.push(`        ${c.red('✗')} ${a.type}: ${a.message}`);
      }
    } else {
      lines.push(`  ${c.yellow('ERROR')} ${testCase.name}`);
      lines.push(`        ${c.yellow('!')} ${testCase.error}`);
    }
  }

  lines.push('');
  const summary = `${report.passed}/${report.total} passed`;
  const bits = [summary];
  if (report.failed) bits.push(`${report.failed} failed`);
  if (report.errors) bits.push(`${report.errors} error${report.errors === 1 ? '' : 's'}`);
  bits.push(`${(report.durationMs / 1000).toFixed(2)}s`);
  const totalCost = formatCost(report.totalCostUsd, report.cases.some((x) => x.costEstimated));
  if (totalCost) bits.push(`est. cost ${totalCost}`);
  const allPassed = report.failed === 0 && report.errors === 0;
  lines.push(`  ${allPassed ? c.green('✓') : c.red('✗')} ${bits.join(' · ')}`);
  lines.push('');
  return lines.join('\n');
}

function renderJson(report) {
  return JSON.stringify(
    {
      suite: report.suite,
      provider: report.provider,
      model: report.model,
      total: report.total,
      passed: report.passed,
      failed: report.failed,
      errors: report.errors,
      duration_ms: report.durationMs,
      total_cost_usd: report.totalCostUsd,
      cases: report.cases.map((testCase) => ({
        name: testCase.name,
        status: testCase.status,
        latency_ms: Math.round(testCase.latencyMs),
        cost_usd: testCase.costUsd,
        cost_estimated: testCase.costEstimated,
        response: testCase.response,
        error: testCase.error,
        assertions: testCase.assertions,
      })),
    },
    null,
    2
  );
}

module.exports = { renderPretty, renderJson };
