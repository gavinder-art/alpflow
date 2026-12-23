const prisma = require('../config/prisma');
const { contactQueue } = require('../queues/_queue');
const { CAMPAIGN_STATUS, CALL_STATUS } = require('../config/constants');
const Responder = require('../utils/responder');
const { triggerCampaignSummaryEmail, triggerCampaignStartedEmail } = require('../services/emailSummary.service');
const { triggerCampaignStartedWhatsApp } = require('../services/whatsappNotification.service');
const { formatExportEntityValue } = require('../utils/dateHelper');
const XLSX = require('xlsx');

// Lightweight Agent projection for Campaign APIs (omits large system_instruction / deliverables blobs)
const AGENT_SUMMARY_SELECT = {
  id: true,
  agent_name: true,
  user_id: true,
  goal_key: true,
  goal_value: true,
  parameters: true,
  oem: true,
  use_case: true
};

const checkWalletForCampaign = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { org: true }
  });
  if (!user) return 'User not found';
  if (user.role === 'SUPERADMIN') return null;

  if (user.org) {
    if (user.org.expiryDate && new Date() >= new Date(user.org.expiryDate)) {
      return 'Organization has expired';
    }

    const rate = user.org.ratePerMinute || 0;
    const hasInsufficient = rate > 0 ? (user.org.walletBalance < rate) : (user.org.walletBalance < 0);
    if (hasInsufficient) {
      return 'Insufficient Wallet Balance';
    }
  }

  return null;
};

// Helper for validating campaign inputs with referential CallAgent checks
const validateCampaignInput = async (name, agent_id, org_id, user = null, workflow_enabled = false, workflow_id = null) => {
  if (!name || typeof name !== 'string' || name.trim() === '') {
    return 'Campaign name is required and must be a valid string.';
  }

  if (workflow_enabled) {
    if (!workflow_id || typeof workflow_id !== 'string' || !workflow_id.trim()) {
      return 'Workflow selection is required when workflow is enabled.';
    }
    const wfWhere = { id: workflow_id, is_deleted: false };
    if (user && user.role !== 'SUPERADMIN' && org_id) {
      wfWhere.org_id = org_id;
    }
    const wfExists = await prisma.workflow.findFirst({ where: wfWhere });
    if (!wfExists) {
      return 'Selected Workflow does not exist or access is restricted.';
    }
    if (wfExists.status !== 'ACTIVE') {
      return 'Selected Workflow is not ACTIVE. Please activate the workflow before deploying.';
    }
    return null;
  }

  if (!agent_id || typeof agent_id !== 'string' || agent_id.trim() === '') {
    return 'Assigned agent selection is required.';
  }

  const whereClause = {
    id: agent_id,
    is_deleted: false
  };

  if (user && user.role !== 'SUPERADMIN') {
    if (org_id) {
      whereClause.OR = [
        { org_id: org_id },
        { user_id: user.id }
      ];
    } else {
      whereClause.user_id = user.id;
    }
  }

  // Enforce referential safety check
  const agentExists = await prisma.callAgent.findFirst({
    where: whereClause
  });

  if (!agentExists) {
    return 'The selected Call Agent does not exist, has been deleted, or is not assigned to your account.';
  }

  return null;
};

// POST /api/campaign - Create Campaign
const createCampaign = async (req, res) => {
  try {
    const { name, agent_id, status, retry_enabled, retry_max, retry_intervals, retry_on_non_meaningful, is_api, webhookTargetUrl, webhook_target_url, workflow_enabled, workflow_id } = req.body;

    const isWorkflowEnabledBool = workflow_enabled === true || workflow_enabled === 'true';

    const validationError = await validateCampaignInput(name, agent_id, req.user.org_id, req.user, isWorkflowEnabledBool, workflow_id);
    if (validationError) {
      return Responder.badRequest(res, validationError);
    }

    let resolvedAgentId = agent_id;
    if (isWorkflowEnabledBool && workflow_id) {
      const selectedWf = await prisma.workflow.findUnique({ where: { id: workflow_id } });
      if (selectedWf) {
        const { findEntryAgentNode } = require('../services/workflowEngine.service');
        const entryNode = findEntryAgentNode(selectedWf);
        if (entryNode && entryNode.data?.agent_id) {
          resolvedAgentId = entryNode.data.agent_id;
        }
      }
    }

    const isApiBool = is_api === true || is_api === 'true';
    const targetWebhookUrl = webhookTargetUrl !== undefined ? webhookTargetUrl : webhook_target_url;

    if (isApiBool) {
      if (!targetWebhookUrl || typeof targetWebhookUrl !== 'string' || !targetWebhookUrl.trim()) {
        return Responder.badRequest(res, 'Webhook Target URL is required for API campaigns.');
      }
      try {
        new URL(targetWebhookUrl.trim());
      } catch (e) {
        return Responder.badRequest(res, 'Invalid Webhook Target URL format.');
      }
    }

    // Enforce name uniqueness case-insensitively for active campaigns under this tenant
    const nameWhere = {
      name: {
        equals: name.trim(),
        mode: 'insensitive'
      },
      is_deleted: false
    };
    if (req.user.role !== 'SUPERADMIN') {
      nameWhere.org_id = req.user.org_id;
    }

    const nameExists = await prisma.campaign.findFirst({
      where: nameWhere
    });
    if (nameExists) {
      return Responder.badRequest(res, 'A campaign with this name already exists. Please choose a unique name.');
    }

    let campaignStatus = CAMPAIGN_STATUS.RUNNING;
    if (status && [CAMPAIGN_STATUS.RUNNING, CAMPAIGN_STATUS.PAUSED, CAMPAIGN_STATUS.COMPLETED].includes(status)) {
      campaignStatus = status;
    }

    if (campaignStatus === CAMPAIGN_STATUS.RUNNING) {
      const walletError = await checkWalletForCampaign(req.user.id);
      if (walletError) {
        return Responder.badRequest(res, walletError);
      }
    }

    const DEFAULT_ORG_ID = 'd3b07384-d113-4956-a5db-8f1b67cf9d22';
    const campaign = await prisma.campaign.create({
      data: {
        org_id: req.user.org_id || DEFAULT_ORG_ID,
        name: name.trim(),
        user: req.user.id ? { connect: { id: req.user.id } } : undefined,
        agent: resolvedAgentId ? { connect: { id: resolvedAgentId } } : undefined,
        workflow_enabled: isWorkflowEnabledBool,
        workflow: isWorkflowEnabledBool && workflow_id ? { connect: { id: workflow_id } } : undefined,
        status: campaignStatus,
        retry_enabled: retry_enabled !== undefined ? Boolean(retry_enabled) : undefined,
        retry_max: retry_max !== undefined ? Number(retry_max) : undefined,
        retry_intervals: retry_intervals !== undefined ? retry_intervals : undefined,
        retry_on_non_meaningful: retry_on_non_meaningful !== undefined ? Boolean(retry_on_non_meaningful) : undefined,
        is_api: isApiBool,
        webhookTargetUrl: isApiBool && targetWebhookUrl ? targetWebhookUrl.trim() : null,
        agent_locked: true
      },
      include: {
        agent: { select: AGENT_SUMMARY_SELECT },
        workflow: true
      }
    });

    // Trigger Campaign Started notifications asynchronously:
    // - For standard campaigns: only if contacts are already present
    // - For API campaigns: immediately upon creation since contacts arrive on demand via API
    if (campaign.total_contacts > 0 || campaign.is_api) {
      triggerCampaignStartedEmail(campaign).catch(err => console.error('[Campaign Controller] Started Email Error:', err.message));
      triggerCampaignStartedWhatsApp(campaign).catch(err => console.error('[Campaign Controller] Started WhatsApp Error:', err.message));
    }

    return Responder.created(res, campaign);
  } catch (error) {
    console.error('Error creating campaign:', error);
    return Responder.error(res, error.message || 'Failed to create campaign. Please try again.');
  }
};

