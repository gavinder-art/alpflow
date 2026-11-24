const prisma = require('../config/prisma');
const { sendWhatsAppBatch } = require('./neodove.service');
const { calculateCampaignSummary } = require('./emailSummary.service');

const startedWhatsAppLock = new Set();
const completedWhatsAppLock = new Set();

function formatWaDate(dateInput) {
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
 * Triggers Campaign Started WhatsApp notification to all active WhatsApp recipients of the campaign user.
 */
async function triggerCampaignStartedWhatsApp(campaignInput) {
  try {
    const campaignId = typeof campaignInput === 'string' ? campaignInput : campaignInput?.id;
    if (!campaignId) return;

    if (startedWhatsAppLock.has(campaignId)) {
      console.log(`[WhatsApp Service] Campaign ${campaignId} started notification already triggered (lock hit).`);
      return;
    }

    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId }
    });

    if (!campaign || !campaign.user_id) {
      console.log(`[WhatsApp Service] Campaign ${campaignId} not found or has no user_id. Skipping Started WhatsApp.`);
      return;
    }

    const contactCount = await prisma.contact.count({
      where: { campaign_id: campaignId }
    });

    const totalContacts = Math.max(campaign.total_contacts || 0, contactCount);

    if (totalContacts === 0 && !campaign.is_api) {
      console.log(`[WhatsApp Service] Campaign ${campaignId} has 0 contacts. Deferring Started WhatsApp notification.`);
      return;
    }

    startedWhatsAppLock.add(campaignId);

    const recipients = await prisma.notificationRecipient.findMany({
      where: { user_id: campaign.user_id, active: true, NOT: { phone: null } },
      select: { phone: true }
    });

    const phones = recipients.map(r => r.phone).filter(Boolean);
    if (phones.length === 0) {
      console.log(`[WhatsApp Service] No active WhatsApp recipients found for user ${campaign.user_id}.`);
      return;
    }

    const campaignName = process.env.NEODOVE_STARTED_CAMPAIGN || 'Alpever Campaign Started 02';
    const startedAt = formatWaDate(campaign.created_date || new Date());

    const templateParams = [
      String(campaign.name || 'Campaign'),
      String(totalContacts),
      String(startedAt)
    ];

    const startedMediaUrl = process.env.NEODOVE_STARTED_MEDIA_URL || 'https://lh3.googleusercontent.com/d/1rmUE2C0hbvMWE31JefptCqaHRnStHrrL';

    console.log(`[WhatsApp Service] Sending Started WhatsApp notification to ${phones.length} recipient(s)...`);

    await sendWhatsAppBatch({
      campaignName,
      destinations: phones,
      userName: 'Valued Customer',
      media: { url: startedMediaUrl, filename: 'started.jpg' },
      templateParams
    });
  } catch (error) {
    console.error(`[WhatsApp Service] Failed to send Started WhatsApp notification for campaign ${campaign?.id}:`, error.message);
  }
}

/**
 * Triggers Campaign Completed WhatsApp notification to all active WhatsApp recipients of the campaign user.
 */
async function triggerCampaignSummaryWhatsApp(campaignId) {
  try {
    if (!campaignId) return;

    // API campaigns never complete or send summary notifications
    const existingCampaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { is_api: true }
    });
    if (existingCampaign?.is_api) {
      console.log(`[WhatsApp Service] Campaign ${campaignId} is an API campaign. Skipping summary WhatsApp.`);
      return;
    }

    if (completedWhatsAppLock.has(campaignId)) {
      console.log(`[WhatsApp Service] Campaign ${campaignId} completed WhatsApp notification already triggered (lock hit).`);
      return;
    }
    completedWhatsAppLock.add(campaignId);

    const summaryData = await calculateCampaignSummary(campaignId);
    if (!summaryData) {
      console.warn(`[WhatsApp Service] Campaign ${campaignId} summary data not found.`);
      return;
    }

    const { campaign } = summaryData;
    if (!campaign.user_id) {
      console.warn(`[WhatsApp Service] Campaign ${campaignId} has no user_id.`);
      return;
    }

    const recipients = await prisma.notificationRecipient.findMany({
      where: { user_id: campaign.user_id, active: true, NOT: { phone: null } },
      select: { phone: true }
    });

    const phones = recipients.map(r => r.phone).filter(Boolean);
    if (phones.length === 0) {
      console.log(`[WhatsApp Service] No active WhatsApp recipients found for user ${campaign.user_id}.`);
      return;
    }

    const completedAt = summaryData.completedAtFormatted || formatWaDate(campaign.updated_date || new Date());
    const campaignName = process.env.NEODOVE_COMPLETED_CAMPAIGN || 'Alpever Campaign Completed 02';

    // Dynamic Metric Label (Interested vs Appointments)
    let metricLabel = summaryData.goalLabel || 'Interested';
    if (metricLabel.toLowerCase().includes('appointment')) {
      metricLabel = 'Appointments';
    }
    const metricValue = String(summaryData.totalAppointmentsBooked || 0);

    // Template Params (7 parameters):
    // {{1}} Campaign Name
    // {{2}} Total Contacts
    // {{3}} Connected Count
    // {{4}} Connected Rate (e.g. 85.5%)
    // {{5}} Dynamic Label (e.g. Interested / Appointments)
    // {{6}} Dynamic Value (e.g. 5)
    // {{7}} Completed At
    const templateParams = [
      String(campaign.name || 'Campaign'),
      String(summaryData.totalCallsInitiated || 0),
      String(summaryData.totalCallsConnected || 0),
      String(summaryData.connectedRate || '0.0%'),
      String(metricLabel),
      String(metricValue),
      String(completedAt)
    ];

    const completedMediaUrl = process.env.NEODOVE_COMPLETED_MEDIA_URL || 'https://lh3.googleusercontent.com/d/1QklRTesREewOj-CmZJ7Iz1SqH_MXROS0';

    console.log(`[WhatsApp Service] Sending Summary WhatsApp notification for campaign ${campaignId} to ${phones.length} recipient(s)...`);

    await sendWhatsAppBatch({
      campaignName,
      destinations: phones,
      userName: 'Valued Customer',
      media: { url: completedMediaUrl, filename: 'completed.jpg' },
      templateParams
    });
  } catch (error) {
    console.error(`[WhatsApp Service] Failed to send Summary WhatsApp notification for campaign ${campaignId}:`, error.message);
  }
}

module.exports = {
  triggerCampaignStartedWhatsApp,
  triggerCampaignSummaryWhatsApp
};
