// Agent health: checks how an agent's script behaves on real calls + safety flags in the script.
const prisma = require('../../config/prisma');
const { scriptSafetyFlags } = require('./prompt-validators');

const LONG_TURN_WORDS = 25;
const MIN_TURNS = 20;
const LONG_SHARE_WARN = 0.3;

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

function healthFixRequest({ longTurnsHigh, flags = [] }) {
  const parts = [];
  if (longTurnsHigh) parts.push('My agent talks too long on calls. Rewrite it in the standard format and keep every spoken line short: one short explanation and one next step, with acknowledgements kept brief. Keep all my business facts.');
  if (flags.some(f => f.code === 'risky_claim')) parts.push('Remove guarantee, "no side effects", fair-skin and "100%" claims.');
  if (flags.some(f => f.code === 'professional_persona')) parts.push('The agent must not call itself a doctor; make it an assistant of the clinic.');
  return parts.join(' ');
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
    select: { transcript: true },
    orderBy: { created_date: 'desc' },
    take: limit
  });
  const transcripts = rows.map(r => r.transcript).filter(Boolean);
  const stats = longTurnStats(transcripts);
  const longTurnsHigh = stats.agentTurns >= MIN_TURNS && stats.longShare >= LONG_SHARE_WARN;
  return {
    calls: transcripts.length,
    ...stats,
    longShare: Math.round(stats.longShare * 100) / 100,
    longTurnsHigh,
    flags,
    needsAttention: longTurnsHigh || flags.length > 0,
    fixRequest: healthFixRequest({ longTurnsHigh, flags })
  };
}

module.exports = {
  LONG_TURN_WORDS,
  longTurnStats,
  healthFixRequest,
  getAgentHealth
};
