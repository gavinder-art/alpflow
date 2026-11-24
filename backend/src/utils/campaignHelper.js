const prisma = require('../config/prisma');
const { CAMPAIGN_STATUS, CALL_STATUS } = require('../config/constants');
const { triggerCampaignSummaryEmail } = require('../services/emailSummary.service');
const { triggerCampaignSummaryWhatsApp } = require('../services/whatsappNotification.service');
const { adjustToCallingWindow } = require('./callingWindow');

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

/**
 * Atomic campaign completion checker.
 * Evaluates whether any actionable contacts remain for a RUNNING non-API campaign.
 * If zero actionable contacts remain, atomically marks status as COMPLETED and triggers summary notifications.
 */
async function checkAndUpdateCampaignStatus(campaign_id) {
  if (!campaign_id) return;
  try {
    const campaign = await prisma.campaign.findUnique({
      where: { id: campaign_id },
      select: { id: true, is_api: true, status: true }
    });

    if (!campaign || campaign.is_api) return;
    if (campaign.status !== CAMPAIGN_STATUS.RUNNING) return;

    const totalContacts = await prisma.contact.count({
      where: {
        campaign_id,
        is_deleted: false
      }
    });

    if (totalContacts === 0) return;

    const now = new Date();
    const STUCK_THRESHOLD_MS = 24 * 60 * 60 * 1000; // 24 hours
    const stuckCutoff = new Date(now.getTime() - STUCK_THRESHOLD_MS);

    // Count actionable contacts:
    // A. Pending initial calls: is_deleted=false, is_called=false, attempts=0, status!='INITIATED', next_attempt_at IS NULL
    // B. Scheduled retries: is_deleted=false, is_called=false, next_attempt_at IS NOT NULL
    // C. Active in-flight calls: is_deleted=false, status='INITIATED', is_called=false, updated_date >= now - 15 minutes
    const actionableContactsCount = await prisma.contact.count({
      where: {
        campaign_id,
        is_deleted: false,
        OR: [
          {
            is_called: false,
            attempts: 0,
            status: { not: 'INITIATED' },
            next_attempt_at: null
          },
          {
            is_called: false,
            next_attempt_at: { not: null }
          },
          {
            is_called: false,
            status: 'CALLBACK_SCHEDULED'
          },
          {
            status: 'INITIATED',
            is_called: false,
            updated_date: { gte: stuckCutoff }
          },
          {
            workflowState: {
              OR: [
                { status: { in: ['IN_PROGRESS', 'RETRY_SCHEDULED', 'INITIATED'] } },
                { next_attempt_at: { not: null } }
              ]
            }
          }
        ]
      }
    });

    if (actionableContactsCount === 0) {
      // Atomic update to ensure only one thread triggers campaign completion & notifications
      const updateResult = await prisma.campaign.updateMany({
        where: {
          id: campaign_id,
          status: CAMPAIGN_STATUS.RUNNING
        },
        data: {
          status: CAMPAIGN_STATUS.COMPLETED
        }
      });

      if (updateResult.count > 0) {
        console.log(`[Campaign Helper] All contacts processed for campaign ${campaign_id}. Marked as COMPLETED.`);
        triggerCampaignSummaryEmail(campaign_id).catch(err => console.error('[Campaign Helper] Summary Email error:', err.message));
        triggerCampaignSummaryWhatsApp(campaign_id).catch(err => console.error('[Campaign Helper] Summary WhatsApp error:', err.message));
      }
    }
  } catch (error) {
    console.error(`[Campaign Helper] Error checking/updating campaign status for ${campaign_id}:`, error.message);
  }
}

/**
 * Safely recovers contacts stuck in INITIATED state > 15 minutes.
 * First checks latest CallHistory for a terminal status to sync contact without re-triggering calls.
 * If call is unconfirmed/lost, uses existing campaign retry configuration (retry_enabled, retry_max, retry_intervals).
 */
