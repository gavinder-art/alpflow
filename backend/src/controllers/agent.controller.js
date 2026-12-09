const prisma = require('../config/prisma');
const Responder = require('../utils/responder');
const aiService = require('../services/ai.service');
const vistaraService = aiService;
const { callQueue } = require('../queues/_queue');
const crypto = require('crypto');
const { isWithinCallingWindow } = require('../utils/callingWindow');

function buildTestCallPayload(agent, mobileNumber, customerName, workflowId, body = {}) {
  const cleaned = String(mobileNumber).replace(/[\s-()]/g, '');
  const formattedMobile = cleaned.startsWith('+')
    ? cleaned
    : (cleaned.length === 10 ? `+91${cleaned}` : `+${cleaned}`);
  const payload = { workflow_id: workflowId };

  let parameters = [];
  if (Array.isArray(agent?.parameters)) {
    parameters = agent.parameters;
  } else if (typeof agent?.parameters === 'string') {
    try {
      const parsed = JSON.parse(agent.parameters);
      if (Array.isArray(parsed)) parameters = parsed;
    } catch (_) {}
  }

  const getBodyValue = (key) => {
    if (!body || typeof body !== 'object') return undefined;
    if (body[key] !== undefined && body[key] !== null) return body[key];
    const targetKey = String(key || '').trim().toLowerCase();
    const matchedKey = Object.keys(body).find(k => k.trim().toLowerCase() === targetKey);
    return matchedKey ? body[matchedKey] : undefined;
  };

  if (parameters.length > 0) {
    parameters.forEach(parameter => {
      const paramKey = parameter.key || '';
      const dbField = String(parameter.db_field || '').toLowerCase();
      const val = getBodyValue(paramKey);
      if (dbField === 'name') {
        payload[paramKey] = customerName;
      } else if (dbField === 'number') {
        payload[paramKey] = formattedMobile;
      } else if (val !== undefined && val !== null) {
        payload[paramKey] = String(val);
      } else {
        payload[paramKey] = '';
      }
    });
  } else {
    payload.customer_name = customerName;
    payload.mobile_number = formattedMobile;
    payload.vehicle_number = (body && body.vehicle_number !== undefined) ? String(body.vehicle_number) : '';
    payload.service_due_date = (body && body.service_due_date !== undefined) ? String(body.service_due_date) : '';
    payload.service_type = (body && body.service_type !== undefined) ? String(body.service_type) : '';
    payload.dealership_name = (body && body.dealership_name !== undefined) ? String(body.dealership_name) : '';
    payload.city = (body && body.city !== undefined) ? String(body.city) : '';
    payload.vehicle_model = (body && body.vehicle_model !== undefined) ? String(body.vehicle_model) : '';
  }

  // Ensure standard greeting and identity fields are always set for Vistara AI
  payload.customer_name = customerName;
  payload.name = customerName;
  payload.mobile_number = formattedMobile;
  payload.phone = formattedMobile;

  // Include any extra submitted test values from body
  if (body && typeof body === 'object') {
    Object.keys(body).forEach(k => {
      if (k !== 'mobile_number' && k !== 'customer_name' && payload[k] === undefined && body[k] !== undefined && body[k] !== null && body[k] !== '') {
        payload[k] = String(body[k]);
      }
    });
  }

  return { payload, formattedMobile };
}

// Helper for CallAgent validation
const validateCallAgentInput = (agent_name) => {
  if (!agent_name || typeof agent_name !== 'string' || agent_name.trim() === '') {
    return 'Agent name is required and must be a valid string.';
  }
  return null;
};

// System-enforced deliverables automatically attached to every voice agent behind the scenes
const SYSTEM_DELIVERABLES = [
  {
    id: 99990001,
    type: 'short',
    isGoal: false,
    options: '',
    question: 'Callback Date Time',
    goalValue: '',
    description: 'YYYY-MM-DDTHH:mm:ss+05:30',
    is_system: true
  }
];

function ensureSystemDeliverables(deliverables) {
  let list = [];
  if (Array.isArray(deliverables)) {
    list = deliverables.map(d => ({ ...d }));
  } else if (typeof deliverables === 'string') {
    try {
      const parsed = JSON.parse(deliverables);
      if (Array.isArray(parsed)) list = parsed.map(d => ({ ...d }));
    } catch (_) {}
  }

  SYSTEM_DELIVERABLES.forEach(sysDeliv => {
    const sysQuestion = String(sysDeliv.question).trim().toLowerCase();
    const existingIndex = list.findIndex(d => {
      const q = String(d.question || d.key || '').trim().toLowerCase();
      return q === sysQuestion || q === 'callback_date_time';
    });

    if (existingIndex >= 0) {
      list[existingIndex] = {
        ...list[existingIndex],
        type: 'short',
        question: 'Callback Date Time',
        description: sysDeliv.description,
        is_system: true
      };
    } else {
      list.push({ ...sysDeliv });
    }
  });

  return list;
}

function filterOutSystemDeliverables(deliverables) {
  if (!deliverables) return [];
  let list = deliverables;
  if (typeof deliverables === 'string') {
    try {
      list = JSON.parse(deliverables);
    } catch (_) {
      return deliverables;
    }
  }
  if (!Array.isArray(list)) return list;
  return list.filter(d => {
    if (d && d.is_system === true) return false;
    const q = String(d?.question || d?.key || '').trim().toLowerCase();
    return q !== 'callback date time' && q !== 'callback_date_time';
  });
}

