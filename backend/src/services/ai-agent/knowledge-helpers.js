// Knowledge Base context and mutation helpers bridging Prisma KnowledgeBase and Vistara /api/v1.
const prisma = require('../../config/prisma');
const vistaraService = require('../ai.service');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractSectionTitles(kb) {
  const titles = [];
  if (kb?.source_type === 'faq' && Array.isArray(kb.faqs)) {
    for (const f of kb.faqs) {
      if (f?.question) titles.push(String(f.question).trim().slice(0, 80));
      if (titles.length >= 12) break;
    }
    return titles;
  }
  if (typeof kb?.raw_text === 'string' && kb.raw_text.trim()) {
    const lines = kb.raw_text.split('\n');
    for (const line of lines) {
      const m = line.match(/^#{1,3}\s+(.+)/);
      if (m) titles.push(m[1].trim().slice(0, 80));
      if (titles.length >= 12) break;
    }
  }
  return titles;
}

async function resolveOwnedKnowledgeBases(rawList, user) {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  const seen = new Set();
  const normalized = [];
  for (let i = 0; i < rawList.length && normalized.length < 5; i++) {
    const entry = rawList[i];
    const kbId = typeof entry === 'string'
      ? entry.trim()
      : (typeof entry?.knowledge_base_id === 'string' ? entry.knowledge_base_id.trim() : '');
    if (!UUID_RE.test(kbId)) {
      throw Object.assign(new Error(`Invalid knowledge_base_id at index ${i}.`), { status: 400 });
    }
    if (seen.has(kbId)) continue;
    seen.add(kbId);
    normalized.push({
      knowledge_base_id: kbId,
      enabled: typeof entry === 'object' && entry !== null && entry.enabled !== undefined ? Boolean(entry.enabled) : true,
      priority: typeof entry === 'object' && entry !== null && Number.isFinite(Number(entry.priority))
        ? Math.max(0, Math.min(100, Math.trunc(Number(entry.priority))))
        : (rawList.length - i),
      usage_hint: typeof entry === 'object' && entry !== null && typeof entry.usage_hint === 'string'
        ? entry.usage_hint.trim().slice(0, 300)
        : null
    });
  }
  if (normalized.length === 0) return [];

  const ids = normalized.map(k => k.knowledge_base_id);
  const where = { id: { in: ids }, is_deleted: false };
  if (user?.role !== 'SUPERADMIN') {
    where.OR = user?.org_id ? [{ org_id: user.org_id }, { user_id: user.id }] : [{ user_id: user.id }];
  }
  const found = await prisma.knowledgeBase.findMany({ where, select: { id: true } });
  if (found.length !== ids.length) {
    throw Object.assign(new Error('One or more selected knowledge bases do not exist or are not accessible.'), { status: 404 });
  }
  return normalized;
}

async function getKnowledgeBaseSummariesForPrompt(kbItems = []) {
  const normalized = (Array.isArray(kbItems) ? kbItems : [])
    .map(item => (typeof item === 'string' ? { knowledge_base_id: item, enabled: true } : item))
    .filter(item => item?.knowledge_base_id && item.enabled !== false);
  if (normalized.length === 0) return [];

  const ids = [...new Set(normalized.map(n => n.knowledge_base_id))];
  const metaById = new Map(normalized.map(n => [n.knowledge_base_id, n]));

  const rows = await prisma.knowledgeBase.findMany({
    where: { id: { in: ids }, is_deleted: false }
  });
  const rowById = new Map(rows.map(r => [r.id, r]));

  return ids.map(id => {
    const r = rowById.get(id);
    if (!r) return null;
    const link = metaById.get(id) || {};
    return {
      id: r.id,
      name: r.name,
      source_type: r.source_type,
      status: r.status,
      chunk_count: r.chunk_count,
      source_url: r.source_url || null,
      usage_hint: link.usage_hint || null,
      priority: link.priority ?? 0,
      section_titles: extractSectionTitles(r)
    };
  }).filter(Boolean);
}

async function getAgentKnowledgeBasesFormatted(agentId) {
  const links = await prisma.agentKnowledgeBase.findMany({
    where: { agent_id: agentId },
    include: { knowledgeBase: true },
    orderBy: [{ priority: 'desc' }, { created_at: 'asc' }]
  });
  return links.map(link => ({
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

async function listKnowledgeBasesForHelper({ orgId = null, userId = null, isAdmin = true } = {}) {
  const where = { is_deleted: false };
  if (!isAdmin) {
    where.OR = orgId ? [{ org_id: orgId }, { user_id: userId }] : [{ user_id: userId }];
  }
  const rows = await prisma.knowledgeBase.findMany({
    where,
    include: {
      agents: {
        include: { agent: { select: { id: true, agent_name: true } } }
      }
    },
    orderBy: { created_at: 'desc' }
  });
  return rows.map(r => ({
    ...r,
    attached_agents: (r.agents || []).map(a => ({
      agent_id: a.agent_id,
      agent_name: a.agent?.agent_name || ''
    }))
  }));
}

async function getKnowledgeBaseContent(kbId) {
  const local = await prisma.knowledgeBase.findUnique({ where: { id: kbId } });
  if (!local || local.is_deleted) return null;
  if ((local.source_type === 'faq' && !local.faqs) || (local.source_type === 'text' && !local.raw_text)) {
    try {
      const upstream = await vistaraService.getKnowledgeBase(kbId);
      if (upstream?.knowledgeBase) {
        return prisma.knowledgeBase.update({
          where: { id: kbId },
          data: {
            raw_text: upstream.knowledgeBase.raw_text ?? local.raw_text,
            faqs: upstream.knowledgeBase.faqs ?? local.faqs
          }
        });
      }
    } catch (_) {}
  }
  return local;
}

async function createTextOrFaqKb({ orgId = null, userId = null, name, sourceType = 'text', text = '', faqs = null }) {
  const upstream = await vistaraService.createTextKnowledgeBase({
    name,
    source_type: sourceType,
    ...(sourceType === 'faq' ? { faqs } : { text })
  });
  const kb = upstream?.knowledgeBase;
  if (!kb?.id) throw new Error('Unexpected response from Vistara while creating knowledge base.');
  return prisma.knowledgeBase.upsert({
    where: { id: kb.id },
    create: {
      id: kb.id,
      org_id: orgId,
      user_id: userId,
      name: kb.name || name,
      description: kb.description ?? null,
      source_type: kb.source_type || sourceType,
      status: kb.status || 'ready',
      chunk_count: Number(kb.chunk_count || 0),
      char_count: Number(kb.char_count || 0),
      raw_text: sourceType === 'faq' ? null : (text || null),
      faqs: sourceType === 'faq' ? (Array.isArray(faqs) ? faqs : []) : null,
      last_synced_at: kb.last_synced_at ? new Date(kb.last_synced_at) : new Date(),
      is_deleted: false
    },
    update: {
      name: kb.name || name,
      status: kb.status || 'ready',
      chunk_count: Number(kb.chunk_count || 0),
      char_count: Number(kb.char_count || 0),
      raw_text: sourceType === 'faq' ? null : (text || null),
      faqs: sourceType === 'faq' ? (Array.isArray(faqs) ? faqs : []) : null,
      is_deleted: false
    }
  });
}

async function updateTextOrFaqKb(kbId, { name, text, faqs }) {
  const payload = {};
  if (name !== undefined) payload.name = name;
  if (text !== undefined) payload.text = text;
  if (faqs !== undefined) payload.faqs = faqs;
  const upstream = await vistaraService.updateKnowledgeBase(kbId, payload);
  const kb = upstream?.knowledgeBase;
  return prisma.knowledgeBase.update({
    where: { id: kbId },
    data: {
      ...(kb?.name || name ? { name: kb?.name || name } : {}),
      ...(kb?.status ? { status: kb.status } : {}),
      ...(kb?.chunk_count !== undefined ? { chunk_count: Number(kb.chunk_count) } : {}),
      ...(kb?.char_count !== undefined ? { char_count: Number(kb.char_count) } : {}),
      ...(text !== undefined ? { raw_text: text } : {}),
      ...(faqs !== undefined ? { faqs } : {}),
      last_synced_at: kb?.last_synced_at ? new Date(kb.last_synced_at) : new Date()
    }
  });
}

async function syncUrlKb(kbId) {
  const upstream = await vistaraService.syncKnowledgeBase(kbId);
  const kb = upstream?.knowledgeBase;
  if (!kb?.id) return null;
  return prisma.knowledgeBase.update({
    where: { id: kbId },
    data: {
      status: kb.status || 'processing',
      chunk_count: Number(kb.chunk_count || 0),
      char_count: Number(kb.char_count || 0),
      error_message: kb.error_message ?? null,
      last_synced_at: kb.last_synced_at ? new Date(kb.last_synced_at) : new Date()
    }
  });
}

module.exports = {
  resolveOwnedKnowledgeBases,
  getKnowledgeBaseSummariesForPrompt,
  getAgentKnowledgeBasesFormatted,
  listKnowledgeBasesForHelper,
  getKnowledgeBaseContent,
  createTextOrFaqKb,
  updateTextOrFaqKb,
  syncUrlKb
};
