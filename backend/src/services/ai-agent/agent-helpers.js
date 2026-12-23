// Shared agent formatting, deliverable normalization, revision hashing, and KB sync helpers
// reused by agent.controller.js, builder.service.js, and helper.service.js.
const crypto = require('crypto');
const prisma = require('../../config/prisma');

class AgentConflictError extends Error {
  constructor(message = 'This agent was changed somewhere else. Reload the page to see the latest version, then ask again.') {
    super(message);
    this.code = 'AGENT_CONFLICT';
    this.status = 409;
  }
}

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

function extractGoalFromDeliverables(deliverables) {
  const list = filterOutSystemDeliverables(deliverables);
  if (!Array.isArray(list) || list.length === 0) return { goal_key: null, goal_value: null };
  const goal = list.find(d => d && d.isGoal) || list.find(d => d && d.type === 'fixed');
  if (!goal || !goal.question) return { goal_key: null, goal_value: null };
  const opts = String(goal.options || '').split(',').map(s => s.trim()).filter(Boolean);
  return {
    goal_key: String(goal.question).trim().slice(0, 100),
    goal_value: String(goal.goalValue || opts[0] || 'Yes').trim().slice(0, 100)
  };
}

function formatAgentKnowledgeBases(agent) {
  if (!agent || !Array.isArray(agent.knowledgeBases)) return [];
  return agent.knowledgeBases.map(link => ({
    agent_id: link.agent_id,
    knowledge_base_id: link.knowledge_base_id,
    enabled: link.enabled,
    priority: link.priority,
    usage_hint: link.usage_hint || '',
    name: link.knowledgeBase?.name || link.name || '',
    description: link.knowledgeBase?.description ?? link.description ?? null,
    source_type: link.knowledgeBase?.source_type || link.source_type || 'text',
    source_url: link.knowledgeBase?.source_url ?? link.source_url ?? null,
    file_name: link.knowledgeBase?.file_name ?? link.file_name ?? null,
    status: link.knowledgeBase?.status || link.status || 'ready',
    error_message: link.knowledgeBase?.error_message ?? link.error_message ?? null,
    chunk_count: link.knowledgeBase?.chunk_count || link.chunk_count || 0,
    char_count: link.knowledgeBase?.char_count || link.char_count || 0,
    auto_refresh_hours: link.knowledgeBase?.auto_refresh_hours ?? link.auto_refresh_hours ?? null,
    last_synced_at: link.knowledgeBase?.last_synced_at ?? link.last_synced_at ?? null
  }));
}

function stripKnowledgeBasesRelation(agent) {
  if (!agent) return agent;
  const { knowledgeBases, ...rest } = agent;
  return {
    ...rest,
    knowledge_bases: Array.isArray(agent.knowledge_bases) ? agent.knowledge_bases : formatAgentKnowledgeBases(agent)
  };
}

