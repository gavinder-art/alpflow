// Background jobs for AI builds and AI edits persisted in Prisma AiJobs.
const prisma = require('../../config/prisma');
const { addSessionUsage, endIdleSessions } = require('./sessions.service');

const JOB_DEADLINE_MS = 20 * 60 * 1000;
const STALE_RUNNING_MS = 25 * 60 * 1000;

const running = new Map(); // jobId -> AbortController

class JobConflictError extends Error {
  constructor(message) {
    super(message);
    this.code = 'JOB_CONFLICT';
    this.status = 409;
  }
}

async function createJob({ userId, agentId = null, sessionId = null, kind, input, clientRequestId = null }) {
  if (clientRequestId) {
    const existing = await prisma.aiJob.findFirst({
      where: { user_id: userId, client_request_id: clientRequestId }
    });
    if (existing) return { job: existing, reused: true };
  }
  try {
    const job = await prisma.aiJob.create({
      data: {
        user_id: userId,
        agent_id: agentId || null,
        session_id: sessionId || null,
        kind,
        input: input || {},
        client_request_id: clientRequestId || null,
        status: 'queued',
        stage: 'queued'
      }
    });
    return { job, reused: false };
  } catch (err) {
    if (err?.code === 'P2002' || err?.code === '23505') {
      throw new JobConflictError(
        kind === 'build'
          ? 'An agent is already being built. Please wait for it to finish.'
          : 'The AI helper is already working on this agent. Please wait a moment.'
      );
    }
    throw err;
  }
}

async function updateJob(jobId, patch) {
  try {
    await prisma.aiJob.update({
      where: { id: jobId },
      data: { ...patch, updated_at: new Date() }
    });
  } catch (err) {
    console.warn(`[AI-AGENT JOBS] update ${jobId} failed: ${err.message}`);
  }
}

async function getJobForUser(jobId, user, { kind = null, agentId = null } = {}) {
  const where = { id: jobId };
  if (user.role !== 'SUPERADMIN') where.user_id = user.id;
  if (kind) where.kind = kind;
  if (agentId) where.agent_id = agentId;
  return prisma.aiJob.findFirst({ where });
}

async function getActiveBuild(userId) {
  return prisma.aiJob.findFirst({
    where: {
      user_id: userId,
      kind: 'build',
      status: { in: ['queued', 'running', 'needs_input'] }
    },
    orderBy: { created_at: 'desc' }
  });
}

function runJob(job, work) {
  const controller = new AbortController();
  running.set(job.id, controller);
  const timer = setTimeout(() => controller.abort(new Error('deadline')), JOB_DEADLINE_MS);
  const setStage = (stage) => updateJob(job.id, { stage });

  (async () => {
    await updateJob(job.id, { status: 'running', stage: 'starting' });
    try {
      const out = await work(job, { signal: controller.signal, setStage });
      await addSessionUsage(job.session_id, out?.usage);
      if (out?.needsInput) {
        await updateJob(job.id, {
          status: 'needs_input',
          stage: 'needs_input',
          result: out.result ?? null,
          usage: out.usage ?? null,
          finished_at: null
        });
        return;
      }
      await updateJob(job.id, {
        status: 'succeeded',
        stage: 'done',
        result: out?.result ?? null,
        agent_id: out?.agentId ?? job.agent_id,
        usage: out?.usage ?? null,
        finished_at: new Date()
      });
    } catch (err) {
      const message = controller.signal.aborted
        ? 'This took too long and was stopped. Please try again.'
        : (err?.publicMessage || err?.message || 'Something went wrong');
      console.error(`[AI-AGENT JOBS] job ${job.id} (${job.kind}) failed:`, err?.message || err);
      await addSessionUsage(job.session_id, err?.usage);
      await updateJob(job.id, {
        status: 'failed',
        stage: 'failed',
        error: String(message).slice(0, 1000),
        result: err?.result ?? null,
        usage: err?.usage ?? null,
        finished_at: new Date()
      });
    } finally {
      clearTimeout(timer);
      running.delete(job.id);
    }
  })();
}

async function failStaleJobs({ olderThanMs = STALE_RUNNING_MS } = {}) {
  const cutoff = new Date(Date.now() - olderThanMs);
  const res = await prisma.aiJob.updateMany({
    where: {
      status: { in: ['queued', 'running'] },
      updated_at: { lt: cutoff }
    },
    data: {
      status: 'failed',
      stage: 'failed',
      error: 'The server restarted while this was running. Please try again.',
      finished_at: new Date()
    }
  });
  if (res.count > 0) console.warn(`[AI-AGENT JOBS] marked ${res.count} stale job(s) failed`);
}

let sweeperStarted = false;
function startAiJobMaintenance() {
  if (sweeperStarted || process.env.NODE_ENV === 'test') return;
  sweeperStarted = true;
  setTimeout(() => {
    failStaleJobs({ olderThanMs: 60 * 1000 }).catch(err => console.warn(`[AI-AGENT JOBS] stale sweep failed: ${err.message}`));
  }, 15000).unref?.();
  setInterval(() => {
    failStaleJobs().catch(() => {});
    endIdleSessions().catch(err => console.warn(`[AI-AGENT JOBS] idle session sweep failed: ${err.message}`));
  }, 5 * 60 * 1000).unref?.();
}

function publicJob(job) {
  if (!job) return null;
  const waiting = job.status === 'needs_input';
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    stage: job.stage,
    agentId: job.agent_id,
    questions: waiting ? (Array.isArray(job.result?.questions) ? job.result.questions : []) : undefined,
    result: waiting
      ? { questions: Array.isArray(job.result?.questions) ? job.result.questions : [] }
      : job.result && job.result.pending ? { ...job.result, pending: undefined, hasPending: true } : job.result,
    error: job.error,
    sessionId: job.session_id,
    createdAt: job.created_at,
    finishedAt: job.finished_at
  };
}

module.exports = {
  JOB_DEADLINE_MS,
  JobConflictError,
  createJob,
  updateJob,
  getJobForUser,
  getActiveBuild,
  runJob,
  failStaleJobs,
  startAiJobMaintenance,
  publicJob
};
