const prisma = require('../config/prisma');
const axios = require('axios');
const { sendEmail } = require('./resend.service');

const startedEmailLock = new Set();

/**
 * Formats date object or string into "MMM DD, YYYY, HH:MM AM/PM" format
 * e.g., "Aug 31, 2026, 12:02 PM"
 */
function formatEmailDate(dateInput) {
  if (!dateInput) return 'N/A';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return String(dateInput);
  return d.toLocaleString('en-US', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

/**
 * Calculates campaign summary metrics for a campaign by ID
 */
async function calculateCampaignSummary(campaignId) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: {
      agent: {
        select: {
          id: true,
          agent_name: true,
          goal_key: true,
          goal_value: true,
          parameters: true
        }
      }
    }
  });

  if (!campaign) return null;

  const callHistories = await prisma.callHistory.findMany({
    where: { campaign_id: campaignId },
    select: {
      call_id: true,
      status: true,
      duration: true,
      meaningful_conversation: true,
      extracted_entities: true,
      created_date: true
    },
    orderBy: { created_date: 'asc' }
  });

  const goalKey = campaign.agent?.goal_key || 'appointment_status';
  const goalValue = campaign.agent?.goal_value;

  const isGoalAchieved = (val) => {
    if (val === null || val === undefined) return false;
    if (typeof val === 'boolean') {
      if (goalValue !== undefined && goalValue !== null && goalValue !== '') {
        return String(val).toLowerCase().trim() === String(goalValue).toLowerCase().trim();
      }
      return val === true;
    }
    const str = String(val).toLowerCase().trim();
    if (goalValue !== undefined && goalValue !== null && goalValue !== '') {
      return str === String(goalValue).toLowerCase().trim();
    }
    return str === 'yes' || str === 'true' || str === 'success' || str === 'booked' || str === 'completed';
  };

  let goalLabel = 'Appointments Booked';
  if (campaign.agent && Array.isArray(campaign.agent.parameters)) {
    const goalParam = campaign.agent.parameters.find(p => p && p.key === goalKey);
    if (goalParam && goalParam.label) {
      goalLabel = goalParam.label;
    } else {
      goalLabel = String(goalKey || '').split('_').map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : '').join(' ');
    }
  } else {
    goalLabel = String(goalKey || '').split('_').map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : '').join(' ');
  }

  const totalCallsInitiated = callHistories.length;
  const connectedHistories = callHistories.filter(
    c => c.status === 'CONNECTED' || c.status === 'COMPLETED'
  );
  const totalCallsConnected = connectedHistories.length;

  const totalAppointmentsBooked = callHistories.filter(c => {
    const ent = c.extracted_entities;
    if (!ent || typeof ent !== 'object') return false;
    return isGoalAchieved(ent[goalKey]);
  }).length;

  const totalMeaningfulConversations = callHistories.filter(c => {
    const ent = c.extracted_entities;
    const meaningful = c.meaningful_conversation !== undefined && c.meaningful_conversation !== null
      ? c.meaningful_conversation
      : (ent && typeof ent === 'object' ? ent.meaningful_conversation : null);
    return meaningful === 'true' || meaningful === true;
  }).length;

  // Calculate Duration Breakdown Buckets
  let under15s = 0;
  let s15to60s = 0;
  let m1to3m = 0;
  let over3m = 0;
  let totalDurationSeconds = 0;

  callHistories.forEach(c => {
    const dur = Number(c.duration || 0);
    totalDurationSeconds += dur;
    if (dur < 15) {
      under15s++;
    } else if (dur <= 60) {
      s15to60s++;
    } else if (dur <= 180) {
      m1to3m++;
    } else {
      over3m++;
    }
  });

  const avgDurationSeconds = totalCallsInitiated > 0 ? Math.round(totalDurationSeconds / totalCallsInitiated) : 0;
  const formatSecs = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (m === 0) return `${s}s`;
    return `${m}m ${s}s`;
  };
  const avgCallDuration = formatSecs(avgDurationSeconds);

  let ratePerMinute = 0;
  if (campaign.org_id) {
    const org = await prisma.org.findUnique({
      where: { id: campaign.org_id },
      select: { ratePerMinute: true }
    });
    if (org) ratePerMinute = org.ratePerMinute || 0;
  } else if (campaign.user_id) {
    const user = await prisma.user.findUnique({
      where: { id: campaign.user_id },
      select: { org: { select: { ratePerMinute: true } } }
    });
    if (user && user.org) ratePerMinute = user.org.ratePerMinute || 0;
  }

  const callIds = callHistories.map(c => c.call_id).filter(Boolean);
  const walletTxMap = new Map();
  if (callIds.length > 0) {
    const walletTxs = await prisma.walletTransaction.findMany({
      where: {
        type: 'DEDUCTION',
        referenceId: { in: callIds }
      },
      select: { referenceId: true, amount: true }
    });
    walletTxs.forEach(tx => {
      if (tx.referenceId) walletTxMap.set(tx.referenceId, Math.abs(tx.amount || 0));
    });
  }

  let totalCampaignCost = 0;
  callHistories.forEach(c => {
    if (c.call_id && walletTxMap.has(c.call_id)) {
      totalCampaignCost += walletTxMap.get(c.call_id);
    } else {
      const durationInSeconds = c.duration || 0;
      const chargedMinutes = Math.ceil(durationInSeconds / 60);
      totalCampaignCost += chargedMinutes * ratePerMinute;
    }
  });

  const connectedRate = totalCallsInitiated > 0 ? ((totalCallsConnected / totalCallsInitiated) * 100).toFixed(1) + '%' : '0.0%';
  const meaningfulRate = totalCallsInitiated > 0 ? ((totalMeaningfulConversations / totalCallsInitiated) * 100).toFixed(1) + '%' : '0.0%';
  const appointmentRate = totalCallsInitiated > 0 ? ((totalAppointmentsBooked / totalCallsInitiated) * 100).toFixed(1) + '%' : '0.0%';

  const calcPct = (cnt) => totalCallsInitiated > 0 ? ((cnt / totalCallsInitiated) * 100).toFixed(1) + '%' : '0.0%';

  const startedAtFormatted = formatEmailDate(campaign.created_date);
  const completedAtFormatted = formatEmailDate(campaign.updated_date || new Date());

  let campaignDuration = '0m 0s';
  if (campaign.created_date && campaign.updated_date) {
    const diffMs = Math.abs(new Date(campaign.updated_date) - new Date(campaign.created_date));
    const diffMin = Math.floor(diffMs / 60000);
    const diffSec = Math.floor((diffMs % 60000) / 1000);
    campaignDuration = `${diffMin}m ${diffSec}s`;
  }

  return {
    campaign,
    totalCallsInitiated,
    totalCallsConnected,
    connectedRate,
    totalMeaningfulConversations,
    meaningfulRate,
    totalAppointmentsBooked,
    appointmentRate,
    goalLabel,
    totalCampaignCost: `₹${totalCampaignCost.toFixed(2)}`,
    avgCallDuration,
    startedAtFormatted,
    completedAtFormatted,
    campaignDuration,
    durationBuckets: {
      under15s: { count: under15s, percentage: calcPct(under15s) },
      s15to60s: { count: s15to60s, percentage: calcPct(s15to60s) },
      m1to3m: { count: m1to3m, percentage: calcPct(m1to3m) },
      over3m: { count: over3m, percentage: calcPct(over3m) }
    }
  };
}

