const axios = require('axios');
const crypto = require('crypto');

// In-memory token cache for forwarded webhooks: { [tokenUrl]: { token, expiry } }
const tokenCache = {};

/**
 * Retrieves the access token from cache or hits the User's Token Generation API.
 */
async function getAccessToken(tokenUrl) {
  const now = Date.now();
  const cached = tokenCache[tokenUrl];
  
  if (cached && cached.token && cached.expiry && now < cached.expiry - 10000) {
    return cached.token;
  }

  const response = await axios.post(tokenUrl, {}, {
    headers: { 'Content-Type': 'application/json' }
  });

  const result = response.data;
  if (!result || !result.success || !result.data || !result.data.access_token) {
    throw new Error('Token Generation API response was missing access_token');
  }

  const token = result.data.access_token;
  const expiresIn = result.data.expires_in || 1800;

  tokenCache[tokenUrl] = {
    token,
    expiry: Date.now() + (expiresIn * 1000)
  };

  return token;
}

/**
 * Forward webhook callback to the specified target URL (or user's custom webhook URL as fallback)
 */
async function forwardWebhook(user, payload, overrideUrl = null) {
  const webhookUrl = overrideUrl || (user ? user.webhook_url : null);
  if (!webhookUrl) return;

  const mechanism = user?.webhook_security_mechanism || 'HMAC';
  const secretKey = user?.webhook_secret;
  const tokenUrl = user?.webhook_token_url;

  console.log(`[Webhook Forwarder] Forwarding call update to ${webhookUrl} (User ID: ${user?.id || 'N/A'}, Mode: ${mechanism})`);

  let signature = null;
  if (mechanism === 'HMAC' && secretKey) {
    signature = crypto
      .createHmac('sha256', secretKey)
      .update(JSON.stringify(payload))
      .digest('hex');
  }

  let token = null;
  if (mechanism === 'TOKEN' && tokenUrl) {
    try {
      token = await getAccessToken(tokenUrl);
    } catch (err) {
      console.error('[Webhook Forwarder] Failed to retrieve Bearer token:', err.message);
      // Fallback: send without token, let it fail at receiver or proceed if token was optional
    }
  }

  const headers = { 'Content-Type': 'application/json' };
  if (signature) {
    headers['x-signature'] = signature;
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const response = await axios.post(webhookUrl, payload, { headers, timeout: 5000 });
    console.log(`[Webhook Forwarder] Webhook delivered successfully. Code: ${response.status}`);
  } catch (error) {
    console.error(`[Webhook Forwarder] Failed to deliver webhook to ${webhookUrl}:`, error.message);
  }
}

module.exports = {
  forwardWebhook
};
