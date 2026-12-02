const prisma = require('../config/prisma');
const Responder = require('../utils/responder');
const vistaraService = require('../services/ai.service');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function buildTenantFilter(req) {
  const filter = { is_deleted: false };
  if (req.user.role !== 'SUPERADMIN') {
    if (req.user.org_id) {
      filter.OR = [{ org_id: req.user.org_id }, { user_id: req.user.id }];
    } else {
      filter.user_id = req.user.id;
    }
  } else if (req.query?.org_id) {
    filter.org_id = String(req.query.org_id);
  }
  return filter;
}

function getTargetOrgId(req) {
  if (req.user.role === 'SUPERADMIN' && req.body?.org_id) {
    return String(req.body.org_id);
  }
  return req.user.org_id || null;
}

async function upsertLocalKnowledgeBase(vistaraKb, { orgId = null, userId = null, rawText = undefined, faqs = undefined } = {}) {
  if (!vistaraKb?.id) return null;
  const data = {
    name: vistaraKb.name || 'Knowledge Source',
    description: vistaraKb.description ?? null,
    source_type: vistaraKb.source_type || 'text',
    source_url: vistaraKb.source_url ?? null,
    file_name: vistaraKb.file_name ?? null,
    file_size_bytes: vistaraKb.file_size_bytes ?? null,
    status: vistaraKb.status || 'processing',
    error_message: vistaraKb.error_message ?? null,
    auto_refresh_hours: vistaraKb.auto_refresh_hours ?? null,
    chunk_count: Number(vistaraKb.chunk_count || 0),
    char_count: Number(vistaraKb.char_count || 0),
    last_synced_at: vistaraKb.last_synced_at ? new Date(vistaraKb.last_synced_at) : null,
    is_deleted: false
  };
  if (rawText !== undefined) data.raw_text = rawText;
  if (faqs !== undefined) data.faqs = faqs;

  return prisma.knowledgeBase.upsert({
    where: { id: vistaraKb.id },
    create: {
      id: vistaraKb.id,
      org_id: orgId,
      user_id: userId,
      ...data
    },
    update: data
  });
}

function sendProviderError(res, err, fallback) {
  const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  return res.status(status).json({
    success: false,
    message: err?.message || fallback,
    error: err?.message || fallback
  });
}