function formatDeliverablesForProvider(deliverables) {
  const list = ensureSystemDeliverables(deliverables);
  return list.map(d => ({
    id: d.id || Date.now(),
    type: d.type || 'short',
    isGoal: Boolean(d.isGoal),
    options: d.options || '',
    question: d.question || '',
    goalValue: d.goalValue || '',
    description: d.description || ''
  }));
}

const KB_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatAgentKnowledgeBases(agent) {
  if (!agent || !Array.isArray(agent.knowledgeBases)) return [];
  return agent.knowledgeBases.map(link => ({
    agent_id: link.agent_id,
    knowledge_base_id: link.knowledge_base_id,
    enabled: link.enabled,
    priority: link.priority,
    usage_hint: link.usage_hint || '',
    name: link.knowledgeBase?.name || '',
    description: link.knowledgeBase?.description || null,
    source_type: link.knowledgeBase?.source_type || 'text',
    source_url: link.knowledgeBase?.source_url || null,
    file_name: link.knowledgeBase?.file_name || null,
    status: link.knowledgeBase?.status || 'ready',
    error_message: link.knowledgeBase?.error_message || null,
    chunk_count: link.knowledgeBase?.chunk_count || 0,
    char_count: link.knowledgeBase?.char_count || 0,
    auto_refresh_hours: link.knowledgeBase?.auto_refresh_hours || null,
    last_synced_at: link.knowledgeBase?.last_synced_at || null
  }));
}

function stripKnowledgeBasesRelation(agent) {
  if (!agent) return agent;
  const { knowledgeBases, ...rest } = agent;
  return {
    ...rest,
    knowledge_bases: formatAgentKnowledgeBases(agent)
  };
}

async function parseAndValidateKnowledgeBases(rawInput, req, targetOrgId = null) {
  if (rawInput === undefined) return { provided: false, items: undefined };
  let parsed = rawInput;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (_) {
      return { error: 'knowledge_bases must be a valid JSON array.' };
    }
  }
  if (!Array.isArray(parsed)) {
    return { error: 'knowledge_bases must be an array.' };
  }
  if (parsed.length > 5) {
    return { error: 'An agent can attach at most 5 knowledge bases.' };
  }

  const seen = new Set();
  const normalized = [];
  for (let i = 0; i < parsed.length; i++) {
    const entry = parsed[i];
    const kbId = typeof entry === 'string'
      ? entry.trim()
      : (typeof entry?.knowledge_base_id === 'string' ? entry.knowledge_base_id.trim() : '');
    if (!KB_UUID_RE.test(kbId)) {
      return { error: `Invalid knowledge_base_id at index ${i}.` };
    }
    if (seen.has(kbId)) continue;
    seen.add(kbId);
    normalized.push({
      knowledge_base_id: kbId,
      enabled: typeof entry === 'object' && entry !== null && entry.enabled !== undefined ? Boolean(entry.enabled) : true,
      priority: typeof entry === 'object' && entry !== null && Number.isFinite(Number(entry.priority))
        ? Math.max(0, Math.min(100, Math.trunc(Number(entry.priority))))
        : (parsed.length - i),
      usage_hint: typeof entry === 'object' && entry !== null && typeof entry.usage_hint === 'string'
        ? entry.usage_hint.trim().slice(0, 300)
        : null
    });
  }

  if (normalized.length > 0) {
    const ids = normalized.map(n => n.knowledge_base_id);
    const kbWhere = { id: { in: ids }, is_deleted: false };
    if (req.user.role !== 'SUPERADMIN') {
      const effectiveOrgId = targetOrgId || req.user.org_id;
      kbWhere.OR = effectiveOrgId
        ? [{ org_id: effectiveOrgId }, { user_id: req.user.id }]
        : [{ user_id: req.user.id }];
    }
    const found = await prisma.knowledgeBase.findMany({ where: kbWhere, select: { id: true } });
    if (found.length !== ids.length) {
      return { error: 'One or more selected knowledge bases do not exist or are not accessible.' };
    }
  }

  return { provided: true, items: normalized };
}

async function syncAgentKnowledgeBasesLocal(agentId, items) {
  if (!agentId || !Array.isArray(items)) return [];
  await prisma.$transaction([
    prisma.agentKnowledgeBase.deleteMany({ where: { agent_id: agentId } }),
    ...items.map(item =>
      prisma.agentKnowledgeBase.create({
        data: {
          agent_id: agentId,
          knowledge_base_id: item.knowledge_base_id,
          enabled: item.enabled,
          priority: item.priority,
          usage_hint: item.usage_hint
        }
      })
    )
  ]);
  const updatedLinks = await prisma.agentKnowledgeBase.findMany({
    where: { agent_id: agentId },
    include: { knowledgeBase: true },
    orderBy: [{ priority: 'desc' }, { created_at: 'asc' }]
  });
  return formatAgentKnowledgeBases({ knowledgeBases: updatedLinks });
}

function toProviderKnowledgePayload(items) {
  if (!Array.isArray(items)) return undefined;
  return items.map(item => ({
    knowledge_base_id: item.knowledge_base_id,
    enabled: Boolean(item.enabled),
    priority: Number.isFinite(Number(item.priority)) ? Number(item.priority) : 0,
    ...(item.usage_hint ? { usage_hint: item.usage_hint } : {})
  }));
}

