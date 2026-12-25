# Contributing to promptci

Thanks for helping make prompt regressions fail in CI instead of in production.

## Ground rules

- **Zero dependencies.** This is a feature, not an accident. PRs that add a runtime dependency will be asked to remove it — the YAML parser, CLI and test setup are all hand-rolled on purpose.
- **Node ≥ 18**, Windows/macOS/Linux. No platform-specific shell tricks in the code.
- **Never handle API keys** beyond reading the env var named in config. Keys must never be logged, reported, or accepted from a config file.
- Keep the surface small: one job (run prompt assertions, exit with a useful code), done well.

## Getting started

```bash
git clone https://github.com/Refrased/promptci.git
cd promptci
npm test                                        # node --test, no install needed
node bin/promptci.js run examples/support-bot.promptci.yml
```

## Making a change

1. Add or update tests in `test/` — every behaviour change needs one.
2. Run `npm test` and the example suite; both must pass.
3. If you change the schema or CLI, update the README tables in the same PR.
4. Keep commits focused; describe the *why* in the PR, not just the what.

## Reporting bugs

Use the bug report template. Include your suite file (with keys removed — keys belong in env vars anyway), the command you ran, expected vs actual output, and your Node version (`node --version`).

## Ideas

Feature requests are welcome via the issue template. Check the roadmap in the README first — your idea might already be on it.
