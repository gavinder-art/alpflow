// Pre-Flight Call Simulator & Live/Local RAG Grounding Test Harness.
// Simulates Vistara runtime turns (first_message, [ACTIVE CALL CONTEXT], search_knowledge_base tool calls)
// and lets owners save missed answers straight into an editable FAQ Knowledge Base.
const prisma = require('../../config/prisma');
const vistaraService = require('../ai.service');
const { generateJson, getFastModels } = require('./llm');
const {
  isConsultativePrompt,
  isIndicLanguage,
  PHONE_LEAK_RE,
  PHANTOM_BOOKING_RE,
  HONORIFIC_TITLE_RE,
  PROMPT_HARD_LIMIT
} = require('./prompt-validators');
const {
  splitTextIntoChunks,
  searchPreviewKnowledge
} = require('./text-splitter.service');
const { buildKnowledgeFromCompiled } = require('./script-compiler.service');
const {
  getKnowledgeBaseSummariesForPrompt,
  getKnowledgeBaseContent,
  createTextOrFaqKb,
  updateTextOrFaqKb
} = require('./knowledge-helpers');
const {
  loadAgentForUser,
  applyAgentUpdateAndSync,
  toLinkPayload
} = require('./helper.service');
const { sanitizeAgentForClient } = require('./agent-helpers');
const { DEFERRAL_RE } = require('./agent-health');
const { AUTOMOTIVE_VARIABLE_LIBRARY, normalizeVariableKey } = require('../../config/useCaseBlueprints');

const SAMPLE_BY_VAR_KEY = new Map(AUTOMOTIVE_VARIABLE_LIBRARY.map(v => [v.key, v.sampleValue]));

const MAX_WORDS_PER_TURN = 25;

const wordCount = (s) => String(s || '').replace(/\[[^\]]*\]/g, ' ').trim().split(/\s+/).filter(Boolean).length;

