const WASAI_API_URL = process.env.WASAI_API_URL || 'https://wasai.alpever.com/api/v2/send-template';
const WASAI_API_KEY = process.env.WASAI_API_KEY || 'wasai_232ab60083f4db1d73e2ba02d8d580302ab5bcc660d49cebe629231af3e9e2d6';

/**
 * Formats a phone number to E.164 format (defaults to +91 for 10-digit Indian numbers).
 */
function formatPhoneNumber(phone) {
  if (!phone) return null;
  const cleaned = String(phone).replace(/[^\d+]/g, '');
  if (!cleaned) return null;
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.length === 10) return `+91${cleaned}`;
  if (cleaned.length === 12 && cleaned.startsWith('91')) return `+${cleaned}`;
  return `+${cleaned}`;
}

/**
 * Sends a WhatsApp template message to a single recipient via Wasai API.
 */
async function sendWhatsAppTemplate({ number, templateName, parameters = [], languageCode = 'en_US' }) {
  const formattedNumber = formatPhoneNumber(number);
  if (!formattedNumber) {
    throw new Error(`Invalid phone number: ${number}`);
  }

  const response = await fetch(WASAI_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WASAI_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      number: formattedNumber,
      templateName,
      languageCode,
      parameters: parameters.map(p => String(p ?? ''))
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.message || data.error || `Wasai API error (${response.status})`);
  }

  return data;
}

/**
 * Sends a WhatsApp template message to a batch of recipients via Wasai API.
 */
async function sendWhatsAppBatch({ templateName, destinations = [], parameters = [], languageCode = 'en_US' }) {
  const results = [];

  for (const dest of destinations) {
    try {
      const res = await sendWhatsAppTemplate({
        number: dest,
        templateName,
        parameters,
        languageCode
      });
      console.log(`[Wasai Service] Sent ${templateName} to ${dest} (messageId: ${res.messageId || 'N/A'})`);
      results.push({ destination: dest, success: true, messageId: res.messageId });
    } catch (error) {
      console.error(`[Wasai Service] Failed to send ${templateName} to ${dest}:`, error.message);
      results.push({ destination: dest, success: false, error: error.message });
    }
  }

  return results;
}

module.exports = {
  sendWhatsAppTemplate,
  sendWhatsAppBatch
};
