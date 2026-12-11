// Core AI agent builder (no simulation loop): turns intake answers into a brief,
// plans deliverables & campaign parameters, generates prompt + greeting via voice-agent-builder,
// resolves any [TO FILL] gaps, provisions on Vistara /api/v1/agents, saves CallAgent in Prisma,
// records an initial AgentPromptVersion, and ends the AiSession.
const prisma = require('../../config/prisma');
const vistaraService = require('../ai.service');
const { generateJson, getFastModels, createUsageTracker } = require('./llm');
const { generateAgentPrompt } = require('../agent-prompt-generator.service');
const { getKnowledgeBaseSummariesForPrompt } = require('./knowledge-helpers');
const { endSession } = require('./sessions.service');
const { checkAgentText, PROMPT_HARD_LIMIT } = require('./prompt-validators');
const { confirmedAnswer, ownerFactReference } = require('./brief-facts');
const {
  ensureSystemDeliverables,
  formatDeliverablesForProvider,
  extractGoalFromDeliverables,
  syncAgentKnowledgeBasesLocal,
  toProviderKnowledgePayload,
  validatePhone
} = require('./agent-helpers');
const {
  UNIVERSAL_QUESTIONS,
  answerToText,
  selectedJobs,
  jobOptionsFor,
  getJob,
  directionOf
} = require('../../config/agentBuilderQuestions');

const DEFAULT_CALL_DURATION_MINUTES = 5;
const qById = Object.fromEntries(UNIVERSAL_QUESTIONS.map(q => [q.id, q]));

const PACE_TEXT = {
  quick: 'quick service call: 60–90 seconds; confirm the details, book or remind, and close',
  consultative: 'consultative sale: 2–5 minutes; open with permission, then give the reason and the relevant benefits together in one natural explanation turn ending with one clear interest question that names the product or next step — ask that interest question only once. If they are interested, bridge to the demo or test drive by saying why trying it beats hearing about it, and ask whether they would like to try it; do not ask which day in that bridge turn. Then ask only discovery questions that change the recommendation or the next step, one at a time, each acknowledged briefly. Ask for the day only after they agree, then the time only if not given, and close by reading back what they chose and saying the team will confirm. Later turns stay short and responsive (1–3 sentences, about 15–45 words). The first explanation turn may run longer (up to about 80 words).',
  caller_led: 'caller-led: 90 seconds to 3 minutes; follow the customer, answer what they ask, do not rush'
};
const SALES_JOB_IDS = new Set(['sales_followup', 'demo_booking', 'inbound_sales']);

const text = (answers, id) => answerToText(qById[id], answers?.[id], answers);
const value = (answers, id) => {
  const v = answers?.[id];
  return typeof v === 'object' && v && !Array.isArray(v) ? (v.value === '__other__' ? v.other : v.value) : v;
};
const values = (answers, id) => {
  const v = answers?.[id];
  if (Array.isArray(v)) return v;
  if (v && Array.isArray(v.values)) return v.values;
  return [];
};

const CALL_PURPOSE_COLUMN = 'Call Purpose';

function maxMinutesFor(jobIds) {
  const mins = (jobIds || []).map(id => getJob(id)?.maxMinutes).filter(Boolean);
  return mins.length ? Math.max(...mins) : DEFAULT_CALL_DURATION_MINUTES;
}

function parseDataColumns(raw) {
  const columns = [];
  const notes = [];
  String(raw || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 30).forEach(line => {
    const m = line.match(/^(.+?)\s*(?:—|–|-{1,2}|:)\s+(.+)$/);
    const label = (m ? m[1] : line).replace(/^[-*•\d.)\s]+/, '').replace(/[{}]/g, '').trim().slice(0, 60);
    if (!label) return;
    columns.push(label);
    if (m) notes.push(`${label}: ${m[2].trim()}`);
  });
  return { columns: [...new Set(columns)], notes: notes.join('; ') };
}