/**
 * Triggers Campaign Started Email asynchronously (non-blocking) matching exact UI template
 */
async function triggerCampaignStartedEmail(campaignInput) {
  try {
    const campaignId = typeof campaignInput === 'string' ? campaignInput : campaignInput?.id;
    if (!campaignId) return;

    if (startedEmailLock.has(campaignId)) {
      console.log(`[Email Service] Campaign ${campaignId} started email already triggered.`);
      return;
    }

    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId }
    });

    if (!campaign || !campaign.user_id) return;

    const contactCount = await prisma.contact.count({
      where: { campaign_id: campaignId }
    });

    const totalContacts = Math.max(campaign.total_contacts || 0, contactCount);

    if (totalContacts === 0 && !campaign.is_api) {
      console.log(`[Email Service] Campaign ${campaignId} has 0 contacts. Deferring Started Email notification.`);
      return;
    }

    startedEmailLock.add(campaignId);

    const recipients = await prisma.notificationRecipient.findMany({
      where: { user_id: campaign.user_id, active: true, NOT: { email: null } },
      select: { email: true }
    });

    const recipientEmails = recipients.map(r => r.email).filter(Boolean);
    if (recipientEmails.length === 0) return;

    const appBaseUrl = process.env.APP_BASE_URL || process.env.FRONTEND_URL || 'https://alpflow.alpever.com';
    const campaignUrl = `${appBaseUrl.replace(/\/$/, '')}/campaign/${campaign.id}`;
    const startedAtFormatted = formatEmailDate(campaign.created_date || new Date());
    const subject = `Campaign Initiated : ${campaign.name}`;

    const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Campaign Initiated : ${campaign.name}</title>
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 20px; color: #1e293b;">
      <div style="max-width: 600px; margin: 20px auto; background: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05); border: 1px solid #e2e8f0;">
        
        <!-- Header -->
        <div style="background-color: #0e1726; padding: 20px 24px; border-bottom: 3px solid #ff6b00;">
          <h2 style="margin: 0; color: #ffffff; font-size: 18px; font-weight: 700; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">Campaign Initiated : ${campaign.name}</h2>
        </div>

        <!-- Body Content -->
        <div style="padding: 24px; font-size: 14px; line-height: 1.6; color: #1e293b;">
          <p style="margin: 0 0 12px 0; font-size: 14px; font-weight: 600; color: #0f172a;">Dear Sir/Ma’am,</p>
          <p style="margin: 0 0 20px 0; font-size: 13px; color: #475569;">Alpever AI has successfully initiated your campaign.</p>

          <!-- Campaign Information Section -->
          <div style="font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin: 20px 0 12px 0;">
            CAMPAIGN INFORMATION
          </div>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px;">
            <tbody>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600; width: 35%;">Campaign Name:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">${campaign.name}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Campaign Link:</td>
                <td style="padding: 10px 0;">
                  <a href="${campaignUrl}" target="_blank" style="color: #2563eb; font-weight: 700; text-decoration: underline;">Link</a>
                </td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Started At:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">${startedAtFormatted}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Campaign Status:</td>
                <td style="padding: 10px 0;">
                  <span style="background-color: #dcfce7; color: #166534; font-size: 11px; font-weight: 700; padding: 4px 12px; border-radius: 12px; display: inline-block;">Running</span>
                </td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Total Contacts:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">${campaign.is_api ? (totalContacts > 0 ? totalContacts : 'Dynamic (API)') : totalContacts}</td>
              </tr>
            </tbody>
          </table>

          <!-- Campaign Processing Section -->
          <div style="font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin: 24px 0 12px 0;">
            CAMPAIGN PROCESSING
          </div>

          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px 20px; margin-bottom: 24px;">
            ${campaign.is_api 
              ? '<p style="margin: 0; color: #475569; font-size: 13px; line-height: 1.6;">This is an API Campaign. Calls are initiated dynamically on demand as contacts are received via your configured integration.</p>'
              : '<p style="margin: 0 0 10px 0; color: #475569; font-size: 13px; line-height: 1.6;">The campaign is now actively being processed. Calls will be initiated and processed according to the campaign configuration.</p><p style="margin: 0; color: #475569; font-size: 13px; line-height: 1.6;">Once the campaign is completed, you will automatically receive a campaign completion report containing the overall performance summary.</p>'
            }
          </div>

          <!-- Footer Text -->
          <div style="border-top: 1px solid #e2e8f0; padding-top: 20px; margin-top: 24px;">
            <p style="margin: 0 0 16px 0; color: #64748b; font-size: 12px;">Thank you for using Alpever AI.</p>
            <p style="margin: 0; font-size: 13px; font-weight: 700; color: #0f172a;">Regards,</p>
            <p style="margin: 2px 0 0 0; font-size: 13px; font-weight: 700; color: #0f172a;">Alpever AI Team</p>
          </div>
        </div>

      </div>
    </body>
    </html>
    `;

    console.log(`[Email Service] Sending Campaign Started email to ${recipientEmails.join(', ')}...`);

    if (process.env.EMAIL_PROVIDER === 'apps_script') {
      const webAppUrl = process.env.APPS_SCRIPT_WEB_APP_URL;
      if (webAppUrl) {
        await axios.post(webAppUrl, {
          secret: process.env.APPS_SCRIPT_SECRET,
          type: 'CAMPAIGN_STARTED',
          campaign_id: campaign.id,
          campaign_name: campaign.name,
          recipients: recipientEmails,
          started_at: startedAtFormatted,
          total_contacts: campaign.total_contacts || 0
        }, { timeout: 15000 }).catch(e => console.error('[Email Service] Apps Script Started Email Error:', e.message));
      }
    } else {
      await sendEmail({
        to: recipientEmails,
        subject,
        html: htmlBody
      });
    }
  } catch (error) {
    console.error(`[Email Service] Failed to send Campaign Started email for ${campaign?.id}:`, error.message);
  }
}

/**
 * Triggers sending the campaign summary email when a campaign reaches Completed status matching exact UI template
 */
async function triggerCampaignSummaryEmail(campaignId) {
  try {
    if (!campaignId) return;

    // API campaigns never complete or send summary emails
    const existingCampaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { is_api: true }
    });
    if (existingCampaign?.is_api) {
      console.log(`[Email Summary Service] Campaign ${campaignId} is an API campaign. Skipping summary email.`);
      return;
    }

    // Atomic claim via updateMany
    const updateResult = await prisma.campaign.updateMany({
      where: {
        id: campaignId,
        is_api: false,
        summary_email_sent: false,
        status: { in: ['Completed', 'Ended', 'COMPLETED'] }
      },
      data: {
        summary_email_sent: true
      }
    });

    if (updateResult.count === 0) {
      console.log(`[Email Summary Service] Campaign ${campaignId} email summary already sent or campaign not completed.`);
      return;
    }

    console.log(`[Email Summary Service] Claimed summary email send for completed campaign ${campaignId}. Processing...`);

    const summaryData = await calculateCampaignSummary(campaignId);
    if (!summaryData) {
      console.warn(`[Email Summary Service] Campaign ${campaignId} not found during summary calculation.`);
      return;
    }

    const { campaign } = summaryData;
    if (!campaign.user_id) {
      console.warn(`[Email Summary Service] Campaign ${campaignId} has no owner (user_id). Skipping email.`);
      return;
    }

    const recipients = await prisma.notificationRecipient.findMany({
      where: { user_id: campaign.user_id, active: true, NOT: { email: null } },
      select: { email: true }
    });

    const recipientEmails = recipients.map(r => r.email).filter(Boolean);
    if (recipientEmails.length === 0) {
      console.log(`[Email Summary Service] No active email recipients configured for user ${campaign.user_id}.`);
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: campaign.user_id },
      select: { email: true }
    });
    const userIdentifier = user?.email || campaign.user_id;

    if (process.env.EMAIL_PROVIDER === 'apps_script') {
      const webAppUrl = process.env.APPS_SCRIPT_WEB_APP_URL;
      const secret = process.env.APPS_SCRIPT_SECRET;

      if (!webAppUrl) {
        console.warn(`[Email Summary Service] APPS_SCRIPT_WEB_APP_URL is not set in environment.`);
        return;
      }

      const payload = {
        secret,
        user_identifier: userIdentifier,
        campaign_id: campaign.id,
        campaign_name: campaign.name,
        completed_at: summaryData.completedAtFormatted,
        recipients: recipientEmails,
        summary: {
          totalCallsInitiated: summaryData.totalCallsInitiated,
          totalCallsRate: '100.0%',
          totalCallsConnected: summaryData.totalCallsConnected,
          connectedRate: summaryData.connectedRate,
          totalMeaningfulConversations: summaryData.totalMeaningfulConversations,
          meaningfulRate: summaryData.meaningfulRate,
          totalAppointmentsBooked: summaryData.totalAppointmentsBooked,
          appointmentRate: summaryData.appointmentRate,
          goalLabel: summaryData.goalLabel,
          totalCampaignCost: summaryData.totalCampaignCost
        }
      };

      console.log(`[Email Summary Service] Sending campaign summary payload for ${campaign.name} to Apps Script Web App...`);
      const response = await axios.post(webAppUrl, payload, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 15000
      });
      console.log(`[Email Summary Service] Apps Script response:`, response.data);
      return;
    }

    const appBaseUrl = process.env.APP_BASE_URL || process.env.FRONTEND_URL || 'https://alpflow.alpever.com';
    const campaignUrl = `${appBaseUrl.replace(/\/$/, '')}/campaign/${campaign.id}`;

    // RESEND EMAIL PROVIDER (DEFAULT) - EXACT MATCH TO UI SCREENSHOT
    const subject = `Campaign Completed : ${campaign.name}`;
    const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Campaign Completed : ${campaign.name}</title>
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 20px; color: #1e293b;">
      <div style="max-width: 600px; margin: 20px auto; background: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05); border: 1px solid #e2e8f0;">
        
        <!-- Header -->
        <div style="background-color: #0e1726; padding: 20px 24px; border-bottom: 3px solid #ff6b00;">
          <h2 style="margin: 0; color: #ffffff; font-size: 18px; font-weight: 700; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">Campaign Completed : ${campaign.name}</h2>
        </div>

        <!-- Body Content -->
        <div style="padding: 24px; font-size: 14px; line-height: 1.6; color: #1e293b;">
          <p style="margin: 0 0 6px 0; font-size: 14px; font-weight: 600; color: #0f172a;">Dear Sir/Ma’am,</p>
          <p style="margin: 0 0 4px 0; font-size: 13px; color: #475569;">Alpever AI has successfully completed your campaign.</p>
          <p style="margin: 0 0 20px 0; font-size: 13px; color: #475569;">Please find the campaign performance summary below.</p>

          <!-- Campaign Information Section -->
          <div style="font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin: 20px 0 12px 0;">
            CAMPAIGN INFORMATION
          </div>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px;">
            <tbody>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600; width: 35%;">Campaign Name:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">${campaign.name}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Campaign Link:</td>
                <td style="padding: 10px 0;">
                  <a href="${campaignUrl}" target="_blank" style="color: #2563eb; font-weight: 700; text-decoration: underline;">Link</a>
                </td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Started At:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">${summaryData.startedAtFormatted}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Completed At:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">${summaryData.completedAtFormatted}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Campaign Duration:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">${summaryData.campaignDuration}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Campaign Status:</td>
                <td style="padding: 10px 0;">
                  <span style="background-color: #dbeafe; color: #1e40af; font-size: 11px; font-weight: 700; padding: 4px 12px; border-radius: 12px; display: inline-block;">Completed</span>
                </td>
              </tr>
            </tbody>
          </table>

          <!-- Campaign Performance Section -->
          <div style="font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin: 24px 0 12px 0;">
            CAMPAIGN PERFORMANCE
          </div>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px;">
            <thead>
              <tr style="background-color: #0e1726;">
                <th style="padding: 10px 14px; color: #ffffff; font-size: 11px; font-weight: 700; text-align: left; text-transform: uppercase; letter-spacing: 0.05em; width: 45%;">METRIC</th>
                <th style="padding: 10px 14px; color: #ffffff; font-size: 11px; font-weight: 700; text-align: center; text-transform: uppercase; letter-spacing: 0.05em; width: 25%;">RESULT</th>
                <th style="padding: 10px 14px; color: #ffffff; font-size: 11px; font-weight: 700; text-align: right; text-transform: uppercase; letter-spacing: 0.05em; width: 30%;">RATE</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 12px 14px; color: #0f172a; font-weight: 600;">Total Calls</td>
                <td style="padding: 12px 14px; color: #0f172a; font-weight: 700; text-align: center;">${summaryData.totalCallsInitiated}</td>
                <td style="padding: 12px 14px; color: #16a34a; font-weight: 700; text-align: right;">100.0%</td>
              </tr>
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 12px 14px; color: #0f172a; font-weight: 600;">Connected Calls</td>
                <td style="padding: 12px 14px; color: #0f172a; font-weight: 700; text-align: center;">${summaryData.totalCallsConnected}</td>
                <td style="padding: 12px 14px; color: #2563eb; font-weight: 700; text-align: right;">${summaryData.connectedRate}</td>
              </tr>
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 12px 14px; color: #0f172a; font-weight: 600;">Meaningful Conversations</td>
                <td style="padding: 12px 14px; color: #0f172a; font-weight: 700; text-align: center;">${summaryData.totalMeaningfulConversations}</td>
                <td style="padding: 12px 14px; color: #2563eb; font-weight: 700; text-align: right;">${summaryData.meaningfulRate}</td>
              </tr>
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 12px 14px; color: #0f172a; font-weight: 600;">${summaryData.goalLabel}</td>
                <td style="padding: 12px 14px; color: #0f172a; font-weight: 700; text-align: center;">${summaryData.totalAppointmentsBooked}</td>
                <td style="padding: 12px 14px; color: #ea580c; font-weight: 700; text-align: right;">${summaryData.appointmentRate}</td>
              </tr>
            </tbody>
          </table>

          <!-- Campaign Summary Section -->
          <div style="font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin: 24px 0 12px 0;">
            CAMPAIGN SUMMARY
          </div>

          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px 20px; margin-bottom: 24px;">
            <p style="margin: 0; color: #475569; font-size: 13px; line-height: 1.6;">The campaign has been completed successfully. All campaign calls have been processed, and the above metrics provide a summary of the campaign's overall performance.</p>
          </div>

          <!-- Footer Text -->
          <div style="border-top: 1px solid #e2e8f0; padding-top: 20px; margin-top: 24px;">
            <p style="margin: 0 0 16px 0; color: #64748b; font-size: 12px;">Thank you for using Alpever AI.</p>
            <p style="margin: 0; font-size: 13px; font-weight: 700; color: #0f172a;">Regards,</p>
            <p style="margin: 2px 0 0 0; font-size: 13px; font-weight: 700; color: #0f172a;">Alpever AI Team</p>
          </div>
        </div>

      </div>
    </body>
    </html>
    `;

    console.log(`[Email Summary Service] Sending Resend summary email to ${recipientEmails.join(', ')}...`);
    await sendEmail({
      to: recipientEmails,
      subject,
      html: htmlBody
    });

  } catch (error) {
    console.error(`[Email Summary Service] Failed to send campaign summary email for ${campaignId}:`, error.message);
  }
}

module.exports = {
  calculateCampaignSummary,
  triggerCampaignStartedEmail,
  triggerCampaignSummaryEmail
};
