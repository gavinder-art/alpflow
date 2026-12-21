// Controller for AI Agent Builder (/api/ai-agent/*) and AI Edit Helper (/api/agent/:id/ai-helper*).
// All endpoints are restricted to SUPERADMIN users.
const { UNIVERSAL_QUESTIONS, answerProblems, inferSetupDefaults } = require('../config/agentBuilderQuestions');
const { generateFollowUps } = require('../services/ai-agent/questions.service');
const { runBuild, runBuildResume, evaluatePreviewRagCoverage } = require('../services/ai-agent/builder.service');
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
const { classifyAndBuildKnowledgePayload, searchPreviewKnowledge } = require('../services/ai-agent/text-splitter.service');
const {
  simulateAgentTurn,
  runAutoScenarios,
  quickAddSimulatorFaq,
  simulateCompiledTurn,
  runCompiledStressSuite,
  trainTurnFromFeedback
} = require('../services/ai-agent/simulator.service');
const {
  compileScriptToBlueprint,
  refineScriptWithChat,
  applyGapChipPatch,
  parsePriceTableText,
  buildAnswersAndMetaFromCompiled
} = require('../services/ai-agent/script-compiler.service');

const prisma = require('../config/prisma');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HELPER_MODES = new Set(['chat', 'check', 'fix_calls', 'learn_kb']);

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

function parseAlpflowMeta(raw = {}, { requireDealerName = false } = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const oem = String(src.oem || '').trim().slice(0, 80);
  const use_case = String(src.use_case || '').trim().slice(0, 80);
  const dealer_name = String(src.dealer_name || '').trim().slice(0, 120);
  const calling_number_type = src.calling_number_type === 'dedicated' ? 'dedicated' : 'general';
  const calling_number = calling_number_type === 'dedicated' && src.calling_number
    ? String(src.calling_number).trim().slice(0, 30)
    : null;

  if (!oem) return { error: 'OEM is required.' };
  if (!use_case) return { error: 'Use Case is required.' };
  if (requireDealerName && !dealer_name) return { error: 'Dealer Name is required.' };
  if (calling_number_type === 'dedicated' && !calling_number) {
    return { error: 'Dedicated calling number is required when Dedicated mode is selected.' };
  }

  return {
    meta: {
      oem,
      use_case,
      dealer_name,
      agent_name: typeof src.agent_name === 'string' ? src.agent_name.trim().slice(0, 100) : '',
      user_id: typeof src.user_id === 'string' && src.user_id.trim() ? src.user_id.trim() : null,
      org_id: typeof src.org_id === 'string' && src.org_id.trim() ? src.org_id.trim() : null,
      calling_number_type,
      calling_number
    }
  };
}

const postFollowUps = async (req, res) => {
  try {
    if (!(await ensureEnabled(res))) return;
    const rawAnswers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const hasAlpflowMeta = req.body?.alpflowMeta && typeof req.body.alpflowMeta === 'object';

    let alpflowMeta = null;
    let answers = rawAnswers;
    if (hasAlpflowMeta) {
      const parsed = parseAlpflowMeta(req.body.alpflowMeta, { requireDealerName: true });
      if (parsed.error) return res.status(400).json({ error: parsed.error });
      alpflowMeta = parsed.meta;
      answers = inferSetupDefaults(alpflowMeta, rawAnswers);
    } else {
      const problems = answerProblems(UNIVERSAL_QUESTIONS, rawAnswers);
      if (Object.keys(problems).length) {
        return res.status(400).json({ error: 'Please complete the highlighted questions first.', missing: Object.keys(problems), problems });
      }
    }

    const previous = Array.isArray(req.body?.previous) ? req.body.previous.slice(0, 12) : [];
    const rawKb = req.body?.knowledge_bases ?? req.body?.knowledgeBases;
    const kbLinks = await resolveOwnedKnowledgeBases(rawKb, req.user);
    const kbSummaries = kbLinks.length ? await getKnowledgeBaseSummariesForPrompt(kbLinks).catch(() => []) : [];
    const { session } = await getOrStartSession(req.user, 'build');
    const usage = createUsageTracker();
    const result = await generateFollowUps(answers, { alpflowMeta, previous, knowledgeBases: kbSummaries, usage });
    await addSessionUsage(session.id, usage.toJSON());
    return res.json({ ...result, session: publicSession(session) });
  } catch (err) {
    return sendError(res, err, 'Failed to prepare follow-up questions');
  }
};