// GET /api/agent - List all active call agents (supports optional pagination and server-side filtering)
const getAgents = async (req, res) => {
  try {
    const { page, limit, agentName, mappedUser, dateField, dateFrom, dateTo, oem, use_case, useCase } = req.query;

    const whereClause = {
      is_deleted: false
    };

    if (req.user.role !== 'SUPERADMIN') {
      if (req.user.org_id) {
        whereClause.OR = [
          { org_id: req.user.org_id },
          { user_id: req.user.id }
        ];
      } else {
        whereClause.user_id = req.user.id;
      }
    }

    if (agentName && agentName.trim()) {
      whereClause.agent_name = {
        contains: agentName.trim(),
        mode: 'insensitive'
      };
    }

    const selectedOem = oem;
    if (selectedOem && selectedOem.trim() && selectedOem.trim() !== 'All') {
      whereClause.oem = {
        equals: selectedOem.trim(),
        mode: 'insensitive'
      };
    }

    const selectedUseCase = use_case || useCase;
    if (selectedUseCase && selectedUseCase.trim() && selectedUseCase.trim() !== 'All') {
      whereClause.use_case = {
        equals: selectedUseCase.trim(),
        mode: 'insensitive'
      };
    }

    if (mappedUser && mappedUser.trim()) {
      whereClause.user = {
        is: {
          email: {
            contains: mappedUser.trim(),
            mode: 'insensitive'
          }
        }
      };
    }

    if (dateFrom || dateTo) {
      const field = dateField === 'updated' ? 'updated_at' : 'created_at';
      whereClause[field] = {};

      if (dateFrom) {
        const fromDate = new Date(dateFrom);
        fromDate.setHours(0, 0, 0, 0);
        whereClause[field].gte = fromDate;
      }

      if (dateTo) {
        const toDate = new Date(dateTo);
        toDate.setHours(23, 59, 59, 999);
        whereClause[field].lte = toDate;
      }
    }

    if (page !== undefined || limit !== undefined) {
      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.max(1, parseInt(limit, 10) || 10);
      const skip = (pageNum - 1) * limitNum;

      const [agents, totalCount] = await Promise.all([
        prisma.callAgent.findMany({
          where: whereClause,
          include: {
            user: {
              select: {
                id: true,
                email: true
              }
            },
            knowledgeBases: {
              include: { knowledgeBase: true },
              orderBy: [{ priority: 'desc' }, { created_at: 'asc' }]
            }
          },
          orderBy: {
            created_at: 'desc'
          },
          skip,
          take: limitNum
        }),
        prisma.callAgent.count({
          where: whereClause
        })
      ]);

      const sanitizedAgents = agents.map(a => ({
        ...stripKnowledgeBasesRelation(a),
        deliverables: filterOutSystemDeliverables(a.deliverables)
      }));

      return Responder.success(res, {
        data: sanitizedAgents,
        pagination: {
          total: totalCount,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(totalCount / limitNum) || 1
        }
      });
    }

    const agents = await prisma.callAgent.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            email: true
          }
        },
        knowledgeBases: {
          include: { knowledgeBase: true },
          orderBy: [{ priority: 'desc' }, { created_at: 'asc' }]
        }
      },
      orderBy: {
        created_at: 'desc'
      }
    });

    const sanitizedAgents = agents.map(a => ({
      ...stripKnowledgeBasesRelation(a),
      deliverables: filterOutSystemDeliverables(a.deliverables)
    }));
    return Responder.success(res, sanitizedAgents);
  } catch (error) {
    console.error('Error fetching call agents:', error.message);
    return Responder.error(res, 'Failed to retrieve call agents.');
  }
};