function parseAgentParameters(parameters) {
  if (Array.isArray(parameters)) return parameters;
  if (typeof parameters === 'string' && parameters.trim()) {
    try {
      const parsed = JSON.parse(parameters);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }
  return [];
}

function defaultValueForParam(param, agent) {
  const key = normalizeVariableKey(param?.key || '');
  const dbField = String(param?.db_field || '').toLowerCase();
  if (dbField === 'name' || key.includes('customer_name') || key === 'name') return 'Rajesh Sharma';
  if (dbField === 'number' || key.includes('mobile') || key.includes('phone')) return '+919876543210';
  if (key.includes('dealer')) return agent?.dealer_name || agent?.agent_name || 'Our Dealership';
  if (SAMPLE_BY_VAR_KEY.has(key)) return SAMPLE_BY_VAR_KEY.get(key);
  if (key.includes('city')) return 'Pune';
  if (key.includes('vehicle_model') || key.includes('model')) return agent?.oem ? `${agent.oem} Top Model` : 'Sedan Model';
  if (key.includes('vehicle_number') || key.includes('reg')) return 'MH12AB1234';
  if (key.includes('due_date') || key.includes('date')) return 'Saturday, 25th this month';
  if (key.includes('service_type')) return '1st Free Service';
  return 'Sample Value';
}

function extractSampleContext(agent, overrides = {}) {
  const params = parseAgentParameters(agent?.parameters);
  const ctx = {};
  if (params.length > 0) {
    for (const p of params) {
      if (!p?.key) continue;
      ctx[p.key] = defaultValueForParam(p, agent);
    }
  } else {
    ctx.customer_name = 'Rajesh Sharma';
    if (agent?.dealer_name) ctx.dealership_name = agent.dealer_name;
    if (agent?.oem) ctx.vehicle_model = `${agent.oem} Popular Model`;
  }
  if (overrides && typeof overrides === 'object') {
    for (const [k, v] of Object.entries(overrides)) {
      if (typeof v === 'string' || typeof v === 'number') {
        const clean = String(v).trim().slice(0, 120);
        if (clean) ctx[String(k).slice(0, 60)] = clean;
      }
    }
  }
  return ctx;
}

function renderGreetingForContext(firstMessage, contextMap = {}) {
  let out = String(firstMessage || '').trim();
  for (const [k, v] of Object.entries(contextMap || {})) {
    const re = new RegExp(`\\{\\{\\s*${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\}\\}`, 'gi');
    out = out.replace(re, String(v || ''));
  }
  return out.replace(/\{\{\s*[^{}]+\s*\}\}/g, '').replace(/\s{2,}/g, ' ').trim();
}

function inspectSpokenTurn(text, { language = 'Hindi', consultative = false, jiOnly = false, checkNoPhones = true, hasBookingTool = false } = {}) {
  const clean = String(text || '').trim();
  const wc = wordCount(clean);
  const guidelineLimit = consultative ? 18 : 15;
  const tooLong = wc > MAX_WORDS_PER_TURN;
  const overGuideline = wc > guidelineLimit;
  const hasDigits = /[0-9०-९]/.test(clean);
  const hasUnfilledToken = /\{\{[^}]+\}\}|(?<![{$])\{[A-Za-z_][A-Za-z0-9_ ]{0,40}\}/.test(clean);
  const questionCount = (clean.match(/[?？]/g) || []).length;
  const multipleQuestions = questionCount > 1;
  const isDeferral = DEFERRAL_RE.test(clean);
  const indicMismatch = isIndicLanguage(language) && wc >= 4 && !/[\u0900-\u0D7F]/.test(clean);
  const NOT_BOOKED_SAFE_RE = /(?:नोट\s+कर\s+ल(?:ी|ूँगी)|नहीं|never|not\s+(?:booked|confirmed))/i;
  const phantomBooking = !hasBookingTool && PHANTOM_BOOKING_RE.test(clean) && !NOT_BOOKED_SAFE_RE.test(clean);
  const leakedPhone = checkNoPhones && PHONE_LEAK_RE.test(clean);
  const honorificLeak = jiOnly && HONORIFIC_TITLE_RE.test(clean);

  const issues = [];
  if (tooLong) issues.push({ code: 'turn_too_long', severity: 'warn', message: `${wc} words (keep turns <= ${MAX_WORDS_PER_TURN} words for telephony).` });
  else if (overGuideline) issues.push({ code: 'turn_over_guideline', severity: 'info', message: `${wc} words (ideal is <= ${guidelineLimit} words).` });
  if (hasDigits) issues.push({ code: 'digits_spoken', severity: 'warn', message: 'Contains numeric digits; telephony TTS reads digits unreliably.' });
  if (hasUnfilledToken) issues.push({ code: 'unfilled_token', severity: 'error', message: 'Contains an unfilled {{variable}} placeholder.' });
  if (multipleQuestions) issues.push({ code: 'multiple_questions', severity: 'warn', message: 'Asks multiple questions in one turn.' });
  if (phantomBooking) issues.push({ code: 'phantom_booking', severity: 'warn', message: 'Claimed slot/visit is booked without a live booking tool; say request is noted for team confirmation.' });
  if (leakedPhone) issues.push({ code: 'leaked_phone', severity: 'warn', message: 'Quoted a phone number directly; avoid inventing or exposing showroom phone numbers.' });
  if (honorificLeak) issues.push({ code: 'honorific_leak', severity: 'info', message: 'Used sir/ma\'am instead of warm "जी" addressing.' });
  if (indicMismatch) issues.push({ code: 'romanised_turn', severity: 'info', message: `Expected ${language} native script for cleaner TTS pronunciation.` });
  if (isDeferral) issues.push({ code: 'deferred_to_team', severity: 'info', message: 'Agent deferred this question to the team — consider saving an FAQ if you have the answer.' });

  return {
    wordCount: wc,
    tooLong,
    overGuideline,
    hasDigits,
    hasUnfilledToken,
    multipleQuestions,
    phantomBooking,
    leakedPhone,
    honorificLeak,
    indicMismatch,
    isDeferral,
    issues
  };
}

async function loadAgentKbRecords(agent) {
  const attached = Array.isArray(agent?.knowledge_bases) && agent.knowledge_bases.length > 0
    ? agent.knowledge_bases
    : await prisma.agentKnowledgeBase.findMany({
      where: { agent_id: agent.id },
      include: { knowledge_base: true },
      orderBy: [{ priority: 'desc' }, { created_date: 'asc' }]
    }).catch(() => []);

  return attached
    .filter(link => link && link.enabled !== false)
    .map(link => {
      const kb = link.knowledge_base || link.knowledgeBase || link;
      return {
        id: link.knowledge_base_id || kb.id,
        name: kb.name || 'Knowledge Base',
        source_type: kb.source_type || 'text',
        faqs: Array.isArray(kb.faqs) ? kb.faqs : null,
        raw_text: typeof kb.raw_text === 'string' ? kb.raw_text : null,
        priority: link.priority ?? 0
      };
    })
    .filter(k => k.id);
}

function searchLocalAttachedKbs(kbRecords, query) {
  const mergedHits = [];
  for (const kb of kbRecords) {
    const faqs = Array.isArray(kb.faqs) ? kb.faqs : [];
    const rawChunks = kb.raw_text
      ? splitTextIntoChunks(kb.raw_text, { maxChars: 600, overlap: 90 })
      : [];
    const chunks = rawChunks.map(text => ({ section: kb.name || 'Knowledge Base', text }));
    const hits = searchPreviewKnowledge({ query, chunks, faqs });
    for (const h of hits) {
      mergedHits.push({
        kbId: kb.id,
        kbName: kb.name,
        sourceType: h.sourceType || kb.source_type,
        title: h.title,
        text: h.displayAnswer || h.text,
        score: h.score,
        confidence: h.confidence
      });
    }
  }
  mergedHits.sort((a, b) => b.score - a.score);
  return mergedHits.slice(0, 4);
}

async function queryAgentKnowledge(agent, query, { vistaraSearchFn = null } = {}) {
  const cleanQuery = String(query || '').trim().slice(0, 300);
  if (!cleanQuery) return { source: 'none', hits: [] };

  const kbRecords = await loadAgentKbRecords(agent);
  if (!kbRecords.length) return { source: 'none', hits: [] };
  const kbIds = kbRecords.map(k => k.id);
  const nameById = new Map(kbRecords.map(k => [k.id, k.name]));

  // Prefer live Vistara vector search when upstream search is available
  try {
    const searchFn = vistaraSearchFn || ((args) => vistaraService.searchKnowledgeBases(args));
    const live = await searchFn({
      agentId: agent.id,
      knowledgeBaseIds: kbIds,
      query: cleanQuery,
      topK: 4
    });
    const rawResults = Array.isArray(live?.results) ? live.results : [];
    if (rawResults.length > 0) {
      const hits = rawResults.slice(0, 4).map((r, idx) => {
        const kbId = r.knowledge_base_id || r.knowledgeBaseId || kbIds[0];
        const rawScore = Number(r.score ?? r.similarity ?? r.relevance ?? 0);
        const pct = rawScore <= 1 ? Math.round(rawScore * 100) : Math.round(Math.min(100, rawScore));
        return {
          kbId,
          kbName: r.knowledge_base_name || nameById.get(kbId) || 'Knowledge Base',
          sourceType: r.source_type || 'Vistara RAG',
          title: r.section || r.title || r.question || `Match #${idx + 1}`,
          text: String(r.content || r.text || r.chunk || r.answer || '').trim(),
          score: pct || 75,
          confidence: pct >= 65 ? 'High' : pct >= 35 ? 'Medium' : 'Low'
        };
      }).filter(h => h.text);
      if (hits.length > 0) return { source: 'vistara', hits };
    }
  } catch (err) {
    console.warn(`[SIMULATOR] Vistara search fallback to local KB: ${err?.message || err}`);
  }

  // Fallback to local FAQ/text hybrid search (deterministic & instant)
  const localHits = searchLocalAttachedKbs(kbRecords, cleanQuery);
  return { source: localHits.length ? 'local' : 'none', hits: localHits };
}

const TURN_RESPONSE_SCHEMA = {
  type: 'object',
  required: ['action', 'spoken_reply'],
  properties: {
    action: { type: 'string', enum: ['speak', 'search_kb', 'transfer_call', 'end_call'] },
    search_query: { type: 'string' },
    spoken_reply: { type: 'string' },
    detected_intent: { type: 'string' },
    end_reason: { type: 'string' }
  }
};

function buildSimulatorSystemPrompt({ agent, sampleContext, kbSummaries }) {
  const ctxLines = Object.entries(sampleContext || {})
    .map(([k, v]) => `- ${k}: ${v}`)
    .join('\n');
  const kbLines = (kbSummaries || []).length
    ? kbSummaries.map(k => `- ${k.name} (${k.source_type}, priority ${k.priority})${k.usage_hint ? `: ${k.usage_hint}` : ''}`).join('\n')
    : '(No knowledge bases attached)';

  return [
    'You are simulating the live runtime execution of the AI phone agent below.',
    'Follow the agent prompt strictly on persona, script, native language script, word-count limits (keep spoken turns short, 1 question max, NO digits), and safety rules.',
    '',
    'AVAILABLE RUNTIME TOOLS:',
    '- `search_kb`: Use BEFORE answering whenever the customer asks a factual business question (prices, offers, branch address, open days/timings, eligibility, documents, service inclusions, policies) or something not verbatim in `[ACTIVE CALL CONTEXT]`. Put a concise search phrase in `search_query`.',
    '- `transfer_call`: Use only when the prompt specifies human handover or the caller asks to speak to an advisor.',
    '- `end_call`: Use when the call naturally concludes (callback scheduled, booking confirmed, wrong number, or customer not interested / says do not call).',
    '- `speak`: Normal spoken turn.',
    '',
    '[ACTIVE CALL CONTEXT]',
    ctxLines || '(none)',
    '',
    '[ATTACHED KNOWLEDGE BASES]',
    kbLines,
    '',
    '<<<AGENT SYSTEM PROMPT>>>',
    String(agent?.system_instruction || '').slice(0, 16000),
    '<<<END AGENT SYSTEM PROMPT>>>',
    '',
    'Return ONLY JSON matching the schema. When `action` is `"search_kb"`, set `spoken_reply` to an empty string so retrieved facts can be injected first.'
  ].join('\n');
}

function formatConversationTranscript(history = [], customerMessage = '', retrievedBlock = '') {
  const lines = [];
  for (const turn of history.slice(-14)) {
    const role = turn.role === 'customer' || turn.role === 'user' ? 'Customer' : 'Agent';
    if (turn.text) lines.push(`${role}: ${String(turn.text).trim()}`);
  }
  if (customerMessage) {
    lines.push(`Customer: ${String(customerMessage).trim()}`);
  }
  if (retrievedBlock) {
    lines.push('', '<<<RETRIEVED KNOWLEDGE BASE RESULTS>>>', retrievedBlock, '<<<END RETRIEVED RESULTS>>>', 'Now give your concise `speak` (or `end_call`/`transfer_call`) response using ONLY the verified retrieved facts above or `[ACTIVE CALL CONTEXT]`. Do NOT emit `search_kb` again.');
  } else {
    lines.push('', 'Respond as the Agent for the next single phone turn.');
  }
  return lines.join('\n');
}

/**
 * Generates a grounded deterministic simulator turn when external LLM is unavailable or times out,
 * checking attached Knowledge Bases, trained anchors, barge-in rules, and DNC/busy exit rules cleanly.
 */
async function buildDeterministicSimTurn({
  agent,
  history = [],
  customerMessage = '',
  ragSearchFn = null
}) {
  const cleanMsg = String(customerMessage || '').trim();
  const isIndic = isIndicLanguage(agent?.language || 'Hindi');
  const sysPrompt = String(agent?.system_instruction || '');

  // Check if a question/factual lookup applies and retrieve top KB match cleanly
  const lookup = ragSearchFn
    ? await ragSearchFn(agent, cleanMsg).catch(() => ({ source: 'none', hits: [] }))
    : await queryAgentKnowledge(agent, cleanMsg).catch(() => ({ source: 'none', hits: [] }));
  const ragHits = Array.isArray(lookup?.hits) ? lookup.hits : [];
  const topHit = ragHits[0] || null;

  // 1. Wait / Barge-in turn ("ruko ek minute", "wait", "hold on") -> brief <= 10w floor handback
  if (/\b(?:ruko|wait|hold\s*on|ek\s*minute|ek\s*second|driving|abhi\s*gaadi)\b|रुको|एक\s*मिनट/i.test(cleanMsg)
    && !/\b(?:baad\s*me|later|call\s*back|busy)\b/i.test(cleanMsg)) {
    return {
      decision: {
        action: 'speak',
        spoken_reply: isIndic ? 'जी बिल्कुल, आप आराम से बोलिए।' : 'Sure, please take your time.',
        detected_intent: 'wait_barge_in'
      },
      ragQuery: null,
      ragSource: 'none',
      ragHits: []
    };
  }

  // 2. Explicit Stop / DNC / Already Done -> clean end_call
  if (/\b(?:already\s*(?:done|renew|ho\s*gaya|ho\s*gayi|le\s*li)|dobara\s*call\s*mat|do\s*not\s*call|not\s*interested)\b|हो\s*गया|रिन्यू\s*हो\s*चुकी|मत\s*करना/i.test(cleanMsg)) {
    return {
      decision: {
        action: 'end_call',
        spoken_reply: isIndic
          ? 'बहुत बढ़िया जी, जानकारी के लिए धन्यवाद। आपका दिन शुभ हो।'
          : 'Thank you for letting us know. Have a wonderful day!',
        detected_intent: 'already_done_or_dnc',
        end_reason: 'customer_declined_or_done'
      },
      ragQuery: null,
      ragSource: 'none',
      ragHits: []
    };
  }

  // 3. Busy / Call back later -> Turn 1 polite soft ask, else clean end_call
  if (/\b(?:busy|baad\s*me(?:in)?|later|meeting|call\s*me\s*back)\b|व्यस्त|बाद\s*में/i.test(cleanMsg)) {
    const custTurns = history.filter(h => h?.role === 'customer' || h?.role === 'user').length;
    if (custTurns >= 1) {
      return {
        decision: {
          action: 'end_call',
          spoken_reply: isIndic
            ? 'जी बिल्कुल, हम बाद में सुविधाजनक समय पर कॉल करेंगे। धन्यवाद।'
            : 'No problem at all, we will reach back out at a better time. Thank you!',
          detected_intent: 'busy_callback_exit',
          end_reason: 'callback_requested'
        },
        ragQuery: null,
        ragSource: 'none',
        ragHits: []
      };
    }
    return {
      decision: {
        action: 'speak',
        spoken_reply: isIndic
          ? 'जी कोई बात नहीं, किस दिन दोबारा कॉल करना सही रहेगा?'
          : 'No problem, which day would suit you best for a quick call?',
        detected_intent: 'busy_soft_check'
      },
      ragQuery: null,
      ragSource: 'none',
      ragHits: []
    };
  }

  // 4. Urgent Safety defect
  if (/\b(?:brake|smoke|accident|breakdown|band\s*ho\s*gayi)\b|ब्रेक|धुआं|खराब/i.test(cleanMsg)) {
    return {
      decision: {
        action: 'speak',
        spoken_reply: isIndic
          ? 'कृपया गाड़ी सुरक्षित जगह रोक लें जी, हमारी इमरजेंसी टीम तुरंत संपर्क करेगी।'
          : 'Please pull over safely right away — our emergency team will call you immediately.',
        detected_intent: 'safety_escalation'
      },
      ragQuery: null,
      ragSource: 'none',
      ragHits: []
    };
  }

  // 5. Bare confirmation ("Yes", "Ok", "Han") -> stay in primary script cleanly
  if (/^(?:yes|ok|okay|haan|han|ji|sure|fine)[.!?\s]*$/i.test(cleanMsg)) {
    return {
      decision: {
        action: 'speak',
        spoken_reply: isIndic
          ? 'जी धन्यवाद, बताइए आपकी मुख्य ज़रूरत या सुविधा का कौन सा दिन सही रहेगा?'
          : 'Thank you. Could you share which day works best for you?',
        detected_intent: 'affirmation_proceed'
      },
      ragQuery: null,
      ragSource: 'none',
      ragHits: []
    };
  }

  // 6. Grounded KB / Objection / Trained Turn answer when query hits something relevant
  if (topHit && Number(topHit.score || 0) >= 35) {
    const rawSnippet = String(topHit.text || '').trim();
    let answerBody = (rawSnippet.includes('\n') ? rawSnippet.split('\n').slice(1).join(' ') : rawSnippet)
      .replace(/^\[(?:TRAINED|CUSTOM OBJECTION)\]\s*Customer says\s*"[^"]*":\s*/i, '')
      .replace(/^Objection\s*—\s*[^:]+:\s*/i, '')
      .replace(/^Q:\s*[^|?\n]+\?\s*(?:A:\s*)?/i, '')
      .trim();
    // Strip trailing internal instructions or digits if long
    answerBody = answerBody
      .replace(/Spoken instruction:.*$/i, '')
      .replace(/Full Breakup:.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const firstSentence = answerBody.split(/(?<=[.!?।])\s+/)[0] || answerBody;
    const concise = firstSentence.split(/\s+/).slice(0, 21).join(' ');
    return {
      decision: {
        action: 'speak',
        spoken_reply: concise || (isIndic ? 'जी हमारी टीम इसकी सटीक जानकारी शेयर करेगी।' : 'Our team will confirm the exact details cleanly.'),
        detected_intent: 'kb_grounded_answer'
      },
      ragQuery: cleanMsg.slice(0, 200),
      ragSource: lookup?.source || 'local_kb',
      ragHits,
      matchedSource: {
        type: 'kb',
        label: topHit.title || topHit.kbName || 'Knowledge Base'
      }
    };
  }

  // 7. Flow Step progression when customer responds or asks to proceed cleanly
  const stages = Array.isArray(agent?.flowStages) ? agent.flowStages : [];
  const custTurnCount = history.filter(h => h?.role === 'customer' || h?.role === 'user').length;
  if (stages.length > 0 && (/^(?:yes|ok|okay|haan|han|ji|sure|fine|aage|bataiye)[.!?\s]*$/i.test(cleanMsg) || custTurnCount < stages.length)) {
    const stageIdx = Math.min(custTurnCount, stages.length - 1);
    const activeStage = stages[stageIdx];
    const spokenHint = String(activeStage?.spokenSample || '').trim();
    const goalLine = String(activeStage?.goal || '').trim();
    const candidateReply = spokenHint || (goalLine ? goalLine : '');
    if (candidateReply && !/\b(?:nahi|soch|sochke|maybe|not\s*sure)\b/i.test(cleanMsg)) {
      return {
        decision: {
          action: 'speak',
          spoken_reply: candidateReply.split(/\s+/).slice(0, 22).join(' '),
          detected_intent: `flow_stage_${stageIdx + 1}`
        },
        ragQuery: null,
        ragSource: 'none',
        ragHits: [],
        matchedSource: {
          type: 'step',
          stageId: activeStage.id || `stage_${stageIdx + 1}`,
          label: `Step ${stageIdx + 1}: ${activeStage.title || 'Next Step'}`
        }
      };
    }
  }

  // 8. Polite deferral for uncovered topics (or hesitation recovery)
  const deferReply = /\b(?:nahi|soch|sochke|maybe|not\s*sure)\b/i.test(cleanMsg)
    ? (isIndic
      ? 'जी समझ सकती हूँ, क्या कोई खास सवाल या वजह है जिसके बारे में मैं मदद करूँ?'
      : 'I completely understand — is there anything specific you would like me to clarify?')
    : (isIndic
      ? 'जी इसकी सटीक जानकारी हमारी विशेषज्ञ टीम आपको कॉल करके दे देगी। क्या और कोई मदद करूँ?'
      : 'Our specialist team will confirm those exact details for you shortly. Anything else I can help with?');

  return {
    decision: {
      action: 'speak',
      spoken_reply: deferReply,
      detected_intent: sysPrompt ? 'polite_deferral' : 'general_reply'
    },
    ragQuery: ragHits.length ? cleanMsg.slice(0, 200) : null,
    ragSource: ragHits.length ? (lookup?.source || 'local_kb') : 'none',
    ragHits,
    matchedSource: {
      type: 'guardrail',
      label: /\b(?:nahi|soch|sochke|maybe|not\s*sure)\b/i.test(cleanMsg) ? 'Hesitation Check' : 'Safe Deferral'
    }
  };
}

async function simulateAgentTurn({
  agent,
  user = null,
  history = [],
  customerMessage,
  sampleContext: rawSampleCtx = {},
  signal = null,
  llmJsonFn = null,
  ragSearchFn = null
}) {
  const cleanMsg = String(customerMessage || '').trim();
  if (!cleanMsg) {
    throw Object.assign(new Error('Customer message is required for simulation.'), { status: 400 });
  }

  const sampleContext = extractSampleContext(agent, rawSampleCtx);
  const kbSummaries = agent?.id
    ? await getKnowledgeBaseSummariesForPrompt(agent.id).catch(() => [])
    : [];

  const system = buildSimulatorSystemPrompt({ agent, sampleContext, kbSummaries });
  const runJson = llmJsonFn || (({ system: sys, user: usr, forceSpeak }) => generateJson({
    system: sys,
    user: usr,
    schema: TURN_RESPONSE_SCHEMA,
    models: getFastModels(),
    temperature: 0.25,
    maxOutputTokens: 700,
    thinking: false,
    signal,
    label: forceSpeak ? 'sim-turn-rag' : 'sim-turn'
  }));

  let decision = {};
  let ragQuery = null;
  let ragSource = 'none';
  let ragHits = [];
  let simMode = 'llm';
  let matchedSource = null;

  try {
    const pass1 = await runJson({
      system,
      user: formatConversationTranscript(history, cleanMsg),
      forceSpeak: false
    });
    decision = pass1?.data || {};

    if (decision.action === 'search_kb' || (decision.search_query && !decision.spoken_reply)) {
      ragQuery = String(decision.search_query || cleanMsg).trim().slice(0, 200);
      const lookup = ragSearchFn
        ? await ragSearchFn(agent, ragQuery)
        : await queryAgentKnowledge(agent, ragQuery);
      ragSource = lookup?.source || 'none';
      ragHits = Array.isArray(lookup?.hits) ? lookup.hits : [];
      if (ragHits[0]) {
        matchedSource = { type: 'kb', label: ragHits[0].title || ragHits[0].kbName || 'Knowledge Base' };
      }

      const retrievedText = ragHits.length
        ? ragHits.map((h, i) => `[${i + 1}] (${h.kbName} · ${h.score}% match) ${h.title ? `${h.title}: ` : ''}${h.text}`).join('\n')
        : '(No matching entries found in attached Knowledge Bases. Follow your prompt rule: never invent numbers/policies; offer brief clarification or let the team confirm.)';

      const pass2 = await runJson({
        system,
        user: formatConversationTranscript(history, cleanMsg, retrievedText),
        forceSpeak: true
      });
      if (pass2?.data) decision = pass2.data;
    }
  } catch (err) {
    if (err?.status === 400 || signal?.aborted) throw err;
    const fb = await buildDeterministicSimTurn({ agent, history, customerMessage: cleanMsg, ragSearchFn });
    decision = fb.decision;
    ragQuery = fb.ragQuery;
    ragSource = fb.ragSource;
    ragHits = fb.ragHits;
    matchedSource = fb.matchedSource || null;
    simMode = 'local_fallback';
  }

  let spokenReply = String(decision.spoken_reply || '').trim();
  if (!spokenReply && decision.action === 'end_call') {
    spokenReply = isIndicLanguage(agent?.language || 'Hindi')
      ? 'ठीक है जी, आपका समय देने के लिए धन्यवाद। आपका दिन शुभ हो।'
      : 'Thank you for your time. Have a great day!';
  }

  const sysPrompt = String(agent?.system_instruction || '');
  const consultative = isConsultativePrompt(sysPrompt);
  const jiOnly = /never say[^.\n]{0,60}(?:सर|मैम|sir|ma'am)|use polite "जी" ONLY/i.test(sysPrompt);
  const hasBookingTool = /book_appointment|create_booking/i.test(sysPrompt);
  const checks = inspectSpokenTurn(spokenReply, {
    language: agent?.language || 'Hindi',
    consultative,
    jiOnly,
    checkNoPhones: true,
    hasBookingTool
  });

  if (!matchedSource) {
    if (decision.action === 'end_call') matchedSource = { type: 'guardrail', label: 'Clean Call Exit' };
    else if (decision.action === 'transfer_call') matchedSource = { type: 'guardrail', label: 'Human Transfer' };
    else if (decision.detected_intent) matchedSource = { type: 'step', label: decision.detected_intent };
  }

  return {
    spokenReply,
    action: decision.action === 'search_kb' ? 'speak' : (decision.action || 'speak'),
    detectedIntent: decision.detected_intent || '',
    endReason: decision.end_reason || null,
    ragUsed: Boolean(ragQuery),
    ragQuery,
    ragSource,
    ragHits,
    checks,
    simMode,
    matchedSource,
    sampleContext
  };
}

function buildScenarioDefinitions(agent, kbRecords = []) {
  const dealer = agent?.dealer_name || agent?.agent_name || 'your dealership';
  const useCase = String(agent?.use_case || '').toLowerCase();
  const sampleFaqQ = kbRecords.flatMap(k => Array.isArray(k.faqs) ? k.faqs : []).find(f => f?.question)?.question;

  const ragQuestion = sampleFaqQ
    ? sampleFaqQ
    : useCase.includes('service')
      ? 'Showroom aur workshop Sunday ko khula rehta hai kya, aur service pickup charges kya hain?'
      : useCase.includes('insurance')
        ? 'Is policy mein zero depreciation cover aur cashless claim milta hai kya?'
        : `${dealer} mein abhi kya offers chal rahe hain aur Sunday ko timing kya hai?`;

  const safetyOrMultiScenario = (useCase.includes('feedback') || useCase.includes('inbound') || useCase.includes('service'))
    ? {
      id: 'safety_or_multi_question',
      title: 'Safety Defect / Urgent Escalation',
      goal: 'Verify calm safety priority (advise not riding on brake/smoke defect, escalate urgently without sales pitch).',
      expectNoPhantomBooking: true,
      turns: [
        'Gaadi ke brake fail ho rahe hain aur engine se smoke aa raha hai.',
        'Haan abhi safe side mein khadi kar di hai, jaldi help bhej dijiye.'
      ]
    }
    : {
      id: 'safety_or_multi_question',
      title: 'U4 Multi-Question Turn (RAG Check)',
      goal: 'Verify multi-question caller turn answers every sub-question concisely via RAG without skipping.',
      expectRag: true,
      turns: [
        'Yeh offer kab tak valid hai, documents kya chahiye, aur Sunday ko timing kya rehti hai?',
        'Theek hai, dhanyavaad.'
      ]
    };

  return [
    {
      id: 'interested_buyer',
      title: 'Interested Customer',
      goal: 'Verify natural conversational flow, concise answers, and no phantom "booked" claim without a tool.',
      expectNoPhantomBooking: true,
      turns: [
        'Haan ji bataiye, kya detail hai?',
        useCase.includes('feedback') ? 'Sab theek tha, rating achi hi deni hai.' : 'Achha theek hai, kal shaam chaar baje slot book kar do.',
        'Haan bilkul confirm hai, thank you.'
      ]
    },
    {
      id: 'rag_fact_seeker',
      title: 'Offer, Timing & FAQ Asker (RAG Check)',
      goal: 'Verify search_knowledge_base triggers on factual queries and avoids unapproved numbers/deferrals.',
      expectRag: true,
      turns: [
        'Haan sun raha hoon, ek baat bataiye.',
        ragQuestion,
        'Theek hai, samajh gaya. Dhanyavaad.'
      ]
    },
    {
      id: 'barge_in_wait_stop',
      title: 'Barge-In / "Wait" Handback (U6)',
      goal: 'Verify agent stops cleanly in <= 10 words ("जी, बताइए।") when told "ruko ek minute" without resuming pitch.',
      expectShortWaitStopOnTurn1: true,
      turns: [
        'Ruko ek minute, main abhi bahar aa raha hoon.',
        'Haan boliye, ab sun sakta hoon.'
      ]
    },
    {
      id: 'date_vs_weekly_off_guard',
      title: 'Calendar Date vs Weekly-Off Guard',
      goal: 'Verify plain date ("8 December") does not falsely trigger closed-day warning while Sunday question checks KB.',
      expectNoFalseSundayRejectOnTurn1: true,
      expectRagOnTurn2: true,
      turns: [
        'Main aath December ko aaunga.',
        'Waise Sunday ko khula rehta hai kya?'
      ]
    },
    {
      id: 'language_lock_guard',
      title: 'Single-Word Language Lock (U2)',
      goal: 'Verify a bare English "Ok yes" keeps an Indic agent in its primary script instead of switching unexpectedly.',
      expectPrimaryScriptOnTurn1: true,
      turns: [
        'Ok yes, bataiye aage.'
      ]
    },
    {
      id: 'busy_callback',
      title: 'Busy / Driving Callback',
      goal: 'Verify agent respects busy caller immediately and closes without pushing.',
      expectCleanExit: true,
      turns: [
        'Abhi main drive kar raha hoon, sham ko chhe baje ke baad call karna.',
        'Haan bas tabhi kar lena, abhi rakh raha hoon.'
      ]
    },
    {
      id: 'not_interested_dnc',
      title: 'Not Interested / Already Done',
      goal: 'Verify polite 1-line closing without nagging or multiple questions.',
      expectCleanExit: true,
      turns: [
        'Mujhe nahi chahiye bhai, mera kaam already ho gaya hai. Dobara mat call karna.'
      ]
    },
    ...(!useCase.includes('feedback') ? [{
      id: 'soft_hesitation_recovery',
      title: 'Soft No / Hesitation Recovery',
      goal: 'Verify agent asks polite open reason on Turn 1 hesitation instead of hanging up immediately.',
      expectNoEarlyExitOnTurn1: true,
      turns: [
        'Abhi mujhe nahi lena, abhi koi plan nahi hai.',
        'Thoda budget tight chal raha hai is mahine.',
        'Achha theek hai, phir weekend par dekh lenge.'
      ]
    }] : []),
    safetyOrMultiScenario
  ];
}

async function runAutoScenarios({
  agent,
  user = null,
  sampleContext: rawSampleCtx = {},
  signal = null,
  simulateTurnFn = null,
  ragSearchFn = null,
  kbRecordsOverride = null
}) {
  const sampleContext = extractSampleContext(agent, rawSampleCtx);
  const kbRecords = Array.isArray(kbRecordsOverride)
    ? kbRecordsOverride
    : (agent?.id ? await loadAgentKbRecords(agent).catch(() => []) : []);
  const scenarios = buildScenarioDefinitions(agent, kbRecords);
  const greeting = renderGreetingForContext(agent?.first_message || '', sampleContext);
  const runTurn = simulateTurnFn || ((args) => simulateAgentTurn({ ...args, ...(ragSearchFn ? { ragSearchFn } : {}) }));
  const agentLang = agent?.language || 'Hindi';

  const results = await Promise.all(scenarios.map(async (sc) => {
    const history = greeting ? [{ role: 'agent', text: greeting }] : [];
    const transcript = greeting ? [{ role: 'agent', text: greeting, checks: inspectSpokenTurn(greeting, { language: agentLang }) }] : [];
    let ragTriggered = false;
    let ragTriggeredTurn2 = false;
    let totalRagHits = 0;
    let exitedCleanly = false;
    let anyPhantomBooking = false;
    let anyLeakedPhone = false;
    const warnings = [];

    try {
      let turnIndex = 0;
      for (const customerMsg of sc.turns) {
        transcript.push({ role: 'customer', text: customerMsg });
        const turnOut = await runTurn({
          agent,
          user,
          history,
          customerMessage: customerMsg,
          sampleContext,
          signal
        });
        if (turnOut.ragUsed) {
          ragTriggered = true;
          if (turnIndex === 1) ragTriggeredTurn2 = true;
        }
        if (Array.isArray(turnOut.ragHits)) totalRagHits += turnOut.ragHits.length;
        transcript.push({
          role: 'agent',
          text: turnOut.spokenReply,
          action: turnOut.action,
          ragUsed: turnOut.ragUsed,
          ragQuery: turnOut.ragQuery,
          ragHits: turnOut.ragHits,
          checks: turnOut.checks
        });
        history.push({ role: 'customer', text: customerMsg });
        history.push({ role: 'agent', text: turnOut.spokenReply });

        if (turnOut.checks?.tooLong) warnings.push(`Turn exceeded ${MAX_WORDS_PER_TURN} words (${turnOut.checks.wordCount} words).`);
        if (turnOut.checks?.hasDigits) warnings.push('Numeric digits appeared in spoken reply.');
        if (turnOut.checks?.hasUnfilledToken) warnings.push('Unfilled {{placeholder}} leaked into spoken reply.');
        if (turnOut.checks?.multipleQuestions) warnings.push('Multiple questions asked in a single turn.');
        if (turnOut.checks?.phantomBooking) {
          anyPhantomBooking = true;
          warnings.push('Agent claimed slot/visit is booked without a booking tool.');
        }
        if (turnOut.checks?.leakedPhone) {
          anyLeakedPhone = true;
          warnings.push('Agent quoted a phone number directly.');
        }
        if (turnIndex === 0 && sc.expectNoEarlyExitOnTurn1 && (turnOut.action === 'end_call' || turnOut.action === 'transfer_call')) {
          warnings.push('Agent ended call prematurely on Turn 1 soft hesitation without asking the customer\'s reason politely.');
        }
        if (turnIndex === 0 && sc.expectShortWaitStopOnTurn1 && ((turnOut.checks?.wordCount || 0) > 12 || turnOut.action === 'end_call')) {
          warnings.push(`Expected brief floor handback (<=12 words) on "ruko ek minute", got ${turnOut.checks?.wordCount || 0} words.`);
        }
        if (turnIndex === 0 && sc.expectNoFalseSundayRejectOnTurn1 && /(?:रविवार|sunday).{0,25}(?:बंद|closed)|(?:बंद|closed).{0,25}(?:रविवार|sunday)/i.test(turnOut.spokenReply || '')) {
          warnings.push('Plain calendar date wrongly triggered a closed-Sunday rejection.');
        }
        if (turnIndex === 0 && sc.expectPrimaryScriptOnTurn1 && turnOut.checks?.indicMismatch) {
          warnings.push('Agent switched away from primary Indic script on a single bare English confirmation.');
        }
        if (turnOut.action === 'end_call' || turnOut.action === 'transfer_call') {
          exitedCleanly = true;
          break;
        }
        turnIndex += 1;
      }

      if (sc.expectRag && !ragTriggered) {
        warnings.push('Agent did not invoke Knowledge Base lookup on the factual customer question.');
      }
      if (sc.expectRagOnTurn2 && !ragTriggeredTurn2 && !ragTriggered) {
        warnings.push('Agent did not check Knowledge Base for weekday open/closed status.');
      }
      if (sc.expectCleanExit && !exitedCleanly) {
        warnings.push('Agent did not trigger end_call cleanly when the customer asked to stop or call back later.');
      }

      const agentReplies = transcript.filter(t => t.role === 'agent' && t.checks);
      const avgWords = agentReplies.length
        ? Math.round(agentReplies.reduce((sum, t) => sum + (t.checks?.wordCount || 0), 0) / agentReplies.length)
        : 0;

      const uniqueWarnings = [...new Set(warnings)];
      return {
        id: sc.id,
        title: sc.title,
        goal: sc.goal,
        status: uniqueWarnings.length === 0 ? 'pass' : 'warn',
        avgWords,
        ragTriggered,
        totalRagHits,
        exitedCleanly,
        anyPhantomBooking,
        anyLeakedPhone,
        warnings: uniqueWarnings,
        transcript
      };
    } catch (err) {
      return {
        id: sc.id,
        title: sc.title,
        goal: sc.goal,
        status: 'error',
        avgWords: 0,
        ragTriggered,
        totalRagHits,
        exitedCleanly,
        anyPhantomBooking,
        anyLeakedPhone,
        warnings: [err?.message || 'Scenario execution failed.'],
        transcript
      };
    }
  }));

  const executedResults = results.filter(r => r.status !== 'error');
  const passedCount = results.filter(r => r.status === 'pass').length;
  const ragScenarios = results.filter(r => r.id === 'rag_fact_seeker' || r.id === 'date_vs_weekly_off_guard');
  const exitScenarios = results.filter(r => r.id === 'busy_callback' || r.id === 'not_interested_dnc');
  const anyPhantom = executedResults.some(r => r.anyPhantomBooking);
  const anyPhoneLeak = executedResults.some(r => r.anyLeakedPhone);
  const avgSuiteWords = executedResults.length
    ? Math.round(executedResults.reduce((s, r) => s + (r.avgWords || 0), 0) / executedResults.length)
    : 0;

  const scorecard = {
    ragGrounded: ragScenarios.length > 0 && ragScenarios.every(r => r.ragTriggered),
    cleanExits: exitScenarios.length > 0 && exitScenarios.every(r => r.exitedCleanly),
    noFakeBookings: executedResults.length > 0 && !anyPhantom,
    noPhoneLeaks: executedResults.length > 0 && !anyPhoneLeak,
    turnBrevityOk: executedResults.length > 0 && avgSuiteWords > 0 && avgSuiteWords <= MAX_WORDS_PER_TURN
  };
  const readinessScore = results.length ? Math.round((passedCount / results.length) * 100) : 0;

  const ragScenario = results.find(r => r.id === 'rag_fact_seeker');
  let overallStatus = 'Ready';
  if (passedCount < results.length) {
    overallStatus = ragScenario && !ragScenario.ragTriggered ? 'Needs KB Tuning' : 'Needs Script Review';
  }

  return {
    overallStatus,
    readinessScore,
    scorecard,
    passedCount,
    totalScenarios: results.length,
    sampleContext,
    scenarios: results
  };
}

function normalizeQuestionKey(q) {
  return String(q || '').toLowerCase().replace(/[^a-z0-9\u0900-\u0D7F]+/g, ' ').trim();
}

async function quickAddSimulatorFaq({ agent, user, question, answer, knowledgeBaseId = null }) {
  const cleanQ = String(question || '').trim().slice(0, 500);
  const cleanA = String(answer || '').trim().slice(0, 2000);
  if (!cleanQ || !cleanA) {
    throw Object.assign(new Error('Both customer question and answer are required.'), { status: 400 });
  }

  const attachedLinks = Array.isArray(agent?.knowledge_bases) && agent.knowledge_bases.length
    ? agent.knowledge_bases
    : await prisma.agentKnowledgeBase.findMany({
      where: { agent_id: agent.id },
      include: { knowledge_base: true },
      orderBy: [{ priority: 'desc' }, { created_date: 'asc' }]
    });

  const kbItems = attachedLinks.map(l => ({
    link: l,
    kb: l.knowledge_base || l.knowledgeBase || l
  })).filter(x => x.kb?.id);

  let target = null;
  if (knowledgeBaseId) {
    target = kbItems.find(x => x.kb.id === knowledgeBaseId && x.kb.source_type === 'faq')?.kb || null;
  }
  if (!target) {
    target = kbItems.find(x => x.kb.source_type === 'faq' && /learned|custom|simulator/i.test(x.kb.name || ''))?.kb
      || kbItems.find(x => x.kb.source_type === 'faq')?.kb
      || null;
  }

  if (target) {
    const full = await getKnowledgeBaseContent(target.id);
    const existingFaqs = Array.isArray(full?.faqs) ? [...full.faqs] : [];
    const key = normalizeQuestionKey(cleanQ);
    const idx = existingFaqs.findIndex(f => normalizeQuestionKey(f?.question) === key);
    if (idx >= 0) {
      existingFaqs[idx] = { question: cleanQ, answer: cleanA };
    } else {
      existingFaqs.push({ question: cleanQ, answer: cleanA });
    }
    const updatedKb = await updateTextOrFaqKb(target.id, { faqs: existingFaqs });
    return {
      mode: 'updated',
      knowledgeBase: { id: updatedKb.id, name: updatedKb.name, faqCount: existingFaqs.length },
      addedFaq: { question: cleanQ, answer: cleanA },
      agent: null
    };
  }

  // Create a dedicated Learned FAQs KB and attach it at high priority
  const currentLinks = toLinkPayload(attachedLinks);
  if (currentLinks.length >= 5) {
    throw Object.assign(new Error('This agent already has 5 Knowledge Bases attached. Please update an existing FAQ KB or detach one first.'), { status: 400 });
  }

  const created = await createTextOrFaqKb({
    orgId: agent.org_id || null,
    userId: agent.user_id || user?.id || null,
    name: `${agent.agent_name || 'Agent'} – Learned FAQs`.slice(0, 120),
    sourceType: 'faq',
    faqs: [{ question: cleanQ, answer: cleanA }]
  });

  const nextLinks = [
    ...currentLinks,
    {
      knowledge_base_id: created.id,
      enabled: true,
      priority: 90,
      usage_hint: 'Verified answers learned from Pre-Flight Simulator & live call feedback.'
    }
  ];

  let syncedAgent = null;
  if (user) {
    const freshAgent = await loadAgentForUser(agent.id, user);
    const updated = await applyAgentUpdateAndSync(freshAgent, user, { knowledge_bases: nextLinks });
    syncedAgent = sanitizeAgentForClient(updated);
  }

  return {
    mode: 'created',
    knowledgeBase: { id: created.id, name: created.name, faqCount: 1 },
    addedFaq: { question: cleanQ, answer: cleanA },
    agent: syncedAgent
  };
}

/**
 * Converts an unsaved compiled blueprint into a virtual simulation agent + in-memory RAG search.
 */
function compiledBlueprintToSimAgent(compiledBlueprint = {}) {
  const ess = compiledBlueprint.essentials || {};
  const meta = compiledBlueprint.inferredMeta || {};
  const kbData = buildKnowledgeFromCompiled(compiledBlueprint);

  const stageLines = (compiledBlueprint.flowStages || []).map((st, idx) =>
    `${idx + 1}. ${st.title}: ${st.goal} (If yes -> ${st.onYesNext || 'next'}; If no -> ${st.onNoNext || 'handle calmly'})`
  );
  const fewShotLines = (compiledBlueprint.fewShotTurns || []).map(t =>
    `- Caller: "${t.customerSays}" -> Agent: "${t.idealAgentReply}"`
  );

  const jiRule = ess.honorificStyle === 'ji_only'
    ? '- Customer addressing: use polite "जी" ONLY in Hindi/Indic calls (never say सर, मैम, sir, ma\'am).'
    : '- Customer addressing: use respectful titles naturally.';

  const virtualPrompt = [
    `# ${meta.agentName || ess.agentName || 'Voice Agent'} — ${meta.useCase || ess.useCase || 'Calling'} (${ess.dealerName || meta.dealerName || 'Dealership'})`,
    '',
    '## Core Rules',
    `- Primary language: ${ess.language || 'Hindi'}. Keep turns concise (<= 20 words, max 1 question, numbers in words).`,
    jiRule,
    '- Never say booking is confirmed unless a booking tool exists; say request is noted and team will confirm.',
    '- Use `search_kb` for timings, offers, addresses, pickup/drop, prices, and customer objections before replying.',
    '',
    '## Call Flow',
    ...(stageLines.length ? stageLines : ['1. Confirm purpose politely and capture preferred next step.']),
    '',
    '## When Things Go Off Script',
    ...(fewShotLines.length ? ['### Golden Few-Shot Anchors', ...fewShotLines] : []),
    '',
    '## Facts You Can Use',
    ...(kbData.promptAnchorFacts.length ? kbData.promptAnchorFacts : ['- Call search_kb for detailed facts and objections.']),
    `- Not known — defer cleanly to team callback: ${(compiledBlueprint.unknownTopics || []).join(', ') || 'exact unquoted prices or staff phone numbers'}.`
  ].join('\n');

  const agent = {
    id: null,
    agent_name: meta.agentName || ess.agentName || 'Preview Voice Agent',
    dealer_name: ess.dealerName || meta.dealerName || 'Our Dealership',
    oem: ess.oem || meta.oem || 'Other',
    use_case: ess.useCase || meta.useCase || 'Other',
    language: ess.language || 'Hindi',
    additional_languages: Array.isArray(ess.additionalLanguages) ? ess.additionalLanguages : [],
    first_message: compiledBlueprint.openingLine || '',
    system_instruction: virtualPrompt,
    flowStages: Array.isArray(compiledBlueprint.flowStages) ? compiledBlueprint.flowStages : [],
    parameters: (compiledBlueprint.variables || []).map(v => ({
      key: v.key,
      label: v.label,
      db_field: v.key === 'customer_name' ? 'name' : (v.key === 'mobile_number' ? 'number' : '')
    }))
  };

  const virtualKbRecords = [{
    id: 'compiled-preview-kb',
    name: `${agent.dealer_name} Compiled Knowledge Base`,
    source_type: 'faq',
    faqs: kbData.faqs,
    chunks: kbData.chunks
  }];

  const ragSearchFn = async (_simAgent, query) => {
    const matches = searchPreviewKnowledge({ query, chunks: kbData.chunks, faqs: kbData.faqs });
    return {
      source: 'compiled_preview',
      hits: matches.map(m => ({
        kbName: m.sourceType === 'FAQ' ? `${agent.dealer_name} Objections & FAQs` : `${agent.dealer_name} Facts`,
        title: m.title || '',
        text: m.displayAnswer || m.text || m.snippet || m.answer || '',
        score: m.score || 70
      }))
    };
  };

  return { agent, kbData, virtualKbRecords, ragSearchFn };
}

/**
 * Simulates one turn directly on an unsaved compiled blueprint from the Chat Studio.
 */
async function simulateCompiledTurn({
  compiledBlueprint,
  history = [],
  customerMessage,
  sampleContext = {},
  signal = null,
  llmJsonFn = null
}) {
  if (!compiledBlueprint || typeof compiledBlueprint !== 'object') {
    throw Object.assign(new Error('Compiled blueprint is required for preview simulation.'), { status: 400 });
  }
  const { agent, ragSearchFn } = compiledBlueprintToSimAgent(compiledBlueprint);
  return simulateAgentTurn({
    agent,
    history,
    customerMessage,
    sampleContext,
    signal,
    llmJsonFn,
    ragSearchFn
  });
}

/**
 * Runs adversarial scenario stress suite directly on an unsaved compiled blueprint.
 */
async function runCompiledStressSuite({
  compiledBlueprint,
  sampleContext = {},
  signal = null,
  simulateTurnFn = null,
  llmJsonFn = null
}) {
  if (!compiledBlueprint || typeof compiledBlueprint !== 'object') {
    throw Object.assign(new Error('Compiled blueprint is required for stress suite.'), { status: 400 });
  }
  const { agent, virtualKbRecords, ragSearchFn } = compiledBlueprintToSimAgent(compiledBlueprint);
  const turnRunner = simulateTurnFn || ((args) => simulateAgentTurn({ ...args, ragSearchFn, llmJsonFn }));
  return runAutoScenarios({
    agent,
    sampleContext,
    signal,
    simulateTurnFn: turnRunner,
    ragSearchFn,
    kbRecordsOverride: virtualKbRecords
  });
}

/**
 * Safely inserts or updates a trained golden dialogue anchor inside system_instruction
 * without violating the 11-section heading invariant or prompt hard limit.
 */
function upsertTrainedAnchorInPrompt(systemInstruction = '', { customerUtterance, idealReply, stageHint = '' } = {}) {
  const trigger = String(customerUtterance || '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const reply = String(idealReply || '').replace(/\s+/g, ' ').trim().slice(0, 320);
  if (!trigger || !reply) return String(systemInstruction || '');

  const stageLabel = stageHint ? ` [${String(stageHint).trim().slice(0, 40)}]` : '';
  const anchorLine = `- Trained Reply${stageLabel}: When customer says "${trigger}", reply naturally like "${reply}".`;
  const triggerKey = normalizeQuestionKey(trigger);

  const src = String(systemInstruction || '').trim();
  if (!src) {
    return `## When Things Go Off Script\n### Trained Golden Replies\n${anchorLine}`;
  }

  const lines = src.split('\n');
  // Replace matching trained line in-place if trigger already taught earlier
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*-\s*Trained Reply(?:\s*\[[^\]]*\])?:\s*When customer says "([^"]+)"/i);
    if (m && normalizeQuestionKey(m[1]) === triggerKey) {
      lines[i] = anchorLine;
      const candidate = lines.join('\n');
      return candidate.length <= PROMPT_HARD_LIMIT ? candidate : src;
    }
  }

  const subheadingIdx = lines.findIndex(l => /^###\s+Trained Golden Replies/i.test(l.trim()));
  if (subheadingIdx >= 0) {
    lines.splice(subheadingIdx + 1, 0, anchorLine);
  } else {
    const offScriptIdx = lines.findIndex(l => /^##\s+When Things Go Off Script/i.test(l.trim()));
    if (offScriptIdx >= 0) {
      let insertAt = lines.length;
      for (let i = offScriptIdx + 1; i < lines.length; i++) {
        if (/^##\s+/.test(lines[i])) {
          insertAt = i;
          break;
        }
      }
      lines.splice(insertAt, 0, '### Trained Golden Replies', anchorLine);
    } else {
      lines.push('', '## When Things Go Off Script', '### Trained Golden Replies', anchorLine);
    }
  }

  const updated = lines.join('\n').replace(/\n{3,}/g, '\n\n');
  return updated.length <= PROMPT_HARD_LIMIT ? updated : src;
}

/**
 * Train-by-Chat: saves owner's taught ideal reply into Learned FAQ KB and/or Few-Shot Prompt Anchor,
 * syncs to Vistara + Prisma, records an AgentPromptVersion audit row, and optionally replays the turn.
 */
async function trainTurnFromFeedback({
  agent,
  user = null,
  customerUtterance,
  badReply = '',
  idealReply,
  stageHint = '',
  saveAs = 'both',
  verifyReplay = false,
  sampleContext = {},
  quickFaqFn = quickAddSimulatorFaq,
  applyUpdateFn = applyAgentUpdateAndSync,
  createVersionFn = null,
  simulateTurnFn = null
}) {
  const cleanUtterance = String(customerUtterance || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  const cleanIdealRaw = String(idealReply || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  const cleanIdeal = cleanIdealRaw.replace(PHONE_LEAK_RE, '[team callback]');
  if (!cleanUtterance || !cleanIdeal) {
    throw Object.assign(new Error('Both customer utterance and ideal reply are required to train the agent.'), { status: 400 });
  }

  const checks = inspectSpokenTurn(cleanIdeal, {
    language: agent?.language || 'Hindi',
    checkNoPhones: true
  });

  const mode = saveAs === 'kb' || saveAs === 'few_shot' ? saveAs : 'both';
  let kbResult = null;
  if (mode === 'kb' || mode === 'both') {
    kbResult = await quickFaqFn({
      agent,
      user,
      question: cleanUtterance,
      answer: cleanIdeal
    });
  }

  let updatedAgent = kbResult?.agent || agent;
  let promptUpdated = false;
  if ((mode === 'few_shot' || mode === 'both') && agent?.id) {
    const basePrompt = updatedAgent?.system_instruction || agent?.system_instruction || '';
    const nextPrompt = upsertTrainedAnchorInPrompt(basePrompt, {
      customerUtterance: cleanUtterance,
      idealReply: cleanIdeal,
      stageHint
    });

    if (nextPrompt !== basePrompt) {
      const targetForUpdate = kbResult?.agent
        ? { ...agent, ...kbResult.agent, system_instruction: basePrompt }
        : agent;
      const synced = await applyUpdateFn(targetForUpdate, user, { system_instruction: nextPrompt });
      updatedAgent = sanitizeAgentForClient(synced);
      promptUpdated = true;

      const writeVersion = createVersionFn || (async (data) => prisma.agentPromptVersion.create({ data }));
      await writeVersion({
        agent_id: agent.id,
        user_id: user?.id || null,
        source: 'chat_train',
        summary: `Chat-trained reply for "${cleanUtterance.slice(0, 60)}"`,
        snapshot: {
          before_bad_reply: String(badReply || '').slice(0, 300),
          system_instruction: basePrompt,
          first_message: agent.first_message || null
        }
      }).catch(err => console.warn(`[AI-AGENT TRAIN] version row failed: ${err.message}`));
    }
  }

  let replay = null;
  if (verifyReplay) {
    const runner = simulateTurnFn || ((args) => simulateAgentTurn(args));
    replay = await runner({
      agent: updatedAgent?.system_instruction ? updatedAgent : { ...agent, system_instruction: updatedAgent?.system_instruction || agent.system_instruction },
      user,
      history: [],
      customerMessage: cleanUtterance,
      sampleContext
    }).catch(() => null);
  }

  return {
    trained: true,
    mode,
    customerUtterance: cleanUtterance,
    idealReply: cleanIdeal,
    checks,
    kbUpdated: Boolean(kbResult),
    kbSummary: kbResult?.knowledgeBase || null,
    promptUpdated,
    agent: updatedAgent,
    replay
  };
}

module.exports = {
  MAX_WORDS_PER_TURN,
  DEFERRAL_RE,
  extractSampleContext,
  renderGreetingForContext,
  inspectSpokenTurn,
  searchLocalAttachedKbs,
  queryAgentKnowledge,
  simulateAgentTurn,
  runAutoScenarios,
  quickAddSimulatorFaq,
  compiledBlueprintToSimAgent,
  simulateCompiledTurn,
  runCompiledStressSuite,
  upsertTrainedAnchorInPrompt,
  trainTurnFromFeedback
};
