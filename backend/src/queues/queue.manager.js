const prisma = require('../config/prisma');
const { callQueue } = require('./_queue');
const { CAMPAIGN_STATUS } = require('../config/constants');
const { isWithinCallingWindow } = require('../utils/callingWindow');
const crypto = require('crypto');

const MAX_CONCURRENT_CALLS = parseInt(process.env.MAX_CONCURRENT_CALLS, 10) || 30;
const DISPATCH_PACING_MS = parseInt(process.env.DISPATCH_PACING_MS, 10) || 50;

let isDispatching = false;
let dispatchPending = false;
let backgroundTicker = null;
let highFreshCursor = 0;
let highRetryCursor = 0;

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

async function getActiveCallsCount() {
  const activeCount = await prisma.callHistory.count({
    where: {
      status: { in: ['INITIATED', 'RINGING', 'IN_PROGRESS'] },
      created_date: { gte: new Date(Date.now() - 30 * 60 * 1000) }
    }
  });

  let queueJobs = 0;
  try {
    if (callQueue && typeof callQueue.getJobCounts === 'function') {
      const counts = await callQueue.getJobCounts('waiting', 'active');
      queueJobs = (counts.waiting || 0) + (counts.active || 0);
    }
  } catch (qErr) {
    // fallback
  }

  return activeCount + queueJobs;
}

const sleep = (ms) => new Promise(res => setTimeout(res, ms));