// GET /api/agent/:id - Retrieve a single call agent by ID
const getAgentById = async (req, res) => {
  try {
    const { id } = req.params;
    const whereClause = {
      id,
      is_deleted: false
    };

    if (req.user.role !== 'SUPERADMIN') {
      if (req.user.org_id) {
        whereClause.OR = [
          { org_id: req.user.org_id },
          { user_id: req.user.id }
        ];
      } else {
        whereClause.user_id = req.user.id;
      }
    }

    const agent = await prisma.callAgent.findFirst({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            email: true
          }
        },
        knowledgeBases: {
          include: { knowledgeBase: true },
          orderBy: [{ priority: 'desc' }, { created_at: 'asc' }]
        }
      }
    });

    if (!agent) {
      return Responder.notFound(res, 'Agent not found.');
    }

    let syncedAgent = agent;
    try {
      const remoteRes = await vistaraService.getAgent(id);
      const remote = remoteRes?.agent || remoteRes?.data || remoteRes;
      if (remote && typeof remote === 'object') {
        const syncData = {};
        if (typeof remote.name === 'string' && remote.name.trim()) {
          syncData.agent_name = remote.name.trim();
        }
        if (remote.system_instruction !== undefined) {
          syncData.system_instruction = remote.system_instruction;
        }
        if (remote.first_message !== undefined) {
          syncData.first_message = remote.first_message;
        }
        if (remote.voice !== undefined) {
          syncData.voice = remote.voice;
        }
        if (remote.language !== undefined) {
          syncData.language = remote.language;
        }
        if (remote.additional_languages !== undefined) {
          syncData.additional_languages = remote.additional_languages;
        }
        if (remote.calling_method !== undefined) {
          syncData.calling_method = remote.calling_method;
        }
        if (remote.tts_pace !== undefined && remote.tts_pace !== null) {
          syncData.tts_pace = Number(remote.tts_pace);
        }
        if (remote.max_call_duration !== undefined && remote.max_call_duration !== null) {
          syncData.max_call_duration = Number(remote.max_call_duration);
        }
        if (Array.isArray(remote.deliverables)) {
          syncData.deliverables = remote.deliverables;
        }

        if (Object.keys(syncData).length > 0) {
          syncedAgent = await prisma.callAgent.update({
            where: { id },
            data: syncData,
            include: {
              user: {
                select: {
                  id: true,
                  email: true
                }
              },
              knowledgeBases: {
                include: { knowledgeBase: true },
                orderBy: [{ priority: 'desc' }, { created_at: 'asc' }]
              }
            }
          });
        }
      }
    } catch (vistaraErr) {
      console.warn(`[Agent Controller] Failed to fetch latest agent ${id} from Vistara:`, vistaraErr.message);
    }

    let formatted = stripKnowledgeBasesRelation(syncedAgent);
    if (formatted.knowledge_bases.length === 0) {
      try {
        const upstream = await vistaraService.getAgentKnowledgeBases(id);
        const remoteKbs = Array.isArray(upstream?.knowledgeBases) ? upstream.knowledgeBases : [];
        if (remoteKbs.length > 0) {
          for (const rk of remoteKbs) {
            await prisma.knowledgeBase.upsert({
              where: { id: rk.knowledge_base_id },
              create: {
                id: rk.knowledge_base_id,
                org_id: agent.org_id || null,
                user_id: agent.user_id || req.user.id,
                name: rk.name || 'Knowledge Source',
                description: rk.description ?? null,
                source_type: rk.source_type || 'text',
                source_url: rk.source_url ?? null,
                file_name: rk.file_name ?? null,
                status: rk.status || 'ready',
                error_message: rk.error_message ?? null,
                auto_refresh_hours: rk.auto_refresh_hours ?? null,
                chunk_count: Number(rk.chunk_count || 0),
                char_count: Number(rk.char_count || 0),
                last_synced_at: rk.last_synced_at ? new Date(rk.last_synced_at) : null,
                is_deleted: false
              },
              update: {
                name: rk.name || 'Knowledge Source',
                status: rk.status || 'ready',
                chunk_count: Number(rk.chunk_count || 0),
                char_count: Number(rk.char_count || 0),
                error_message: rk.error_message ?? null,
                last_synced_at: rk.last_synced_at ? new Date(rk.last_synced_at) : null
              }
            });
          }
          formatted.knowledge_bases = await syncAgentKnowledgeBasesLocal(id, remoteKbs);
        }
      } catch (_) {}
    }

    return Responder.success(res, {
      ...formatted,
      deliverables: filterOutSystemDeliverables(syncedAgent.deliverables),
      webhook_url: vistaraService.getWebhookUrl()
    });
  } catch (error) {
    console.error('Error fetching call agent by ID:', error.message);
    return Responder.error(res, 'Failed to retrieve call agent.');
  }
};

// POST /api/agent/:agentId/test-call - Queue a standalone agent verification test call (Super Admin or Org Admin)
const testCall = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN' && req.user.role !== 'ADMIN') {
      return Responder.forbidden(res, 'Admin privileges are required.');
    }

    const { mobile_number, customer_name } = req.body;
    const cleanMobile = String(mobile_number || '').replace(/[\s-()]/g, '');
    if (!/^\+?[1-9]\d{7,14}$/.test(cleanMobile)) {
      return Responder.badRequest(res, 'Enter a valid mobile number.');
    }

    const agentWhere = { id: req.params.agentId, is_deleted: false };
    if (req.user.role !== 'SUPERADMIN') {
      if (req.user.org_id) {
        agentWhere.OR = [
          { org_id: req.user.org_id },
          { user_id: req.user.id },
          { user: { org_id: req.user.org_id } }
        ];
      } else {
        agentWhere.user_id = req.user.id;
      }
    }

    const agent = await prisma.callAgent.findFirst({
      where: agentWhere,
      include: { user: true }
    });
    if (!agent) {
      return Responder.notFound(res, 'Agent not found.');
    }

    // Pre-flight wallet balance check for non-superadmin users
    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      const org = await prisma.org.findUnique({
        where: { id: req.user.org_id }
      });
      if (org) {
        const rate = org.ratePerMinute || 0;
        if (org.walletBalance <= 0 || (rate > 0 && org.walletBalance < rate)) {
          return Responder.badRequest(res, 'Insufficient wallet balance to place a test call. Please recharge your wallet.');
        }
      }
    }

    const workflowId = agent.id;
    const customerName = String(customer_name || 'Test User').trim() || 'Test User';
    const { payload, formattedMobile } = buildTestCallPayload(agent, cleanMobile, customerName, workflowId, req.body);
    const callId = crypto.randomUUID();
    const orgId = req.user.role === 'SUPERADMIN'
      ? (req.user.org_id || null)
      : (agent.org_id || agent.user?.org_id || req.user.org_id || null);
    const apiKey = agent.user?.proxy_api_key || undefined;

    // Test calls can be initiated at any time 24/7 (calling window limitation bypassed)

    await callQueue.add('trigger-call', {
      call_id: callId,
      contact_id: null,
      contact_number: formattedMobile,
      campaign_id: null,
      is_test_call: true,
      org_id: orgId,
      user_id: req.user.id,
      user_email: req.user.email,
      campaign_agent_id: agent.id,
      apiKey,
      callApi: process.env.AGENT_CALL_API_URL,
      payload,
      workflowId
    });

    return Responder.success(res, { success: true, call_id: callId, status: 'accepted' }, 202);
  } catch (error) {
    console.error('Error queuing agent test call:', error.message);
    return Responder.error(res, 'Failed to queue test call.');
  }
};

