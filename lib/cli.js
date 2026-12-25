'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { loadConfigFile, ConfigError } = require('./config');
const { runSuite } = require('./runner');
const { renderPretty, renderJson } = require('./report');
const { SCAFFOLD } = require('./scaffold');

const VERSION = require('../package.json').version;

const HELP = `promptci — regression tests for LLM prompts, in CI.

Usage:
  promptci run <file> [--json] [--ci]   run a suite (.yml, .yaml or .json)
  promptci init [file] [--force]        scaffold an example suite (default: promptci.yml)
  promptci --help                       show this help
  promptci --version                    show version

Exit codes:
  0  all cases passed
  1  assertion failures (or case errors) — fail the build
  2  config / usage error

Examples:
  promptci init
  promptci run promptci.yml
  promptci run examples/support-bot.promptci.yml --ci
  promptci run suite.yml --json > report.json
`;

/**
 * Returns an exit code instead of calling process.exit, so it is testable.
 * io: { stdout(text), stderr(text), isTTY }
 */
async function main(argv, io = {}) {
  const out = io.stdout || ((s) => process.stdout.write(s));
  const err = io.stderr || ((s) => process.stderr.write(s));
  const isTTY = io.isTTY !== undefined ? io.isTTY : Boolean(process.stdout.isTTY);

  const args = [...argv];
  const cmd = args.shift();

  if (cmd === undefined || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    out(HELP);
    return cmd === undefined ? 2 : 0;
  }
  if (cmd === '--version' || cmd === '-v' || cmd === 'version') {
    out(`promptci ${VERSION}\n`);
    return 0;
  }

  if (cmd === 'init') {
    const force = args.includes('--force');
    const file = args.find((a) => !a.startsWith('--')) || 'promptci.yml';
    const unknown = args.filter((a) => a.startsWith('--') && a !== '--force');
    if (unknown.length) {
      err(`promptci: unknown option ${unknown[0]}\n\n${HELP}`);
      return 2;
    }
    if (fs.existsSync(file) && !force) {
      err(`promptci: ${file} already exists (use --force to overwrite)\n`);
      return 2;
    }
    try {
      fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
      fs.writeFileSync(file, SCAFFOLD);
    } catch (e) {
      err(`promptci: cannot write ${file}: ${e.message}\n`);
      return 2;
    }
    out(`Created ${file}\nRun it with: promptci run ${file}\n`);
    return 0;
  }

  if (cmd === 'run') {
    const json = args.includes('--json');
    const ci = args.includes('--ci');
    const unknown = args.filter((a) => a.startsWith('--') && a !== '--json' && a !== '--ci');
    if (unknown.length) {
      err(`promptci: unknown option ${unknown[0]}\n\n${HELP}`);
      return 2;
    }
    const file = args.find((a) => !a.startsWith('--'));
    if (!file) {
      err(`promptci: run needs a suite file\n\n${HELP}`);
      return 2;
    }
    let config;
    try {
      config = loadConfigFile(file);
    } catch (e) {
      if (e instanceof ConfigError) {
        err(`promptci: ${e.message}\n`);
        return 2;
      }
      throw e;
    }
    const report = await runSuite(config, { fetchImpl: io.fetchImpl });
    if (json) {
      out(`${renderJson(report)}\n`);
    } else {
      const color = isTTY && !ci && !process.env.NO_COLOR;
      out(`${renderPretty(report, { color })}\n`);
    }
    return report.failed === 0 && report.errors === 0 ? 0 : 1;
  }

  err(`promptci: unknown command "${cmd}"\n\n${HELP}`);
  return 2;
}

module.exports = { main, HELP, VERSION };
