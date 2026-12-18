// Fixed ("universal") questions for the AI agent builder.
// Shared logic between backend/src/config/agentBuilderQuestions.js and frontend/src/config/agentBuilderQuestions.js.

const AGENT_LANGUAGES = ['Hindi', 'English', 'Marathi', 'Gujarati', 'Bengali', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Punjabi'];

const ALL = '*';
const MAX_JOBS = 4;

const JOBS = [
  // Outbound
  { value: 'service_reminder', label: 'Service / maintenance reminder', directions: ['outbound'], industries: ['automobile', 'services', 'healthcare_wellness'], labelByIndustry: { healthcare_wellness: 'Appointment / follow-up reminder', services: 'Service / appointment reminder' }, maxMinutes: 3 },
  { value: 'sales_followup', label: 'Follow up on enquiries / leads', directions: ['outbound'], industries: ALL, labelByIndustry: { automobile: 'Follow up on vehicle enquiries', real_estate: 'Follow up on property enquiries', education: 'Follow up on admission enquiries', ecommerce_d2c: 'Abandoned cart / checkout follow-up', finance_insurance: 'Follow up on loan / policy enquiries', automotive_b2b: 'Follow up on leads / demo requests' }, maxMinutes: 4 },
  { value: 'visit_booking', label: 'Book a visit / appointment', directions: ['outbound'], industries: ['automobile', 'real_estate', 'healthcare_wellness', 'education', 'services'], labelByIndustry: { automobile: 'Showroom visit / test drive booking', real_estate: 'Site visit booking', healthcare_wellness: 'Book a consultation', education: 'Book a counselling session / campus visit', services: 'Book an appointment' }, maxMinutes: 4 },
  { value: 'order_confirmation', label: 'Order confirmation / COD verification', directions: ['outbound'], industries: ['ecommerce_d2c', 'healthcare_wellness'], maxMinutes: 3 },
  { value: 'ndr_rto', label: 'Failed delivery (NDR) / return (RTO)', directions: ['outbound'], industries: ['ecommerce_d2c', 'healthcare_wellness'], maxMinutes: 3 },
  { value: 'delivery_reminder', label: 'Delivery reminder ("arriving today")', directions: ['outbound'], industries: ['ecommerce_d2c', 'healthcare_wellness'], maxMinutes: 2 },
  { value: 'feedback_survey', label: 'Feedback / survey call', directions: ['outbound'], industries: ALL, labelByIndustry: { automobile: 'Service / delivery feedback', automotive_b2b: 'Client feedback call' }, maxMinutes: 4 },
  { value: 'booking_verification', label: 'Booking or data verification', directions: ['outbound'], industries: ['automobile', 'real_estate', 'finance_insurance', 'services', 'education'], labelByIndustry: { finance_insurance: 'KYC / application verification' }, maxMinutes: 4 },
  { value: 'renewal_collections', label: 'Renewal / payment reminder', directions: ['outbound'], industries: ['finance_insurance', 'automobile', 'education', 'services', 'healthcare_wellness', 'automotive_b2b'], labelByIndustry: { automobile: 'Insurance / extended warranty renewal', education: 'Fee payment reminder', finance_insurance: 'Policy renewal / EMI reminder', automotive_b2b: 'Subscription renewal / payment reminder' }, maxMinutes: 3 },
  { value: 'seller_ops', label: 'Seller / partner operations', directions: ['outbound'], industries: ['ecommerce_d2c'], maxMinutes: 3 },
  { value: 'demo_booking', label: 'Demo or meeting booking (B2B)', directions: ['outbound'], industries: ['services', 'finance_insurance', 'education', 'automotive_b2b'], labelByIndustry: { automotive_b2b: 'Book product demos / meetings' }, maxMinutes: 5 },
  { value: 'cold_call', label: 'Cold calling / new prospects', directions: ['outbound'], industries: ALL, maxMinutes: 4 },
  // Inbound
  { value: 'inbound_sales', label: 'Answer sales enquiries', directions: ['inbound'], industries: ALL, labelByIndustry: { automobile: 'Answer new vehicle enquiries', real_estate: 'Answer property enquiries', education: 'Answer admission enquiries', ecommerce_d2c: 'Answer product questions', finance_insurance: 'Answer loan / policy enquiries', automotive_b2b: 'Answer product enquiries (dealers / OEMs)' }, maxMinutes: 5 },
  { value: 'inbound_service', label: 'Book appointments', directions: ['inbound'], industries: ['automobile', 'services', 'healthcare_wellness', 'education', 'real_estate', 'automotive_b2b'], labelByIndustry: { automobile: 'Book service appointments', real_estate: 'Book site visits', healthcare_wellness: 'Book appointments / consultations', education: 'Book counselling sessions / campus visits', automotive_b2b: 'Book product demos / meetings' }, maxMinutes: 5 },
  { value: 'inbound_support', label: 'Complaints and support', directions: ['inbound'], industries: ALL, labelByIndustry: { ecommerce_d2c: 'Order status, returns and complaints', automobile: 'Complaints and service status', finance_insurance: 'Policy / account questions and complaints', automotive_b2b: 'Client support and complaints' }, maxMinutes: 5 },
  { value: 'inbound_reception', label: 'Reception: route callers to the right team', directions: ['inbound'], industries: ALL, maxMinutes: 5 },
];

const USE_CASES = JOBS.map(j => ({ value: j.value, label: j.label }));
const JOB_BY_ID = Object.fromEntries(JOBS.map(j => [j.value, j]));

const valueOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? (v.value === '__other__' ? '__other__' : v.value) : v);
const directionOf = (answers) => valueOf(answers?.call_direction) || null;
const industryOf = (answers) => {
  const v = valueOf(answers?.industry);
  return v === '__other__' ? 'other' : (v || null);
};