const postSplitPreview = async (req, res) => {
  try {
    const parsed = parseAlpflowMeta(req.body?.alpflowMeta, { requireDealerName: true });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const step2Data = req.body?.step2Data && typeof req.body.step2Data === 'object' ? req.body.step2Data : {};
    const step3Overrides = req.body?.step3Overrides && typeof req.body.step3Overrides === 'object' ? req.body.step3Overrides : null;
    const split = classifyAndBuildKnowledgePayload({ alpflowMeta: parsed.meta, step2Data, step3Overrides });
    return res.json(split);
  } catch (err) {
    return sendError(res, err, 'Failed to build script & knowledge base preview');
  }
};

const postTestRagPreview = async (req, res) => {
  try {
    const query = String(req.body?.query || '').trim().slice(0, 300);
    if (!query) return res.status(400).json({ error: 'Please enter a customer test question.' });
    const parsed = parseAlpflowMeta(req.body?.alpflowMeta, { requireDealerName: true });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const step2Data = req.body?.step2Data && typeof req.body.step2Data === 'object' ? req.body.step2Data : {};
    const step3Overrides = req.body?.step3Overrides && typeof req.body.step3Overrides === 'object' ? req.body.step3Overrides : null;
    const { kbData } = classifyAndBuildKnowledgePayload({ alpflowMeta: parsed.meta, step2Data, step3Overrides });
    const matches = searchPreviewKnowledge({ query, chunks: kbData.chunks, faqs: kbData.faqs });
    return res.json({ query, matches, chunkCount: kbData.chunks.length, faqCount: kbData.faqs.length });
  } catch (err) {
    return sendError(res, err, 'Failed to run RAG preview search');
  }
};

const postTestRagCoverage = async (req, res) => {
  try {
    const parsed = parseAlpflowMeta(req.body?.alpflowMeta, { requireDealerName: true });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const step2Data = req.body?.step2Data && typeof req.body.step2Data === 'object' ? req.body.step2Data : {};
    const step3Overrides = req.body?.step3Overrides && typeof req.body.step3Overrides === 'object' ? req.body.step3Overrides : null;
    const { kbData } = classifyAndBuildKnowledgePayload({ alpflowMeta: parsed.meta, step2Data, step3Overrides });
    const coverage = evaluatePreviewRagCoverage({ kbData, step2Data, alpflowMeta: parsed.meta });
    return res.json({ ...coverage, chunkCount: kbData.chunks.length, faqCount: kbData.faqs.length });
  } catch (err) {
    return sendError(res, err, 'Failed to run RAG coverage check');
  }
};