function buildParametersFromColumns(columns = []) {
  const params = [
    { id: 'param_customer_name', label: 'Customer Name', key: 'customer_name', required: true, db_field: 'name' },
    { id: 'param_mobile_number', label: 'Mobile Number', key: 'mobile_number', required: true, db_field: 'number' }
  ];
  const seenKeys = new Set(['customer_name', 'mobile_number']);
  for (let i = 0; i < columns.length; i++) {
    const label = String(columns[i] || '').trim();
    if (!label) continue;
    const key = label.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').replace(/_+/g, '_');
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    params.push({
      id: `param_${key}_${i}`,
      label,
      key,
      required: false,
      db_field: ''
    });
  }
  return params;
}

function buildBriefFromAnswers(answers = {}, followUps = [], knowledgeBases = []) {
  const direction = directionOf(answers) || 'outbound';
  const { ids: jobIds, other: otherJob } = selectedJobs(answers);
  const jobLabelById = Object.fromEntries(jobOptionsFor(answers).map(o => [o.value, o.label]));
  const jobs = [...jobIds.map(id => ({ id, label: jobLabelById[id] || getJob(id)?.label || id })), ...(otherJob ? [{ id: 'other', label: otherJob }] : [])];
  const paceChoice = value(answers, 'pace');
  const consultative = paceChoice === 'consultative'
    || (!paceChoice && direction === 'outbound' && jobIds.some(id => SALES_JOB_IDS.has(id)));

  const parsed = direction === 'inbound' ? { columns: [], notes: '' } : parseDataColumns(answers.data_columns);
  const columns = [...parsed.columns];
  let notes = parsed.notes;
  let callPurpose = null;
  if (direction === 'outbound' && jobs.length > 1) {
    callPurpose = { column: CALL_PURPOSE_COLUMN, values: jobs.map(j => j.id) };
    if (!columns.some(c => c.toLowerCase() === CALL_PURPOSE_COLUMN.toLowerCase())) columns.push(CALL_PURPOSE_COLUMN);
    const purposeNote = `${CALL_PURPOSE_COLUMN}: which job this call is for, one of ${jobs.map(j => `"${j.id}" (${j.label})`).join(', ')}`;
    notes = notes ? `${notes}; ${purposeNote}` : purposeNote;
  }
  const handoff = value(answers, 'handoff');
  const transfers = [];
  if (handoff === 'transfer' && answers.handoff_phone && validatePhone(String(answers.handoff_phone))) {
    transfers.push({
      label: String(answers.handoff_department || 'Team').trim().slice(0, 64) || 'Team',
      phone: String(answers.handoff_phone).trim(),
      when: 'the customer asks for a person or a question needs a human'
    });
  }
  return {
    company: text(answers, 'business_name'),
    businessDescription: text(answers, 'business_description'),
    industry: text(answers, 'industry'),
    useCase: jobs.map(j => j.label).join('; '),
    jobs,
    jobIds,
    demoBooking: jobIds.includes('demo_booking'),
    callPurpose,
    callDirection: direction,
    callReason: text(answers, 'call_reason'),
    successOutcomes: text(answers, 'success_outcomes').split('; ').filter(Boolean),
    pace: PACE_TEXT[paceChoice] || '',
    consultative,
    salesValue: text(answers, 'sales_value'),
    discoveryFocus: text(answers, 'discovery_focus'),
    meetingMode: value(answers, 'meeting_mode') || '',
    language: value(answers, 'language') || 'Hindi',
    additionalLanguages: values(answers, 'additional_languages').filter(l => l !== value(answers, 'language')),
    voiceGender: value(answers, 'voice_gender') || 'female',
    personaName: text(answers, 'agent_name'),
    tone: text(answers, 'tone'),
    dataColumns: columns,
    dataNotes: notes,
    facts: text(answers, 'facts'),
    offers: text(answers, 'offers'),
    neverDo: text(answers, 'never_do').split('; ').filter(Boolean),
    handoff: handoff === 'transfer'
      ? (transfers.length ? `Transfer to "${transfers[0].label}" when the customer asks for a person.` : 'Transfer was requested but no valid number was given: the team will call back.')
      : 'Say a team member will call them back.',
    transfers,
    actions: [],
    knowledgeBases: Array.isArray(knowledgeBases) ? knowledgeBases : [],
    followUps: (followUps || []).map(f => ({ id: f.id, label: f.label, answer: f.answer }))
  };
}

