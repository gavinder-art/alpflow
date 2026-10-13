const axios = require('axios');

/**
 * Cleans phone number by stripping all non-digits (including +) for NeoDove / AiSensy API compatibility.
 * Auto-prepends country code 91 if 10-digit Indian number is provided.
 * e.g., "+91 78770-80266" -> "917877080266"
 * e.g., "7877080266" -> "917877080266"
 */
function cleanPhoneNumber(phone) {
  if (!phone) return '';
  let digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) {
    digits = '91' + digits;
  }
  return digits;
}

/**
 * Sends a WhatsApp notification via NeoDove API.
 * Endpoint: https://backend.api-wa.co/campaign/neodove/api/v2
 */
async function sendWhatsAppSingle({ campaignName, destination, userName, media, templateParams }) {
  try {
    const rawApiKey = process.env.NEODOVE_API_KEY;
    if (!rawApiKey) {
      console.warn('[NeoDove Service] NEODOVE_API_KEY is not configured in environment variables.');
      return { success: false, error: 'NEODOVE_API_KEY not configured' };
    }

    // Clean API Key by stripping any accidental whitespace or newlines
    const apiKey = rawApiKey.replace(/\s+/g, '');

    const cleanedDestination = cleanPhoneNumber(destination);
    if (!cleanedDestination) {
      console.warn('[NeoDove Service] Invalid destination phone number provided.');
      return { success: false, error: 'Invalid destination phone number' };
    }

    // Resolve media object required by NeoDove template headers
    let mediaObj = media;
    if (!mediaObj) {
      const defaultUrl = process.env.NEODOVE_MEDIA_URL || 'https://lh3.googleusercontent.com/d/10HdBByuIhoQalYHRDHW9CgTnmLWJGWiL';
      mediaObj = { url: defaultUrl, filename: 'image.jpg' };
    } else if (typeof mediaObj === 'string') {
      mediaObj = { url: mediaObj, filename: 'image.jpg' };
    }

    const payload = {
      apiKey: apiKey,
      campaignName: campaignName,
      destination: cleanedDestination,
      userName: userName || 'Valued Customer',
      media: mediaObj,
      templateParams: Array.isArray(templateParams) ? templateParams : []
    };

    console.log(`[NeoDove Service] Triggering WhatsApp notification for campaign "${campaignName}" to destination "${cleanedDestination}"`);

    const response = await axios.post('https://backend.api-wa.co/campaign/neodove/api/v2', payload, {
      headers: { 
        'Content-Type': 'application/json'
      },
      timeout: 15000
    });

    console.log(`[NeoDove Service] Response status: ${response.status}`, response.data);
    return { success: true, data: response.data };
  } catch (error) {
    const errorMsg = error.response?.data ? JSON.stringify(error.response.data) : error.message;
    console.error('[NeoDove Service] Failed to send WhatsApp notification:', errorMsg);
    return { success: false, error: errorMsg };
  }
}

/**
 * Sends WhatsApp notification to multiple destinations using Promise.allSettled().
 * One failed recipient will not stop other recipients.
 */
async function sendWhatsAppBatch({ campaignName, destinations, userName, media, templateParams }) {
  const recipientList = Array.isArray(destinations) ? destinations : [destinations];
  if (recipientList.length === 0) {
    return [];
  }

  const promises = recipientList.map(destination =>
    sendWhatsAppSingle({ campaignName, destination, userName, media, templateParams })
  );

  const results = await Promise.allSettled(promises);
  return results.map((res, index) => {
    if (res.status === 'fulfilled') {
      return res.value;
    } else {
      console.error(`[NeoDove Service] Batch send rejected for recipient ${recipientList[index]}:`, res.reason);
      return { success: false, error: String(res.reason) };
    }
  });
}

module.exports = {
  cleanPhoneNumber,
  sendWhatsAppSingle,
  sendWhatsAppBatch
};