// GET /api/campaign - Get Campaign List (exclude soft-deleted, populate active CallAgent & dynamic metrics)
const getCampaigns = async (req, res) => {
  try {
    const page = req.query.page ? parseInt(req.query.page, 10) : null;
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 10;
    const status = req.query.status;

    const where = {
      is_deleted: false
    };

    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      where.org_id = req.user.org_id;
    }

    if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
      where.user_id = req.user.id;
    }

    const userId = req.query.user_id || req.query.userId;
    if (userId && userId !== 'All') {
      where.user_id = userId;
    }

    if (status && status !== 'All') {
      const matchedStatus = Object.values(CAMPAIGN_STATUS).find(
        s => s.toLowerCase() === status.toLowerCase()
      );
      where.status = matchedStatus || status;
    }

    if (page) {
      const skip = (page - 1) * limit;

      const [campaigns, totalCount] = await Promise.all([
        prisma.campaign.findMany({
          where,
          include: {
            agent: { select: AGENT_SUMMARY_SELECT },
            user: {
              select: {
                id: true,
                name: true,
                email: true
              }
            },
            _count: {
              select: {
                contacts: {
                  where: {
                    status: 'CALLBACK_SCHEDULED',
                    is_deleted: false
                  }
                }
              }
            }
          },
          orderBy: {
            created_date: 'desc'
          },
          skip,
          take: limit
        }),
        prisma.campaign.count({ where })
      ]);

      const campaignIds = campaigns.map(c => c.id);
      const contactCountsByCampaign = new Map();
      const everConnectedByCampaign = new Map();
      if (campaignIds.length > 0) {
        const [grouped, connectedHistory] = await Promise.all([
          prisma.contact.groupBy({
            by: ['campaign_id', 'status'],
            where: {
              campaign_id: { in: campaignIds },
              is_deleted: false
            },
            _count: true
          }),
          prisma.callHistory.findMany({
            where: {
              campaign_id: { in: campaignIds },
              status: { in: ['CONNECTED', 'COMPLETED'] }
            },
            select: {
              campaign_id: true,
              contact_id: true,
              contact_number: true
            }
          })
        ]);
        for (const row of grouped) {
          if (!contactCountsByCampaign.has(row.campaign_id)) {
            contactCountsByCampaign.set(row.campaign_id, {});
          }
          contactCountsByCampaign.get(row.campaign_id)[row.status] = row._count;
        }
        for (const row of connectedHistory) {
          if (!everConnectedByCampaign.has(row.campaign_id)) {
            everConnectedByCampaign.set(row.campaign_id, new Set());
          }
          everConnectedByCampaign.get(row.campaign_id).add(row.contact_id || row.contact_number);
        }
      }

      const enriched = campaigns.map(c => {
        let currentStatus = c.status;
        if (c.is_api && currentStatus === CAMPAIGN_STATUS.COMPLETED) {
          currentStatus = CAMPAIGN_STATUS.RUNNING;
          prisma.campaign.update({
            where: { id: c.id },
            data: { status: CAMPAIGN_STATUS.RUNNING }
          }).catch(() => { });
        }
        const statusCounts = contactCountsByCampaign.get(c.id) || {};
        const pendingCallbacks = statusCounts.CALLBACK_SCHEDULED ?? (c._count?.contacts || 0);
        const totalContacts = c.total_contacts || 0;
        let callsMade = c.calls_made || 0;
        const contactConnected = statusCounts.CONNECTED || 0;
        const notConnected = statusCounts.NOT_CONNECTED || 0;
        const everConnectedCount = everConnectedByCampaign.get(c.id)?.size || 0;
        let connected = Math.max(contactConnected, everConnectedCount);
        if (totalContacts > 0) {
          connected = Math.min(connected, totalContacts);
        }

        if (c.workflow_enabled) {
          callsMade = Math.min(callsMade, totalContacts);
          connected = Math.min(connected, totalContacts);
        }

        let processedContacts = contactConnected + notConnected;

        // Deduct pending callbacks so a running campaign with active callbacks never shows premature 100% completion
        if (pendingCallbacks > 0) {
          processedContacts = Math.min(processedContacts, Math.max(0, totalContacts - pendingCallbacks));
        }

        if (currentStatus === CAMPAIGN_STATUS.COMPLETED && totalContacts > 0 && pendingCallbacks === 0) {
          processedContacts = totalContacts;
        } else {
          processedContacts = Math.min(totalContacts, Math.max(0, processedContacts));
          if (pendingCallbacks > 0 && processedContacts >= totalContacts) {
            processedContacts = Math.max(0, totalContacts - pendingCallbacks);
          }
        }

        const successRate = totalContacts > 0 ? Math.min(100, Math.round((connected / totalContacts) * 100)) : 0;

        return {
          ...c,
          status: currentStatus,
          total_contacts: totalContacts,
          calls_made: callsMade,
          calls_connected: connected,
          calls_not_connected: notConnected,
          processed_contacts: processedContacts,
          pending_callbacks: pendingCallbacks,
          connected: connected,
          success_rate: successRate
        };
      });

      return Responder.success(res, {
        data: enriched,
        pagination: {
          total: totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit)
        }
      });
    } else {
      const whereClause = {
        is_deleted: false
      };

      if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
        whereClause.org_id = req.user.org_id;
      }

      if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
        whereClause.user_id = req.user.id;
      }

      const userId = req.query.user_id || req.query.userId;
      if (userId && userId !== 'All') {
        whereClause.user_id = userId;
      }

      // Unpaginated full list for dropdown selectors
      const campaigns = await prisma.campaign.findMany({
        where: whereClause,
        include: {
          agent: { select: AGENT_SUMMARY_SELECT },
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          },
          _count: {
            select: {
              contacts: {
                where: {
                  status: 'CALLBACK_SCHEDULED',
                  is_deleted: false
                }
              }
            }
          }
        },
        orderBy: {
          created_date: 'desc'
        }
      });

      const campaignIds = campaigns.map(c => c.id);
      const contactCountsByCampaign = new Map();
      const everConnectedByCampaign = new Map();
      if (campaignIds.length > 0) {
        const [grouped, connectedHistory] = await Promise.all([
          prisma.contact.groupBy({
            by: ['campaign_id', 'status'],
            where: {
              campaign_id: { in: campaignIds },
              is_deleted: false
            },
            _count: true
          }),
          prisma.callHistory.findMany({
            where: {
              campaign_id: { in: campaignIds },
              status: { in: ['CONNECTED', 'COMPLETED'] }
            },
            select: {
              campaign_id: true,
              contact_id: true,
              contact_number: true
            }
          })
        ]);
        for (const row of grouped) {
          if (!contactCountsByCampaign.has(row.campaign_id)) {
            contactCountsByCampaign.set(row.campaign_id, {});
          }
          contactCountsByCampaign.get(row.campaign_id)[row.status] = row._count;
        }
        for (const row of connectedHistory) {
          if (!everConnectedByCampaign.has(row.campaign_id)) {
            everConnectedByCampaign.set(row.campaign_id, new Set());
          }
          everConnectedByCampaign.get(row.campaign_id).add(row.contact_id || row.contact_number);
        }
      }

      const enriched = campaigns.map(c => {
        let currentStatus = c.status;
        if (c.is_api && currentStatus === CAMPAIGN_STATUS.COMPLETED) {
          currentStatus = CAMPAIGN_STATUS.RUNNING;
          prisma.campaign.update({
            where: { id: c.id },
            data: { status: CAMPAIGN_STATUS.RUNNING }
          }).catch(() => { });
        }
        const statusCounts = contactCountsByCampaign.get(c.id) || {};
        const pendingCallbacks = statusCounts.CALLBACK_SCHEDULED ?? (c._count?.contacts || 0);
        const totalContacts = c.total_contacts || 0;
        let callsMade = c.calls_made || 0;
        const contactConnected = statusCounts.CONNECTED || 0;
        const notConnected = statusCounts.NOT_CONNECTED || 0;
        const everConnectedCount = everConnectedByCampaign.get(c.id)?.size || 0;
        let connected = Math.max(contactConnected, everConnectedCount);
        if (totalContacts > 0) {
          connected = Math.min(connected, totalContacts);
        }

        if (c.workflow_enabled) {
          callsMade = Math.min(callsMade, totalContacts);
          connected = Math.min(connected, totalContacts);
        }

        let processedContacts = contactConnected + notConnected;

        // Deduct pending callbacks so a running campaign with active callbacks never shows premature 100% completion
        if (pendingCallbacks > 0) {
          processedContacts = Math.min(processedContacts, Math.max(0, totalContacts - pendingCallbacks));
        }

        if (currentStatus === CAMPAIGN_STATUS.COMPLETED && totalContacts > 0 && pendingCallbacks === 0) {
          processedContacts = totalContacts;
        } else {
          processedContacts = Math.min(totalContacts, Math.max(0, processedContacts));
          if (pendingCallbacks > 0 && processedContacts >= totalContacts) {
            processedContacts = Math.max(0, totalContacts - pendingCallbacks);
          }
        }

        const successRate = totalContacts > 0 ? Math.min(100, Math.round((connected / totalContacts) * 100)) : 0;

        return {
          ...c,
          status: currentStatus,
          total_contacts: totalContacts,
          calls_made: callsMade,
          calls_connected: connected,
          calls_not_connected: notConnected,
          processed_contacts: processedContacts,
          pending_callbacks: pendingCallbacks,
          connected: connected,
          success_rate: successRate
        };
      });

      return Responder.success(res, enriched);
    }

  } catch (error) {
    console.error('Error fetching campaigns:', error.message);
    return Responder.error(res, 'Failed to fetch campaigns.');
  }
};

// GET /api/campaign/:id - Get Campaign Details (paginated active contacts and histories only)
const getCampaignById = async (req, res) => {
  try {
    const { id } = req.params;

    const campaignWhere = {
      id,
      is_deleted: false
    };
    if (req.user.role !== 'SUPERADMIN') {
      campaignWhere.org_id = req.user.org_id;
    }
    if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
      campaignWhere.user_id = req.user.id;
    }

    let campaign = await prisma.campaign.findFirst({
      where: campaignWhere,
      include: {
        agent: { select: AGENT_SUMMARY_SELECT },
        workflow: {
          select: {
            id: true,
            name: true,
            status: true
          }
        }
      }
    });

    if (!campaign) {
      return Responder.notFound(res, 'Campaign not found.');
    }

    if (campaign.workflow_enabled && !campaign.workflow && campaign.workflow_id) {
      campaign.workflow = await prisma.workflow.findUnique({
        where: { id: campaign.workflow_id },
        select: { id: true, name: true, status: true }
      });
    }

    if (campaign.workflow_enabled && !campaign.workflow && !campaign.workflow_id) {
      const state = await prisma.contactWorkflowState.findFirst({
        where: { campaign_id: id },
        select: { workflow_id: true }
      });
      if (state?.workflow_id) {
        campaign.workflow = await prisma.workflow.findUnique({
          where: { id: state.workflow_id },
          select: { id: true, name: true, status: true }
        });
      }
    }

    if (campaign.is_api && campaign.status === CAMPAIGN_STATUS.COMPLETED) {
      campaign = await prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: CAMPAIGN_STATUS.RUNNING },
        include: {
          agent: { select: AGENT_SUMMARY_SELECT },
          workflow: {
            select: {
              id: true,
              name: true,
              status: true
            }
          }
        }
      });
    }

    const page = req.query.page ? parseInt(req.query.page, 10) : 1;
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 10;
    const exportParam = req.query.export;
    const isExport = exportParam === 'csv' || exportParam === 'workflow-csv' || exportParam === 'excel' || exportParam === 'xlsx';
    const exportCsv = isExport;
    if (isExport && campaign.workflow_enabled) {
      return exportWorkflowCampaignExcel(req, res);
    }
    const goalFilter = req.query.goalFilter === 'true';

    const contactsWhere = {
      campaign_id: id,
      is_deleted: false
    };

    if (goalFilter) {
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

      const callHistories = await prisma.callHistory.findMany({
        where: {
          campaign_id: id
        },
        select: {
          contact_id: true,
          contact_number: true,
          extracted_entities: true
        }
      });

      const matchingContactIdsSet = new Set();
      const matchingContactNumbersSet = new Set();

      callHistories.forEach(ch => {
        const ent = ch.extracted_entities;
        if (ent && typeof ent === 'object') {
          const val = ent[goalKey] !== undefined ? ent[goalKey] : (ent.appointment_booked ?? ent.appointment_status ?? ent.interested ?? ent.service_slot_booked_at);
          if (isGoalAchieved(val)) {
            if (ch.contact_id) matchingContactIdsSet.add(ch.contact_id);
            if (ch.contact_number) {
              const raw = String(ch.contact_number).trim();
              matchingContactNumbersSet.add(raw);
              const digits = raw.replace(/\D/g, '');
              if (digits.length >= 10) {
                matchingContactNumbersSet.add(digits.slice(-10));
              }
            }
          }
        }
      });

      const allCampaignContacts = await prisma.contact.findMany({
        where: { campaign_id: id, is_deleted: false },
        select: { id: true, number: true, additional_context: true }
      });

      allCampaignContacts.forEach(c => {
        const ctx = c.additional_context;
        if (ctx && typeof ctx === 'object') {
          const val = ctx[goalKey] !== undefined ? ctx[goalKey] : (ctx.appointment_booked ?? ctx.appointment_status ?? ctx.interested ?? ctx.service_slot_booked_at);
          if (isGoalAchieved(val)) {
            matchingContactIdsSet.add(c.id);
            if (c.number) {
              const raw = String(c.number).trim();
              matchingContactNumbersSet.add(raw);
              const digits = raw.replace(/\D/g, '');
              if (digits.length >= 10) {
                matchingContactNumbersSet.add(digits.slice(-10));
              }
            }
          }
        }
      });

      const matchingIds = Array.from(matchingContactIdsSet);
      const matchingNumbers = Array.from(matchingContactNumbersSet);

      if (matchingIds.length > 0 || matchingNumbers.length > 0) {
        const orConditions = [];
        if (matchingIds.length > 0) orConditions.push({ id: { in: matchingIds } });
        if (matchingNumbers.length > 0) {
          matchingNumbers.forEach(num => {
            orConditions.push({ number: { contains: num } });
          });
        }
        contactsWhere.OR = orConditions;
      } else {
        contactsWhere.id = '__NO_MATCHING_GOAL_CONTACTS__';
      }
    }

    let contacts;
    let totalContactsCount;
    let histories;

    if (exportCsv) {
      const historyWhere = {
        campaign_id: id
      };
      if (req.user.role !== 'SUPERADMIN') {
        historyWhere.org_id = req.user.org_id;
      }
      [contacts, histories] = await Promise.all([
        prisma.contact.findMany({
          where: contactsWhere,
          orderBy: {
            created_date: 'desc'
          }
        }),
        prisma.callHistory.findMany({
          where: historyWhere,
          select: {
            id: true,
            contact_id: true,
            contact_number: true,
            campaign_id: true,
            status: true,
            duration: true,
            meaningful_conversation: true,
            conversation_tone: true,
            extracted_entities: true,
            recording_url: true,
            created_date: true
          }
        })
      ]);
      totalContactsCount = contacts.length;
    } else {
      const skip = (page - 1) * limit;
      [contacts, totalContactsCount] = await Promise.all([
        prisma.contact.findMany({
          where: contactsWhere,
          orderBy: {
            created_date: 'desc'
          },
          skip,
          take: limit
        }),
        prisma.contact.count({
          where: contactsWhere
        })
      ]);
    }



    const [pendingCallbacks, pendingRetries] = await Promise.all([
      prisma.contact.count({
        where: { campaign_id: id, is_deleted: false, status: 'CALLBACK_SCHEDULED' }
      }),
      prisma.contact.count({
        where: { campaign_id: id, is_deleted: false, status: 'RETRY_SCHEDULED' }
      })
    ]);

    let nextScheduledAttempt = null;
    if (pendingCallbacks > 0 || pendingRetries > 0) {
      const nextDue = await prisma.contact.findFirst({
        where: {
          campaign_id: id,
          is_deleted: false,
          is_called: false,
          status: { in: ['CALLBACK_SCHEDULED', 'RETRY_SCHEDULED'] },
          next_attempt_at: { not: null }
        },
        orderBy: { next_attempt_at: 'asc' },
        select: { next_attempt_at: true, status: true }
      });
      if (nextDue) {
        nextScheduledAttempt = nextDue;
      }
    }

    const campaignWithDetails = {
      ...campaign,
      pending_callbacks: pendingCallbacks,
      pending_retries: pendingRetries,
      next_scheduled_attempt: nextScheduledAttempt
    };

    return Responder.success(res, {
      campaign: campaignWithDetails,
      contacts,
      ...(exportCsv ? { histories } : {}),
      pagination: exportCsv ? undefined : {
        total: totalContactsCount,
        page,
        limit,
        totalPages: Math.ceil(totalContactsCount / limit)
      }
    });

  } catch (error) {
    console.error('Error fetching campaign details:', error.message);
    return Responder.error(res, 'Failed to fetch campaign details.');
  }
};

