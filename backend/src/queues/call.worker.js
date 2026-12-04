const { Worker } = require('./_queue');
const prisma = require('../config/prisma');
const axios = require('axios');
const aiService = require('../services/ai.service');
const vistaraService = aiService;
const { CAMPAIGN_STATUS } = require('../config/constants');
const crypto = require('crypto');
const { triggerCampaignSummaryEmail } = require('../services/emailSummary.service');
const { triggerCampaignSummaryWhatsApp } = require('../services/whatsappNotification.service');
const { checkAndUpdateCampaignStatus } = require('../utils/campaignHelper');
const { isWithinCallingWindow, getNextCallingWindowStart, adjustToCallingWindow } = require('../utils/callingWindow');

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

// Map to track the next allowed call time per tenant (in milliseconds)
const lastCallTime = {};

function getIntervalInSeconds(intervalObj) {
  if (!intervalObj || typeof intervalObj !== 'object') return 86400; // fallback to 1 day
  const { type, value } = intervalObj;
  const numValue = Number(value);
  if (isNaN(numValue)) return 86400;

  switch (String(type).toUpperCase()) {
    case 'MIN':
    case 'MINUTE':
    case 'MINUTES':
      return numValue * 60;
    case 'HOUR':
    case 'HOURS':
      return numValue * 3600;
    case 'DAY':
    case 'DAYS':
    default:
      return numValue * 86400;
  }
}




