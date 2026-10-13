const crypto = require('crypto');
const prisma = require('../config/prisma');
const Responder = require('../utils/responder');
const { callQueue } = require('../queues/_queue');
const { CAMPAIGN_STATUS } = require('../config/constants');
const axios = require('axios');
const { triggerCampaignStartedEmail } = require('../services/emailSummary.service');
const { triggerCampaignStartedWhatsApp } = require('../services/whatsappNotification.service');
const { isWithinCallingWindow, getNextCallingWindowStart } = require('../utils/callingWindow');

function formatDueDate(dateVal) {
  if (!dateVal) return "";
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return String(dateVal);
    return d.toISOString().split('T')[0];
  } catch (e) {
    return String(dateVal);
  }
}

function buildCallPayload(contact, campaign, workflowId) {
  let cleaned = String(contact.number).replace(/[\s-()]/g, '');
  if (cleaned.length === 11 && cleaned.startsWith('0')) {
    cleaned = cleaned.substring(1);
  }
  let formattedMobile = cleaned;
  if (!cleaned.startsWith('+')) {
    if (cleaned.length === 10) {
      formattedMobile = `+91${cleaned}`;
    } else {
      formattedMobile = `+${cleaned}`;
    }
  }
  const payload = {
    workflow_id: workflowId
  };

  const ctx = contact.additional_context || {};
  const agentParams = campaign?.agent?.parameters || [];

  if (Array.isArray(agentParams) && agentParams.length > 0) {
    agentParams.forEach(p => {
      if (p.db_field === 'name') {
        payload[p.key] = contact.name;
      } else if (p.db_field === 'number') {
        payload[p.key] = formattedMobile;
      } else {
        let val = ctx[p.key] !== undefined ? ctx[p.key] : (p.db_field ? ctx[p.db_field] : undefined);
        if (p.key && p.key.includes('date') && val) {
          val = formatDueDate(val);
        }
        payload[p.key] = val !== undefined && val !== null ? val : "";
      }
    });
  } else {
    payload.customer_name = contact.name;
    payload.mobile_number = formattedMobile;

    if (ctx && typeof ctx === 'object') {
      Object.keys(ctx).forEach(key => {
        let val = ctx[key];
        if (val !== undefined && val !== null && val !== "") {
          if (key.includes('date')) {
            val = formatDueDate(val);
          }
          payload[key] = val;
        }
      });
    }
  }

  return payload;
}

// GET /api/developer/profile
const getProfile = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id }
    });

    const whereClause = {
      is_deleted: false,
      is_api: true
    };
    if (req.user.role !== 'SUPERADMIN') {
      whereClause.org_id = req.user.org_id;
    }
    if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
      whereClause.user_id = req.user.id;
    }

    const campaigns = await prisma.campaign.findMany({
      where: whereClause,
      include: {
        agent: {
          select: { agent_name: true }
        }
      },
      orderBy: { created_date: 'desc' }
    });

    return Responder.success(res, {
      success: true,
      data: {
        proxy_api_key: user.proxy_api_key,
        webhook_url: user.webhook_url,
        webhook_secret: user.webhook_secret,
        webhook_token_url: user.webhook_token_url,
        webhook_security_mechanism: user.webhook_security_mechanism,
        campaigns: campaigns.map(c => ({
          id: c.id,
          name: c.name,
          status: c.status,
          agent_name: c.agent ? c.agent.agent_name : 'No Agent',
          calls_made: c.calls_made,
          calls_connected: c.calls_connected
        }))
      }
    });
  } catch (error) {
    console.error('Error fetching developer profile:', error.message);
    return Responder.error(res, 'Failed to fetch developer credentials.');
  }
};

// PUT /api/developer/webhook
const updateWebhook = async (req, res) => {
  try {
    const { webhook_url, webhook_security_mechanism, webhook_token_url } = req.body;

    if (!webhook_url) {
      return Responder.badRequest(res, 'Webhook URL is required.');
    }

    try {
      new URL(webhook_url);
    } catch (e) {
      return Responder.badRequest(res, 'Invalid Webhook URL format.');
    }

    const mechanism = webhook_security_mechanism === 'TOKEN' ? 'TOKEN' : 'HMAC';
    let secretKey = req.user.webhook_secret;

    if (mechanism === 'HMAC' && !secretKey) {
      secretKey = `sec_${crypto.randomBytes(16).toString('hex')}`;
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        webhook_url,
        webhook_security_mechanism: mechanism,
        webhook_secret: secretKey,
        webhook_token_url: mechanism === 'TOKEN' ? webhook_token_url : null
      }
    });

    return Responder.success(res, {
      success: true,
      data: {
        message: 'Webhook settings updated and synced successfully.',
        webhook_url: updatedUser.webhook_url,
        webhook_security_mechanism: updatedUser.webhook_security_mechanism,
        webhook_secret: updatedUser.webhook_secret,
        webhook_token_url: updatedUser.webhook_token_url
      }
    });
  } catch (error) {
    console.error('Error updating webhook settings:', error.message);
    return Responder.error(res, 'Failed to save webhook settings.');
  }
};