// Helper to determine valid statuses based on campaign type
const getAllowedStatusesForCampaign = (campaign) => {
  if (campaign.is_api) {
    // API campaigns: trigger on demand, never auto-completed
    return [CAMPAIGN_STATUS.RUNNING, CAMPAIGN_STATUS.PAUSED, CAMPAIGN_STATUS.STOPPED];
  }
  // CSV Upload & Workflow campaigns
  return [CAMPAIGN_STATUS.RUNNING, CAMPAIGN_STATUS.PAUSED, CAMPAIGN_STATUS.STOPPED, CAMPAIGN_STATUS.COMPLETED];
};

// Reusable handler to transition campaign status and trigger/abort associated queues
const applyCampaignStatusUpdate = async (campaign, newStatus, user) => {
  if (campaign.status === CAMPAIGN_STATUS.STOPPED) {
    return { error: 'A stopped campaign cannot be resumed.' };
  }
  if (campaign.status === CAMPAIGN_STATUS.COMPLETED) {
    return { error: 'A completed campaign cannot be modified.' };
  }

  const allowed = getAllowedStatusesForCampaign(campaign);
  if (!allowed.includes(newStatus)) {
    return { error: `Invalid status "${newStatus}" for this campaign type. Allowed statuses: ${allowed.join(', ')}` };
  }

  if (newStatus === CAMPAIGN_STATUS.RUNNING && campaign.status !== CAMPAIGN_STATUS.RUNNING) {
    const walletError = await checkWalletForCampaign(campaign.user_id || user.id);
    if (walletError) {
      return { error: walletError };
    }
  }

  const updated = await prisma.campaign.update({
    where: { id: campaign.id },
    data: { status: newStatus },
    include: {
      agent: { select: AGENT_SUMMARY_SELECT },
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });

  if (updated.status === CAMPAIGN_STATUS.COMPLETED && !updated.is_api) {
    triggerCampaignSummaryEmail(updated.id);
  } else if (updated.status === CAMPAIGN_STATUS.RUNNING && campaign.status !== CAMPAIGN_STATUS.RUNNING) {
    // If resuming a non-API campaign, re-queue any uncalled contacts that were left behind when paused/stopped
    if (!campaign.is_api) {
      try {
        const pendingContacts = await prisma.contact.findMany({
          where: {
            campaign_id: campaign.id,
            is_deleted: false,
            is_called: false,
            attempts: 0,
            status: { not: 'INITIATED' },
            next_attempt_at: null
          },
          select: { id: true }
        });

        if (pendingContacts.length > 0) {
          const { contactQueue } = require('../queues/_queue');
          await contactQueue.add(
            'trigger-calls-only',
            {
              campaign_id: campaign.id,
              contact_ids: pendingContacts.map(c => c.id),
              org_id: campaign.org_id
            },
            `campaign-${campaign.id}-resume-${Date.now()}`
          );
          console.log(`[Campaign Status] Re-queued ${pendingContacts.length} pending contacts for resumed campaign ${campaign.id}`);
        }
      } catch (err) {
        console.error('[Campaign Status] Error re-queuing pending contacts on resume:', err.message);
      }
    }

    const { pollAndQueueRetries } = require('../queues/retry.scheduler');
    pollAndQueueRetries().catch(err => console.error('[Campaign Controller] Error triggering retry scheduler on resume:', err.message));
  }

  try {
    const { notifyDispatcher } = require('../queues/queue.manager');
    notifyDispatcher();
  } catch (dispErr) {
    console.error('[Campaign Status] notifyDispatcher error:', dispErr.message);
  }
  return { success: true, campaign: updated };
};

// PATCH /api/campaign/:id/status - Update Campaign Status (Pause, Resume, Stop)
const updateCampaignStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
      return Responder.badRequest(res, 'Status is required.');
    }

    const userRoleUpper = req.user?.role ? String(req.user.role).toUpperCase() : '';
    const existingWhere = { id };
    if (userRoleUpper !== 'SUPERADMIN') {
      if (req.user.org_id) {
        existingWhere.OR = [
          { org_id: req.user.org_id },
          { user_id: req.user.id }
        ];
      } else {
        existingWhere.user_id = req.user.id;
      }
    }

    const existing = await prisma.campaign.findFirst({
      where: existingWhere
    });

    if (!existing || existing.is_deleted) {
      return Responder.notFound(res, 'Campaign not found or has been deleted.');
    }

    const result = await applyCampaignStatusUpdate(existing, status, req.user);
    if (result.error) {
      return Responder.badRequest(res, result.error);
    }

    return Responder.success(res, result.campaign);
  } catch (error) {
    console.error('Error updating campaign status:', error.message);
    return Responder.error(res, 'Failed to update campaign status.');
  }
};

// PUT /api/campaign/:id - Update Campaign Specs & Status
const updateCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, agent_id, status, retry_enabled, retry_max, retry_intervals, retry_on_non_meaningful, is_api, webhookTargetUrl, webhook_target_url } = req.body;

    const userRoleUpper = req.user?.role ? String(req.user.role).toUpperCase() : '';
    const existingWhere = { id };
    if (userRoleUpper !== 'SUPERADMIN') {
      if (req.user.org_id) {
        existingWhere.OR = [
          { org_id: req.user.org_id },
          { user_id: req.user.id }
        ];
      } else {
        existingWhere.user_id = req.user.id;
      }
    }

    const existing = await prisma.campaign.findFirst({
      where: existingWhere
    });

    if (!existing || existing.is_deleted) {
      return Responder.notFound(res, 'Campaign not found or has been deleted.');
    }

    // Fast-path: If request is only updating status
    const isOnlyStatusUpdate = status && !name && webhookTargetUrl === undefined && webhook_target_url === undefined && retry_enabled === undefined && retry_max === undefined && retry_intervals === undefined;
    if (isOnlyStatusUpdate) {
      const result = await applyCampaignStatusUpdate(existing, status, req.user);
      if (result.error) {
        return Responder.badRequest(res, result.error);
      }
      return Responder.success(res, result.campaign);
    }

    // Role-Based Access: Configuring API Webhook details or changing agent requires Admin or Super Admin
    const targetWebhookUrl = webhookTargetUrl !== undefined ? webhookTargetUrl : webhook_target_url;
    if (targetWebhookUrl !== undefined || agent_id !== undefined) {
      if (!req.user || (userRoleUpper !== 'ADMIN' && userRoleUpper !== 'SUPERADMIN')) {
        return Responder.forbidden(res, 'Forbidden: Only Admin or Super Admin users can configure API webhooks or change agents.');
      }
    }

    let updateData = {};

    // 1. Name update (with uniqueness validation)
    if (name && typeof name === 'string' && name.trim() && name.trim() !== existing.name) {
      const campaignName = name.trim();
      const targetOrgId = (req.user.role === 'SUPERADMIN' && req.body.org_id) ? req.body.org_id : (existing.org_id || req.user.org_id);
      const validationError = await validateCampaignInput(campaignName, existing.agent_id, targetOrgId, req.user, existing.workflow_enabled, existing.workflow_id);
      if (validationError) {
        return Responder.badRequest(res, validationError);
      }

      const nameExistsWhere = {
        name: { equals: campaignName, mode: 'insensitive' },
        id: { not: id },
        is_deleted: false
      };
      if (req.user.role !== 'SUPERADMIN') {
        nameExistsWhere.org_id = req.user.org_id;
      } else {
        nameExistsWhere.org_id = existing.org_id;
      }
      const nameExists = await prisma.campaign.findFirst({ where: nameExistsWhere });
      if (nameExists) {
        return Responder.badRequest(res, 'A campaign with this name already exists. Please choose a unique name.');
      }
      updateData.name = campaignName;
    }

    // 2. Status update
    if (status) {
      if (existing.status === CAMPAIGN_STATUS.STOPPED) {
        return Responder.badRequest(res, 'A stopped campaign cannot be resumed or modified.');
      }
      if (existing.status === CAMPAIGN_STATUS.COMPLETED) {
        return Responder.badRequest(res, 'A completed campaign cannot be modified.');
      }
      const allowed = getAllowedStatusesForCampaign(existing);
      if (!allowed.includes(status)) {
        return Responder.badRequest(res, `Invalid status "${status}" for this campaign type. Allowed statuses: ${allowed.join(', ')}`);
      }
      if (status === CAMPAIGN_STATUS.RUNNING && existing.status !== CAMPAIGN_STATUS.RUNNING) {
        const walletError = await checkWalletForCampaign(existing.user_id || req.user.id);
        if (walletError) {
          return Responder.badRequest(res, walletError);
        }
      }
      updateData.status = status;
    }

    // 3. Webhook Target URL for API Campaign
    if (targetWebhookUrl !== undefined) {
      if (!existing.is_api) {
        return Responder.badRequest(res, 'Webhook Target URL can only be configured for API campaigns.');
      }
      if (!targetWebhookUrl || typeof targetWebhookUrl !== 'string' || !targetWebhookUrl.trim()) {
        return Responder.badRequest(res, 'Webhook Target URL is required for API campaigns.');
      }
      try {
        new URL(targetWebhookUrl.trim());
      } catch (e) {
        return Responder.badRequest(res, 'Invalid Webhook Target URL format.');
      }
      updateData.webhookTargetUrl = targetWebhookUrl.trim();
    }

    if (retry_enabled !== undefined) {
      updateData.retry_enabled = Boolean(retry_enabled);
    }
    if (retry_max !== undefined) {
      updateData.retry_max = Number(retry_max);
    }
    if (retry_intervals !== undefined) {
      updateData.retry_intervals = retry_intervals;
    }
    if (retry_on_non_meaningful !== undefined) {
      updateData.retry_on_non_meaningful = Boolean(retry_on_non_meaningful);
    }

    const updated = await prisma.campaign.update({
      where: { id },
      data: updateData,
      include: {
        agent: { select: AGENT_SUMMARY_SELECT },
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });

    if (updated.status === CAMPAIGN_STATUS.COMPLETED && !updated.is_api) {
      triggerCampaignSummaryEmail(updated.id);
    } else if (updated.status === CAMPAIGN_STATUS.RUNNING && existing.status !== CAMPAIGN_STATUS.RUNNING) {
      if (!existing.is_api) {
        try {
          const pendingContacts = await prisma.contact.findMany({
            where: {
              campaign_id: existing.id,
              is_deleted: false,
              is_called: false,
              attempts: 0,
              status: { not: 'INITIATED' },
              next_attempt_at: null
            },
            select: { id: true }
          });

          if (pendingContacts.length > 0) {
            const { contactQueue } = require('../queues/_queue');
            await contactQueue.add(
              'trigger-calls-only',
              {
                campaign_id: existing.id,
                contact_ids: pendingContacts.map(c => c.id),
                org_id: existing.org_id
              },
              `campaign-${existing.id}-resume-${Date.now()}`
            );
          }
        } catch (err) {
          console.error('[Campaign Controller] Error re-queuing pending contacts on resume:', err.message);
        }
      }

      const { pollAndQueueRetries } = require('../queues/retry.scheduler');
      pollAndQueueRetries().catch(err => console.error('[Campaign Controller] Error triggering retry scheduler on resume:', err.message));
    }

    return Responder.success(res, updated);
  } catch (error) {
    console.error('Error updating campaign:', error.message);
    return Responder.error(res, 'Failed to update campaign.');
  }
};