// POST /api/agent - Create a new call agent and auto-provision on Vistara AI
const createAgent = async (req, res) => {
  try {
    const {
      id: customId,
      agent_id,
      agent_name,
      description,
      parameters,
      goal_key,
      goal_value,
      user_id,
      system_instruction,
      first_message,
      language,
      additional_languages,
      voice,
      calling_method,
      calling_number_type,
      calling_number,
      tts_pace,
      max_call_duration,
      deliverables,
      oem,
      use_case
    } = req.body;

    const validationError = validateCallAgentInput(agent_name);
    if (validationError) {
      return Responder.badRequest(res, validationError);
    }

    if (!oem || typeof oem !== 'string' || !oem.trim()) {
      return Responder.badRequest(res, 'OEM is required.');
    }
    if (!use_case || typeof use_case !== 'string' || !use_case.trim()) {
      return Responder.badRequest(res, 'Use Case is required.');
    }

    if (system_instruction && typeof system_instruction === 'string' && system_instruction.length > 45000) {
      return Responder.badRequest(res, 'System instruction cannot exceed 45,000 characters.');
    }

    let parsedParams = undefined;
    if (parameters !== undefined) {
      if (Array.isArray(parameters)) {
        parsedParams = parameters;
      } else {
        try {
          parsedParams = typeof parameters === 'string' ? JSON.parse(parameters) : parameters;
        } catch (e) {
          return Responder.badRequest(res, 'Agent parameters must be a valid JSON array.');
        }
      }
      if (!Array.isArray(parsedParams)) {
        return Responder.badRequest(res, 'Agent parameters must be an array.');
      }
    }

    let parsedDeliverables = undefined;
    if (deliverables !== undefined) {
      if (Array.isArray(deliverables)) {
        parsedDeliverables = deliverables;
      } else {
        try {
          parsedDeliverables = typeof deliverables === 'string' ? JSON.parse(deliverables) : deliverables;
        } catch (e) {
          return Responder.badRequest(res, 'Deliverables must be a valid JSON array.');
        }
      }
      if (!Array.isArray(parsedDeliverables)) {
        return Responder.badRequest(res, 'Deliverables must be an array.');
      }
    }

    let parsedAdditionalLangs = [];
    if (additional_languages !== undefined) {
      if (Array.isArray(additional_languages)) {
        parsedAdditionalLangs = additional_languages;
      } else if (typeof additional_languages === 'string') {
        try {
          parsedAdditionalLangs = JSON.parse(additional_languages);
        } catch (e) {
          parsedAdditionalLangs = [];
        }
      }
      if (!Array.isArray(parsedAdditionalLangs)) {
        parsedAdditionalLangs = [];
      }
    }

    // Check if an agent with this name already exists under this tenant
    const existingWhere = {
      agent_name: {
        equals: agent_name.trim(),
        mode: 'insensitive'
      }
    };
    if (req.user.role !== 'SUPERADMIN') {
      existingWhere.org_id = req.user.org_id;
    }
    const existing = await prisma.callAgent.findFirst({
      where: existingWhere
    });

    let targetOrgId = (req.user.role === 'SUPERADMIN' && req.body.org_id) ? req.body.org_id : req.user.org_id;
    if (req.user.role === 'SUPERADMIN' && !req.body.org_id && user_id) {
      const dbUser = await prisma.user.findUnique({ where: { id: user_id } });
      if (dbUser && dbUser.org_id) {
        targetOrgId = dbUser.org_id;
      }
    }

    let targetAgentId = (customId || agent_id) ? (customId || agent_id).trim() : null;

    // Ensure system deliverables (Callback Date Time) are always present
    const finalDeliverables = ensureSystemDeliverables(parsedDeliverables || []);

    const rawKbInput = req.body.knowledge_bases !== undefined ? req.body.knowledge_bases : req.body.knowledge_base_ids;
    const kbValidation = await parseAndValidateKnowledgeBases(rawKbInput, req, targetOrgId);
    if (kbValidation.error) {
      return Responder.badRequest(res, kbValidation.error);
    }
    const providerKbPayload = kbValidation.provided ? toProviderKnowledgePayload(kbValidation.items) : undefined;

    // Synchronize / Create at Vistara AI Voice Provider
    try {
      if (!targetAgentId) {
        console.log(`[Agent Controller] Auto-provisioning new Voice Agent on Vistara AI for '${agent_name.trim()}'...`);
        const vistaraRes = await vistaraService.createAgent({
          name: agent_name.trim(),
          system_instruction: system_instruction || `You are an AI assistant representing ${agent_name.trim()}. Keep replies warm, concise, and professional.`,
          first_message: first_message || `नमस्ते.. मैं ${agent_name.trim()} से बात कर रही हूँ।`,
          language: language || 'Hindi',
          additional_languages: parsedAdditionalLangs,
          voice: voice || 'meera',
          calling_method: calling_method || 'traditional',
          tts_pace: tts_pace !== undefined ? Number(tts_pace) : 1.05,
          max_call_duration: max_call_duration !== undefined ? Number(max_call_duration) : 5,
          deliverables: formatDeliverablesForProvider(finalDeliverables),
          ...(providerKbPayload !== undefined ? { knowledge_bases: providerKbPayload } : {}),
          status: 'active',
          webhook_url: vistaraService.getWebhookUrl()
        });
        targetAgentId = vistaraRes.agent?.id || vistaraRes.id || vistaraRes.data?.id;
        console.log(`[Agent Controller] Successfully created agent at Vistara AI provider! ID: ${targetAgentId}`);
      } else {
        console.log(`[Agent Controller] Syncing agent details with existing Vistara AI agent ${targetAgentId}...`);
        await vistaraService.updateAgent(targetAgentId, {
          name: agent_name.trim(),
          ...(system_instruction ? { system_instruction } : {}),
          ...(first_message ? { first_message } : {}),
          ...(voice ? { voice } : {}),
          ...(language ? { language } : {}),
          additional_languages: parsedAdditionalLangs,
          ...(calling_method ? { calling_method } : {}),
          ...(tts_pace !== undefined ? { tts_pace: Number(tts_pace) } : {}),
          ...(max_call_duration !== undefined ? { max_call_duration: Number(max_call_duration) } : {}),
          deliverables: formatDeliverablesForProvider(finalDeliverables),
          ...(providerKbPayload !== undefined ? { knowledge_bases: providerKbPayload } : {}),
          status: 'active',
          webhook_url: vistaraService.getWebhookUrl()
        }).catch(err => console.warn(`[Agent Controller] Provider sync notice for ${targetAgentId}:`, err.message));
      }
    } catch (providerError) {
      console.error(`[Agent Controller] Error communicating with Vistara AI provider:`, providerError.message);
      if (!targetAgentId) {
        return Responder.badRequest(res, `Failed to create agent on voice provider: ${providerError.message}`);
      }
    }

    if (existing) {
      if (existing.is_deleted) {
        // Reactivate soft-deleted agent
        const reactivated = await prisma.callAgent.update({
          where: { id: existing.id },
          data: {
            parameters: parsedParams !== undefined ? parsedParams : undefined,
            goal_key: goal_key !== undefined ? (goal_key ? goal_key.trim() : null) : undefined,
            goal_value: goal_value !== undefined ? (goal_value ? goal_value.trim() : null) : undefined,
            user_id: user_id !== undefined ? (user_id ? user_id : null) : undefined,
            org_id: targetOrgId,
            system_instruction: system_instruction !== undefined ? system_instruction : existing.system_instruction,
            first_message: first_message !== undefined ? first_message : existing.first_message,
            language: language !== undefined ? language : existing.language,
            additional_languages: additional_languages !== undefined ? parsedAdditionalLangs : existing.additional_languages,
            voice: voice !== undefined ? voice : existing.voice,
            calling_method: calling_method !== undefined ? calling_method : existing.calling_method,
            calling_number_type: calling_number_type !== undefined ? (calling_number_type === 'dedicated' ? 'dedicated' : 'general') : existing.calling_number_type,
            calling_number: calling_number_type === 'dedicated' && calling_number ? String(calling_number).trim() : (calling_number_type === 'general' ? null : existing.calling_number),
            tts_pace: tts_pace !== undefined ? Number(tts_pace) : existing.tts_pace,
            max_call_duration: max_call_duration !== undefined ? Number(max_call_duration) : existing.max_call_duration,
            deliverables: finalDeliverables,
            oem: oem !== undefined ? (oem ? oem.trim() : null) : undefined,
            use_case: use_case !== undefined ? (use_case ? use_case.trim() : null) : undefined,
            is_deleted: false
          }
        });
        const attachedKbs = kbValidation.provided
          ? await syncAgentKnowledgeBasesLocal(reactivated.id, kbValidation.items)
          : [];
        return Responder.success(res, {
          ...reactivated,
          deliverables: filterOutSystemDeliverables(reactivated.deliverables),
          knowledge_bases: attachedKbs
        });
      }
      return Responder.badRequest(res, `An agent with name '${agent_name}' already exists.`);
    }

    const agent = await prisma.callAgent.create({
      data: {
        id: targetAgentId,
        org_id: targetOrgId,
        agent_name: agent_name.trim(),
        description: description ? description.trim() : null,
        parameters: parsedParams !== undefined ? parsedParams : undefined,
        goal_key: goal_key ? goal_key.trim() : null,
        goal_value: goal_value ? goal_value.trim() : null,
        user_id: user_id ? user_id : null,
        system_instruction: system_instruction || null,
        first_message: first_message || null,
        language: language || 'Hindi',
        additional_languages: parsedAdditionalLangs,
        voice: voice || 'meera',
        calling_method: calling_method || 'traditional',
        calling_number_type: calling_number_type === 'dedicated' ? 'dedicated' : 'general',
        calling_number: calling_number_type === 'dedicated' && calling_number ? String(calling_number).trim() : null,
        tts_pace: tts_pace !== undefined ? Number(tts_pace) : 1.05,
        max_call_duration: max_call_duration !== undefined ? Number(max_call_duration) : 5,
        deliverables: finalDeliverables,
        oem: oem ? oem.trim() : null,
        use_case: use_case ? use_case.trim() : null
      }
    });

    const attachedKbs = kbValidation.provided
      ? await syncAgentKnowledgeBasesLocal(agent.id, kbValidation.items)
      : [];

    return Responder.created(res, {
      ...agent,
      deliverables: filterOutSystemDeliverables(agent.deliverables),
      knowledge_bases: attachedKbs
    });
  } catch (error) {
    console.error('Error creating call agent:', error.message);
    return Responder.error(res, 'Failed to deploy call agent.');
  }
};

