const https = require('https');
const path = require('path');

// Hardcoded recipients as requested - no database storage or configuration needed
const HARDCODED_RECIPIENTS = [
  'lokeshsinghtanwar78@gmail.com',
  'team@alpever.com'
];

/**
 * Format date in Asia/Kolkata timezone
 */
function formatISTDate(dateInput = new Date()) {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return String(dateInput);
  return d.toLocaleString('en-US', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  }) + ' IST';
}

/**
 * Direct HTTPS fallback to Resend REST API in case npm 'resend' package is missing
 */
function sendViaResendHttp({ apiKey, from, to, subject, html, text }) {
  return new Promise((resolve) => {
    try {
      const payload = JSON.stringify({
        from,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
        text: text || undefined
      });

      const options = {
        hostname: 'api.resend.com',
        port: 443,
        path: '/emails',
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve({ success: true, data: parsed });
            } else {
              resolve({ success: false, error: parsed });
            }
          } catch (e) {
            resolve({ success: res.statusCode < 300, data, error: e.message });
          }
        });
      });

      req.on('error', (err) => {
        resolve({ success: false, error: err.message });
      });

      req.write(payload);
      req.end();
    } catch (err) {
      resolve({ success: false, error: err.message });
    }
  });
}

/**
 * Builds a modern, responsive HTML email template for deployment & app updates
 */
