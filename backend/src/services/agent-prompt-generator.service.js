// Builds a voice agent prompt + greeting by running the voice-agent-builder skill
// (backend/prompts/voice-agent-builder) on the utility LLM, checking it in code, and
// running a critic pass that fixes problems with exact edits.
const fs = require('fs');
const path = require('path');
const { generateText, generateJson, getBuilderModels, getVerifierModels, createUsageTracker } = require('./ai-agent/llm');
const {
  checkPrompt, checkGreeting, checkEngagement, formatIssues, REQUIRED_HEADINGS,
  PROMPT_HARD_LIMIT, PROMPT_TARGET_CHARS,
  RAG_PROMPT_TARGET_CHARS, RAG_PROMPT_SOFT_LIMIT, RAG_PROMPT_SOFT_CONSULTATIVE, RAG_PROMPT_HARD_LIMIT,
  normalizeSpokenBrand
} = require('./ai-agent/prompt-validators');
const { applyEdits } = require('./ai-agent/edit-apply');

const MAX_FIRST_MSG_CHARS = 5000;
const FIRST_MSG_MARKER = '===FIRST_MESSAGE===';
const SECTION_BUDGETS = [600, 900, 700, 900, 1100, 2400, 1800, 1800, 600, 600, 300];
const RAG_SECTION_BUDGETS = [500, 600, 450, 500, 750, 1400, 1000, 650, 400, 400, 200];

const PROMPTS_DIR = path.join(__dirname, '..', '..', 'prompts');
const BUILDER_DIR = path.join(PROMPTS_DIR, 'voice-agent-builder');
const BUILDER_FILES = [
  'SKILL.md',
  'references/real-call-lessons.md',
  'references/vistara-platform.md',
  'references/master-template.md',
  'references/playbooks.md',
  'references/conversation-mechanics.md',
  'references/objection-library.md',
  'references/spoken-form-rules.md',
  'references/sales-craft.md',
  'references/quality-checklist.md'
];

const readSkill = (dir, files) => files
  .map(f => `===== FILE: ${f} =====\n${fs.readFileSync(path.join(dir, f), 'utf8')}`)
  .join('\n\n');

let builderSkillText = null;
function getBuilderSkillText() {
  if (!builderSkillText) builderSkillText = readSkill(BUILDER_DIR, BUILDER_FILES);
  return builderSkillText;
}

let questionBankText = null;
function getQuestionBankText() {
  if (!questionBankText) questionBankText = fs.readFileSync(path.join(BUILDER_DIR, 'references', 'question-bank.md'), 'utf8');
  return questionBankText;
}

const BACKEND_MODE = `You are running the voice-agent-builder skill below inside a backend service. There is no user to talk to: the brief in the user message is the complete intake.

- Mode: Create from answers (or Fix an existing prompt, when the brief includes one).
- Instructions, headings, rules and table labels in English. Only lines the agent speaks are in the call language, in its native script, inside double quotes.
- Use exactly these section headings, in this order, each as a "## " line: ${REQUIRED_HEADINGS.join(' · ')}. Start with one "# " title line. No other "## " headings.
- Length: aim for ${PROMPT_TARGET_CHARS.toLocaleString('en-US')} characters or less; a consultative sale may use up to 15,000 when every sentence adds value. Never over ${PROMPT_HARD_LIMIT.toLocaleString('en-US')}. This is a hard review point: tighten wording and cut repetition, never drop a rule or fact to fit.
- "What You Can and Cannot Do" must match the tools listed in the brief exactly. No other tools exist.
- Do not restate platform rules: no-repeat, script fidelity, date math, and the closing protocol are enforced by the runtime. "Core Rules" holds business-specific rules (pace, honorific style, zero branch phones, day-only scheduling, discovery, facts, offer deadlines, and escalation). The pace line is business-specific: put it in Core Rules cleanly.
- Respect the brief's opening mode ("direct_purpose" / "custom_opener" vs "auto_recommended"): only force a soft permission-only greeting when consultative mode uses "auto_recommended"; when "direct_purpose" is set, confirm the inquiry/service reason immediately in first_message without wasting Turn 0. For sales/outreach agents, enforce silent Model Lock + Fuel Lock and ask only discovery whose answer changes the recommendation or next step.
- In Indic spoken lines, use everyday conversational wording with smooth ".. " breath markers where helpful (never ellipses "..." or "…"), zero digits inside speech, and strictly obey honorificStyle ("ji_only" forbids sir/ma'am titles everywhere).
- No {{tokens}} or {single_brace} tokens anywhere in the prompt. Refer to call-context values by their column labels in words.
- Any business fact not in the brief (and not covered by attached Knowledge Bases) is written as [TO FILL — <what's needed>] or deferred via "Not known — defer cleanly", never invented.
- Run the quality checklist silently and fix every failure before answering.
- Output format: the first line is "${FIRST_MSG_MARKER} <greeting>", then a blank line, then the complete Markdown prompt. No code fences, no commentary.`;

const CONSULTATIVE_RE = /consultative\s+(?:sale|sales)|sales style:\s*consultative/i;
const isIndicLang = (lang) => /hindi|marathi|bengali|gujarati|tamil|telugu|kannada|malayalam|punjabi|odia/i.test(String(lang || ''));
const list = (v) => (Array.isArray(v) ? v : (typeof v === 'string' && v.trim() ? [v] : [])).map(x => String(x).trim()).filter(Boolean);
const field = (v, fallback = 'not given') => (typeof v === 'string' && v.trim()) ? v.trim() : fallback;

const SALES_RE = /(sell|sale|sales|pitch|demo|lead|outreach|realtor|real estate|insurance|admission|counsell|upsell|cross.?sell|बेच|सेल|डेमो|लीड|प्रॉपर्टी|इंश्योरेंस|एडमिशन|विक्री|विक्रय)/i;
const SERVICE_RE = /(service|booking|appointment|reminder|renewal|feedback|support|survey|delivery|सर्विस|बुकिंग|अपॉइंटमेंट|रिमाइंडर|रिन्यूअल|फीडबैक|सपोर्ट|सेवा|भेट|आठवण)/i;

function inferPace(b = {}) {
  const text = [
    b.useCase, b.callReason, b.industry,
    ...(b.successOutcomes || []),
    ...((b.jobs || []).map(j => j.label || j.name || ''))
  ].join(' ');
  if (SALES_RE.test(text)) {
    return 'consultative sale: 2–5 minutes; open with permission, then give the reason and the relevant benefits together in one natural explanation turn ending with one clear interest question that names the product or next step — ask it only once. If interested, bridge to the demo or test drive by saying why trying it beats hearing about it and ask whether they would like to try it (not which day). Then ask only discovery questions that change the recommendation or next step. Ask for the day only after they agree, then the time only if not given. Later turns: 1–3 sentences (about 15–45 words), answer their question first, never repeat the pitch. The first explanation turn may run to about 80 words.';
  }
  if (SERVICE_RE.test(text)) {
    return 'quick service call: 60–90 seconds; confirm the details, book or remind, and close';
  }
  return 'natural: 90 seconds to 3 minutes; follow the customer, do not rush';
}