// POST /api/developer/webhook/test
const testWebhook = async (req, res) => {
  try {
    const { webhook_url, webhook_security_mechanism, webhook_token_url, webhook_secret } = req.body;

    if (!webhook_url) {
      return Responder.badRequest(res, 'Webhook URL is required.');
    }

    const payload = {
      call_id: crypto.randomUUID(),
      call_status: 'COMPLETED',
      call_duration: 45,
      phone_number: '919999999999',
      started_at: new Date().toISOString(),
      ended_at: new Date(Date.now() + 45000).toISOString(),
      recording_url: 'https://example.com/recording.mp3',
      transcript: 'Hello, this is a test call from AlpEver.',
      appointment_status: 'yes',
      service_slot_booked_at: new Date().toISOString(),
      vehicle_kilometers: 15200,
      callback_date: null
    };

    const headers = { 'Content-Type': 'application/json' };

    let signature = null;
    if (webhook_security_mechanism === 'HMAC' && webhook_secret) {
      signature = crypto
        .createHmac('sha256', webhook_secret)
        .update(JSON.stringify(payload))
        .digest('hex');
      headers['x-signature'] = signature;
    }

    let token = null;
    if (webhook_security_mechanism === 'TOKEN' && webhook_token_url) {
      try {
        const response = await axios.post(webhook_token_url, {}, { timeout: 3000 });
        token = response.data?.data?.access_token;
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
      } catch (tokenErr) {
        return Responder.badRequest(res, `Failed to retrieve test access token: ${tokenErr.message}`);
      }
    }

    try {
      const response = await axios.post(webhook_url, payload, { headers, timeout: 5000 });
      return Responder.success(res, {
        success: true,
        data: {
          status: response.status,
          data: response.data,
          message: `Test webhook sent successfully. Status code: ${response.status}`
        }
      });
    } catch (deliveryErr) {
      return Responder.badRequest(res, `Test webhook delivery failed: ${deliveryErr.message}`);
    }
  } catch (error) {
    console.error('Error testing webhook:', error.message);
    return Responder.error(res, 'Failed to test webhook.');
  }
};

