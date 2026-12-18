// Adaptive follow-up questions for the AI agent builder.
const { generateJson, getFastModels } = require('./llm');
const { getQuestionBankText } = require('../agent-prompt-generator.service');
const {
  UNIVERSAL_QUESTIONS,
  UNIVERSAL_QUESTION_IDS,
  answerToText,
  isQuestionVisible,
  resolveQuestion,
  selectedJobs,
  directionOf,
  industryOf
} = require('../../config/agentBuilderQuestions');

const TYPES = new Set(['text', 'textarea', 'radio', 'multi']);
const MAX_QUESTIONS = 6;

const QUESTION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          type: { type: 'STRING', enum: ['text', 'textarea', 'radio', 'multi'] },
          label: { type: 'STRING' },
          help: { type: 'STRING' },
          placeholder: { type: 'STRING' },
          required: { type: 'BOOLEAN' },
          allowOther: { type: 'BOOLEAN' },
          options: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { value: { type: 'STRING' }, label: { type: 'STRING' } },
              required: ['value', 'label']
            }
          }
        },
        required: ['id', 'type', 'label']
      }
    }
  },
  required: ['questions']
};

const normLabel = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const toId = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48);

function sanitizeQuestions(raw, { existingIds = [] } = {}) {
  const taken = new Set([...UNIVERSAL_QUESTION_IDS, ...existingIds]);
  const out = [];
  for (const q of Array.isArray(raw) ? raw : []) {
    if (out.length >= MAX_QUESTIONS) break;
    if (!q || !TYPES.has(q.type)) continue;
    const label = clip(q.label, 200);
    if (label.length < 5) continue;
    let id = toId(q.id || label);
    if (!id) continue;
    while (taken.has(id)) id = `${id}_x`.slice(0, 52);
    const item = { id, type: q.type, label, required: Boolean(q.required) };
    if (q.help) item.help = clip(q.help, 240);
    if (q.placeholder) item.placeholder = clip(q.placeholder, 200);
    if (q.type === 'radio' || q.type === 'multi') {
      const seen = new Set();
      const options = (Array.isArray(q.options) ? q.options : [])
        .map(o => ({ value: toId(o?.value || o?.label), label: clip(o?.label || o?.value, 100) }))
        .filter(o => o.value && o.label && !seen.has(o.value) && seen.add(o.value))
        .slice(0, 8);
      if (options.length < 2) continue;
      item.options = options;
      item.allowOther = Boolean(q.allowOther);
    } else {
      item.maxLength = q.type === 'textarea' ? 3000 : 200;
    }
    taken.add(id);
    out.push(item);
  }
  return out;
}

