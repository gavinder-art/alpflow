const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const { CALL_STATUS } = require('../config/constants');
const Responder = require('../utils/responder');
const xlsx = require('xlsx');

const validateCampaignOwnership = async (campaignIds, user) => {
  if (!user || user.role === 'SUPERADMIN') return true;
  if (!campaignIds || campaignIds === 'All') return true;

  let ids = [];
  if (Array.isArray(campaignIds)) {
    ids = campaignIds;
  } else if (typeof campaignIds === 'string' && campaignIds.includes(',')) {
    ids = campaignIds.split(',').map(s => s.trim()).filter(Boolean);
  } else if (typeof campaignIds === 'string') {
    ids = [campaignIds.trim()];
  }

  const cleanIds = ids.filter(id => id !== 'All' && id !== 'test-calls' && id !== 'test_calls' && id !== 'TestCall');
  if (cleanIds.length === 0) return true;

  const where = {
    id: { in: cleanIds },
    org_id: user.org_id,
    is_deleted: false
  };
  if (user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') {
    where.user_id = user.id;
  }
  const campaigns = await prisma.campaign.findMany({
    where,
    select: { id: true }
  });
  return campaigns.length === cleanIds.length;
};

// Helper to resolve Dealer Agent call scope (agent user_id or campaign user_id)
const getUserCallScope = async (user) => {
  if (!user || user.role === 'ADMIN' || user.role === 'SUPERADMIN') {
    return null;
  }
  const userCampaigns = await prisma.campaign.findMany({
    where: { user_id: user.id, is_deleted: false },
    select: { id: true }
  });
  const userCampaignIds = userCampaigns.map(c => c.id);
  const userOrConditions = [
    { agent: { user_id: user.id } },
    { extracted_entities: { path: ['user_id'], equals: user.id } }
  ];
  if (userCampaignIds.length > 0) {
    userOrConditions.push({ campaign_id: { in: userCampaignIds } });
  }
  return userOrConditions;
};

// Helper to construct where clause for call log queries and exports
const buildCallLogsWhere = async (query, orgId, user) => {
  const { campaign_id, agent, status, dateRange, startDate, endDate, search, user_id } = query;

  const where = {};
  if (user && user.role !== 'SUPERADMIN') {
    where.org_id = orgId;
  }

  // 1. Role-Based Scope & User Filter
  if (user && user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') {
    const userScope = await getUserCallScope(user);
    if (userScope) {
      where.OR = userScope;
    }
  } else if (user_id && user_id !== 'All') {
    const selectedUserCampaigns = await prisma.campaign.findMany({
      where: {
        user_id: user_id,
        ...(user && user.role !== 'SUPERADMIN' ? { org_id: orgId } : {}),
        is_deleted: false
      },
      select: { id: true }
    });
    const selectedUserCampaignIds = selectedUserCampaigns.map(c => c.id);

    const userFilterOr = [
      { agent: { user_id: user_id } }
    ];
    if (selectedUserCampaignIds.length > 0) {
      userFilterOr.push({ campaign_id: { in: selectedUserCampaignIds } });
    }
    where.OR = userFilterOr;
  }

  // 1.2 Campaign Filter (supports single ID, comma-separated IDs, or array)
  if (campaign_id && campaign_id !== 'All') {
    let rawIds = [];
    if (Array.isArray(campaign_id)) {
      rawIds = campaign_id;
    } else if (typeof campaign_id === 'string' && campaign_id.includes(',')) {
      rawIds = campaign_id.split(',').map(s => s.trim()).filter(Boolean);
    } else if (typeof campaign_id === 'string') {
      rawIds = [campaign_id.trim()];
    }

    const testCallIdx = rawIds.findIndex(id => id === 'test-calls' || id === 'test_calls' || id === 'TestCall');
    if (testCallIdx !== -1 && rawIds.length === 1) {
      where.campaign_id = null;
      where.extracted_entities = { path: ['is_test_call'], equals: true };
    } else {
      const validCampaignIds = rawIds.filter(id => id !== 'All' && id !== 'test-calls' && id !== 'test_calls' && id !== 'TestCall');
      if (validCampaignIds.length === 1) {
        where.campaign_id = validCampaignIds[0];
      } else if (validCampaignIds.length > 1) {
        where.campaign_id = { in: validCampaignIds };
      }
    }
  }

  // 2. Agent Filter
  if (agent && agent !== 'All') {
    where.agent_id = agent;
  }

  // 2.5 Status Filter
  if (status && status !== 'All') {
    const s = String(status).trim().toUpperCase().replace(/[\s_-]+/g, '');
    if (s === 'CONNECTED' || s === 'COMPLETED') {
      where.status = { in: [CALL_STATUS.CONNECTED, 'COMPLETED', CALL_STATUS.CALLBACK_SCHEDULED] };
    } else if (s === 'CALLBACKSCHEDULED') {
      where.status = CALL_STATUS.CALLBACK_SCHEDULED;
    } else if (s === 'QUEUED') {
      where.status = { in: ['QUEUED', 'NOT_YET_CALLED'] };
    } else if (s === 'INITIATED') {
      where.status = CALL_STATUS.INITIATED;
    } else if (s === 'BUSY') {
      where.status = CALL_STATUS.BUSY;
    } else if (s === 'CANCELLED' || s === 'CANCELED') {
      where.status = CALL_STATUS.CANCELED;
    } else if (s === 'NOANSWER') {
      where.status = { in: [CALL_STATUS.NO_ANSWER, 'NO_ANSWER', 'No_answer', 'no_answer', 'No Answer'] };
    } else if (s === 'FAILEDDND') {
      where.status = CALL_STATUS.FAILED_DND;
    } else if (s === 'FAILED') {
      where.status = CALL_STATUS.FAILED;
    } else {
      where.status = status;
    }
  }

  // 3. Date Range Filter
  if (dateRange && dateRange !== 'All') {
    let start, end;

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
        }
      }
      if (endDate) {
        const e = new Date(endDate);
        if (!isNaN(e.getTime())) {
          e.setHours(23, 59, 59, 999);
          customConditions.lte = e;
        }
      }
      if (Object.keys(customConditions).length > 0) {
        where.created_date = customConditions;
      }
    }
  }

  // 4. Search Filter (Contact Number or Call ID)
  if (search && search.trim() !== '') {
    where.contact_number = search.trim();
  }

  return where;
};