function generateDeploymentEmailHtml({
  environment = 'production',
  status = 'success',
  commitHash = 'N/A',
  commitMessage = 'App update deployed',
  commitAuthor = 'Alpever Team',
  commitDate = new Date().toISOString(),
  branch = 'main',
  appUrl = 'https://alpflow.alpever.com',
  deployedAt = new Date(),
  extraDetails = ''
}) {
  const isProd = environment.toLowerCase().includes('prod');
  const isSuccess = status.toLowerCase() === 'success';

  const envTitle = isProd ? 'Production' : 'Staging';
  const envBadgeBg = isProd ? '#4338ca' : '#d97706';
  const statusColor = isSuccess ? '#10b981' : '#ef4444';
  const statusText = isSuccess ? 'DEPLOYED SUCCESSFULLY' : 'DEPLOYMENT FAILED';
  const statusIcon = isSuccess ? '🚀' : '⚠️';
  const borderAccent = isSuccess ? (isProd ? '#10b981' : '#f59e0b') : '#ef4444';
  const gitCommitUrl = commitHash && commitHash !== 'N/A' 
    ? `https://github.com/alpever/alpever-A-New/commit/${commitHash}`
    : null;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Alpever App Update - ${envTitle}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px 12px; color: #1e293b;">
  <div style="max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0, 0, 0, 0.06); border: 1px solid #e2e8f0;">
    
    <!-- Top Header -->
    <div style="background-color: #0e1726; padding: 24px 28px; border-bottom: 4px solid ${borderAccent};">
      <div style="display: flex; align-items: center; justify-content: space-between;">
        <div>
          <span style="display: inline-block; background-color: ${envBadgeBg}; color: #ffffff; font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; padding: 4px 10px; border-radius: 9999px; margin-bottom: 8px;">
            ${envTitle.toUpperCase()}
          </span>
          <h1 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 700; letter-spacing: -0.01em;">
            ${statusIcon} Alpever App Update Deployed
          </h1>
        </div>
      </div>
    </div>

    <!-- Main Content -->
    <div style="padding: 28px; font-size: 14px; line-height: 1.6; color: #334155;">
      
      <!-- Status Box -->
      <div style="background-color: ${isSuccess ? '#f0fdf4' : '#fef2f2'}; border: 1px solid ${isSuccess ? '#bbf7d0' : '#fecaca'}; border-radius: 8px; padding: 14px 18px; margin-bottom: 24px;">
        <div style="font-size: 11px; font-weight: 700; color: ${statusColor}; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 4px;">
          Deployment Status
        </div>
        <div style="font-size: 15px; font-weight: 700; color: ${isSuccess ? '#15803d' : '#b91c1c'};">
          ${statusText}
        </div>
        <div style="font-size: 12px; color: #64748b; margin-top: 2px;">
          Completed at ${formatISTDate(deployedAt)}
        </div>
      </div>

      <!-- Commit Information Section -->
      <div style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin: 24px 0 14px 0;">
        COMMIT & UPDATE DETAILS
      </div>

      <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px;">
        <tbody>
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 10px 0; color: #64748b; font-weight: 600; width: 32%;">Commit Message:</td>
            <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">
              ${escapeHtml(commitMessage)}
            </td>
          </tr>
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Commit Hash:</td>
            <td style="padding: 10px 0; font-family: monospace; color: #0284c7; font-weight: 700;">
              ${gitCommitUrl 
                ? `<a href="${gitCommitUrl}" target="_blank" style="color: #0284c7; text-decoration: underline;">${escapeHtml(commitHash)}</a>`
                : escapeHtml(commitHash)}
            </td>
          </tr>
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Author:</td>
            <td style="padding: 10px 0; color: #0f172a; font-weight: 600;">
              ${escapeHtml(commitAuthor)}
            </td>
          </tr>
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Branch:</td>
            <td style="padding: 10px 0; color: #0f172a;">
              <span style="background-color: #f1f5f9; padding: 2px 8px; border-radius: 4px; font-family: monospace; font-weight: 600;">
                ${escapeHtml(branch)}
              </span>
            </td>
          </tr>
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Commit Time:</td>
            <td style="padding: 10px 0; color: #475569;">
              ${escapeHtml(commitDate)}
            </td>
          </tr>
          <tr>
            <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Target Environment:</td>
            <td style="padding: 10px 0; font-weight: 700; color: #0f172a;">
              ${envTitle} (${isProd ? 'Main EC2 Production' : 'Staging EC2 Instance'})
            </td>
          </tr>
        </tbody>
      </table>

      ${extraDetails ? `
        <div style="background-color: #f8fafc; border-left: 3px solid #cbd5e1; padding: 10px 14px; margin: 16px 0; font-size: 12px; color: #475569;">
          ${escapeHtml(extraDetails)}
        </div>
      ` : ''}

      <!-- Action Button -->
      <div style="margin: 28px 0 12px 0; text-align: center;">
        <a href="${appUrl}" target="_blank" style="display: inline-block; background-color: #0e1726; color: #ffffff; font-weight: 700; font-size: 13px; text-decoration: none; padding: 12px 28px; border-radius: 6px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          Open ${envTitle} Application &rarr;
        </a>
      </div>

    </div>

    <!-- Footer -->
    <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 28px; font-size: 11px; color: #94a3b8; text-align: center;">
      This is an automated deployment notification from Alpever AI.<br>
      Recipients: ${HARDCODED_RECIPIENTS.join(', ')}
    </div>

  </div>
</body>
</html>
  `;
}

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Sends deployment update email to hardcoded recipients using Resend
 */
async function sendDeploymentNotification({
  environment = 'production',
  status = 'success',
  commitHash = 'N/A',
  commitMessage = 'App update deployed',
  commitAuthor = 'Alpever Team',
  commitDate = new Date().toISOString(),
  branch = 'main',
  appUrl,
  deployedAt = new Date(),
  extraDetails = ''
}) {
  const recipients = HARDCODED_RECIPIENTS;
  const isProd = environment.toLowerCase().includes('prod');
  const envTitle = isProd ? 'Production' : 'Staging';
  const resolvedAppUrl = appUrl || (isProd ? 'https://alpflow.alpever.com' : 'https://staging-api.alpever.com');

  const subject = status.toLowerCase() === 'success'
    ? `🚀 [Alpever ${envTitle}] App Updated & Deployed Successfully (${commitHash})`
    : `⚠️ [Alpever ${envTitle}] App Deployment Alert (${commitHash})`;

  const html = generateDeploymentEmailHtml({
    environment,
    status,
    commitHash,
    commitMessage,
    commitAuthor,
    commitDate,
    branch,
    appUrl: resolvedAppUrl,
    deployedAt,
    extraDetails
  });

  const text = `
[Alpever ${envTitle}] App Update Deployed
Status: ${status.toUpperCase()}
Commit: ${commitHash} - ${commitMessage}
Author: ${commitAuthor}
Branch: ${branch}
Time: ${formatISTDate(deployedAt)}
App URL: ${resolvedAppUrl}
  `.trim();

  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'Alpever AI <notifications@alpever.com>';

  if (!apiKey) {
    console.warn('[Deployment Notification] RESEND_API_KEY is not configured in environment variables.');
    return { success: false, error: 'RESEND_API_KEY not configured' };
  }

  console.log(`[Deployment Notification] Sending ${envTitle} deployment update email to: ${recipients.join(', ')}...`);

  // 1. Try existing resend.service.js first
  try {
    const { sendEmail } = require('./resend.service');
    const result = await sendEmail({
      to: recipients,
      subject,
      html,
      text
    });

    if (result && result.success) {
      console.log(`[Deployment Notification] ✅ Deployment email sent successfully via Resend SDK!`);
      return result;
    }
  } catch (sdkError) {
    console.warn(`[Deployment Notification] Resend SDK call failed or not found, falling back to direct HTTPS: ${sdkError.message}`);
  }

  // 2. Direct HTTPS fallback for zero-dependency execution
  const fallbackResult = await sendViaResendHttp({
    apiKey,
    from: fromEmail,
    to: recipients,
    subject,
    html,
    text
  });

  if (fallbackResult.success) {
    console.log(`[Deployment Notification] ✅ Deployment email sent successfully via Resend HTTPS fallback!`);
  } else {
    console.error(`[Deployment Notification] ❌ Failed to send deployment email:`, fallbackResult.error);
  }

  return fallbackResult;
}

module.exports = {
  HARDCODED_RECIPIENTS,
  sendDeploymentNotification,
  generateDeploymentEmailHtml,
  formatISTDate
};