async function resolveStaleInitiatedContacts() {
  try {
    const now = new Date();
    const STUCK_THRESHOLD_MS = 24 * 60 * 60 * 1000; // 24 hours
    const stuckCutoff = new Date(now.getTime() - STUCK_THRESHOLD_MS);

    // Candidate stale INITIATED contacts
    const candidates = await prisma.contact.findMany({
      where: {
        is_deleted: false,
        status: 'INITIATED',
        is_called: false,
        next_attempt_at: null,
        updated_date: { lt: stuckCutoff },
        campaign: {
          status: CAMPAIGN_STATUS.RUNNING,
          is_deleted: false
        }
      },
      include: {
        campaign: true
      }
    });

    if (candidates.length === 0) return;

    console.log(`[Campaign Helper] Found ${candidates.length} candidate stale INITIATED contact(s).`);

    const affectedCampaignIds = new Set();

    for (const contact of candidates) {
      const campaign = contact.campaign;
      affectedCampaignIds.add(campaign.id);

      // STEP 1: Inspect latest CallHistory for this contact
      const latestHistory = await prisma.callHistory.findFirst({
        where: {
          contact_id: contact.id
        },
        select: {
          id: true,
          status: true
        },
        orderBy: {
          created_date: 'desc'
        }
      });

      const terminalStatuses = [
        CALL_STATUS.CONNECTED,
        CALL_STATUS.NOT_CONNECTED,
        CALL_STATUS.BUSY,
        CALL_STATUS.NO_ANSWER,
        CALL_STATUS.CANCELED,
        CALL_STATUS.FAILED_DND,
        CALL_STATUS.FAILED,
        'ANSWERED',
        'COMPLETED'
      ];

      const historyStatus = latestHistory?.status ? String(latestHistory.status).toUpperCase().replace(/[\s-]/g, '_') : null;
      const isHistoryTerminal = historyStatus && terminalStatuses.includes(historyStatus);

      if (latestHistory && isHistoryTerminal) {
        // STEP 2: CallHistory is already terminal. Sync contact state without duplicating calls/billing.
        const isCallConnected = (historyStatus === CALL_STATUS.CONNECTED || historyStatus === 'ANSWERED' || historyStatus === 'COMPLETED');

        if (isCallConnected) {
          const claimed = await prisma.contact.updateMany({
            where: {
              id: contact.id,
              status: 'INITIATED',
              is_called: false
            },
            data: {
              status: 'CONNECTED',
              is_called: true,
              next_attempt_at: null
            }
          });
          if (claimed.count > 0) {
            console.log(`[Campaign Helper] Synced contact ${contact.id} to CONNECTED based on existing CallHistory ${latestHistory.id}`);
          }
        } else {
          // Terminal non-connected history: apply existing retry logic
          if (campaign.retry_enabled && contact.attempts <= campaign.retry_max) {
            const intervalObj = Array.isArray(campaign.retry_intervals) ? campaign.retry_intervals[contact.attempts - 1] : null;
            const delaySeconds = getIntervalInSeconds(intervalObj);
            const nextAttempt = adjustToCallingWindow(new Date(Date.now() + (delaySeconds * 1000)));

            const claimed = await prisma.contact.updateMany({
              where: {
                id: contact.id,
                status: 'INITIATED',
                is_called: false
              },
              data: {
                next_attempt_at: nextAttempt,
                is_called: false
              }
            });
            if (claimed.count > 0) {
              console.log(`[Campaign Helper] Synced contact ${contact.id} retry schedule in ${delaySeconds}s based on existing CallHistory ${latestHistory.id}`);
            }
          } else {
            const claimed = await prisma.contact.updateMany({
              where: {
                id: contact.id,
                status: 'INITIATED',
                is_called: false
              },
              data: {
                status: 'NOT_CONNECTED',
                is_called: true,
                next_attempt_at: null
              }
            });
            if (claimed.count > 0) {
              console.log(`[Campaign Helper] Synced contact ${contact.id} to NOT_CONNECTED (retries exhausted) based on CallHistory ${latestHistory.id}`);
            }
          }
        }
      } else {
        // STEP 3: Unconfirmed/stale call history (> 15 minutes).
        // Atomically claim contact to prevent double-processing across workers
        const claimed = await prisma.contact.updateMany({
          where: {
            id: contact.id,
            status: 'INITIATED',
            is_called: false,
            next_attempt_at: null
          },
          data: {
            updated_date: new Date()
          }
        });

        if (claimed.count === 0) continue; // Already claimed by another worker

        if (latestHistory && latestHistory.status === 'INITIATED') {
          await prisma.callHistory.update({
            where: { id: latestHistory.id },
            data: {
              status: CALL_STATUS.FAILED,
              extracted_entities: {
                ...(typeof latestHistory.extracted_entities === 'object' && latestHistory.extracted_entities ? latestHistory.extracted_entities : {}),
                voice_call_summary_default: 'Call unconfirmed / Webhook timeout after 15 minutes'
              }
            }
          }).catch(err => console.error(`[Campaign Helper] Error updating CallHistory ${latestHistory.id}:`, err.message));
        }

        // Apply EXISTING campaign retry rules
        if (campaign.retry_enabled && contact.attempts <= campaign.retry_max) {
          const intervalObj = Array.isArray(campaign.retry_intervals) ? campaign.retry_intervals[contact.attempts - 1] : null;
          const delaySeconds = getIntervalInSeconds(intervalObj);
          const nextAttempt = adjustToCallingWindow(new Date(Date.now() + (delaySeconds * 1000)));

          await prisma.contact.update({
            where: { id: contact.id },
            data: {
              next_attempt_at: nextAttempt,
              is_called: false
            }
          });
          console.log(`[Campaign Helper] Stale INITIATED contact ${contact.id} scheduled for retry in ${delaySeconds}s (Retry ${contact.attempts}/${campaign.retry_max}).`);
        } else {
          await prisma.$transaction([
            prisma.contact.update({
              where: { id: contact.id },
              data: {
                status: 'NOT_CONNECTED',
                is_called: true,
                next_attempt_at: null
              }
            }),
            prisma.campaign.update({
              where: { id: campaign.id },
              data: {
                calls_not_connected: { increment: 1 }
              }
            })
          ]);
          console.log(`[Campaign Helper] Stale INITIATED contact ${contact.id} retries exhausted. Marked as NOT_CONNECTED.`);
        }
      }
    }

    for (const campaignId of affectedCampaignIds) {
      await checkAndUpdateCampaignStatus(campaignId);
    }
  } catch (error) {
    console.error('[Campaign Helper] Error resolving stale INITIATED contacts:', error.message);
  }
}