const callListSelect = {
  id: true,
  call_id: true,
  campaign_id: true,
  agent_id: true,
  contact_number: true,
  contact_id: true,
  status: true,
  duration: true,
  recording_url: true,
  meaningful_conversation: true,
  conversation_tone: true,
  created_date: true,
  agent: {
    select: {
      id: true,
      agent_name: true
    }
  }
};

// GET /api/report/calls - Get call logs with filtering and pagination
const getCallLogs = async (req, res) => {
  try {
    if (req.query.campaign_id && req.query.campaign_id !== 'All') {
      const isOwner = await validateCampaignOwnership(req.query.campaign_id, req.user);
      if (!isOwner) {
        return Responder.notFound(res, 'Campaign not found.');
      }
    }

    const where = await buildCallLogsWhere(req.query, req.user.org_id, req.user);

    const isQueued = (req.query.status && String(req.query.status).trim().toUpperCase().replace(/[\s_-]+/g, '') === 'QUEUED');

    if (isQueued) {
      const contactWhere = {
        is_deleted: false,
        status: { in: ['QUEUED', 'NOT_YET_CALLED'] }
      };

      if (req.user && req.user.role !== 'SUPERADMIN' && req.user.org_id) {
        contactWhere.org_id = req.user.org_id;
      }

      if (req.query.campaign_id && req.query.campaign_id !== 'All' && req.query.campaign_id !== 'test-calls') {
        contactWhere.campaign_id = req.query.campaign_id;
      }

      if (req.query.agent && req.query.agent !== 'All') {
        contactWhere.campaign = { agent_id: req.query.agent };
      }

      if (req.user && req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
        contactWhere.campaign = { ...(contactWhere.campaign || {}), user_id: req.user.id };
      } else if (req.query.user_id && req.query.user_id !== 'All') {
        contactWhere.campaign = { ...(contactWhere.campaign || {}), user_id: req.query.user_id };
      }

      if (req.query.search && req.query.search.trim() !== '') {
        contactWhere.number = { contains: req.query.search.trim() };
      }

      if (where.created_date) {
        contactWhere.created_date = where.created_date;
      }

      const mapContactToCallLog = (c) => ({
        id: c.id,
        call_id: null,
        campaign_id: c.campaign_id,
        agent_id: c.campaign?.agent_id || null,
        contact_number: c.number,
        contact_id: c.id,
        status: 'QUEUED',
        duration: 0,
        recording_url: null,
        meaningful_conversation: false,
        conversation_tone: null,
        created_date: c.created_date,
        agent: c.campaign?.agent?.agent_name || 'Automated Agent',
        contact: {
          id: c.id,
          name: c.name,
          status: c.status,
          next_attempt_at: c.next_attempt_at,
          additional_context: c.additional_context
        }
      });

      const page = req.query.page ? parseInt(req.query.page, 10) : null;
      const limit = req.query.limit ? parseInt(req.query.limit, 10) : null;

      if (page && limit) {
        const skip = (page - 1) * limit;
        const [contacts, totalCount] = await Promise.all([
          prisma.contact.findMany({
            where: contactWhere,
            orderBy: { created_date: 'desc' },
            skip,
            take: limit,
            include: {
              campaign: {
                select: {
                  id: true,
                  name: true,
                  agent_id: true,
                  agent: { select: { id: true, agent_name: true } }
                }
              }
            }
          }),
          prisma.contact.count({ where: contactWhere })
        ]);

        return Responder.success(res, {
          data: contacts.map(mapContactToCallLog),
          pagination: {
            total: totalCount,
            page,
            limit,
            totalPages: Math.ceil(totalCount / limit)
          }
        });
      } else {
        const contacts = await prisma.contact.findMany({
          where: contactWhere,
          orderBy: { created_date: 'desc' },
          take: 5000,
          include: {
            campaign: {
              select: {
                id: true,
                name: true,
                agent_id: true,
                agent: { select: { id: true, agent_name: true } }
              }
            }
          }
        });

        return Responder.success(res, contacts.map(mapContactToCallLog));
      }
    }

    const page = req.query.page ? parseInt(req.query.page, 10) : null;
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : null;
    const includeTranscript = req.query.include_transcript === 'true';

    if (page && limit) {
      const skip = (page - 1) * limit;
      const [calls, totalCount] = await Promise.all([
        prisma.callHistory.findMany({
          where,
          ...(includeTranscript
            ? { include: { agent: { select: { id: true, agent_name: true } } } }
            : { select: callListSelect }),
          orderBy: {
            created_date: 'desc'
          },
          skip,
          take: limit
        }),
        prisma.callHistory.count({ where })
      ]);

      const data = calls.map(c => {
        const { agent, ...rest } = c;
        return {
          ...rest,
          agent: agent ? agent.agent_name : 'Automated Agent'
        };
      });

      return Responder.success(res, {
        data,
        pagination: {
          total: totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit)
        }
      });
    } else {
      // Unpaginated fallback with safe lean select and protective cap
      const calls = await prisma.callHistory.findMany({
        where,
        ...(includeTranscript
          ? { include: { agent: { select: { id: true, agent_name: true } } } }
          : { select: callListSelect }),
        orderBy: {
          created_date: 'desc'
        },
        take: 5000 // Defensive upper safeguard
      });

      const data = calls.map(c => {
        const { agent, ...rest } = c;
        return {
          ...rest,
          agent: agent ? agent.agent_name : 'Automated Agent'
        };
      });

      return Responder.success(res, data);
    }
  } catch (error) {
    console.error('Error fetching filtered calls:', error.message);
    return Responder.error(res, 'Failed to retrieve call logs.');
  }
};

