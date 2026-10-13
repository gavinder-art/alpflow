
const { Worker, callQueue } = require('./_queue');
const prisma = require('../config/prisma');
const axios = require('axios');
const crypto = require('crypto');
const { CAMPAIGN_STATUS } = require('../config/constants');
const { triggerCampaignStartedEmail } = require('../services/emailSummary.service');
const { triggerCampaignStartedWhatsApp } = require('../services/whatsappNotification.service');
const { isWithinCallingWindow, getNextCallingWindowStart } = require('../utils/callingWindow');

async function getEffectiveRatePerMinute(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { org: true }
  });
  if (!user) return 0;
  if (user.role === 'SUPERADMIN') {
    return 0;
  }
  if (user.org) {
    return user.org.ratePerMinute || 0;
  }
  return 0;
}

function parseDueDate(dateVal) {
  if (!dateVal) return null;
  if (dateVal instanceof Date) {
    if (isNaN(dateVal.getTime())) return null;
    let year = dateVal.getUTCHours() === 0 ? dateVal.getUTCFullYear() : dateVal.getFullYear();
    let month = dateVal.getUTCHours() === 0 ? dateVal.getUTCMonth() : dateVal.getMonth();
    let day = dateVal.getUTCHours() === 0 ? dateVal.getUTCDate() : dateVal.getDate();
    return new Date(Date.UTC(year, month, day));
  }
  const num = Number(dateVal);
  if (!isNaN(num) && num >= 30000 && num <= 60000) {
    const date = new Date((num - 25569) * 86400 * 1000);
    if (!isNaN(date.getTime())) {
      return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    }
  }
  const trimmed = String(dateVal).trim();
  if (!trimmed) return null;
  const ymdMatch = trimmed.match(/^(\d{4})[\-\/](\d{1,2})[\-\/](\d{1,2})$/);
  if (ymdMatch) return new Date(Date.UTC(parseInt(ymdMatch[1], 10), parseInt(ymdMatch[2], 10) - 1, parseInt(ymdMatch[3], 10)));
  const dmyMatch = trimmed.match(/^(\d{1,2})[\-\/](\d{1,2})[\-\/](\d{4})$/);
  if (dmyMatch) return new Date(Date.UTC(parseInt(dmyMatch[3], 10), parseInt(dmyMatch[2], 10) - 1, parseInt(dmyMatch[1], 10)));
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return new Date(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()));
  }
  return null;
}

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
    // Fallback for legacy / parameterless agents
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