// DELETE /api/campaign/:id - Soft Delete Campaign & Cascade to associated contacts
const deleteCampaign = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if campaign exists and belongs to the tenant
    const existingWhere = {
      id
    };
    if (req.user.role !== 'SUPERADMIN') {
      existingWhere.org_id = req.user.org_id;
    }
    if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
      existingWhere.user_id = req.user.id;
    }
    const existing = await prisma.campaign.findFirst({
      where: existingWhere
    });

    if (!existing || existing.is_deleted) {
      return Responder.notFound(res, 'Campaign not found or has already been deleted.');
    }

    // Perform cascade soft deletion in a transaction
    await prisma.$transaction([
      prisma.campaign.update({
        where: { id },
        data: { is_deleted: true }
      }),
      prisma.contact.updateMany({
        where: req.user.role === 'SUPERADMIN'
          ? { campaign_id: id }
          : { campaign_id: id, org_id: req.user.org_id },
        data: { is_deleted: true }
      })
    ]);

    return Responder.success(res, { message: 'Campaign and its associated contacts have been successfully soft-deleted.' });
  } catch (error) {
    console.error('Error deleting campaign:', error.message);
    return Responder.error(res, 'Failed to delete campaign.');
  }
};

// GET /api/campaign/:id/analytics - Retrieve analytics for a specific campaign
const getCampaignAnalytics = async (req, res) => {
  try {
    const { id } = req.params;
    const { dateRange, startDate, endDate, agentId } = req.query;

    // 1. Verify campaign exists and belongs to the tenant
    const campaignWhere = {
      id,
      is_deleted: false
    };
    if (req.user.role !== 'SUPERADMIN') {
      campaignWhere.org_id = req.user.org_id;
    }
    if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
      campaignWhere.user_id = req.user.id;
    }
    const campaign = await prisma.campaign.findFirst({
      where: campaignWhere,
      include: {
        agent: { select: AGENT_SUMMARY_SELECT }
      }
    });

    if (!campaign) {
      return Responder.notFound(res, 'Campaign not found or has been deleted.');
    }

    // 2. Build where clause for CallHistory
    const where = {
      campaign_id: id
    };
    if (req.user.role !== 'SUPERADMIN') {
      where.org_id = req.user.org_id;
    }

    let start, end;

    // Support presets similar to report controller
    if (dateRange && dateRange !== 'All') {
      if (dateRange === 'Today') {
        start = new Date();
        start.setHours(0, 0, 0, 0);

        end = new Date();
        end.setHours(23, 59, 59, 999);
        where.created_date = { gte: start, lte: end };
      } else if (dateRange === 'Yesterday') {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        start = new Date(yesterday);
        start.setHours(0, 0, 0, 0);

        end = new Date(yesterday);
        end.setHours(23, 59, 59, 999);
        where.created_date = { gte: start, lte: end };
      } else if (dateRange === 'Last7Days') {
        start = new Date();
        start.setDate(start.getDate() - 7);
        start.setHours(0, 0, 0, 0);

        end = new Date();
        end.setHours(23, 59, 59, 999);
        where.created_date = { gte: start, lte: end };
      } else if (dateRange === 'Last30Days') {
        start = new Date();
        start.setDate(start.getDate() - 30);
        start.setHours(0, 0, 0, 0);

        end = new Date();
        end.setHours(23, 59, 59, 999);
        where.created_date = { gte: start, lte: end };
      } else if (dateRange === 'ThisMonth') {
        start = new Date();
        start.setDate(1);
        start.setHours(0, 0, 0, 0);

        end = new Date();
        end.setHours(23, 59, 59, 999);
        where.created_date = { gte: start, lte: end };
      } else if (dateRange === 'Custom') {
        const customConditions = {};
        if (startDate) {
          const s = new Date(startDate);
          if (!isNaN(s.getTime())) {
            s.setHours(0, 0, 0, 0);
            customConditions.gte = s;
            start = s;
          }
        }
        if (endDate) {
          const e = new Date(endDate);
          if (!isNaN(e.getTime())) {
            e.setHours(23, 59, 59, 999);
            customConditions.lte = e;
            end = e;
          }
        }
        if (Object.keys(customConditions).length > 0) {
          where.created_date = customConditions;
        }
      }
    } else {
      const customConditions = {};
      if (startDate) {
        const s = new Date(startDate);
        if (!isNaN(s.getTime())) {
          s.setHours(0, 0, 0, 0);
          customConditions.gte = s;
          start = s;
        }
      }
      if (endDate) {
        const e = new Date(endDate);
        if (!isNaN(e.getTime())) {
          e.setHours(23, 59, 59, 999);
          customConditions.lte = e;
          end = e;
        }
      }
      if (Object.keys(customConditions).length > 0) {
        where.created_date = customConditions;
      }
    }

    // 3. Fetch call histories sorted chronologically (lean select to prevent OOM & excessive DB egress)
    const callHistories = await prisma.callHistory.findMany({
      where,
      select: {
        id: true,
        call_id: true,
        agent_id: true,
        contact_id: true,
        contact_number: true,
        status: true,
        duration: true,
        meaningful_conversation: true,
        extracted_entities: true,
        created_date: true,
        agent: {
          select: {
            id: true,
            agent_name: true
          }
        }
      },
      orderBy: {
        created_date: 'asc'
      }
    });

    // 4. Calculate aggregates based on dynamic goal parameter configuration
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

    let goalLabel = 'Goal Achieved';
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

    // Compile overall agent stats (regardless of agent filter)
    const agentStatsMap = {};

    // Initialize primary campaign agent in the stats map if they exist
    if (campaign.agent) {
      agentStatsMap[campaign.agent.id] = {
        id: campaign.agent.id,
        name: campaign.agent.agent_name,
        provider: 'Vistara AI',
        initiated: 0,
        connected: 0,
        failed: 0,
        meaningful: 0,
        appointmentsBooked: 0,
        totalDuration: 0,
        avgDuration: 0
      };
    }

    callHistories.forEach(c => {
      const aId = c.agent_id || 'system';
      if (!agentStatsMap[aId]) {
        agentStatsMap[aId] = {
          id: aId,
          name: c.agent ? c.agent.agent_name : (aId === 'system' ? 'System / API' : 'Deleted Agent'),
          provider: 'Vistara AI',
          initiated: 0,
          connected: 0,
          failed: 0,
          meaningful: 0,
          appointmentsBooked: 0,
          totalDuration: 0,
          avgDuration: 0
        };
      }

      const stats = agentStatsMap[aId];
      stats.initiated++;

      const isConnected = c.status === 'CONNECTED' || c.status === 'COMPLETED';
      if (isConnected) {
        stats.connected++;
        stats.totalDuration += c.duration || 0;
      } else if (['FAILED', 'FAILED_DND', 'BUSY', 'NO_ANSWER', 'CANCELED'].includes(c.status)) {
        stats.failed++;
      }

      const ent = c.extracted_entities;
      const appt = ent && typeof ent === 'object' ? ent[goalKey] : null;
      if (isGoalAchieved(appt)) {
        if (!stats.bookedContactsSet) stats.bookedContactsSet = new Set();
        stats.bookedContactsSet.add(c.contact_id || c.contact_number);
        stats.appointmentsBooked = stats.bookedContactsSet.size;
      }

      const meaningful = c.meaningful_conversation !== undefined && c.meaningful_conversation !== null ? c.meaningful_conversation : (ent && typeof ent === 'object' ? ent.meaningful_conversation : null);
      const isMeaningful = meaningful === 'true' || meaningful === true;
      if (isMeaningful) {
        stats.meaningful++;
      }
    });

    const agentPerformance = Object.values(agentStatsMap).map(stats => {
      stats.avgDuration = stats.connected > 0 ? Math.round(stats.totalDuration / stats.connected) : 0;
      return stats;
    });

    const agentsList = Object.values(agentStatsMap).map(stats => ({
      id: stats.id,
      name: stats.name
    }));

    // Filter callHistories in-memory if agent filter is active
    const filteredCallHistories = agentId && agentId !== 'All'
      ? callHistories.filter(c => (c.agent_id || 'system') === agentId)
      : callHistories;

    const totalCallsInitiated = filteredCallHistories.length;
    const connectedCalls = filteredCallHistories.filter(
      c => c.status === 'CONNECTED' || c.status === 'COMPLETED'
    );
    const totalConnectedCalls = connectedCalls.length;
    const connectedContactIds = new Set(
      connectedCalls.map(c => c.contact_id || c.contact_number)
    );
    const totalCallsConnected = connectedContactIds.size;
    const totalCallsFailed = filteredCallHistories.filter(
      c => ['FAILED', 'FAILED_DND', 'BUSY', 'NO_ANSWER', 'CANCELED'].includes(c.status)
    ).length;

    const bookedContactIds = new Set();
    filteredCallHistories.forEach(c => {
      const ent = c.extracted_entities;
      if (!ent || typeof ent !== 'object') return;
      if (isGoalAchieved(ent[goalKey])) {
        bookedContactIds.add(c.contact_id || c.contact_number);
      }
    });
    const totalAppointmentsBooked = bookedContactIds.size;

    const totalMeaningfulConversations = filteredCallHistories.filter(c => {
      const ent = c.extracted_entities;
      const meaningful = c.meaningful_conversation !== undefined && c.meaningful_conversation !== null ? c.meaningful_conversation : (ent && typeof ent === 'object' ? ent.meaningful_conversation : null);
      return meaningful === 'true' || meaningful === true;
    }).length;

    // Calculate total campaign cost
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

    const callIds = filteredCallHistories
      .map(c => c.call_id)
      .filter(Boolean);

    const walletTxMap = new Map();
    if (callIds.length > 0) {
      const walletTxs = await prisma.walletTransaction.findMany({
        where: {
          type: 'DEDUCTION',
          referenceId: { in: callIds }
        },
        select: {
          referenceId: true,
          amount: true
        }
      });
      walletTxs.forEach(tx => {
        if (tx.referenceId) {
          walletTxMap.set(tx.referenceId, (walletTxMap.get(tx.referenceId) || 0) + Math.abs(tx.amount || 0));
        }
      });
    }

    const callDurationByCallId = new Map();
    filteredCallHistories.forEach(ch => {
      if (ch.call_id) {
        callDurationByCallId.set(ch.call_id, (callDurationByCallId.get(ch.call_id) || 0) + (ch.duration || 0));
      }
    });

    let totalCampaignCost = 0;
    const processedCallIds = new Set();
    filteredCallHistories.forEach(c => {
      if (c.call_id) {
        if (processedCallIds.has(c.call_id)) return;
        processedCallIds.add(c.call_id);

        if (walletTxMap.has(c.call_id)) {
          totalCampaignCost += walletTxMap.get(c.call_id);
        } else {
          const totalDuration = callDurationByCallId.get(c.call_id) || 0;
          const chargedMinutes = Math.ceil(totalDuration / 60);
          totalCampaignCost += chargedMinutes * ratePerMinute;
        }
      } else {
        const durationInSeconds = c.duration || 0;
        const chargedMinutes = Math.ceil(durationInSeconds / 60);
        totalCampaignCost += chargedMinutes * ratePerMinute;
      }
    });

    // Compile dynamic goal values breakdown/division
    const goalValuesDistribution = {};
    filteredCallHistories.forEach(c => {
      const ent = c.extracted_entities;
      if (ent && typeof ent === 'object') {
        let val = ent[goalKey];
        if (val !== undefined && val !== null && val !== '') {
          val = String(val).trim();
          if (val.toLowerCase() === 'true' || val.toLowerCase() === 'yes') val = 'Yes';
          else if (val.toLowerCase() === 'false' || val.toLowerCase() === 'no') val = 'No';
          goalValuesDistribution[val] = (goalValuesDistribution[val] || 0) + 1;
        }
      }
    });

    // 4.5 Compute Outcome Status Distribution (Based on Total Contacts)
    const statusDistribution = {
      CONNECTED: 0,
      CALLBACK_SCHEDULED: 0,
      RETRY_SCHEDULED: 0,
      BUSY: 0,
      NO_ANSWER: 0,
      CANCELED: 0,
      FAILED: 0,
      FAILED_DND: 0,
      INITIATED: 0,
      QUEUED: 0
    };

    const campaignContacts = await prisma.contact.findMany({
      where: {
        campaign_id: id,
        is_deleted: false
      },
      select: {
        id: true,
        number: true,
        status: true
      }
    });

    const callsByContactId = new Map();
    const callsByNumber = new Map();
    filteredCallHistories.forEach(c => {
      if (c.contact_id) {
        if (!callsByContactId.has(c.contact_id)) callsByContactId.set(c.contact_id, []);
        callsByContactId.get(c.contact_id).push(c);
      }
      if (c.contact_number) {
        const digits = String(c.contact_number).replace(/\D/g, '').slice(-10);
        if (digits) {
          if (!callsByNumber.has(digits)) callsByNumber.set(digits, []);
          callsByNumber.get(digits).push(c);
        }
      }
    });

    if (campaignContacts.length > 0) {
      campaignContacts.forEach(contact => {
        const rawStatus = (contact.status || '').toUpperCase();
        if (rawStatus === 'CALLBACK_SCHEDULED' || rawStatus === 'RETRY_SCHEDULED') {
          statusDistribution.CALLBACK_SCHEDULED++;
          return;
        }

        const digits = String(contact.number || '').replace(/\D/g, '').slice(-10);
        const relatedCalls = callsByContactId.get(contact.id) || (digits ? callsByNumber.get(digits) : null) || [];

        if (relatedCalls.length > 0) {
          const hasConnected = relatedCalls.some(c => {
            const s = (c.status || '').toUpperCase();
            return s === 'CONNECTED' || s === 'COMPLETED';
          });

          if (hasConnected) {
            statusDistribution.CONNECTED++;
          } else {
            const lastCall = relatedCalls[relatedCalls.length - 1];
            let status = (lastCall.status || 'FAILED').toUpperCase();
            if (status === 'COMPLETED') status = 'CONNECTED';
            if (status === 'CANCELLED') status = 'CANCELED';
            if (statusDistribution[status] !== undefined) {
              statusDistribution[status]++;
            } else {
              statusDistribution[status] = (statusDistribution[status] || 0) + 1;
            }
          }
        } else {
          let status = 'INITIATED';
          if (rawStatus === 'QUEUED' || rawStatus === 'NOT_YET_CALLED') {
            status = 'QUEUED';
          } else if (rawStatus === 'CONNECTED' || rawStatus === 'COMPLETED') {
            status = 'CONNECTED';
          } else if (rawStatus === 'BUSY' || rawStatus === 'NO_ANSWER' || rawStatus === 'FAILED' || rawStatus === 'FAILED_DND' || rawStatus === 'CANCELED') {
            status = rawStatus;
          }
          statusDistribution[status]++;
        }
      });
    } else {
      // Fallback: Group calls by unique contact if campaignContacts list is empty
      const contactGroupMap = new Map();
      filteredCallHistories.forEach(c => {
        const key = c.contact_id || (c.contact_number ? String(c.contact_number).replace(/\D/g, '').slice(-10) : c.id);
        if (!contactGroupMap.has(key)) contactGroupMap.set(key, []);
        contactGroupMap.get(key).push(c);
      });
      for (const callList of contactGroupMap.values()) {
        const hasConnected = callList.some(c => {
          const s = (c.status || '').toUpperCase();
          return s === 'CONNECTED' || s === 'COMPLETED';
        });
        if (hasConnected) {
          statusDistribution.CONNECTED++;
        } else {
          const lastCall = callList[callList.length - 1];
          let status = (lastCall.status || 'FAILED').toUpperCase();
          if (status === 'COMPLETED') status = 'CONNECTED';
          if (status === 'CANCELLED') status = 'CANCELED';
          if (statusDistribution[status] !== undefined) {
            statusDistribution[status]++;
          } else {
            statusDistribution[status] = (statusDistribution[status] || 0) + 1;
          }
        }
      }
    }

    // 4.6 Compute Call Duration Distribution
    const durationDistribution = {
      under15s: 0,
      from15sTo60s: 0,
      from1mTo3m: 0,
      over3m: 0
    };
    filteredCallHistories.forEach(c => {
      if (c.status === 'CONNECTED' || c.status === 'COMPLETED') {
        const d = c.duration || 0;
        if (d < 15) {
          durationDistribution.under15s++;
        } else if (d <= 60) {
          durationDistribution.from15sTo60s++;
        } else if (d <= 180) {
          durationDistribution.from1mTo3m++;
        } else {
          durationDistribution.over3m++;
        }
      }
    });

    // 4.7 Compute Hourly Performance (adjusted for client timezone offset)
    const rawOffset = req.query.timezoneOffset ? parseInt(req.query.timezoneOffset, 10) : 0;
    const offsetMinutes = isNaN(rawOffset) ? 0 : rawOffset;
    const hourlyMap = {};
    for (let h = 0; h < 24; h++) {
      hourlyMap[h] = { hour: h, initiated: 0, connected: 0 };
    }

    filteredCallHistories.forEach(c => {
      if (!c.created_date) return;
      const cDate = new Date(c.created_date);
      if (isNaN(cDate.getTime())) return;

      // Convert to client local time
      const localTime = new Date(cDate.getTime() - (offsetMinutes * 60000));
      const hour = localTime.getUTCHours();
      if (hourlyMap[hour]) {
        hourlyMap[hour].initiated++;
        if (c.status === 'CONNECTED' || c.status === 'COMPLETED') {
          hourlyMap[hour].connected++;
        }
      }
    });

    const hourlyPerformance = Object.keys(hourlyMap)
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
      .map(k => hourlyMap[k]);

    // 5. Generate Date-wise analytics
    // Fallbacks if start or end are still missing or invalid
    if (!start || isNaN(new Date(start).getTime()) || !end || isNaN(new Date(end).getTime())) {
      if (callHistories.length > 0) {
        const firstDate = new Date(callHistories[0].created_date);
        const lastDate = new Date(callHistories[callHistories.length - 1].created_date);
        start = !isNaN(firstDate.getTime()) ? firstDate : new Date();
        end = !isNaN(lastDate.getTime()) ? lastDate : new Date();
      } else {
        end = new Date();
        start = new Date();
        start.setDate(start.getDate() - 6);
      }
    }

    // Set boundary hours safely
    start = new Date(start);
    start.setHours(0, 0, 0, 0);
    end = new Date(end);
    end.setHours(23, 59, 59, 999);

    if (start > end) {
      const temp = start;
      start = end;
      end = temp;
    }

    // Generate date map
    const dateMap = {};
    const curr = new Date(start);
    let safety = 0;
    while (curr <= end && safety < 366) {
      const key = curr.toISOString().split('T')[0];
      dateMap[key] = {
        date: key,
        initiated: 0,
        connected: 0,
        failed: 0,
        appointmentsBooked: 0,
        meaningful: 0
      };
      curr.setDate(curr.getDate() + 1);
      safety++;
    }

    // Populate counts
    filteredCallHistories.forEach(c => {
      if (!c.created_date) return;
      const cDate = new Date(c.created_date);
      if (isNaN(cDate.getTime())) return;

      const key = cDate.toISOString().split('T')[0];

      // Ensure the key exists in our map (in case it lies slightly outside bounds due to timezone mapping)
      if (!dateMap[key]) {
        dateMap[key] = {
          date: key,
          initiated: 0,
          connected: 0,
          failed: 0,
          appointmentsBooked: 0,
          meaningful: 0
        };
      }

      dateMap[key].initiated++;
      if (c.status === 'CONNECTED' || c.status === 'COMPLETED') {
        dateMap[key].connected++;
      } else if (['FAILED', 'FAILED_DND', 'BUSY', 'NO_ANSWER', 'CANCELED'].includes(c.status)) {
        dateMap[key].failed++;
      }

      const ent = c.extracted_entities;
      const appt = ent && typeof ent === 'object' ? ent[goalKey] : null;
      if (isGoalAchieved(appt)) {
        dateMap[key].appointmentsBooked++;
      }

      const meaningful = c.meaningful_conversation !== undefined && c.meaningful_conversation !== null ? c.meaningful_conversation : (ent && typeof ent === 'object' ? ent.meaningful_conversation : null);
      const isMeaningful = meaningful === 'true' || meaningful === true;
      if (isMeaningful) {
        dateMap[key].meaningful++;
      }
    });

    const dateWise = Object.keys(dateMap)
      .sort()
      .map(k => dateMap[k]);

    const totalContactsCountInDb = await prisma.contact.count({
      where: {
        campaign_id: id,
        is_deleted: false
      }
    });

    return Responder.success(res, {
      summary: {
        totalContacts: totalContactsCountInDb > 0 ? totalContactsCountInDb : (campaign.total_contacts || 0),
        totalCallsInitiated,
        totalConnectedCalls,
        totalCallsConnected,
        totalCallsFailed,
        totalAppointmentsBooked,
        totalGoalsAchieved: totalAppointmentsBooked,
        totalMeaningfulConversations,
        totalCampaignCost,
        goalKey,
        goalLabel,
        pendingCallbacksCount: statusDistribution.CALLBACK_SCHEDULED || 0,
        pendingRetriesCount: statusDistribution.RETRY_SCHEDULED || 0,
        nextScheduledAttempt: await (async () => {
          if ((statusDistribution.CALLBACK_SCHEDULED || 0) > 0 || (statusDistribution.RETRY_SCHEDULED || 0) > 0) {
            return await prisma.contact.findFirst({
              where: {
                campaign_id: id,
                is_deleted: false,
                is_called: false,
                status: { in: ['CALLBACK_SCHEDULED', 'RETRY_SCHEDULED'] },
                next_attempt_at: { not: null }
              },
              orderBy: { next_attempt_at: 'asc' },
              select: { next_attempt_at: true, status: true }
            });
          }
          return null;
        })()
      },
      goalValuesDistribution,
      statusDistribution,
      durationDistribution,
      hourlyPerformance,
      dateWise,
      agentPerformance,
      agentsList
    });
  } catch (error) {
    console.error('Error fetching campaign analytics:', error.message);
    return Responder.error(res, 'Failed to fetch campaign analytics.');
  }
};