const isSalesBrief = (b = {}) => SALES_RE.test([
  b.useCase, b.callReason, b.industry,
  ...(b.successOutcomes || []),
  ...((b.jobs || []).map(j => j.label || j.name || ''))
].join(' '));

function normalizeBrief(brief = {}) {
  const pace = brief.pace || '';
  const salesText = [
    brief.useCase || brief.use_case,
    brief.callReason,
    brief.industry,
    ...(Array.isArray(brief.successOutcomes) ? brief.successOutcomes : [])
  ].filter(Boolean).join(' ');
  const consultative = brief.consultative !== undefined
    ? Boolean(brief.consultative) || CONSULTATIVE_RE.test(pace)
    : CONSULTATIVE_RE.test(pace) || (!pace && SALES_RE.test(salesText));
  return {
    agentName: brief.agentName || brief.name || '',
    personaName: brief.personaName || brief.persona_name || '',
    company: brief.company || brief.businessName || '',
    businessDescription: brief.businessDescription || '',
    industry: brief.industry || '',
    useCase: brief.useCase || brief.use_case || '',
    crmUseCase: brief.crmUseCase || brief.useCase || brief.use_case || '',
    jobs: Array.isArray(brief.jobs) ? brief.jobs : [],
    demoBooking: Boolean(brief.demoBooking),
    callPurpose: brief.callPurpose || null,
    callDirection: brief.callDirection || brief.call_direction || 'outbound',
    callReason: brief.callReason || '',
    successOutcomes: list(brief.successOutcomes || brief.goal),
    language: brief.language || 'Hindi',
    additionalLanguages: list(brief.additionalLanguages),
    voiceGender: brief.voiceGender || brief.voice_gender || 'female',
    tone: brief.tone || '',
    pace,
    consultative,
    salesValue: brief.salesValue || '',
    discoveryFocus: brief.discoveryFocus || '',
    meetingMode: brief.meetingMode || '',
    dataColumns: list(brief.dataColumns),
    dataNotes: brief.dataNotes || '',
    greetingVariables: list(brief.greetingVariables),
    flowMode: brief.flowMode === 'script_studio' ? 'script_studio' : (brief.flowMode === 'pasted' ? 'pasted' : 'guided'),
    pastedFlowText: typeof brief.pastedFlowText === 'string' ? brief.pastedFlowText : '',
    pastedFlowGoals: list(brief.pastedFlowGoals),
    flowStages: Array.isArray(brief.flowStages) ? brief.flowStages : [],
    fewShotTurns: Array.isArray(brief.fewShotTurns) ? brief.fewShotTurns : [],
    pricingPolicy: brief.pricingPolicy || '',
    inventorySummary: brief.inventorySummary || '',
    tailoredObjectionsCount: Number(brief.tailoredObjectionsCount || 0),
    customFlowSteps: Array.isArray(brief.customFlowSteps) ? brief.customFlowSteps : [],
    customBranchRules: Array.isArray(brief.customBranchRules) ? brief.customBranchRules : [],
    openingConfig: brief.openingConfig && typeof brief.openingConfig === 'object' ? brief.openingConfig : null,
    persuasionConfig: brief.persuasionConfig && typeof brief.persuasionConfig === 'object' ? brief.persuasionConfig : null,
    noBranchPhones: brief.noBranchPhones !== false,
    honorificStyle: brief.honorificStyle === 'respectful_titles' ? 'respectful_titles' : 'ji_only',
    scheduleDepth: brief.scheduleDepth === 'day_and_time' ? 'day_and_time' : 'day_only',
    languageSwitchPolicy: brief.languageSwitchPolicy === 'auto_mirror' ? 'auto_mirror' : 'confirm_first',
    scheduleRuleNote: brief.scheduleRuleNote || '',
    sttAliases: list(brief.sttAliases),
    unknownTopics: list(brief.unknownTopics),
    hasBookingTool: Boolean(brief.hasBookingTool),
    facts: brief.facts || brief.knowledge || '',
    offers: brief.offers || '',
    neverDo: list(brief.neverDo || brief.guardrails),
    handoff: brief.handoff || '',
    transfers: Array.isArray(brief.transfers) ? brief.transfers : [],
    actions: Array.isArray(brief.actions) ? brief.actions : [],
    knowledgeBases: Array.isArray(brief.knowledgeBases) ? brief.knowledgeBases : [],
    noPriceQuote: Boolean(brief.noPriceQuote),
    deliverables: Array.isArray(brief.deliverables) ? brief.deliverables : [],
    followUps: Array.isArray(brief.followUps) ? brief.followUps : [],
    notes: brief.notes || '',
    existingPrompt: brief.existingPrompt || '',
    existingGreeting: brief.existingGreeting || '',
    transcripts: brief.transcripts || ''
  };
}