function jobOptionsFor(answers = {}) {
  const dir = directionOf(answers);
  const ind = industryOf(answers);
  return JOBS
    .filter(j => !dir || j.directions.includes(dir))
    .filter(j => !ind || ind === 'other' || j.industries === ALL || j.industries.includes(ind))
    .map(j => ({ value: j.value, label: (ind && j.labelByIndustry?.[ind]) || j.label }));
}

function normalizeMulti(v) {
  if (Array.isArray(v)) return { values: v, other: '' };
  if (v && typeof v === 'object') return { values: Array.isArray(v.values) ? v.values : [], other: v.other || '' };
  if (typeof v === 'string' && v) return { values: [v], other: '' };
  return { values: [], other: '' };
}
const packMulti = ({ values, other }) => (other ? { values, other } : values);

function selectedJobs(answers = {}) {
  const { values, other } = normalizeMulti(answers.use_case);
  return { ids: values.filter(v => JOB_BY_ID[v]), other: String(other || '').trim() };
}

const getJob = (id) => JOB_BY_ID[id] || null;

const SUCCESS_OUTBOUND = [
  { value: 'visit_date', label: 'Customer gives a day to visit / come in' },
  { value: 'callback_time', label: 'Customer gives a time for a callback' },
  { value: 'confirm_yes_no', label: 'Customer confirms yes or no' },
  { value: 'lead_qualified', label: 'We learn if they are a real buyer' },
  { value: 'transfer', label: 'Customer is connected to a person' },
  { value: 'feedback', label: 'We get their feedback / rating' },
  { value: 'payment_commitment', label: 'Customer commits to pay / renew' },
  { value: 'info_delivered', label: 'Customer gets the information' },
];
const SUCCESS_INBOUND = [
  { value: 'need_noted', label: "Caller's need is understood and noted" },
  { value: 'transfer', label: 'Caller is connected to the right person' },
  { value: 'visit_date', label: 'Caller books a day for a visit / appointment' },
  { value: 'question_answered', label: "Caller's question is answered" },
  { value: 'details_captured', label: "Caller's name and requirement are captured" },
  { value: 'complaint_logged', label: 'Complaint is noted for the team' },
];