const FALLBACK = {
  common: [
    { id: 'no_reply_rule', type: 'radio', label: 'If the customer says no, what should the agent do?', help: 'Pushing past a clear no was the top cause of angry calls.', required: true, options: [{ value: 'close', label: 'Thank them and end politely' }, { value: 'one_try', label: 'Give one reason to reconsider, then end' }] },
    { id: 'misheard_words', type: 'textarea', label: 'Names customers may say that the agent should recognise', help: 'Model names, areas, branches, product names. Speech recognition often mishears these.', required: false },
  ],
  service_reminder: [
    { id: 'pickup_drop', type: 'radio', label: 'Do you offer pickup and drop for service?', required: true, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'some_areas', label: 'Only in some areas' }] },
    { id: 'workshop_hours', type: 'text', label: 'Workshop days and hours', required: true, placeholder: 'e.g. Mon–Sat 9:30–6:30, closed Sunday' },
  ],
  sales_followup: [
    { id: 'price_discussion', type: 'radio', label: 'May the agent discuss prices on the call?', required: true, options: [{ value: 'only_listed', label: 'Only the prices I listed, when asked' }, { value: 'never', label: 'Never — the showroom explains prices' }] },
    { id: 'test_ride', type: 'radio', label: 'Can customers book a test ride or demo?', required: true, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
  ],
  order_confirmation: [
    { id: 'delivery_window', type: 'text', label: 'Usual delivery time after confirmation', required: true, placeholder: 'e.g. 3 to 5 days' },
    { id: 'approved_claims', type: 'textarea', label: 'What may the agent say about results or side effects?', help: 'Only these claims will be used. Leave blank to avoid any claims.', required: false },
  ],
  ndr_rto: [
    { id: 'redelivery_rule', type: 'textarea', label: 'What happens after a failed delivery?', help: 'e.g. courier tries again within 24 hours; can the date or address be changed?', required: true },
  ],
  feedback_survey: [
    { id: 'survey_questions', type: 'textarea', label: 'The exact questions to ask (one per line), with the rating scale', required: true },
  ],
  inbound_reception: [
    { id: 'departments', type: 'textarea', label: 'Departments and what each handles', required: true, placeholder: 'Sales — new vehicles\nService — repairs and servicing' },
  ],
  inbound_sales: [
    { id: 'price_discussion', type: 'radio', label: 'May the agent tell callers prices?', required: true, options: [{ value: 'only_listed', label: 'Only the prices I listed' }, { value: 'never', label: 'Never — the team explains prices' }] },
    { id: 'lead_details', type: 'multi', label: 'What should the agent note down about each enquiry?', required: false, options: [{ value: 'name', label: 'Name' }, { value: 'product', label: 'Product / model interested in' }, { value: 'budget', label: 'Budget' }, { value: 'timeline', label: 'When they plan to buy' }, { value: 'visit', label: 'A day to visit' }] },
  ],
  inbound_service: [
    { id: 'booking_rule', type: 'radio', label: 'How are bookings confirmed?', help: 'So the agent never says "booked" when it is only a request.', required: true, options: [{ value: 'team_confirms', label: 'The team calls back to confirm' }, { value: 'message', label: 'The customer gets a message' }] },
    { id: 'open_hours', type: 'text', label: 'Days and hours you take appointments', required: true, placeholder: 'e.g. Mon–Sat 9:30–6:30' },
  ],
  inbound_support: [
    { id: 'support_rule', type: 'textarea', label: 'What can the agent tell callers about their order / service status?', help: 'If the agent cannot look anything up, it will note the issue and say the team will call back.', required: false },
  ],
  visit_booking: [
    { id: 'visit_hours', type: 'text', label: 'Days and hours for visits', required: true, placeholder: 'e.g. Mon–Sun 10 am to 7 pm' },
  ],
  cold_call: [
    { id: 'pain_point', type: 'textarea', label: 'The main problem you solve for this customer, in their words', required: true },
    { id: 'next_step', type: 'radio', label: 'What next step do you want?', required: true, options: [{ value: 'meeting', label: 'A meeting or demo' }, { value: 'callback', label: 'A callback from the team' }, { value: 'details', label: 'Send details' }] },
  ],
};

const SOFTWARE_HINT = /\b(software|crm|saas|platform|app|automation|automations|ai|technology|tech|it services|agency|consult\w*)\b/i;
const CALLER_TYPE_QUESTION = {
  id: 'caller_type',
  type: 'radio',
  required: true,
  label: 'Who will this agent talk to?',
  help: 'Your description sounds like you sell to automotive businesses. This decides whose name the agent answers with.',
  options: [
    { value: 'own_customers', label: 'Our own customers (dealers / OEMs) about our products' },
    { value: 'dealership_customers', label: "A dealership's customers (car buyers / service)" }
  ]
};

function needsCallerTypeQuestion(answers = {}) {
  const ind = industryOf(answers);
  return ind === 'automobile' && SOFTWARE_HINT.test(String(answers.business_description || ''));
}

function fallbackQuestions(jobIds, answers = {}) {
  const ids = Array.isArray(jobIds) ? jobIds : (jobIds ? [jobIds] : []);
  const seen = new Set();
  const lead = needsCallerTypeQuestion(answers) ? [CALLER_TYPE_QUESTION] : [];
  const merged = [...lead, ...ids.flatMap(id => FALLBACK[id] || []), ...FALLBACK.common].filter(q => !seen.has(q.id) && seen.add(q.id));
  return sanitizeQuestions(merged);
}

function summarizeUniversalAnswers(answers = {}) {
  return UNIVERSAL_QUESTIONS
    .map(q => resolveQuestion(q, answers))
    .filter(q => isQuestionVisible(q, answers))
    .map(q => `- ${q.label}: ${answerToText(q, answers[q.id]) || '(not answered)'}`)
    .join('\n');
}