const optionKey = (option) => option.toLowerCase().replace(/[-‐‑–—]+/g, ' ').replace(/\s+/g, ' ').trim();

function cleanDeliverableOptions(raw) {
  const seen = new Set();
  return String(raw || '')
    .split(/\s*[,|;\n]\s*|\s+\/\s+/)
    .map(o => o.replace(/\s+/g, ' ').trim())
    .filter(o => o && o.length <= 40)
    .filter(o => {
      const counts = {};
      return !o.toLowerCase().split(' ').some(w => (counts[w] = (counts[w] || 0) + 1) > 3);
    })
    .filter(o => !seen.has(optionKey(o)) && seen.add(optionKey(o)))
    .slice(0, 8)
    .join(', ');
}

const SUCCESS_OPTION = /^(yes|success|successful|resolved|done|handled|booked|confirmed|interested|captured|completed)$/i;

function cleanDeliverables(list) {
  const out = (Array.isArray(list) ? list : []).slice(0, 8).map((d, i) => {
    let question = String(d?.question || '').replace(/\s+/g, ' ').trim();
    let rawOptions = d?.options;
    let type = d?.type;
    const tail = question.match(/\s*\(([^()]{3,300})\)\s*$/);
    if (tail) {
      const inner = tail[1].trim();
      const items = inner.split(',').map(s => s.trim()).filter(Boolean);
      const given = String(rawOptions || '').split(',').map(s => s.trim()).filter(Boolean);
      const sameAsGiven = given.length >= 2 && items.length === given.length && items.every((o, k) => o.toLowerCase() === given[k].toLowerCase());
      const looksLikeOptions = items.length >= 2 && items.length <= 8 && items.every(o => o.length <= 60 && !/\?$/.test(o));
      if (sameAsGiven || (looksLikeOptions && items.length >= 3 && (!given.length || type === 'fixed'))) {
        question = question.slice(0, question.length - tail[0].length).trim();
        if (!sameAsGiven) { rawOptions = inner; type = 'fixed'; }
      }
    }
    const options = type === 'fixed' ? cleanDeliverableOptions(rawOptions) : '';
    const finalType = type === 'fixed' && options.split(',').filter(Boolean).length >= 2 ? 'fixed' : 'short';
    return {
      id: Date.now() + i,
      question: question.slice(0, 200),
      type: finalType,
      options: finalType === 'fixed' ? options : '',
      description: String(d?.description || '').trim().slice(0, 500),
      isGoal: Boolean(d?.is_goal ?? d?.isGoal),
      goalValue: String(d?.goal_value ?? d?.goalValue ?? '').trim().slice(0, 100)
    };
  }).filter(d => d.question);

  let seenGoal = false;
  for (const d of out) {
    if (!d.isGoal) { d.goalValue = ''; continue; }
    if (seenGoal) { d.isGoal = false; d.goalValue = ''; continue; }
    seenGoal = true;
    if (d.type === 'fixed') {
      const opts = d.options.split(',').map(o => o.trim()).filter(Boolean);
      d.goalValue = opts.find(o => optionKey(o) === optionKey(d.goalValue)) || opts.find(o => SUCCESS_OPTION.test(o)) || opts[0] || '';
    }
  }
  return out;
}

const wordsOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w && !['the', 'of', 'what', 'is', 'customer', 's', 'which', 'their', 'his', 'her'].includes(w));