// PUT /api/agent/:id - Update an existing call agent and sync to Vistara AI
const updateAgent = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      agent_name,
      description,
      parameters,
      goal_key,
      goal_value,
      user_id,
      system_instruction,
      first_message,
      language,
      additional_languages,
      voice,
      calling_method,
      calling_number_type,
      calling_number,
      tts_pace,
      max_call_duration,
      deliverables,
      oem,
      use_case
    } = req.body;

    const validationError = validateCallAgentInput(agent_name);
    if (validationError) {
      return Responder.badRequest(res, validationError);
    }

    if (!oem || typeof oem !== 'string' || !oem.trim()) {
      return Responder.badRequest(res, 'OEM is required.');
    }
    if (!use_case || typeof use_case !== 'string' || !use_case.trim()) {
      return Responder.badRequest(res, 'Use Case is required.');
    }

    if (system_instruction && typeof system_instruction === 'string' && system_instruction.length > 45000) {
      return Responder.badRequest(res, 'System instruction cannot exceed 45,000 characters.');
    }

    let parsedParams = undefined;
    if (parameters !== undefined) {
      if (Array.isArray(parameters)) {
        parsedParams = parameters;
      } else {
        try {
          parsedParams = typeof parameters === 'string' ? JSON.parse(parameters) : parameters;
        } catch (e) {
          return Responder.badRequest(res, 'Agent parameters must be a valid JSON array.');
        }
      }
      if (!Array.isArray(parsedParams)) {
        return Responder.badRequest(res, 'Agent parameters must be an array.');
      }
    }

    let parsedDeliverables = undefined;
    if (deliverables !== undefined) {
      if (Array.isArray(deliverables)) {
        parsedDeliverables = deliverables;
      } else {
        try {
          parsedDeliverables = typeof deliverables === 'string' ? JSON.parse(deliverables) : deliverables;
        } catch (e) {
          return Responder.badRequest(res, 'Deliverables must be a valid JSON array.');
        }
      }
      if (!Array.isArray(parsedDeliverables)) {
        return Responder.badRequest(res, 'Deliverables must be an array.');
      }
    }

    let parsedAdditionalLangs = [];
    if (additional_languages !== undefined) {
      if (Array.isArray(additional_languages)) {
        parsedAdditionalLangs = additional_languages;
      } else if (typeof additional_languages === 'string') {
        try {
          parsedAdditionalLangs = JSON.parse(additional_languages);
        } catch (e) {
          parsedAdditionalLangs = [];
        }
      }
      if (!Array.isArray(parsedAdditionalLangs)) {
        parsedAdditionalLangs = [];
      }
    }

    // Verify agent exists and belongs to the tenant
    const existingWhere = { id };
    if (req.user.role !== 'SUPERADMIN') {
      existingWhere.org_id = req.user.org_id;
    }
    const existing = await prisma.callAgent.findFirst({
      where: existingWhere
    });

    if (!existing || existing.is_deleted) {
      return Responder.notFound(res, 'Agent not found.');
    }

    if (existing.user_id && user_id !== undefined && user_id !== existing.user_id) {
      return Responder.badRequest(res, 'The mapped user for this agent is permanent and cannot be modified.');
    }

    // Check if target agent name conflict exists under this tenant
    if (existing.agent_name.trim().toLowerCase() !== agent_name.trim().toLowerCase()) {
      const conflictWhere = {
        agent_name: {
          equals: agent_name.trim(),
          mode: 'insensitive'
        },
        id: { not: id },
        is_deleted: false
      };
      if (req.user.role !== 'SUPERADMIN') {
        conflictWhere.org_id = req.user.org_id;
      } else {
        conflictWhere.org_id = existing.org_id;
      }
      const conflict = await prisma.callAgent.findFirst({
        where: conflictWhere
      });
      if (conflict) {
        return Responder.badRequest(res, `Agent name '${agent_name}' is already assigned to another agent.`);
      }
    }

    const targetDeliverables = parsedDeliverables !== undefined ? parsedDeliverables : (existing.deliverables || []);
    const finalDeliverables = ensureSystemDeliverables(targetDeliverables);

    const rawKbInput = req.body.knowledge_bases !== undefined ? req.body.knowledge_bases : req.body.knowledge_base_ids;
    const kbValidation = await parseAndValidateKnowledgeBases(rawKbInput, req, existing.org_id);
    if (kbValidation.error) {
      return Responder.badRequest(res, kbValidation.error);
    }
    const providerKbPayload = kbValidation.provided ? toProviderKnowledgePayload(kbValidation.items) : undefined;

    const updateData = {
      agent_name: agent_name.trim(),
      description: description !== undefined ? (description ? description.trim() : null) : undefined,
      parameters: parsedParams !== undefined ? parsedParams : undefined,
      goal_key: goal_key !== undefined ? (goal_key ? goal_key.trim() : null) : undefined,
      goal_value: goal_value !== undefined ? (goal_value ? goal_value.trim() : null) : undefined,
      user_id: user_id !== undefined ? (user_id ? user_id : null) : undefined,
      system_instruction: system_instruction !== undefined ? system_instruction : undefined,
      first_message: first_message !== undefined ? first_message : undefined,
      language: language !== undefined ? language : undefined,
      additional_languages: parsedAdditionalLangs !== undefined ? parsedAdditionalLangs : undefined,
      voice: voice !== undefined ? voice : undefined,
      calling_method: calling_method !== undefined ? calling_method : undefined,
      calling_number_type: calling_number_type !== undefined ? (calling_number_type === 'dedicated' ? 'dedicated' : 'general') : undefined,
      calling_number: calling_number_type !== undefined
        ? (calling_number_type === 'dedicated' && calling_number ? String(calling_number).trim() : null)
        : (calling_number !== undefined ? (calling_number ? String(calling_number).trim() : null) : undefined),
      tts_pace: tts_pace !== undefined ? Number(tts_pace) : undefined,
      max_call_duration: max_call_duration !== undefined ? Number(max_call_duration) : undefined,
      deliverables: finalDeliverables,
      oem: oem !== undefined ? (oem ? oem.trim() : null) : undefined,
      use_case: use_case !== undefined ? (use_case ? use_case.trim() : null) : undefined
    };

    if (req.user.role === 'SUPERADMIN') {
      if (req.body.org_id) {
        updateData.org_id = req.body.org_id;
      } else if (user_id) {
        const dbUser = await prisma.user.findUnique({ where: { id: user_id } });
        if (dbUser && dbUser.org_id) {
          updateData.org_id = dbUser.org_id;
        }
      }
    }

    const updated = await prisma.callAgent.update({
      where: { id },
      data: updateData,
      include: {
        knowledgeBases: {
          include: { knowledgeBase: true },
          orderBy: [{ priority: 'desc' }, { created_at: 'asc' }]
        }
      }
    });

    const attachedKbs = kbValidation.provided
      ? await syncAgentKnowledgeBasesLocal(id, kbValidation.items)
      : formatAgentKnowledgeBases(updated);

    // Bidirectional sync: update the agent on Vistara AI provider
    try {
      console.log(`[Agent Controller] Syncing update to Vistara AI provider for agent ${id}...`);
      const vistaraUpdateFields = {
        name: updated.agent_name,
        status: 'active',
        webhook_url: vistaraService.getWebhookUrl()
      };
      if (updated.system_instruction !== null && updated.system_instruction !== undefined) {
        vistaraUpdateFields.system_instruction = updated.system_instruction;
      }
      if (updated.first_message !== null && updated.first_message !== undefined) {
        vistaraUpdateFields.first_message = updated.first_message;
      }
      if (updated.voice) vistaraUpdateFields.voice = updated.voice;
      if (updated.language) vistaraUpdateFields.language = updated.language;
      if (parsedAdditionalLangs !== undefined) {
        vistaraUpdateFields.additional_languages = parsedAdditionalLangs;
      }
      if (updated.calling_method) vistaraUpdateFields.calling_method = updated.calling_method;
      if (updated.tts_pace !== null && updated.tts_pace !== undefined) {
        vistaraUpdateFields.tts_pace = Number(updated.tts_pace);
      }
      if (updated.max_call_duration !== null && updated.max_call_duration !== undefined) {
        vistaraUpdateFields.max_call_duration = Number(updated.max_call_duration);
      }
      vistaraUpdateFields.deliverables = formatDeliverablesForProvider(updated.deliverables);
      if (providerKbPayload !== undefined) {
        vistaraUpdateFields.knowledge_bases = providerKbPayload;
      }

      await vistaraService.updateAgent(id, vistaraUpdateFields);
      console.log(`[Agent Controller] Successfully synced update to Vistara AI agent ${id}`);
    } catch (vistaraErr) {
      console.error(`[Agent Controller] Failed to update agent at Vistara AI provider:`, vistaraErr.message);
    }

    const { knowledgeBases, ...updatedClean } = updated;
    return Responder.success(res, {
      ...updatedClean,
      deliverables: filterOutSystemDeliverables(updated.deliverables),
      knowledge_bases: attachedKbs
    });
  } catch (error) {
    console.error('Error updating call agent:', error.message);
    return Responder.error(res, 'Failed to update call agent details.');
  }
};

