// Text LLM client for AI Agent Builder and Edit Helper.
// Runs DeepSeek V4.1 Flash on Sarvam's OpenAI-compatible v2 chat endpoint using SARVAM_API_KEY.

const DEFAULT_URL = 'https://api.sarvam.ai/v2/chat/completions';
const DEFAULT_MODEL = 'deepseekv4.1-flash-1017';

const THINKING_ROOM = 48000;
const NO_THINKING_ROOM = 1024;
const MAX_TOKENS_CAP = 131072;

const getUtilityModel = () => process.env.UTILITY_LLM_MODEL || DEFAULT_MODEL;
const getUrl = () => process.env.UTILITY_LLM_URL || DEFAULT_URL;

class LlmError extends Error {
  constructor(message, { status = null, retryable = false } = {}) {
    super(message);
    this.status = status;
    this.retryable = retryable;
  }
}

function combineSignals(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  return signal;
}

const FINISH = { stop: 'STOP', length: 'MAX_TOKENS', content_filter: 'SAFETY' };

async function requestOnce({ messages, json, thinking, temperature, maxTokens, timeoutMs, signal }) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) throw new LlmError('SARVAM_API_KEY is not configured in backend environment variables.');
  const body = { model: getUtilityModel(), messages, temperature, max_tokens: maxTokens };
  if (json) body.response_format = { type: 'json_object' };
  if (thinking === false) body.reasoning_effort = 'none';

  let res;
  try {
    res = await fetch(getUrl(), {
      method: 'POST',
      headers: { 'api-subscription-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: combineSignals(signal, timeoutMs)
    });
  } catch (err) {
    if (signal?.aborted) throw new LlmError('aborted');
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new LlmError(
      timedOut ? `timed out after ${timeoutMs}ms` : `network error: ${err?.message || err}`,
      { retryable: !timedOut }
    );
  }

  const raw = await res.text();
  if (!res.ok) {
    throw new LlmError(`LLM HTTP ${res.status}: ${raw.slice(0, 300)}`, {
      status: res.status,
      retryable: res.status === 429 || res.status >= 500
    });
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new LlmError('LLM returned a non-JSON response', { retryable: true });
  }

  const choice = data?.choices?.[0] || {};
  const usage = data?.usage || {};
  const reasoningTokens = Number(usage.completion_tokens_details?.reasoning_tokens || 0);
  const completionTokens = Number(usage.completion_tokens || 0);
  return {
    text: String(choice.message?.content || '').trim(),
    finishReason: FINISH[choice.finish_reason] || String(choice.finish_reason || 'UNKNOWN').toUpperCase(),
    model: data?.model || body.model,
    usage: {
      inputTokens: Number(usage.prompt_tokens || 0),
      cachedTokens: Number(usage.prompt_tokens_details?.cached_tokens || 0),
      outputTokens: completionTokens,
      reasoningTokens
    }
  };
}

async function chatComplete({
  system = '',
  user,
  json = false,
  schema = null,
  thinking = true,
  temperature = 0.2,
  maxOutputTokens = 4096,
  timeoutMs = 60000,
  signal = null,
  retries = 2
}) {
  let sys = system || '';
  if (json && schema) sys += `${sys ? '\n\n' : ''}Return ONLY one JSON object that matches this schema:\n${JSON.stringify(schema)}`;
  else if (json) sys += `${sys ? '\n\n' : ''}Return ONLY one valid JSON object.`;
  const messages = [];
  if (sys) messages.push({ role: 'system', content: sys });
  messages.push({ role: 'user', content: String(user ?? '') });
  const maxTokens = Math.min(MAX_TOKENS_CAP, Math.max(1, maxOutputTokens) + (thinking === false ? NO_THINKING_ROOM : THINKING_ROOM));

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new LlmError('aborted');
    try {
      return await requestOnce({ messages, json, thinking, temperature, maxTokens, timeoutMs, signal });
    } catch (err) {
      lastErr = err;
      if (!err?.retryable || attempt === retries) break;
      await new Promise(r => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function parseJsonReply(text) {
  const clean = String(text || '').replace(/^\s*```[\w-]*\n?/, '').replace(/\n?```\s*$/, '').trim();
  return JSON.parse(clean);
}

async function chatJson(opts) {
  const out = await chatComplete({ ...opts, json: true });
  if (out.finishReason !== 'STOP') throw new LlmError(`incomplete reply (${out.finishReason})`);
  return { ...out, data: parseJsonReply(out.text) };
}

module.exports = {
  getUtilityModel,
  LlmError,
  chatComplete,
  parseJsonReply,
  chatJson
};