async function generateFollowUps(answers, { alpflowMeta = null, previous = [], knowledgeBases = [], usage = null, timeoutMs = 20000 } = {}) {
  const prevText = previous.length
    ? previous.map(p => `- ${p.label}: ${Array.isArray(p.answer) ? p.answer.join(', ') : (p.answer || '(not answered)')}`).join('\n')
    : 'none yet';
  const kbText = Array.isArray(knowledgeBases) && knowledgeBases.length
    ? knowledgeBases.map(kb => {
      const sections = Array.isArray(kb.section_titles) && kb.section_titles.length
        ? ` | Topics: ${kb.section_titles.slice(0, 8).join(', ')}`
        : '';
      const hint = kb.usage_hint ? ` (${kb.usage_hint})` : '';
      return `- ${kb.name} [${kb.source_type}]${hint}${sections}`;
    }).join('\n')
    : 'none';
  const metaLines = alpflowMeta
    ? [
      'Page 1 Dealership & Agent Setup:',
      `- OEM (Manufacturer): ${alpflowMeta.oem || '(not specified)'}`,
      `- CRM Use Case: ${alpflowMeta.use_case || '(not specified)'}`,
      `- Dealer Name: ${alpflowMeta.dealer_name || '(not specified)'}`,
      ...(alpflowMeta.agent_name ? [`- Agent Display Name: ${alpflowMeta.agent_name}`] : []),
      ''
    ]
    : [];
  const user = [
    ...metaLines,
    'Fixed answers from the business owner:',
    summarizeUniversalAnswers(answers),
    '',
    'Knowledge bases already attached by the owner (the agent will search these during live calls):',
    kbText,
    knowledgeBases.length ? '(Do NOT ask the user to re-type prices, FAQs, or policies already covered by these knowledge bases.)' : '',
    '',
    'Follow-up questions already asked and answered:',
    prevText,
    '',
    previous.length
      ? 'Ask only what is STILL missing that the agent truly needs (0–3 questions). Return an empty list if nothing important is missing.'
      : `Write 3–6 follow-up questions for this business. The agent is ${directionOf(answers) === 'inbound' ? 'INBOUND (customers call it; there is no customer sheet)' : 'OUTBOUND (it calls customers from a campaign sheet)'} and handles ${selectedJobs(answers).ids.length || 1} job(s); cover what each job needs, most important first.
FIRST check for a conflict: if the business description does not match the chosen industry or jobs (for example a software, CRM or AI company that picked dealership jobs, or a vague "why customers call" answer), your FIRST question must resolve it — usually "Who will this agent talk to, and on whose behalf?" as a radio question — and do not ask questions that assume the wrong kind of business (no showroom, workshop or vehicle-price questions for a software company).`
  ].join('\n');
  try {
    const { data } = await generateJson({
      system: `You design short intake forms for building AI phone agents for Indian businesses. Plain, friendly English a shop owner understands. Follow this guidance:\n\n${getQuestionBankText()}`,
      user,
      schema: QUESTION_SCHEMA,
      models: getFastModels(),
      temperature: 0.3,
      maxOutputTokens: 4096,
      thinkingBudget: 512,
      timeoutMs,
      usage,
      label: 'follow-ups'
    });
    const seenLabels = new Set(previous.map(p => normLabel(p.label)));
    const fresh = (Array.isArray(data?.questions) ? data.questions : []).filter(q => !seenLabels.has(normLabel(q?.label)) && !previous.some(p => p.id === q?.id));
    let questions = sanitizeQuestions(fresh, { existingIds: previous.map(p => p.id) });
    if (!previous.length && needsCallerTypeQuestion(answers) && !questions.some(q => /who will|talk to|on whose behalf|caller/i.test(q.label))) {
      questions = sanitizeQuestions([CALLER_TYPE_QUESTION, ...questions]);
    }
    if (questions.length || previous.length) return { questions, source: 'ai' };
  } catch (err) {
    console.warn(`[AI-AGENT QUESTIONS] falling back: ${err.message}`);
  }
  return { questions: previous.length ? [] : fallbackQuestions(selectedJobs(answers).ids, answers), source: 'fallback' };
}

module.exports = {
  sanitizeQuestions,
  CALLER_TYPE_QUESTION,
  needsCallerTypeQuestion,
  fallbackQuestions,
  summarizeUniversalAnswers,
  generateFollowUps
};