const formatHourLabel = (h) => {
  const period = h >= 12 ? 'PM' : 'AM';
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  return `${displayHour} ${period}`;
};

const formatHourlyTrends = (rows, startHour = 9, endHour = 20) => {
  const map = new Map();
  for (const r of rows) {
    const h = parseInt(r.hour, 10);
    map.set(h, {
      callsMade: Number(r.total || 0),
      connected: Number(r.connected || 0),
      failed: Number(r.failed || 0),
      meaningful: Number(r.meaningful || 0)
    });
  }

  const result = [];
  for (let h = startHour; h <= endHour; h++) {
    const existing = map.get(h) || { callsMade: 0, connected: 0, failed: 0, meaningful: 0 };
    result.push({
      date: `Hour ${h}`,
      label: formatHourLabel(h),
      hour: h,
      ...existing
    });
  }
  return result;
};

const aggregateRowsByHour = (rows, startHour = 9, endHour = 20) => {
  const map = new Map();
  for (const r of rows) {
    if (!r.created_date) continue;
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      hour12: false
    }).format(new Date(r.created_date));
    const h = parseInt(hourStr, 10);
    const current = map.get(h) || { callsMade: 0, connected: 0, failed: 0, meaningful: 0 };
    current.callsMade++;
    if (r.status === 'CONNECTED' || r.status === 'COMPLETED') {
      current.connected++;
    } else if (r.status === 'FAILED') {
      current.failed++;
    }
    if (r.meaningful_conversation === true) {
      current.meaningful++;
    }
    map.set(h, current);
  }

  const result = [];
  for (let h = startHour; h <= endHour; h++) {
    const existing = map.get(h) || { callsMade: 0, connected: 0, failed: 0, meaningful: 0 };
    result.push({
      date: `Hour ${h}`,
      label: formatHourLabel(h),
      hour: h,
      ...existing
    });
  }
  return result;
};

const formatDailyTrends = (rows, startDate, endDate) => {
  const map = new Map();
  for (const r of rows) {
    const d = new Date(r.day);
    const key = d.toISOString().split('T')[0];
    map.set(key, {
      callsMade: Number(r.total || 0),
      connected: Number(r.connected || 0),
      failed: Number(r.failed || 0),
      meaningful: Number(r.meaningful || 0)
    });
  }

  let start = startDate ? new Date(startDate) : null;
  let finish = endDate ? new Date(endDate) : new Date();

  if (!start) {
    if (rows.length > 0) {
      start = new Date(rows[0].day);
    } else {
      start = new Date();
      start.setDate(start.getDate() - 7);
    }
  }

  const result = [];
  const curr = new Date(start);
  curr.setUTCHours(0, 0, 0, 0);
  const end = new Date(finish);
  end.setUTCHours(0, 0, 0, 0);

  let safety = 0;
  while (curr <= end && safety < 366) {
    const key = curr.toISOString().split('T')[0];
    const label = curr.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' });
    const existing = map.get(key) || { callsMade: 0, connected: 0, failed: 0, meaningful: 0 };
    result.push({
      date: key,
      label,
      ...existing
    });
    curr.setUTCDate(curr.getUTCDate() + 1);
    safety++;
  }
  return result;
};

const aggregateRowsByDay = (rows, startDate, endDate) => {
  const map = new Map();
  for (const r of rows) {
    if (!r.created_date) continue;
    const d = new Date(r.created_date);
    const key = d.toISOString().split('T')[0];
    const current = map.get(key) || { callsMade: 0, connected: 0, failed: 0, meaningful: 0 };
    current.callsMade++;
    if (r.status === 'CONNECTED' || r.status === 'COMPLETED') {
      current.connected++;
    } else if (r.status === 'FAILED') {
      current.failed++;
    }
    if (r.meaningful_conversation === true) {
      current.meaningful++;
    }
    map.set(key, current);
  }

  let start = startDate ? new Date(startDate) : null;
  let finish = endDate ? new Date(endDate) : new Date();

  if (!start) {
    start = new Date();
    start.setDate(start.getDate() - 7);
  }

  const result = [];
  const curr = new Date(start);
  curr.setUTCHours(0, 0, 0, 0);
  const end = new Date(finish);
  end.setUTCHours(0, 0, 0, 0);

  let safety = 0;
  while (curr <= end && safety < 366) {
    const key = curr.toISOString().split('T')[0];
    const label = curr.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const existing = map.get(key) || { callsMade: 0, connected: 0, failed: 0, meaningful: 0 };
    result.push({
      date: key,
      label,
      ...existing
    });
    curr.setUTCDate(curr.getUTCDate() + 1);
    safety++;
  }
  return result;
};

