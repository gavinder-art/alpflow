// Thin wrappers around text-llm.service.js for AI agent builder and helper:
// retries, timeouts, finish-reason checks, JSON parsing, and INR token/cost accounting.
const { chatComplete, parseJsonReply, getUtilityModel } = require('../text-llm.service');

const DEEPSEEK_INPUT_PER_1M_INR = 14.0;
const DEEPSEEK_CACHED_INPUT_PER_1M_INR = 0.25;
const DEEPSEEK_OUTPUT_PER_1M_INR = 55.0;

const SARVAM_LLM_INPUT_PER_1M_INR = 15.0;
const SARVAM_LLM_CACHED_INPUT_PER_1M_INR = 5.0;
const SARVAM_LLM_OUTPUT_PER_1M_INR = 60.0;

function getLlmModelRates(modelName = '') {
  const normalized = String(modelName || '').toLowerCase();
  if (normalized.includes('sarvam')) {
    return {
      inputPerMillionInr: SARVAM_LLM_INPUT_PER_1M_INR,
      cachedInputPerMillionInr: SARVAM_LLM_CACHED_INPUT_PER_1M_INR,
      outputPerMillionInr: SARVAM_LLM_OUTPUT_PER_1M_INR
    };
  }
  return {
    inputPerMillionInr: DEEPSEEK_INPUT_PER_1M_INR,
    cachedInputPerMillionInr: DEEPSEEK_CACHED_INPUT_PER_1M_INR,
    outputPerMillionInr: DEEPSEEK_OUTPUT_PER_1M_INR
  };
}

function llmCostInr(modelName, { inputTokens = 0, cachedTokens = 0, outputTokens = 0 } = {}) {
  const rates = getLlmModelRates(modelName);
  const input = Math.max(0, Number(inputTokens) || 0);
  const cached = Math.min(input, Math.max(0, Number(cachedTokens) || 0));
  const output = Math.max(0, Number(outputTokens) || 0);
  return ((input - cached) * rates.inputPerMillionInr + cached * rates.cachedInputPerMillionInr + output * rates.outputPerMillionInr) / 1e6;
}

const getAgentAiModel = () => getUtilityModel();
const ATTEMPTS = 3;
const RETRY_PAUSE_MS = [0, 2000, 5000];
const pause = (ms, signal) => new Promise((resolve, reject) => {
  if (!ms) return resolve();
  const t = setTimeout(resolve, ms);
  signal?.addEventListener?.('abort', () => { clearTimeout(t); reject(new Error('aborted')); }, { once: true });
});
const attemptModels = () => Array(ATTEMPTS).fill(getAgentAiModel());

const getBuilderModels = attemptModels;
const getHelperModels = attemptModels;
const getVerifierModels = attemptModels;
const getFastModels = attemptModels;

function createUsageTracker() {
  const usage = { calls: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, costInr: 0, models: {} };
  usage.add = (model, u) => {
    if (!u) return;
    const input = Number(u.inputTokens || 0);
    const cached = Number(u.cachedTokens || 0);
    const output = Number(u.outputTokens || 0);
    const cost = llmCostInr(model, { inputTokens: input, cachedTokens: cached, outputTokens: output });
    usage.calls += 1;
    usage.inputTokens += input;
    usage.cachedTokens += cached;
    usage.outputTokens += output;
    usage.costInr = Math.round((usage.costInr + cost) * 10000) / 10000;
    usage.models[model] = (usage.models[model] || 0) + 1;
  };
  usage.toJSON = () => ({
    calls: usage.calls,
    inputTokens: usage.inputTokens,
    cachedTokens: usage.cachedTokens,
    outputTokens: usage.outputTokens,
    costInr: usage.costInr,
    models: usage.models
  });
  return usage;
}

async function attemptLoop({ models, signal, label, run }) {
  let lastErr = null;
  const list = models || attemptModels();
  for (let i = 0; i < list.length; i++) {
    const model = list[i];
    if (signal?.aborted) throw new Error('aborted');
    if (i > 0) await pause(process.env.NODE_ENV === 'test' ? 0 : (RETRY_PAUSE_MS[i] ?? 5000), signal);
    try {
      return await run(model);
    } catch (err) {
      lastErr = err;
      if (err?.message === 'aborted') throw err;
      console.warn(`[AI-AGENT ${label}] model=${model} failed: ${err?.message || err}`);
      const isTimeout = /timed out|TimeoutError|AbortError/i.test(String(err?.message || err?.name || ''));
      const isSameAsNext = i + 1 < list.length && list[i + 1] === model;
      if (isTimeout && isSameAsNext && i >= 1) {
        console.warn(`[AI-AGENT ${label}] skipping further retry on identical model after two timeouts`);
        break;
      }
    }
  }
  throw lastErr || new Error('No model available');
}

const parseFence = (t) => String(t || '').replace(/^\s*```[\w-]*\n?/, '').replace(/\n?```\s*$/, '').trim();

async function generateText({
  system,
  user,
  models,
  temperature = 0.4,
  maxOutputTokens = 16384,
  thinking = true,
  thinkingBudget = null, // eslint-disable-line no-unused-vars
  timeoutMs = 120000,
  signal = null,
  usage = null,
  label = 'llm'
}) {
  return attemptLoop({
    models: models || attemptModels(),
    signal,
    label,
    run: async (model) => {
      const out = await chatComplete({ system, user, thinking, temperature, maxOutputTokens, timeoutMs, signal, retries: 1 });
      usage?.add(out.model || model, out.usage);
      if (!out.text) throw new Error('empty reply');
      if (out.finishReason !== 'STOP') throw new Error(`incomplete reply (${out.finishReason})`);
      return { text: parseFence(out.text), model: out.model || model };
    }
  });
}

async function generateJson({
  system,
  user,
  schema,
  models,
  temperature = 0.2,
  maxOutputTokens = 8192,
  thinking = true,
  thinkingBudget = null, // eslint-disable-line no-unused-vars
  timeoutMs = 90000,
  signal = null,
  usage = null,
  label = 'llm-json'
}) {
  return attemptLoop({
    models: models || attemptModels(),
    signal,
    label,
    run: async (model) => {
      const out = await chatComplete({ system, user, json: true, schema, thinking, temperature, maxOutputTokens, timeoutMs, signal, retries: 1 });
      usage?.add(out.model || model, out.usage);
      if (!out.text) throw new Error('empty reply');
      if (out.finishReason !== 'STOP') throw new Error(`incomplete reply (${out.finishReason})`);
      return { data: parseJsonReply(out.text), model: out.model || model };
    }
  });
}

module.exports = {
  getAgentAiModel,
  getBuilderModels,
  getHelperModels,
  getVerifierModels,
  getFastModels,
  createUsageTracker,
  llmCostInr,
  generateText,
  generateJson
};
