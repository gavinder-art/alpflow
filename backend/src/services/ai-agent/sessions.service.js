// Daily free limits and per-session AI cost for the AI agent builder and edit helper.
const prisma = require('../../config/prisma');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

class DailyLimitError extends Error {
  constructor(kind, limit, resetsAt) {
    const what = kind === 'build' ? 'agent builds' : 'AI edit sessions';
    super(limit === 0
      ? `Free ${what} are not available on your account right now. You can still set things up manually.`
      : `You have used all ${limit} free ${what} for today. They reset at midnight (IST). You can still set things up manually.`);
    this.code = 'DAILY_LIMIT';
    this.status = 429;
    this.kind = kind;
    this.limit = limit;
    this.resetsAt = resetsAt;
  }
}

function istDayStart(now = new Date()) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const startIstAsUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  return new Date(startIstAsUtc - IST_OFFSET_MS);
}

const nextIstMidnight = (now = new Date()) => new Date(istDayStart(now).getTime() + 24 * 60 * 60 * 1000);

function limitSummary(limit, used, unlimited = false) {
  if (unlimited) return { limit: null, used, remaining: null, unlimited: true };
  return { limit, used, remaining: Math.max(0, limit - used), unlimited: false };
}

async function getAiAgentSettings() {
  const defaults = {
    enabled: true,
    dailyBuilds: 5,
    dailyEditSessions: 10,
    sessionIdleMinutes: 30
  };
  try {
    const rows = await prisma.systemSetting.findMany({
      where: {
        key: {
          in: [
            'ai_agent_enabled',
            'ai_agent_daily_builds',
            'ai_agent_daily_edit_sessions',
            'ai_agent_session_idle_minutes'
          ]
        }
      }
    });
    const map = Object.fromEntries(rows.map(r => [r.key, r.value]));
    return {
      enabled: map.ai_agent_enabled !== undefined ? map.ai_agent_enabled !== 'false' : defaults.enabled,
      dailyBuilds: Number.isFinite(Number(map.ai_agent_daily_builds)) ? Math.max(0, Math.trunc(Number(map.ai_agent_daily_builds))) : defaults.dailyBuilds,
      dailyEditSessions: Number.isFinite(Number(map.ai_agent_daily_edit_sessions)) ? Math.max(0, Math.trunc(Number(map.ai_agent_daily_edit_sessions))) : defaults.dailyEditSessions,
      sessionIdleMinutes: Number.isFinite(Number(map.ai_agent_session_idle_minutes)) ? Math.max(5, Math.trunc(Number(map.ai_agent_session_idle_minutes))) : defaults.sessionIdleMinutes
    };
  } catch (err) {
    console.warn('[AI-AGENT SESSIONS] Failed to load settings, using defaults:', err.message);
    return defaults;
  }
}

async function getUsageToday(userId, now = new Date()) {
  const rows = await prisma.aiSession.findMany({
    where: {
      user_id: userId,
      started_at: { gte: istDayStart(now) }
    },
    select: { kind: true }
  });
  const counts = { build: 0, helper: 0 };
  for (const r of rows) {
    if (r.kind in counts) counts[r.kind] += 1;
  }
  return counts;
}

async function getLimitsForUser(user) {
  const settings = await getAiAgentSettings();
  const used = await getUsageToday(user.id);
  const unlimited = user?.role === 'SUPERADMIN';
  return {
    enabled: settings.enabled,
    builds: limitSummary(settings.dailyBuilds, used.build, unlimited),
    editSessions: limitSummary(settings.dailyEditSessions, used.helper, unlimited),
    idleMinutes: settings.sessionIdleMinutes,
    resetsAt: nextIstMidnight().toISOString()
  };
}

function publicSession(s) {
  if (!s) return null;
  return {
    id: s.id,
    kind: s.kind,
    agentId: s.agent_id,
    status: s.status,
    endReason: s.end_reason,
    requestCount: s.request_count,
    startedAt: s.started_at,
    lastActivityAt: s.last_activity_at,
    endedAt: s.ended_at
  };
}

async function closeSession(sessionId, reason) {
  try {
    await prisma.aiSession.updateMany({
      where: { id: sessionId, status: 'active' },
      data: { status: 'ended', end_reason: reason, ended_at: new Date() }
    });
  } catch (err) {
    console.warn(`[AI-AGENT SESSIONS] close ${sessionId} failed: ${err.message}`);
  }
}

async function getActiveSession(userId, kind, agentId = null, { idleMinutes } = {}) {
  const idle = idleMinutes ?? (await getAiAgentSettings()).sessionIdleMinutes;
  const data = await prisma.aiSession.findFirst({
    where: {
      user_id: userId,
      kind,
      status: 'active',
      agent_id: agentId || null
    },
    orderBy: { last_activity_at: 'desc' }
  });
  if (!data) return null;
  if (Date.now() - new Date(data.last_activity_at).getTime() > idle * 60 * 1000) {
    await closeSession(data.id, 'timeout');
    return null;
  }
  return data;
}

