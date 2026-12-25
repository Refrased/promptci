'use strict';

const SCAFFOLD = `# promptci suite — regression tests for your prompts.
# Run it:  promptci run promptci.yml
# Docs:    https://github.com/Refrased/promptci

name: support-bot
provider: mock          # mock (offline, deterministic) | openai-compatible
model: mock

# Optional: used for max_cost_usd assertions and cost estimates.
pricing:
  input_per_1k_usd: 0.00015
  output_per_1k_usd: 0.0006

defaults:
  system: "You are a friendly support agent. Be brief."

# Mock provider: canned, deterministic responses so this runs offline.
# Switch provider to openai-compatible (+ base_url, model, and an
# OPENAI_API_KEY env var) to test against a real model.
mock:
  responses:
    greeting: "Hi there! How can I help you today?"
    refund-policy: "You can request a refund within 30 days of purchase."
  rules:
    - pattern: "order status"
      response: "Your order is on its way and should arrive in 2 days."
  default_response: "Sorry, I don't have an answer for that yet."

cases:
  - name: greeting
    prompt: "Say hello to {{name}}"
    vars:
      name: Alex
    assertions:
      contains: "How can I help"
      max_length: 120
      max_latency_ms: 5000

  - name: refund-policy
    prompt: "What is your refund policy?"
    assertions:
      contains: "30 days"
      not_contains: "no refunds"
      max_cost_usd: 0.01

  - name: order-status
    prompt: "What is my order status?"
    assertions:
      regex: "arrive in [0-9]+ days"
`;

module.exports = { SCAFFOLD };
