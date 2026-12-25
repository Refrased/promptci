'use strict';

/**
 * Cost estimation from per-1k-token prices in config:
 *   pricing:
 *     input_per_1k_usd: 0.00015
 *     output_per_1k_usd: 0.0006
 *
 * When the provider returns usage, real token counts are used. When it
 * doesn't (mock provider, some compatible endpoints), tokens are estimated
 * at ~4 characters per token and the result is flagged estimated: true.
 * It is an estimate either way — your invoice is the source of truth.
 */

function estimateTokens(text) {
  if (!text) return 0;
  return Math.max(1, Math.ceil(String(text).length / 4));
}

function calculateCost({ usage, promptText = '', responseText = '', pricing }) {
  if (!pricing) return { costUsd: null, estimated: false, inputTokens: null, outputTokens: null };
  const inputPer1k = Number(pricing.input_per_1k_usd ?? 0);
  const outputPer1k = Number(pricing.output_per_1k_usd ?? 0);

  let inputTokens;
  let outputTokens;
  let estimated = false;
  if (usage && (usage.prompt_tokens != null || usage.completion_tokens != null)) {
    inputTokens = Number(usage.prompt_tokens ?? 0);
    outputTokens = Number(usage.completion_tokens ?? 0);
  } else {
    inputTokens = estimateTokens(promptText);
    outputTokens = estimateTokens(responseText);
    estimated = true;
  }
  const costUsd = (inputTokens / 1000) * inputPer1k + (outputTokens / 1000) * outputPer1k;
  return { costUsd, estimated, inputTokens, outputTokens };
}

module.exports = { calculateCost, estimateTokens };
