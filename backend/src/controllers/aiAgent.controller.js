// Controller for AI Agent Builder (/api/ai-agent/*) and AI Edit Helper (/api/agent/:id/ai-helper*).
// All endpoints are restricted to SUPERADMIN users.
const { UNIVERSAL_QUESTIONS, answerProblems } = require('../config/agentBuilderQuestions');
const { generateFollowUps } = require('../services/ai-agent/questions.service');
const { runBuild, runBuildResume } = require('../services/ai-agent/builder.service');
const { createJob, runJob, getJobForUser, getActiveBuild, updateJob, publicJob } = require('../services/ai-agent/jobs.service');
const {
  getAiAgentSettings,
  getLimitsForUser,
  getOrStartSession,
  getActiveSession,
  addSessionUsage,
  endSession,
  publicSession,
  getSessionReport
} = require('../services/ai-agent/sessions.service');
const { createUsageTracker } = require('../services/ai-agent/llm');
const {
  loadAgentForUser,
  runHelper,
  confirmPending,
  restoreVersion,
  listVersions
} = require('../services/ai-agent/helper.service');
const { agentContentRevision } = require('../services/ai-agent/agent-helpers');
const { getAgentHealth } = require('../services/ai-agent/agent-health');
const { resolveOwnedKnowledgeBases, getKnowledgeBaseSummariesForPrompt } = require('../services/ai-agent/knowledge-helpers');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HELPER_MODES = new Set(['chat', 'check', 'fix_calls']);

const sendError = (res, err, fallback) => {
  const status = err?.status || 500;
  if (status >= 500) console.error(`[AI-AGENT CONTROLLER] ${fallback}:`, err);
  return res.status(status).json({ error: status >= 500 ? fallback : err.message, code: err?.code });
};

const clientRequestIdOf = (req) => {
  const v = req.body?.clientRequestId;
  return typeof v === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : null;
};

async function ensureEnabled(res) {
  const settings = await getAiAgentSettings();
  if (!settings.enabled) {
    res.status(503).json({
      error: 'AI agent building is turned off right now. You can still set up an agent manually.',
      code: 'AI_DISABLED'
    });
    return null;
  }
  return settings;
}

const getConfig = async (req, res) => {
  try {
    const limits = await getLimitsForUser(req.user);
    const agentId = typeof req.query.agentId === 'string' && UUID_RE.test(req.query.agentId) ? req.query.agentId : null;
    const [build, helper] = await Promise.all([
      getActiveSession(req.user.id, 'build', null, { idleMinutes: limits.idleMinutes }),
      agentId ? getActiveSession(req.user.id, 'helper', agentId, { idleMinutes: limits.idleMinutes }) : null
    ]);
    return res.json({ ...limits, activeBuildSession: publicSession(build), activeEditSession: publicSession(helper) });
  } catch (err) {
    return sendError(res, err, 'Failed to load AI builder settings');
  }
};

const postFollowUps = async (req, res) => {
  try {
    if (!(await ensureEnabled(res))) return;
    const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const problems = answerProblems(UNIVERSAL_QUESTIONS, answers);
    if (Object.keys(problems).length) {
      return res.status(400).json({ error: 'Please complete the highlighted questions first.', missing: Object.keys(problems), problems });
    }
    const previous = Array.isArray(req.body?.previous) ? req.body.previous.slice(0, 12) : [];
    const rawKb = req.body?.knowledge_bases ?? req.body?.knowledgeBases;
    const kbLinks = await resolveOwnedKnowledgeBases(rawKb, req.user);
    const kbSummaries = kbLinks.length ? await getKnowledgeBaseSummariesForPrompt(kbLinks).catch(() => []) : [];
    const { session } = await getOrStartSession(req.user, 'build');
    const usage = createUsageTracker();
    const result = await generateFollowUps(answers, { previous, knowledgeBases: kbSummaries, usage });
    await addSessionUsage(session.id, usage.toJSON());
    return res.json({ ...result, session: publicSession(session) });
  } catch (err) {
    return sendError(res, err, 'Failed to prepare follow-up questions');
  }
};