// GET /api/knowledge-base - List org-scoped knowledge bases (refreshes processing items from Vistara)
const listKnowledgeBases = async (req, res) => {
  try {
    const where = buildTenantFilter(req);
    let rows = await prisma.knowledgeBase.findMany({
      where,
      include: {
        agents: {
          select: { agent_id: true, enabled: true, priority: true, usage_hint: true }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    const needsRefresh = rows.some((r) => r.status === 'processing' || r.status === 'queued');
    if (needsRefresh) {
      try {
        const upstream = await vistaraService.listKnowledgeBases();
        const remoteList = Array.isArray(upstream?.knowledgeBases) ? upstream.knowledgeBases : [];
        const remoteMap = new Map(remoteList.map((k) => [k.id, k]));

        for (const row of rows) {
          const remote = remoteMap.get(row.id);
          if (remote && (remote.status !== row.status || remote.chunk_count !== row.chunk_count || remote.error_message !== row.error_message)) {
            await upsertLocalKnowledgeBase(remote, { orgId: row.org_id, userId: row.user_id });
          }
        }
        rows = await prisma.knowledgeBase.findMany({
          where,
          include: {
            agents: {
              select: { agent_id: true, enabled: true, priority: true, usage_hint: true }
            }
          },
          orderBy: { created_at: 'desc' }
        });
      } catch (syncErr) {
        console.warn('[Knowledge Controller] Non-fatal Vistara status refresh error:', syncErr.message);
      }
    }

    return Responder.success(res, { knowledgeBases: rows });
  } catch (err) {
    console.error('[Knowledge Controller] listKnowledgeBases error:', err.message);
    return Responder.error(res, 'Failed to list knowledge bases.');
  }
};

// GET /api/knowledge-base/:id - Get full KB detail (including raw_text / faqs)
const getKnowledgeBaseById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return Responder.badRequest(res, 'Invalid knowledge base ID.');

    const where = { ...buildTenantFilter(req), id };
    const existing = await prisma.knowledgeBase.findFirst({ where });
    if (!existing) return Responder.notFound(res, 'Knowledge base not found.');

    try {
      const upstream = await vistaraService.getKnowledgeBase(id);
      if (upstream?.knowledgeBase) {
        const synced = await upsertLocalKnowledgeBase(upstream.knowledgeBase, {
          orgId: existing.org_id,
          userId: existing.user_id,
          rawText: upstream.knowledgeBase.raw_text ?? existing.raw_text,
          faqs: upstream.knowledgeBase.faqs ?? existing.faqs
        });
        return Responder.success(res, { knowledgeBase: synced });
      }
    } catch (syncErr) {
      console.warn(`[Knowledge Controller] Vistara detail fetch notice for ${id}:`, syncErr.message);
    }

    return Responder.success(res, { knowledgeBase: existing });
  } catch (err) {
    console.error('[Knowledge Controller] getKnowledgeBaseById error:', err.message);
    return Responder.error(res, 'Failed to load knowledge base.');
  }
};

// POST /api/knowledge-base/pdf - Upload PDF (<= 10 MB) to Vistara and save locally
const createPdfKnowledgeBase = async (req, res) => {
  try {
    if (!req.file) {
      return Responder.badRequest(res, 'Please select a PDF file to upload.');
    }
    const upstream = await vistaraService.createPdfKnowledgeBase({
      buffer: req.file.buffer,
      fileName: req.file.originalname,
      mimeType: req.file.mimetype,
      name: req.body?.name,
      description: req.body?.description
    });
    const kb = upstream?.knowledgeBase;
    if (!kb?.id) {
      return Responder.error(res, 'Unexpected response from voice provider.');
    }

    const saved = await upsertLocalKnowledgeBase(kb, {
      orgId: getTargetOrgId(req),
      userId: req.user.id
    });
    return Responder.success(res, { knowledgeBase: saved }, 202);
  } catch (err) {
    console.error('[Knowledge Controller] createPdfKnowledgeBase error:', err.message);
    return sendProviderError(res, err, 'Failed to upload PDF knowledge base.');
  }
};

// POST /api/knowledge-base/url - Add website URL KB
const createUrlKnowledgeBase = async (req, res) => {
  try {
    const { name, description, url, auto_refresh_hours } = req.body || {};
    if (!url || typeof url !== 'string' || !url.trim()) {
      return Responder.badRequest(res, 'Website URL is required.');
    }

    const upstream = await vistaraService.createUrlKnowledgeBase({
      name: name ? String(name).trim() : undefined,
      description: description ? String(description).trim() : undefined,
      url: url.trim(),
      auto_refresh_hours: auto_refresh_hours ? Number(auto_refresh_hours) : null
    });
    const kb = upstream?.knowledgeBase;
    if (!kb?.id) {
      return Responder.error(res, 'Unexpected response from voice provider.');
    }

    const saved = await upsertLocalKnowledgeBase(kb, {
      orgId: getTargetOrgId(req),
      userId: req.user.id
    });
    return Responder.success(res, { knowledgeBase: saved }, 202);
  } catch (err) {
    console.error('[Knowledge Controller] createUrlKnowledgeBase error:', err.message);
    return sendProviderError(res, err, 'Failed to add website URL knowledge base.');
  }
};

// POST /api/knowledge-base/text - Create Text or FAQ KB
const createTextKnowledgeBase = async (req, res) => {
  try {
    const { name, description, source_type, text, faqs } = req.body || {};
    const upstream = await vistaraService.createTextKnowledgeBase({
      name,
      description,
      source_type,
      text,
      faqs
    });
    const kb = upstream?.knowledgeBase;
    if (!kb?.id) {
      return Responder.error(res, 'Unexpected response from voice provider.');
    }

    const saved = await upsertLocalKnowledgeBase(kb, {
      orgId: getTargetOrgId(req),
      userId: req.user.id,
      rawText: source_type === 'faq' ? null : (text || null),
      faqs: source_type === 'faq' ? (Array.isArray(faqs) ? faqs : []) : null
    });
    return Responder.created(res, { knowledgeBase: saved });
  } catch (err) {
    console.error('[Knowledge Controller] createTextKnowledgeBase error:', err.message);
    return sendProviderError(res, err, 'Failed to create knowledge base.');
  }
};

// PUT /api/knowledge-base/:id - Update KB on Vistara and locally
const updateKnowledgeBase = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return Responder.badRequest(res, 'Invalid knowledge base ID.');

    const existing = await prisma.knowledgeBase.findFirst({
      where: { ...buildTenantFilter(req), id }
    });
    if (!existing) return Responder.notFound(res, 'Knowledge base not found.');

    const { name, description, text, faqs, url, auto_refresh_hours } = req.body || {};
    const payload = {};
    if (name !== undefined) payload.name = name;
    if (description !== undefined) payload.description = description;
    if (text !== undefined) payload.text = text;
    if (faqs !== undefined) payload.faqs = faqs;
    if (url !== undefined) payload.url = url;
    if (auto_refresh_hours !== undefined) payload.auto_refresh_hours = auto_refresh_hours;

    const upstream = await vistaraService.updateKnowledgeBase(id, payload);
    const kb = upstream?.knowledgeBase;
    if (!kb?.id) {
      return Responder.error(res, 'Unexpected response from voice provider.');
    }

    const saved = await upsertLocalKnowledgeBase(kb, {
      orgId: existing.org_id,
      userId: existing.user_id,
      rawText: text !== undefined ? text : existing.raw_text,
      faqs: faqs !== undefined ? faqs : existing.faqs
    });
    return Responder.success(res, { knowledgeBase: saved });
  } catch (err) {
    console.error('[Knowledge Controller] updateKnowledgeBase error:', err.message);
    return sendProviderError(res, err, 'Failed to update knowledge base.');
  }
};