async function syncAgentKnowledgeBasesLocal(agentId, items) {
  if (!agentId || !Array.isArray(items)) return [];
  await prisma.$transaction([
    prisma.agentKnowledgeBase.deleteMany({ where: { agent_id: agentId } }),
    ...items.map((item, idx) =>
      prisma.agentKnowledgeBase.create({
        data: {
          agent_id: agentId,
          knowledge_base_id: item.knowledge_base_id,
          enabled: item.enabled !== undefined ? Boolean(item.enabled) : true,
          priority: Number.isFinite(Number(item.priority)) ? Number(item.priority) : (items.length - idx),
          usage_hint: item.usage_hint || null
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
    enabled: Boolean(item.enabled !== false),
    priority: Number.isFinite(Number(item.priority)) ? Number(item.priority) : 0,
    ...(item.usage_hint ? { usage_hint: item.usage_hint } : {})
  }));
}

function normalizeTransferPhone(rawPhone) {
  const cleaned = String(rawPhone || '').replace(/[\s\-()]/g, '');
  if (!cleaned) return '';
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^[1-9]\d{7,14}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

const VALID_TRANSFER_STRATEGIES = new Set(['hierarchy', 'round_robin']);

function normalizeAndValidateTransferDestinations(rawInput) {
  if (rawInput === undefined) return { provided: false, items: undefined };
  if (rawInput === null) return { provided: true, items: [] };

  let parsed = rawInput;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (_) {
      return { error: 'transfer_destinations must be a valid JSON array.' };
    }
  }
  if (!Array.isArray(parsed)) {
    return { error: 'transfer_destinations must be an array.' };
  }

  const seenDeptLabels = new Set();
  const normalized = [];

  for (let i = 0; i < parsed.length; i++) {
    const dest = parsed[i];
    if (!dest || typeof dest !== 'object') {
      return { error: `Transfer department at position ${i + 1} is invalid.` };
    }

    const deptLabel = String(dest.label || '').trim();
    if (!deptLabel) {
      return { error: `Transfer department #${i + 1} must have a department label (e.g. "Sales").` };
    }
    if (deptLabel.length > 100) {
      return { error: `Transfer department label "${deptLabel.slice(0, 30)}..." cannot exceed 100 characters.` };
    }
    const deptKey = deptLabel.toLowerCase();
    if (seenDeptLabels.has(deptKey)) {
      return { error: `Duplicate transfer department label "${deptLabel}". Each department must have a unique label.` };
    }
    seenDeptLabels.add(deptKey);

    const strategy = dest.strategy !== undefined && dest.strategy !== null && String(dest.strategy).trim() !== ''
      ? String(dest.strategy).trim().toLowerCase()
      : 'hierarchy';
    if (!VALID_TRANSFER_STRATEGIES.has(strategy)) {
      return { error: `Invalid transfer strategy "${dest.strategy}" for department "${deptLabel}". Use "hierarchy" or "round_robin".` };
    }

    const rawTimeout = dest.ring_timeout !== undefined && dest.ring_timeout !== null && dest.ring_timeout !== ''
      ? Number(dest.ring_timeout)
      : 20;
    if (!Number.isFinite(rawTimeout) || rawTimeout < 5 || rawTimeout > 120) {
      return { error: `Ring timeout for department "${deptLabel}" must be between 5 and 120 seconds.` };
    }
    const ring_timeout = Math.round(rawTimeout);

    if (!Array.isArray(dest.numbers) || dest.numbers.length === 0) {
      return { error: `Department "${deptLabel}" must have at least one phone number.` };
    }

    const seenPhones = new Set();
    const cleanNumbers = [];
    for (let j = 0; j < dest.numbers.length; j++) {
      const entry = dest.numbers[j];
      if (!entry || typeof entry !== 'object') {
        return { error: `Invalid number entry #${j + 1} in department "${deptLabel}".` };
      }
      const numLabel = String(entry.label || '').trim();
      if (!numLabel) {
        return { error: `Contact name/label is required for number #${j + 1} in department "${deptLabel}".` };
      }
      if (numLabel.length > 100) {
        return { error: `Contact label "${numLabel.slice(0, 30)}..." in department "${deptLabel}" cannot exceed 100 characters.` };
      }
      const phone_number = normalizeTransferPhone(entry.phone_number);
      if (!/^\+[1-9]\d{7,14}$/.test(phone_number)) {
        return { error: `Invalid phone number for "${numLabel}" in department "${deptLabel}". Use E.164 format like +919876543210.` };
      }
      if (seenPhones.has(phone_number)) {
        return { error: `Duplicate phone number ${phone_number} in department "${deptLabel}".` };
      }
      seenPhones.add(phone_number);
      cleanNumbers.push({ label: numLabel, phone_number });
    }

    normalized.push({
      label: deptLabel,
      strategy,
      ring_timeout,
      numbers: cleanNumbers
    });
  }

  return { provided: true, items: normalized };
}

function agentContentRevision(agent) {
  if (!agent) return '';
  const kbs = Array.isArray(agent.knowledge_bases)
    ? agent.knowledge_bases
    : formatAgentKnowledgeBases(agent);
  const payload = {
    agent_name: agent.agent_name || '',
    system_instruction: agent.system_instruction || '',
    first_message: agent.first_message || '',
    language: agent.language || 'Hindi',
    additional_languages: Array.isArray(agent.additional_languages) ? agent.additional_languages : [],
    voice: agent.voice || 'meera',
    tts_pace: Number(agent.tts_pace ?? 1.05),
    max_call_duration: Number(agent.max_call_duration ?? 5),
    deliverables: filterOutSystemDeliverables(agent.deliverables || []),
    transfer_destinations: Array.isArray(agent.transfer_destinations) ? agent.transfer_destinations : [],
    goal_key: agent.goal_key || '',
    goal_value: agent.goal_value || '',
    knowledge_bases: kbs.map(k => ({
      knowledge_base_id: k.knowledge_base_id,
      enabled: k.enabled !== false,
      priority: Number(k.priority || 0),
      usage_hint: k.usage_hint || ''
    }))
  };
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

function sanitizeAgentForClient(agent) {
  if (!agent) return agent;
  const formatted = stripKnowledgeBasesRelation(agent);
  const cleaned = {
    ...formatted,
    deliverables: filterOutSystemDeliverables(agent.deliverables)
  };
  cleaned.content_rev = agentContentRevision(cleaned);
  return cleaned;
}

function validatePhone(phone) {
  const cleaned = String(phone || '').replace(/[\s-()]/g, '');
  return /^\+?[1-9]\d{7,14}$/.test(cleaned);
}

module.exports = {
  AgentConflictError,
  SYSTEM_DELIVERABLES,
  ensureSystemDeliverables,
  filterOutSystemDeliverables,
  formatDeliverablesForProvider,
  extractGoalFromDeliverables,
  formatAgentKnowledgeBases,
  stripKnowledgeBasesRelation,
  syncAgentKnowledgeBasesLocal,
  toProviderKnowledgePayload,
  agentContentRevision,
  sanitizeAgentForClient,
  validatePhone,
  normalizeTransferPhone,
  normalizeAndValidateTransferDestinations
};