const postBuild = async (req, res) => {
  try {
    if (!(await ensureEnabled(res))) return;
    const rawAnswers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const step2Data = req.body?.step2Data && typeof req.body.step2Data === 'object' ? req.body.step2Data : null;
    const step3Overrides = req.body?.step3Overrides && typeof req.body.step3Overrides === 'object' ? req.body.step3Overrides : null;
    const compiledBlueprint = req.body?.compiledBlueprint && typeof req.body.compiledBlueprint === 'object'
      ? req.body.compiledBlueprint
      : null;
    const rawScript = typeof req.body?.rawScript === 'string' ? req.body.rawScript.slice(0, 250000) : '';

    let alpflowMeta;
    let answers;
    if (compiledBlueprint) {
      const synthesized = buildAnswersAndMetaFromCompiled({
        compiledBlueprint,
        rawScript,
        extraMeta: req.body?.alpflowMeta && typeof req.body.alpflowMeta === 'object' ? req.body.alpflowMeta : {},
        extraAnswers: rawAnswers
      });
      const parsed = parseAlpflowMeta(synthesized.alpflowMeta, { requireDealerName: true });
      if (parsed.error) return res.status(400).json({ error: parsed.error });
      alpflowMeta = parsed.meta;
      answers = synthesized.answers;
    } else {
      const parsed = parseAlpflowMeta(req.body?.alpflowMeta, { requireDealerName: !rawAnswers.business_name });
      if (parsed.error) return res.status(400).json({ error: parsed.error });
      alpflowMeta = parsed.meta;

      const voiceOverrides = step2Data?.voice && typeof step2Data.voice === 'object' ? step2Data.voice : {};
      const mergedRaw = { ...rawAnswers, ...voiceOverrides };
      answers = inferSetupDefaults(alpflowMeta, mergedRaw);
      const problems = answerProblems(UNIVERSAL_QUESTIONS, answers);
      if (Object.keys(problems).length) {
        return res.status(400).json({ error: 'Please complete the highlighted questions first.', missing: Object.keys(problems), problems });
      }
    }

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
    const requestedAgentId = typeof req.body?.agentId === 'string' && UUID_RE.test(req.body.agentId)
      ? req.body.agentId
      : null;
    if (requestedAgentId) {
      const existing = await prisma.callAgent.findUnique({ where: { id: requestedAgentId }, select: { id: true } });
      if (!existing) return res.status(404).json({ error: 'Target agent to update was not found.' });
    }

    const { session } = await getOrStartSession(req.user, 'build');
    const { job, reused } = await createJob({
      userId: req.user.id,
      agentId: requestedAgentId,
      kind: 'build',
      sessionId: session.id,
      input: {
        answers: cleanAnswers,
        followUps,
        knowledgeBases,
        alpflowMeta,
        step2Data,
        step3Overrides,
        compiledBlueprint,
        rawScript,
        targetAgentId: requestedAgentId
      },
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
        message: message || (mode === 'check'
          ? 'Check this agent.'
          : mode === 'learn_kb'
            ? 'Review my recent calls for unanswered customer questions and propose FAQ Knowledge Base additions.'
            : 'Look at my recent calls and fix what is going wrong.'),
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

const postSimulateTurn = async (req, res) => {
  try {
    const agent = await loadAgentForUser(req.params.id, req.user);
    const draft = req.body?.draft && typeof req.body.draft === 'object' ? req.body.draft : null;
    const simAgent = draft
      ? {
        ...agent,
        ...(typeof draft.system_instruction === 'string' && draft.system_instruction.trim() ? { system_instruction: draft.system_instruction } : {}),
        ...(typeof draft.first_message === 'string' && draft.first_message.trim() ? { first_message: draft.first_message } : {}),
        ...(typeof draft.language === 'string' && draft.language.trim() ? { language: draft.language } : {})
      }
      : agent;
    const history = (Array.isArray(req.body?.history) ? req.body.history : []).slice(-14).map(h => ({
      role: h?.role === 'customer' || h?.role === 'user' ? 'customer' : 'agent',
      text: String(h?.text || '').slice(0, 1500)
    }));
    const customerMessage = String(req.body?.customerMessage || '').trim().slice(0, 1000);
    if (!customerMessage) return res.status(400).json({ error: 'Please type a customer reply to simulate.' });
    const sampleContext = req.body?.sampleContext && typeof req.body.sampleContext === 'object' ? req.body.sampleContext : {};
    const out = await simulateAgentTurn({
      agent: simAgent,
      user: req.user,
      history,
      customerMessage,
      sampleContext
    });
    return res.json(out);
  } catch (err) {
    return sendError(res, err, 'Failed to simulate agent turn');
  }
};

const postSimulateSuite = async (req, res) => {
  try {
    const agent = await loadAgentForUser(req.params.id, req.user);
    const draft = req.body?.draft && typeof req.body.draft === 'object' ? req.body.draft : null;
    const simAgent = draft
      ? {
        ...agent,
        ...(typeof draft.system_instruction === 'string' && draft.system_instruction.trim() ? { system_instruction: draft.system_instruction } : {}),
        ...(typeof draft.first_message === 'string' && draft.first_message.trim() ? { first_message: draft.first_message } : {}),
        ...(typeof draft.language === 'string' && draft.language.trim() ? { language: draft.language } : {})
      }
      : agent;
    const sampleContext = req.body?.sampleContext && typeof req.body.sampleContext === 'object' ? req.body.sampleContext : {};
    const out = await runAutoScenarios({
      agent: simAgent,
      user: req.user,
      sampleContext
    });
    return res.json(out);
  } catch (err) {
    return sendError(res, err, 'Failed to run pre-flight simulation scenarios');
  }
};

const postSimulateFaq = async (req, res) => {
  try {
    const agent = await loadAgentForUser(req.params.id, req.user);
    const question = String(req.body?.question || '').trim().slice(0, 500);
    const answer = String(req.body?.answer || '').trim().slice(0, 2000);
    const knowledgeBaseId = typeof req.body?.knowledgeBaseId === 'string' ? req.body.knowledgeBaseId.trim() : null;
    if (!question || !answer) {
      return res.status(400).json({ error: 'Both customer question and answer are required.' });
    }
    const out = await quickAddSimulatorFaq({
      agent,
      user: req.user,
      question,
      answer,
      knowledgeBaseId
    });
    return res.json(out);
  } catch (err) {
    return sendError(res, err, 'Failed to save FAQ to Knowledge Base');
  }
};

const normalizeSimHistory = (raw) => (Array.isArray(raw) ? raw : []).slice(-14).map(h => ({
  role: h?.role === 'customer' || h?.role === 'user' ? 'customer' : 'agent',
  text: String(h?.text || '').slice(0, 1500)
}));

const postSimulateCompiledTurn = async (req, res) => {
  try {
    const compiledBlueprint = req.body?.compiledBlueprint && typeof req.body.compiledBlueprint === 'object'
      ? req.body.compiledBlueprint
      : null;
    const customerMessage = String(req.body?.customerMessage || '').trim().slice(0, 1000);
    const sampleContext = req.body?.sampleContext && typeof req.body.sampleContext === 'object' ? req.body.sampleContext : {};
    const out = await simulateCompiledTurn({
      compiledBlueprint,
      history: normalizeSimHistory(req.body?.history),
      customerMessage,
      sampleContext
    });
    return res.json(out);
  } catch (err) {
    return sendError(res, err, 'Failed to simulate compiled script turn');
  }
};

const postSimulateCompiledSuite = async (req, res) => {
  try {
    const compiledBlueprint = req.body?.compiledBlueprint && typeof req.body.compiledBlueprint === 'object'
      ? req.body.compiledBlueprint
      : null;
    const sampleContext = req.body?.sampleContext && typeof req.body.sampleContext === 'object' ? req.body.sampleContext : {};
    const out = await runCompiledStressSuite({
      compiledBlueprint,
      sampleContext
    });
    return res.json(out);
  } catch (err) {
    return sendError(res, err, 'Failed to run compiled script stress suite');
  }
};

const postTrainTurn = async (req, res) => {
  try {
    const agent = await loadAgentForUser(req.params.id, req.user);
    const customerUtterance = String(req.body?.customerUtterance || '').trim().slice(0, 500);
    const badReply = String(req.body?.badReply || '').trim().slice(0, 500);
    const idealReply = String(req.body?.idealReply || '').trim().slice(0, 500);
    const stageHint = String(req.body?.stageHint || '').trim().slice(0, 60);
    const saveAs = req.body?.saveAs === 'kb' || req.body?.saveAs === 'few_shot' ? req.body.saveAs : 'both';
    const verifyReplay = Boolean(req.body?.verifyReplay);
    const sampleContext = req.body?.sampleContext && typeof req.body.sampleContext === 'object' ? req.body.sampleContext : {};

    const out = await trainTurnFromFeedback({
      agent,
      user: req.user,
      customerUtterance,
      badReply,
      idealReply,
      stageHint,
      saveAs,
      verifyReplay,
      sampleContext
    });
    return res.json(out);
  } catch (err) {
    return sendError(res, err, 'Failed to train agent reply');
  }
};

const getBuilderDraft = async (req, res) => {
  try {
    const agentId = req.params?.agentId;
    if (!agentId || !UUID_RE.test(agentId)) {
      return res.status(400).json({ error: 'Invalid agent ID.' });
    }
    const agent = await prisma.callAgent.findUnique({
      where: { id: agentId },
      select: {
        id: true,
        agent_name: true,
        oem: true,
        use_case: true,
        dealer_name: true,
        user_id: true,
        org_id: true,
        calling_number_type: true,
        calling_number: true,
        first_message: true,
        language: true,
        additional_languages: true
      }
    });
    if (!agent) {
      return res.status(404).json({ error: 'Agent not found.' });
    }
    const latestJob = await prisma.aiJob.findFirst({
      where: { agent_id: agentId, kind: 'build' },
      orderBy: [{ created_at: 'desc' }],
      select: { id: true, status: true, input: true, created_at: true }
    });
    const liveMetaOverlay = {
      ...(agent.oem ? { oem: agent.oem } : {}),
      ...(agent.use_case ? { use_case: agent.use_case } : {}),
      ...(agent.dealer_name ? { dealer_name: agent.dealer_name } : {}),
      ...(agent.agent_name ? { agent_name: agent.agent_name } : {}),
      ...(agent.user_id !== undefined ? { user_id: agent.user_id } : {}),
      ...(agent.org_id !== undefined ? { org_id: agent.org_id } : {}),
      calling_number_type: agent.calling_number_type || 'general',
      calling_number: agent.calling_number || ''
    };
    if (latestJob && latestJob.input && typeof latestJob.input === 'object') {
      const baseInput = latestJob.input;
      const mergedMeta = { ...(baseInput.alpflowMeta || {}), ...liveMetaOverlay };
      const baseStep2 = baseInput.step2Data && typeof baseInput.step2Data === 'object' ? { ...baseInput.step2Data } : null;
      if (baseStep2) {
        baseStep2.voice = {
          ...(baseStep2.voice || {}),
          ...(agent.language ? { language: agent.language } : {}),
          ...(Array.isArray(agent.additional_languages) ? { additional_languages: agent.additional_languages } : {})
        };
        if (agent.first_message && String(agent.first_message).trim()) {
          const savedOpener = baseStep2.openingConfig && typeof baseStep2.openingConfig === 'object' ? baseStep2.openingConfig : {};
          if (savedOpener.mode !== 'custom_opener' || String(savedOpener.customLine || '').trim() !== String(agent.first_message).trim()) {
            baseStep2.openingConfig = {
              ...savedOpener,
              mode: 'custom_opener',
              customLine: String(agent.first_message).trim()
            };
          }
        }
      }
      return res.json({
        found: true,
        agentId,
        agentName: agent.agent_name || '',
        jobId: latestJob.id,
        status: latestJob.status,
        savedAt: latestJob.created_at,
        input: {
          ...baseInput,
          alpflowMeta: mergedMeta,
          ...(baseStep2 ? { step2Data: baseStep2 } : {})
        }
      });
    }
    return res.json({
      found: false,
      agentId,
      agentName: agent.agent_name || '',
      fallbackMeta: {
        oem: agent.oem || '',
        use_case: agent.use_case || '',
        dealer_name: agent.dealer_name || '',
        agent_name: agent.agent_name || '',
        user_id: agent.user_id || null,
        org_id: agent.org_id || null,
        calling_number_type: agent.calling_number_type || 'general',
        calling_number: agent.calling_number || ''
      },
      fallbackFirstMessage: agent.first_message || '',
      fallbackLanguage: agent.language || 'Hindi',
      fallbackAdditionalLanguages: Array.isArray(agent.additional_languages) ? agent.additional_languages : []
    });
  } catch (err) {
    return sendError(res, err, 'Failed to load agent builder draft');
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

const postCompileScript = async (req, res) => {
  try {
    if (!(await ensureEnabled(res))) return;
    const rawScript = String(req.body?.rawScript || '');
    const essentials = req.body?.essentials && typeof req.body.essentials === 'object' ? req.body.essentials : {};
    const knowledgePack = req.body?.knowledgePack && typeof req.body.knowledgePack === 'object' ? req.body.knowledgePack : {};
    const rawKb = req.body?.knowledge_bases ?? req.body?.knowledgeBases;
    const kbLinks = await resolveOwnedKnowledgeBases(rawKb, req.user);
    const kbSummaries = kbLinks.length ? await getKnowledgeBaseSummariesForPrompt(kbLinks).catch(() => []) : [];
    const { session } = await getOrStartSession(req.user, 'build');
    const usage = createUsageTracker();
    const compiled = await compileScriptToBlueprint({
      rawScript,
      essentials,
      knowledgePack,
      attachedKnowledgeBases: kbSummaries,
      usage
    });
    await addSessionUsage(session.id, usage.toJSON());
    return res.json({ compiled, session: publicSession(session) });
  } catch (err) {
    return sendError(res, err, 'Failed to compile script');
  }
};

const postParsePriceTable = async (req, res) => {
  try {
    const tableText = String(req.body?.tableText || '').slice(0, 250000);
    const parsed = parsePriceTableText(tableText);
    return res.json(parsed);
  } catch (err) {
    return sendError(res, err, 'Failed to parse price table');
  }
};

const postChatRefineScript = async (req, res) => {
  try {
    if (!(await ensureEnabled(res))) return;
    const currentScript = String(req.body?.currentScript || '');
    const instruction = String(req.body?.instruction || '');
    const essentials = req.body?.essentials && typeof req.body.essentials === 'object' ? req.body.essentials : {};
    const knowledgePack = req.body?.knowledgePack && typeof req.body.knowledgePack === 'object' ? req.body.knowledgePack : {};
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const rawKb = req.body?.knowledge_bases ?? req.body?.knowledgeBases;
    const kbLinks = await resolveOwnedKnowledgeBases(rawKb, req.user);
    const kbSummaries = kbLinks.length ? await getKnowledgeBaseSummariesForPrompt(kbLinks).catch(() => []) : [];
    const { session } = await getOrStartSession(req.user, 'build');
    const usage = createUsageTracker();
    const result = await refineScriptWithChat({
      currentScript,
      instruction,
      essentials,
      knowledgePack,
      history,
      attachedKnowledgeBases: kbSummaries,
      usage
    });
    await addSessionUsage(session.id, usage.toJSON());
    return res.json({ ...result, session: publicSession(session) });
  } catch (err) {
    return sendError(res, err, 'Failed to refine script via chat');
  }
};

const postApplyGapChip = async (req, res) => {
  try {
    const compiledBlueprint = req.body?.compiledBlueprint && typeof req.body.compiledBlueprint === 'object'
      ? req.body.compiledBlueprint
      : null;
    const gapId = String(req.body?.gapId || '').trim();
    const chipId = String(req.body?.chipId || '').trim();
    const customValue = String(req.body?.customValue || '');
    const compiled = applyGapChipPatch({ compiledBlueprint, gapId, chipId, customValue });
    return res.json({ compiled });
  } catch (err) {
    return sendError(res, err, 'Failed to apply gap resolution chip');
  }
};

module.exports = {
  getConfig,
  postFollowUps,
  postSplitPreview,
  postTestRagPreview,
  postTestRagCoverage,
  postCompileScript,
  postParsePriceTable,
  postChatRefineScript,
  postApplyGapChip,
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
  postSimulateTurn,
  postSimulateSuite,
  postSimulateFaq,
  postSimulateCompiledTurn,
  postSimulateCompiledSuite,
  postTrainTurn,
  getBuilderDraft,
  getAdminSessions
};