const postBuild = async (req, res) => {
  try {
    if (!(await ensureEnabled(res))) return;
    const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const problems = answerProblems(UNIVERSAL_QUESTIONS, answers);
    if (Object.keys(problems).length) {
      return res.status(400).json({ error: 'Please complete the highlighted questions first.', missing: Object.keys(problems), problems });
    }
    const alpflowMetaRaw = req.body?.alpflowMeta && typeof req.body.alpflowMeta === 'object' ? req.body.alpflowMeta : {};
    const oem = String(alpflowMetaRaw.oem || '').trim();
    const use_case = String(alpflowMetaRaw.use_case || '').trim();
    if (!oem) return res.status(400).json({ error: 'OEM is required.' });
    if (!use_case) return res.status(400).json({ error: 'Use Case is required.' });

    const alpflowMeta = {
      oem,
      use_case,
      agent_name: typeof alpflowMetaRaw.agent_name === 'string' ? alpflowMetaRaw.agent_name.trim().slice(0, 100) : '',
      user_id: typeof alpflowMetaRaw.user_id === 'string' && alpflowMetaRaw.user_id.trim() ? alpflowMetaRaw.user_id.trim() : null,
      org_id: typeof alpflowMetaRaw.org_id === 'string' && alpflowMetaRaw.org_id.trim() ? alpflowMetaRaw.org_id.trim() : null,
      calling_number_type: alpflowMetaRaw.calling_number_type === 'dedicated' ? 'dedicated' : 'general',
      calling_number: alpflowMetaRaw.calling_number_type === 'dedicated' && alpflowMetaRaw.calling_number
        ? String(alpflowMetaRaw.calling_number).trim()
        : null
    };

    const followUps = (Array.isArray(req.body?.followUps) ? req.body.followUps : []).slice(0, 12).map(f => ({
      id: String(f?.id || '').slice(0, 60),
      label: String(f?.label || '').slice(0, 200),
      answer: Array.isArray(f?.answer) ? f.answer.map(a => String(a).slice(0, 300)).slice(0, 10) : String(f?.answer ?? '').slice(0, 3000)
    }));
    const cleanAnswers = Object.fromEntries(Object.entries(answers).slice(0, 60).map(([k, v]) => [
      String(k).slice(0, 60),
      typeof v === 'string' ? v.slice(0, 6000) : v
    ]));
    const rawKb = req.body?.knowledge_bases ?? req.body?.knowledgeBases;
    const knowledgeBases = await resolveOwnedKnowledgeBases(rawKb, req.user);

    const { session } = await getOrStartSession(req.user, 'build');
    const { job, reused } = await createJob({
      userId: req.user.id,
      kind: 'build',
      sessionId: session.id,
      input: { answers: cleanAnswers, followUps, knowledgeBases, alpflowMeta },
      clientRequestId: clientRequestIdOf(req)
    });
    if (!reused) runJob(job, runBuild);
    return res.status(202).json({ job: publicJob(job), session: publicSession(session) });
  } catch (err) {
    return sendError(res, err, 'Failed to start the build');
  }
};

const getActiveBuildJob = async (req, res) => {
  try {
    const job = await getActiveBuild(req.user.id);
    return res.json({ job: publicJob(job) });
  } catch (err) {
    return sendError(res, err, 'Failed to load the build');
  }
};

const getBuildJob = async (req, res) => {
  try {
    const job = await getJobForUser(req.params.jobId, req.user, { kind: 'build' });
    if (!job) return res.status(404).json({ error: 'Build not found' });
    return res.json({ job: publicJob(job) });
  } catch (err) {
    return sendError(res, err, 'Failed to load the build');
  }
};

const postBuildAnswers = async (req, res) => {
  try {
    const job = await getJobForUser(req.params.jobId, req.user, { kind: 'build' });
    if (!job) return res.status(404).json({ error: 'Build not found' });
    if (job.status !== 'needs_input') return res.status(409).json({ error: 'This build is not waiting for answers.' });
    const skip = req.body?.skip === true;
    const raw = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const questions = Array.isArray(job.result?.questions) ? job.result.questions : [];
    const answers = {};
    for (const q of questions) {
      const value = raw[q.id];
      if (typeof value === 'string' && value.trim()) answers[q.id] = value.trim().slice(0, 3000);
    }
    if (!skip && Object.keys(answers).length === 0) {
      return res.status(400).json({ error: 'Answer at least one question, or skip.' });
    }
    const input = {
      ...(job.input || {}),
      simulationAnswers: { ...(job.input?.simulationAnswers || {}), ...answers }
    };
    await updateJob(job.id, { input, status: 'queued', stage: 'queued', error: null, finished_at: null });
    const updated = { ...job, input, status: 'queued', stage: 'queued', error: null };
    runJob(updated, runBuildResume);
    return res.status(202).json({ job: publicJob(updated) });
  } catch (err) {
    return sendError(res, err, 'Failed to continue the build');
  }
};

