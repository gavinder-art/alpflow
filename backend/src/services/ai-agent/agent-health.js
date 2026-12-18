// Agent health: checks how an agent's script behaves on real calls, unanswered KB gaps, + safety flags in the script.
const prisma = require('../../config/prisma');
const { scriptSafetyFlags } = require('./prompt-validators');

const LONG_TURN_WORDS = 25;
const MIN_TURNS = 20;
const LONG_SHARE_WARN = 0.3;

// Deferrals / inability to answer factual customer queries directly
const DEFERRAL_RE = /(team[^\n.!?]{0,25}(?:confirm|call|share|let\s+you\s+know|get\s+back)|advisor[^\n.!?]{0,25}(?:confirm|call|explain)|don['’]t\s+have\s+that\s+info|not\s+sure\s+about\s+that|टीम[^\n।.!?]{0,30}(?:कन्फर्म|बता|कॉल|संपर्क)|एडवाइजर[^\n।.!?]{0,30}(?:बता|कॉल|संपर्क)|पक्की\s+जानकारी\s+नहीं|बाद\s+में\s+बता|चेक\s+करके\s+बता)/i;

const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

function longTurnStats(transcripts = []) {
  let agentTurns = 0;
  let longTurns = 0;
  for (const t of transcripts) {
    for (const line of String(t || '').split('\n')) {
      const m = line.match(/^\s*Agent:\s*(.*)$/i);
      if (!m) continue;
      agentTurns += 1;
      if (words(m[1].replace(/\[[^\]]*\]/g, ' ')) > LONG_TURN_WORDS) longTurns += 1;
    }
  }
  return { agentTurns, longTurns, longShare: agentTurns ? longTurns / agentTurns : 0 };
}

function analyzeCallKnowledgeGaps(rows = []) {
  let callsWithDeferrals = 0;
  let totalDeferrals = 0;
  const samples = [];

  for (const row of rows) {
    const raw = typeof row === 'string' ? row : row?.transcript;
    if (!raw) continue;
    const lines = String(raw).split('\n').map(l => l.trim()).filter(Boolean);
    let lastCustomerUtterance = '';
    let callHasDeferral = false;

    for (const line of lines) {
      const cust = line.match(/^(?:Customer|User|Caller):\s*(.*)$/i);
      if (cust) {
        lastCustomerUtterance = cust[1].trim();
        continue;
      }
      const ag = line.match(/^Agent:\s*(.*)$/i);
      if (ag) {
        const reply = ag[1].trim();
        if (DEFERRAL_RE.test(reply) && lastCustomerUtterance) {
          totalDeferrals += 1;
          callHasDeferral = true;
          if (samples.length < 10) {
            samples.push({
              callId: typeof row === 'object' ? (row.id || null) : null,
              customerQuestion: lastCustomerUtterance.slice(0, 200),
              agentReply: reply.slice(0, 200),
              createdAt: typeof row === 'object' ? (row.created_date || null) : null
            });
          }
        }
      }
    }
    if (callHasDeferral) callsWithDeferrals += 1;
  }

  const callsSampled = rows.length;
  const kbGapsHigh = callsWithDeferrals >= 2 || (callsSampled > 0 && (callsWithDeferrals / callsSampled) >= 0.2 && totalDeferrals >= 2);
  return {
    callsSampled,
    callsWithDeferrals,
    totalDeferrals,
    kbGapsHigh,
    samples
  };
}

function healthFixRequest({ longTurnsHigh, flags = [] }) {
  const parts = [];
  if (longTurnsHigh) parts.push('My agent talks too long on calls. Rewrite it in the standard format and keep every spoken line short: one short explanation and one next step, with acknowledgements kept brief. Keep all my business facts.');
  if (flags.some(f => f.code === 'risky_claim')) parts.push('Remove guarantee, "no side effects", fair-skin and "100%" claims.');
  if (flags.some(f => f.code === 'professional_persona')) parts.push('The agent must not call itself a doctor; make it an assistant of the clinic.');
  return parts.join(' ');
}

function healthLearnKbRequest(kbGapStats) {
  if (!kbGapStats?.kbGapsHigh || !kbGapStats?.samples?.length) return '';
  const sampleLines = kbGapStats.samples
    .slice(0, 5)
    .map(s => `- Customer asked: "${s.customerQuestion}"`)
    .join('\n');
  return `In recent calls, customers asked questions that the agent deferred to the team. Review those transcripts and propose FAQ additions/updates in my Knowledge Base (instead of bloating the prompt):\n${sampleLines}`;
}

async function getAgentHealth(agent, { limit = 20 } = {}) {
  const flags = scriptSafetyFlags({
    systemInstruction: agent?.system_instruction,
    firstMessage: agent?.first_message
  });

  const rows = await prisma.callHistory.findMany({
    where: {
      agent_id: agent.id,
      status: { in: ['CONNECTED', 'CALLBACK_SCHEDULED', 'COMPLETED', 'completed'] },
      duration: { gte: 20 },
      transcript: { not: null }
    },
    select: { id: true, transcript: true, created_date: true },
    orderBy: { created_date: 'desc' },
    take: limit
  });
  const validRows = rows.filter(r => r.transcript);
  const transcripts = validRows.map(r => r.transcript);
  const stats = longTurnStats(transcripts);
  const kbGapStats = analyzeCallKnowledgeGaps(validRows);
  const longTurnsHigh = stats.agentTurns >= MIN_TURNS && stats.longShare >= LONG_SHARE_WARN;
  const needsAttention = longTurnsHigh || flags.length > 0 || kbGapStats.kbGapsHigh;
  return {
    calls: transcripts.length,
    ...stats,
    longShare: Math.round(stats.longShare * 100) / 100,
    longTurnsHigh,
    kbGapStats,
    flags,
    needsAttention,
    fixRequest: healthFixRequest({ longTurnsHigh, flags }),
    learnKbRequest: healthLearnKbRequest(kbGapStats)
  };
}

module.exports = {
  LONG_TURN_WORDS,
  DEFERRAL_RE,
  longTurnStats,
  analyzeCallKnowledgeGaps,
  healthFixRequest,
  healthLearnKbRequest,
  getAgentHealth
};
