<div align="center">

# promptci

**Regression tests for LLM prompts, in CI.**

[![CI](https://img.shields.io/github/actions/workflow/status/Refrased/promptci/ci.yml?branch=main&color=ff4655)](https://github.com/Refrased/promptci/actions)
[![Node](https://img.shields.io/badge/node-%3E%3D18-ff4655)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-ff4655)](LICENSE)
[![Dependencies: 0](https://img.shields.io/badge/dependencies-0-ff4655)](package.json)

</div>

You changed one line in the system prompt. The bot now promises refunds it shouldn't, forgets the JSON format, and costs 3× more per call. You find out from a user.

**promptci** is a tiny, zero-dependency CLI that runs your prompts against assertions — contains, regex, valid JSON, schema, latency, cost — and fails your build when a prompt change breaks behaviour. Like unit tests, but for prompts.

```console
$ promptci run examples/support-bot.promptci.yml

  promptci support-bot (mock · mock)

  PASS  greeting (0ms · ~$0.000008)
  PASS  refund-policy (0ms · ~$0.000010)
  PASS  order-status (0ms · ~$0.000011)
  PASS  structured-answer (0ms · ~$0.000010)

  ✓ 4/4 passed · 0.00s · est. cost ~$0.000040
```

And when a regression slips in, CI goes red with the exact assertion that broke:

```console
$ promptci run examples/failing.promptci.yml

  promptci failing-demo (mock · mock)

  FAIL  refund-policy (0ms)
        ✗ contains: missing "30 days"
        ✗ not_contains: must not contain "No refunds", but it does

  ✗ 0/1 passed · 1 failed · 0.00s

$ echo $?
1
```

## Quickstart

promptci isn't on npm yet — install from GitHub for now:

```bash
git clone https://github.com/Refrased/promptci.git
cd promptci
npm link          # puts `promptci` on your PATH (or just use: node bin/promptci.js)
```

Then scaffold a suite and run it — the example uses the offline mock provider, so it works with no API key:

```bash
promptci init                 # creates promptci.yml
promptci run promptci.yml     # ✓ 3/3 passed
```

Requires Node.js ≥ 18. Windows, macOS and Linux. Zero dependencies — nothing to audit, nothing to break.

## A suite file

```yaml
name: support-bot
provider: openai-compatible
model: gpt-4o-mini
base_url: https://api.openai.com/v1
api_key_env: OPENAI_API_KEY   # env var NAME only — never put the key in this file

pricing:                      # per 1k tokens, for cost assertions/estimates
  input_per_1k_usd: 0.00015
  output_per_1k_usd: 0.0006

defaults:
  system: "You are a friendly support agent. Be brief."

cases:
  - name: refund-policy
    prompt: "What is your refund policy for {{product}}?"
    vars:
      product: shoes
    assertions:
      contains: "30 days"
      not_contains: "no refunds"
      max_latency_ms: 5000
      max_cost_usd: 0.01

  - name: structured-answer
    prompt: 'Classify "I want my money back". Reply with JSON only.'
    assertions:
      json: true
      json_schema:
        required: [intent, confidence]
        types:
          intent: string
          confidence: number
```

## Schema reference

### Suite

| Field | Required | Description |
|---|---|---|
| `name` | no | Suite name shown in reports (default `promptci suite`) |
| `provider` | no | `mock` (default, offline) or `openai-compatible` |
| `model` | for real providers | Model name sent to the provider |
| `base_url` | no | OpenAI-compatible base URL (default `https://api.openai.com/v1`) |
| `api_key_env` | no | Name of the env var holding the API key (default `OPENAI_API_KEY`) |
| `timeout_ms` | no | Per-request timeout (default `30000`) |
| `pricing.input_per_1k_usd` | no | Input price per 1k tokens — enables cost output + `max_cost_usd` |
| `pricing.output_per_1k_usd` | no | Output price per 1k tokens |
| `defaults.system` | no | System prompt for cases that don't set one |
| `defaults.vars` | no | Template variables merged into every case |
| `defaults.temperature` / `defaults.max_tokens` | no | Passed through to the provider |
| `mock.*` | mock only | See [Providers](#providers) |
| `cases` | **yes** | Non-empty list of cases |

### Case

| Field | Required | Description |
|---|---|---|
| `name` | **yes** | Unique case name (also the mock-response key) |
| `prompt` | **yes** | User prompt; supports `{{var}}` templating |
| `vars` | no | Variables for this case (override `defaults.vars`) |
| `system` | no | System prompt override |
| `temperature` / `max_tokens` | no | Per-case provider overrides |
| `assertions` | no | Map of assertions below |

A missing `{{var}}` is an error, never silently sent to the model.

### Assertions

| Assertion | Value | Passes when |
|---|---|---|
| `contains` | string or list | response includes each string |
| `not_contains` | string or list | response includes none of them |
| `regex` | string or list | each JavaScript `RegExp` matches |
| `json` | `true` | response parses as JSON |
| `json_schema` | `{required: [...], types: {key: type}}` | JSON object has the required keys with the given types (`string`, `number`, `boolean`, `object`, `array`, `null`) |
| `min_length` / `max_length` | number | response length (chars) is within bounds |
| `max_latency_ms` | number | provider responded within the budget |
| `max_cost_usd` | number | estimated cost is within budget (needs `pricing`) |

Cost uses the provider's reported `usage` tokens when available; otherwise it estimates ~4 characters per token and marks the figure with `~`. Either way it's an estimate — your invoice is the source of truth.

## Providers

### `mock` — deterministic, offline

For demos, local development, and testing your test setup without burning tokens. Responses resolve in this order:

```yaml
provider: mock
mock:
  responses:                  # 1. exact match by case name
    greeting: "Hi there! How can I help you today?"
  rules:                      # 2. first regex rule matching the rendered prompt
    - pattern: "order status"
      response: "Your order should arrive in 2 days."
  mode: echo                  # 3. (optional) return the rendered prompt itself
  default_response: "..."     # 4. fallback
  latency_ms: 250             # optional: simulate latency (really waits)
```

### `openai-compatible` — any `/chat/completions` endpoint

Works with OpenAI and anything speaking the same API (point `base_url` at it). The API key is read **only** from the environment variable named by `api_key_env` — it is never taken from the config file, never logged, and never included in reports.

```bash
export OPENAI_API_KEY="sk-..."   # placeholder — use your real key, in your shell/CI secrets
promptci run suite.yml
```

## CLI

```console
promptci run <file> [--json] [--ci]
promptci init [file] [--force]
promptci --help | --version
```

- `--json` prints a machine-readable report (per-case status, latency, cost, assertion detail, response).
- `--ci` disables colour for clean CI logs.
- Suite files can be `.yml`, `.yaml`, or `.json` (same schema).

**Exit codes:** `0` all passed · `1` assertion failures or case errors · `2` config/usage error.

### YAML subset, honestly

To stay zero-dependency, promptci ships its own small YAML parser. It supports block mappings/sequences, quoted and plain scalars, numbers/booleans/null, block scalars (`|`, `>`), one-line flow collections (`[a, b]`, `{a: 1}`), and comments — everything the schema above needs. It does **not** support anchors/aliases, merge keys, tags, multi-line plain scalars, or multiple documents. If you need full YAML, use a `.json` suite instead; the schema is identical.

## Use it in GitHub Actions

```yaml
name: prompt-tests
on: [push, pull_request]

jobs:
  promptci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Install promptci
        run: |
          git clone --depth 1 https://github.com/Refrased/promptci.git /tmp/promptci
          ln -s /tmp/promptci/bin/promptci.js /usr/local/bin/promptci
      - name: Run prompt regression tests
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
        run: promptci run suite.yml --ci
```

A failed assertion exits `1` and fails the job — that's the whole point.

## Roadmap

- [ ] Publish to npm (`npx promptci`)
- [ ] Parallel case execution with a concurrency cap
- [ ] Snapshot assertions (diff against a saved baseline response)
- [ ] LLM-as-judge assertion (opt-in, bring your own judge model)
- [ ] More providers (Anthropic, Gemini) behind the same interface
- [ ] JUnit XML report output for CI dashboards

## Contributing

Issues and PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). `npm test` runs the full suite (Node's built-in test runner, still zero dependencies).

## License

[MIT](LICENSE) © Refrased

---

If promptci catches a broken prompt before your users do, a ⭐ helps other people find it.

Built by [Refrased](https://refrased.dev) · contact@refrased.dev