const postHelper = async (req, res) => {
  try {
    if (!(await ensureEnabled(res))) return;
    const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 4000) : '';
    const mode = HELPER_MODES.has(req.body?.mode) ? req.body.mode : 'chat';
    if (!message && mode === 'chat') return res.status(400).json({ error: 'Please type what you want to change.' });
    const agent = await loadAgentForUser(req.params.id, req.user);
    const history = (Array.isArray(req.body?.history) ? req.body.history : []).slice(-8).map(h => ({
      role: h?.role === 'assistant' ? 'assistant' : 'user',
      text: String(h?.text || '').slice(0, 2000)
    }));
    const { session } = await getOrStartSession(req.user, 'helper', agent.id);
    const { job, reused } = await createJob({
      userId: req.user.id,
      agentId: agent.id,
      sessionId: session.id,
      kind: 'edit',
      input: {
        message: message || (mode === 'check' ? 'Check this agent.' : 'Look at my recent calls and fix what is going wrong.'),
        history,
        mode,
        userRole: req.user.role,
        baseRev: typeof req.body?.baseRev === 'string' ? req.body.baseRev : agentContentRevision(agent)
      },
      clientRequestId: clientRequestIdOf(req)
    });
    if (!reused) runJob(job, runHelper);
    return res.status(202).json({ job: publicJob(job), session: publicSession(session) });
  } catch (err) {
    return sendError(res, err, 'Failed to start the AI helper');
  }
};

const getHelperJob = async (req, res) => {
  try {
    const job = await getJobForUser(req.params.requestId, req.user, { kind: 'edit', agentId: req.params.id });
    if (!job) return res.status(404).json({ error: 'Request not found' });
    return res.json({ job: publicJob(job) });
  } catch (err) {
    return sendError(res, err, 'Failed to load the AI helper result');
  }
};

const confirmHelperJob = async (req, res) => {
  try {
    const job = await getJobForUser(req.params.requestId, req.user, { kind: 'edit', agentId: req.params.id });
    if (!job) return res.status(404).json({ error: 'Request not found' });
    if (job.status !== 'succeeded' || job.result?.action !== 'confirm' || !job.result?.pending) {
      return res.status(409).json({ error: 'This change can no longer be applied. Please ask again.' });
    }
    const saved = await confirmPending({ job, user: req.user });
    const result = { ...saved, reply: 'Done. I saved the change.' };
    await updateJob(job.id, { result });
    return res.json({ result });
  } catch (err) {
    return sendError(res, err, 'Failed to apply the change');
  }
};

const getVersions = async (req, res) => {
  try {
    const versions = await listVersions(req.params.id, req.user);
    return res.json({ versions });
  } catch (err) {
    return sendError(res, err, 'Failed to load the version history');
  }
};

const getHealth = async (req, res) => {
  try {
    const agent = await loadAgentForUser(req.params.id, req.user);
    return res.json(await getAgentHealth(agent));
  } catch (err) {
    return sendError(res, err, 'Failed to check this agent');
  }
};

const postRestoreVersion = async (req, res) => {
  try {
    const expectedRev = typeof req.body?.expectedRev === 'string' ? req.body.expectedRev : null;
    const agent = await restoreVersion({
      agentId: req.params.id,
      versionId: req.params.versionId,
      user: req.user,
      expectedRev
    });
    return res.json({ agent });
  } catch (err) {
    return sendError(res, err, 'Failed to undo the change');
  }
};

const postEndSession = async (req, res) => {
  try {
    const ok = await endSession(req.params.sessionId, req.user, 'user');
    if (!ok) return res.status(404).json({ error: 'Session not found' });
    return res.json({ success: true, limits: await getLimitsForUser(req.user) });
  } catch (err) {
    return sendError(res, err, 'Failed to end the session');
  }
};

const getAdminSessions = async (req, res) => {
  try {
    const days = Math.min(90, Math.max(1, parseInt(req.query.days, 10) || 7));
    return res.json(await getSessionReport({ days }));
  } catch (err) {
    return sendError(res, err, 'Failed to load AI session costs');
  }
};

module.exports = {
  getConfig,
  postFollowUps,
  postBuild,
  getActiveBuildJob,
  getBuildJob,
  postBuildAnswers,
  postHelper,
  getHelperJob,
  confirmHelperJob,
  getVersions,
  getHealth,
  postRestoreVersion,
  postEndSession,
  getAdminSessions
};
