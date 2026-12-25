'use strict';

const fs = require('node:fs');
const { parseYaml } = require('./yaml');

class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

function loadConfigFile(filePath) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new ConfigError(`cannot read ${filePath}: ${err.message}`);
  }
  let data;
  if (/\.json$/i.test(filePath)) {
    try {
      data = JSON.parse(text);
    } catch (err) {
      throw new ConfigError(`invalid JSON in ${filePath}: ${err.message}`);
    }
  } else {
    try {
      data = parseYaml(text);
    } catch (err) {
      throw new ConfigError(`${filePath}: ${err.message}`);
    }
  }
  return validateConfig(data, filePath);
}

function validateConfig(data, source = 'config') {
  const fail = (msg) => { throw new ConfigError(`${source}: ${msg}`); };
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail('top level must be a mapping');

  const config = { ...data };
  config.name = config.name !== undefined ? String(config.name) : 'promptci suite';
  config.provider = config.provider !== undefined ? String(config.provider) : 'mock';
  if (!['mock', 'openai-compatible'].includes(config.provider)) {
    fail(`provider must be "mock" or "openai-compatible", got ${JSON.stringify(config.provider)}`);
  }
  if (config.provider === 'openai-compatible' && !config.model) {
    fail('model is required for the openai-compatible provider');
  }
  config.model = config.model !== undefined ? String(config.model) : 'mock';
  if (config.defaults !== undefined && (typeof config.defaults !== 'object' || Array.isArray(config.defaults))) {
    fail('defaults must be a mapping');
  }
  if (config.pricing !== undefined) {
    if (typeof config.pricing !== 'object' || Array.isArray(config.pricing)) fail('pricing must be a mapping');
    for (const k of ['input_per_1k_usd', 'output_per_1k_usd']) {
      if (config.pricing[k] !== undefined && Number.isNaN(Number(config.pricing[k]))) {
        fail(`pricing.${k} must be a number`);
      }
    }
  }
  if (!Array.isArray(config.cases) || config.cases.length === 0) {
    fail('cases must be a non-empty list');
  }
  const seen = new Set();
  config.cases.forEach((c, i) => {
    const where = `cases[${i}]`;
    if (!c || typeof c !== 'object' || Array.isArray(c)) fail(`${where} must be a mapping`);
    if (!c.name) fail(`${where} is missing name`);
    c.name = String(c.name);
    if (seen.has(c.name)) fail(`duplicate case name "${c.name}"`);
    seen.add(c.name);
    if (c.prompt === undefined || c.prompt === null || String(c.prompt) === '') {
      fail(`case "${c.name}" is missing prompt`);
    }
    c.prompt = String(c.prompt);
    if (c.system !== undefined && c.system !== null) c.system = String(c.system);
    if (c.vars !== undefined && (typeof c.vars !== 'object' || Array.isArray(c.vars))) {
      fail(`case "${c.name}": vars must be a mapping`);
    }
    if (c.assertions !== undefined && (typeof c.assertions !== 'object' || Array.isArray(c.assertions))) {
      fail(`case "${c.name}": assertions must be a mapping`);
    }
  });
  return config;
}

module.exports = { loadConfigFile, validateConfig, ConfigError };
