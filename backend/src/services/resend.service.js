const { Resend } = require('resend');

/**
 * Sends an email using the official Resend Node SDK.
 * Reads RESEND_API_KEY and RESEND_FROM_EMAIL from process.env.
 * Errors are caught and logged safely so they never crash caller processes.
 */
async function sendEmail({ to, subject, html, text }) {
  try {
    const apiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'Alpever AI <notifications@alpever.com>';

    if (!apiKey) {
      console.warn('[Resend Service] RESEND_API_KEY is not configured in environment variables.');
      return { success: false, error: 'RESEND_API_KEY not configured' };
    }

    const resend = new Resend(apiKey);
    const recipients = Array.isArray(to) ? to : [to];

    const payload = {
      from: fromEmail,
      to: recipients,
      subject: subject,
      html: html,
      text: text || undefined
    };

    const response = await resend.emails.send(payload);

    if (response.error) {
      console.error('[Resend Service] Error sending email via Resend:', response.error);
      return { success: false, error: response.error };
    }

    console.log(`[Resend Service] Successfully sent email to ${recipients.join(', ')}. ID:`, response.data?.id);
    return { success: true, data: response.data };
  } catch (error) {
    console.error('[Resend Service] Failed to send email via Resend:', error.message);
    return { success: false, error: error.message };
  }
}

module.exports = {
  sendEmail
};
