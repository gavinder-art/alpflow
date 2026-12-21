import axios from 'axios';

export function getCsrfHeaders() {
  const csrfToken = document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '';
  return csrfToken ? { 'X-CSRF-Token': csrfToken } : {};
}

export async function aiRequest(url, { method = 'GET', body } = {}) {
  try {
    const res = await axios({
      url,
      method,
      data: body,
      withCredentials: true,
      headers: method === 'GET' ? {} : getCsrfHeaders()
    });
    return res.data;
  } catch (axiosErr) {
    const data = axiosErr.response?.data || {};
    const status = axiosErr.response?.status;
    const err = new Error(data.error || data.message || axiosErr.message || `Request failed (${status || 'network'})`);
    err.status = status;
    err.code = data.code;
    err.data = data;
    throw err;
  }
}

export const newRequestId = () => {
  try {
    return (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');
  } catch {
    return `${Date.now()}${Math.random().toString(36).slice(2)}`;
  }
};

export const safeStorage = {
  get(key, store = 'local') {
    try { return JSON.parse((store === 'session' ? sessionStorage : localStorage).getItem(key) || 'null'); } catch { return null; }
  },
  set(key, value, store = 'local') {
    try { (store === 'session' ? sessionStorage : localStorage).setItem(key, JSON.stringify(value)); } catch {}
  },
  remove(key, store = 'local') {
    try { (store === 'session' ? sessionStorage : localStorage).removeItem(key); } catch {}
  }
};

export const compileScriptApi = (payload) =>
  aiRequest('/api/ai-agent/compile-script', { method: 'POST', body: payload });

export const parsePriceTableApi = (tableText) =>
  aiRequest('/api/ai-agent/parse-price-table', { method: 'POST', body: { tableText } });

export const chatRefineScriptApi = (payload) =>
  aiRequest('/api/ai-agent/chat-refine-script', { method: 'POST', body: payload });

export const applyGapChipApi = (payload) =>
  aiRequest('/api/ai-agent/apply-gap-chip', { method: 'POST', body: payload });

export const startCompiledBuildApi = (payload) =>
  aiRequest('/api/ai-agent/builds', { method: 'POST', body: payload });

export const simulateCompiledTurnApi = (payload) =>
  aiRequest('/api/ai-agent/simulate-compiled-turn', { method: 'POST', body: payload });

export const simulateCompiledSuiteApi = (payload) =>
  aiRequest('/api/ai-agent/simulate-compiled-suite', { method: 'POST', body: payload });

export const trainAgentTurnApi = (agentId, payload) =>
  aiRequest(`/api/agent/${encodeURIComponent(agentId)}/train-turn`, { method: 'POST', body: payload });