const UNIVERSAL_QUESTION_GROUPS = [
  {
    id: 'business',
    title: 'Your business',
    questions: [
      { id: 'business_name', type: 'text', label: 'Business name', placeholder: 'e.g. Kadam Bajaj, Glowmide Skin Clinic', required: true, maxLength: 120 },
      {
        id: 'business_description', type: 'textarea', label: 'What does your business do?', help: 'One or two lines. The agent uses this to explain who is calling.', placeholder: 'e.g. Authorised Bajaj 3-wheeler dealer in Kolhapur with 3 service workshops', required: true, maxLength: 800, minLength: 20, rejectVague: true,
        variants: { inbound: { help: 'One or two lines. The agent uses this when callers ask who they have reached.' } }
      },
      {
        id: 'industry', type: 'radio', label: 'Industry', required: true, allowOther: true,
        options: [
          { value: 'automobile', label: 'Automobile dealer / workshop' },
          { value: 'automotive_b2b', label: 'Software / services for automotive businesses (B2B)' },
          { value: 'ecommerce_d2c', label: 'Ecommerce / D2C brand' },
          { value: 'real_estate', label: 'Real estate' },
          { value: 'finance_insurance', label: 'Finance / insurance' },
          { value: 'healthcare_wellness', label: 'Healthcare / beauty / wellness' },
          { value: 'education', label: 'Education / coaching' },
          { value: 'services', label: 'Local services' },
        ]
      },
    ]
  },
  {
    id: 'call',
    title: 'The call',
    questions: [
      {
        id: 'call_direction', type: 'radio', label: 'Who calls whom?', required: true,
        options: [
          { value: 'outbound', label: 'The agent calls customers (outbound)' },
          { value: 'inbound', label: 'Customers call the agent (inbound)' },
        ]
      },
      {
        id: 'use_case', type: 'multi', label: 'What should this agent do?', required: true, allowOther: true, maxSelections: MAX_JOBS,
        help: `Pick up to ${MAX_JOBS}. One agent can handle several jobs.`,
        options: USE_CASES
      },
      {
        id: 'call_reason', type: 'textarea', label: 'Why is the agent calling, and what does the customer already know?',
        help: 'Customers ask "why are you calling?" The agent will say this in its first sentence.',
        placeholder: 'e.g. Their paid service is due. They bought the vehicle from us and have serviced here before.', required: true, maxLength: 1000, minLength: 25, rejectVague: true,
        variants: {
          inbound: {
            label: 'Why do customers usually call, and what should the agent do for them?',
            help: 'The agent uses this to understand callers quickly and send each one the right way.',
            placeholder: 'e.g. Ask prices of new scooters, book a service, check service status, or complain about a delay.'
          }
        }
      },
      {
        id: 'success_outcomes', type: 'multi', label: 'What counts as a successful call?', required: true, allowOther: true,
        options: SUCCESS_OUTBOUND,
        variants: { inbound: { options: SUCCESS_INBOUND } }
      },
      {
        id: 'pace', type: 'radio', label: 'How should the agent pace the call?', required: false,
        help: 'This sets the opening, how much it explains, and how long it stays on the call. Consultative is best for B2B sales; quick is best for reminders.',
        options: [
          { value: 'quick', label: 'Quick — confirm, remind or book in about a minute' },
          { value: 'consultative', label: 'Consultative — permission, value, discovery and a meeting over 2–5 minutes' },
          { value: 'caller_led', label: 'Caller-led — follow the customer and answer what they ask' },
        ],
        variants: { inbound: { help: 'Quick for routing and simple questions; caller-led when callers arrive with varied needs.' } }
      },
      {
        id: 'sales_value', type: 'textarea', label: 'What value should the agent explain? (optional)',
        help: 'For sales calls: the 2–3 outcomes the agent should mention before asking for a demo. Keep each point short and concrete.',
        placeholder: 'e.g. AI calls for sales follow-up, service reminders and insurance renewals; calls run inside your CRM; reports download from the CRM.',
        maxLength: 1200,
        showIf: { id: 'use_case', includesAny: ['sales_followup', 'demo_booking', 'inbound_sales'] }
      },
      {
        id: 'discovery_focus', type: 'textarea', label: 'What should the agent find out? (optional)',
        help: 'For consultative sales: the details that qualify the lead. The agent asks only the missing ones, one at a time.',
        placeholder: 'e.g. OEM/brand, 2W/3W/4W/CV, monthly sales, current calling process, biggest pain.',
        maxLength: 1000,
        showIf: { id: 'use_case', includesAny: ['sales_followup', 'demo_booking', 'inbound_sales'] }
      },
      {
        id: 'meeting_mode', type: 'radio', label: 'How should a sales call close? (optional)',
        help: 'Consultative sales usually works best when the team calls to fix the meeting time.',
        options: [
          { value: 'direct_demo', label: 'Agree a demo day and time on the call' },
          { value: 'team_callback', label: 'Ask for a time window; the team calls to fix the meeting' },
          { value: 'details_first', label: 'Send details first, then follow up' },
        ],
        showIf: { id: 'use_case', includesAny: ['sales_followup', 'demo_booking', 'inbound_sales'] }
      },
    ]
  },
  {
    id: 'voice',
    title: 'Language and voice',
    questions: [
      { id: 'language', type: 'radio', label: 'Main language', required: true, options: AGENT_LANGUAGES.map(l => ({ value: l, label: l })) },
      { id: 'additional_languages', type: 'multi', label: 'Other languages it may switch to (optional)', help: 'Only if your customers really speak them. Adding more languages can reduce how accurately the agent speaks each one. Each language gets its own voice of the gender you pick below.', options: AGENT_LANGUAGES.map(l => ({ value: l, label: l })) },
      {
        id: 'voice_gender', type: 'radio', label: 'Voice', required: true,
        options: [{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }]
      },
      { id: 'agent_name', type: 'text', label: 'Agent name (optional)', help: 'Leave blank and we will pick a simple, easy-to-say name.', placeholder: 'e.g. Priya', maxLength: 40 },
      {
        id: 'tone', type: 'radio', label: 'Tone', required: true,
        options: [
          { value: 'warm', label: 'Warm and friendly' },
          { value: 'formal', label: 'Polite and formal' },
          { value: 'energetic', label: 'Energetic and upbeat' },
        ]
      },
    ]
  },
  {
    id: 'data',
    title: 'What the agent knows',
    questions: [
      { id: 'data_columns', type: 'textarea', label: 'Columns in your customer sheet (one per line)', help: 'Use the same names you will use when uploading the campaign. Add what to do if a value is empty, e.g. "Vehicle Model — if empty, ask which vehicle they have".', placeholder: 'Customer Name\nVehicle Model\nLast Service Date', maxLength: 1500, showIf: { id: 'call_direction', in: ['outbound'] } },
      {
        id: 'facts', type: 'textarea', label: 'Facts the agent may tell customers', help: 'Core prices, timings, address, policies. If you attach a PDF, website link, or FAQ below, you can keep this brief — the agent searches those files during the call.', placeholder: 'e.g. Workshop open 9:30 am to 6:30 pm, closed Tuesdays. Paid service costs around ₹1,200 plus parts.', maxLength: 6000,
        variants: { inbound: { label: 'Facts the agent may tell callers', help: 'Core prices, timings, address, departments, policies. If you attach a PDF, website link, or FAQ below, the agent will search those files live on the call.' } }
      },
      { id: 'offers', type: 'textarea', label: 'Current offers, with the last valid date (optional)', placeholder: 'e.g. Free wash with every service, valid till 30 November', maxLength: 1500 },
    ]
  },
  {
    id: 'limits',
    title: 'Limits',
    questions: [
      {
        id: 'never_do', type: 'multi', label: 'The agent must never…', allowOther: true,
        options: [
          { value: 'no_unlisted_prices', label: 'Quote a price that is not in the facts' },
          { value: 'no_discounts', label: 'Promise a discount' },
          { value: 'no_delivery_promises', label: 'Promise a delivery or completion date' },
          { value: 'no_medical_financial_advice', label: 'Give medical or financial advice' },
          { value: 'no_payment_details', label: 'Ask for OTP, card or payment details' },
          { value: 'no_competitors', label: 'Talk about competitors' },
        ]
      },
      {
        id: 'handoff', type: 'radio', label: 'When a customer wants a person', required: true,
        options: [
          { value: 'transfer', label: 'Transfer the call to a number' },
          { value: 'team_callback', label: 'Say the team will call back' },
        ],
        variants: { inbound: { label: 'When a caller wants a person' } }
      },
      { id: 'handoff_phone', type: 'text', label: 'Transfer number (with country code)', placeholder: '+919876543210', showIf: { id: 'handoff', in: ['transfer'] }, maxLength: 20 },
      { id: 'handoff_department', type: 'text', label: 'Department name for the transfer', placeholder: 'e.g. Service Advisor', showIf: { id: 'handoff', in: ['transfer'] }, maxLength: 64 },
    ]
  },
];