async function processCallTriggerJob(job) {
  const { contact_id, call_id: jobCallId, contact_number, campaign_id, is_test_call, org_id, user_id, user_email, campaign_agent_id, apiKey, callApi, payload, workflowId, source } = job.data;
  const isStandaloneTestCall = !campaign_id && !contact_id;
  const appCallId = jobCallId || contact_id || crypto.randomUUID();

  const DEFAULT_ORG_ID = 'd3b07384-d113-4956-a5db-8f1b67cf9d22';

  let resolvedOrgId = org_id;
  if (!resolvedOrgId || resolvedOrgId === 'default-org') {
    if (campaign_id) {
      const camp = await prisma.campaign.findUnique({ where: { id: campaign_id }, select: { org_id: true } });
      if (camp?.org_id) resolvedOrgId = camp.org_id;
    }
    if ((!resolvedOrgId || resolvedOrgId === 'default-org') && contact_id) {
      const cont = await prisma.contact.findUnique({ where: { id: contact_id }, select: { org_id: true } });
      if (cont?.org_id) resolvedOrgId = cont.org_id;
    }
    if ((!resolvedOrgId || resolvedOrgId === 'default-org') && campaign_agent_id && !isStandaloneTestCall) {
      const ag = await prisma.callAgent.findUnique({ where: { id: campaign_agent_id }, select: { org_id: true, user: { select: { org_id: true } } } });
      if (ag?.org_id || ag?.user?.org_id) resolvedOrgId = ag.org_id || ag.user.org_id;
    }
    if (!resolvedOrgId || resolvedOrgId === 'default-org') {
      resolvedOrgId = DEFAULT_ORG_ID;
    }
  }

  let resolvedContactNumber = contact_number || payload?.customer_mobile || payload?.phone_number || payload?.mobile || job.data?.number;
  if (!resolvedContactNumber && contact_id) {
    const cont = await prisma.contact.findUnique({ where: { id: contact_id }, select: { number: true } });
    if (cont?.number) resolvedContactNumber = cont.number;
  }
  if (!resolvedContactNumber) {
    resolvedContactNumber = 'N/A';
  }

  console.log(`[Call Worker] Processing call trigger job ${job.id} for contact ${contact_id} (App Call ID: ${appCallId})`);

    try {
      // 0. Enforce Global Calling Window (09:00 AM to 08:00 PM IST) - Bypassed for standalone test calls
      if (!is_test_call && !isStandaloneTestCall && !isWithinCallingWindow()) {
        const nextWindowStart = getNextCallingWindowStart();
        console.log(`[Call Worker] Current time is outside calling window (09:00 AM - 08:00 PM IST). Postponing call to next calling window: ${nextWindowStart.toISOString()}`);

        if (contact_id) {
          await prisma.contact.updateMany({
            where: { id: contact_id },
            data: {
              next_attempt_at: nextWindowStart,
              is_called: false,
              status: 'SCHEDULED'
            }
          }).catch(err => console.error('[Call Worker] Error deferring contact to next calling window:', err.message));

          await prisma.contactWorkflowState.updateMany({
            where: {
              contact_id: contact_id,
              status: { in: ['IN_PROGRESS', 'RETRY_SCHEDULED', 'INITIATED'] }
            },
            data: {
              next_attempt_at: nextWindowStart
            }
          }).catch(err => console.error('[Call Worker] Error deferring workflow state to next calling window:', err.message));
        }

        return; // Acknowledge job and return cleanly without dialing external telephony API
      }
      // 1. Check if campaign is paused or stopped
      const currentCampaign = campaign_id ? await prisma.campaign.findUnique({
        where: { id: campaign_id },
        select: { status: true, user_id: true }
      }) : null;

      if (currentCampaign?.status === CAMPAIGN_STATUS.PAUSED || currentCampaign?.status === CAMPAIGN_STATUS.STOPPED) {
        console.log(`[Call Worker] Campaign ${campaign_id} is ${currentCampaign.status}. Skipping call trigger.`);
        if (contact_id) {
          await prisma.contact.updateMany({
            where: {
              id: contact_id,
              is_called: false,
              OR: [
                { next_attempt_at: null },
                { next_attempt_at: { lte: new Date() } }
              ]
            },
            data: {
              next_attempt_at: new Date()
            }
          }).catch(err => console.error('[Call Worker] Error setting pause safety next_attempt_at:', err.message));
        }
        return;
      }

      // Check Wallet Balance and Expiry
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
                  console.log(`[Call Worker] Auto-pausing campaign ${campaign_id} because organization has expired.`);
                  await prisma.campaign.update({
                    where: { id: campaign_id },
                    data: { status: CAMPAIGN_STATUS.PAUSED }
                  });
                  return; // Exit and skip call trigger
                }

                const rate = await getEffectiveRatePerMinute(currentCampaign.user_id);
                const hasInsufficientBalance = org.walletBalance <= 0 || org.walletBalance < rate;
                if (hasInsufficientBalance) {
                  console.log(`[Call Worker] Auto-pausing campaign ${campaign_id} due to insufficient balance.`);
                  await prisma.campaign.update({
                    where: { id: campaign_id },
                    data: { status: CAMPAIGN_STATUS.PAUSED }
                  });
                  return; // Exit and skip call trigger
                }
              }
            }
          }
        }
      }

      // --- Tenant Rate Limiting (Throttle) ---
      let nextAvailableTime = lastCallTime[org_id] || 0;
      const now = Date.now();
      if (nextAvailableTime < now) {
        nextAvailableTime = now;
      }
      const targetTime = nextAvailableTime;
      // Space calls by 700ms (approx. 85 calls/min) per tenant
      lastCallTime[org_id] = targetTime + 600;

      const delay = targetTime - now;
      if (delay > 0) {
        console.log(`[Call Worker] Throttling call for org ${org_id} by ${delay}ms.`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }


      // --- In-flight Call Concurrency Guard ---
      // Prevent dialing if this contact or phone number already has an active in-flight call (< 2 mins)
      if (contact_id && !isStandaloneTestCall) {
        const IN_FLIGHT_WINDOW_MS = 2 * 60 * 1000;
        const inFlightCutoff = new Date(Date.now() - IN_FLIGHT_WINDOW_MS);
        const activeInFlightCall = await prisma.callHistory.findFirst({
          where: {
            OR: [
              { contact_id: contact_id },
              ...(resolvedContactNumber && resolvedContactNumber !== 'N/A' ? [{ contact_number: resolvedContactNumber }] : [])
            ],
            status: 'INITIATED',
            created_date: { gte: inFlightCutoff }
          },
          select: {
            id: true,
            call_id: true
          }
        });

        if (activeInFlightCall) {
          console.warn(`[Call Worker] Contact ${contact_id} (${resolvedContactNumber}) already has an active in-flight call (ID: ${activeInFlightCall.id}, Call ID: ${activeInFlightCall.call_id}) triggered < 2m ago. Skipping duplicate call trigger.`);
          return;
        }
      }

      // 2. Perform third-party API call
      let request_id = `${Math.random().toString(36).substring(2, 15)}`;
      let status = 'INITIATED';

      let finalApiKey = apiKey;
      if (!finalApiKey || finalApiKey === 'YOUR_API_KEY') {
        if (campaign_agent_id) {
          const stepAgent = await prisma.callAgent.findUnique({
            where: { id: campaign_agent_id },
            include: { user: true }
          });
          if (stepAgent) {
            finalApiKey = stepAgent.user?.proxy_api_key;
          }
        }
        if (!finalApiKey || finalApiKey === 'YOUR_API_KEY') {
          const campaign = campaign_id ? await prisma.campaign.findUnique({
            where: { id: campaign_id },
            include: {
              agent: { include: { user: true } },
              user: true
            }
          }) : null;
          finalApiKey = campaign?.agent?.user?.proxy_api_key || campaign?.user?.proxy_api_key || finalApiKey;
        }
      }

      const actualCallApi = callApi || process.env.AGENT_CALL_API_URL || 'https://api.alpever.com/v1/call/trigger';
      const bodyPayload = { ...payload };

      let finalWorkflowId = workflowId || bodyPayload.workflow_id;
      let agentCallingNumberType = 'general';
      let agentCallingNumber = null;

      if (!finalWorkflowId && campaign_agent_id) {
        finalWorkflowId = campaign_agent_id;
      }
      if (!finalWorkflowId && campaign_id) {
        const dbCampaign = await prisma.campaign.findUnique({
          where: { id: campaign_id },
          include: { agent: true }
        });
        finalWorkflowId = dbCampaign?.agent?.id;
        if (dbCampaign?.agent) {
          agentCallingNumberType = dbCampaign.agent.calling_number_type || 'general';
          agentCallingNumber = dbCampaign.agent.calling_number || null;
        }
      }
      if (!finalWorkflowId) {
        const fallbackAgent = await prisma.callAgent.findFirst({
          where: { is_deleted: false },
          select: { id: true, calling_number_type: true, calling_number: true }
        });
        if (fallbackAgent) {
          finalWorkflowId = fallbackAgent.id;
          agentCallingNumberType = fallbackAgent.calling_number_type || 'general';
          agentCallingNumber = fallbackAgent.calling_number || null;
        }
      } else if (!agentCallingNumber) {
        const agentConfig = await prisma.callAgent.findUnique({
          where: { id: finalWorkflowId },
          select: { calling_number_type: true, calling_number: true }
        });
        if (agentConfig) {
          agentCallingNumberType = agentConfig.calling_number_type || 'general';
          agentCallingNumber = agentConfig.calling_number || null;
        }
      }

      if (agentCallingNumberType !== 'dedicated' || !agentCallingNumber) {
        const defaultSetting = await prisma.systemSetting.findUnique({
          where: { key: 'default_calling_number' }
        });
        if (defaultSetting?.value && String(defaultSetting.value).trim()) {
          agentCallingNumberType = 'dedicated';
          agentCallingNumber = String(defaultSetting.value).trim();
        } else {
          agentCallingNumberType = 'general';
          agentCallingNumber = null;
        }
      }

      if (finalWorkflowId) {
        bodyPayload.workflow_id = finalWorkflowId;
      }

      console.log(`[Call Worker] Dispatching voice call via Vistara AI for contact ${contact_id} (Workflow / Agent ID: ${finalWorkflowId})`);

      const cleanPhone = String(resolvedContactNumber || '').replace(/[\s-()]/g, '');
      const formattedPhone = cleanPhone.startsWith('+')
        ? cleanPhone
        : (cleanPhone.length === 10 ? `+91${cleanPhone}` : `+${cleanPhone}`);
      const customerName = bodyPayload.customer_name || bodyPayload.name || 'Customer';

      const vistaraRes = await vistaraService.startCall({
        phone: formattedPhone,
        agentId: finalWorkflowId,
        name: customerName,
        metadata: {
          ...bodyPayload,
          app_call_id: appCallId,
          campaign_id: campaign_id || null,
          contact_id: contact_id || null,
          org_id: resolvedOrgId,
          user_id: user_id || null,
          user_email: user_email || null,
          is_test_call: is_test_call === true
        },
        test: is_test_call === true,
        callingNumberType: agentCallingNumberType,
        callingNumber: agentCallingNumber
      });

      console.log(`[Call Worker] Vistara AI initiate response:`, JSON.stringify(vistaraRes, null, 2));
      request_id = vistaraRes.callId || vistaraRes.call_id || vistaraRes.id || appCallId;
      status = 'INITIATED';

      // 3. Create initial CallHistory record with Vistara call_id
      await prisma.callHistory.create({
        data: {
          org_id: resolvedOrgId,
          call_id: request_id,
          campaign_id: campaign_id || null,
          agent_id: finalWorkflowId || campaign_agent_id,
          contact_number: resolvedContactNumber,
          contact_id: contact_id,
          extracted_entities: is_test_call === true && isStandaloneTestCall ? {
            is_test_call: true,
            user_id: user_id || null,
            user_email: user_email || null
          } : undefined,
          status: 'INITIATED',
          duration: 0
        }
      });

      // 4. Update contact status to INITIATED, increment attempt count, clear next_attempt_at, and increment campaign calls_made count
      if (!isStandaloneTestCall) {
        await prisma.$transaction([
          prisma.contact.update({
            where: { id: contact_id },
            data: {
              status: 'INITIATED',
              attempts: { increment: 1 },
              next_attempt_at: null
            }
          }),
          prisma.campaign.update({
            where: { id: campaign_id },
            data: {
              calls_made: { increment: 1 }
            }
          })
        ]);
      }

      console.log(isStandaloneTestCall
        ? `[Call Worker] Successfully triggered standalone agent test call ${appCallId}.`
        : `[Call Worker] Successfully triggered call, set status to INITIATED, incremented calls_made, and registered history for contact: ${contact_id}`);
    } catch (error) {
      console.error(`[Call Worker] Job execution failed for contact ${contact_id}:`, error.message);
      if (error.response) {
        console.error(`[Call Worker] HTTP Response status:`, error.response.status);
        console.error(`[Call Worker] HTTP Response data:`, JSON.stringify(error.response.data));
      }

      // Standalone agent test calls have no contact or campaign to retry/update.
      // Their API failure has already been logged above, so preserve the existing
      // campaign retry flow only for production contact jobs.
      if (!isStandaloneTestCall) {
        try {
          const contact = await prisma.contact.findUnique({
            where: { id: contact_id },
            include: { campaign: true }
          });

          if (contact) {
            const campaign = contact.campaign;
            const nextAttempts = contact.attempts + 1;

            // Create initial failed CallHistory record
            const failedCallId = appCallId || `failed-trigger-${crypto.randomUUID()}`;
            await prisma.callHistory.create({
              data: {
                org_id: resolvedOrgId,
                call_id: failedCallId,
                campaign_id: campaign_id,
                agent_id: campaign_agent_id || campaign?.agent_id || finalWorkflowId,
                contact_number: resolvedContactNumber,
                contact_id: contact_id,
                status: 'FAILED',
                duration: 0,
                extracted_entities: {
                  voice_call_summary_default: `Call trigger failed: ${error.message}`
                }
              }
            });

            if (campaign.retry_enabled && nextAttempts <= campaign.retry_max) {
              const intervalObj = Array.isArray(campaign.retry_intervals) ? campaign.retry_intervals[nextAttempts - 1] : null;
              const delaySeconds = getIntervalInSeconds(intervalObj);
              const nextAttempt = adjustToCallingWindow(new Date(Date.now() + (delaySeconds * 1000)));

              await prisma.$transaction([
                prisma.contact.update({
                  where: { id: contact.id },
                  data: {
                    attempts: { increment: 1 },
                    next_attempt_at: nextAttempt,
                    is_called: false
                  }
                }),
                prisma.campaign.update({
                  where: { id: campaign.id },
                  data: {
                    calls_made: { increment: 1 }
                  }
                })
              ]);
              console.log(`[Call Worker] Call trigger failed. Scheduled retry in ${delaySeconds}s for contact ${contact.id}`);
            } else {
              await prisma.$transaction([
                prisma.contact.update({
                  where: { id: contact.id },
                  data: {
                    attempts: { increment: 1 },
                    status: 'NOT_CONNECTED',
                    is_called: true,
                    next_attempt_at: null
                  }
                }),
                prisma.campaign.update({
                  where: { id: campaign.id },
                  data: {
                    calls_made: { increment: 1 },
                    calls_not_connected: { increment: 1 }
                  }
                })
              ]);
              console.log(`[Call Worker] Call trigger failed. Retries exhausted/disabled for contact ${contact.id}. Marked as NOT_CONNECTED.`);

              if (campaign.workflow_enabled) {
                try {
                  const { processCallResult } = require('../services/workflowEngine.service');
                  await processCallResult(contact.id, {
                    status: 'FAILED',
                    meaningful_conversation: false,
                    extracted_entities: { voice_call_summary_default: `Call trigger failed: ${error.message}` }
                  });
                } catch (wfErr) {
                  console.error('[Call Worker] Workflow failure processing error:', wfErr.message);
                }
              }

              await checkAndUpdateCampaignStatus(campaign.id);
            }
          }
        } catch (retryErr) {
          console.error(`[Call Worker] Failed to process failure/retry for contact ${contact_id}:`, retryErr.message);
        }
      }

      try {
        await prisma.workerErrorLog.create({
          data: {
            org_id: org_id || 'default-org',
            campaign_id: campaign_id,
            job_id: job.id,
            worker_type: 'call-trigger',
            error_message: error.message,
            error_stack: error.stack,
            context: { step: 'call-worker-trigger', contact_id }
          }
        });
      } catch (logErr) {
        console.error('[Call Worker] Failed to write error to DB:', logErr.message);
      }
    }
}

const worker = new Worker('call-trigger', processCallTriggerJob, { concurrency: 5 });

module.exports = worker;
module.exports.worker = worker;
module.exports.processCallTriggerJob = processCallTriggerJob;