function ensureOutcomeOptions(list) {
  const outcome = (list || []).find(d => /outcome|result/i.test(d.question));
  if (!outcome || outcome.type !== 'fixed' || !outcome.options) return list;
  const opts = outcome.options.split(',').map(s => s.trim()).filter(Boolean);
  if (!opts.some(o => /\b(?:do not call|don'?t call|stop calling)\b/.test(optionKey(o)))) opts.push('Do not call');
  if (!opts.some(o => /complaint/i.test(o))) opts.push('Complaint');
  outcome.options = opts.slice(0, 10).join(', ');
  return list;
}

function dropKnownColumnQuestions(list, columns = []) {
  const cols = (columns || []).map(c => ({ raw: String(c).toLowerCase(), words: wordsOf(c) }));
  return (list || []).filter(d => {
    if (d.isGoal || d.type === 'fixed') return true;
    const q = String(d.question || '').toLowerCase();
    if (/correct|new|chang|updat|differ|wrong/.test(q)) return true;
    const qw = wordsOf(q);
    return !cols.some(c => (c.words.length ? c.words.every(w => qw.includes(w)) : q.includes(c.raw)) && qw.length <= Math.max(c.words.length, 1) + 3);
  });
}

function cleanPlannedDeliverables(brief, list) {
  let deliverables = cleanDeliverables(list);
  if (brief.callDirection === 'inbound') {
    deliverables = deliverables.flatMap(d => {
      if (d.isGoal || d.type !== 'short') return [d];
      if (/^(?:caller|customer)(?:'s)? name and (?:phone|mobile)(?: number)?\??$/i.test(d.question)) {
        return [{ ...d, question: 'Caller name' }];
      }
      return /^(?:(?:caller|customer)(?:'s)? )?(?:phone|mobile)(?: number)?\??$|^caller id\??$/i.test(d.question) ? [] : [d];
    });
  }
  return ensureOutcomeOptions(dropKnownColumnQuestions(deliverables, brief.dataColumns));
}

function alignDemoGoal(deliverables, brief) {
  if (!brief?.demoBooking || !Array.isArray(deliverables) || !deliverables.length) return deliverables;
  const out = deliverables.map(d => ({ ...d }));
  const goal = out.find(d => d.isGoal);
  if (goal && goal.type === 'fixed') {
    let options = String(goal.options || '').split(',').map(s => s.trim()).filter(Boolean);
    options = options.flatMap(o => (/busy/i.test(o) && /callback/i.test(o) ? ['Callback time noted', 'Busy - call later'] : [o]));
    const demo = options.find(o => /demo|meeting|visit/i.test(o)) || 'Demo day and time noted';
    if (!options.includes(demo)) options.unshift(demo);
    goal.options = options.slice(0, 8).join(', ');
    goal.goalValue = demo;
  }
  if (!out.some(d => /demo|meeting/i.test(d.question || ''))) {
    out.push({
      id: Date.now(), question: 'Demo day and time noted', type: 'short', options: '',
      description: 'Day and time the customer agreed for the demo', isGoal: false, goalValue: ''
    });
  }
  return out;
}

const PLAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    agent_record_name: { type: 'STRING' },
    deliverables: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          type: { type: 'STRING', enum: ['short', 'fixed'] },
          options: { type: 'STRING' },
          description: { type: 'STRING' },
          is_goal: { type: 'BOOLEAN' },
          goal_value: { type: 'STRING' }
        },
        required: ['question', 'type']
      }
    }
  },
  required: ['agent_record_name', 'deliverables']
};

async function planAgent(brief, { signal, usage }) {
  try {
    const { data } = await generateJson({
      system: `You plan post-call data capture for AI phone agents. Deliverables are short questions an analyst answers from the call transcript after the call (the live agent also sees them). Rules: 2–6 deliverables; each question under 80 characters; "fixed" type needs 2–8 comma-separated options; "short" is free text. Mark exactly one deliverable as the goal (is_goal true) with goal_value set to the option that means success. Include an outcome deliverable with options covering success, not interested, busy/callback, wrong number, already done, do-not-call and complaint (for inbound calls: need handled, transferred, callback needed, complaint noted, do-not-call, other). agent_record_name: under 60 characters, e.g. "Kadam Bajaj — Service Reminder".
Capture what the call produces, not what is already known. Options are separated by commas, so one option never contains a comma or a slash ("Busy - call later", not "Busy/callback"). For a demo or meeting booking (demoBooking true), the goal option is the demo day and time noted.`,
      user: JSON.stringify({
        company: brief.company,
        callDirection: brief.callDirection,
        jobs: brief.jobs,
        successOutcomes: brief.successOutcomes,
        callReason: brief.callReason,
        dataColumns: brief.dataColumns,
        hasTransfer: (brief.transfers || []).length > 0,
        hasKnowledgeBase: (brief.knowledgeBases || []).length > 0,
        demoBooking: Boolean(brief.demoBooking),
        followUps: brief.followUps
      }),
      schema: PLAN_SCHEMA,
      models: getFastModels(),
      temperature: 0.2,
      maxOutputTokens: 2048,
      thinkingBudget: 256,
      timeoutMs: 90000,
      signal,
      usage,
      label: 'plan'
    });
    const deliverables = alignDemoGoal(cleanPlannedDeliverables(brief, data?.deliverables), brief);
    return { recordName: String(data?.agent_record_name || '').trim().slice(0, 90), deliverables };
  } catch (err) {
    console.warn(`[AI-AGENT BUILD] plan fallback: ${err.message}`);
    return {
      recordName: '',
      deliverables: ensureOutcomeOptions([{
        id: Date.now(), question: 'Call outcome', type: 'fixed',
        options: 'Success, Not interested, Callback requested, Wrong number, Already done',
        description: 'Overall result of the call', isGoal: true, goalValue: 'Success'
      }])
    };
  }
}

const defaultVoice = (gender) => (String(gender).toLowerCase() === 'male' ? 'rohan' : 'meera');

function transferRouteWarnings(brief) {
  const out = [];
  const labelWords = (brief.transfers || []).map(t => String(t.label || t.name || '').toLowerCase().split(/\s+/).filter(Boolean));
  for (const f of brief.followUps || []) {
    const label = String([f.label, f.question, f.id].filter(Boolean).join(' ')).toLowerCase();
    if (!/transfer|routing|department|connect|reception|hand.?off/.test(label)) continue;
    const answer = Array.isArray(f.answer) ? f.answer.join('; ') : String(f.answer || '');
    if (!answer.trim()) continue;
    const segs = answer.split(answer.includes(';') ? ';' : ',').map(s => s.trim()).filter(Boolean);
    const looksLikeTeam = (seg) => /team|manager|head|desk|department|office|line|support|dispatch|accounts|billing|sales|reception|service/i.test(seg)
      && !/\b(take|say|tell|call|ask|give|note|close|offer|details)\b/i.test(seg);
    const missing = segs.filter(seg => looksLikeTeam(seg)).filter(seg => {
      const sw = seg.toLowerCase().split(/\s+/).filter(Boolean);
      return !labelWords.some(lw => lw.length && lw.every(w => sw.includes(w)));
    });
    if (missing.length) out.push(`You said callers can be transferred to "${missing.join('", "')}", but no number is saved for ${missing.length > 1 ? 'them' : 'it'} — configure it on Vistara if needed.`);
  }
  return out;
}

const cleanTopic = (s) => String(s || '').replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);