// GET /api/campaign/:id/workflow-results - Get Campaign Workflow Execution Results
const getCampaignWorkflowResults = async (req, res) => {
  try {
    const { id } = req.params;

    const campaignWhere = { id, is_deleted: false };
    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      campaignWhere.org_id = req.user.org_id;
    }

    const campaign = await prisma.campaign.findFirst({
      where: campaignWhere,
      include: { workflow: true }
    });

    if (!campaign) {
      return Responder.notFound(res, 'Campaign not found.');
    }

    if (!campaign.workflow_enabled || !campaign.workflow_id) {
      return Responder.badRequest(res, 'Workflow is not enabled for this campaign.');
    }

    if (req.query.export === 'csv' || req.query.export === 'workflow-csv' || req.query.export === 'excel' || req.query.export === 'xlsx') {
      return exportWorkflowCampaignExcel(req, res);
    }

    const [states, totalCampaignContactsCount] = await Promise.all([
      prisma.contactWorkflowState.findMany({
        where: { campaign_id: id },
        include: {
          contact: {
            select: {
              id: true,
              name: true,
              number: true,
              status: true,
              additional_context: true
            }
          }
        },
        orderBy: { updated_at: 'desc' }
      }),
      prisma.contact.count({
        where: { campaign_id: id, is_deleted: false }
      })
    ]);

    const totalContacts = Math.max(states.length, totalCampaignContactsCount, campaign.total_contacts || 0);
    let successful = 0;
    let failed = 0;
    let inProgress = 0;
    let pending = 0;

    const branchResults = {};
    const agentResults = {};

    const nodes = Array.isArray(campaign.workflow?.nodes) ? campaign.workflow.nodes : [];
    const nodeMap = {};
    nodes.forEach(n => {
      nodeMap[n.id] = n.data?.label || n.label || n.type || n.id;
    });

    const contactPaths = states.map(s => {
      const st = String(s.status || '').toUpperCase();
      if (st === 'SUCCESS') successful++;
      else if (st === 'FAILED' || st === 'NOT_CONNECTED') failed++;
      else if (st === 'IN_PROGRESS' || st === 'INITIATED') inProgress++;
      else pending++;

      const rawHistory = Array.isArray(s.execution_history) ? s.execution_history : [];
      const history = rawHistory.map(h => ({
        ...h,
        stepName: h.stepName || nodeMap[h.stepId] || h.stepId,
        nextStepName: h.nextStepId ? (nodeMap[h.nextStepId] || h.nextStepId) : undefined
      }));

      history.forEach(h => {
        if (h.branchLabel) {
          branchResults[h.branchLabel] = (branchResults[h.branchLabel] || 0) + 1;
        }
        if (h.agentId) {
          agentResults[h.agentId] = (agentResults[h.agentId] || 0) + 1;
        }
      });

      if (s.final_outcome) {
        branchResults[s.final_outcome] = (branchResults[s.final_outcome] || 0) + 1;
      }

      return {
        id: s.id,
        contact_id: s.contact_id,
        contact_name: s.contact?.name || 'Unknown',
        contact_number: s.contact?.number || '',
        current_step_id: s.current_step_id,
        current_step_name: nodeMap[s.current_step_id] || s.current_step_id || 'Start Entry Point',
        current_agent_id: s.current_agent_id,
        status: s.status,
        next_attempt_at: s.next_attempt_at,
        additional_context: s.contact?.additional_context || {},
        final_outcome: s.final_outcome || '',
        step_attempts: s.step_attempts,
        attempt_count: s.attempt_count,
        execution_history: history,
        updated_at: s.updated_at
      };
    });

    const uninitializedCount = Math.max(0, totalContacts - (successful + failed + inProgress + pending));
    pending += uninitializedCount;

    // Populate agent names in agent_results
    const agentIds = Object.keys(agentResults);
    const agentNameMap = {};
    if (agentIds.length > 0) {
      const agents = await prisma.callAgent.findMany({
        where: { id: { in: agentIds } },
        select: { id: true, agent_name: true }
      });
      agents.forEach(a => {
        agentNameMap[a.id] = a.agent_name;
      });
    }

    const agentWiseResults = {};
    Object.entries(agentResults).forEach(([agId, count]) => {
      const name = agentNameMap[agId] || agId;
      agentWiseResults[name] = (agentWiseResults[name] || 0) + count;
    });

    return Responder.success(res, {
      summary: {
        total_contacts: totalContacts,
        successful,
        failed,
        in_progress: inProgress,
        pending
      },
      branch_results: branchResults,
      agent_results: agentWiseResults,
      contact_paths: contactPaths
    });
  } catch (error) {
    console.error('Error fetching campaign workflow results:', error);
    return Responder.error(res, 'Failed to fetch campaign workflow results.');
  }
};