const UNIVERSAL_QUESTIONS = UNIVERSAL_QUESTION_GROUPS.flatMap(g => g.questions);
const UNIVERSAL_QUESTION_IDS = new Set(UNIVERSAL_QUESTIONS.map(q => q.id));

const isQuestionVisible = (q, answers) => {
  if (!q.showIf) return true;
  if (q.showIf.includesAny) {
    const raw = answers?.[q.showIf.id];
    const values = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.values) ? raw.values : (typeof raw === 'string' ? [raw] : []));
    return q.showIf.includesAny.some(v => values.includes(v));
  }
  const v = answers?.[q.showIf.id];
  return q.showIf.in.includes(typeof v === 'object' && v ? v.value : v);
};

function resolveQuestion(q, answers = {}) {
  const dir = directionOf(answers) || 'outbound';
  let r = q.variants?.[dir] ? { ...q, ...q.variants[dir] } : q;
  if (q.id === 'use_case') r = { ...r, options: jobOptionsFor(answers) };
  return r;
}

const getQuestionsFor = (answers, questions = UNIVERSAL_QUESTIONS) => questions.map(q => resolveQuestion(q, answers));
const getGroupsFor = (answers) => UNIVERSAL_QUESTION_GROUPS.map(g => ({ ...g, questions: getQuestionsFor(answers, g.questions) }));