// GET /api/report/analytics - Blazing-fast PostgreSQL-aggregated summary, status distribution, and daily trends
const getCallAnalytics = async (req, res) => {
  try {
    if (req.query.campaign_id && req.query.campaign_id !== 'All') {
      const isOwner = await validateCampaignOwnership(req.query.campaign_id, req.user);
      if (!isOwner) {
        return Responder.notFound(res, 'Campaign not found.');
      }
    }

    const where = await buildCallLogsWhere(req.query, req.user.org_id, req.user);

    const [totalCalls, statusCounts, durationAgg, toneCounts] = await Promise.all([
      prisma.callHistory.count({ where }),
      prisma.callHistory.groupBy({
        by: ['status'],
        where,
        _count: { _all: true }
      }),
      prisma.callHistory.aggregate({
        where: {
          ...where,
          status: { in: [CALL_STATUS.CONNECTED, 'COMPLETED', CALL_STATUS.CALLBACK_SCHEDULED] },
          duration: { not: null }
        },
        _avg: { duration: true },
        _sum: { duration: true }
      }),
      prisma.callHistory.groupBy({
        by: ['conversation_tone'],
        where: {
          ...where,
          conversation_tone: { not: null }
        },
        _count: { _all: true }
      })
    ]);

    let connectedCalls = 0;
    let initiatedCalls = 0;
    let busyCalls = 0;
    let failedCalls = 0;
    let noAnswerCalls = 0;
    let failedDndCalls = 0;
    let canceledCalls = 0;
    let callbackScheduledCalls = 0;

    const statusDistribution = {
      CONNECTED: 0,
      CALLBACK_SCHEDULED: 0,
      BUSY: 0,
      NO_ANSWER: 0,
      FAILED: 0,
      FAILED_DND: 0,
      CANCELED: 0,
      INITIATED: 0
    };

    for (const s of statusCounts) {
      const st = s.status || 'INITIATED';
      const count = s._count._all || 0;
      if (st === 'CONNECTED' || st === 'COMPLETED' || st === 'CALLBACK_SCHEDULED') {
        connectedCalls += count;
        if (st === 'CALLBACK_SCHEDULED') {
          callbackScheduledCalls += count;
          statusDistribution.CALLBACK_SCHEDULED += count;
        } else {
          statusDistribution.CONNECTED += count;
        }
      } else if (st === 'INITIATED') {
        initiatedCalls += count;
        statusDistribution.INITIATED += count;
      } else if (st === 'BUSY') {
        busyCalls += count;
        statusDistribution.BUSY += count;
      } else if (st === 'FAILED') {
        failedCalls += count;
        statusDistribution.FAILED += count;
      } else if (st === 'NO_ANSWER') {
        noAnswerCalls += count;
        statusDistribution.NO_ANSWER += count;
      } else if (st === 'FAILED_DND') {
        failedDndCalls += count;
        statusDistribution.FAILED_DND += count;
      } else if (st === 'CANCELED' || st === 'CANCELLED') {
        canceledCalls += count;
        statusDistribution.CANCELED += count;
      } else {
        statusDistribution[st] = (statusDistribution[st] || 0) + count;
      }
    }

    const successRate = totalCalls > 0 ? Math.round((connectedCalls / totalCalls) * 100) : 0;
    const avgDuration = Math.round(durationAgg._avg?.duration || 0);
    const totalDuration = Math.round(durationAgg._sum?.duration || 0);

    const summary = {
      totalCalls,
      connectedCalls,
      successRate,
      avgDuration,
      totalDuration,
      initiatedCalls,
      failedCalls,
      busyCalls,
      canceledCalls,
      noAnswerCalls,
      failedDndCalls
    };

    const toneStats = {
      Neutral: 0,
      Happy: 0,
      Cooperative: 0,
      Frustrated: 0,
      Dismissive: 0
    };

    for (const t of toneCounts) {
      const rawTone = String(t.conversation_tone || '').trim().toLowerCase();
      const count = t._count._all || 0;
      if (rawTone === 'neutral') {
        toneStats.Neutral += count;
      } else if (rawTone === 'happy' || rawTone === 'positive') {
        toneStats.Happy += count;
      } else if (rawTone === 'cooperative') {
        toneStats.Cooperative += count;
      } else if (rawTone === 'frustrated' || rawTone === 'negative') {
        toneStats.Frustrated += count;
      } else if (rawTone === 'dismissive') {
        toneStats.Dismissive += count;
      } else {
        toneStats.Neutral += count;
      }
    }

    const isHourly = req.query.dateRange === 'Today' || req.query.dateRange === 'Yesterday';

    let dailyTrends = [];
    if (totalCalls > 0) {
      try {
        const sqlConditions = [];
        if (where.org_id) sqlConditions.push(Prisma.sql`ch.org_id = ${where.org_id}`);
        if (where.campaign_id) {
          if (typeof where.campaign_id === 'string') {
            sqlConditions.push(Prisma.sql`ch.campaign_id = ${where.campaign_id}`);
          } else if (where.campaign_id?.in && Array.isArray(where.campaign_id.in) && where.campaign_id.in.length > 0) {
            sqlConditions.push(Prisma.sql`ch.campaign_id IN (${Prisma.join(where.campaign_id.in)})`);
          }
        }
        if (where.agent_id) sqlConditions.push(Prisma.sql`ch.agent_id = ${where.agent_id}`);
        if (where.contact_number) sqlConditions.push(Prisma.sql`ch.contact_number = ${where.contact_number}`);
        if (where.created_date?.gte) sqlConditions.push(Prisma.sql`ch.created_date >= ${where.created_date.gte}`);
        if (where.created_date?.lte) sqlConditions.push(Prisma.sql`ch.created_date <= ${where.created_date.lte}`);
        if (where.status) {
          if (typeof where.status === 'string') {
            sqlConditions.push(Prisma.sql`ch.status = ${where.status}`);
          } else if (where.status.in && Array.isArray(where.status.in)) {
            sqlConditions.push(Prisma.sql`ch.status IN (${Prisma.join(where.status.in)})`);
          }
        }
        if (where.NOT) {
          sqlConditions.push(Prisma.sql`NOT (ch.campaign_id IS NULL AND (ch.extracted_entities->>'is_test_call')::boolean = true)`);
        } else if (where.extracted_entities?.path?.[0] === 'is_test_call') {
          sqlConditions.push(Prisma.sql`ch.campaign_id IS NULL AND (ch.extracted_entities->>'is_test_call')::boolean = true`);
        }
        if (where.OR && Array.isArray(where.OR) && where.OR.length > 0) {
          const orParts = [];
          for (const cond of where.OR) {
            if (cond.campaign_id?.in && Array.isArray(cond.campaign_id.in) && cond.campaign_id.in.length > 0) {
              orParts.push(Prisma.sql`ch.campaign_id IN (${Prisma.join(cond.campaign_id.in)})`);
            }
            if (cond.agent?.user_id) {
              orParts.push(Prisma.sql`ca.user_id = ${cond.agent.user_id}`);
            }
          }
          if (orParts.length > 0) {
            sqlConditions.push(Prisma.sql`(${Prisma.join(orParts, ' OR ')})`);
          }
        }

        const whereClause = sqlConditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(sqlConditions, ' AND ')}` : Prisma.empty;
        if (isHourly) {
          const rows = await prisma.$queryRaw`
            SELECT 
              EXTRACT(HOUR FROM timezone('Asia/Kolkata', timezone('UTC', ch.created_date)))::int as hour,
              COUNT(*)::int as total,
              COUNT(*) FILTER (WHERE ch.status IN ('CONNECTED', 'COMPLETED'))::int as connected,
              COUNT(*) FILTER (WHERE ch.status = 'FAILED')::int as failed,
              COUNT(*) FILTER (WHERE ch.meaningful_conversation = true)::int as meaningful
            FROM "CallHistory" ch
            LEFT JOIN "CallAgents" ca ON ca.id = ch.agent_id
            ${whereClause}
            GROUP BY hour
            ORDER BY hour ASC
          `;
          dailyTrends = formatHourlyTrends(rows, 9, 20);
        } else {
          const rows = await prisma.$queryRaw`
            SELECT 
              DATE_TRUNC('day', timezone('Asia/Kolkata', timezone('UTC', ch.created_date))) as day,
              COUNT(*)::int as total,
              COUNT(*) FILTER (WHERE ch.status IN ('CONNECTED', 'COMPLETED'))::int as connected,
              COUNT(*) FILTER (WHERE ch.status = 'FAILED')::int as failed,
              COUNT(*) FILTER (WHERE ch.meaningful_conversation = true)::int as meaningful
            FROM "CallHistory" ch
            LEFT JOIN "CallAgents" ca ON ca.id = ch.agent_id
            ${whereClause}
            GROUP BY day
            ORDER BY day ASC
          `;
          dailyTrends = formatDailyTrends(rows, where.created_date?.gte, where.created_date?.lte);
        }
      } catch (sqlErr) {
        console.warn('SQL daily trends fallback to lean findMany:', sqlErr.message);
        const rows = await prisma.callHistory.findMany({
          where,
          select: { created_date: true, status: true, meaningful_conversation: true },
          take: 10000
        });
        dailyTrends = isHourly
          ? aggregateRowsByHour(rows, 9, 20)
          : aggregateRowsByDay(rows, where.created_date?.gte, where.created_date?.lte);
      }
    } else {
      dailyTrends = isHourly
        ? formatHourlyTrends([], 9, 20)
        : formatDailyTrends([], where.created_date?.gte, where.created_date?.lte);
    }

    return Responder.success(res, {
      summary,
      statusDistribution,
      toneStats,
      dailyTrends
    });
  } catch (error) {
    console.error('Error fetching call analytics:', error.message);
    return Responder.error(res, 'Failed to retrieve call analytics.');
  }
};

const escapeCSV = (val) => {
  if (val === null || val === undefined) return '';
  let str = val instanceof Date ? val.toISOString() : String(val);

  // Guard against CSV Injection (Formula Injection)
  if (str.startsWith('=') || str.startsWith('+') || str.startsWith('-') || str.startsWith('@') || str.startsWith('\t') || str.startsWith('\r')) {
    str = `'${str}`;
  }

  str = str.replace(/"/g, '""');
  return `"${str}"`;
};

const formatExportDuration = (seconds) => {
  if (!seconds || isNaN(seconds)) return '0s';
  const num = parseInt(seconds, 10);
  if (num < 60) return `${num}s`;
  const mins = Math.floor(num / 60);
  const secs = num % 60;
  return `${mins}m ${secs}s`;
};

const formatExportDate = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().replace('T', ' ').substring(0, 19);
};

// GET /api/report/calls/export - Export call logs as CSV in batches
const exportCallLogsCsv = async (req, res) => {
  try {
    if (req.query.campaign_id && req.query.campaign_id !== 'All') {
      const isOwner = await validateCampaignOwnership(req.query.campaign_id, req.user);
      if (!isOwner) {
        return Responder.notFound(res, 'Campaign not found.');
      }
    }

    const where = await buildCallLogsWhere(req.query, req.user.org_id, req.user);

    // Fetch campaigns for resolving ID -> name
    const campaigns = await prisma.campaign.findMany({
      where: req.user.role === 'SUPERADMIN' ? { is_deleted: false } : { org_id: req.user.org_id, is_deleted: false }
    });
    const campaignMap = new Map(campaigns.map(c => [c.id, c.name]));

    // Set headers for file transfer streaming
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="call_history_${new Date().toISOString().split('T')[0]}.csv"`);
    res.setHeader('Transfer-Encoding', 'chunked');

    // UTF-8 BOM for Microsoft Excel compatibility
    res.write('\ufeff');

    const isQueued = (req.query.status && String(req.query.status).trim().toUpperCase().replace(/[\s_-]+/g, '') === 'QUEUED');

    const headers = [
      'Date & Time',
      'Contact Number',
      'Campaign',
      'Assigned Agent',
      'Duration',
      'Status'
    ];

    res.write(headers.map(h => escapeCSV(h)).join(',') + '\n');

    if (isQueued) {
      const contactWhere = {
        is_deleted: false,
        status: { in: ['QUEUED', 'NOT_YET_CALLED'] }
      };
      if (req.user && req.user.role !== 'SUPERADMIN' && req.user.org_id) {
        contactWhere.org_id = req.user.org_id;
      }
      if (req.query.campaign_id && req.query.campaign_id !== 'All' && req.query.campaign_id !== 'test-calls') {
        contactWhere.campaign_id = req.query.campaign_id;
      }
      if (req.query.agent && req.query.agent !== 'All') {
        contactWhere.campaign = { agent_id: req.query.agent };
      }
      if (req.user && req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
        contactWhere.campaign = { ...(contactWhere.campaign || {}), user_id: req.user.id };
      } else if (req.query.user_id && req.query.user_id !== 'All') {
        contactWhere.campaign = { ...(contactWhere.campaign || {}), user_id: req.query.user_id };
      }
      if (req.query.search && req.query.search.trim() !== '') {
        contactWhere.number = { contains: req.query.search.trim() };
      }
      if (where.created_date) {
        contactWhere.created_date = where.created_date;
      }

      const batchSize = 5000;
      let skip = 0;
      let hasMore = true;

      while (hasMore) {
        const contacts = await prisma.contact.findMany({
          where: contactWhere,
          orderBy: { created_date: 'desc' },
          skip,
          take: batchSize,
          include: {
            campaign: {
              select: {
                id: true,
                name: true,
                agent: { select: { agent_name: true } }
              }
            }
          }
        });

        if (contacts.length === 0) break;

        for (const c of contacts) {
          const row = [
            formatExportDate(c.created_date),
            c.number || '',
            c.campaign ? c.campaign.name : 'Unknown Campaign',
            c.campaign?.agent ? c.campaign.agent.agent_name : 'Automated Agent',
            '0s',
            'Queued'
          ];
          res.write(row.map(val => escapeCSV(val)).join(',') + '\n');
        }

        skip += contacts.length;
        if (contacts.length < batchSize) {
          hasMore = false;
        }
      }
      return res.end();
    }

    const batchSize = 5000;
    let skip = 0;
    let hasMore = true;

    while (hasMore) {
      const calls = await prisma.callHistory.findMany({
        where,
        select: {
          created_date: true,
          contact_number: true,
          campaign_id: true,
          duration: true,
          status: true,
          agent: {
            select: {
              agent_name: true
            }
          }
        },
        orderBy: {
          created_date: 'desc'
        },
        skip,
        take: batchSize
      });

      if (calls.length === 0) {
        break;
      }

      for (const call of calls) {
        const row = [
          formatExportDate(call.created_date),
          call.contact_number || '',
          campaignMap.get(call.campaign_id) || 'test calling',
          call.agent ? call.agent.agent_name : 'Automated Agent',
          formatExportDuration(call.duration),
          call.status ? call.status.replace('_', ' ') : 'UNKNOWN'
        ];

        res.write(row.map(val => escapeCSV(val)).join(',') + '\n');
      }

      skip += calls.length;
      if (calls.length < batchSize) {
        hasMore = false;
      }
    }

    res.end();
  } catch (error) {
    console.error('Error exporting call logs to CSV:', error.message);
    if (res.headersSent) {
      res.end();
    } else {
      return Responder.error(res, 'Failed to export call logs.');
    }
  }
};

// GET /api/report/denial-reasons - Get service denial reasons group-by report
const getDenialReasons = async (req, res) => {
  try {
    if (req.query.campaign_id && req.query.campaign_id !== 'All') {
      const isOwner = await validateCampaignOwnership(req.query.campaign_id, req.user);
      if (!isOwner) {
        return Responder.notFound(res, 'Campaign not found.');
      }
    }

    const where = await buildCallLogsWhere(req.query, req.user.org_id, req.user);

    const calls = await prisma.callHistory.findMany({
      where,
      select: {
        extracted_entities: true
      },
      take: 10000
    });

    const counts = {};
    calls.forEach(c => {
      const entities = c.extracted_entities;
      if (!entities || typeof entities !== 'object') return;

      // Check if appointment was booked
      const apptStatus = entities.appointment_status || entities.appointment_booked;
      const isBooked = apptStatus === 'Yes' || apptStatus === 'yes' || apptStatus === true || apptStatus === 'true';

      if (!isBooked) {
        const reason = entities.service_not_booked_reason || entities.denial_reason;
        if (reason && typeof reason === 'string' && reason.trim() !== '') {
          const trimmed = reason.trim();
          counts[trimmed] = (counts[trimmed] || 0) + 1;
        }
      }
    });

    const result = Object.entries(counts).map(([reason, count]) => ({
      reason,
      count
    })).sort((a, b) => b.count - a.count);

    return Responder.success(res, result);
  } catch (error) {
    console.error('Error fetching denial reasons report:', error.message);
    return Responder.error(res, 'Failed to retrieve service denial reasons.');
  }
};

// GET /api/report/call-end-reasons - Get call end reasons group-by report
const getCallEndReasons = async (req, res) => {
  try {
    if (req.query.campaign_id && req.query.campaign_id !== 'All') {
      const isOwner = await validateCampaignOwnership(req.query.campaign_id, req.user);
      if (!isOwner) {
        return Responder.notFound(res, 'Campaign not found.');
      }
    }

    const where = await buildCallLogsWhere(req.query, req.user.org_id, req.user);

    // call_end_reason is no longer tracked by the provider
    return Responder.success(res, []);
  } catch (error) {
    console.error('Error fetching call end reasons report:', error.message);
    return Responder.error(res, 'Failed to retrieve call end reasons.');
  }
};

// GET /api/report/export-excel - Export call logs as Excel (.xlsx)
const exportReportExcel = async (req, res) => {
  try {
    const type = req.query.type || 'all_results'; // 'goal_achieved' or 'all_results'

    if (req.query.campaign_id && req.query.campaign_id !== 'All') {
      const isOwner = await validateCampaignOwnership(req.query.campaign_id, req.user);
      if (!isOwner) {
        return Responder.notFound(res, 'Campaign not found.');
      }
    }

    const where = await buildCallLogsWhere(req.query, req.user.org_id, req.user);

    // Fetch campaigns for mapping names and agent goal configuration
    const campaigns = await prisma.campaign.findMany({
      where: req.user.role === 'SUPERADMIN' ? { is_deleted: false } : { org_id: req.user.org_id, is_deleted: false },
      include: {
        agent: {
          select: {
            id: true,
            agent_name: true,
            goal_key: true,
            goal_value: true
          }
        }
      }
    });
    const campaignMap = new Map(campaigns.map(c => [c.id, c]));

    const calls = await prisma.callHistory.findMany({
      where,
      select: {
        id: true,
        call_id: true,
        campaign_id: true,
        contact_number: true,
        status: true,
        duration: true,
        meaningful_conversation: true,
        conversation_tone: true,
        created_date: true,
        recording_url: true,
        voice_call_summary_default: true,
        extracted_entities: true,
        agent: {
          select: {
            id: true,
            agent_name: true,
            goal_key: true,
            goal_value: true
          }
        }
      },
      orderBy: { created_date: 'desc' },
      take: 10000
    });

    const isGoalAchieved = (val, targetGoalValue) => {
      if (val === undefined || val === null) return false;
      if (typeof val === 'boolean') {
        if (targetGoalValue !== undefined && targetGoalValue !== null && targetGoalValue !== '') {
          return String(val).toLowerCase().trim() === String(targetGoalValue).toLowerCase().trim();
        }
        return val === true;
      }
      const str = String(val).toLowerCase().trim();
      if (targetGoalValue !== undefined && targetGoalValue !== null && targetGoalValue !== '') {
        return str === String(targetGoalValue).toLowerCase().trim();
      }
      return str === 'yes' || str === 'true' || str === 'booked' || str === 'confirmed' || str === 'interested';
    };

    const formatIstDate = (dateVal) => {
      if (!dateVal) return '';
      const d = new Date(dateVal);
      if (isNaN(d.getTime())) return '';
      const ist = new Date(d.getTime() + (5.5 * 60 * 60 * 1000));
      return ist.toISOString().replace('T', ' ').substring(0, 19);
    };

    const rows = [];
    let sNo = 1;

    for (const c of calls) {
      const camp = c.campaign_id ? campaignMap.get(c.campaign_id) : null;
      const campName = camp ? camp.name : (c.campaign_id ? 'Unknown Campaign' : 'Direct/Test Call');
      const agent = c.agent || camp?.agent;
      const goalKey = agent?.goal_key || 'appointment_status';
      const goalValue = agent?.goal_value;
      const entities = (c.extracted_entities && typeof c.extracted_entities === 'object') ? c.extracted_entities : {};

      let achieved = false;
      let goalDetail = '';

      if (entities[goalKey] !== undefined) {
        achieved = isGoalAchieved(entities[goalKey], goalValue);
        goalDetail = String(entities[goalKey]);
      } else {
        const fallbackVal = entities.appointment_booked ?? entities.appointment_status ?? entities.interested ?? entities.service_slot_booked_at;
        if (fallbackVal !== undefined) {
          achieved = isGoalAchieved(fallbackVal, goalValue);
          goalDetail = String(fallbackVal);
        } else if (c.meaningful_conversation === true) {
          achieved = true;
          goalDetail = 'Meaningful Conversation';
        }
      }

      if (type === 'goal_achieved' && !achieved) {
        continue;
      }

      const durSec = c.duration || 0;

      rows.push({
        'S.No': sNo++,
        'Call ID': c.call_id || '',
        'Campaign Name': campName,
        'Customer Phone': c.contact_number,
        'Call Status': c.status || 'UNKNOWN',
        'Call Duration (Sec)': durSec,
        'Call Duration': formatExportDuration(durSec),
        'Meaningful Conversation': c.meaningful_conversation ? 'Yes' : 'No',
        'Tone': c.conversation_tone || 'Neutral',
        'Goal Achieved': achieved ? 'Yes' : 'No',
        'Goal Details': goalDetail || (achieved ? 'Achieved' : 'Not Achieved'),
        'Service Denial Reason': entities.service_not_booked_reason || entities.denial_reason || '',
        'Call End Reason': entities.call_end_reason || entities.disconnection_reason || '',
        'Date & Time (IST)': formatIstDate(c.created_date),
        'Recording URL': c.recording_url || '',
        'Summary': c.voice_call_summary_default || ''
      });
    }

    const wb = xlsx.utils.book_new();
    const sheetData = rows.length > 0 ? rows : [{
      'Message': 'No call records found for the selected criteria'
    }];
    const ws = xlsx.utils.json_to_sheet(sheetData);

    ws['!cols'] = [
      { wch: 6 },   // S.No
      { wch: 28 },  // Call ID
      { wch: 26 },  // Campaign Name
      { wch: 16 },  // Customer Phone
      { wch: 14 },  // Call Status
      { wch: 18 },  // Duration (Sec)
      { wch: 16 },  // Duration
      { wch: 22 },  // Meaningful
      { wch: 14 },  // Tone
      { wch: 14 },  // Goal Achieved
      { wch: 24 },  // Goal Details
      { wch: 26 },  // Service Denial Reason
      { wch: 22 },  // Call End Reason
      { wch: 20 },  // Date & Time (IST)
      { wch: 30 },  // Recording URL
      { wch: 40 }   // Summary
    ];

    const sheetTitle = type === 'goal_achieved' ? 'Goal Achieved' : 'All Results';
    xlsx.utils.book_append_sheet(wb, ws, sheetTitle);
    const buffer = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const filename = `Report_${type === 'goal_achieved' ? 'Goal_Achieved' : 'All_Results'}_${new Date().toISOString().split('T')[0]}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buffer);
  } catch (error) {
    console.error('Error exporting report excel:', error);
    return Responder.error(res, 'Failed to export report excel.');
  }
};