// POST /api/v1/initiate (Public API Key Auth)
const initiateCallApi = async (req, res) => {
  try {
    const {
      campaign_id,
      mobile_number,
      customer_name,
      vehicle_number,
      service_due_date,
      city,
      dealership_name,
      vehicle_model,
      service_type
    } = req.body;

    if (!campaign_id) {
      return res.status(400).json({ success: false, error: 'campaign_id is required' });
    }
    if (!mobile_number) {
      return res.status(400).json({ success: false, error: 'mobile_number is required' });
    }

    // Find Campaign without tenant filter first to verify existence and ownership
    const campaign = await prisma.campaign.findFirst({
      where: {
        id: campaign_id,
        is_deleted: false
      },
      include: {
        agent: {
          include: {
            user: true
          }
        },
        user: true
      }
    });

    if (!campaign) {
      return res.status(403).json({
        success: false,
        message: 'API Key does not have permission to access this Campaign.'
      });
    }

    // Verify Campaign belongs to same Organization/Dealer/User that owns the API Key (req.user)
    let isOwner = false;
    if (req.user.role === 'SUPERADMIN') {
      isOwner = true;
    } else if (req.user.role === 'ADMIN') {
      isOwner = campaign.org_id === req.user.org_id;
    } else {
      isOwner = (campaign.user_id === req.user.id) || (campaign.org_id === req.user.org_id);
    }

    if (!isOwner) {
      return res.status(403).json({
        success: false,
        message: 'API Key does not have permission to access this Campaign.'
      });
    }

    // Verify Campaign is API Enabled
    if (!campaign.is_api) {
      return res.status(403).json({
        success: false,
        message: 'API Key does not have permission to access this Campaign.'
      });
    }

    if (campaign.status === CAMPAIGN_STATUS.PAUSED || campaign.status === CAMPAIGN_STATUS.STOPPED) {
      return res.status(400).json({ success: false, error: `Campaign is ${campaign.status.toLowerCase()}. Calls cannot be initiated.` });
    }

    if (!campaign.agent) {
      return res.status(400).json({ success: false, error: 'No Call Agent is assigned to this campaign.' });
    }

    const cleanMobile = String(mobile_number).replace(/[\s-()]/g, '');

    const reservedKeys = new Set([
      'campaign_id',
      'mobile_number',
      'number',
      'phone',
      'customer_name',
      'name',
      'api_key',
      'apikey',
      'x-api-key',
      'authorization',
      'token',
      'secret',
      'org_id',
      'user_id',
      'id',
      'is_test_call'
    ]);

    const additionalContext = {};

    if (req.body && typeof req.body === 'object') {
      Object.keys(req.body).forEach(key => {
        if (!reservedKeys.has(key.toLowerCase()) && req.body[key] !== undefined && req.body[key] !== null && req.body[key] !== '') {
          additionalContext[key] = req.body[key];
        }
      });
    }

    const withinCallingWindow = isWithinCallingWindow();
    let nextWindowStart = null;
    if (!withinCallingWindow) {
      nextWindowStart = getNextCallingWindowStart();
      console.log(`[Developer Controller] Call initiation request received outside calling window (09:00 AM - 07:30 PM IST). Scheduling contact for next window start: ${nextWindowStart.toISOString()}`);
    }

    // Always create a new contact entry for every API initiate request (allow duplicate mobile numbers for API calls)
    const contact = await prisma.contact.create({
      data: {
        org_id: campaign.org_id,
        campaign_id,
        name: customer_name || 'Customer',
        number: cleanMobile,
        additional_context: additionalContext,
        is_called: false,
        status: withinCallingWindow ? 'INITIATED' : 'SCHEDULED',
        next_attempt_at: withinCallingWindow ? null : nextWindowStart
      }
    });

    // Increment total_contacts
    await prisma.campaign.update({
      where: { id: campaign_id },
      data: {
        total_contacts: { increment: 1 }
      }
    });

    triggerCampaignStartedEmail(campaign_id).catch(err => console.error('[Developer Controller] Started Email Error:', err.message));
    triggerCampaignStartedWhatsApp(campaign_id).catch(err => console.error('[Developer Controller] Started WhatsApp Error:', err.message));

    if (!withinCallingWindow) {
      return res.status(202).json({
        success: true,
        call_id: contact.id,
        status: 'scheduled',
        scheduled_for: nextWindowStart.toISOString(),
        message: 'Call scheduled for next calling window (09:00 AM - 07:30 PM IST).'
      });
    }

    const payload = buildCallPayload(contact, campaign, campaign.agent.proxy_workflow_id || campaign.agent.workflow_id);

    // Delegate call triggering to call-trigger SQS queue
    const apiKey = campaign.agent.user?.proxy_api_key || campaign.user?.proxy_api_key || campaign.agent.api_key || undefined;
    const workflowId = campaign.agent.proxy_workflow_id || campaign.agent.workflow_id || undefined;
    const source = campaign.agent.source || undefined;
    const callApi = process.env.AGENT_CALL_API_URL;

    await callQueue.add('trigger-call', {
      contact_id: contact.id,
      call_id: contact.id,
      contact_number: String(contact.number),
      campaign_id: campaign_id,
      org_id: campaign.org_id || 'default-org',
      campaign_agent_id: campaign.agent_id || null,
      apiKey,
      callApi,
      payload,
      workflowId,
      source
    });

    return res.status(202).json({
      success: true,
      call_id: contact.id, // CRM maps the contact ID as initial call identifier correlation
      status: 'accepted'
    });
  } catch (error) {
    console.error('Error initiating API call:', error.message);
    return res.status(500).json({ success: false, error: 'Internal server error.' });
  }
};

// POST /api/developer/api-key/regenerate
const regenerateApiKey = async (req, res) => {
  try {
    const userId = req.user.id;
    const newApiKey = crypto.randomBytes(16).toString('hex');

    // Update in database
    await prisma.user.update({
      where: { id: userId },
      data: { proxy_api_key: newApiKey }
    });

    return Responder.success(res, {
      success: true,
      data: {
        proxy_api_key: newApiKey,
        message: 'Developer API key rotated successfully.'
      }
    });
  } catch (error) {
    console.error('Error rotating developer API key:', error.message);
    return Responder.error(res, 'Failed to rotate Developer API key.');
  }
};

module.exports = {
  getProfile,
  updateWebhook,
  testWebhook,
  initiateCallApi,
  regenerateApiKey
};