// GET /api/campaign/:id/export-workflow-csv - Export Workflow Campaign Execution Results as CSV
const exportWorkflowCampaignCSV = async (req, res) => {
  try {
    const { id } = req.params;

    const campaignWhere = { id, is_deleted: false };
    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      campaignWhere.org_id = req.user.org_id;
    }

    const campaign = await prisma.campaign.findFirst({
      where: campaignWhere,
      include: { workflow: true }
    });

    if (!campaign) {
      return Responder.notFound(res, 'Campaign not found.');
    }

    if (!campaign.workflow_enabled || !campaign.workflow_id) {
      return Responder.badRequest(res, 'Workflow is not enabled for this campaign.');
    }

    const [allContacts, states, histories] = await Promise.all([
      prisma.contact.findMany({
        where: { campaign_id: id, is_deleted: false },
        orderBy: { created_date: 'desc' }
      }),
      prisma.contactWorkflowState.findMany({
        where: { campaign_id: id },
        include: { contact: true },
        orderBy: { updated_at: 'desc' }
      }),
      prisma.callHistory.findMany({
        where: { campaign_id: id },
        select: {
          id: true,
          contact_id: true,
          contact_number: true,
          status: true,
          created_date: true
        },
        orderBy: { created_date: 'desc' }
      })
    ]);

    // Map latest call history by contact_id & contact_number
    const latestCallMap = {};
    histories.forEach(h => {
      if (h.contact_id && !latestCallMap[h.contact_id]) {
        latestCallMap[h.contact_id] = h;
      }
      if (h.contact_number && !latestCallMap[h.contact_number]) {
        latestCallMap[h.contact_number] = h;
      }
    });

    // Map node labels from workflow definition
    const nodes = Array.isArray(campaign.workflow?.nodes) ? campaign.workflow.nodes : [];
    const nodeMap = {};
    nodes.forEach(n => {
      nodeMap[n.id] = n.data?.label || n.label || n.type || n.id;
    });

    const stateMapByContactId = {};
    states.forEach(s => {
      if (s.contact_id) {
        stateMapByContactId[s.contact_id] = s;
      }
    });

    const formatDate = (dateVal) => {
      if (!dateVal) return '';
      const d = new Date(dateVal);
      if (isNaN(d.getTime())) return '';
      return d.toISOString().replace('T', ' ').substring(0, 19);
    };

    const formatDuration = (startVal, endVal) => {
      if (!startVal) return '0s';
      const start = new Date(startVal).getTime();
      const end = endVal ? new Date(endVal).getTime() : Date.now();
      if (isNaN(start) || isNaN(end) || end < start) return '0s';
      const seconds = Math.floor((end - start) / 1000);
      const hrs = Math.floor(seconds / 3600);
      const mins = Math.floor((seconds % 3600) / 60);
      const secs = seconds % 60;
      if (hrs > 0) return `${hrs}h ${mins.toString().padStart(2, '0')}m ${secs.toString().padStart(2, '0')}s`;
      if (mins > 0) return `${mins}m ${secs.toString().padStart(2, '0')}s`;
      return `${secs}s`;
    };

    const buildTraversedPath = (historyArray, currentStepId) => {
      if (!Array.isArray(historyArray) || historyArray.length === 0) {
        return nodeMap[currentStepId] || 'Start Entry Point';
      }
      const pathSteps = [];
      historyArray.forEach(entry => {
        const stepName = entry.stepName || nodeMap[entry.stepId] || entry.stepId;
        if (stepName && (pathSteps.length === 0 || pathSteps[pathSteps.length - 1] !== stepName)) {
          pathSteps.push(stepName);
        }
        if (entry.nextStepId) {
          const nextName = nodeMap[entry.nextStepId] || entry.nextStepId;
          if (nextName && nextName !== 'END' && pathSteps[pathSteps.length - 1] !== nextName) {
            pathSteps.push(nextName);
          }
        }
      });
      return pathSteps.join(' -> ');
    };

    const headers = [
      'Contact Name',
      'Phone Number',
      'Status',
      'Final Outcome',
      'Attempts',
      'Current Step',
      'Next Scheduled Trigger',
      'Traversed Path',
      'Last Call Status',
      'Extracted Variables',
      'Started At',
      'Last Updated',
      'Completed At',
      'Duration'
    ];

    const escapeCsvCell = (val) => {
      if (val === null || val === undefined) return '""';
      const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };

    const rows = allContacts.map(contact => {
      const state = stateMapByContactId[contact.id];
      const latestCall = latestCallMap[contact.id] || latestCallMap[contact.number] || null;

      const name = contact.name || 'Unknown';
      const phone = contact.number || '';
      const status = state ? state.status : (contact.is_called ? 'CALLED' : 'NOT_YET_CALLED');
      const isTerminal = status === 'SUCCESS' || status === 'COMPLETED' || status === 'FAILED';

      const finalOutcome = isTerminal ? (state?.final_outcome || (status === 'SUCCESS' ? 'Workflow Completed Successfully' : 'Workflow Finished')) : (state?.final_outcome || '');
      const attempts = state ? state.attempt_count : (contact.attempts || 0);

      let currentStep = 'Start Entry Point';
      if (state?.current_step_id) {
        currentStep = nodeMap[state.current_step_id] || state.current_step_id;
      }
      if (isTerminal && (!currentStep || currentStep === 'Start Entry Point')) {
        currentStep = 'End Flow';
      }

      const nextScheduledTrigger = state?.next_attempt_at ? formatDate(state.next_attempt_at) : '';
      const traversedPath = state ? buildTraversedPath(state.execution_history, state.current_step_id) : (nodeMap['node_start'] || 'Start Entry Point');
      const lastCallStatus = latestCall?.status || (state?.execution_history?.length ? state.execution_history[state.execution_history.length - 1].reason || '' : '');
      const extractedVariables = contact.additional_context || {};

      const startedAt = formatDate(state?.created_at || contact.created_date);
      const lastUpdated = formatDate(state?.updated_at || contact.updated_date);
      const completedAt = isTerminal ? formatDate(state?.updated_at) : '';

      const duration = formatDuration(state?.created_at || contact.created_date, isTerminal ? state?.updated_at : null);

      return [
        escapeCsvCell(name),
        escapeCsvCell(phone),
        escapeCsvCell(status),
        escapeCsvCell(finalOutcome),
        attempts,
        escapeCsvCell(currentStep),
        escapeCsvCell(nextScheduledTrigger),
        escapeCsvCell(traversedPath),
        escapeCsvCell(lastCallStatus),
        escapeCsvCell(extractedVariables),
        escapeCsvCell(startedAt),
        escapeCsvCell(lastUpdated),
        escapeCsvCell(completedAt),
        escapeCsvCell(duration)
      ];
    });

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="workflow-campaign-${id}-contacts.csv"`);
    return res.status(200).send('\uFEFF' + csvContent);

  } catch (error) {
    console.error('Error generating workflow CSV export:', error);
    return Responder.error(res, 'Failed to export workflow campaign CSV.');
  }
};

// GET /api/campaign/:id/export-workflow-excel - Export Workflow Campaign Execution Results as Excel (.xlsx) matching Nodes.xlsx
const exportWorkflowCampaignExcel = async (req, res) => {
  try {
    const { id } = req.params;

    const campaignWhere = { id, is_deleted: false };
    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      campaignWhere.org_id = req.user.org_id;
    }

    const campaign = await prisma.campaign.findFirst({
      where: campaignWhere,
      include: { workflow: true }
    });

    if (!campaign) {
      return Responder.notFound(res, 'Campaign not found.');
    }

    if (!campaign.workflow_enabled || !campaign.workflow_id) {
      return Responder.badRequest(res, 'Workflow is not enabled for this campaign.');
    }

    // Fetch agents for label and parameter resolution
    const orgAgents = await prisma.callAgent.findMany({
      where: campaign.org_id ? { org_id: campaign.org_id, is_deleted: false } : { is_deleted: false },
      select: { id: true, agent_name: true, parameters: true, goal_key: true, goal_value: true }
    });
    const agentNameMap = {};
    const agentFullMap = {};
    orgAgents.forEach(a => {
      agentNameMap[a.id] = a.agent_name;
      agentFullMap[a.id] = a;
    });

    const [allContacts, states, histories] = await Promise.all([
      prisma.contact.findMany({
        where: { campaign_id: id, is_deleted: false },
        orderBy: { created_date: 'desc' }
      }),
      prisma.contactWorkflowState.findMany({
        where: { campaign_id: id },
        include: { contact: true },
        orderBy: { updated_at: 'desc' }
      }),
      prisma.callHistory.findMany({
        where: { campaign_id: id },
        select: {
          id: true,
          agent_id: true,
          contact_id: true,
          contact_number: true,
          status: true,
          created_date: true,
          recording_url: true,
          duration: true,
          extracted_entities: true
        },
        orderBy: { created_date: 'asc' } // chronological order for call logs and attempt sequencing
      })
    ]);

    // Parse workflow nodes & identify agent nodes
    let rawNodes = [];
    if (Array.isArray(campaign.workflow?.nodes)) {
      rawNodes = campaign.workflow.nodes;
    } else if (typeof campaign.workflow?.nodes === 'string') {
      try { rawNodes = JSON.parse(campaign.workflow.nodes); } catch (e) { rawNodes = []; }
    }
    if (!Array.isArray(rawNodes)) rawNodes = [];

    const nodeMap = {};
    rawNodes.forEach(n => {
      nodeMap[n.id] = n.data?.label || n.label || n.data?.agentName || agentNameMap[n.data?.agent_id] || n.type || n.id;
    });

    // Filter agent nodes in workflow
    const agentNodes = rawNodes.filter(n => n && (n.type === 'agent' || n.type === 'AGENT'));
    if (agentNodes.length === 0) {
      agentNodes.push({
        id: 'agent_node_default',
        data: { label: 'Agent 1' }
      });
    }

    // Helper to filter out system / internal entity keys
    const isExcludedExportEntity = (key) => {
      if (!key) return true;
      const normalized = String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
      return (
        normalized === 'answers' ||
        normalized === 'tenantid' ||
        normalized === 'userturns' ||
        normalized === 'customermobile' ||
        normalized === 'contactid' ||
        normalized === 'appcallid' ||
        normalized === 'campaignid' ||
        normalized === 'lastsyncedat' ||
        normalized === 'lastsyncat' ||
        normalized === 'orgid' ||
        normalized === 'workflowid' ||
        normalized === 'agentid' ||
        normalized === 'userid' ||
        normalized === 'providercallid' ||
        normalized === 'isdirectcall' ||
        normalized === 'istestcall' ||
        normalized === 'duration' ||
        normalized === 'callstatus' ||
        normalized === 'recordingurl' ||
        normalized === 'voicecallsummarydefault' ||
        normalized === 'conversationsummary' ||
        normalized === 'conversationtone' ||
        normalized === 'meaningfulconversation' ||
        normalized === 'customername' ||
        normalized === 'mobilenumber' ||
        normalized === 'phonenumber' ||
        normalized === 'name' ||
        normalized === 'number'
      );
    };

    const formatHeaderLabel = (key) => {
      return String(key)
        .split('_')
        .map(word => {
          if (word === '&') return '&';
          return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(' ');
    };

    // Dynamically discover extracted entity keys per agent node
    const agentEntitiesMap = {};
    agentNodes.forEach(agNode => {
      const agNodeId = agNode.id;
      const agAgentId = agNode.data?.agent_id || agNode.data?.agentId;
      const entityKeysSet = new Set();

      // 1. From agent definition parameters
      const agentObj = agAgentId ? agentFullMap[agAgentId] : null;
      if (agentObj && Array.isArray(agentObj.parameters)) {
        agentObj.parameters.forEach(p => {
          if (p && p.key && !isExcludedExportEntity(p.key)) {
            entityKeysSet.add(p.key);
          }
        });
      }

      // 2. From actual call history extracted_entities
      histories.forEach(h => {
        if (agAgentId && h.agent_id === agAgentId) {
          const ent = h.extracted_entities;
          if (ent && typeof ent === 'object') {
            Object.keys(ent).forEach(k => {
              if (!isExcludedExportEntity(k)) {
                entityKeysSet.add(k);
              }
            });
          }
        }
      });

      agentEntitiesMap[agNodeId] = Array.from(entityKeysSet);
    });

    // Map states by contact_id
    const stateMapByContactId = {};
    states.forEach(s => {
      if (s.contact_id) {
        stateMapByContactId[s.contact_id] = s;
      }
    });

    // Map contacts by id & number
    const contactMapById = {};
    const contactMapByNumber = {};
    allContacts.forEach(c => {
      contactMapById[c.id] = c;
      if (c.number) {
        const rawNum = String(c.number).trim();
        contactMapByNumber[rawNum] = c;
        const digits = rawNum.replace(/\D/g, '');
        if (digits.length >= 10) {
          contactMapByNumber[digits.slice(-10)] = c;
        }
      }
    });

    // Group call histories by contact
    const callsByContactId = {};
    histories.forEach(h => {
      let cId = h.contact_id;
      if (!cId && h.contact_number) {
        const raw = String(h.contact_number).trim();
        const digits = raw.replace(/\D/g, '');
        const matched = contactMapByNumber[raw] || (digits.length >= 10 ? contactMapByNumber[digits.slice(-10)] : null);
        if (matched) cId = matched.id;
      }
      if (cId) {
        if (!callsByContactId[cId]) callsByContactId[cId] = [];
        callsByContactId[cId].push(h);
      }
    });

    const formatDate = (dateVal) => {
      if (!dateVal) return '';
      const d = new Date(dateVal);
      if (isNaN(d.getTime())) return '';
      return d.toISOString().replace('T', ' ').substring(0, 19);
    };

    const formatDurationSeconds = (seconds) => {
      const sec = Number(seconds) || 0;
      if (sec <= 0) return '0s';
      const hrs = Math.floor(sec / 3600);
      const mins = Math.floor((sec % 3600) / 60);
      const remainingSecs = sec % 60;
      if (hrs > 0) return `${hrs}h ${mins.toString().padStart(2, '0')}m ${remainingSecs.toString().padStart(2, '0')}s`;
      if (mins > 0) return `${mins}m ${remainingSecs.toString().padStart(2, '0')}s`;
      return `${remainingSecs}s`;
    };

    const buildTraversedPath = (historyArray, currentStepId) => {
      if (!Array.isArray(historyArray) || historyArray.length === 0) {
        return nodeMap[currentStepId] || 'Start Entry Point';
      }
      const pathSteps = [];
      historyArray.forEach(entry => {
        const stepName = entry.stepName || nodeMap[entry.stepId] || entry.stepId;
        if (stepName && (pathSteps.length === 0 || pathSteps[pathSteps.length - 1] !== stepName)) {
          pathSteps.push(stepName);
        }
        if (entry.nextStepId) {
          const nextName = nodeMap[entry.nextStepId] || entry.nextStepId;
          if (nextName && nextName !== 'END' && pathSteps[pathSteps.length - 1] !== nextName) {
            pathSteps.push(nextName);
          }
        }
      });
      return pathSteps.join(' -> ');
    };

    // -------------------------------------------------------------
    // SHEET 1: "Workflow Journey" (Matching Nodes.xlsx layout)
    // -------------------------------------------------------------
    const sheet1Rows = [];
    const merges = [];

    // Header Row 1:
    const row1 = ['Customer Data', null, null, null, 'Workflow Outcome', null];
    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }); // A1:D1
    merges.push({ s: { r: 0, c: 4 }, e: { r: 0, c: 5 } }); // E1:F1

    // Header Row 2:
    const row2 = [
      'Name',
      'Mobile No',
      'Vehicle Reg',
      'Model',
      'Workflow Status',
      'Traversed Path'
    ];

    // For each agent node in workflow:
    let currentCol = 6;
    agentNodes.forEach((agNode, idx) => {
      const agEntities = agentEntitiesMap[agNode.id] || [];
      const colCountForAgent = 6 + agEntities.length; // 4 core + outcome + entities + transferred
      const startCol = currentCol;
      const endCol = startCol + colCountForAgent - 1;
      currentCol = endCol + 1;

      merges.push({ s: { r: 0, c: startCol }, e: { r: 0, c: endCol } });

      const nodeTitle = agNode.data?.label || agNode.label || agentNameMap[agNode.data?.agent_id] || `Agent ${idx + 1}`;
      row1.push(nodeTitle);
      for (let i = 1; i < colCountForAgent; i++) {
        row1.push(null);
      }

      row2.push(
        'Final Call Status',
        'Last Call Date',
        'Last Call Recording',
        'Call Duration',
        'Final Agent Outcome',
        ...agEntities.map(k => formatHeaderLabel(k)),
        'Transferred To Node'
      );
    });

    sheet1Rows.push(row1);
    sheet1Rows.push(row2);

    // Populate Data Rows for Sheet 1
    allContacts.forEach(contact => {
      const state = stateMapByContactId[contact.id];
      const contactCalls = callsByContactId[contact.id] || [];
      const rawHistory = Array.isArray(state?.execution_history) ? state.execution_history : [];

      const name = contact.name || 'Unknown';
      const phone = contact.number ? String(contact.number).trim() : '';

      // Extract customer vehicle reg and model from additional_context
      const ctx = contact.additional_context || {};
      const vehicleReg = ctx.vehicle_number || ctx.vehicle_reg || ctx.reg_number || ctx.registration_number || ctx.vehicleno || ctx.vehicle_no || '';
      const model = ctx.vehicle_model || ctx.model || ctx.car_model || ctx.vehicle || '';

      const wfStatus = state ? state.status : (contact.is_called ? 'CALLED' : 'NOT_YET_CALLED');
      const traversedPath = state ? buildTraversedPath(rawHistory, state.current_step_id) : (nodeMap['node_start'] || 'Start Entry Point');

      const dataRow = [
        name,
        phone,
        vehicleReg,
        model,
        wfStatus,
        traversedPath
      ];

      // Build each Agent Node's columns
      agentNodes.forEach(agNode => {
        const agNodeId = agNode.id;
        const agAgentId = agNode.data?.agent_id || agNode.data?.agentId;
        const agEntities = agentEntitiesMap[agNodeId] || [];

        // Filter calls for this agent
        const nodeCalls = contactCalls.filter(c => {
          if (agAgentId && c.agent_id) return c.agent_id === agAgentId;
          if (agNodeId && c.step_id) return c.step_id === agNodeId;
          return agentNodes.length === 1;
        });

        // Filter execution history for this step
        const nodeHistory = rawHistory.filter(h => h.stepId === agNodeId || (agAgentId && h.agentId === agAgentId));

        if (nodeCalls.length === 0 && nodeHistory.length === 0) {
          const isCurrent = state?.current_step_id === agNodeId;
          dataRow.push(
            isCurrent ? (state?.status || 'PENDING') : 'NOT_CALLED',
            '',
            '-',
            '0s',
            isCurrent ? 'Pending Execution' : ''
          );
          agEntities.forEach(() => dataRow.push('-'));
          dataRow.push('-');
          return;
        }

        // 1. Final Call Status (Status of the last attempt)
        const lastCall = nodeCalls.length > 0 ? nodeCalls[nodeCalls.length - 1] : null;
        let finalStatus = lastCall?.status || (nodeHistory.length > 0 ? nodeHistory[nodeHistory.length - 1].status || nodeHistory[nodeHistory.length - 1].reason : 'NOT_CALLED');

        // Check if follow-up missed (smart rollup rule)
        const hasConnectedCallBefore = nodeCalls.some(c => {
          const s = String(c.status || '').toUpperCase();
          return s === 'COMPLETED' || s === 'CONNECTED' || (c.duration && c.duration > 0);
        });
        const lastStatusUpper = String(finalStatus).toUpperCase();
        if (hasConnectedCallBefore && (lastStatusUpper === 'NO_ANSWER' || lastStatusUpper === 'BUSY' || lastStatusUpper === 'FAILED')) {
          finalStatus = `${finalStatus} (Follow-up Missed)`;
        }

        // 2. Last Call Date
        const lastCallDate = lastCall ? formatDate(lastCall.created_date) : (nodeHistory.length > 0 ? formatDate(nodeHistory[nodeHistory.length - 1].timestamp) : '');

        // 3. Last Call Recording (Smart Rollup: prioritize connected call with recording)
        let recordingUrl = '-';
        for (let i = nodeCalls.length - 1; i >= 0; i--) {
          if (nodeCalls[i].recording_url) {
            recordingUrl = nodeCalls[i].recording_url;
            break;
          }
        }

        // 4. Call Duration (Sum of duration of calls)
        let totalDurationSec = 0;
        nodeCalls.forEach(c => {
          const d = Number(c.duration);
          if (!isNaN(d) && d > 0) totalDurationSec += d;
        });
        const callDurationStr = formatDurationSeconds(totalDurationSec);

        // 5. Final Agent Outcome
        let outcome = '';
        if (nodeHistory.length > 0) {
          const lastHist = nodeHistory[nodeHistory.length - 1];
          outcome = lastHist.finalOutcome || lastHist.reason || lastHist.branchLabel || '';
        }
        if (!outcome && lastCall?.extracted_entities) {
          const ent = lastCall.extracted_entities;
          outcome = ent.appointment_booked || ent.appointment_status || ent.interested || ent.conversation_tone || '';
        }
        if (!outcome && hasConnectedCallBefore && lastStatusUpper.includes('NO_ANSWER')) {
          outcome = 'Follow-up Unanswered';
        }

        // 6. Dynamic Extracted Entities Values for this Agent
        const entityValues = agEntities.map(key => {
          let val = '';
          for (let i = nodeCalls.length - 1; i >= 0; i--) {
            const ent = nodeCalls[i].extracted_entities;
            if (ent && ent[key] !== undefined && ent[key] !== null) {
              val = formatExportEntityValue(key, ent[key]);
              break;
            }
          }
          if (!val && contact.additional_context && contact.additional_context[key] !== undefined && contact.additional_context[key] !== null) {
            val = formatExportEntityValue(key, contact.additional_context[key]);
          }
          return val !== '' ? val : '-';
        });

        // 7. Transferred To Node
        let transferredTo = '-';
        if (nodeHistory.length > 0) {
          const lastHist = nodeHistory[nodeHistory.length - 1];
          if (lastHist.nextStepId) {
            transferredTo = nodeMap[lastHist.nextStepId] || lastHist.nextStepId;
          } else if (lastHist.nextStepName) {
            transferredTo = lastHist.nextStepName;
          } else if (lastHist.status === 'SUCCESS' || state?.status === 'SUCCESS') {
            transferredTo = 'End Flow (Success)';
          } else if (lastHist.status === 'FAILED' || state?.status === 'FAILED') {
            transferredTo = 'End Flow (Failed)';
          }
        }
        if (transferredTo === '-' && state?.current_step_id && state.current_step_id !== agNodeId) {
          transferredTo = nodeMap[state.current_step_id] || state.current_step_id;
        }

        dataRow.push(
          finalStatus,
          lastCallDate,
          recordingUrl,
          callDurationStr,
          outcome,
          ...entityValues,
          transferredTo
        );
      });

      sheet1Rows.push(dataRow);
    });

    // -------------------------------------------------------------
    // SHEET 2: "Call Logs (All Attempts)"
    // -------------------------------------------------------------
    const sheet2Rows = [
      [
        'Contact Name',
        'Mobile Number',
        'Workflow Step / Agent',
        'Attempt #',
        'Call Status',
        'Call Date',
        'Duration',
        'Recording URL',
        'Disconnection Reason',
        'Conversation Tone',
        'Meaningful Conversation',
        'Summary'
      ]
    ];

    const contactAgentAttemptCount = {};

    histories.forEach(h => {
      const contact = contactMapById[h.contact_id] || (h.contact_number ? contactMapByNumber[h.contact_number] : null);
      const contactName = contact?.name || 'Unknown';
      const contactPhone = h.contact_number || contact?.number || '';

      const agentName = agentNameMap[h.agent_id] || h.agent_id || 'Call Agent';
      const key = `${contactPhone}_${agentName}`;
      contactAgentAttemptCount[key] = (contactAgentAttemptCount[key] || 0) + 1;
      const attemptNum = contactAgentAttemptCount[key];

      const callDate = formatDate(h.created_date);
      const durationStr = formatDurationSeconds(h.duration);
      const recording = h.recording_url || '-';
      const endReason = '';
      const ent = h.extracted_entities || {};
      const tone = h.conversation_tone || ent.conversation_tone || '';

      let meaningful = '';
      const mVal = h.meaningful_conversation !== undefined && h.meaningful_conversation !== null
        ? h.meaningful_conversation
        : ent.meaningful_conversation;
      if (mVal === true || mVal === 'true' || String(mVal).toLowerCase() === 'yes') meaningful = 'Yes';
      else if (mVal === false || mVal === 'false' || String(mVal).toLowerCase() === 'no') meaningful = 'No';

      const summary = h.voice_call_summary_default || ent.voice_call_summary_default || ent.conversation_summary || '';

      sheet2Rows.push([
        contactName,
        contactPhone,
        agentName,
        attemptNum,
        h.status || 'UNKNOWN',
        callDate,
        durationStr,
        recording,
        endReason,
        tone,
        meaningful,
        summary
      ]);
    });

    // -------------------------------------------------------------
    // Build Excel Workbook using SheetJS (XLSX)
    // -------------------------------------------------------------
    const wb = XLSX.utils.book_new();

    // 1. Convert sheet1Rows to Sheet
    const ws1 = XLSX.utils.aoa_to_sheet(sheet1Rows);
    ws1['!merges'] = merges;

    // Set column widths for Sheet 1
    const colWidthsSheet1 = [
      { wch: 22 }, // Name
      { wch: 18 }, // Mobile No
      { wch: 16 }, // Vehicle Reg
      { wch: 18 }, // Model
      { wch: 18 }, // Workflow Status
      { wch: 30 }  // Traversed Path
    ];
    agentNodes.forEach(agNode => {
      const agEntities = agentEntitiesMap[agNode.id] || [];
      colWidthsSheet1.push(
        { wch: 22 }, // Final Call Status
        { wch: 20 }, // Last Call Date
        { wch: 35 }, // Last Call Recording
        { wch: 14 }, // Call Duration
        { wch: 25 }  // Final Agent Outcome
      );
      agEntities.forEach(() => {
        colWidthsSheet1.push({ wch: 22 }); // Extracted Entity column
      });
      colWidthsSheet1.push(
        { wch: 25 }  // Transferred To Node
      );
    });
    ws1['!cols'] = colWidthsSheet1;

    // Apply native AutoFilter and format Mobile Number as text ('s')
    if (ws1['!ref']) {
      const range1 = XLSX.utils.decode_range(ws1['!ref']);
      ws1['!autofilter'] = {
        ref: XLSX.utils.encode_range({
          s: { r: 1, c: 0 },
          e: { r: range1.e.r, c: range1.e.c }
        })
      };
      for (let R = 2; R <= range1.e.r; ++R) {
        const cellAddress = XLSX.utils.encode_cell({ r: R, c: 1 }); // Column B = Mobile No
        if (ws1[cellAddress]) {
          ws1[cellAddress].t = 's';
          ws1[cellAddress].z = '@';
        }
      }
    }

    // 2. Convert sheet2Rows to Sheet
    const ws2 = XLSX.utils.aoa_to_sheet(sheet2Rows);
    ws2['!cols'] = [
      { wch: 22 }, // Contact Name
      { wch: 18 }, // Mobile Number
      { wch: 22 }, // Workflow Step / Agent
      { wch: 12 }, // Attempt #
      { wch: 16 }, // Call Status
      { wch: 20 }, // Call Date
      { wch: 14 }, // Duration
      { wch: 35 }, // Recording URL
      { wch: 22 }, // Disconnection Reason
      { wch: 18 }, // Conversation Tone
      { wch: 15 }, // Meaningful Conversation
      { wch: 45 }  // Summary
    ];

    // Apply native AutoFilter on Sheet 2 and format Mobile Number as text ('s')
    if (ws2['!ref']) {
      const range2 = XLSX.utils.decode_range(ws2['!ref']);
      ws2['!autofilter'] = {
        ref: XLSX.utils.encode_range({
          s: { r: 0, c: 0 },
          e: { r: range2.e.r, c: range2.e.c }
        })
      };
      for (let R = 1; R <= range2.e.r; ++R) {
        const cellAddress = XLSX.utils.encode_cell({ r: R, c: 1 }); // Column B = Mobile Number
        if (ws2[cellAddress]) {
          ws2[cellAddress].t = 's';
          ws2[cellAddress].z = '@';
        }
      }
    }

    XLSX.utils.book_append_sheet(wb, ws1, 'Workflow Journey');
    XLSX.utils.book_append_sheet(wb, ws2, 'Call Logs (All Attempts)');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="workflow-campaign-${id}-contacts.xlsx"`);
    return res.status(200).send(buffer);

  } catch (error) {
    console.error('Error generating workflow Excel export:', error);
    return Responder.error(res, 'Failed to export workflow campaign Excel.');
  }
};

module.exports = {
  createCampaign,
  getCampaigns,
  getCampaignById,
  updateCampaign,
  updateCampaignStatus,
  deleteCampaign,
  getCampaignAnalytics,
  getCampaignWorkflowResults,
  exportWorkflowCampaignCSV,
  exportWorkflowCampaignExcel
};