function pruneAnswers(answers = {}) {
  let next = answers;
  const set = (id, value) => { if (next === answers) next = { ...answers }; next[id] = value; };

  for (const id of ['use_case', 'success_outcomes']) {
    const raw = answers[id];
    if (raw === undefined || raw === null || raw === '') continue;
    const q = resolveQuestion(UNIVERSAL_QUESTIONS.find(x => x.id === id), answers);
    const allowed = new Set((q.options || []).map(o => o.value));
    const { values, other } = normalizeMulti(raw);
    const kept = values.filter(v => allowed.has(v)).slice(0, q.maxSelections || values.length);
    const changed = !Array.isArray(raw) && typeof raw !== 'object' ? true : kept.length !== values.length;
    if (changed) set(id, packMulti({ values: kept, other }));
  }
  return next;
}

function answerToText(question, answer, answers = null) {
  if (answer === undefined || answer === null) return '';
  const q = answers ? resolveQuestion(question, answers) : question;
  const labelOf = (v) => (q.options || []).find(o => o.value === v)?.label || JOB_BY_ID[v]?.label || v;
  if (q.type === 'multi') {
    const { values, other } = normalizeMulti(answer);
    return [...values.map(labelOf), ...(other ? [String(other)] : [])].filter(Boolean).join('; ');
  }
  if (q.type === 'radio') {
    if (typeof answer === 'object') return answer.other ? String(answer.other) : labelOf(answer.value);
    return labelOf(answer);
  }
  return String(answer).trim();
}