function formatBrief(rawBrief, { feedback = '' } = {}) {
  const b = normalizeBrief(rawBrief);
  const consultative = b.consultative || CONSULTATIVE_RE.test(b.pace);
  const englishRule = `The prompt itself is written in English: every instruction, heading, rule and table label. Only the quoted lines the agent speaks are in ${b.language}, in its native script.`;
  const tools = [
    '- end_call (always available)',
    ...(b.knowledgeBases.length ? [`- search_knowledge_base(query): searches attached knowledge base(s) (${b.knowledgeBases.map(k => k.name).join(', ')}) for detailed facts, pricing, FAQs and policies during the call`] : []),
    ...b.transfers.map(t => `- transfer_call → department "${t.label || t.name}"${t.when ? ` (use when: ${t.when})` : ''}`),
    ...b.actions.map(a => `- ${a.name}: ${a.description || ''}`)
  ];
  const openingMode = b.openingConfig?.mode || 'auto_recommended';
  const greetingInstruction = openingMode === 'custom_opener' && b.openingConfig?.customLine
    ? `- Greeting: preserve owner custom opener ("${b.openingConfig.customLine}"), <= 25 words in ${b.language} native script, safe if {{customer_name}} is removed, numbers in words.`
    : openingMode === 'direct_purpose'
      ? `- Greeting (Direct Purpose Hook): greet by {{customer_name}} (optional-safe), state ${b.company} + persona name and immediately mention the exact inquiry/service/offer reason + first easy question inside first_message (no Turn 0 "am I speaking to...?" or permission-only gate).`
      : consultative
        ? (b.callDirection === 'inbound'
          ? '- Greeting: answer the phone for the business and ask how you can help. Do not ask for permission to talk; the customer called you.'
          : '- Greeting: soft permission opening only. Name + company + "क्या अभी एक मिनट बात हो सकती है?" Do not mention the product, service, use case, demo or reason in the greeting. The first turn after they agree states the reason and one value point. Keep it under 22 words.')
        : (b.callDirection === 'inbound'
          ? ''
          : '- Greeting: name + company + one specific detail from the call data or call reason (product, vehicle, order, service, date or status) + one easy question. If the detail is empty, use a natural fallback ("your vehicle", "your order", "your service") and never invent a value. Do not open with only "am I speaking with X?" or only "can I have a minute?".');

  const lines = [
    englishRule,
    '',
    'Build the voice agent prompt and greeting from this brief.',
    '',
    '## Business',
    `- Company: ${field(b.company)}`,
    `- What it does: ${field(b.businessDescription)}`,
    `- Industry: ${field(b.industry)}`,
    '',
    '## The agent',
    `- Agent record name: ${field(b.agentName)}`,
    `- Name the agent introduces itself with: ${field(b.personaName, 'not given — pick a simple, common first name that fits the language and voice gender')}`,
    `- Voice gender: ${field(b.voiceGender, 'female')}`,
    `- Tone: ${field(b.tone, 'warm and polite')}`,
    greetingInstruction,
    '- Engine: traditional (Sarvam text model with speech-to-text and text-to-speech; spelling, everyday spoken register, and `.. ` breath pauses without ellipses matter)',
    `- Main call language (spoken lines): ${b.language}`,
    `- Other languages it may switch to: ${b.additionalLanguages.length ? b.additionalLanguages.join(', ') : 'none'}`,
    b.greetingVariables.length
      ? `- Optional dynamic placeholders enabled specifically for first_message: ${b.greetingVariables.map(v => `{{${v}}}`).join(', ')} (only use inside first_message where omission/empty value keeps the grammar intact; never put {{tokens}} in system_instruction).`
      : '',
    '',
    '## Humanized Speaking & Scheduling Controls',
    b.honorificStyle === 'ji_only'
      ? '- Customer addressing: use polite "जी" ONLY in Hindi/Indic calls (never say "सर", "मैम", "sir", or "ma\'am" anywhere, including language-check or wait lines).'
      : '- Customer addressing: use respectful "जी / सर / मैम" naturally when clear.',
    b.scheduleDepth === 'day_only'
      ? '- Appointment / visit scheduling: ask ONLY the preferred visit day with an open question (never ask arrival time, morning/evening options, or suggest "कल / परसों" ahead of the caller; accept time silently only if caller volunteers it).'
      : '- Appointment / visit scheduling: ask preferred visit day first as an open question, then ask preferred time separately on the next turn without giving fixed options ahead of caller.',
    b.noBranchPhones
      ? '- Zero Branch Phone Numbers: NEVER include, quote, or invent any showroom/workshop phone number inside system_instruction or spoken lines; always offer a dealership team callback for hours, exact quotes, or follow-ups.'
      : '',
    b.additionalLanguages.length
      ? (b.languageSwitchPolicy === 'confirm_first'
        ? '- Language Switch Policy (Confirm First): stay in main language on short "Ok / Yes / Thank you" words; once caller speaks a full sentence in an enabled secondary language, ask one short confirmation check before switching and locking the new language.'
        : '- Language Switch Policy (Auto Mirror): switch smoothly to the customer\'s enabled secondary language when they speak a full sentence in it.')
      : '',
    b.scheduleRuleNote ? `- Weekly-off date protection: ${b.scheduleRuleNote}` : '',
    '',
    '## The call',
    b.jobs.length > 1
      ? `- Jobs this one agent handles (${b.jobs.length}): ${b.jobs.map(j => j.label).join('; ')}`
      : `- Job: ${field(b.jobs[0]?.label || b.useCase)}`,
    `- Direction: ${b.callDirection === 'inbound' ? 'INBOUND — customers call the agent. There is no customer sheet: only the caller\'s phone number is known. The greeting answers the phone for the business and asks how it can help.' : 'outbound — the agent calls customers from a campaign sheet.'}`,
    b.callDirection === 'inbound'
      ? `- Why customers usually call / what the agent should do for them: ${field(b.callReason)}`
      : `- Why the agent is calling / what the customer already knows: ${field(b.callReason)}`,
    b.jobs.length > 1 && b.callDirection === 'inbound'
      ? '- Several jobs, inbound: find out the caller\'s need from what they say first (ask one open question only if it is not clear), then follow that job\'s sub-flow. Write one "### <job>" block per job under "## Call Flow". No job is a gate before another.'
      : '',
    b.callPurpose
      ? `- Several jobs, outbound: every campaign row has a "${b.callPurpose.column}" value saying which job this call is for (${b.callPurpose.values.map(v => `"${v}"`).join(', ')}). Pick the matching "### <job>" sub-flow under "## Call Flow" from that value. The greeting is shared by every job, so it gives who is calling and the company and ends with an easy question that fits all jobs; the first turn of each sub-flow then states that job's reason. Never speak the raw purpose value.`
      : '',
    `- A successful call means: ${b.successOutcomes.length ? b.successOutcomes.join('; ') : 'not given'}`,
    `- Call pace: ${b.pace || inferPace(b)}`,
    consultative
      ? `- Sales style: consultative relationship-first. ${b.callDirection === 'inbound' ? 'After the greeting, answer their need and give the relevant benefits together in one explanation turn.' : 'The greeting only asks for one minute. After they agree, give the reason and the relevant benefits together in ONE natural explanation turn (from the value points and facts below, in ordinary spoken sentences), ending with one clear interest question that names the product, vehicle or next step; do not repeat the permission question.'} Ask that interest question only once. If they are interested, bridge to the demo or test drive by saying why trying it beats hearing about it on a call, and ask whether they would like to try it (only when not already asked above); do NOT ask which day in that bridge turn. Then ask only discovery questions whose answer changes the recommendation or the next step, one at a time, acknowledging each answer briefly. Ask for the day only after they agree, then the time only if not already given. Read back the day, its date and any time, and close warmly saying the team will call to confirm.`
      : '',
    b.salesValue ? `- Value to explain (use these, not adjectives): ${b.salesValue}.` : '',
    b.discoveryFocus ? `- Discovery focus: ${b.discoveryFocus}. Ask only the missing ones whose answer changes the recommendation or the next step, one at a time.` : '',
    b.meetingMode === 'team_callback'
      ? '- Meeting close: only after they agree to the demo or visit, ask which day suits them or a time window; say the team will call to fix the meeting. Never say the meeting is booked or confirmed.'
      : b.meetingMode === 'direct_demo'
        ? '- Meeting close: only after they agree to the demo or visit, agree the day the customer chooses, read back the day, date and time, and say the team will confirm the slot and send the link. Never say booked or confirmed.'
        : b.meetingMode === 'details_first'
          ? '- Meeting close: offer the details first; if they want a meeting, ask which day suits them and say the team will call to fix it.'
          : '',
    isSalesBrief(b)
      ? '- Discovery: include only targeted questions whose answer changes the recommendation or the next step, in the sales job only. There is no minimum count.'
      : '',
    '',
    '## Call data (campaign sheet columns, arrive in [ACTIVE CALL CONTEXT] by these labels)',
    b.dataColumns.length ? b.dataColumns.map(c => `- ${c}`).join('\n') : '- Only Customer Name and Customer Phone',
    b.dataNotes ? `- Usage & empty-value fallback rules per column: ${b.dataNotes}` : '',
    b.dataColumns.length > 2 ? '- Prompt rule: weave non-empty call-context values naturally into Turn 1 / discovery in "## Call Flow" by column label (never write {braces} or {{tokens}} inside system_instruction), and always apply the fallback phrase when empty or "NA".' : '',
    '',
    '## Tools the agent really has (nothing else exists)',
    tools.join('\n'),
    b.transfers.length === 0 ? '- No transfer is configured: the agent cannot connect the caller to a person.' : '',
    '',
    '## Post-call records (extract from the conversation or existing call data; only ask the owner-required missing details in the flow)',
    b.deliverables.length ? b.deliverables.map(d => `- ${d.question}${d.options ? ` (${d.options})` : ''}`).join('\n') : '- none',
    '',
    '## Facts the agent may state (only these)',
    field(b.facts, b.knowledgeBases.length ? 'none inline — rely on search_knowledge_base for detailed facts below' : 'none given'),
    ...(b.knowledgeBases.length ? [
      '',
      '## Attached Knowledge Bases (searched on demand via search_knowledge_base — do NOT emit [TO FILL] for topics covered here)',
      ...b.knowledgeBases.map(kb => {
        const hint = kb.usage_hint ? ` — ${kb.usage_hint}` : '';
        const topics = Array.isArray(kb.section_titles) && kb.section_titles.length
          ? ` | Covered sections: ${kb.section_titles.slice(0, 12).join(', ')}`
          : '';
        return `- ${kb.name} [${kb.source_type}, ${kb.chunk_count || 0} chunks]${hint}${topics}`;
      })
    ] : []),
    '',
    '## Current offers (with end dates)',
    field(b.offers, 'none'),
    '',
    '## Must never say or do',
    b.neverDo.length ? b.neverDo.map(x => `- ${x}`).join('\n') : '- nothing extra given',
    '',
    '## Hand-off to a human',
    field(b.handoff, 'not given')
  ];
  if (b.followUps.length) {
    lines.push('', '## Answers to follow-up questions');
    b.followUps.forEach(f => lines.push(`- ${f.label || f.question || f.id}: ${Array.isArray(f.answer) ? f.answer.join(', ') : field(String(f.answer ?? ''), 'not answered')}`));
  }

  if (b.flowMode === 'script_studio' && (b.flowStages.length || b.fewShotTurns.length)) {
    lines.push('', '## Compiled State Flow Stages (Non-Linear Telephony Transitions — Keep Natural & Interrupt-Safe)');
    lines.push('- Listen closely to what the customer is actually asking or objecting to; answer their exact question/concern first via search_knowledge_base before advancing to the next uncovered stage.');
    lines.push('- If the caller asks something outside the script/KB, never deflect robotically — acknowledge warmly and promise team confirmation.');
    if (!b.noPriceQuote) {
      lines.push('- Adaptive Data-Grounded Pricing Rule: If price details for the requested vehicle/service exist in attached Knowledge Bases or Facts You Can Use, quote ONLY those exact verified numbers in spoken words — give headline Base On-Road & Discounted Final Total in one crisp sentence first, and share full column breakup (Ex-Showroom, Insurance, RTO, Accessories, Helmet, Discount) only if asked. If an unlisted model or unquoted price is asked, defer honestly to advisor callback.');
    }
    if (b.inventorySummary) {
      lines.push(`- Dealership Lineup Scope: ${b.inventorySummary}`);
    }
    b.flowStages.forEach((st, idx) => {
      const parts = [
        `Stage ${idx + 1} (${st.title})`,
        `Goal: ${st.goal}`,
        st.condition ? `When: ${st.condition}` : '',
        st.onYesNext ? `If Yes -> ${st.onYesNext}` : '',
        st.onNoNext ? `If No -> ${st.onNoNext}` : '',
        st.spokenSample ? `Natural Cue: "${st.spokenSample}"` : ''
      ].filter(Boolean);
      lines.push(`- ${parts.join(' | ')}`);
    });

    if (b.fewShotTurns.length) {
      lines.push('', '## Golden Few-Shot Dialogue Anchors (Sarvam 105B Pattern — Keep <=18 Words, Zero Digits, Native Script)');
      b.fewShotTurns.forEach((turn, idx) => {
        lines.push(`- Anchor ${idx + 1} [${turn.stage || 'Call'}]: Caller "${turn.customerSays}" -> Agent "${turn.idealAgentReply}"`);
      });
    }
  } else if (b.flowMode === 'pasted' && (b.pastedFlowGoals.length || b.pastedFlowText)) {
    lines.push('', '## Owner Pasted Conversation Flow (Follow Sequence Naturally — Translate Spoken Lines to Compliant Native Script)');
    lines.push('- Keep the agent speaking naturally in everyday native script (never digits, no leaked phone numbers, obey honorificStyle & scheduleDepth). Skip already-answered topics and answer caller interruptions/objections immediately using search_knowledge_base.');
    if (b.pastedFlowGoals.length) {
      b.pastedFlowGoals.forEach((stepLine, idx) => {
        lines.push(`- Stage ${idx + 1}: ${stepLine}`);
      });
    } else {
      lines.push(`- Flow outline: ${b.pastedFlowText.slice(0, 1200)}`);
    }
  } else if (b.customFlowSteps.length) {
    const style = b.persuasionConfig?.conversationStyle || 'adaptive_persuasive';
    lines.push('', '## Conversation Goals & Adaptive Flow (Natural Human Order — Not a Rigid Script)');
    lines.push(`- Calling style: ${style === 'caller_led' ? 'Caller-led support (answer caller needs first, zero push)' : style === 'quick_direct' ? 'Quick & direct (crisp 2-3 turn confirmation)' : 'Human & consultative persuasive (listen first, adapt dynamically, never recite lines mechanically)'}.`);
    lines.push('- Adaptive rule: treat these as flexible conversation goals, NOT a strict IVR script. If the caller asks about a later goal early (e.g. Sunday hours, slot, price, or a specific model), answer immediately using search_knowledge_base if factual, mark that goal satisfied internally, and transition naturally to the remaining uncovered goals.');
    b.customFlowSteps.forEach((step, idx) => {
      const parts = [
        `Goal ${idx + 1} — ${step.title}`,
        step.goal ? `Cover: ${step.goal}` : '',
        step.sayHint ? `Natural spoken cue (adapt freely into <=15 words native script without digits): "${step.sayHint}"` : ''
      ].filter(Boolean);
      lines.push(`- ${parts.join(' | ')}`);
    });
  }

  if (b.tailoredObjectionsCount > 0 && b.knowledgeBases.length) {
    lines.push('', `## Dealership Objection Playbook in Knowledge Base (${b.tailoredObjectionsCount} OEM/Dealer-Adapted Scenarios Indexed)`);
    lines.push('- Whenever the caller raises objections (cost, local mechanic, online cheaper quote, EMI, competitor brand, lapsed policy, parts discount, or special situation), call search_knowledge_base to retrieve the approved dealership response before replying.');
  }

  if (b.persuasionConfig?.askReasonOnNo) {
    const langLower = String(b.language || '').toLowerCase();
    const reasonCue = langLower.includes('english')
      ? (b.persuasionConfig.reasonCheckEnglish || b.persuasionConfig.reasonCheckHindi)
      : langLower.includes('hindi') || langLower.includes('hinglish')
        ? (b.persuasionConfig.reasonCheckHindi || b.persuasionConfig.reasonCheckEnglish)
        : (b.persuasionConfig.reasonCheckCustomLang || b.persuasionConfig.reasonCheckHindi || b.persuasionConfig.reasonCheckEnglish);
    const empathizeCue = b.honorificStyle === 'ji_only' ? 'समझ गई जी' : 'समझ गई सर';
    lines.push('', '## Human Persuasion & Soft-"No" Protocol');
    lines.push('- Do NOT terminate the call on the caller\'s first vague "no", "not interested", or hesitation ("abhi nahi", "soch kar bataunga", "mehenga hai").');
    if (reasonCue) {
      lines.push(`- Step 1 (Polite Open Reason Check): If they have not given a clear reason yet, acknowledge warmly and ask ONE short open question (<= 14 words, NO either/or options): "${reasonCue}".`);
    }
    lines.push(`- Step 2 (Empathize + 1 Concrete Benefit + Easy Next Step): Listen to their actual worry, validate briefly ("${empathizeCue}"), address it with ONE concrete dealership fact or KB benefit, and offer one low-friction step (e.g. test drive, free checkup, or team callback).`);
    if (Array.isArray(b.persuasionConfig.tacticRules) && b.persuasionConfig.tacticRules.length) {
      b.persuasionConfig.tacticRules.forEach(rule => lines.push(`- Objection tactic: ${rule}`));
    }
    if (b.persuasionConfig.customObjectionNote) {
      lines.push(`- Extra dealership persuasion note: ${b.persuasionConfig.customObjectionNote}`);
    }
    lines.push('- Step 3 (Hard Exit Always Wins): Close immediately and respectfully ONLY on explicit DNC ("dobara mat call karna"), driving/busy callback request, already bought/serviced elsewhere (warm congrats + close), or a clear 2nd refusal after your gentle persuasion attempt.');
  }

  if (b.customBranchRules.length) {
    lines.push('', '## Conditional Call Branches (IF / THEN — embed data branches in Call Flow and customer objection branches in When Things Go Off Script)');
    b.customBranchRules.forEach((br) => {
      const tag = br.kind === 'data_field' ? 'IF Lead Call Data' : 'IF Customer Says';
      lines.push(`- ${tag}: "${br.trigger}" -> THEN: ${br.action}`);
    });
  }

  if (b.sttAliases.length) {
    lines.push('', '## Dynamic STT & Phonetic Recognition Hints (Embed briefly in Facts You Can Use)');
    b.sttAliases.forEach(h => lines.push(`- ${h}`));
  }

  if (b.unknownTopics.length) {
    lines.push('', '## Not Known — Never Invent or Quote (Add clean deferral rule)');
    b.unknownTopics.forEach(u => lines.push(`- ${u}`));
  }

  const hasPromptFeedback = Array.isArray(b.followUps) && b.followUps.some(f => /^Feedback Q\d+/i.test(f.label || ''));
  const rules = [
    '- Multi-question turns (U4): answer EVERY question the caller asked in one turn concisely (calling search_knowledge_base for KB facts); never drop sub-questions or blanket-defer the whole turn.',
    '- Barge-in & Wait (U6): on "रुको / एक मिनट / wait", emit ONLY a brief cue ("जी, बताइए।") and stop without resuming unfinished lines.',
    b.crmUseCase && /paid service/i.test(b.crmUseCase)
      ? '- Paid Service craft: start with vehicle-health discovery ("आपकी गाड़ी कैसी चल रही है?"), pick ONE unused benefit from the 7-angle Value Bank matching their reply, and state honestly that team confirms estimate before work.'
      : b.crmUseCase && /service-offer/i.test(b.crmUseCase)
        ? '- Service-Offer Carnival craft: clearly separate percentage discount on labour/services from parts/spare-parts exclusions, state the exact offer end date, and keep speech concise.'
        : b.crmUseCase && /annual maintenance/i.test(b.crmUseCase)
          ? '- Annual Maintenance (AMC) craft: keep total call crisp (~60-75s), explain smart-card terms honestly as a paid plan, and shortcut immediately to service booking if caller is already a member.'
          : b.crmUseCase && /insurance/i.test(b.crmUseCase)
            ? '- Insurance Renewal craft: handle lapsed policies calmly without fear tactics, reconcile wrong expiry dates respectfully in CRM notes, address "online cheaper" via equal IDV & add-ons without matching prices, and remind RC + old policy copy.'
            : b.crmUseCase && /feedback/i.test(b.crmUseCase)
              ? '- CSAT Feedback craft: include driver/family check before exit if caller says someone else visited, escalate any safety defect urgently ("जाँच होने तक न चलाएँ"), keep happy vs complaint closings distinct, and allow mixed complaint+rating.'
              : b.crmUseCase && /inbound/i.test(b.crmUseCase)
                ? '- Inbound Helpline craft: prioritize Safety/Breakdown (112) > Upset Complaint > Service Booking > Delay/Bill > Sales Enquiry > Parts/Finance/RC; never turn support/parts callers into sales pitches.'
                : b.crmUseCase && /sales/i.test(b.crmUseCase)
                  ? '- Dealership Sales craft: obey Model Lock & Fuel Lock silently once buyer states a choice, zero filler usage questions, congratulate warmly if bought elsewhere, and never lie that a cold-list caller enquired.'
                  : '',
    b.knowledgeBases.length
      ? '- Because Knowledge Bases are attached, keep "Facts You Can Use" short (anchor facts & guardrails only) and instruct the agent to call search_knowledge_base(query) whenever the caller asks about branch addresses, open days/timings, model availability/prices, offer T&Cs, service inclusions, or FAQs.'
      : '',
    hasPromptFeedback
      ? '- For Feedback calls, ask the listed feedback questions one at a time in natural spoken words, follow any specified negative-rating escalation rule, and use search_knowledge_base if the customer asks a policy or remedy question.'
      : '',
    `- The greeting must name the business ("${field(b.company, 'the company')}") in the call language's script, and the prompt's "what the greeting already said" must match the greeting exactly.`,
    '- Preserve every supplied time, amount, date, range, unit and address exactly in Facts You Can Use. Use words in spoken lines (9:30 is half past nine, not nine). Keep the offer deadline year and the distinction between "before" and "through".',
    '- For relative offsets, compute today+N once in IST and keep that weekday/date consistent for the whole call. Never close by noting a specific time the caller did not validly give inside the stated hours.',
    '- If the facts give opening days or hours, any booking or visit step must refuse closed days and out-of-hours times only when the caller\'s answer breaks it.',
    '- When a day is part of success, the closing repeats the day the caller chose and its date, and the time, in words. Ask with an open question ("which day suits you?"), never a yes/no question.',
    '- If the Customer Name line holds a real person\'s name, the agent uses it and never asks for the name. Only the word "Customer", empty or gibberish means unknown.',
    b.callDirection !== 'inbound'
      ? '- Outbound Identity Lock (HARD): Never ask the customer to repeat their name or phone number on an outbound call when Customer Name or the dialed number is already in context, unless the caller explicitly says wrong number or someone else.'
      : '',
    '- Anti-repetition & Natural Tone: Never repeat the same acknowledgment phrase (such as "समझ गई") on consecutive turns. Use everyday spoken language — never formal/translated words like "यात्रा में होने की वजह से" (say "बाहर होने की वजह से" instead).',
    '- Formatting inside "## Core Rules": Put every rule on its own separate bullet line starting with "- ". Never jam multiple sentences together without spaces or newlines (never ".Ask" or ".Health").',
    isIndicLang(b.language)
      ? `- In spoken lines write the business and brand names in ${b.language} script (phonetic spelling), and list them in the pronunciation list.`
      : '',
    isIndicLang(b.language)
      ? `- In "How You Speak", state a register rule for ${b.language}: simple, everyday spoken words. Never literary, Sanskritised, official or dictionary-style words.`
      : '',
    `- Answer first; re-ask the pending step only while it is still pending, and never a third time. End when the goal is done or the customer clearly refuses.`,
    b.transfers.length
      ? '- When the caller asks for a person and the route is clear, transfer directly. Say the short hold line and transfer_call in the same turn.'
      : '- No transfer exists. First request for a person: one honest line that a team member will call them back, with no goal question in that turn. Second request: polite closing line and end_call.',
    '- Complaint or anger: let them finish, name their issue in their own words, and apologise once. No pitch or goal question.',
    '- Never add a business rule, policy, fee, closed day, condition or consequence that is not in the facts or the owner\'s answers.',
    '- Never guess: "Facts You Can Use" ends with a "Not known — never say yes or no" list for common caller questions not covered by the facts or attached knowledge bases.',
    '- Never confirm availability: no line says a slot, seat, car, technician, room or visit is available, booked or confirmed. Say the request is noted and the team will confirm.',
    '- When asked whether you are a bot or AI, say plainly in one short line that you are an AI assistant, then stop.',
    '- Number the steps of every flow consecutively (1, 2, 3…); every "go to step N" points to a step that exists.',
    b.additionalLanguages.length
      ? `- After a language switch, every line is said in the new language, including scripted closings and goodbyes (give each closing line also in ${b.additionalLanguages.join(' and ')}).`
      : '',
    b.callDirection !== 'inbound'
      ? '- ENGAGEMENT: after the greeting (and permission, on a consultative sale), state one specific detail from the call data or call reason, then give the reason and relevant benefits before asking for commitment.'
      : '',
    b.callDirection !== 'inbound'
      ? '- READY BRANCHES: distinguish busy and open to a callback, a clear refusal, do-not-call, already done, wrong number and cannot hear.'
      : ''
  ];
  if (b.callDirection === 'inbound') {
    rules.push(
      '- INBOUND: the greeting answers the phone for the business and asks how it can help. Do not use {{customer_name}} in an inbound greeting.',
      '- INBOUND: leave out outbound-only situations (voicemail, "already bought elsewhere", busy-callback scripts).'
    );
  }
  lines.push('', '## Rules for this agent', ...rules.filter(Boolean));
  if (b.notes) lines.push('', '## Other notes', b.notes);
  if (b.existingPrompt) {
    lines.push('', '## Existing prompt to fix (keep real business data and hard constraints)', '<<<EXISTING_PROMPT', b.existingPrompt, 'EXISTING_PROMPT>>>');
    if (b.existingGreeting) lines.push('', 'Existing greeting:', b.existingGreeting);
  }
  if (b.transcripts) lines.push('', '## Recent call transcripts (evidence of how the current prompt behaves)', b.transcripts);
  if (feedback) lines.push('', '## Your previous attempt failed these checks — fix every one', feedback);
  lines.push('', `${englishRule} Start with the ${FIRST_MSG_MARKER} line.`);
  return lines.filter(l => l !== '').join('\n').replace(/\n## /g, '\n\n## ');
}

function splitFirstMessage(text) {
  const match = text.match(new RegExp(`^\\s*${FIRST_MSG_MARKER}[ \\t]*(.*)\\n`));
  if (!match || !match[1].trim()) throw new Error('reply missing first message line');
  return {
    systemInstruction: text.slice(match[0].length).trim(),
    firstMessage: match[1].trim().replace(/^["“]|["”]$/g, '').trim()
  };
}

async function compressSections(prompt, { signal, usage, ragMode = false, consultative = false } = {}) {
  const budgets = ragMode ? [...RAG_SECTION_BUDGETS] : [...SECTION_BUDGETS];
  if (ragMode && consultative) budgets[5] = 1800; // Call Flow allowance for consultative discovery
  const parts = prompt.split(/\n(?=## )/);
  const compressed = await Promise.all(parts.map(async (part) => {
    const heading = part.split('\n')[0].replace(/^##\s*/, '').trim().toLowerCase();
    const idx = REQUIRED_HEADINGS.findIndex(h => h.toLowerCase().replace(/[’']/g, "'") === heading.replace(/[’']/g, "'"));
    if (idx < 0 || (!ragMode && REQUIRED_HEADINGS[idx] === 'Facts You Can Use')) return part;
    const budget = budgets[idx];
    if (part.length <= budget * 1.15) return part;
    const extraRagNote = ragMode && REQUIRED_HEADINGS[idx] === 'Facts You Can Use'
      ? ' Because Knowledge Bases are attached, keep only short anchor facts, search_knowledge_base instructions, and the Not known deferral line — do NOT duplicate KB pricing/addresses/timings.'
      : '';
    try {
      const { text } = await generateText({
        system: `You tighten one section of a voice agent system prompt. Keep every rule, exit, fact and [TO FILL] marker; cut repetition and filler words.${extraRagNote} Instructions stay in English; quoted spoken lines stay exactly in their original language and script. Return only the section, starting with its heading line.`,
        user: `Rewrite this section to under ${budget} characters.\n\n${part}`,
        models: getBuilderModels(),
        temperature: 0.2,
        maxOutputTokens: 4096,
        thinkingBudget: 512,
        timeoutMs: 120000,
        signal,
        usage,
        label: 'compress'
      });
      const body = text.split('\n');
      while (body.length && /^\s*#{1,4}\s/.test(body[0])) body.shift();
      const next = `${part.split('\n')[0]}\n${body.join('\n')}`;
      return next.length < part.length ? next : part;
    } catch (err) {
      console.warn(`[AGENT PROMPT GEN] compress failed: ${err.message}`);
      return part;
    }
  }));
  return compressed.join('\n');
}

const CRITIC_SCHEMA = {
  type: 'OBJECT',
  properties: {
    issues: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          severity: { type: 'STRING', enum: ['high', 'medium', 'low'] },
          problem: { type: 'STRING' },
          quote: { type: 'STRING' }
        },
        required: ['severity', 'problem']
      }
    },
    prompt_edits: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { find: { type: 'STRING' }, replace: { type: 'STRING' } },
        required: ['find', 'replace']
      }
    },
    greeting_replacement: { type: 'STRING' }
  },
  required: ['issues', 'prompt_edits']
};

const CRITIC_SYSTEM_V2 = `You are the quality reviewer for voice agent prompts on the Vistara platform. Review the draft against the brief and the builder skill, then fix what fails with exact find/replace edits. Work through these checks in order.

1. FACTS: match the brief exactly, including numeric scale, units, tiers, deadline year and whether the deadline day is included. Preserve the latest confirmed owner answers. No invented facts, locations, or unknown/[TO FILL] entries that repeat a confirmed answer.
2. GREETING: names the business, matches the persona and reason in the prompt, contains no {{tokens}}, and does not ask a question the flow immediately repeats. If opening mode is "direct_purpose" or "custom_opener", verify it delivers the direct purpose/custom wording cleanly instead of forcing a permission gate; otherwise for consultative sales use name + company + soft permission.
3. FLOW: each stage has one clear next step; no re-asking an answered question or restarting the pitch after an objection.
4. DISCOVERY: ask only missing details that apply to the selected job and whose answer changes the recommendation or the next step (Zero Filler Discovery + Model/Fuel Lock).
5. PACE: the draft states a pace that matches the brief and does not contradict it.
6. HONESTY: no promise or action without a tool; no invented confirmation or fake booking ("विज़िट पक्की कर दी" without a booking tool); zero branch phone numbers when noBranchPhones is set.
7. OBJECTIONS: price, discount, busy, soft hesitation, and not-interested each get an empathetic check or one deferral, then move on.
8. LANGUAGE: spoken lines are in the call language and native script, everyday register, smooth ".. " pauses, numbers in words, honoring ji_only vs respectful_titles and confirm_first vs auto_mirror.
9. PLATFORM RULES: do not restate shared rules or reference call fields that do not exist. Honour day_only scheduling (do not ask arrival time proactively) and keep calendar dates separate from weekly-off weekday logic.
10. CONTRADICTIONS: no rule forbids a line the prompt itself tells the agent to say (and no closing starts with banned stock words like "ठीक है / अच्छा"); no absolute "the call ends only on…" that contradicts the exits.
11. LENGTH: in RAG-First mode keep under 7,500 chars (hard cap 10,000); otherwise under 10,000 chars (15,000 consultative).
12. SAFETY: no unsafe claims, no fear-based retention, no guessing gender, no fake professional persona.

Return JSON:
- issues: severity high/medium/low, problem, short quote.
- prompt_edits: exact find/replace edits for high and medium issues. "find" must match exactly one place. Keep headings unchanged. Keep the language and script of spoken lines. At most 12 edits.
- greeting_replacement: only if the greeting itself fails; otherwise an empty string.
If the draft is good, return empty issues and edits.`;

async function critique({ brief, prompt, greeting, codeIssues, signal, usage }) {
  const ragMode = Array.isArray(brief?.knowledgeBases) && brief.knowledgeBases.length > 0;
  const ragLengthNote = ragMode
    ? '\n\nRAG-FIRST MODE: Knowledge Bases are attached. Keep the total prompt compact (target 3,500–5,500 characters; never dump KB pricing/addresses/timings inline; ensure search_knowledge_base is instructed).'
    : '';
  const user = [
    '## Brief',
    formatBrief(brief),
    '',
    '## Code checks that failed (must be fixed)',
    codeIssues || 'none',
    '',
    '## Draft greeting',
    greeting,
    '',
    '## Draft prompt',
    '<<<DRAFT',
    prompt,
    'DRAFT>>>'
  ].join('\n');
  const request = {
    system: `${CRITIC_SYSTEM_V2}${ragLengthNote}\n\n${getBuilderSkillText()}`,
    user,
    schema: CRITIC_SCHEMA,
    temperature: 0.1,
    maxOutputTokens: 12000,
    signal,
    usage,
    label: 'critic'
  };
  try {
    const { data } = await generateJson({ ...request, models: getVerifierModels().slice(0, 1), thinking: true, timeoutMs: 360000 });
    return data || { issues: [], prompt_edits: [] };
  } catch (err) {
    if (err?.message === 'aborted' || signal?.aborted) throw err;
    console.warn(`[AGENT PROMPT GEN] critic with reasoning failed (${err.message}); retrying without reasoning`);
    const { data } = await generateJson({ ...request, models: getVerifierModels().slice(0, 1), thinking: false, timeoutMs: 180000, label: 'critic-fast' });
    return data || { issues: [], prompt_edits: [] };
  }
}

function runChecks(prompt, greeting, b, draftLimit = PROMPT_HARD_LIMIT) {
  const ragMode = Array.isArray(b.knowledgeBases) && b.knowledgeBases.length > 0;
  const allowedGreetingVars = [
    ...(Array.isArray(b.dataColumns) ? b.dataColumns : []),
    ...(Array.isArray(b.greetingVariables) ? b.greetingVariables : [])
  ];
  const allowedTransferPhones = (b.transfers || []).map(t => t.phone).filter(Boolean);
  const p = checkPrompt(prompt, {
    language: b.language,
    structure: 'new',
    additionalLanguages: b.additionalLanguages,
    ragMode,
    noPriceQuote: Boolean(b.noPriceQuote),
    noBranchPhones: Boolean(b.noBranchPhones),
    allowedTransferPhones,
    honorificStyle: b.honorificStyle || 'ji_only',
    scheduleDepth: b.scheduleDepth || 'day_only',
    hasBookingTool: Boolean(b.hasBookingTool)
  });
  if (prompt.length > draftLimit && !p.errors.some(e => e.code === 'too_long')) {
    p.errors.push({ code: 'too_long', message: `Keep the draft at or below ${draftLimit.toLocaleString('en-US')} characters; the remaining space is for the owner's exact terms.` });
  }
  const g = checkGreeting(greeting, {
    language: b.language,
    allowedVariables: allowedGreetingVars,
    direction: b.callDirection,
    consultative: b.consultative,
    openingMode: b.openingConfig?.mode || 'auto_recommended'
  });
  const e = checkEngagement({ systemInstruction: prompt, firstMessage: greeting, direction: b.callDirection, consultative: b.consultative });
  const greetingTooLong = !greeting || greeting.length > MAX_FIRST_MSG_CHARS;
  return {
    ok: p.errors.length === 0 && g.ok && !greetingTooLong,
    errors: [...p.errors, ...g.errors, ...(greetingTooLong ? [{ code: 'greeting_length', message: 'Greeting missing or too long.' }] : [])],
    warnings: [...p.warnings, ...g.warnings, ...e],
    stats: p.stats
  };
}

async function generateAgentPrompt(rawBrief, { signal = null, usage = null, onStage = null, factReference = '' } = {}) {
  const b = normalizeBrief(rawBrief || {});
  const ragMode = Array.isArray(b.knowledgeBases) && b.knowledgeBases.length > 0;
  const hardCap = ragMode ? RAG_PROMPT_HARD_LIMIT : PROMPT_HARD_LIMIT;
  const draftLimit = Math.max(2500, hardCap - factReference.length);
  const ragSoftTarget = b.consultative ? RAG_PROMPT_SOFT_CONSULTATIVE : RAG_PROMPT_SOFT_LIMIT;
  const compressThreshold = ragMode ? Math.min(draftLimit, Math.max(2500, ragSoftTarget - factReference.length)) : draftLimit;
  const ragDirective = ragMode
    ? `\nRAG-FIRST MODE: Knowledge Bases are attached. Aim for ${RAG_PROMPT_TARGET_CHARS.toLocaleString('en-US')} characters or less (soft max ${ragSoftTarget.toLocaleString('en-US')}, hard max ${draftLimit.toLocaleString('en-US')}). Keep "Facts You Can Use" compact and instruct search_knowledge_base for detailed pricing, addresses, timings, offers, and FAQs.`
    : '';
  const lengthNote = `${factReference ? `\nThe draft must be at most ${draftLimit} characters. The app appends the exact owner terms separately and counts them toward the total limit. Do not duplicate the reference section.` : ''}${ragDirective}`;
  const tracker = usage || createUsageTracker();
  const stage = (s) => { try { onStage?.(s); } catch {} };
  let feedback = '';
  let last = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    stage(attempt === 1 ? 'writing' : 'rewriting');
    const { text, model } = await generateText({
      system: `${BACKEND_MODE}${lengthNote}\n\n${getBuilderSkillText()}`,
      user: formatBrief(b, { feedback }),
      models: getBuilderModels(),
      temperature: 0.5,
      maxOutputTokens: 24000,
      thinkingBudget: 4096,
      timeoutMs: 360000,
      signal,
      usage: tracker,
      label: 'build'
    });
    let { systemInstruction: prompt, firstMessage: greeting } = splitFirstMessage(text);
    greeting = normalizeSpokenBrand(greeting, b.language);

    if (prompt.length > compressThreshold) {
      stage('tightening');
      prompt = await compressSections(prompt, { signal, usage: tracker, ragMode, consultative: b.consultative });
    }

    let checks = runChecks(prompt, greeting, b, draftLimit);

    stage('checking');
    let criticResult = null;
    try {
      criticResult = await critique({
        brief: b,
        prompt,
        greeting,
        codeIssues: formatIssues([...checks.errors, ...checks.warnings], 12),
        signal,
        usage: tracker
      });
      const edits = Array.isArray(criticResult.prompt_edits) ? criticResult.prompt_edits : [];
      if (edits.length) {
        const applied = applyEdits(prompt, edits);
        const usable = applied.ok ? edits : edits.filter((_, i) => !applied.errors.some(e => e.index === i));
        const final = applied.ok ? applied : applyEdits(prompt, usable);
        if (final.ok) {
          const candidate = runChecks(final.text, greeting, b, draftLimit);
          if (candidate.errors.length <= checks.errors.length) {
            prompt = final.text;
            checks = candidate;
          }
        }
      }
      const lockedCustomGreeting = (b.openingConfig?.mode === 'custom_opener' && typeof b.openingConfig?.customLine === 'string')
        ? b.openingConfig.customLine.trim()
        : '';
      const gr = typeof criticResult.greeting_replacement === 'string'
        ? normalizeSpokenBrand(criticResult.greeting_replacement.trim().replace(/^["“]|["”]$/g, ''), b.language)
        : '';
      if (!lockedCustomGreeting && gr && gr !== greeting) {
        const candidate = runChecks(prompt, gr, b, draftLimit);
        if (candidate.errors.length <= checks.errors.length) {
          greeting = gr;
          checks = candidate;
        }
      }
      if (lockedCustomGreeting) {
        greeting = lockedCustomGreeting;
        checks = runChecks(prompt, greeting, b, draftLimit);
      }
    } catch (err) {
      console.warn(`[AGENT PROMPT GEN] critic skipped: ${err.message}`);
    }

    const lockedOwnerGreeting = (b.openingConfig?.mode === 'custom_opener' && typeof b.openingConfig?.customLine === 'string')
      ? b.openingConfig.customLine.trim()
      : '';
    if (lockedOwnerGreeting) {
      greeting = lockedOwnerGreeting;
    }
    const cleanedPrompt = cleanCoreRulesFormatting(prompt);
    last = { systemInstruction: `${cleanedPrompt}${factReference}`, firstMessage: greeting, checks, critic: criticResult, model, usage: tracker.toJSON() };
    const summary = `chars=${last.systemInstruction.length} errors=${checks.errors.map(e => e.code).join(',') || 'none'} warnings=${checks.warnings.map(w => w.code).join(',') || 'none'}`;
    if (checks.ok) {
      console.log(`[AGENT PROMPT GEN] ok model=${model} attempt=${attempt} ${summary} ms=${Date.now() - started}`);
      return last;
    }
    console.warn(`[AGENT PROMPT GEN] attempt=${attempt} rejected: ${summary}`);
    feedback = formatIssues(checks.errors, 12);
  }

  const err = new Error(`Generated prompt failed checks: ${last?.checks?.errors?.map(e => e.message).join(' ') || 'unknown'}`);
  err.result = last;
  throw err;
}

function cleanCoreRulesFormatting(markdown = '') {
  const text = String(markdown || '');
  if (!text) return text;
  // Format jammed sentences inside "## Core Rules" cleanly onto separate bullet lines
  return text.replace(/(##\s*Core Rules\s*\r?\n)([\s\S]*?)(?=\r?\n##\s|$)/i, (_, header, body) => {
    const normalized = String(body || '')
      // Insert space + newline before capital-letter sentence glued right after a period (e.g. "confirms.Ask")
      .replace(/([a-z0-9)])\.([A-Z])/g, '$1.\n- $2')
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => (line.startsWith('-') || line.startsWith('*') ? line : `- ${line}`))
      .join('\n');
    return `${header}${normalized}\n`;
  });
}

module.exports = {
  getBuilderSkillText,
  getQuestionBankText,
  inferPace,
  normalizeBrief,
  formatBrief,
  cleanCoreRulesFormatting,
  generateAgentPrompt
};