function toFillQuestions(systemInstruction) {
  const out = [];
  const seen = new Set();
  const re = /\[TO FILL\s*[—–-]?\s*([^\]]+)\]/gi;
  let m;
  while ((m = re.exec(String(systemInstruction || '')))) {
    const topic = cleanTopic(m[1]);
    if (!topic || seen.has(topic.toLowerCase())) continue;
    seen.add(topic.toLowerCase());
    out.push({ id: `fill-${out.length + 1}`, topic, question: `The agent needs this detail: ${topic}. What should it say?`, customerQuestion: '', agentSaid: '' });
  }
  return out;
}

function mergeQuestions(gaps = [], fills = [], cap = 3) {
  const out = [];
  const seen = new Set();
  for (const q of [...gaps, ...fills]) {
    const topic = cleanTopic(q.topic);
    if (!topic || seen.has(topic.toLowerCase())) continue;
    seen.add(topic.toLowerCase());
    out.push({ ...q, topic });
    if (out.length >= cap) break;
  }
  return out;
}

function replaceToFill(systemInstruction, questions = [], answers = {}, brief = {}) {
  return String(systemInstruction || '').replace(/\[TO FILL\s*[—–-]?\s*([^\]]*)\]/gi, (match, raw) => {
    const topic = cleanTopic(raw);
    const q = questions.find(x => x.topic.toLowerCase() === topic.toLowerCase());
    const answer = q ? String(answers[q.id] || '').trim() : '';
    return answer || confirmedAnswer(topic, brief) || (topic ? `the team will confirm any unverified detail about ${topic}` : 'the team will confirm');
  });
}