const VAGUE_ANSWER = /(same (job|jobs|thing|as)|as (i|we) (have )?(selected|chosen|mentioned|said)|as (selected|mentioned) above|as above|see above|^\s*(na|n\/a|test|testing|asdf|xyz|nothing|none|ok|okay|-+|\.+)\s*$)/i;

function answerProblem(question, answers) {
  const q = resolveQuestion(question, answers);
  if (!isQuestionVisible(q, answers)) return '';
  const text = answerToText(q, answers?.[q.id]);
  if (!text) return q.required ? 'Please answer this.' : '';
  if ((q.type === 'text' || q.type === 'textarea') && q.rejectVague && VAGUE_ANSWER.test(text)) {
    return 'Please describe it in your own words. The AI uses this to understand your business.';
  }
  if ((q.type === 'text' || q.type === 'textarea') && q.minLength && text.length < q.minLength) {
    return `Please add a little more detail (at least ${q.minLength} characters).`;
  }
  return '';
}

function answerProblems(questions, answers) {
  const out = {};
  for (const q of questions) {
    const msg = answerProblem(q, answers);
    if (msg) out[q.id] = msg;
  }
  return out;
}

function missingRequired(questions, answers) {
  return Object.keys(answerProblems(questions, answers));
}

const USE_CASE_SETUP_MAP = {
  'Sales-Cold calling': { jobIds: ['cold_call'], call_direction: 'outbound', pace: 'consultative', success_outcomes: ['lead_qualified', 'visit_date'], call_reason: 'Calling prospects to introduce dealership offerings and qualify buying interest.' },
  'Sales-offer': { jobIds: ['sales_followup'], call_direction: 'outbound', pace: 'consultative', success_outcomes: ['visit_date', 'callback_time'], call_reason: 'Calling prospective buyers to share active dealership sales offers and invite them for a visit or test drive.' },
  'Sales-lead inquiry': { jobIds: ['sales_followup'], call_direction: 'outbound', pace: 'consultative', success_outcomes: ['visit_date', 'lead_qualified'], call_reason: 'Following up on a customer vehicle inquiry to answer key questions and book a showroom visit.' },
  'Sales-Feedback': { jobIds: ['feedback_survey'], call_direction: 'outbound', pace: 'quick', success_outcomes: ['feedback'], call_reason: 'Collecting post-purchase or showroom visit feedback from recent customers.' },
  'Sales-Lost leads': { jobIds: ['sales_followup'], call_direction: 'outbound', pace: 'consultative', success_outcomes: ['callback_time', 'lead_qualified'], call_reason: 'Re-engaging past sales leads to understand their current buying status and share updated options.' },
  'Free Service': { jobIds: ['service_reminder'], call_direction: 'outbound', pace: 'quick', success_outcomes: ['visit_date', 'confirm_yes_no'], call_reason: 'Reminding customers that their free periodic service is due and helping schedule a workshop slot.' },
  'Paid Service': { jobIds: ['service_reminder'], call_direction: 'outbound', pace: 'quick', success_outcomes: ['visit_date', 'confirm_yes_no'], call_reason: 'Reminding customers about their due paid maintenance service, checking vehicle condition first, and scheduling a workshop appointment.' },
  'Service-Offer': { jobIds: ['service_reminder'], call_direction: 'outbound', pace: 'quick', success_outcomes: ['visit_date', 'callback_time'], call_reason: 'Calling service customers to share active workshop carnival/discount offers with service due reminders and book a visit.' },
  'Service-Lost customer': { jobIds: ['service_reminder'], call_direction: 'outbound', pace: 'quick', success_outcomes: ['visit_date', 'feedback'], call_reason: 'Reconnecting with customers who missed recent service cycles to win them back to the workshop.' },
  'Service-Feedback': { jobIds: ['feedback_survey'], call_direction: 'outbound', pace: 'quick', success_outcomes: ['feedback'], call_reason: 'Collecting customer satisfaction feedback after a completed vehicle service.' },
  'Annual Maintenance': { jobIds: ['renewal_collections'], call_direction: 'outbound', pace: 'quick', success_outcomes: ['payment_commitment', 'callback_time'], call_reason: 'Calling customers whose annual maintenance contract is due for renewal.' },
  'Insurance Renewal': { jobIds: ['renewal_collections'], call_direction: 'outbound', pace: 'quick', success_outcomes: ['payment_commitment', 'callback_time'], call_reason: 'Reminding customers about their upcoming vehicle insurance renewal and sharing renewal benefits.' },
  'Inbound Helpline / Reception': { jobIds: ['inbound_reception', 'inbound_sales', 'inbound_service', 'inbound_support'], call_direction: 'inbound', pace: 'caller_led', success_outcomes: ['need_noted', 'callback_time'], call_reason: 'Answering incoming customer calls across sales, service booking, job status, spare parts, complaints, and safety emergencies.' },
  'Other': { jobIds: ['sales_followup'], call_direction: 'outbound', pace: 'caller_led', success_outcomes: ['info_delivered'], call_reason: 'Calling customers on behalf of the dealership for their requested campaign purpose.' },
};