/**
 * Watchdog: Recovers stranded ContactWorkflowState records.
 * Detects contacts whose workflow state is IN_PROGRESS / RETRY_SCHEDULED / INITIATED,
 * with next_attempt_at: null, updated_at > 5 minutes ago,
 * and no active CallHistory record in INITIATED status created within the last 10 minutes.
 */
async function resolveStaleWorkflowStates() {
  try {
    const now = new Date();
    const STUCK_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
    const stuckCutoff = new Date(now.getTime() - STUCK_THRESHOLD_MS);
    const inFlightThreshold = new Date(now.getTime() - 10 * 60 * 1000);

    const strandedStates = await prisma.contactWorkflowState.findMany({
      where: {
        status: { in: ['IN_PROGRESS', 'RETRY_SCHEDULED', 'INITIATED'] },
        next_attempt_at: null,
        updated_at: { lt: stuckCutoff },
        campaign: {
          status: CAMPAIGN_STATUS.RUNNING,
          is_deleted: false,
          workflow_enabled: true
        }
      },
      include: {
        contact: true,
        campaign: {
          include: {
            workflow: true
          }
        }
      },
      take: 50
    });

    if (strandedStates.length === 0) return;

    console.log(`[Campaign Helper] Watchdog: Found ${strandedStates.length} stranded workflow state(s).`);

    const { triggerWorkflowStepCall } = require('../services/workflowEngine.service');

    for (const wfState of strandedStates) {
      // Check if there is an active in-flight call for this contact in CallHistory
      const activeCall = await prisma.callHistory.findFirst({
        where: {
          contact_id: wfState.contact_id,
          status: 'INITIATED',
          created_date: { gte: inFlightThreshold }
        },
        select: {
          id: true
        }
      });

      if (activeCall) {
        // Call is actively in-flight, do not interfere
        continue;
      }

      // Claim the workflow state atomically by bumping updated_at
      const claimResult = await prisma.contactWorkflowState.updateMany({
        where: {
          id: wfState.id,
          next_attempt_at: null,
          updated_at: wfState.updated_at
        },
        data: {
          updated_at: now
        }
      });

      if (claimResult.count === 0) continue; // Already processed

      console.log(`[Campaign Helper] Watchdog: Recovering stranded workflow state ${wfState.id} for contact ${wfState.contact_id} (Current Step: ${wfState.current_step_id})`);

      // Re-trigger the current step if agent is defined
      if (wfState.current_agent_id) {
        await triggerWorkflowStepCall(wfState.contact, wfState.campaign, wfState.current_agent_id, wfState);
      } else {
        // No current agent, mark as failed so campaign does not hang
        await prisma.contactWorkflowState.update({
          where: { id: wfState.id },
          data: {
            status: 'FAILED',
            final_outcome: 'Watchdog: Stranded workflow state with no current agent'
          }
        });
      }
    }
  } catch (error) {
    console.error('[Campaign Helper] Watchdog error resolving stale workflow states:', error.message);
  }
}

module.exports = {
  checkAndUpdateCampaignStatus,
  resolveStaleInitiatedContacts,
  resolveStaleWorkflowStates
};