function addSkippedRules(systemInstruction, questions = [], answers = {}) {
  const skipped = questions.filter(q => !String(answers[q.id] || '').trim()).map(q => q.topic).filter(Boolean);
  if (!skipped.length) return systemInstruction;
  const note = `\n\nUnresolved details: For ${skipped.join('; ')}, use the confirmed facts first. Only defer the specific part that the owner has not supplied and an available knowledge base cannot answer.`;
  return systemInstruction.length + note.length <= PROMPT_HARD_LIMIT ? systemInstruction + note : systemInstruction;
}

function unansweredBuildQuestions(questions, brief) {
  return questions.filter(q => !confirmedAnswer(q.topic, brief));
}

function resolveDraftPlaceholders(prompt, factReference, questions, answers, brief) {
  const draft = factReference ? prompt.slice(0, -factReference.length) : prompt;
  const resolved = replaceToFill(draft, questions, answers, brief);
  if (resolved.length + factReference.length <= PROMPT_HARD_LIMIT) return resolved + factReference;
  return draft.replace(/\[TO FILL[^\]]*\]/gi, marker => marker.length >= 15 ? 'team to confirm' : 'unknown') + factReference;
}

async function resolveUniqueAgentName(baseName, targetOrgId) {
  const trimmed = String(baseName || 'AI Voice Agent').trim().slice(0, 90);
  const exists = async (candidate) => {
    const where = {
      agent_name: { equals: candidate, mode: 'insensitive' },
      is_deleted: false
    };
    if (targetOrgId) where.org_id = targetOrgId;
    return Boolean(await prisma.callAgent.findFirst({ where, select: { id: true } }));
  };
  if (!(await exists(trimmed))) return trimmed;
  for (let i = 2; i <= 20; i++) {
    const candidate = `${trimmed.slice(0, 82)} (${i})`;
    if (!(await exists(candidate))) return candidate;
  }
  return `${trimmed.slice(0, 75)}-${Date.now().toString().slice(-4)}`;
}