async function runDispatchCycle() {
  if (isDispatching) {
    dispatchPending = true;
    return;
  }

  isDispatching = true;
  dispatchPending = false;

  try {
    // 1. Calling Window Guard (09:00 AM - 08:00 PM IST)
    if (!isWithinCallingWindow()) {
      return;
    }

    // 2. Count Active Calls and calculate available slots
    const activeCalls = await getActiveCallsCount();
    let availableSlots = MAX_CONCURRENT_CALLS - activeCalls;
    if (availableSlots <= 0) {
      return;
    }

    // 3. Fetch all active RUNNING campaigns (exclude API campaigns)
    const runningCampaigns = await prisma.campaign.findMany({
      where: {
        status: CAMPAIGN_STATUS.RUNNING,
        is_deleted: false,
        is_api: false
      },
      select: {
        id: true,
        org_id: true,
        agent_id: true,
        agent: {
          select: {
            id: true,
            parameters: true,
            user: {
              select: {
                proxy_api_key: true
              }
            }
          }
        },
        user: {
          select: {
            role: true,
            proxy_api_key: true,
            org: {
              select: {
                expiryDate: true,
                ratePerMinute: true,
                walletBalance: true,
                priority: true
              }
            }
          }
        }
      },
      orderBy: { created_date: 'asc' }
    });

    if (runningCampaigns.length === 0) {
      return;
    }

    // 4. Validate Org Wallet Balance / Expiry for each running campaign
    const eligibleCampaigns = [];
    for (const camp of runningCampaigns) {
      const user = camp.user;
      const org = user?.org;

      if (user && user.role !== 'SUPERADMIN' && org) {
        if (org.expiryDate && new Date() >= new Date(org.expiryDate)) {
          console.warn(`[Queue Manager] Auto-pausing campaign ${camp.id} (Org expired)`);
          await prisma.campaign.update({
            where: { id: camp.id },
            data: { status: CAMPAIGN_STATUS.PAUSED }
          });
          continue;
        }

        const rate = org.ratePerMinute || 0;
        if (org.walletBalance <= 0 || org.walletBalance < rate) {
          console.warn(`[Queue Manager] Auto-pausing campaign ${camp.id} (Insufficient wallet balance)`);
          await prisma.campaign.update({
            where: { id: camp.id },
            data: { status: CAMPAIGN_STATUS.PAUSED }
          });
          continue;
        }
      }

      eligibleCampaigns.push({
        ...camp,
        orgId: org?.id || null,
        isLowBalance: org ? org.walletBalance < Math.max(20, (org.ratePerMinute || 0) * 5) : false,
        orgPriority: org?.priority === 'HIGH' ? 'HIGH' : 'LOW'
      });
    }

    if (eligibleCampaigns.length === 0) {
      return;
    }

    const highCampaigns = eligibleCampaigns.filter(c => c.orgPriority === 'HIGH');
    const lowCampaigns = eligibleCampaigns.filter(c => c.orgPriority === 'LOW');
    const now = new Date();

    const selectedContactsToDispatch = [];
    const lowBalanceDispatchedOrgs = new Set();
    const lowBalanceOrgIds = [...new Set(eligibleCampaigns.filter(c => c.isLowBalance && c.orgId).map(c => c.orgId))];
    if (lowBalanceOrgIds.length > 0) {
      const activeLowBalanceCalls = await prisma.contact.findMany({
        where: {
          status: 'CALLING',
          is_deleted: false,
          campaign: { user: { org_id: { in: lowBalanceOrgIds } } }
        },
        select: { campaign: { select: { user: { select: { org_id: true } } } } }
      });
      for (const row of activeLowBalanceCalls) {
        const oid = row.campaign?.user?.org_id;
        if (oid) lowBalanceDispatchedOrgs.add(oid);
      }
    }
    const canDispatchLowBalance = (camp) => {
      if (!camp.isLowBalance || !camp.orgId) return true;
      if (lowBalanceDispatchedOrgs.has(camp.orgId)) return false;
      lowBalanceDispatchedOrgs.add(camp.orgId);
      return true;
    };

    // --- STAGE 1: High Priority Fresh Calls (Round Robin) ---
    if (highCampaigns.length > 0 && availableSlots > 0) {
      const freshMap = {};
      for (const hCamp of highCampaigns) {
        const fresh = await prisma.contact.findMany({
          where: {
            campaign_id: hCamp.id,
            is_deleted: false,
            is_called: false,
            attempts: 0,
            status: { in: ['QUEUED', 'NOT_YET_CALLED'] },
            next_attempt_at: null
          },
          take: availableSlots,
          orderBy: { created_date: 'asc' }
        });
        if (fresh.length > 0) {
          freshMap[hCamp.id] = { campaign: hCamp, contacts: fresh };
        }
      }

      const activeHighIds = Object.keys(freshMap);
      const numHighFresh = activeHighIds.length;
      if (numHighFresh > 0) {
        let addedInRound = true;
        while (availableSlots > 0 && addedInRound) {
          addedInRound = false;
          for (let i = 0; i < numHighFresh; i++) {
            if (availableSlots <= 0) break;
            const currentIndex = (highFreshCursor + i) % numHighFresh;
            const campId = activeHighIds[currentIndex];
            if (freshMap[campId].contacts.length > 0 && canDispatchLowBalance(freshMap[campId].campaign)) {
              const contact = freshMap[campId].contacts.shift();
              selectedContactsToDispatch.push({ contact, campaign: freshMap[campId].campaign });
              availableSlots--;
              addedInRound = true;
              highFreshCursor = (currentIndex + 1) % numHighFresh;
            }
          }
        }
      }
    }

    // --- STAGE 2: High Priority Due Retries (Round Robin) ---
    // Runs only when all High Priority fresh calls are completed
    if (highCampaigns.length > 0 && availableSlots > 0) {
      const remainingHighFreshCount = await prisma.contact.count({
        where: {
          campaign_id: { in: highCampaigns.map(c => c.id) },
          is_deleted: false,
          is_called: false,
          attempts: 0,
          status: { in: ['QUEUED', 'NOT_YET_CALLED'] },
          next_attempt_at: null
        }
      });

      if (remainingHighFreshCount === 0) {
        const retryMap = {};
        for (const hCamp of highCampaigns) {
          const retries = await prisma.contact.findMany({
            where: {
              campaign_id: hCamp.id,
              is_deleted: false,
              is_called: false,
              next_attempt_at: { lte: now },
              OR: [
                { status: 'CALLBACK_SCHEDULED' },
                { status: 'RETRY_SCHEDULED' },
                { campaign: { retry_enabled: true } }
              ]
            },
            take: availableSlots,
            orderBy: { next_attempt_at: 'asc' }
          });
          if (retries.length > 0) {
            retryMap[hCamp.id] = { campaign: hCamp, contacts: retries };
          }
        }

        const activeRetryHighIds = Object.keys(retryMap);
        const numHighRetry = activeRetryHighIds.length;
        if (numHighRetry > 0) {
          let addedInRound = true;
          while (availableSlots > 0 && addedInRound) {
            addedInRound = false;
            for (let i = 0; i < numHighRetry; i++) {
              if (availableSlots <= 0) break;
              const currentIndex = (highRetryCursor + i) % numHighRetry;
              const campId = activeRetryHighIds[currentIndex];
              if (retryMap[campId].contacts.length > 0 && canDispatchLowBalance(retryMap[campId].campaign)) {
                const contact = retryMap[campId].contacts.shift();
                selectedContactsToDispatch.push({ contact, campaign: retryMap[campId].campaign });
                availableSlots--;
                addedInRound = true;
                highRetryCursor = (currentIndex + 1) % numHighRetry;
              }
            }
          }
        }
      }
    }

    // --- STAGE 3 & 4: Low Priority Campaigns (Strict Queue / FIFO) ---
    // Runs only when Tier 1 (High Priority) has NO actionable calls ready right now
    const hasPendingHighActions = selectedContactsToDispatch.length > 0;
    if (!hasPendingHighActions && lowCampaigns.length > 0 && availableSlots > 0) {
      const highPendingCount = await prisma.contact.count({
        where: {
          campaign_id: { in: highCampaigns.map(c => c.id) },
          is_deleted: false,
          is_called: false,
          OR: [
            { attempts: 0, status: { in: ['QUEUED', 'NOT_YET_CALLED'] }, next_attempt_at: null },
            { next_attempt_at: { lte: now } }
          ]
        }
      });

      if (highPendingCount === 0) {
        // --- STAGE 3: Low Priority Fresh Calls (Strict FIFO by campaign created_date) ---
        for (const lCamp of lowCampaigns) {
          if (availableSlots <= 0) break;

          const freshLow = await prisma.contact.findMany({
            where: {
              campaign_id: lCamp.id,
              is_deleted: false,
              is_called: false,
              attempts: 0,
              status: { in: ['QUEUED', 'NOT_YET_CALLED'] },
              next_attempt_at: null
            },
            take: availableSlots,
            orderBy: { created_date: 'asc' }
          });

          for (const c of freshLow) {
            if (availableSlots <= 0) break;
            if (!canDispatchLowBalance(lCamp)) continue;
            selectedContactsToDispatch.push({ contact: c, campaign: lCamp });
            availableSlots--;
          }

          // If this campaign still has fresh contacts, don't move to Camp 2 yet (strict FIFO)
          const remainingInThisCamp = await prisma.contact.count({
            where: {
              campaign_id: lCamp.id,
              is_deleted: false,
              is_called: false,
              attempts: 0,
              status: { in: ['QUEUED', 'NOT_YET_CALLED'] },
              next_attempt_at: null
            }
          });
          if (remainingInThisCamp > 0) {
            break;
          }
        }

        // --- STAGE 4: Low Priority Due Retries (Strict FIFO) ---
        // Runs only when ALL low priority campaigns have finished their fresh calls
        if (availableSlots > 0) {
          const totalLowFreshRemaining = await prisma.contact.count({
            where: {
              campaign_id: { in: lowCampaigns.map(c => c.id) },
              is_deleted: false,
              is_called: false,
              attempts: 0,
              status: { in: ['QUEUED', 'NOT_YET_CALLED'] },
              next_attempt_at: null
            }
          });

          if (totalLowFreshRemaining === 0) {
            for (const lCamp of lowCampaigns) {
              if (availableSlots <= 0) break;

              const retriesLow = await prisma.contact.findMany({
                where: {
                  campaign_id: lCamp.id,
                  is_deleted: false,
                  is_called: false,
                  next_attempt_at: { lte: now },
                  OR: [
                    { status: 'CALLBACK_SCHEDULED' },
                    { status: 'RETRY_SCHEDULED' },
                    { campaign: { retry_enabled: true } }
                  ]
                },
                take: availableSlots,
                orderBy: { next_attempt_at: 'asc' }
              });

              for (const c of retriesLow) {
                if (availableSlots <= 0) break;
                if (!canDispatchLowBalance(lCamp)) continue;
                selectedContactsToDispatch.push({ contact: c, campaign: lCamp });
                availableSlots--;
              }

              const remainingRetriesInThisCamp = await prisma.contact.count({
                where: {
                  campaign_id: lCamp.id,
                  is_deleted: false,
                  is_called: false,
                  next_attempt_at: { lte: now }
                }
              });
              if (remainingRetriesInThisCamp > 0) {
                break;
              }
            }
          }
        }
      }
    }

    if (selectedContactsToDispatch.length === 0) {
      return;
    }

    console.log(`[Queue Manager] Selected ${selectedContactsToDispatch.length} contacts for paced dispatch (Active: ${activeCalls}/${MAX_CONCURRENT_CALLS})`);

    // 5. Atomic Claim & Paced Dispatch
    for (const item of selectedContactsToDispatch) {
      const { contact, campaign } = item;

      // Atomic claim to prevent double-dialing across concurrent executions
      const claimed = await prisma.contact.updateMany({
        where: {
          id: contact.id,
          status: contact.status
        },
        data: {
          status: 'INITIATED',
          next_attempt_at: null
        }
      });

      if (claimed.count === 0) {
        continue; // Already claimed by another cycle
      }

      const apiKey = campaign?.agent?.user?.proxy_api_key || campaign?.user?.proxy_api_key || undefined;
      const workflowId = campaign?.agent?.id || undefined;
      const callApi = process.env.AGENT_CALL_API_URL;
      const payload = buildCallPayload(contact, campaign, workflowId);

      const isCallback = contact.status === 'CALLBACK_SCHEDULED';
      if (isCallback) {
        payload.is_callback = true;
      }

      const jobId = `camp_${campaign.id}_contact_${contact.id}_disp_${Date.now()}`;
      await callQueue.add('trigger-call', {
        contact_id: contact.id,
        contact_number: String(contact.number),
        campaign_id: campaign.id,
        org_id: contact.org_id || campaign.org_id,
        campaign_agent_id: campaign?.agent_id || null,
        apiKey,
        callApi,
        payload,
        workflowId,
        is_callback: isCallback
      }, { jobId });

      // Apply pacing between call dispatches
      if (DISPATCH_PACING_MS > 0) {
        await sleep(DISPATCH_PACING_MS);
      }
    }

  } catch (err) {
    console.error('[Queue Manager Error] Dispatch cycle error:', err);
  } finally {
    isDispatching = false;
    if (dispatchPending) {
      dispatchPending = false;
      setImmediate(runDispatchCycle);
    }
  }
}

function notifyDispatcher() {
  setImmediate(runDispatchCycle);
}

function startDispatcherWorker(intervalMs = 3000) {
  if (backgroundTicker) return;
  console.log(`[Queue Manager] Starting Priority Dispatch Engine (Max Concurrent: ${MAX_CONCURRENT_CALLS}, Pacing: ${DISPATCH_PACING_MS}ms, Ticker: ${intervalMs}ms)`);
  notifyDispatcher();
  backgroundTicker = setInterval(notifyDispatcher, intervalMs);
}

module.exports = {
  notifyDispatcher,
  startDispatcherWorker,
  buildCallPayload,
  getActiveCallsCount
};