// GET /api/report/calls/:id - Get detailed call log by ID
const getCallById = async (req, res) => {
  try {
    const where = {
      id: req.params.id
    };
    if (req.user.role !== 'SUPERADMIN') {
      where.org_id = req.user.org_id;
    }
    if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
      const userScope = await getUserCallScope(req.user);
      if (userScope) where.OR = userScope;
    }
    const call = await prisma.callHistory.findFirst({
      where,
      include: {
        agent: {
          select: {
            id: true,
            agent_name: true
          }
        }
      }
    });

    if (!call) {
      const contactRecord = await prisma.contact.findFirst({
        where: { id: req.params.id, is_deleted: false },
        include: {
          campaign: {
            include: {
              agent: {
                select: {
                  id: true,
                  agent_name: true
                }
              }
            }
          }
        }
      });
      if (contactRecord) {
        return Responder.success(res, {
          id: contactRecord.id,
          call_id: null,
          campaign_id: contactRecord.campaign_id,
          agent_id: contactRecord.campaign?.agent_id || null,
          contact_number: contactRecord.number,
          contact_id: contactRecord.id,
          status: 'QUEUED',
          duration: 0,
          recording_url: null,
          meaningful_conversation: false,
          conversation_tone: null,
          voice_call_summary_default: 'Contact is in queue awaiting dial.',
          transcript: 'Call has not been initiated yet. Contact is currently queued in this campaign.',
          created_date: contactRecord.created_date,
          agent: contactRecord.campaign?.agent?.agent_name || 'Automated Agent',
          contact: {
            id: contactRecord.id,
            name: contactRecord.name,
            status: contactRecord.status,
            next_attempt_at: contactRecord.next_attempt_at,
            additional_context: contactRecord.additional_context
          }
        });
      }
      return Responder.notFound(res, 'Call record not found.');
    }

    let contact = null;
    if (call.contact_id) {
      contact = await prisma.contact.findUnique({
        where: { id: call.contact_id },
        select: {
          id: true,
          name: true,
          status: true,
          next_attempt_at: true,
          additional_context: true
        }
      });
    }

    const { agent, ...rest } = call;
    return Responder.success(res, {
      ...rest,
      agent: agent ? agent.agent_name : '',
      contact
    });
  } catch (error) {
    console.error('Error fetching call details:', error.message);
    return Responder.error(res, 'Failed to retrieve call details.');
  }
};