async function getOrStartSession(user, kind, agentId = null) {
  const settings = await getAiAgentSettings();
  const existing = await getActiveSession(user.id, kind, agentId, { idleMinutes: settings.sessionIdleMinutes });
  if (existing) return { session: existing, started: false };

  if (user?.role !== 'SUPERADMIN') {
    const limit = kind === 'build' ? settings.dailyBuilds : settings.dailyEditSessions;
    const used = (await getUsageToday(user.id))[kind];
    if (used >= limit) throw new DailyLimitError(kind, limit, nextIstMidnight().toISOString());
  }
  const session = await prisma.aiSession.create({
    data: {
      user_id: user.id,
      kind,
      agent_id: agentId || null,
      status: 'active'
    }
  });
  return { session, started: true };
}

async function addSessionUsage(sessionId, usage, { requests = 1 } = {}) {
  if (!sessionId) return;
  try {
    await prisma.aiSession.update({
      where: { id: sessionId },
      data: {
        input_tokens: { increment: Math.round(Number(usage?.inputTokens || 0)) },
        output_tokens: { increment: Math.round(Number(usage?.outputTokens || 0)) },
        cost_inr: { increment: Number(usage?.costInr || 0) },
        request_count: { increment: requests },
        last_activity_at: new Date()
      }
    });
  } catch (err) {
    console.warn(`[AI-AGENT SESSIONS] usage update for ${sessionId} failed: ${err.message}`);
  }
}

async function endSession(sessionId, user, reason = 'user') {
  const where = { id: sessionId };
  if (user && user.role !== 'SUPERADMIN') {
    where.user_id = user.id;
  }
  const existing = await prisma.aiSession.findFirst({
    where,
    select: { id: true, status: true }
  });
  if (!existing) return false;
  if (existing.status === 'active') await closeSession(sessionId, reason);
  return true;
}

async function endIdleSessions() {
  const { sessionIdleMinutes } = await getAiAgentSettings();
  const cutoff = new Date(Date.now() - sessionIdleMinutes * 60 * 1000);
  const res = await prisma.aiSession.updateMany({
    where: {
      status: 'active',
      last_activity_at: { lt: cutoff }
    },
    data: {
      status: 'ended',
      end_reason: 'timeout',
      ended_at: new Date()
    }
  });
  if (res.count > 0) console.log(`[AI-AGENT SESSIONS] ended ${res.count} idle session(s)`);
}

function averageCost(rows, kind) {
  const list = rows.filter(r => r.kind === kind);
  if (!list.length) return 0;
  return Math.round((list.reduce((s, r) => s + Number(r.cost_inr || 0), 0) / list.length) * 100) / 100;
}

async function getSessionReport({ days = 1, limit = 50 } = {}) {
  const since = new Date(istDayStart().getTime() - (Math.max(1, days) - 1) * 24 * 60 * 60 * 1000);
  const rows = await prisma.aiSession.findMany({
    where: { started_at: { gte: since } },
    orderBy: { started_at: 'desc' },
    take: 1000,
    include: {
      user: { select: { name: true, email: true } },
      agent: { select: { id: true, agent_name: true } }
    }
  });

  const totals = rows.reduce((t, r) => {
    t.sessions += 1;
    t[r.kind === 'build' ? 'builds' : 'editSessions'] += 1;
    t.costInr += Number(r.cost_inr || 0);
    t.requests += r.request_count || 0;
    return t;
  }, { sessions: 0, builds: 0, editSessions: 0, requests: 0, costInr: 0 });
  totals.costInr = Math.round(totals.costInr * 100) / 100;
  totals.avgCostPerBuild = averageCost(rows, 'build');
  totals.avgCostPerEditSession = averageCost(rows, 'helper');

  const recent = rows.slice(0, limit);
  return {
    since: since.toISOString(),
    totals,
    sessions: recent.map(r => ({
      id: r.id,
      kind: r.kind,
      status: r.status,
      endReason: r.end_reason,
      requests: r.request_count,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      costInr: Math.round(Number(r.cost_inr || 0) * 10000) / 10000,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      user: r.user ? { name: r.user.name, email: r.user.email } : null,
      agent: r.agent ? { id: r.agent.id, name: r.agent.agent_name } : null
    }))
  };
}

module.exports = {
  DailyLimitError,
  istDayStart,
  nextIstMidnight,
  limitSummary,
  getAiAgentSettings,
  getUsageToday,
  getLimitsForUser,
  publicSession,
  getActiveSession,
  getOrStartSession,
  addSessionUsage,
  endSession,
  endIdleSessions,
  getSessionReport
};
