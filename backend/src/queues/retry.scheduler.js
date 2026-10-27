const prisma = require('../config/prisma');
const { callQueue } = require('./_queue');
const { CAMPAIGN_STATUS } = require('../config/constants');
const { checkAndUpdateCampaignStatus, resolveStaleInitiatedContacts, resolveStaleWorkflowStates } = require('../utils/campaignHelper');
const { isWithinCallingWindow } = require('../utils/callingWindow');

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

async function pollAndQueueRetries() {
  try {
    const now = new Date();

    // STEP 1: Recover stale INITIATED contacts (> 15 mins) safely first
    await resolveStaleInitiatedContacts();

    // STEP 1B: Watchdog: Recover stranded workflow states (> 5 mins)
    await resolveStaleWorkflowStates();

    // Enforce Global Calling Window (09:00 AM to 07:30 PM IST)
    if (!isWithinCallingWindow(now)) {
      // Off hours: Do not queue retries, pending contacts, or workflow step calls
      return;
    }

    // STEP 2: Process due retries and scheduled callbacks (is_called = false, next_attempt_at <= now, campaign RUNNING, and NOT a workflow)
    const dueContacts = await prisma.contact.findMany({
      where: {
        is_deleted: false,
        is_called: false,
        next_attempt_at: {
          lte: now
        },
        campaign: {
          status: CAMPAIGN_STATUS.RUNNING,
          is_deleted: false,
          workflow_enabled: false
        },
        OR: [
          { status: 'CALLBACK_SCHEDULED' },
          { campaign: { retry_enabled: true } }
        ]
      },
      include: {
        campaign: {
          include: {
            agent: {
              include: {
                user: true
              }
            },
            user: true
          }
        }
      }
    });

    const affectedCampaignIds = new Set();

    if (dueContacts.length > 0) {
      console.log(`[Retry Scheduler] Found ${dueContacts.length} contacts due for retry/callback call.`);

      for (const contact of dueContacts) {
        const campaign = contact.campaign;
        affectedCampaignIds.add(campaign.id);

        const isCallbackScheduled = (contact.status === 'CALLBACK_SCHEDULED');

        // Strict guard: Verify retry is enabled and max retries not exceeded (bypassed for explicitly scheduled callbacks)
        if (!isCallbackScheduled && (!campaign.retry_enabled || (contact.attempts > campaign.retry_max))) {
          console.log(`[Retry Scheduler] Contact ${contact.id} not eligible for retry (retry_enabled: ${campaign.retry_enabled}, attempts: ${contact.attempts}, max: ${campaign.retry_max}). Clearing schedule.`);
          await prisma.contact.updateMany({
            where: { id: contact.id },
            data: {
              next_attempt_at: null,
              is_called: true,
              status: contact.status === 'INITIATED' ? 'NOT_CONNECTED' : contact.status
            }
          });
          continue;
        }

        const updateResult = await prisma.contact.updateMany({
          where: {
            id: contact.id,
            next_attempt_at: {
              lte: now
            }
          },
          data: {
            next_attempt_at: null
          }
        });

        if (updateResult.count === 0) {
          // Already claimed/queued by another scheduler instance
          continue;
        }

        console.log(`[Retry Scheduler] Claimed contact ${contact.id} (${contact.number}). Re-queueing to SQS.`);

        const apiKey = campaign?.agent?.user?.proxy_api_key || campaign?.user?.proxy_api_key || undefined;
        const workflowId = campaign?.agent?.id || undefined;
        const callApi = process.env.AGENT_CALL_API_URL;

        const payload = buildCallPayload(contact, campaign, workflowId);
        if (isCallbackScheduled) {
          payload.is_callback = true;
        }

        const jobPrefix = isCallbackScheduled ? 'callback' : 'retry';
        const retryJobId = `camp_${campaign.id}_contact_${contact.id}_${jobPrefix}_${(contact.attempts || 0) + 1}_${Date.now()}`;
        await callQueue.add('trigger-call', {
          contact_id: contact.id,
          contact_number: String(contact.number),
          campaign_id: campaign.id,
          org_id: contact.org_id,
          campaign_agent_id: campaign?.agent_id || null,
          apiKey,
          callApi,
          payload,
          workflowId,
          is_callback: isCallbackScheduled
        }, { jobId: retryJobId });

        console.log(`[Retry Scheduler] Contact ${contact.id} successfully queued for ${jobPrefix} call (JobId: ${retryJobId}).`);
      }
    }

    // Safety cleanup: Clear any dangling next_attempt_at on campaigns where retry is disabled (Exclude CALLBACK_SCHEDULED)
    const danglingContacts = await prisma.contact.findMany({
      where: {
        is_deleted: false,
        status: { not: 'CALLBACK_SCHEDULED' },
        next_attempt_at: { lte: now },
        campaign: {
          status: CAMPAIGN_STATUS.RUNNING,
          is_deleted: false,
          workflow_enabled: false,
          retry_enabled: false
        }
      },
      select: { id: true, campaign_id: true }
    });

    if (danglingContacts.length > 0) {
      console.log(`[Retry Scheduler] Found ${danglingContacts.length} contacts with scheduled next_attempt_at on retry-disabled campaigns. Clearing.`);
      const danglingIds = danglingContacts.map(c => c.id);
      await prisma.contact.updateMany({
        where: { id: { in: danglingIds } },
        data: {
          next_attempt_at: null,
          is_called: true
        }
      });
      for (const c of danglingContacts) {
        affectedCampaignIds.add(c.campaign_id);
      }
    }

    // STEP 3: Recover pending first-attempt contacts missed during pause/resume or queue drops (standard campaigns only)
    // Only recover contacts stranded for at least 5 minutes to prevent race conditions with newly queued campaigns
    const strandedCutoff = new Date(now.getTime() - 5 * 60 * 1000);
    const pendingContacts = await prisma.contact.findMany({
      where: {
        is_deleted: false,
        is_called: false,
        attempts: 0,
        next_attempt_at: null,
        status: { not: 'INITIATED' },
        created_date: { lt: strandedCutoff },
        updated_date: { lt: strandedCutoff },
        campaign: {
          status: CAMPAIGN_STATUS.RUNNING,
          is_deleted: false,
          workflow_enabled: false
        }
      },
      include: {
        campaign: {
          include: {
            agent: {
              include: {
                user: true
              }
            },
            user: true
          }
        }
      },
      take: 100
    });

    if (pendingContacts.length > 0) {
      console.log(`[Retry Scheduler] Found ${pendingContacts.length} pending initial contacts. Queueing to SQS.`);

      for (const contact of pendingContacts) {
        const campaign = contact.campaign;
        affectedCampaignIds.add(campaign.id);

        const lockTime = new Date(Date.now() + 5 * 60 * 1000);
        const claimResult = await prisma.contact.updateMany({
          where: {
            id: contact.id,
            is_called: false,
            attempts: 0,
            next_attempt_at: null,
            status: { not: 'INITIATED' }
          },
          data: {
            next_attempt_at: lockTime
          }
        });

        if (claimResult.count === 0) continue;

        const apiKey = campaign?.agent?.user?.proxy_api_key || campaign?.user?.proxy_api_key || undefined;
        const workflowId = campaign?.agent?.id || undefined;
        const callApi = process.env.AGENT_CALL_API_URL;

        const payload = buildCallPayload(contact, campaign, workflowId);

        const initialJobId = `camp_${campaign.id}_contact_${contact.id}_init`;
        await callQueue.add('trigger-call', {
          contact_id: contact.id,
          contact_number: String(contact.number),
          campaign_id: campaign.id,
          org_id: contact.org_id,
          campaign_agent_id: campaign?.agent_id || null,
          apiKey,
          callApi,
          payload,
          workflowId
        }, { jobId: initialJobId });
      }
    }

    // STEP 4: Check completion for affected or all active RUNNING campaigns
    if (affectedCampaignIds.size > 0) {
      for (const campaignId of affectedCampaignIds) {
        await checkAndUpdateCampaignStatus(campaignId);
      }
    } else {
      const runningCampaigns = await prisma.campaign.findMany({
        where: {
          status: CAMPAIGN_STATUS.RUNNING,
          is_deleted: false,
          is_api: false
        },
        select: { id: true }
      });
      for (const camp of runningCampaigns) {
        await checkAndUpdateCampaignStatus(camp.id);
      }
    }

    // Poll due workflow step retries & scheduled delays
    const dueWorkflowStates = await prisma.contactWorkflowState.findMany({
      where: {
        next_attempt_at: { lte: now },
        status: { in: ['IN_PROGRESS', 'RETRY_SCHEDULED', 'INITIATED'] },
        campaign: { status: CAMPAIGN_STATUS.RUNNING }
      },
      include: {
        contact: true,
        campaign: {
          include: { 
            user: true,
            workflow: true
          }
        }
      }
    });

    if (dueWorkflowStates.length > 0) {
      console.log(`[Retry Scheduler] Found ${dueWorkflowStates.length} workflow contacts due for scheduled delay / step retry.`);
      const { triggerWorkflowStepCall } = require('../services/workflowEngine.service');

      for (const wfState of dueWorkflowStates) {
        const updateRes = await prisma.contactWorkflowState.updateMany({
          where: {
            id: wfState.id,
            next_attempt_at: { lte: now }
          },
          data: { next_attempt_at: null }
        });

        if (updateRes.count === 0) continue;

        const workflow = wfState.campaign?.workflow;
        const currentStepId = wfState.current_step_id;
        const nodes = workflow?.nodes || [];
        const edges = workflow?.edges || [];
        const currentNode = nodes.find(n => n.id === currentStepId);

        const isDelayNode = currentNode && (
          currentNode.type === 'delay' || currentNode.type === 'DELAY' ||
          currentNode.type === 'wait' || currentNode.type === 'WAIT'
        );

        if (isDelayNode) {
          // Scheduled delay timer expired — find target step following delay
          const outgoingEdge = edges.find(e => e.source === currentStepId);
          const targetNode = outgoingEdge ? nodes.find(n => n.id === outgoingEdge.target) : null;

          if (targetNode && (targetNode.type === 'agent' || targetNode.type === 'AGENT')) {
            const nextAgentId = targetNode.data?.agent_id;
            if (!nextAgentId) {
              console.error(`[Retry Scheduler] Target agent step ${targetNode.id} after delay has no assigned agent`);
              await prisma.contactWorkflowState.update({
                where: { id: wfState.id },
                data: {
                  status: 'FAILED',
                  final_outcome: 'Configuration Error: Target step after delay has no assigned agent'
                }
              });
              continue;
            }

            console.log(`[Retry Scheduler] Delay timer expired for contact ${wfState.contact_id}. Advancing to agent ${nextAgentId} (Step ${targetNode.id})`);

            const historyEntry = {
              stepId: currentStepId,
              nextStepId: targetNode.id,
              nextAgentId: nextAgentId,
              status: 'DELAY_ELAPSED',
              timestamp: new Date().toISOString()
            };

            const updatedState = await prisma.contactWorkflowState.update({
              where: { id: wfState.id },
              data: {
                current_step_id: targetNode.id,
                current_agent_id: nextAgentId,
                step_attempts: 0,
                next_attempt_at: null,
                execution_history: [...(Array.isArray(wfState.execution_history) ? wfState.execution_history : []), historyEntry]
              }
            });

            await triggerWorkflowStepCall(wfState.contact, wfState.campaign, nextAgentId, updatedState);
          } else if (!targetNode || targetNode.type === 'end' || targetNode.type === 'END') {
            console.log(`[Retry Scheduler] Delay timer expired for contact ${wfState.contact_id}. Workflow completed.`);
            await prisma.contactWorkflowState.update({
              where: { id: wfState.id },
              data: {
                status: 'SUCCESS',
                final_outcome: 'Delay Elapsed - Workflow Completed',
                next_attempt_at: null
              }
            });
          }
        } else {
          // Standard step retry
          console.log(`[Retry Scheduler] Claimed workflow contact ${wfState.contact_id}. Triggering step retry for agent ${wfState.current_agent_id}`);
          await triggerWorkflowStepCall(wfState.contact, wfState.campaign, wfState.current_agent_id, wfState);
        }
      }
    }
  } catch (error) {
    console.error('[Retry Scheduler] Error running poller:', error.message);
  }
}

let intervalId = null;

function startRetryScheduler(pollIntervalMs = 60000) {
  if (intervalId) return;

  console.log(`[Retry Scheduler] Initialized. Polling database every ${pollIntervalMs}ms.`);
  // Run immediately on startup, then poll periodically
  pollAndQueueRetries();

  intervalId = setInterval(pollAndQueueRetries, pollIntervalMs);
}

function stopRetryScheduler() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[Retry Scheduler] Stopped.');
  }
}

module.exports = {
  startRetryScheduler,
  stopRetryScheduler,
  pollAndQueueRetries
};

