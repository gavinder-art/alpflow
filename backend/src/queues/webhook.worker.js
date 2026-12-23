
const { Worker } = require('./_queue');
const prisma = require('../config/prisma');
const { CALL_STATUS, CAMPAIGN_STATUS } = require('../config/constants');
const { triggerCampaignSummaryEmail } = require('../services/emailSummary.service');
const { triggerCampaignSummaryWhatsApp } = require('../services/whatsappNotification.service');
const { checkAndUpdateCampaignStatus } = require('../utils/campaignHelper');
const { parseISTDate } = require('../utils/dateHelper');
const { adjustToCallingWindow } = require('../utils/callingWindow');

async function deductCallCredits(userId, durationInSeconds, callId, options = {}) {
  if (!userId || durationInSeconds <= 0) return;
  try {
    await prisma.$transaction(async (tx) => {
      // 1. Idempotency Check: check if deduction transaction already exists for this callId
      const existingTx = await tx.walletTransaction.findFirst({
        where: {
          referenceId: callId,
          type: 'DEDUCTION'
        }
      });
      if (existingTx) {
        console.log(`[Wallet] Call ${callId} already billed. Skipping duplicate deduction.`);
        return;
      }

      // 2. Retrieve user
      const user = await tx.user.findUnique({
        where: { id: userId }
      });
      if (!user) return;

      // Find ORG Admin (the actual wallet owner)
      let walletOwner = user;
      if (user.org_id) {
        const orgAdmin = await tx.user.findFirst({
          where: {
            org_id: user.org_id,
            role: 'ADMIN',
            is_deleted: false
          },
          orderBy: {
            created_date: 'asc'
          }
        });
        if (orgAdmin) {
          walletOwner = orgAdmin;
        }
      }

      // 3. Resolve effective ratePerMinute & deduct from Org wallet if applicable
      let rate = 0;
      let orgObj = null;
      if (user.org_id) {
        orgObj = await tx.org.findUnique({
          where: { id: user.org_id }
        });
        if (orgObj) {
          rate = orgObj.ratePerMinute || 0;
        }
      }

      const chargedMinutes = Math.ceil(durationInSeconds / 60);
      const deductionAmount = chargedMinutes * rate;
      if (deductionAmount <= 0) return;

      if (orgObj) {
        // 4. Update ORG's walletBalance
        const updatedOrg = await tx.org.update({
          where: { id: orgObj.id },
          data: {
            walletBalance: { decrement: deductionAmount }
          }
        });

        // 5. Create WalletTransaction under Admin userId
        const isTest = options.isTestCall === true;
        const remarksPrefix = isTest ? 'Test Call' : 'Dealer';
        await tx.walletTransaction.create({
          data: {
            userId: walletOwner.id,
            amount: -deductionAmount,
            type: 'DEDUCTION',
            walletAmountBefore: orgObj.walletBalance,
            walletAmountAfter: updatedOrg.walletBalance,
            remarks: `${remarksPrefix}: ${user.name || user.email}`,
            referenceId: callId,
            createdBy: 'SYSTEM'
          }
        });

        console.log(`[Wallet] Successfully deducted ₹${deductionAmount.toFixed(4)} from ORG ${orgObj.name} wallet balance (${remarksPrefix}, Call ID: ${callId})`);

        // 6. Auto-pause all active/running campaigns if wallet balance is exhausted (<= 0)
        if (updatedOrg.walletBalance <= 0) {
          const paused = await tx.campaign.updateMany({
            where: {
              user: { org_id: orgObj.id },
              status: { in: ['RUNNING', 'ACTIVE'] }
            },
            data: { status: 'PAUSED' }
          });
          if (paused.count > 0) {
            console.warn(`[Wallet] Auto-paused ${paused.count} campaign(s) for ORG ${orgObj.name} (walletBalance: ${updatedOrg.walletBalance})`);
          }
        }
      }
    });
  } catch (err) {
    console.error(`[Wallet Error] Failed to deduct call credits for call ${callId}:`, err.message);
  }
}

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