// DELETE /api/agent/:id - Soft Delete a call agent and pause it on Vistara AI
const deleteAgent = async (req, res) => {
  try {
    const { id } = req.params;

    const existingAgentWhere = { id };
    if (req.user.role !== 'SUPERADMIN') {
      existingAgentWhere.org_id = req.user.org_id;
    }
    const existing = await prisma.callAgent.findFirst({
      where: existingAgentWhere
    });

    if (!existing || existing.is_deleted) {
      return Responder.notFound(res, 'Agent not found or already deleted.');
    }

    await prisma.callAgent.update({
      where: { id },
      data: { is_deleted: true }
    });

    // Pause agent on Vistara AI provider
    try {
      await vistaraService.pauseAgent(id);
      console.log(`[Agent Controller] Successfully paused Vistara AI agent ${id}`);
    } catch (vistaraErr) {
      console.error(`[Agent Controller] Failed to pause agent on Vistara AI provider:`, vistaraErr.message);
    }

    return Responder.success(res, { message: 'Call agent has been successfully soft-deleted and paused at provider.' });
  } catch (error) {
    console.error('Error soft-deleting agent:', error.message);
    return Responder.error(res, 'Failed to remove call agent.');
  }
};

module.exports = {
  getAgents,
  getAgentById,
  testCall,
  createAgent,
  updateAgent,
  deleteAgent
};