async function processContactUploadJob(job) {
  const { name, data } = job;
  console.log(`[Contact Worker] Processing contact-upload job: ${job.id} (${name})`);

  const DEFAULT_ORG_ID = 'd3b07384-d113-4956-a5db-8f1b67cf9d22';
  let campaignId = data?.campaign_id;
  let orgId = data?.org_id;

  try {
      if (name === 'trigger-calls-only') {
        let { campaign_id, contact_ids, org_id } = data;

        if (!campaign_id || !contact_ids || !Array.isArray(contact_ids)) {
          console.error('[Contact Worker] Invalid trigger-calls-only payload');
          return;
        }

        const campaign = await prisma.campaign.findUnique({
          where: { id: campaign_id },
          include: {
            agent: { include: { user: true } },
            user: true,
            workflow: true
          }
        });

        if (!campaign || campaign.is_deleted) {
          console.warn(`[Contact Worker] Campaign ${campaign_id} not found or deleted. Skipping call triggers.`);
          return;
        }

        const contacts = await prisma.contact.findMany({
          where: {
            id: { in: contact_ids },
            campaign_id,
            is_deleted: false
          }
        });

        if (contacts.length === 0) {
          console.log(`[Contact Worker] No contacts found for trigger-calls-only on campaign ${campaign_id}`);
          return;
        }

        triggerCampaignStartedEmail(campaign_id).catch(err => console.error('[Contact Worker] Started Email Error:', err.message));
        triggerCampaignStartedWhatsApp(campaign_id).catch(err => console.error('[Contact Worker] Started WhatsApp Error:', err.message));

        const apiKey = campaign?.agent?.user?.proxy_api_key || campaign?.user?.proxy_api_key || campaign?.agent?.api_key || undefined;
        const workflowId = campaign?.agent?.proxy_workflow_id || campaign?.agent?.workflow_id || undefined;
        const source = campaign?.agent?.source || undefined;
        const callApi = process.env.AGENT_CALL_API_URL;
        const isWorkflowCampaign = campaign?.workflow_enabled && campaign?.workflow;
        const { initializeContactWorkflow, triggerWorkflowStepCall } = isWorkflowCampaign ? require('../services/workflowEngine.service') : {};

        // Enforce Global Calling Window (09:00 AM to 07:30 PM IST)
        if (!isWithinCallingWindow()) {
          const nextWindow = getNextCallingWindowStart();
          console.log(`[Contact Worker] Current time is outside calling window (09:00 AM - 07:30 PM IST). Postponing ${contacts.length} calls for campaign ${campaign_id} to ${nextWindow.toISOString()}`);

          const contactIds = contacts.map(c => c.id);
          await prisma.contact.updateMany({
            where: { id: { in: contactIds } },
            data: {
              next_attempt_at: nextWindow,
              is_called: false,
              status: 'SCHEDULED'
            }
          });

          if (isWorkflowCampaign) {
            for (const c of contacts) {
              const wfResult = await initializeContactWorkflow(c, campaign, campaign.workflow);
              if (wfResult?.state) {
                await prisma.contactWorkflowState.update({
                  where: { id: wfResult.state.id },
                  data: {
                    next_attempt_at: nextWindow,
                    status: 'IN_PROGRESS'
                  }
                });
              }
            }
          }
          return;
        }

        for (const c of contacts) {
          const currentCampaign = await prisma.campaign.findUnique({
            where: { id: campaign_id },
            select: { status: true, user_id: true }
          });
          if (currentCampaign?.status === CAMPAIGN_STATUS.PAUSED || currentCampaign?.status === CAMPAIGN_STATUS.STOPPED) {
            console.log(`[Contact Worker] Campaign ${campaign_id} is ${currentCampaign.status}. Exiting call trigger loop.`);
            break;
          }

          if (isWorkflowCampaign) {
            const wfResult = await initializeContactWorkflow(c, campaign, campaign.workflow);
            if (wfResult?.agentId) {
              await triggerWorkflowStepCall(c, campaign, wfResult.agentId, wfResult.state);
            }
          } else {
            const payload = buildCallPayload(c, campaign, workflowId);
            await callQueue.add('trigger-call', {
              contact_id: c.id,
              call_id: c.id,
              contact_number: String(c.number),
              campaign_id: campaign_id,
              org_id: org_id || campaign.org_id,
              campaign_agent_id: campaign?.agent_id || null,
              apiKey,
              callApi,
              payload,
              workflowId,
              source
            }, { jobId: `camp_${campaign_id}_contact_${c.id}_init` });
          }
        }
        return;
      }

      if (name === 'bulk-upload') {
        let { campaign_id, contacts, org_id } = data;

        if (!campaign_id || !contacts || !Array.isArray(contacts)) {
          console.error('[Contact Worker] Invalid bulk-upload payload');
          return;
        }

        const campaignExists = await prisma.campaign.findUnique({
          where: { id: campaign_id },
          select: { id: true, org_id: true, is_deleted: true }
        });
        if (!campaignExists || campaignExists.is_deleted) {
          console.warn(`[Contact Worker] Campaign ${campaign_id} does not exist or has been deleted. Skipping bulk-upload.`);
          return;
        }

        if (!org_id || org_id === 'default-org') {
          org_id = campaignExists.org_id || DEFAULT_ORG_ID;
        }
        orgId = org_id;

        console.log(`[Contact Worker] Bulk-inserting ${contacts.length} contacts for campaign: ${campaign_id}`);

        // Fetch existing contact numbers for this campaign to preserve duplicate prevention for manual uploads
        const existingContacts = await prisma.contact.findMany({
          where: { campaign_id, is_deleted: false },
          select: { number: true }
        });
        const existingNumberSet = new Set(existingContacts.map(c => String(c.number)));
        const seenInBatch = new Set();

        const contactsWithIds = [];
        for (const c of contacts) {
          const numStr = String(c.number);
          if (!existingNumberSet.has(numStr) && !seenInBatch.has(numStr)) {
            seenInBatch.add(numStr);
            contactsWithIds.push({
              id: c.id || crypto.randomUUID(),
              campaign_id,
              org_id: org_id,
              name: c.name,
              number: numStr,
              additional_context: c.additional_context || null
            });
          }
        }

        if (contactsWithIds.length === 0) {
          console.log(`[Contact Worker] No new unique contacts to insert for campaign: ${campaign_id}`);
          return;
        }

        // Perform bulk insert and update campaign counter
        const result = await prisma.$transaction(async (tx) => {
          const res = await tx.contact.createMany({
            data: contactsWithIds
          });
          if (res.count > 0) {
            await tx.campaign.update({
              where: { id: campaign_id },
              data: {
                total_contacts: { increment: res.count }
              }
            });
          }
          return res;
        });
        console.log(`[Contact Worker] Database insert complete. Inserted: ${result.count} contacts.`);

        // Trigger Campaign Started notifications (if not already triggered) now that contacts exist
        triggerCampaignStartedEmail(campaign_id).catch(err => console.error('[Contact Worker] Started Email Error:', err.message));
        triggerCampaignStartedWhatsApp(campaign_id).catch(err => console.error('[Contact Worker] Started WhatsApp Error:', err.message));

        // Initiate Alpever Service Reminder Call for each contact in the campaign
        const campaign = await prisma.campaign.findUnique({
          where: { id: campaign_id },
          include: {
            agent: {
              include: {
                user: true
              }
            },
            user: true,
            workflow: true
          }
        });
        const apiKey = campaign?.agent?.user?.proxy_api_key || campaign?.user?.proxy_api_key || campaign?.agent?.api_key || undefined;
        const workflowId = campaign?.agent?.proxy_workflow_id || campaign?.agent?.workflow_id || undefined;
        const source = campaign?.agent?.source || undefined;
        const callApi = process.env.AGENT_CALL_API_URL;

        const isWorkflowCampaign = campaign?.workflow_enabled && campaign?.workflow;
        const { initializeContactWorkflow, triggerWorkflowStepCall } = isWorkflowCampaign ? require('../services/workflowEngine.service') : {};

        // Enforce Global Calling Window (09:00 AM to 07:30 PM IST)
        if (!isWithinCallingWindow()) {
          const nextWindow = getNextCallingWindowStart();
          console.log(`[Contact Worker] Current time is outside calling window (09:00 AM - 07:30 PM IST). Postponing ${contactsWithIds.length} calls for campaign ${campaign_id} to ${nextWindow.toISOString()}`);

          const contactIds = contactsWithIds.map(c => c.id);
          await prisma.contact.updateMany({
            where: { id: { in: contactIds } },
            data: {
              next_attempt_at: nextWindow,
              is_called: false,
              status: 'SCHEDULED'
            }
          });

          if (isWorkflowCampaign) {
            for (const c of contactsWithIds) {
              const wfResult = await initializeContactWorkflow(c, campaign, campaign.workflow);
              if (wfResult?.state) {
                await prisma.contactWorkflowState.update({
                  where: { id: wfResult.state.id },
                  data: {
                    next_attempt_at: nextWindow,
                    status: 'IN_PROGRESS'
                  }
                });
              }
            }
          }
          return;
        }

        for (const c of contactsWithIds) {
          // Dynamic status check to abort loop if campaign has been paused
          const currentCampaign = await prisma.campaign.findUnique({
            where: { id: campaign_id },
            select: { status: true, user_id: true }
          });
          if (currentCampaign?.status === CAMPAIGN_STATUS.PAUSED || currentCampaign?.status === CAMPAIGN_STATUS.STOPPED) {
            console.log(`[Contact Worker] Campaign ${campaign_id} is ${currentCampaign.status}. Exiting call trigger loop.`);
            break;
          }

          // Check Wallet Balance and Expiry in loop
          if (currentCampaign?.user_id) {
            const user = await prisma.user.findUnique({
              where: { id: currentCampaign.user_id }
            });
            if (user) {
              if (user.role === 'SUPERADMIN') {
                // Super Admin has unlimited credits and no validation checks
              } else {
                // Check Org Expiry and Wallet Balance
                if (user.org_id) {
                  const org = await prisma.org.findUnique({
                    where: { id: user.org_id }
                  });
                  if (org) {
                    if (org.expiryDate && new Date() >= new Date(org.expiryDate)) {
                      console.log(`[Contact Worker] Auto-pausing campaign ${campaign_id} because organization has expired.`);
                      await prisma.campaign.update({
                        where: { id: campaign_id },
                        data: { status: CAMPAIGN_STATUS.PAUSED }
                      });
                      break; // Stop triggers
                    }

                    const rate = await getEffectiveRatePerMinute(currentCampaign.user_id);
                    const hasInsufficientBalance = org.walletBalance <= 0 || org.walletBalance < rate;
                    if (hasInsufficientBalance) {
                      console.log(`[Contact Worker] Auto-pausing campaign ${campaign_id} due to insufficient balance.`);
                      await prisma.campaign.update({
                        where: { id: campaign_id },
                        data: { status: CAMPAIGN_STATUS.PAUSED }
                      });
                      break; // Stop triggers
                    }
                  }
                }
              }
            }
          }

          if (isWorkflowCampaign) {
            const wfResult = await initializeContactWorkflow(c, campaign, campaign.workflow);
            if (wfResult?.agentId) {
              await triggerWorkflowStepCall(c, campaign, wfResult.agentId, wfResult.state);
            }
          } else {
            const payload = buildCallPayload(c, campaign, workflowId);

            // Delegate to SQS call queue
            await callQueue.add('trigger-call', {
              contact_id: c.id,
              call_id: c.id,
              contact_number: String(c.number),
              campaign_id: campaign_id,
              org_id: org_id,
              campaign_agent_id: campaign?.agent_id || null,
              apiKey,
              callApi,
              payload,
              workflowId,
              source
            }, { jobId: `camp_${campaign_id}_contact_${c.id}_init` });
          }
        }

      } else {
        // Fallback for single contact creation (backward compatibility)
        let org_id = data.org_id;
        if (!org_id && data.campaign_id) {
          const campaign = await prisma.campaign.findUnique({
            where: { id: data.campaign_id }
          });
          if (campaign) org_id = campaign.org_id;
        }

        const additionalContext = {
          ...(data.additional_context || {})
        };
        // Clean other fields to prevent schema validation errors
        const contactData = {
          name: data.name,
          number: data.number,
          campaign_id: data.campaign_id,
          additional_context: additionalContext
        };
        // Extract any unexpected non-schema properties into additional_context
        Object.entries(data).forEach(([k, v]) => {
          if (!['name', 'number', 'campaign_id', 'org_id', 'additional_context'].includes(k)) {
            if (v !== undefined && v !== null && v !== '') {
              additionalContext[k] = v;
            }
          }
        });

        const contact = await prisma.$transaction(async (tx) => {
          const c = await tx.contact.create({
            data: {
              ...contactData,
              org_id: org_id
            }
          });
          await tx.campaign.update({
            where: { id: c.campaign_id },
            data: {
              total_contacts: { increment: 1 }
            }
          });
          return c;
        });
        console.log('[Contact Worker] Single contact created:', contact.number);

        // Initiate Alpever call for the single contact
        const campaign = await prisma.campaign.findUnique({
          where: { id: contact.campaign_id },
          include: {
            agent: {
              include: {
                user: true
              }
            },
            user: true,
            workflow: true
          }
        });

        const apiKey = campaign?.agent?.user?.proxy_api_key || campaign?.user?.proxy_api_key || campaign?.agent?.api_key || process.env.ALPEVER_API_KEY || 'YOUR_API_KEY';
        const workflowId = campaign?.agent?.proxy_workflow_id || campaign?.agent?.workflow_id || undefined;
        const source = campaign?.agent?.source || undefined;
        const callApi = process.env.AGENT_CALL_API_URL;

        // Abort single contact call trigger if campaign is paused or stopped
        const currentCampaign = await prisma.campaign.findUnique({
          where: { id: contact.campaign_id },
          select: { status: true, user_id: true }
        });
        if (currentCampaign?.status === CAMPAIGN_STATUS.PAUSED || currentCampaign?.status === CAMPAIGN_STATUS.STOPPED) {
          console.log(`[Contact Worker] Campaign ${contact.campaign_id} is ${currentCampaign?.status}. Skipping single call trigger.`);
          return;
        }

        // Check Wallet Balance for single contact
        if (currentCampaign?.user_id) {
          const user = await prisma.user.findUnique({
            where: { id: currentCampaign.user_id },
            include: { org: true }
          });
          if (user && user.role !== 'SUPERADMIN') {
            if (user.org) {
              const rate = await getEffectiveRatePerMinute(currentCampaign.user_id);
              const hasInsufficientBalance = user.org.walletBalance <= 0 || user.org.walletBalance < rate;
              if (hasInsufficientBalance) {
                console.log(`[Contact Worker] Auto-pausing campaign ${contact.campaign_id} for single call due to insufficient balance.`);
                await prisma.campaign.update({
                  where: { id: contact.campaign_id },
                  data: { status: CAMPAIGN_STATUS.PAUSED }
                });
                return; // Exit
              }
            }
          }
        }

        // Enforce Global Calling Window (09:00 AM to 07:30 PM IST)
        if (!isWithinCallingWindow()) {
          const nextWindow = getNextCallingWindowStart();
          console.log(`[Contact Worker] Current time is outside calling window. Postponing single call for contact ${contact.id} to ${nextWindow.toISOString()}`);
          await prisma.contact.update({
            where: { id: contact.id },
            data: {
              next_attempt_at: nextWindow,
              is_called: false,
              status: 'SCHEDULED'
            }
          });
          if (campaign?.workflow_enabled && campaign?.workflow) {
            const { initializeContactWorkflow } = require('../services/workflowEngine.service');
            const wfResult = await initializeContactWorkflow(contact, campaign, campaign.workflow);
            if (wfResult?.state) {
              await prisma.contactWorkflowState.update({
                where: { id: wfResult.state.id },
                data: {
                  next_attempt_at: nextWindow,
                  status: 'IN_PROGRESS'
                }
              });
            }
          }
          return;
        }

        if (campaign?.workflow_enabled && campaign?.workflow) {
          const { initializeContactWorkflow, triggerWorkflowStepCall } = require('../services/workflowEngine.service');
          const wfResult = await initializeContactWorkflow(contact, campaign, campaign.workflow);
          if (wfResult?.agentId) {
            await triggerWorkflowStepCall(contact, campaign, wfResult.agentId, wfResult.state);
          }
        } else {
          const payload = buildCallPayload(contact, campaign, workflowId);

          // Delegate to SQS call queue
          await callQueue.add('trigger-call', {
            contact_id: contact.id,
            call_id: contact.id,
            contact_number: String(contact.number),
            campaign_id: contact.campaign_id,
            org_id: org_id || 'default-org',
            campaign_agent_id: campaign?.agent_id || null,
            apiKey,
            callApi,
            payload,
            workflowId,
            source
          }, { jobId: `camp_${contact.campaign_id}_contact_${contact.id}_init` });
        }
      }
    } catch (error) {
      console.error('[Contact Worker] Job execution failed:', error.message);
      try {
        await prisma.workerErrorLog.create({
          data: {
            org_id: orgId,
            campaign_id: campaignId,
            job_id: job.id,
            worker_type: 'contact',
            error_message: error.message,
            error_stack: error.stack,
            context: { step: 'global-contact-worker', jobName: name }
          }
        });
      } catch (logErr) {
        console.error('[Contact Worker] Failed to write global error to DB:', logErr.message);
      }
    }
  }

const worker = new Worker('contact-upload', processContactUploadJob, { concurrency: 5 });

module.exports = worker;
module.exports.worker = worker;
module.exports.processContactUploadJob = processContactUploadJob;