async function saveBuiltAgent({
  job,
  brief,
  plan,
  systemInstruction,
  greeting,
  usage,
  setStage,
  knowledgeBases = [],
  alpflowMeta = {}
}) {
  await setStage('saving');
  const checks = checkAgentText({
    systemInstruction,
    firstMessage: greeting,
    language: brief.language,
    direction: brief.callDirection,
    allowedVariables: brief.dataColumns,
    additionalLanguages: brief.additionalLanguages,
    consultative: brief.consultative
  });
  if (!checks.ok) {
    const err = new Error(`Final agent did not pass checks: ${checks.errors.map(issue => issue.code).join(', ')}`);
    err.publicMessage = 'The final agent could not pass validation. Please try building the agent again.';
    throw err;
  }
  const toFill = (systemInstruction.match(/\[TO FILL[^\]]*\]/gi) || []).map(s => s.replace(/^\[TO FILL\s*[—–-]?\s*/i, '').replace(/\]$/, '').trim());

  let targetOrgId = alpflowMeta.org_id || null;
  const mappedUserId = alpflowMeta.user_id ? String(alpflowMeta.user_id).trim() : null;
  if (!targetOrgId && mappedUserId) {
    const mappedUser = await prisma.user.findUnique({ where: { id: mappedUserId }, select: { org_id: true } });
    if (mappedUser?.org_id) targetOrgId = mappedUser.org_id;
  }
  if (!targetOrgId) {
    const creator = await prisma.user.findUnique({ where: { id: job.user_id }, select: { org_id: true } });
    targetOrgId = creator?.org_id || null;
  }

  const desiredName = String(alpflowMeta.agent_name || '').trim() || plan.recordName || `${brief.company || 'New'} — ${brief.useCase || 'Agent'}`.slice(0, 100);
  const uniqueName = await resolveUniqueAgentName(desiredName, targetOrgId);
  const voice = defaultVoice(brief.voiceGender);
  const maxDuration = maxMinutesFor(brief.jobIds);
  const finalDeliverables = ensureSystemDeliverables(plan.deliverables || []);
  const { goal_key, goal_value } = extractGoalFromDeliverables(finalDeliverables);
  const parameters = buildParametersFromColumns(brief.dataColumns);
  const providerKbPayload = Array.isArray(knowledgeBases) && knowledgeBases.length
    ? toProviderKnowledgePayload(knowledgeBases)
    : undefined;
  const transferDestinations = (brief.transfers || []).map((t, i) => ({
    id: Date.now() + i,
    label: t.label,
    strategy: 'hierarchy',
    ring_timeout: 20,
    numbers: [{ id: Date.now() + 100 + i, label: t.label, phone_number: t.phone }]
  }));

  // Provision on Vistara AI first so we receive its canonical agent UUID
  const vistaraRes = await vistaraService.createAgent({
    name: uniqueName,
    system_instruction: systemInstruction,
    first_message: greeting,
    language: brief.language,
    additional_languages: brief.additionalLanguages || [],
    voice,
    calling_method: 'traditional',
    tts_pace: 1.05,
    max_call_duration: maxDuration,
    deliverables: formatDeliverablesForProvider(finalDeliverables),
    ...(transferDestinations.length ? { transfer_destinations: transferDestinations } : {}),
    ...(providerKbPayload !== undefined ? { knowledge_bases: providerKbPayload } : {}),
    status: 'active',
    webhook_url: vistaraService.getWebhookUrl()
  });

  const targetAgentId = vistaraRes?.agent?.id || vistaraRes?.id || vistaraRes?.data?.id;
  if (!targetAgentId) {
    throw new Error('Voice provider did not return an agent ID.');
  }

  const callingNumberType = alpflowMeta.calling_number_type === 'dedicated' ? 'dedicated' : 'general';
  const callingNumber = callingNumberType === 'dedicated' && alpflowMeta.calling_number
    ? String(alpflowMeta.calling_number).trim()
    : null;

  const agent = await prisma.callAgent.create({
    data: {
      id: targetAgentId,
      org_id: targetOrgId,
      agent_name: uniqueName,
      description: brief.businessDescription ? brief.businessDescription.slice(0, 500) : null,
      parameters,
      goal_key,
      goal_value,
      user_id: mappedUserId || null,
      system_instruction: systemInstruction,
      first_message: greeting,
      language: brief.language,
      additional_languages: brief.additionalLanguages || [],
      voice,
      calling_method: 'traditional',
      calling_number_type: callingNumberType,
      calling_number: callingNumber,
      tts_pace: 1.05,
      max_call_duration: maxDuration,
      deliverables: finalDeliverables,
      oem: String(alpflowMeta.oem || 'Other').trim(),
      use_case: String(alpflowMeta.use_case || 'Other').trim()
    }
  });

  if (Array.isArray(knowledgeBases) && knowledgeBases.length) {
    await syncAgentKnowledgeBasesLocal(agent.id, knowledgeBases);
  }

  await prisma.agentPromptVersion.create({
    data: {
      agent_id: agent.id,
      user_id: job.user_id,
      source: 'ai_build',
      job_id: job.id,
      summary: 'Created with the AI builder',
      snapshot: { system_instruction: null, first_message: null }
    }
  }).catch(err => console.warn(`[AI-AGENT BUILD] version row failed: ${err.message}`));

  if (job.session_id) {
    await prisma.aiSession.update({
      where: { id: job.session_id },
      data: { agent_id: agent.id }
    }).catch(() => {});
    await endSession(job.session_id, null, 'completed');
  }

  return {
    agentId: agent.id,
    usage: usage.toJSON(),
    result: {
      agentId: agent.id,
      agentName: uniqueName,
      status: 'active',
      toFill,
      callPurpose: brief.callPurpose,
      warnings: [
        ...(checks?.warnings || []).map(w => w.message),
        ...transferRouteWarnings(brief)
      ].slice(0, 8),
      chars: systemInstruction.length
    }
  };
}

