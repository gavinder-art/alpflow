// Core AI agent builder (no simulation loop): turns intake answers into a brief,
// plans deliverables & campaign parameters, generates prompt + greeting via voice-agent-builder,
// resolves any [TO FILL] gaps, provisions on Vistara /api/v1/agents, saves CallAgent in Prisma,
// records an initial AgentPromptVersion, and ends the AiSession.
const prisma = require('../../config/prisma');
const vistaraService = require('../ai.service');
const { generateJson, getFastModels, createUsageTracker } = require('./llm');
const { generateAgentPrompt } = require('../agent-prompt-generator.service');
const { getKnowledgeBaseSummariesForPrompt, createTextOrFaqKb } = require('./knowledge-helpers');
const { classifyAndBuildKnowledgePayload, searchPreviewKnowledge } = require('./text-splitter.service');
const { buildKnowledgeFromCompiled, mapCompiledDeliverables } = require('./script-compiler.service');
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

function buildParametersFromColumns(columns = [], variables = []) {
  const params = [
    { id: 'param_customer_name', label: 'Customer Name', key: 'customer_name', required: true, db_field: 'name' },
    { id: 'param_mobile_number', label: 'Mobile Number', key: 'mobile_number', required: true, db_field: 'number' }
  ];
  const varByLabel = new Map((variables || []).filter(v => v?.label && v?.key).map(v => [String(v.label).trim().toLowerCase(), v]));
  const seenKeys = new Set(['customer_name', 'mobile_number']);
  for (let i = 0; i < columns.length; i++) {
    const label = String(columns[i] || '').trim();
    if (!label) continue;
    const matched = varByLabel.get(label.toLowerCase());
    const key = matched?.key || label.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').replace(/_+/g, '_');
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

function buildBriefFromAnswers(answers = {}, followUps = [], knowledgeBases = [], alpflowMeta = {}) {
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
  const dealerName = String(alpflowMeta?.dealer_name || '').trim() || text(answers, 'business_name');
  return {
    company: dealerName,
    dealerName,
    oem: String(alpflowMeta?.oem || '').trim(),
    crmUseCase: String(alpflowMeta?.use_case || '').trim(),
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

function mergeFeedbackDeliverables(deliverables, brief) {
  if (!Array.isArray(brief?.feedbackQuestions) || !brief.feedbackQuestions.length) return deliverables;
  const existing = Array.isArray(deliverables) ? deliverables : [];
  const outcome = existing.find(d => d.isGoal) || {
    id: Date.now(),
    question: 'Call outcome',
    type: 'fixed',
    options: 'Completed, Partial feedback, Callback requested, Wrong number, Do not call, Complaint',
    description: 'Overall outcome of the feedback call',
    isGoal: true,
    goalValue: 'Completed'
  };

  const mapped = brief.feedbackQuestions.slice(0, 6).map((fb, idx) => {
    const qText = String(fb.question || '').trim().slice(0, 80);
    if (fb.type === 'rating_5') {
      return { id: Date.now() + 10 + idx, question: qText, type: 'fixed', options: '1, 2, 3, 4, 5', description: 'Customer rating out of 5', isGoal: false, goalValue: '' };
    }
    if (fb.type === 'rating_10') {
      return { id: Date.now() + 10 + idx, question: qText, type: 'fixed', options: '1, 2, 3, 4, 5, 6, 7, 8, 9, 10', description: 'Customer rating out of 10', isGoal: false, goalValue: '' };
    }
    if (fb.type === 'yes_no') {
      return { id: Date.now() + 10 + idx, question: qText, type: 'fixed', options: 'Yes, No', description: 'Yes or No response', isGoal: false, goalValue: '' };
    }
    if (fb.type === 'choice' && fb.options) {
      return { id: Date.now() + 10 + idx, question: qText, type: 'fixed', options: cleanDeliverableOptions(fb.options), description: 'Selected category', isGoal: false, goalValue: '' };
    }
    return { id: Date.now() + 10 + idx, question: qText, type: 'short', options: '', description: 'Customer open feedback', isGoal: false, goalValue: '' };
  }).filter(d => d.question);

  return ensureOutcomeOptions([outcome, ...mapped].slice(0, 8));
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

function defaultU12FallbackDeliverables(brief = {}) {
  const uc = String(brief.crmUseCase || brief.useCase || '').toLowerCase();
  const baseOutcome = ensureOutcomeOptions([{
    id: Date.now(),
    question: 'Call outcome',
    type: 'fixed',
    options: brief.callDirection === 'inbound'
      ? 'Need handled, Callback needed, Transferred, Wrong number, Complaint, Do not call'
      : 'Success, Not interested, Callback requested, Already done, Wrong number, Complaint, Do not call',
    description: 'Overall U12 outcome of the call',
    isGoal: true,
    goalValue: brief.callDirection === 'inbound' ? 'Need handled' : 'Success'
  }]);
  const extras = [
    {
      id: Date.now() + 1,
      question: 'Model or case discussed',
      type: 'short',
      options: '',
      description: 'Vehicle model, service type, or inquiry topic discussed (or not specified)',
      isGoal: false,
      goalValue: ''
    },
    {
      id: Date.now() + 2,
      question: 'Reason captured or blocker',
      type: 'short',
      options: '',
      description: 'Customer objection, refusal reason, or deferral note (never invented)',
      isGoal: false,
      goalValue: ''
    },
    {
      id: Date.now() + 3,
      question: 'Next step and preferred day',
      type: 'short',
      options: '',
      description: 'Preferred visit day, workshop branch, or callback window',
      isGoal: false,
      goalValue: ''
    }
  ];
  if (uc.includes('insurance')) {
    extras.push({
      id: Date.now() + 4,
      question: 'Policy renewal status',
      type: 'fixed',
      options: 'Pending renewal, Lapsed, Renewed elsewhere, Vehicle sold, Needs quote',
      description: 'Current insurance policy state reported by customer',
      isGoal: false,
      goalValue: ''
    });
  } else if (uc.includes('feedback') || uc.includes('inbound')) {
    extras.push({
      id: Date.now() + 4,
      question: 'Safety or complaint urgency',
      type: 'fixed',
      options: 'High - Safety defect, Medium - Complaint, Normal',
      description: 'Urgency level for workshop manager or advisor escalation',
      isGoal: false,
      goalValue: ''
    });
  } else if (uc.includes('service-offer') || uc.includes('annual')) {
    extras.push({
      id: Date.now() + 4,
      question: 'Offer or AMC plan status',
      type: 'fixed',
      options: 'Interested in offer, Already member, Needs callback, Declined',
      description: 'Customer interest or active membership status',
      isGoal: false,
      goalValue: ''
    });
  }
  return ensureOutcomeOptions([...baseOutcome, ...extras].slice(0, 8));
}

async function planAgent(brief, { signal, usage }) {
  try {
    const { data } = await generateJson({
      system: `You plan silent U12 post-call CRM deliverables for AI automotive phone agents. Deliverables are short questions an analyst extracts from the transcript AFTER the call (never read aloud as JSON tags). Rules: 3–6 deliverables; each question under 80 characters; "fixed" type needs 2–8 comma-separated options; "short" is free text.
Include:
1. Exactly one goal deliverable ("Call outcome", is_goal true) with goal_value set to the success option, covering success, not interested, already done, callback requested, wrong number, do-not-call, and complaint.
2. Item or model discussed (if not already in campaign sheet), Reason captured / blocker (especially when askReasonOnNo is true), and Next step / preferred visit day & branch.
3. Add domain-specific fixed extractors when applicable:
   - Insurance-Renewal: Policy renewal status (Pending renewal, Lapsed, Renewed elsewhere, Vehicle sold, Needs quote)
   - Service-Offer or Annual Maintenance: Offer or AMC plan status (Interested, Already member, Needs info, Declined)
   - Feedback or Inbound Helpline: Safety or complaint urgency (High - Safety defect, Medium - Complaint, Normal)
Capture what the call produces, never what is already known in dataColumns. Never use commas or slashes inside a single option ("Busy - call later", not "Busy/callback"). agent_record_name: under 60 characters, e.g. "Kadam Bajaj — Service Reminder".`,
      user: JSON.stringify({
        company: brief.company,
        oem: brief.oem,
        crmUseCase: brief.crmUseCase,
        callDirection: brief.callDirection,
        jobs: brief.jobs,
        successOutcomes: brief.successOutcomes,
        callReason: brief.callReason,
        dataColumns: brief.dataColumns,
        hasTransfer: (brief.transfers || []).length > 0,
        hasKnowledgeBase: (brief.knowledgeBases || []).length > 0,
        demoBooking: Boolean(brief.demoBooking),
        askReasonOnNo: Boolean(brief.persuasionConfig?.askReasonOnNo),
        feedbackQuestions: Array.isArray(brief.feedbackQuestions) ? brief.feedbackQuestions.map(q => ({ type: q.type, question: q.question, options: q.options })) : [],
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
    const deliverables = mergeFeedbackDeliverables(
      alignDemoGoal(cleanPlannedDeliverables(brief, data?.deliverables), brief),
      brief
    );
    return { recordName: String(data?.agent_record_name || '').trim().slice(0, 90), deliverables };
  } catch (err) {
    console.warn(`[AI-AGENT BUILD] plan fallback: ${err.message}`);
    return {
      recordName: '',
      deliverables: defaultU12FallbackDeliverables(brief)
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
  const hasKb = Array.isArray(brief?.knowledgeBases) && brief.knowledgeBases.length > 0;
  return String(systemInstruction || '').replace(/\[TO FILL\s*[—–-]?\s*([^\]]*)\]/gi, (match, raw) => {
    const topic = cleanTopic(raw);
    const q = questions.find(x => x.topic.toLowerCase() === topic.toLowerCase());
    const answer = q ? String(answers[q.id] || '').trim() : '';
    if (answer) return answer;
    const confirmed = confirmedAnswer(topic, brief);
    if (confirmed) return confirmed;
    if (hasKb && KB_OR_PRICE_TOPIC_RE.test(topic)) {
      return `search_knowledge_base for ${topic} (if not found, say the team will confirm)`;
    }
    return topic ? `the team will confirm any unverified detail about ${topic}` : 'the team will confirm';
  });
}

function addSkippedRules(systemInstruction, questions = [], answers = {}) {
  const skipped = questions.filter(q => !String(answers[q.id] || '').trim()).map(q => q.topic).filter(Boolean);
  if (!skipped.length) return systemInstruction;
  const note = `\n\nUnresolved details: For ${skipped.join('; ')}, use the confirmed facts first. Only defer the specific part that the owner has not supplied and an available knowledge base cannot answer.`;
  return systemInstruction.length + note.length <= PROMPT_HARD_LIMIT ? systemInstruction + note : systemInstruction;
}

const KB_OR_PRICE_TOPIC_RE = /\b(price|prices|pricing|cost|rate|emi|address|location|branch|branches|timing|timings|hours|open|closed|sunday|offer|offers|discount|validity|scheme|model|models|variant|stock|pickup|drop|amc|insurance|warranty|include|inclusions|faq)\b/i;

function filterKbCoveredToFill(questions = [], brief = {}) {
  const hasKb = Array.isArray(brief.knowledgeBases) && brief.knowledgeBases.length > 0;
  const noPrice = Boolean(brief.noPriceQuote);
  if (!hasKb && !noPrice) return questions;
  return (questions || []).filter((q) => {
    const topic = String(q?.topic || '').trim();
    if (noPrice && /\b(price|prices|pricing|cost|rate|emi|quote|amount)\b/i.test(topic)) return false;
    if (hasKb && KB_OR_PRICE_TOPIC_RE.test(topic)) return false;
    return true;
  });
}

function unansweredBuildQuestions(questions, brief) {
  return filterKbCoveredToFill(questions, brief).filter(q => !confirmedAnswer(q.topic, brief));
}

function buildStructuredCoverageProbes({ kbData = null, step2Data = null, alpflowMeta = {} } = {}) {
  const probes = [];
  const dealer = String(alpflowMeta?.dealer_name || '').trim() || 'showroom';
  const useCase = String(alpflowMeta?.use_case || '').trim();
  const uc = useCase.toLowerCase();
  const branches = Array.isArray(step2Data?.branches) ? step2Data.branches.filter(b => b?.address || b?.city || b?.name) : [];

  if (branches.length) {
    probes.push({
      category: 'Branch Address',
      query: `Where is ${dealer} located and what is the address?`
    });
  }
  probes.push({
    category: 'Open Days & Timings',
    query: `What are ${dealer} opening days and timings? Open on Sunday?`
  });

  const firstModel = Array.isArray(step2Data?.selectedModels) ? step2Data.selectedModels.find(Boolean) : '';
  if (firstModel) {
    probes.push({
      category: 'Model Price & Stock',
      query: `Is ${firstModel} available and what is its price?`
    });
  }

  // Use-case-critical probe
  if (uc.includes('service-offer') || (uc.includes('sales') && uc.includes('offer'))) {
    probes.push({
      category: 'Offer & Validity',
      query: uc.includes('service-offer')
        ? `Abhi service offer discount kya hai aur offer kab tak valid hai?`
        : `Abhi kya offer chal raha hai aur last date kab tak hai?`
    });
  } else if (uc.includes('insurance')) {
    probes.push({
      category: 'Insurance Docs & Claim',
      query: `Insurance renewal ke liye documents RC old policy aur cashless IDV kaise milta hai?`
    });
  } else if (uc.includes('annual')) {
    probes.push({
      category: 'AMC Package Benefits',
      query: `AMC Joyride package mein kya benefits aur savings milti hai?`
    });
  } else if (uc.includes('paid') || uc.includes('free service') || uc.includes('lost')) {
    probes.push({
      category: 'Pickup & Workshop Perks',
      query: `Workshop pickup drop ya express service facility milti hai kya?`
    });
  } else if (uc.includes('inbound')) {
    probes.push({
      category: 'Helpline & Parts Support',
      query: `Showroom breakdown support, spare parts, ya service helpline kaise milegi?`
    });
  } else if (uc.includes('sales')) {
    probes.push({
      category: 'EMI & Exchange',
      query: `Kya EMI loan finance aur old vehicle exchange milta hai?`
    });
  }

  const extraFaq = Array.isArray(kbData?.faqs)
    ? kbData.faqs.find(f => f?.question && !/located|address|sunday|opening days|available at/i.test(f.question))
    : null;
  if (extraFaq?.question && !probes.some(p => p.query === extraFaq.question)) {
    probes.push({
      category: 'Use-Case / Custom FAQ',
      query: extraFaq.question
    });
  }

  // Cross-script native probe so Indic retrieval is verified automatically
  probes.push({
    category: 'Hindi / Cross-Script',
    query: 'रविवार को खुला रहता है क्या?'
  });

  const seen = new Set();
  return probes.filter((p) => {
    const k = p.query.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 6);
}

function buildVerificationQueries({ kbData = null, step2Data = null, alpflowMeta = {} } = {}) {
  return buildStructuredCoverageProbes({ kbData, step2Data, alpflowMeta }).map(p => p.query);
}

function evaluatePreviewRagCoverage({ kbData = null, step2Data = null, alpflowMeta = {}, searchFn = searchPreviewKnowledge } = {}) {
  const probes = buildStructuredCoverageProbes({ kbData, step2Data, alpflowMeta });
  const chunks = Array.isArray(kbData?.chunks) ? kbData.chunks : [];
  const faqs = Array.isArray(kbData?.faqs) ? kbData.faqs : [];

  const evaluated = probes.map((probe) => {
    const matches = searchFn({ query: probe.query, chunks, faqs }) || [];
    const top = matches[0] || null;
    const topScore = top ? Number(top.score || 0) : 0;
    const matched = Boolean(top && topScore >= 35);
    return {
      category: probe.category,
      query: probe.query,
      matched,
      topScore,
      topConfidence: top?.confidence || 'Missing',
      topMatch: top ? { sourceType: top.sourceType, title: top.title, displayAnswer: top.displayAnswer } : null
    };
  });

  const passedCount = evaluated.filter(e => e.matched).length;
  const totalCount = evaluated.length;
  const coveragePct = totalCount ? Math.round((passedCount / totalCount) * 100) : 0;
  return { passedCount, totalCount, coveragePct, probes: evaluated };
}

async function verifyLiveKnowledgeRetrieval({
  agentId,
  kbData = null,
  alpflowMeta = {},
  step2Data = null,
  searchFn = vistaraService.searchKnowledgeBases
} = {}) {
  const queries = buildVerificationQueries({ kbData, step2Data, alpflowMeta });
  if (!agentId || !queries.length || typeof searchFn !== 'function') {
    return { checked: false, passed: 0, total: 0, pendingIndexing: false, queries: [] };
  }

  const runBatch = async () => Promise.all(queries.map(async (query) => {
    try {
      const res = await searchFn({ agentId, query, bypassCache: true });
      const results = Array.isArray(res?.results)
        ? res.results
        : (Array.isArray(res?.matches) ? res.matches : (Array.isArray(res?.chunks) ? res.chunks : []));
      const top = results[0] || null;
      const topScore = top?.score ?? top?.similarity ?? null;
      const topSnippet = String(top?.content || top?.text || top?.answer || '').trim().slice(0, 140);
      return { query, hitCount: results.length, topScore, topSnippet, ok: results.length > 0 };
    } catch (err) {
      return { query, hitCount: 0, topScore: null, topSnippet: '', ok: false, error: err.message };
    }
  }));

  let results = await runBatch();
  let passed = results.filter(r => r.ok).length;
  if (passed === 0 && process.env.NODE_ENV !== 'test') {
    await new Promise(resolve => setTimeout(resolve, 1200));
    results = await runBatch();
    passed = results.filter(r => r.ok).length;
  }

  const pendingIndexing = passed === 0 && results.some(r => !r.error);
  return {
    checked: true,
    passed,
    total: queries.length,
    pendingIndexing,
    queries: results
  };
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

function normalizeAllowedGreetingVariables(columns = []) {
  const out = new Set(['customer_name', 'mobile_number']);
  for (const col of columns || []) {
    const label = String(col || '').trim();
    if (!label) continue;
    out.add(label.toLowerCase());
    const key = label.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').replace(/_+/g, '_');
    if (key) out.add(key);
  }
  return [...out];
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
  alpflowMeta = {},
  kbData = null,
  step2Data = null
}) {
  await setStage('saving');
  const ragMode = Array.isArray(knowledgeBases) && knowledgeBases.length > 0;
  const checks = checkAgentText({
    systemInstruction,
    firstMessage: greeting,
    language: brief.language,
    direction: brief.callDirection,
    allowedVariables: normalizeAllowedGreetingVariables([
      ...(brief.dataColumns || []),
      ...(brief.greetingVariables || [])
    ]),
    additionalLanguages: brief.additionalLanguages,
    consultative: brief.consultative,
    ragMode,
    noPriceQuote: Boolean(brief.noPriceQuote),
    noBranchPhones: Boolean(brief.noBranchPhones),
    allowedTransferPhones: (brief.transfers || []).map(t => t.phone).filter(Boolean),
    honorificStyle: brief.honorificStyle || 'ji_only',
    scheduleDepth: brief.scheduleDepth || 'day_only',
    hasBookingTool: Boolean(brief.hasBookingTool),
    openingMode: brief.openingConfig?.mode || 'auto_recommended'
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

  const editAgentId = job?.agent_id || job?.input?.targetAgentId || null;
  const existingAgentRecord = editAgentId
    ? await prisma.callAgent.findUnique({ where: { id: editAgentId }, select: { id: true, agent_name: true } })
    : null;

  const fallbackName = [String(alpflowMeta.dealer_name || brief.company || '').trim(), String(alpflowMeta.use_case || brief.useCase || '').trim()].filter(Boolean).join(' — ') || 'New AI Agent';
  const desiredName = String(alpflowMeta.agent_name || '').trim() || plan.recordName || fallbackName.slice(0, 100);
  const uniqueName = (existingAgentRecord && desiredName === existingAgentRecord.agent_name)
    ? existingAgentRecord.agent_name
    : await resolveUniqueAgentName(desiredName, targetOrgId);
  const voice = defaultVoice(brief.voiceGender);
  const maxDuration = maxMinutesFor(brief.jobIds);
  const finalDeliverables = ensureSystemDeliverables(plan.deliverables || []);
  const { goal_key, goal_value } = extractGoalFromDeliverables(finalDeliverables);
  const parameters = buildParametersFromColumns(brief.dataColumns, brief.variables);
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

  const agentProviderPayload = {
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
  };

  let targetAgentId = existingAgentRecord?.id || null;
  if (targetAgentId) {
    await vistaraService.updateAgent(targetAgentId, agentProviderPayload);
  } else {
    // Provision on Vistara AI first so we receive its canonical agent UUID
    const vistaraRes = await vistaraService.createAgent(agentProviderPayload);
    targetAgentId = vistaraRes?.agent?.id || vistaraRes?.id || vistaraRes?.data?.id;
    if (!targetAgentId) {
      throw new Error('Voice provider did not return an agent ID.');
    }
  }

  const callingNumberType = alpflowMeta.calling_number_type === 'dedicated' ? 'dedicated' : 'general';
  const callingNumber = callingNumberType === 'dedicated' && alpflowMeta.calling_number
    ? String(alpflowMeta.calling_number).trim()
    : null;

  const agentDbData = {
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
    use_case: String(alpflowMeta.use_case || 'Other').trim(),
    dealer_name: alpflowMeta.dealer_name ? String(alpflowMeta.dealer_name).trim().slice(0, 120) : null
  };

  const agent = existingAgentRecord
    ? await prisma.callAgent.update({ where: { id: targetAgentId }, data: agentDbData })
    : await prisma.callAgent.create({ data: { id: targetAgentId, ...agentDbData } });

  let ragVerification = null;
  if (Array.isArray(knowledgeBases) && knowledgeBases.length) {
    await syncAgentKnowledgeBasesLocal(agent.id, knowledgeBases);
    await setStage('verifying_rag');
    ragVerification = await verifyLiveKnowledgeRetrieval({
      agentId: agent.id,
      kbData,
      alpflowMeta,
      step2Data
    }).catch(() => null);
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
        ...transferRouteWarnings(brief),
        ...(ragVerification?.checked && ragVerification.pendingIndexing
          ? ['Knowledge Bases were attached and are still indexing on Vistara — test retrieval in the Knowledge Base tab shortly.']
          : [])
      ].slice(0, 8),
      chars: systemInstruction.length,
      ragMode,
      knowledgeBaseCount: Array.isArray(knowledgeBases) ? knowledgeBases.length : 0,
      ragVerification
    }
  };
}

async function resolveBuildTargetOrgId({ alpflowMeta, job }) {
  let targetOrgId = alpflowMeta?.org_id || null;
  if (!targetOrgId && alpflowMeta?.user_id) {
    const mapped = await prisma.user.findUnique({ where: { id: alpflowMeta.user_id }, select: { org_id: true } }).catch(() => null);
    if (mapped?.org_id) targetOrgId = mapped.org_id;
  }
  if (!targetOrgId && job?.user_id) {
    const creator = await prisma.user.findUnique({ where: { id: job.user_id }, select: { org_id: true } }).catch(() => null);
    targetOrgId = creator?.org_id || null;
  }
  return targetOrgId;
}

async function syncAutoScopedKbs({
  existingAutoKbs,
  combinedKnowledgeBases,
  targetOrgId,
  userId,
  dealerName,
  useCase,
  kbData,
  createKbFn = createTextOrFaqKb
}) {
  const autoKbs = Array.isArray(existingAutoKbs) ? [...existingAutoKbs] : [];
  if (existingAutoKbs || combinedKnowledgeBases.length >= 5 || !kbData) return autoKbs;

  if (kbData.rawText && combinedKnowledgeBases.length + autoKbs.length < 5) {
    try {
      const textKb = await createKbFn({
        orgId: targetOrgId,
        userId,
        name: `${dealerName} — ${useCase} Facts`,
        sourceType: 'text',
        text: kbData.rawText
      });
      if (textKb?.id) {
        autoKbs.push({ knowledge_base_id: textKb.id, enabled: true, priority: 5, usage_hint: kbData.usageHint });
      }
    } catch (err) {
      console.warn(`[AI-AGENT BUILD] Auto text KB sync skipped (fallback to inline facts): ${err.message}`);
    }
  }

  if (kbData.faqs?.length && combinedKnowledgeBases.length + autoKbs.length < 5) {
    try {
      const faqKb = await createKbFn({
        orgId: targetOrgId,
        userId,
        name: `${dealerName} — ${useCase} FAQs`,
        sourceType: 'faq',
        faqs: kbData.faqs
      });
      if (faqKb?.id) {
        autoKbs.push({
          knowledge_base_id: faqKb.id,
          enabled: true,
          priority: 4,
          usage_hint: `Search exact FAQs for ${dealerName} (${useCase}): timings, locations, policies, and customer objections.`
        });
      }
    } catch (err) {
      console.warn(`[AI-AGENT BUILD] Auto FAQ KB sync skipped: ${err.message}`);
    }
  }

  return autoKbs;
}

async function prepareBuildContext({
  job,
  answers,
  followUps,
  knowledgeBases = [],
  alpflowMeta = {},
  step2Data = null,
  step3Overrides = null,
  compiledBlueprint = null,
  extraFollowUps = [],
  existingAutoKbs = null,
  createKbFn = createTextOrFaqKb,
  getKbSummariesFn = getKnowledgeBaseSummariesForPrompt
}) {
  let mergedAnswers = { ...answers };
  let mergedFollowUps = [...followUps, ...extraFollowUps];
  let combinedKnowledgeBases = Array.isArray(knowledgeBases) ? [...knowledgeBases] : [];
  let autoKnowledgeBases = Array.isArray(existingAutoKbs) ? [...existingAutoKbs] : [];
  let split = null;
  let compiledKbData = null;

  if (compiledBlueprint && typeof compiledBlueprint === 'object') {
    compiledKbData = buildKnowledgeFromCompiled(compiledBlueprint);
    const ess = compiledBlueprint.essentials || {};
    mergedAnswers = {
      ...mergedAnswers,
      language: ess.language || mergedAnswers.language,
      additional_languages: Array.isArray(ess.additionalLanguages) ? ess.additionalLanguages : mergedAnswers.additional_languages,
      voice_gender: ess.voiceGender || mergedAnswers.voice_gender,
      handoff: ess.handoffMode === 'transfer' && ess.handoffPhone ? 'transfer' : (mergedAnswers.handoff || 'callback'),
      ...(ess.handoffPhone ? { handoff_phone: ess.handoffPhone } : {}),
      ...(ess.handoffDepartment ? { handoff_department: ess.handoffDepartment } : {}),
      data_columns: (compiledBlueprint.variables || []).map(v => `${v.label}: ${v.emptyFallback}`).join('\n')
    };

    const targetOrgId = existingAutoKbs ? null : await resolveBuildTargetOrgId({ alpflowMeta, job });
    autoKnowledgeBases = await syncAutoScopedKbs({
      existingAutoKbs,
      combinedKnowledgeBases,
      targetOrgId,
      userId: job?.user_id || null,
      dealerName: compiledKbData.dealerName,
      useCase: compiledKbData.useCase,
      kbData: compiledKbData,
      createKbFn
    });
    combinedKnowledgeBases = [...combinedKnowledgeBases, ...autoKnowledgeBases].slice(0, 5);
  } else if (step2Data && typeof step2Data === 'object') {
    split = classifyAndBuildKnowledgePayload({ alpflowMeta, step2Data, step3Overrides });
    const { scriptData, kbData } = split;

    mergedAnswers = {
      ...mergedAnswers,
      language: scriptData.language || mergedAnswers.language,
      additional_languages: scriptData.additionalLanguages,
      voice_gender: scriptData.voiceGender || mergedAnswers.voice_gender,
      tone: scriptData.tone || mergedAnswers.tone,
      handoff: scriptData.handoff || mergedAnswers.handoff,
      ...(scriptData.handoffPhone ? { handoff_phone: scriptData.handoffPhone } : {}),
      ...(scriptData.handoffDepartment ? { handoff_department: scriptData.handoffDepartment } : {}),
      data_columns: (Array.isArray(scriptData.variableLines) && scriptData.variableLines.length
        ? scriptData.variableLines
        : scriptData.dataColumns).join('\n')
    };

    const step2ScriptFollowUps = scriptData.scriptRules.map(r => ({
      id: `s2_${r.id}`,
      label: r.label,
      answer: r.answer
    }));
    const feedbackFollowUps = scriptData.feedbackQuestions.map((fb, idx) => ({
      id: `fb_${fb.id || idx + 1}`,
      label: `Feedback Q${idx + 1} (${fb.type})`,
      answer: `${fb.question}${fb.options ? ` [Options: ${fb.options}]` : ''}${fb.branchRule ? ` — Rule: ${fb.branchRule}` : ''}`
    }));
    mergedFollowUps = [...step2ScriptFollowUps, ...feedbackFollowUps, ...mergedFollowUps];

    const targetOrgId = existingAutoKbs ? null : await resolveBuildTargetOrgId({ alpflowMeta, job });
    autoKnowledgeBases = await syncAutoScopedKbs({
      existingAutoKbs,
      combinedKnowledgeBases,
      targetOrgId,
      userId: job?.user_id || null,
      dealerName: scriptData.dealerName,
      useCase: scriptData.useCase,
      kbData,
      createKbFn
    });

    combinedKnowledgeBases = [...combinedKnowledgeBases, ...autoKnowledgeBases].slice(0, 5);
  }

  const kbSummaries = combinedKnowledgeBases.length
    ? await getKbSummariesFn(combinedKnowledgeBases).catch(() => [])
    : [];

  const brief = buildBriefFromAnswers(mergedAnswers, mergedFollowUps, kbSummaries, alpflowMeta);

  if (compiledBlueprint && typeof compiledBlueprint === 'object') {
    const ess = compiledBlueprint.essentials || {};
    const hasAttachedKb = kbSummaries.length > 0 || autoKnowledgeBases.length > 0;
    brief.flowMode = 'script_studio';
    brief.flowStages = Array.isArray(compiledBlueprint.flowStages) ? compiledBlueprint.flowStages : [];
    brief.fewShotTurns = Array.isArray(compiledBlueprint.fewShotTurns) ? compiledBlueprint.fewShotTurns : [];
    brief.openingConfig = {
      mode: 'custom_opener',
      customLine: compiledBlueprint.openingLine || ''
    };
    brief.variables = Array.isArray(compiledBlueprint.variables) ? compiledBlueprint.variables : [];
    brief.dataColumns = brief.variables.map(v => v.label).filter(Boolean);
    brief.greetingVariables = brief.variables.map(v => v.key).filter(Boolean);
    brief.tailoredObjectionsCount = Number(compiledBlueprint?.objectionPlaybook?.allEntries?.length || 0);
    brief.sttAliases = Array.isArray(compiledBlueprint.sttAliases) ? compiledBlueprint.sttAliases : [];
    brief.unknownTopics = Array.isArray(compiledBlueprint.unknownTopics) ? compiledBlueprint.unknownTopics : [];
    brief.noBranchPhones = ess.noBranchPhones !== false;
    brief.honorificStyle = ess.honorificStyle === 'respectful_titles' ? 'respectful_titles' : 'ji_only';
    brief.languageSwitchPolicy = ess.languageSwitchPolicy === 'auto_mirror' ? 'auto_mirror' : 'confirm_first';
    brief.pricingPolicy = ess.pricingPolicy || 'auto_from_kb';
    brief.inventorySummary = compiledBlueprint?.inventoryConfig?.inventorySummary || '';
    brief.noPriceQuote = ess.pricingPolicy === 'defer_to_team';
    brief.hasBookingTool = false;
    brief.facts = hasAttachedKb
      ? (compiledKbData?.promptAnchorFacts || []).join('\n')
      : [compiledKbData?.rawText].filter(Boolean).join('\n\n');
    brief.scriptStudioDeliverables = mapCompiledDeliverables(compiledBlueprint, {
      cleanDeliverablesFn: cleanDeliverables,
      ensureOutcomeOptionsFn: ensureOutcomeOptions
    });
  } else if (split) {
    // Keep prompt lean when RAG KBs are attached; fall back to full kbText if Vistara KB creation failed
    const hasAttachedKb = kbSummaries.length > 0 || autoKnowledgeBases.length > 0;
    brief.facts = hasAttachedKb
      ? split.scriptData.scriptAnchors.join('\n')
      : [split.scriptData.priceGuardrail, split.kbData.rawText].filter(Boolean).join('\n\n');
    if (split.scriptData.feedbackQuestions.length) {
      brief.feedbackQuestions = split.scriptData.feedbackQuestions;
    }
    if (Array.isArray(split.scriptData.variables) && split.scriptData.variables.length) {
      brief.variables = split.scriptData.variables;
    }
    if (Array.isArray(split.scriptData.greetingVariables) && split.scriptData.greetingVariables.length) {
      brief.greetingVariables = split.scriptData.greetingVariables;
    }
    if (Array.isArray(split.scriptData.flowSteps) && split.scriptData.flowSteps.length) {
      brief.customFlowSteps = split.scriptData.flowSteps;
    }
    if (Array.isArray(split.scriptData.branchRules) && split.scriptData.branchRules.length) {
      brief.customBranchRules = split.scriptData.branchRules;
    }
    if (split.scriptData.openingConfig) {
      brief.openingConfig = split.scriptData.openingConfig;
    }
    if (split.scriptData.personaName) {
      brief.personaName = split.scriptData.personaName;
    }
    if (split.scriptData.persuasionConfig) {
      brief.persuasionConfig = split.scriptData.persuasionConfig;
    }
    brief.flowMode = split.scriptData.flowMode || 'guided';
    brief.pastedFlowText = split.scriptData.pastedFlowText || '';
    brief.pastedFlowGoals = Array.isArray(split.scriptData.pastedFlowGoals) ? split.scriptData.pastedFlowGoals : [];
    brief.tailoredObjectionsCount = Number(split.scriptData.tailoredObjectionsCount || 0);
    brief.objectionFamily = split.scriptData.objectionFamily || 'sales';
    brief.customOverridesCount = Number(split.scriptData.customOverridesCount || 0);
    brief.overriddenDefaultsCount = Number(split.scriptData.overriddenDefaultsCount || 0);
    if (brief.flowMode === 'pasted' && split.scriptData.detectedOpeningLine && (!brief.openingConfig || brief.openingConfig.mode === 'auto_recommended')) {
      brief.openingConfig = {
        ...(brief.openingConfig || {}),
        mode: 'custom_opener',
        customLine: split.scriptData.detectedOpeningLine
      };
    }
    brief.noBranchPhones = Boolean(split.scriptData.noBranchPhones);
    brief.honorificStyle = split.scriptData.honorificStyle || 'ji_only';
    brief.scheduleDepth = split.scriptData.scheduleDepth || 'day_only';
    brief.languageSwitchPolicy = split.scriptData.languageSwitchPolicy || 'confirm_first';
    brief.scheduleRuleNote = split.scriptData.scheduleRuleNote || '';
    brief.sttAliases = Array.isArray(split.scriptData.sttAliases) ? split.scriptData.sttAliases : [];
    brief.unknownTopics = Array.isArray(split.scriptData.unknownTopics) ? split.scriptData.unknownTopics : [];
    brief.hasBookingTool = false;
    brief.noPriceQuote = Boolean(!split.scriptData.hasAnySharedPrice && split.scriptData.priceGuardrail);
  }

  const factReference = ownerFactReference(brief, extraFollowUps);
  return {
    brief,
    factReference,
    combinedKnowledgeBases,
    autoKnowledgeBases,
    kbData: compiledKbData || split?.kbData || null
  };
}

async function runBuild(job, { signal, setStage }) {
  const usage = createUsageTracker();
  const { answers = {}, followUps = [], knowledgeBases = [], alpflowMeta = {}, step2Data = null, step3Overrides = null, compiledBlueprint = null } = job.input || {};

  try {
    await setStage('planning');
    const {
      brief,
      factReference,
      combinedKnowledgeBases,
      autoKnowledgeBases,
      kbData
    } = await prepareBuildContext({ job, answers, followUps, knowledgeBases, alpflowMeta, step2Data, step3Overrides, compiledBlueprint });

    const plan = Array.isArray(brief.scriptStudioDeliverables) && brief.scriptStudioDeliverables.length
      ? { recordName: alpflowMeta?.agent_name || brief.company || '', deliverables: brief.scriptStudioDeliverables }
      : await planAgent(brief, { signal, usage });
    brief.deliverables = plan.deliverables;

    const generated = await generateAgentPrompt(brief, {
      signal,
      usage,
      factReference,
      onStage: (s) => setStage(s)
    });

    const draft = factReference ? generated.systemInstruction.slice(0, -factReference.length) : generated.systemInstruction;
    const fillQuestions = brief.flowMode === 'script_studio' ? [] : toFillQuestions(draft);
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
            autoKnowledgeBases,
            kbData,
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

    const lockedCustomGreeting = (brief.openingConfig?.mode === 'custom_opener' && typeof brief.openingConfig?.customLine === 'string')
      ? brief.openingConfig.customLine.trim()
      : '';
    const finalPrompt = resolveDraftPlaceholders(generated.systemInstruction, factReference, questions, {}, brief);
    return saveBuiltAgent({
      job,
      brief,
      plan,
      systemInstruction: finalPrompt,
      greeting: lockedCustomGreeting || generated.firstMessage,
      usage,
      setStage,
      knowledgeBases: combinedKnowledgeBases,
      alpflowMeta,
      kbData,
      step2Data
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
  const { answers = {}, followUps = [], knowledgeBases = [], alpflowMeta = {}, step2Data = null, step3Overrides = null, compiledBlueprint = null } = job.input || {};
  const simAnswers = job.input?.simulationAnswers || {};
  const questions = Array.isArray(partial.questions) ? partial.questions : [];
  const answered = questions.filter(q => String(simAnswers[q.id] || '').trim());

  try {
    const answerFollowUps = answered.map(q => ({ id: q.id, label: q.topic, answer: String(simAnswers[q.id]).slice(0, 3000) }));
    const {
      brief,
      factReference,
      combinedKnowledgeBases,
      kbData
    } = await prepareBuildContext({
      job,
      answers,
      followUps,
      knowledgeBases,
      alpflowMeta,
      step2Data,
      step3Overrides,
      compiledBlueprint,
      extraFollowUps: answerFollowUps,
      existingAutoKbs: partial.autoKnowledgeBases || null
    });
    brief.deliverables = partial.plan?.deliverables || [];

    await setStage('writing');
    const generated = await generateAgentPrompt(brief, { signal, usage, factReference, onStage: setStage });
    const prompt = resolveDraftPlaceholders(generated.systemInstruction, factReference, questions, simAnswers, brief);
    const finalPrompt = addSkippedRules(prompt, unansweredBuildQuestions(questions, brief), simAnswers);
    const lockedCustomGreeting = (brief.openingConfig?.mode === 'custom_opener' && typeof brief.openingConfig?.customLine === 'string')
      ? brief.openingConfig.customLine.trim()
      : '';

    return saveBuiltAgent({
      job,
      brief,
      plan: partial.plan,
      systemInstruction: finalPrompt,
      greeting: lockedCustomGreeting || generated.firstMessage,
      usage,
      setStage,
      knowledgeBases: combinedKnowledgeBases,
      alpflowMeta,
      kbData: kbData || partial.kbData || null,
      step2Data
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
  mergeFeedbackDeliverables,
  alignDemoGoal,
  defaultU12FallbackDeliverables,
  planAgent,
  transferRouteWarnings,
  toFillQuestions,
  filterKbCoveredToFill,
  mergeQuestions,
  replaceToFill,
  unansweredBuildQuestions,
  buildStructuredCoverageProbes,
  buildVerificationQueries,
  evaluatePreviewRagCoverage,
  verifyLiveKnowledgeRetrieval,
  prepareBuildContext,
  runBuild,
  runBuildResume
};