function inferSetupDefaults(meta = {}, baseAnswers = {}) {
  const oem = String(meta.oem || '').trim();
  const useCase = String(meta.use_case || '').trim();
  const dealerName = String(meta.dealer_name || '').trim();
  const mapped = USE_CASE_SETUP_MAP[useCase] || USE_CASE_SETUP_MAP.Other;
  const industry = oem && oem.toLowerCase() !== 'other' ? 'automobile' : (baseAnswers.industry || 'automobile');
  const defaultDesc = dealerName
    ? `Authorised ${oem && oem !== 'Other' ? `${oem} ` : ''}dealership (${dealerName}) handling ${useCase || 'customer'} calls.`
    : '';

  return {
    call_direction: mapped.call_direction,
    language: 'Hindi',
    voice_gender: 'female',
    tone: 'warm',
    handoff: 'team_callback',
    ...baseAnswers,
    business_name: dealerName || baseAnswers.business_name || '',
    business_description: baseAnswers.business_description || defaultDesc,
    industry,
    use_case: Array.isArray(baseAnswers.use_case) && baseAnswers.use_case.length ? baseAnswers.use_case : mapped.jobIds,
    call_reason: baseAnswers.call_reason || mapped.call_reason,
    success_outcomes: Array.isArray(baseAnswers.success_outcomes) && baseAnswers.success_outcomes.length ? baseAnswers.success_outcomes : mapped.success_outcomes,
    pace: baseAnswers.pace || mapped.pace,
  };
}

module.exports = {
  AGENT_LANGUAGES,
  MAX_JOBS,
  JOBS,
  USE_CASES,
  directionOf,
  industryOf,
  jobOptionsFor,
  normalizeMulti,
  selectedJobs,
  getJob,
  UNIVERSAL_QUESTION_GROUPS,
  UNIVERSAL_QUESTIONS,
  UNIVERSAL_QUESTION_IDS,
  isQuestionVisible,
  resolveQuestion,
  getQuestionsFor,
  getGroupsFor,
  pruneAnswers,
  answerToText,
  answerProblem,
  answerProblems,
  missingRequired,
  USE_CASE_SETUP_MAP,
  inferSetupDefaults,
};