// POST & GET /api/report/calls/:id/sync - Fetch authoritative call record directly from Vistara AI and synchronize DB
const syncCallWithProvider = async (req, res) => {
  try {
    const where = { id: req.params.id };
    if (req.user.role !== 'SUPERADMIN') {
      where.org_id = req.user.org_id;
    }
    const call = await prisma.callHistory.findFirst({
      where,
      include: { agent: { select: { id: true, agent_name: true } } }
    });

    if (!call) {
      return Responder.notFound(res, 'Call record not found.');
    }

    const callId = call.call_id;
    if (!callId) {
      return Responder.badRequest(res, 'No call ID found on this record.');
    }

    const vistaraService = require('../services/ai.service');
    console.log(`[Call Sync] Querying Vistara AI GET /api/v1/calls/${callId}...`);
    const authoritative = await vistaraService.getCall(callId);
    
    if (!authoritative) {
      return Responder.error(res, 'No response received from voice provider.');
    }

    const vData = authoritative.data || authoritative;
    const vEvent = String(authoritative.event || '').toLowerCase();
    const vStatus = String(vData.status || '').toLowerCase();

    let targetStatus = call.status;
    if (vEvent === 'call.completed' || vStatus === 'completed') {
      targetStatus = 'CONNECTED';
    } else if (vStatus === 'busy') {
      targetStatus = 'BUSY';
    } else if (vStatus === 'no-answer' || vStatus === 'no_answer') {
      targetStatus = 'NO_ANSWER';
    } else if (vStatus === 'cancelled' || vStatus === 'canceled') {
      targetStatus = 'CANCELLED';
    } else if (vStatus === 'failed' || vEvent === 'call.failed') {
      // Safety safeguard:
      // Vistara AI's REST endpoint (GET /api/v1/calls/:id) collapses non-connected calls into generic "failed".
      // Therefore, if the local record ALREADY received an explicit telephony status from the live webhook
      // (such as BUSY, NO_ANSWER, CONNECTED, or CANCELLED), DO NOT downgrade it to generic FAILED!
      if (['CONNECTED', 'BUSY', 'NO_ANSWER', 'CANCELLED'].includes(call.status) || (call.duration > 0 && call.recording_url)) {
        console.warn(`[Call Sync] Provider returned generic failed for call ${call.id}, but local record already has specific status '${call.status}'. Retaining status.`);
        targetStatus = call.status;
      } else {
        targetStatus = 'FAILED';
      }
    }

    let transcriptStr = call.transcript;
    if (Array.isArray(vData.transcript) && vData.transcript.length > 0) {
      transcriptStr = vData.transcript.map(t => `${t.role === 'agent' ? (call.agent?.agent_name || 'Agent') : (vData.customerName || 'Customer')}: ${t.content}`).join('\n');
    } else if (typeof vData.transcript === 'string' && vData.transcript.trim()) {
      transcriptStr = vData.transcript;
    }

    const durationVal = (vData.duration !== undefined && Number(vData.duration) > 0)
      ? Number(vData.duration)
      : (call.duration || 0);

    const recordingUrl = vData.recordingUrl || vData.recording_url || call.recording_url;
    const summaryVal = (vData.summary && !vData.summary.toLowerCase().includes('status: failed'))
      ? vData.summary
      : (call.voice_call_summary_default || vData.summary);

    const updated = await prisma.callHistory.update({
      where: { id: call.id },
      data: {
        status: targetStatus,
        duration: durationVal,
        transcript: transcriptStr,
        recording_url: recordingUrl,
        voice_call_summary_default: summaryVal,
        meaningful_conversation: vData.meaningfulConversation !== undefined ? Boolean(vData.meaningfulConversation) : call.meaningful_conversation,
        conversation_tone: vData.sentiment || call.conversation_tone,
        extracted_entities: {
          ...(typeof call.extracted_entities === 'object' ? call.extracted_entities : {}),
          ...(vData.answers || {})
        }
      },
      include: { agent: { select: { id: true, agent_name: true } } }
    });

    console.log(`[Call Sync] Successfully synced call ${call.id} with Vistara AI. Status: ${targetStatus}, Duration: ${durationVal}s`);

    const { agent, ...rest } = updated;
    return Responder.success(res, {
      ...rest,
      agent: agent ? agent.agent_name : '',
      provider_event: authoritative.event,
      provider_status: vData.status
    });
  } catch (error) {
    console.error('Error syncing call with Vistara AI:', error.message);
    return Responder.error(res, `Failed to sync call with voice provider: ${error.message}`);
  }
};

module.exports = {
  getCallLogs,
  getCallAnalytics,
  getDenialReasons,
  getCallEndReasons,
  getCallById,
  syncCallWithProvider,
  exportCallLogsCsv,
  exportReportExcel
};