async function runBuild(job, { signal, setStage }) {
  const usage = createUsageTracker();
  const { answers = {}, followUps = [], knowledgeBases = [], alpflowMeta = {} } = job.input || {};
  const kbSummaries = Array.isArray(knowledgeBases) && knowledgeBases.length
    ? await getKnowledgeBaseSummariesForPrompt(knowledgeBases).catch(() => [])
    : [];
  const brief = buildBriefFromAnswers(answers, followUps, kbSummaries);
  const factReference = ownerFactReference(brief);

  try {
    await setStage('planning');
    const plan = await planAgent(brief, { signal, usage });
    brief.deliverables = plan.deliverables;

    const generated = await generateAgentPrompt(brief, {
      signal,
      usage,
      factReference,
      onStage: (s) => setStage(s)
    });

    const draft = factReference ? generated.systemInstruction.slice(0, -factReference.length) : generated.systemInstruction;
    const fillQuestions = toFillQuestions(draft);
    const questions = unansweredBuildQuestions(mergeQuestions([], fillQuestions, Infinity), brief).slice(0, 3);
    if (questions.length) {
      return {
        needsInput: true,
        usage: usage.toJSON(),
        result: {
          questions,
          partial: {
            plan,
            brief,
            generated: {
              systemInstruction: generated.systemInstruction,
              firstMessage: generated.firstMessage,
              checks: generated.checks,
              model: generated.model
            },
            questions
          }
        }
      };
    }

    const finalPrompt = resolveDraftPlaceholders(generated.systemInstruction, factReference, questions, {}, brief);
    return saveBuiltAgent({
      job,
      brief,
      plan,
      systemInstruction: finalPrompt,
      greeting: generated.firstMessage,
      usage,
      setStage,
      knowledgeBases,
      alpflowMeta
    });
  } catch (err) {
    err.usage = usage.toJSON();
    if (!err.publicMessage) err.publicMessage = 'The AI could not build the agent this time. Please try again in a moment; this does not use up another free build.';
    throw err;
  }
}

async function runBuildResume(job, { signal, setStage }) {
  const usage = createUsageTracker();
  const partial = job.result?.partial;
  if (!partial) return runBuild(job, { signal, setStage });
  const { answers = {}, followUps = [], knowledgeBases = [], alpflowMeta = {} } = job.input || {};
  const simAnswers = job.input?.simulationAnswers || {};
  const questions = Array.isArray(partial.questions) ? partial.questions : [];
  const answered = questions.filter(q => String(simAnswers[q.id] || '').trim());

  try {
    const kbSummaries = Array.isArray(knowledgeBases) && knowledgeBases.length
      ? await getKnowledgeBaseSummariesForPrompt(knowledgeBases).catch(() => [])
      : [];
    const answerFollowUps = answered.map(q => ({ id: q.id, label: q.topic, answer: String(simAnswers[q.id]).slice(0, 3000) }));
    const brief = buildBriefFromAnswers(answers, [...followUps, ...answerFollowUps], kbSummaries);
    const factReference = ownerFactReference(brief, answerFollowUps);
    brief.deliverables = partial.plan?.deliverables || [];

    await setStage('writing');
    const generated = await generateAgentPrompt(brief, { signal, usage, factReference, onStage: setStage });
    const prompt = resolveDraftPlaceholders(generated.systemInstruction, factReference, questions, simAnswers, brief);
    const finalPrompt = addSkippedRules(prompt, unansweredBuildQuestions(questions, brief), simAnswers);

    return saveBuiltAgent({
      job,
      brief,
      plan: partial.plan,
      systemInstruction: finalPrompt,
      greeting: generated.firstMessage,
      usage,
      setStage,
      knowledgeBases,
      alpflowMeta
    });
  } catch (err) {
    err.usage = usage.toJSON();
    if (!err.publicMessage) err.publicMessage = 'The AI could not finish the agent after your answers. Please try again.';
    throw err;
  }
}

module.exports = {
  CALL_PURPOSE_COLUMN,
  maxMinutesFor,
  parseDataColumns,
  buildParametersFromColumns,
  buildBriefFromAnswers,
  cleanDeliverableOptions,
  cleanDeliverables,
  ensureOutcomeOptions,
  dropKnownColumnQuestions,
  cleanPlannedDeliverables,
  alignDemoGoal,
  planAgent,
  transferRouteWarnings,
  toFillQuestions,
  mergeQuestions,
  replaceToFill,
  unansweredBuildQuestions,
  runBuild,
  runBuildResume
};