// POST /api/knowledge-base/:id/sync - Re-sync a URL KB
const syncKnowledgeBase = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return Responder.badRequest(res, 'Invalid knowledge base ID.');

    const existing = await prisma.knowledgeBase.findFirst({
      where: { ...buildTenantFilter(req), id }
    });
    if (!existing) return Responder.notFound(res, 'Knowledge base not found.');

    const upstream = await vistaraService.syncKnowledgeBase(id);
    const kb = upstream?.knowledgeBase;
    if (!kb?.id) {
      return Responder.error(res, 'Unexpected response from voice provider.');
    }

    const saved = await upsertLocalKnowledgeBase(kb, {
      orgId: existing.org_id,
      userId: existing.user_id
    });
    return Responder.success(res, { knowledgeBase: saved });
  } catch (err) {
    console.error('[Knowledge Controller] syncKnowledgeBase error:', err.message);
    return sendProviderError(res, err, 'Failed to sync URL knowledge base.');
  }
};

// DELETE /api/knowledge-base/:id - Delete KB from Vistara and locally
const deleteKnowledgeBase = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return Responder.badRequest(res, 'Invalid knowledge base ID.');

    const existing = await prisma.knowledgeBase.findFirst({
      where: { ...buildTenantFilter(req), id }
    });
    if (!existing) return Responder.notFound(res, 'Knowledge base not found.');

    try {
      await vistaraService.deleteKnowledgeBase(id);
    } catch (upstreamErr) {
      if (upstreamErr?.status !== 404) {
        throw upstreamErr;
      }
    }

    await prisma.$transaction([
      prisma.agentKnowledgeBase.deleteMany({ where: { knowledge_base_id: id } }),
      prisma.knowledgeBase.delete({ where: { id } })
    ]);

    return Responder.success(res, { deleted: true });
  } catch (err) {
    console.error('[Knowledge Controller] deleteKnowledgeBase error:', err.message);
    return sendProviderError(res, err, 'Failed to delete knowledge base.');
  }
};

// POST /api/knowledge-base/search-test - Retrieval playground via Vistara
const searchTestKnowledgeBase = async (req, res) => {
  try {
    const { agentId, knowledgeBaseIds, query, bypassCache } = req.body || {};
    if (!query || typeof query !== 'string' || !query.trim()) {
      return Responder.badRequest(res, 'Please enter a test query.');
    }

    const payload = { query: query.trim(), bypassCache: Boolean(bypassCache) };
    if (agentId) {
      if (!UUID_RE.test(String(agentId))) return Responder.badRequest(res, 'Invalid agentId.');
      const agentWhere = { id: String(agentId), is_deleted: false };
      if (req.user.role !== 'SUPERADMIN') {
        agentWhere.OR = req.user.org_id
          ? [{ org_id: req.user.org_id }, { user_id: req.user.id }]
          : [{ user_id: req.user.id }];
      }
      const agent = await prisma.callAgent.findFirst({ where: agentWhere });
      if (!agent) return Responder.notFound(res, 'Agent not found.');
      payload.agentId = agent.id;
    } else if (Array.isArray(knowledgeBaseIds) && knowledgeBaseIds.length > 0) {
      const cleanIds = knowledgeBaseIds.filter((k) => typeof k === 'string' && UUID_RE.test(k));
      if (cleanIds.length === 0) return Responder.badRequest(res, 'Invalid knowledgeBaseIds.');
      const owned = await prisma.knowledgeBase.findMany({
        where: { ...buildTenantFilter(req), id: { in: cleanIds } },
        select: { id: true }
      });
      if (owned.length === 0) return Responder.badRequest(res, 'No accessible knowledge bases selected.');
      payload.knowledgeBaseIds = owned.map((k) => k.id);
    } else {
      return Responder.badRequest(res, 'Select an agent or at least one knowledge base to test.');
    }

    const result = await vistaraService.searchKnowledgeBases(payload);
    return Responder.success(res, result);
  } catch (err) {
    console.error('[Knowledge Controller] searchTestKnowledgeBase error:', err.message);
    return sendProviderError(res, err, 'Failed to run retrieval test.');
  }
};

module.exports = {
  listKnowledgeBases,
  getKnowledgeBaseById,
  createPdfKnowledgeBase,
  createUrlKnowledgeBase,
  createTextKnowledgeBase,
  updateKnowledgeBase,
  syncKnowledgeBase,
  deleteKnowledgeBase,
  searchTestKnowledgeBase
};
