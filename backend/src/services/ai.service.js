const axios = require('axios');

const BASE_URL = process.env.VISTARA_BASE_URL || 'https://app.vistaraai.in';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Execute request to Vistara AI API with rate limiting and retry handling
 */
async function requestVistara(path, { method = 'GET', body, headers = {}, idempotent = method === 'GET' } = {}) {
  const apiKey = process.env.VISTARA_API_KEY;
  if (!apiKey) {
    throw new Error('VISTARA_API_KEY is not configured in environment variables');
  }

  const url = `${BASE_URL}${path}`;
  const reqHeaders = {
    'x-api-key': apiKey,
    'Content-Type': 'application/json',
    ...headers
  };

  for (let attempt = 1; ; attempt++) {
    try {
      const response = await axios({
        url,
        method,
        headers: reqHeaders,
        data: body,
        timeout: 15000
      });
      return response.data;
    } catch (err) {
      const status = err.response?.status;
      const data = err.response?.data || {};
      const errorMessage = data.error || err.message;

      // 429 Rate Limit and 503 Service Unavailable are safe to retry
      const retryable = status === 429 || status === 503 || (idempotent && status >= 500);

      if (!retryable || attempt >= 3) {
        console.error(`[Vistara Service] Request failed (${method} ${path}):`, errorMessage);
        const error = new Error(errorMessage);
        error.status = status;
        error.data = data;
        throw error;
      }

      const retryAfter = Number(err.response?.headers?.['retry-after'] || 5);
      const waitTime = status === 429 ? retryAfter * 1000 : 1000 * Math.pow(2, attempt);
      console.warn(`[Vistara Service] Retrying in ${waitTime}ms due to status ${status} (${errorMessage})...`);
      await sleep(waitTime);
    }
  }
}

/**
 * Initiates an outbound AI call via Vistara AI
 */
async function startCall({
  phone,
  agentId,
  name = 'Customer',
  metadata = {},
  test = false,
  callingNumberType = 'general',
  callingNumber = null
}) {
  const headers = test ? { 'x-call-type': 'test' } : { 'x-call-type': 'general' };
  let cleanCallingNumber = callingNumber ? String(callingNumber).replace(/[\s\-()]/g, '') : '';
  if (/^\d{10}$/.test(cleanCallingNumber)) {
    cleanCallingNumber = `+91${cleanCallingNumber}`;
  }
  if (callingNumberType === 'dedicated' && cleanCallingNumber) {
    headers['x-calling-number-type'] = 'dedicated';
    headers['x-calling-number'] = cleanCallingNumber;
  }

  console.log(`[Vistara Service] Initiating call for agent ${agentId} with headers:`, JSON.stringify(headers));
  const payload = {
    phone,
    agentId,
    name,
    metadata
  };

  const response = await requestVistara('/api/v1/calls/initiate', {
    method: 'POST',
    headers,
    body: payload,
    idempotent: false
  });

  return response; // { success: true, callId: "...", message: "..." }
}

/**
 * Fetch call status and full result details
 */
async function getCall(callId) {
  return requestVistara(`/api/v1/calls/${encodeURIComponent(callId)}`, {
    method: 'GET',
    idempotent: true
  });
}

/**
 * List all active/paused agents in the account
 */
async function listAgents(params = {}) {
  const query = new URLSearchParams(params).toString();
  const path = query ? `/api/v1/agents?${query}` : '/api/v1/agents';
  return requestVistara(path, { method: 'GET', idempotent: true });
}

/**
 * Retrieve full agent details including system_instruction and deliverables
 */
async function getAgent(agentId) {
  return requestVistara(`/api/v1/agents/${encodeURIComponent(agentId)}`, {
    method: 'GET',
    idempotent: true
  });
}

/**
 * Create a new voice agent on Vistara AI
 */
async function createAgent(agentData) {
  return requestVistara('/api/v1/agents', {
    method: 'POST',
    body: agentData,
    idempotent: false
  });
}

/**
 * Update an existing voice agent on Vistara AI
 */
async function updateAgent(agentId, fields) {
  return requestVistara(`/api/v1/agents/${encodeURIComponent(agentId)}`, {
    method: 'PUT',
    body: fields,
    idempotent: true
  });
}

/**
 * Pause an agent on Vistara AI (Vistara does not allow DELETE, only pause)
 */
async function pauseAgent(agentId) {
  return updateAgent(agentId, { status: 'paused' });
}

/**
 * Get project webhook endpoint URL to register on Vistara AI agents
 */
function getWebhookUrl() {
  if (process.env.VISTARA_WEBHOOK_URL) {
    return process.env.VISTARA_WEBHOOK_URL;
  }
  const baseUrl = (process.env.APP_BASE_URL || 'https://alpflow.alpever.com').replace(/\/+$/, '');
  const token = process.env.VISTARA_WEBHOOK_TOKEN;
  return token 
    ? `${baseUrl}/api/webhook/vistara?token=${token}`
    : `${baseUrl}/api/webhook/vistara`;
}

module.exports = {
  startCall,
  getCall,
  listAgents,
  getAgent,
  createAgent,
  updateAgent,
  pauseAgent,
  getWebhookUrl
};