async function processWebhookJob(jobData, jobId = null) {
  // Extract actual webhook payload from queue job wrapper if present ({ id, name, data })
  const rawPayload = (jobData && typeof jobData === 'object' && jobData.data && (jobData.name || jobData.id))
    ? jobData.data
    : jobData;

  let data = rawPayload;
  let currentJobId = jobId || (jobData && jobData.id ? jobData.id : null);

  let rawJsonPretty;
  try {
    rawJsonPretty = JSON.stringify(rawPayload, null, 2);
  } catch {
    rawJsonPretty = String(rawPayload);
  }

  console.log(`\n==================== [WEBHOOK WORKER: PROCESSING JOB] ====================`);
  console.log(`Job ID: ${currentJobId || 'N/A'}`);
  console.log(`-------------------- EXACT RAW WEBHOOK JSON --------------------`);
  console.log(rawJsonPretty);
  console.log(`----------------------------------------------------------------`);

  // Normalize Vistara AI webhook payload
  const isVistara = Boolean(
    rawPayload?.event?.startsWith('call.') || 
    rawPayload?.callId || 
    rawPayload?.data?.callId || 
    jobData?.event?.startsWith('call.')
  );

  if (isVistara) {
    const eventName = String(rawPayload.event || jobData?.event || '').toLowerCase();
    // In Vistara AI, call details (status, duration, transcript, summary, answers) reside inside rawPayload.data
    const callDetails = (rawPayload.data && typeof rawPayload.data === 'object') ? rawPayload.data : rawPayload;
    const vMeta = callDetails.metadata || rawPayload.metadata || {};
    const statusRaw = String(callDetails.status || rawPayload.status || '').toLowerCase();

    let normalizedCallStatus = 'FAILED';
    if (eventName === 'call.completed' || statusRaw === 'completed') {
      normalizedCallStatus = 'ANSWERED';
    } else if (statusRaw === 'busy') {
      normalizedCallStatus = 'BUSY';
    } else if (statusRaw === 'no-answer' || statusRaw === 'no_answer') {
      normalizedCallStatus = 'NO_ANSWER';
    } else if (statusRaw === 'cancelled' || statusRaw === 'canceled') {
      normalizedCallStatus = 'CANCELLED';
    }

    const resolvedCallId = rawPayload.callId || callDetails.callId || callDetails.call_id || rawPayload.call_id || vMeta.app_call_id;
    const resolvedAppCallId = vMeta.app_call_id || rawPayload.app_call_id || callDetails.app_call_id || resolvedCallId;

    let transcriptStr = null;
    if (Array.isArray(callDetails.transcript)) {
      transcriptStr = callDetails.transcript.map(t => `${t.role === 'agent' ? 'Priya' : (callDetails.customerName || callDetails.name || 'Customer')}: ${t.content}`).join('\n');
    } else if (typeof callDetails.transcript === 'string') {
      transcriptStr = callDetails.transcript;
    }

    let durationVal = callDetails.duration !== undefined ? Number(callDetails.duration) : (rawPayload.duration !== undefined ? Number(rawPayload.duration) : 0);

    // Only query authoritative status via GET /api/v1/calls/:callId if webhook reports generic FAILED
    // (to recover cases where call completed but initial webhook event was failed).
    // Do NOT query for BUSY or NO_ANSWER, because Vistara's REST API collapses non-connected calls into generic "failed".
    if (resolvedCallId && normalizedCallStatus === 'FAILED') {
      try {
        const vistaraService = require('../services/ai.service');
        const authoritative = await vistaraService.getCall(resolvedCallId);
        if (authoritative && authoritative.success) {
          const authData = authoritative.data || authoritative;
          const authEvent = String(authoritative.event || '').toLowerCase();
          const authStatus = String(authData.status || '').toLowerCase();
          console.log(`[Webhook Worker] Verified GET /api/v1/calls/${resolvedCallId} -> Event: ${authoritative.event}, Status: ${authData.status}, Duration: ${authData.duration}`);

          if (authEvent === 'call.completed' || authStatus === 'completed') {
            normalizedCallStatus = 'ANSWERED';
            callDetails.status = 'completed';
          }
          if (authData.duration && Number(authData.duration) > 0) {
            durationVal = Number(authData.duration);
            callDetails.duration = durationVal;
          }
          if (authData.transcript) {
            transcriptStr = Array.isArray(authData.transcript)
              ? authData.transcript.map(t => `${t.role === 'agent' ? 'Priya' : (authData.customerName || authData.name || 'Customer')}: ${t.content}`).join('\n')
              : authData.transcript;
          }
          if (authData.summary && (!authData.summary.toLowerCase().includes('status: failed') || !callDetails.summary)) {
            callDetails.summary = authData.summary;
          }
          if (authData.answers && Object.keys(authData.answers).length > 0) {
            callDetails.answers = authData.answers;
          }
          if (authData.recordingUrl || authData.recording_url) {
            callDetails.recordingUrl = authData.recordingUrl || authData.recording_url;
          }
        }
      } catch (authErr) {
        console.warn(`[Webhook Worker] Authoritative call check for ${resolvedCallId} skipped:`, authErr.message);
      }
    }

    data = {
      event_type: 'CC_VOICE_CALL_COMPLETE',
      call_id: resolvedCallId,
      call_status: normalizedCallStatus,
      call_duration: durationVal,
      recording_url: callDetails.recordingUrl || callDetails.recording_url || rawPayload.recordingUrl || null,
      voice_call_summary_default: callDetails.summary || rawPayload.summary || null,
      transcript: transcriptStr,
      customer_mobile: callDetails.phone || vMeta.customer_mobile || vMeta.mobile_number || rawPayload.phone,
      customer_name: callDetails.customerName || callDetails.name || vMeta.customer_name || rawPayload.customerName,
      campaign_id: vMeta.campaign_id || null,
      contact_id: vMeta.contact_id || null,
      org_id: vMeta.org_id || null,
      app_call_id: resolvedAppCallId,
      meaningful_conversation: callDetails.meaningfulConversation !== undefined 
        ? Boolean(callDetails.meaningfulConversation)
        : (callDetails.sentiment?.toLowerCase() === 'positive' || (callDetails.answers && Object.keys(callDetails.answers).length > 0) || durationVal > 25),
      answers: callDetails.answers || {},
      sentiment: callDetails.sentiment || null,
      ...(callDetails.answers || {})
    };

    console.log(`[Webhook Worker] Vistara AI Event: ${eventName || 'N/A'} | Call ID: ${data.call_id} | Status: ${data.call_status}`);
    console.log(`-------------------- MAPPED / NORMALIZED JSON --------------------`);
    try {
      console.log(JSON.stringify(data, null, 2));
    } catch {
      console.log(data);
    }
    console.log(`==========================================================================\n`);
  } else if (rawPayload && typeof rawPayload === 'object' && rawPayload.data && (rawPayload.id || rawPayload.name)) {
    data = rawPayload.data;
    if (rawPayload.id) currentJobId = jobId || rawPayload.id;
    console.log(`[Webhook Worker] Generic Telephony Event | Call ID: ${data?.call_id || 'N/A'}`);
    console.log(`-------------------- MAPPED / NORMALIZED JSON --------------------`);
    try {
      console.log(JSON.stringify(data, null, 2));
    } catch {
      console.log(data);
    }
    console.log(`==========================================================================\n`);
  } else {
    console.log(`[Webhook Worker] Direct Payload without normalization.`);
    console.log(`==========================================================================\n`);
  }

  const callId = data?.call_id || data?.app_call_id;

  // Robust orgId resolution if missing in payload
  let orgIdResolved = data?.org_id;
  if (!orgIdResolved && data) {
    if (callId) {
      const existingCall = await prisma.callHistory.findFirst({
        where: {
          OR: [
            { call_id: callId },
            ...(data?.app_call_id ? [{ call_id: data.app_call_id }] : [])
          ]
        },
        select: {
          org_id: true
        },
        orderBy: { created_date: 'desc' }
      });
      if (existingCall) {
        orgIdResolved = existingCall.org_id;
      }
    }
    const tenantId = data.tenant_id || data.userId;
    if (!orgIdResolved && tenantId) {
      const userObj = await prisma.user.findFirst({
        where: {
          OR: [
            { email: tenantId },
            { id: tenantId }
          ]
        }
      });
      if (userObj) {
        orgIdResolved = userObj.org_id;
      }
    }
    if (orgIdResolved) {
      data.org_id = orgIdResolved;
    }
  }

  let parsedSlot = null;
  let parsedVk = null;
  let parsedCallback = null;
  let appointmentBooked = null;
  let isScheduledCallback = false;
  let nextCallbackAttempt = null;

  try {
    // Resolve exact campaign ID dynamically from payload, CallHistory, contact, or agent workflow
    let resolvedCampaignId = data?.campaign_id || data?.campaignId || null;

    let existing = null;
    // 1. Try callId or app_call_id matching (ordered by latest created_date)
    if (callId) {
      existing = await prisma.callHistory.findFirst({
        where: {
          OR: [
            { call_id: callId },
            ...(data?.app_call_id ? [{ call_id: data.app_call_id }] : [])
          ]
        },
        select: {
          id: true,
          call_id: true,
          campaign_id: true,
          org_id: true,
          status: true,
          duration: true,
          contact_id: true,
          agent_id: true,
          extracted_entities: true
        },
        orderBy: { created_date: 'desc' }
      });
    }
    if (existing && !resolvedCampaignId) {
      resolvedCampaignId = existing.campaign_id;
    }

    const contactNumber = String(data?.customer_mobile || data?.phone_number || '').replace(/\D/g, '').slice(-10);

    if (!existing && contactNumber) {
      // Robust Fallback: check if we have a recently initiated call history for this phone number
      existing = await prisma.callHistory.findFirst({
        where: {
          ...(data?.org_id ? { org_id: data.org_id } : {}),
          contact_number: contactNumber,
          status: CALL_STATUS.INITIATED
        },
        select: {
          id: true,
          call_id: true,
          campaign_id: true,
          org_id: true,
          status: true,
          duration: true,
          contact_id: true,
          agent_id: true,
          extracted_entities: true
        },
        orderBy: { created_date: 'desc' }
      });

      if (existing) {
        console.log(`[Webhook Worker] Matching fallback: updating call_id for existing record from ${existing.call_id} to ${callId}`);
        existing = await prisma.callHistory.update({
          where: { id: existing.id },
          data: { call_id: callId }
        });
        if (!resolvedCampaignId) {
          resolvedCampaignId = existing.campaign_id;
        }
        if (existing.org_id && !data.org_id) {
          data.org_id = existing.org_id;
        }
      }
    }

    if (!resolvedCampaignId && contactNumber) {
      const contactMatch = await prisma.contact.findFirst({
        where: {
          ...(data?.org_id ? { org_id: data.org_id } : {}),
          number: contactNumber,
          is_deleted: false
        },
        orderBy: { created_date: 'desc' }
      });
      if (contactMatch) {
        resolvedCampaignId = contactMatch.campaign_id;
      }
    }

    const workflowIdInPayload = data?.workflow_id || data?.workflowId;
    if (!resolvedCampaignId && workflowIdInPayload && data?.org_id) {
      const campaignByWorkflow = await prisma.campaign.findFirst({
        where: {
          org_id: data.org_id,
          is_deleted: false,
          agent: {
            id: workflowIdInPayload
          }
        }
      });
      if (campaignByWorkflow) {
        resolvedCampaignId = campaignByWorkflow.id;
      }
    }

    if (!resolvedCampaignId && data?.org_id) {
      const defaultApiCampaign = await prisma.campaign.findFirst({
        where: {
          org_id: data.org_id,
          is_api: true,
          is_deleted: false
        }
      });
      if (defaultApiCampaign) {
        resolvedCampaignId = defaultApiCampaign.id;
      }
    }

    if (data?.event_type === "CC_VOICE_CALL_INITIATED") {
      let orgId = data.org_id;

      if (existing) {
        console.log(`[Webhook Worker] CallHistory already exists for call_id ${callId} under campaign ${existing.campaign_id}. Proceeding to forward.`);
      } else {
        if (!orgId && resolvedCampaignId) {
          const targetCamp = await prisma.campaign.findUnique({ where: { id: resolvedCampaignId } });
          if (targetCamp) orgId = targetCamp.org_id;
        }

        if (!resolvedCampaignId) {
          console.error('[Webhook Worker] Campaign ID could not be resolved for CC_VOICE_CALL_INITIATED event payload.');
        } else {
          const targetCampaign = await prisma.campaign.findUnique({
            where: { id: resolvedCampaignId }
          });

          if (!targetCampaign) {
            console.error(`[Webhook Worker] Resolved campaign ${resolvedCampaignId} not found in database.`);
          } else {
            const contactName = data.customer_name || 'Customer';

            let contact = await prisma.contact.findFirst({
              where: {
                campaign_id: targetCampaign.id,
                number: contactNumber,
                is_deleted: false
              }
            });

            let isNewContact = false;
            if (!contact) {
              const additionalContext = {};
              const fieldsToExtract = ['vehicle_number', 'service_due_date', 'city', 'dealership_name', 'vehicle_model', 'service_type'];
              fieldsToExtract.forEach(field => {
                if (data[field] !== undefined && data[field] !== null && data[field] !== '') {
                  additionalContext[field] = data[field];
                }
              });

              contact = await prisma.contact.create({
                data: {
                  org_id: orgId || targetCampaign.org_id,
                  campaign_id: targetCampaign.id,
                  name: contactName,
                  number: contactNumber,
                  additional_context: additionalContext,
                  is_called: true
                }
              });
              isNewContact = true;
            } else {
              contact = await prisma.contact.update({
                where: { id: contact.id },
                data: { is_called: true }
              });
            }

            await prisma.campaign.update({
              where: { id: targetCampaign.id },
              data: {
                calls_made: { increment: 1 },
                ...(isNewContact ? { total_contacts: { increment: 1 } } : {})
              }
            });

            existing = await prisma.callHistory.create({
              data: {
                org_id: orgId || targetCampaign.org_id,
                call_id: callId,
                campaign_id: targetCampaign.id,
                agent_id: targetCampaign.agent_id,
                contact_number: contactNumber,
                contact_id: contact.id,
                status: CALL_STATUS.INITIATED,
                created_date: new Date()
              }
            });

            console.log(`[Webhook Worker] Successfully created CallHistory & Contact for CC_VOICE_CALL_INITIATED for call_id ${callId} (Campaign: ${targetCampaign.id})`);
          }
        }
      }
    }

    let dbFields = {}

    if (data?.event_type === "CC_VOICE_CALL_COMPLETE") {
      const rawStatus = data.call_status;
      let targetStatus = CALL_STATUS.FAILED;
      if (rawStatus) {
        const statusUpper = rawStatus.toUpperCase().replace(/[\s-]/g, '_');
        if (statusUpper === 'ANSWERED' || statusUpper === 'COMPLETED') {
          targetStatus = CALL_STATUS.CONNECTED;
        } else if (statusUpper === 'BUSY') {
          targetStatus = CALL_STATUS.BUSY;
        } else if (statusUpper === 'NO_ANSWER') {
          targetStatus = CALL_STATUS.NO_ANSWER;
        } else if (statusUpper === 'CANCELED' || statusUpper === 'CANCELLED') {
          targetStatus = CALL_STATUS.CANCELED;
        } else if (statusUpper === 'FAILED_DND' || statusUpper === 'DND') {
          targetStatus = CALL_STATUS.FAILED_DND;
        } else if (statusUpper === 'FAILED') {
          targetStatus = CALL_STATUS.FAILED;
        } else {
          targetStatus = statusUpper;
        }
      }

      const rawDuration = data.call_duration !== undefined ? data.call_duration : (data.duration_seconds !== undefined ? data.duration_seconds : (data.duration !== undefined ? data.duration : 0));
      const duration = rawDuration !== undefined ? Math.round(Number(rawDuration)) : 0;

      const parseSafeDate = (val) => {
        return parseISTDate(val);
      };

      const rawSlot = data.service_slot_booked_at;
      if (rawSlot && typeof rawSlot === 'string' && !rawSlot.toLowerCase().includes('not booked')) {
        parsedSlot = parseSafeDate(rawSlot);
      } else if (rawSlot instanceof Date) {
        parsedSlot = rawSlot;
      }

      const rawVk = data.vehicle_kilometers_travelled !== undefined ? data.vehicle_kilometers_travelled : data.vehicle_kilometers;
      if (rawVk !== null && rawVk !== undefined) {
        if (typeof rawVk === 'string' && rawVk.toLowerCase().includes('not mentioned')) {
          parsedVk = 0;
        } else {
          const num = Number(rawVk);
          parsedVk = isNaN(num) ? 0 : num;
        }
      }

      const rawCallback = data['callback_date_&_time'] || data.callback_date_time || data.callback_date || data.callback_datetime || data.callback_time || data['Callback Date Time'] || data['callback date time'];
      if (rawCallback && typeof rawCallback === 'string' && !rawCallback.toUpperCase().includes('TIME_NOT_SPECIFIED') && !rawCallback.toLowerCase().includes('not specified') && rawCallback !== '') {
        parsedCallback = parseSafeDate(rawCallback);
      } else if (rawCallback instanceof Date) {
        parsedCallback = rawCallback;
      }

      const MAX_CALLBACK_HOURS = 48;
      isScheduledCallback = false;
      nextCallbackAttempt = null;

      const isTestCall = existing?.extracted_entities?.is_test_call === true || data?.metadata?.is_test_call === true || data?.is_test_call === true || (!existing?.contact_id && !resolvedCampaignId && !data?.contact_id);

      if (!isTestCall && targetStatus === CALL_STATUS.CONNECTED && parsedCallback && parsedCallback instanceof Date && !isNaN(parsedCallback.getTime())) {
        const now = new Date();
        const diffMs = parsedCallback.getTime() - now.getTime();
        const diffHours = diffMs / (1000 * 60 * 60);

        if (diffMs > 60 * 1000 && diffHours <= MAX_CALLBACK_HOURS) {
          isScheduledCallback = true;
          nextCallbackAttempt = adjustToCallingWindow(parsedCallback);
          // Keep targetStatus as CONNECTED for CallHistory because the call was answered/connected.
          // The callback scheduling is recorded on Contact and in CallHistory.extracted_entities.
          targetStatus = CALL_STATUS.CONNECTED;
          console.log(`[Webhook Worker] Call ${callId} requested callback at ${parsedCallback.toISOString()} (within ${MAX_CALLBACK_HOURS}h). Adjusted calling time: ${nextCallbackAttempt.toISOString()}. Keeping CallHistory status as CONNECTED, contact will be scheduled for callback.`);
        } else if (diffHours > MAX_CALLBACK_HOURS) {
          console.log(`[Webhook Worker] Call ${callId} callback date ${parsedCallback.toISOString()} exceeds ${MAX_CALLBACK_HOURS}h limit (${diffHours.toFixed(1)}h). Saved in context without auto-scheduling.`);
        } else {
          console.log(`[Webhook Worker] Call ${callId} callback date ${parsedCallback.toISOString()} is in the past or immediately due. Skipping auto-scheduling.`);
        }
      } else if (isTestCall && parsedCallback) {
        console.log(`[Webhook Worker] Call ${callId} is a test call with callback date ${parsedCallback instanceof Date ? parsedCallback.toISOString() : parsedCallback}. Keeping status as CONNECTED.`);
      }

      const apptStatus = data.appointment_status;
      appointmentBooked = data.appointment_booked !== undefined ? data.appointment_booked : null;
      if (apptStatus && typeof apptStatus === 'string') {
        if (apptStatus.toLowerCase() === 'yes') {
          appointmentBooked = true;
        } else if (apptStatus.toLowerCase() === 'no') {
          appointmentBooked = false;
        }
      }

      let parsedMeaningful = null;
      if (data.meaningful_conversation !== undefined && data.meaningful_conversation !== null) {
        parsedMeaningful = (data.meaningful_conversation === 'true' || data.meaningful_conversation === true) ? true : ((data.meaningful_conversation === 'false' || data.meaningful_conversation === false) ? false : null);
      }
      const coreKeys = [
        'event_id', 'event_type', 'call_id', 'call_status', 'call_duration',
        'phone_number', 'started_at', 'ended_at', 'recording_url', 'transcript',
        'org_id', 'duration_seconds', 'duration', 'recording_file',
        'start_date_time', 'end_date_time', 'disconnected_by', 'call_end_reason',
        'voice_call_summary_default', 'meaningful_conversation', 'conversation_tone',
        'customer_name', 'customer_mobile', 'contact_id', 'app_call_id',
        'campaign_id', 'campaignId', 'tenant_id', 'user_turns', 'last_synced_at',
        'last_sync_at', 'userId', 'user_id', 'workflow_id', 'workflowId',
        'agent_id', 'agentId', 'provider_call_id', 'is_test_call', 'is_direct_call',
        'answers'
      ];

      const extractedEntities = {};
      for (const [key, value] of Object.entries(data)) {
        if (!coreKeys.includes(key)) {
          extractedEntities[key] = value;
        }
      }

      if (isScheduledCallback && nextCallbackAttempt) {
        extractedEntities.is_callback_scheduled = true;
        extractedEntities['Callback Date Time'] = nextCallbackAttempt.toISOString();
        extractedEntities.callback_date = nextCallbackAttempt.toISOString();
      }

      dbFields = {
        status: targetStatus,
        duration: duration,
        voice_call_summary_default: data.voice_call_summary_default || null,
        meaningful_conversation: parsedMeaningful,
        conversation_tone: data.conversation_tone || null,
        transcript: (data.transcript && typeof data.transcript !== 'string') ? JSON.stringify(data.transcript) : (data.transcript || null),
        recording_url: data.recording_url || data.recording_file || null,
        extracted_entities: extractedEntities
      };
    } else if (data?.event_type === "CC_VOICE_CALL_UPDATED") {
      dbFields = {
        recording_url: data.recording_url || null,
      }
    } else {
      console.log(`[Webhook Worker] Unknown event type: ${data?.event_type}`);
      return
    }

    if (!existing && callId) {
      existing = await prisma.callHistory.findFirst({
        where: {
          OR: [
            { call_id: callId },
            ...(data.app_call_id ? [{ call_id: data.app_call_id }] : [])
          ]
        },
        select: {
          id: true,
          call_id: true,
          campaign_id: true,
          org_id: true,
          status: true,
          duration: true,
          contact_id: true,
          agent_id: true,
          extracted_entities: true
        },
        orderBy: { created_date: 'desc' }
      });
    }

    const contactNumberForFallback = String(data.customer_mobile || data.phone_number || '').replace(/\D/g, '').slice(-10);

    if (!existing && contactNumberForFallback) {
      // Robust Fallback: check if we have a recently initiated call history for this phone number
      existing = await prisma.callHistory.findFirst({
        where: {
          ...(data.org_id ? { org_id: data.org_id } : {}),
          contact_number: contactNumberForFallback,
          status: CALL_STATUS.INITIATED
        },
        select: {
          id: true,
          call_id: true,
          campaign_id: true,
          org_id: true,
          status: true,
          duration: true,
          contact_id: true,
          agent_id: true,
          extracted_entities: true
        },
        orderBy: { created_date: 'desc' }
      });

      if (existing) {
        console.log(`[Webhook Worker] Matching fallback in COMPLETE: updating call_id for existing record from ${existing.call_id} to ${callId}`);
        existing = await prisma.callHistory.update({
          where: { id: existing.id },
          data: { call_id: callId }
        });
        if (existing.org_id && !data.org_id) {
          data.org_id = existing.org_id;
        }
      }
    }

    let isNewlyCreated = false;
    if (!existing && callId) {
      // Create new CallHistory record if none existed previously (e.g., test calls from Vistara AI console or direct API)
      let defaultAgentId = data.workflow_id || data.agent_id || null;
      if (!defaultAgentId) {
        const anyAgent = await prisma.callAgent.findFirst({ where: { is_deleted: false } });
        if (anyAgent) defaultAgentId = anyAgent.id;
      }
      let defaultOrgId = data.org_id || null;
      if (!defaultOrgId && defaultAgentId) {
        const ag = await prisma.callAgent.findUnique({ where: { id: defaultAgentId } });
        if (ag) defaultOrgId = ag.org_id;
      }
      try {
        existing = await prisma.callHistory.create({
          data: {
            org_id: defaultOrgId,
            call_id: callId || data.call_id,
            campaign_id: resolvedCampaignId || null,
            agent_id: defaultAgentId,
            contact_number: data.customer_mobile || null,
            contact_id: data.contact_id || null,
            status: dbFields.status || CALL_STATUS.CONNECTED,
            duration: dbFields.duration || 0,
            voice_call_summary_default: dbFields.voice_call_summary_default,
            transcript: dbFields.transcript,
            recording_url: dbFields.recording_url,
            meaningful_conversation: dbFields.meaningful_conversation,
            conversation_tone: dbFields.conversation_tone,
            extracted_entities: {
              ...(dbFields.extracted_entities || {}),
              is_direct_call: true
            }
          }
        });
        isNewlyCreated = true;
        console.log(`[Webhook Worker] Created new CallHistory record ${existing.id} for external/direct call ${callId} with status ${dbFields.status || 'CONNECTED'}`);
      } catch (insertErr) {
        console.error(`[Webhook Worker] Failed creating CallHistory for ${callId}:`, insertErr.message);
      }
    }

    if (existing && !isNewlyCreated) {
      console.log(`[Webhook Worker] Updating existing CallHistory record: ${existing.id} (Call ID: ${callId})`);
      const updateFields = {};
      for (const [key, value] of Object.entries(dbFields)) {
        if (value !== undefined && value !== null) {
          updateFields[key] = value;
        }
      }
      if (existing.extracted_entities?.is_test_call === true && updateFields.extracted_entities) {
        updateFields.extracted_entities = {
          ...updateFields.extracted_entities,
          is_test_call: true,
          user_id: existing.extracted_entities?.user_id || data?.metadata?.user_id || data?.user_id || null,
          user_email: existing.extracted_entities?.user_email || data?.metadata?.user_email || data?.user_email || null
        };
      }
      await prisma.callHistory.update({
        where: { id: existing.id },
        data: updateFields
      });

      const isTerminalStatus = (status) => ['CONNECTED', 'CALLBACK_SCHEDULED', 'NO_ANSWER', 'BUSY', 'FAILED', 'CANCELLED'].includes(status);
      const isCallConnected = (dbFields.status === CALL_STATUS.CONNECTED || dbFields.status === CALL_STATUS.CALLBACK_SCHEDULED);
      const wasAlreadyConnected = (existing.status === CALL_STATUS.CONNECTED || existing.status === CALL_STATUS.CALLBACK_SCHEDULED);
      const shouldSkipStats = wasAlreadyConnected || (isTerminalStatus(existing.status) && !isCallConnected);

      // Standalone test call credit deduction
      const isTestCall = existing.extracted_entities?.is_test_call === true || data?.metadata?.is_test_call === true || data?.is_test_call === true;
      const effectiveDuration = Number(dbFields.duration !== undefined && dbFields.duration !== null ? dbFields.duration : (existing.duration || 0));

      if (isTestCall && !existing.contact_id) {
        let billingUserId = existing.extracted_entities?.user_id || data?.metadata?.user_id || data?.user_id || null;
        if (!billingUserId && existing.agent_id) {
          const ag = await prisma.callAgent.findUnique({
            where: { id: existing.agent_id },
            select: { user_id: true, org_id: true }
          });
          if (ag?.user_id) billingUserId = ag.user_id;
        }
        if (!billingUserId && existing.org_id) {
          const orgAdm = await prisma.user.findFirst({
            where: { org_id: existing.org_id, role: 'ADMIN', is_deleted: false },
            select: { id: true }
          });
          if (orgAdm) billingUserId = orgAdm.id;
        }

        if (billingUserId && effectiveDuration > 0 && isCallConnected) {
          console.log(`[Webhook Worker] Standalone test call ${existing.call_id || callId} completed. Deducting credits for user ${billingUserId} (duration: ${effectiveDuration}s)`);
          await deductCallCredits(billingUserId, effectiveDuration, existing.call_id || callId, { isTestCall: true });
        }
      }

      if (data?.event_type === "CC_VOICE_CALL_COMPLETE" && existing.contact_id) {
        if (shouldSkipStats) {
          console.log(`[Webhook Worker] CallHistory record ${existing.id} already terminal or handled (${existing.status}). Skipping duplicate call completion stats, billing, and workflow trigger.`);
        } else {
          const contact = await prisma.contact.findUnique({
            where: { id: existing.contact_id },
            include: { campaign: { include: { agent: true } } }
          });

          if (contact) {
            const campaign = contact.campaign;
            const agent = campaign?.agent;
            const goalKey = agent?.goal_key || 'appointment_status';
            const goalValue = agent?.goal_value;

            const isGoalAchieved = (val, targetVal) => {
              if (val === null || val === undefined) return false;
              if (typeof val === 'boolean') {
                if (targetVal !== undefined && targetVal !== null && targetVal !== '') {
                  return String(val).toLowerCase().trim() === String(targetVal).toLowerCase().trim();
                }
                return val === true;
              }
              const str = String(val).toLowerCase().trim();
              if (targetVal !== undefined && targetVal !== null && targetVal !== '') {
                return str === String(targetVal).toLowerCase().trim();
              }
              return str === 'yes' || str === 'true' || str === 'success' || str === 'booked' || str === 'completed';
            };

            const rawGoalVal = data[goalKey] !== undefined ? data[goalKey] : (dbFields?.extracted_entities?.[goalKey] ?? data.appointment_booked ?? data.appointment_status);
            const isGoalMet = isGoalAchieved(rawGoalVal, goalValue);

            const contactContextUpdate = {
              ...(contact.additional_context || {}),
              appointment_booked: isGoalMet ? true : appointmentBooked,
              service_slot_booked_at: parsedSlot,
              vehicle_kilometers: parsedVk,
              callback_date: parsedCallback,
              service_not_booked_reason: data.service_not_booked_reason || null
            };
            if (goalKey && rawGoalVal !== undefined && rawGoalVal !== null) {
              contactContextUpdate[goalKey] = rawGoalVal;
            }

            if (isCallConnected) {
              if (isScheduledCallback && !isGoalMet) {
                await prisma.contact.update({
                  where: { id: contact.id },
                  data: {
                    status: 'CALLBACK_SCHEDULED',
                    is_called: false,
                    next_attempt_at: nextCallbackAttempt,
                    additional_context: contactContextUpdate
                  }
                });
                console.log(`[Webhook Worker] Contact ${contact.id} successfully marked as CALLBACK_SCHEDULED for ${nextCallbackAttempt.toISOString()}.`);
              } else {
                if (isGoalMet) {
                  console.log(`[Webhook Worker] Contact ${contact.id} achieved campaign goal (${goalKey}: ${rawGoalVal}). Marking as CONNECTED without scheduling further callback or retry.`);
                }
                const isNonMeaningful = (dbFields.meaningful_conversation === false);
                const shouldRetryNonMeaningful = !isGoalMet && Boolean(campaign.retry_on_non_meaningful) && isNonMeaningful && (contact.attempts <= campaign.retry_max);

                if (shouldRetryNonMeaningful) {
                  const intervalObj = Array.isArray(campaign.retry_intervals) ? campaign.retry_intervals[contact.attempts - 1] : null;
                  const delaySeconds = getIntervalInSeconds(intervalObj);
                  const nextAttempt = adjustToCallingWindow(new Date(Date.now() + (delaySeconds * 1000)));

                  await prisma.contact.update({
                    where: { id: contact.id },
                    data: {
                      status: 'RETRY_SCHEDULED',
                      is_called: false,
                      next_attempt_at: nextAttempt,
                      additional_context: contactContextUpdate
                    }
                  });
                  console.log(`[Webhook Worker] Contact ${contact.id} connected but non-meaningful (Retry ${contact.attempts}/${campaign.retry_max}). Scheduled retry in ${delaySeconds}s.`);
                } else {
                  await prisma.$transaction(async (tx) => {
                    const updated = await tx.contact.updateMany({
                      where: { id: contact.id, status: { not: 'CONNECTED' } },
                      data: {
                        status: 'CONNECTED',
                        is_called: true,
                        next_attempt_at: null,
                        additional_context: contactContextUpdate
                      }
                    });
                    if (updated.count === 1) {
                      await tx.campaign.update({
                        where: { id: campaign.id },
                        data: {
                          calls_connected: { increment: 1 }
                        }
                      });
                    } else {
                      await tx.contact.update({
                        where: { id: contact.id },
                        data: {
                          is_called: true,
                          next_attempt_at: null,
                          additional_context: contactContextUpdate
                        }
                      });
                    }
                  });
                  console.log(`[Webhook Worker] Contact ${contact.id} successfully connected. Marked as CONNECTED.`);
                }
              }

              // Call Credit Deduction
              if (campaign.user_id && existing?.extracted_entities?.is_test_call !== true) {
                await deductCallCredits(campaign.user_id, dbFields.duration || 0, existing?.call_id || callId || existing?.id || contact.id);
              }

              await checkAndUpdateCampaignStatus(campaign.id);
            } else {
              if (campaign.retry_enabled && contact.attempts <= campaign.retry_max) {
                const intervalObj = Array.isArray(campaign.retry_intervals) ? campaign.retry_intervals[contact.attempts - 1] : null;
                const delaySeconds = getIntervalInSeconds(intervalObj);
                const nextAttempt = adjustToCallingWindow(new Date(Date.now() + (delaySeconds * 1000)));

                await prisma.contact.update({
                  where: { id: contact.id },
                  data: {
                    next_attempt_at: nextAttempt,
                    is_called: false,
                    additional_context: contactContextUpdate
                  }
                });
                console.log(`[Webhook Worker] Contact ${contact.id} call failed (Retry ${contact.attempts}/${campaign.retry_max}). Scheduled retry in ${delaySeconds}s.`);
              } else {
                const priorConnected = await prisma.callHistory.findFirst({
                  where: {
                    campaign_id: campaign.id,
                    contact_id: contact.id,
                    status: { in: ['CONNECTED', 'COMPLETED'] }
                  },
                  select: { id: true }
                });
                const finalStatus = priorConnected ? 'CONNECTED' : 'NOT_CONNECTED';
                const counterField = priorConnected ? 'calls_connected' : 'calls_not_connected';

                await prisma.$transaction(async (tx) => {
                  const updated = await tx.contact.updateMany({
                    where: { id: contact.id, status: { not: finalStatus } },
                    data: {
                      status: finalStatus,
                      is_called: true,
                      next_attempt_at: null,
                      additional_context: contactContextUpdate
                    }
                  });
                  if (updated.count === 1) {
                    await tx.campaign.update({
                      where: { id: campaign.id },
                      data: {
                        [counterField]: { increment: 1 }
                      }
                    });
                  } else {
                    await tx.contact.update({
                      where: { id: contact.id },
                      data: {
                        is_called: true,
                        next_attempt_at: null,
                        additional_context: contactContextUpdate
                      }
                    });
                  }
                });
                console.log(`[Webhook Worker] Contact ${contact.id} call failed. No retries left. Marked as ${finalStatus}${priorConnected ? ' (had prior connected call)' : ''}.`);
                if (!campaign.workflow_enabled) {
                  await checkAndUpdateCampaignStatus(campaign.id);
                }
              }
            }

            if (campaign.workflow_enabled) {
              try {
                const { processCallResult } = require('../services/workflowEngine.service');
                const fullCallRecord = {
                  ...existing,
                  ...dbFields
                };
                await processCallResult(contact.id, fullCallRecord);
              } catch (wfErr) {
                console.error('[Webhook Worker] Workflow processing error:', wfErr.message);
              }
            }
          }
        }
      }
    }

    // Retrieve campaign and user to forward webhook to campaign's webhookTargetUrl (or user's global webhook URL fallback)
    try {
      const targetCampaignId = resolvedCampaignId || existing?.campaign_id;

      if (targetCampaignId) {
        const campaign = await prisma.campaign.findUnique({
          where: { id: targetCampaignId }
        });
        if (campaign) {
          let user = null;
          if (campaign.user_id) {
            user = await prisma.user.findUnique({
              where: { id: campaign.user_id }
            });
          }
          // Check per-campaign webhookTargetUrl first, fallback to user.webhook_url
          const targetWebhookUrl = campaign.webhookTargetUrl || (user ? user.webhook_url : null);
          if (targetWebhookUrl) {
            const forwardPayload = { ...data };
            delete forwardPayload.tenant_id;
            delete forwardPayload.event_id;
            delete forwardPayload.event_type;
            delete forwardPayload.user_turns;
            delete forwardPayload.customer_mobile;
            delete forwardPayload.org_id;
            delete forwardPayload.campaign_id;
            delete forwardPayload.userId;
            delete forwardPayload.workflow_id;
            delete forwardPayload.workflowId;
            delete forwardPayload.agent_id;
            delete forwardPayload.contact_id;

            if (existing?.call_id) {
              forwardPayload.call_id = existing.call_id;
            }

            const { forwardWebhook } = require('../utils/webhookForwarder');
            await forwardWebhook(user, forwardPayload, targetWebhookUrl);
          }
        }
      }
    } catch (forwardErr) {
      console.error('[Webhook Worker] Failed to forward webhook:', forwardErr.message);
    }

  } catch (error) {
    const activeJobId = currentJobId || (typeof data === 'object' && data?.jobId) || 'unknown';
    console.error(`[Webhook Worker] Error processing webhook job ${activeJobId}:`, error.message);

    // Resolve org_id and campaign_id if possible
    let org_id = 'unknown';
    let campaign_id = null;
    try {
      const existing = await prisma.callHistory.findFirst({
        where: { call_id: callId }
      });
      if (existing) {
        org_id = existing.org_id;
        campaign_id = existing.campaign_id;
      }
    } catch (dbErr) {
      console.error('[Webhook Worker] Failed to lookup call history for error logging:', dbErr.message);
    }

    try {
      await prisma.workerErrorLog.create({
        data: {
          org_id: org_id,
          campaign_id: campaign_id,
          job_id: activeJobId,
          worker_type: 'webhook',
          error_message: error.message,
          error_stack: error.stack,
          context: {
            step: 'webhook-processing',
            call_id: callId,
            event_type: data?.event_type
          }
        }
      });
    } catch (logErr) {
      console.error('[Webhook Worker] Failed to write error to DB:', logErr.message);
    }
    // Return normally, do NOT re-throw, so job is removed from queue
  } finally {
    try {
      const { notifyDispatcher } = require('./queue.manager');
      notifyDispatcher();
    } catch (dispErr) {
      // non-blocking
    }
  }
}

const worker = new Worker(
  'webhook-queue',
  async job => {
    await processWebhookJob(job.data, job.id);
  },
  {
    concurrency: 1
  }
);

module.exports = worker;
module.exports.processWebhookJob = processWebhookJob;
