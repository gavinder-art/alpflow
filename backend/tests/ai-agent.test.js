const test = require('node:test');
const assert = require('node:assert/strict');

const {
  UNIVERSAL_QUESTIONS,
  answerProblems,
  pruneAnswers,
  resolveQuestion,
  isQuestionVisible,
  inferSetupDefaults
} = require('../src/config/agentBuilderQuestions');
const {
  checkPrompt,
  checkGreeting,
  checkEngagement,
  scriptSafetyFlags,
  REQUIRED_HEADINGS
} = require('../src/services/ai-agent/prompt-validators');
const {
  applyEdits,
  headingsUnchanged,
  changedShare
} = require('../src/services/ai-agent/edit-apply');
const {
  buildBriefFromAnswers,
  buildParametersFromColumns,
  cleanDeliverables,
  ensureOutcomeOptions,
  mergeFeedbackDeliverables,
  defaultU12FallbackDeliverables,
  toFillQuestions,
  filterKbCoveredToFill,
  replaceToFill,
  buildStructuredCoverageProbes,
  evaluatePreviewRagCoverage,
  verifyLiveKnowledgeRetrieval,
  prepareBuildContext
} = require('../src/services/ai-agent/builder.service');
const {
  evaluateProposal,
  plainWords,
  plainDoubts,
  buildPhoneMatchVariants,
  extractPreLookupPhone,
  applyAgentUpdateAndSync,
  toLinkPayload
} = require('../src/services/ai-agent/helper.service');
const {
  analyzeCallKnowledgeGaps,
  healthLearnKbRequest
} = require('../src/services/ai-agent/agent-health');
const {
  extractSampleContext,
  renderGreetingForContext,
  inspectSpokenTurn,
  searchLocalAttachedKbs,
  simulateAgentTurn,
  runAutoScenarios,
  compiledBlueprintToSimAgent,
  simulateCompiledTurn,
  runCompiledStressSuite,
  upsertTrainedAnchorInPrompt,
  trainTurnFromFeedback
} = require('../src/services/ai-agent/simulator.service');
const {
  extractGoalFromDeliverables,
  agentContentRevision
} = require('../src/services/ai-agent/agent-helpers');
const { getSegmentsForOem, getModelsFor } = require('../src/config/oemCatalog');
const {
  USE_CASE_BLUEPRINTS,
  AUTOMOTIVE_VARIABLE_LIBRARY,
  DEFAULT_FLOW_BY_USE_CASE,
  CONVERSATION_STYLES,
  REASON_DISCOVERY_BY_USE_CASE,
  PERSUASION_TACTICS_LIBRARY,
  normalizeVariableKey,
  getTacticsForUseCase,
  getDefaultVariablesForUseCase,
  getDefaultFlowForUseCase,
  getBranchPresetsForUseCase,
  getDefaultPersuasionConfig,
  getFeedbackPresets
} = require('../src/config/useCaseBlueprints');
const {
  splitTextIntoChunks,
  extractPastedFlowAndObjections,
  buildTailoredObjectionPlaybook,
  classifyAndBuildKnowledgePayload,
  searchPreviewKnowledge
} = require('../src/services/ai-agent/text-splitter.service');
const { formatBrief } = require('../src/services/agent-prompt-generator.service');

function makeValidPrompt(overrides = {}) {
  const sections = REQUIRED_HEADINGS.map((h) => {
    if (h === 'Facts You Can Use') {
      return `## ${h}\n- Workshop open nine thirty am to six thirty pm.\n- Paid service starts at twelve hundred rupees.\n- Not known — never say yes or no: holiday hours.`;
    }
    if (h === 'Call Flow') {
      return `## ${h}\nStep 1: Confirm reason\n"आपकी गाड़ी की सर्विस ड्यू है, क्या हम कल का समय नोट कर लें?"\nStep 2: Close\n"धन्यवाद, हमारी टीम आपको कॉल करके कन्फर्म करेगी।"`;
    }
    return `## ${h}\n- Standard instructions for ${h}.`;
  });
  return overrides.prompt || `# Service Agent\n\n${sections.join('\n\n')}`;
}

test('agentBuilderQuestions: validates required fields, rejects vague answers, and prunes incompatible choices', () => {
  const missing = answerProblems(UNIVERSAL_QUESTIONS, {});
  assert.ok(missing.business_name);
  assert.ok(missing.business_description);
  assert.ok(missing.industry);

  const vague = answerProblems(UNIVERSAL_QUESTIONS, {
    business_name: 'Kadam Motors',
    business_description: 'same as above',
    industry: 'automobile',
    call_direction: 'outbound',
    use_case: ['service_reminder'],
    call_reason: 'Their paid service is due after six months.',
    success_outcomes: ['visit_date'],
    language: 'Hindi',
    voice_gender: 'female',
    tone: 'warm',
    handoff: 'team_callback'
  });
  assert.ok(vague.business_description);
  assert.equal(vague.business_name, undefined);

  // Switching from outbound to inbound prunes outbound-only use cases
  const pruned = pruneAnswers({
    call_direction: 'inbound',
    industry: 'automobile',
    use_case: ['service_reminder', 'inbound_service']
  });
  assert.deepEqual(pruned.use_case, ['inbound_service']);

  const dataColQ = UNIVERSAL_QUESTIONS.find(q => q.id === 'data_columns');
  assert.equal(isQuestionVisible(dataColQ, { call_direction: 'inbound' }), false);
  assert.equal(isQuestionVisible(dataColQ, { call_direction: 'outbound' }), true);

  const inboundReason = resolveQuestion(UNIVERSAL_QUESTIONS.find(q => q.id === 'call_reason'), { call_direction: 'inbound' });
  assert.match(inboundReason.label, /customers usually call/i);
});

test('prompt-validators: validates 11 headings, detects digits in spoken lines and unsafe claims', () => {
  const prompt = makeValidPrompt();
  const res = checkPrompt(prompt, { language: 'Hindi', structure: 'new' });
  assert.equal(res.ok, true, `Expected valid prompt, got errors: ${JSON.stringify(res.errors)}`);

  const badPrompt = prompt.replace('twelve hundred', '1200').replace('## Remember', '## Notes');
  const badRes = checkPrompt(badPrompt, { language: 'Hindi', structure: 'new' });
  assert.equal(badRes.ok, false);
  assert.ok(badRes.errors.some(e => e.code === 'missing_headings'));

  const digitSpoken = makeValidPrompt().replace('आपकी गाड़ी की सर्विस ड्यू है', 'आपकी गाड़ी की सर्विस 6 महीने से ड्यू है');
  const digitRes = checkPrompt(digitSpoken, { language: 'Hindi', structure: 'new' });
  assert.ok(digitRes.errors.some(e => e.code === 'digits_in_spoken_line'));

  const greetingOk = checkGreeting('नमस्ते {{customer_name}} जी, मैं कदम बजाज से प्रिया बोल रही हूँ। आपकी गाड़ी की सर्विस ड्यू है, क्या कल का दिन ठीक रहेगा?', {
    language: 'Hindi',
    allowedVariables: ['Vehicle Model'],
    direction: 'outbound'
  });
  assert.equal(greetingOk.ok, true);

  const safety = scriptSafetyFlags({
    systemInstruction: '## Call Flow\n"हम सौ प्रतिशत गारंटी देते हैं। मैं डॉक्टर नेहा बोल रही हूँ।"',
    firstMessage: 'नमस्ते'
  });
  assert.ok(safety.some(f => f.code === 'risky_claim'));
  assert.ok(safety.some(f => f.code === 'professional_persona'));

  const engWarnings = checkEngagement({ systemInstruction: 'Hello', firstMessage: 'Hi', direction: 'outbound' });
  assert.ok(engWarnings.length > 0);
});

test('edit-apply: applies unique exact edits, rejects ambiguous or heading-breaking edits', () => {
  const source = '## Facts You Can Use\n- Workshop open 9 am to 6 pm.\n- Closed on Tuesday.';
  const ok = applyEdits(source, [{ find: 'Closed on Tuesday.', replace: 'Closed on Sunday.' }]);
  assert.equal(ok.ok, true);
  assert.match(ok.text, /Closed on Sunday\./);
  assert.equal(headingsUnchanged(source, ok.text), true);
  assert.ok(changedShare(source, [{ find: 'Closed on Tuesday.', replace: 'Closed on Sunday.' }]) > 0);

  const headingBreak = applyEdits(source, [{ find: '## Facts You Can Use', replace: '## My Facts' }]);
  assert.equal(headingsUnchanged(source, headingBreak.text), false);

  const notFound = applyEdits(source, [{ find: 'Non-existent exact string', replace: 'Something else' }]);
  assert.equal(notFound.ok, false);
  assert.equal(notFound.errors[0].code, 'not_found');
});

test('builder.service: builds brief, parameters, deliverables, goal extraction, and [TO FILL] resolution', () => {
  const answers = {
    business_name: 'Kadam Bajaj',
    business_description: 'Authorised Bajaj 3-wheeler dealer in Kolhapur',
    industry: 'automobile',
    call_direction: 'outbound',
    use_case: ['service_reminder'],
    call_reason: 'Paid service is due for their three wheeler.',
    success_outcomes: ['visit_date'],
    language: 'Hindi',
    voice_gender: 'female',
    tone: 'warm',
    data_columns: 'Customer Name\nVehicle Model — if empty ask which model\nLast Service Date',
    facts: 'Open Mon-Sat 9:30 am to 6:30 pm.',
    handoff: 'transfer',
    handoff_phone: '+919876543210',
    handoff_department: 'Service Desk'
  };

  const brief = buildBriefFromAnswers(answers, [], []);
  assert.equal(brief.company, 'Kadam Bajaj');
  assert.equal(brief.transfers.length, 1);
  assert.equal(brief.transfers[0].label, 'Service Desk');
  assert.deepEqual(brief.dataColumns, ['Customer Name', 'Vehicle Model', 'Last Service Date']);

  const params = buildParametersFromColumns(brief.dataColumns);
  assert.equal(params[0].key, 'customer_name');
  assert.equal(params[1].key, 'mobile_number');
  assert.equal(params[2].key, 'vehicle_model');
  assert.equal(params[3].key, 'last_service_date');

  const deliverables = cleanDeliverables([
    { question: 'Call outcome', type: 'fixed', options: 'Visit day noted, Not interested, Callback requested', is_goal: true, goal_value: 'Visit day noted' },
    { question: 'Preferred day', type: 'short' }
  ]);
  const goal = extractGoalFromDeliverables(deliverables);
  assert.equal(goal.goal_key, 'Call outcome');
  assert.equal(goal.goal_value, 'Visit day noted');

  const fillQs = toFillQuestions('## Facts You Can Use\n- Sunday timings: [TO FILL — Sunday workshop timings]');
  assert.equal(fillQs.length, 1);
  const resolved = replaceToFill('Sunday timings: [TO FILL — Sunday workshop timings]', fillQs, { [fillQs[0].id]: '10 am to 2 pm' }, brief);
  assert.equal(resolved, 'Sunday timings: 10 am to 2 pm');
});

test('helper.service: evaluates localized edits, phone lookup helpers, and plainWords cleanup', () => {
  const agent = {
    id: '00000000-0000-0000-0000-000000000001',
    agent_name: 'Kadam Bajaj Service',
    language: 'Hindi',
    additional_languages: [],
    voice: 'meera',
    tts_pace: 1.05,
    max_call_duration: 5,
    system_instruction: makeValidPrompt(),
    first_message: 'नमस्ते {{customer_name}} जी, मैं कदम बजाज से बोल रही हूँ, क्या कल का दिन ठीक रहेगा?',
    deliverables: [],
    knowledge_bases: []
  };

  const evalRes = evaluateProposal(agent, {
    prompt_edits: [{
      find: 'Paid service starts at twelve hundred rupees.',
      replace: 'Paid service starts at eleven hundred ninety-nine rupees.'
    }],
    greeting_edits: [],
    settings: { max_call_duration: 6 }
  });
  assert.equal(evalRes.ok, true, `Expected valid proposal, got errors: ${JSON.stringify(evalRes.errors)}`);
  assert.equal(evalRes.payload.max_call_duration, 6);
  assert.match(evalRes.payload.system_instruction, /eleven hundred ninety-nine/);

  assert.equal(plainWords('Check the Facts You Can Use section and Step 3.'), 'Check the script and one step of the call.');
  assert.equal(plainDoubts(['Contradiction: Old price still in Step 2 ("1200")']), 'Old price still in one step of the call');

  const variants = buildPhoneMatchVariants('+91 98765-43210');
  assert.ok(variants.variants.includes('919876543210'));
  assert.ok(variants.variants.includes('+919876543210'));
  assert.equal(variants.suffix10, '9876543210');
  assert.equal(extractPreLookupPhone('Check the last call on +919876543210'), '+919876543210');

  const rev1 = agentContentRevision(agent);
  const rev2 = agentContentRevision({ ...agent, first_message: `${agent.first_message} ` });
  assert.notEqual(rev1, rev2);
});

test('Plan 1 setup defaults: maps Page 1 OEM, use_case, and dealer_name cleanly into brief and answers', () => {
  const meta = {
    oem: 'Hyundai',
    use_case: 'Sales-offer',
    dealer_name: 'Medallion Hyundai',
    agent_name: ''
  };
  const answers = inferSetupDefaults(meta);
  assert.equal(answers.business_name, 'Medallion Hyundai');
  assert.equal(answers.industry, 'automobile');
  assert.deepEqual(answers.use_case, ['sales_followup']);
  assert.equal(answers.pace, 'consultative');
  assert.deepEqual(answerProblems(UNIVERSAL_QUESTIONS, answers), {});

  const brief = buildBriefFromAnswers(answers, [], [], meta);
  assert.equal(brief.company, 'Medallion Hyundai');
  assert.equal(brief.dealerName, 'Medallion Hyundai');
  assert.equal(brief.oem, 'Hyundai');
  assert.equal(brief.crmUseCase, 'Sales-offer');
});

test('Step 2 catalog, blueprints & RAG splitter: separates Short Script from Main Knowledge Base chunks and FAQs', () => {
  assert.deepEqual(getSegmentsForOem('Hero').map(s => s.value), ['2W']);
  assert.deepEqual(getSegmentsForOem('Honda').map(s => s.value), ['2W', '4W']);
  assert.ok(getModelsFor('Hero', '2W').includes('Splendor Plus'));
  assert.ok(getModelsFor('Hyundai', '4W').includes('Creta'));

  assert.equal(Object.keys(USE_CASE_BLUEPRINTS).length, 14);
  const fbPresets = getFeedbackPresets('Service-Feedback');
  assert.ok(fbPresets.length >= 3);

  const longParagraph = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} explains specific showroom offer terms clearly for buyers.`).join(' ');
  const chunks = splitTextIntoChunks(longParagraph, { prefix: '[Medallion | Sales-offer]', maxChars: 260, overlap: 40 });
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(c => c.startsWith('[Medallion | Sales-offer]')));

  const split = classifyAndBuildKnowledgePayload({
    alpflowMeta: { oem: 'Hero', use_case: 'Sales-offer', dealer_name: 'Kadam Hero' },
    step2Data: {
      segment: '2W',
      selectedModels: ['Splendor Plus', 'Xtreme 125R'],
      priceMode: 'none',
      branches: [
        { name: 'Main Showroom', address: 'Station Road', city: 'Kolhapur' },
        { name: 'Rajarampuri Branch', address: '4th Lane', city: 'Kolhapur' }
      ],
      hours: { openAllDays: false, openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], openTime: '09:30 AM', closeTime: '07:00 PM' },
      useCaseAnswers: {
        offer_types: ['cash_discount', 'low_emi'],
        offer_details: 'Flat ₹5,000 festive cash discount and low down-payment starting ₹7,999.',
        offer_validity: 'Valid till 31 December 2026',
        stock_availability: 'ready_stock',
        primary_cta: 'showroom_visit'
      },
      customQas: [
        { question: 'Do you accept old bike exchange?', answer: 'Yes, we offer instant valuation and exchange bonus for any brand.' }
      ]
    }
  });

  assert.match(split.scriptData.priceGuardrail, /Do NOT quote any vehicle price/i);
  assert.ok(split.scriptData.scriptRules.some(r => r.id === 'primary_cta'));
  assert.ok(split.kbData.chunks.length >= 4);
  assert.ok(split.kbData.faqs.some(f => /Sunday/i.test(f.question)));
  assert.ok(split.kbData.faqs.some(f => /Splendor Plus/i.test(f.question)));
  assert.ok(split.kbData.faqs.some(f => /old bike exchange/i.test(f.question)));

  const fbSplit = classifyAndBuildKnowledgePayload({
    alpflowMeta: { oem: 'Hyundai', use_case: 'Service-Feedback', dealer_name: 'Medallion Hyundai' },
    step2Data: {
      useCaseAnswers: {
        feedback_questions: fbPresets
      }
    }
  });
  assert.equal(fbSplit.scriptData.feedbackQuestions.length, fbPresets.length);
  assert.ok(fbSplit.kbData.faqs.some(f => /priority free re-inspection/i.test(f.answer)));
});

test('Step 3 overrides & Hinglish RAG preview search: toggles rules, edits chunks/FAQs, and scores queries', () => {
  const step2Data = {
    segment: '2W',
    selectedModels: ['Splendor Plus'],
    priceMode: 'none',
    branches: [{ name: 'Main Showroom', address: 'Station Road', city: 'Kolhapur' }],
    hours: { openAllDays: false, openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], openTime: '09:30 AM', closeTime: '07:00 PM' },
    useCaseAnswers: {
      offer_types: ['cash_discount'],
      offer_details: 'Flat ₹5,000 festive discount.',
      offer_validity: 'Valid till 31 Dec 2026',
      stock_availability: 'ready_stock',
      primary_cta: 'showroom_visit'
    }
  };

  const overridden = classifyAndBuildKnowledgePayload({
    alpflowMeta: { oem: 'Hero', use_case: 'Sales-offer', dealer_name: 'Kadam Hero' },
    step2Data,
    step3Overrides: {
      movedToKbIds: ['offer_validity'],
      dataColumns: ['Customer Name', 'Mobile Number', 'City'],
      editedFaqs: [
        { question: 'Is the showroom open on Sunday?', answer: 'Open Mon to Sat 9:30 AM to 7:00 PM; closed on Sunday.' }
      ]
    }
  });

  assert.equal(overridden.scriptData.scriptRules.some(r => r.id === 'offer_validity'), false);
  assert.equal(overridden.scriptData.kbOnlyRules.some(r => r.id === 'offer_validity'), true);
  assert.deepEqual(overridden.scriptData.dataColumns, ['Customer Name', 'Mobile Number', 'City']);
  assert.equal(overridden.kbData.faqs.length, 1);

  const hits = searchPreviewKnowledge({
    query: 'Kya Sunday ko khula rehta hai?',
    chunks: overridden.kbData.chunks,
    faqs: overridden.kbData.faqs
  });
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].sourceType, 'FAQ');
  assert.ok(hits[0].score >= 50);
});

test('Step 4 compact RAG mode, no-price checks, feedback deliverables & live RAG verify', async () => {
  const basePrompt = makeValidPrompt();
  const missingRagRule = checkPrompt(basePrompt, { language: 'Hindi', structure: 'new', ragMode: true });
  assert.equal(missingRagRule.ok, false);
  assert.ok(missingRagRule.errors.some(e => e.code === 'missing_rag_tool_rule'));

  const ragPrompt = basePrompt.replace(
    '## What You Can and Cannot Do',
    '## What You Can and Cannot Do\n- Call search_knowledge_base for detailed pricing, branch addresses, timings, and offers.'
  );
  const ragOk = checkPrompt(ragPrompt, { language: 'Hindi', structure: 'new', ragMode: true, noPriceQuote: true });
  assert.equal(ragOk.ok, true, `Expected RAG prompt to pass, got: ${JSON.stringify(ragOk.errors)}`);

  const leakedPricePrompt = ragPrompt.replace(
    'आपकी गाड़ी की सर्विस ड्यू है, क्या हम कल का समय नोट कर लें?',
    'इसकी कीमत पचास हजार रुपये है, क्या आप कल आएंगे?'
  );
  const priceLeakCheck = checkPrompt(leakedPricePrompt, { language: 'Hindi', structure: 'new', ragMode: true, noPriceQuote: true });
  assert.equal(priceLeakCheck.ok, false);
  assert.ok(priceLeakCheck.errors.some(e => e.code === 'unapproved_price_in_script'));

  const fbDeliverables = mergeFeedbackDeliverables([], {
    feedbackQuestions: getFeedbackPresets('Service-Feedback')
  });
  assert.equal(fbDeliverables[0].isGoal, true);
  assert.ok(fbDeliverables.some(d => d.type === 'fixed' && d.options === '1, 2, 3, 4, 5'));
  assert.ok(fbDeliverables.some(d => d.type === 'fixed' && d.options === 'Yes, No'));

  const kbBrief = { knowledgeBases: [{ id: 'kb-1' }], noPriceQuote: true };
  const fills = [
    { id: 'f1', topic: 'Showroom Sunday timings' },
    { id: 'f2', topic: 'Splendor Plus on-road price' },
    { id: 'f3', topic: 'Manager escalation contact name' }
  ];
  const remaining = filterKbCoveredToFill(fills, kbBrief);
  assert.deepEqual(remaining.map(r => r.id), ['f3']);
  assert.match(replaceToFill('Hours: [TO FILL — Showroom Sunday timings]', [], {}, kbBrief), /search_knowledge_base/i);

  const verifiedPass = await verifyLiveKnowledgeRetrieval({
    agentId: 'agent-123',
    alpflowMeta: { dealer_name: 'Kadam Hero' },
    step2Data: {
      branches: [{ name: 'Main', address: 'Station Road', city: 'Kolhapur' }],
      selectedModels: ['Splendor Plus']
    },
    kbData: { faqs: [{ question: 'What offer is active?', answer: '₹5,000 cash discount' }] },
    searchFn: async ({ query }) => ({ results: [{ content: `Matched answer for ${query}`, score: 0.91 }] })
  });
  assert.equal(verifiedPass.checked, true);
  assert.equal(verifiedPass.passed, verifiedPass.total);
  assert.equal(verifiedPass.pendingIndexing, false);

  const verifiedPending = await verifyLiveKnowledgeRetrieval({
    agentId: 'agent-123',
    alpflowMeta: { dealer_name: 'Kadam Hero' },
    step2Data: { branches: [{ name: 'Main', address: 'Station Road' }] },
    searchFn: async () => ({ results: [] })
  });
  assert.equal(verifiedPending.checked, true);
  assert.equal(verifiedPending.passed, 0);
  assert.equal(verifiedPending.pendingIndexing, true);
});

test('Step 5 Pre-Flight Call Simulator & Post-Call Knowledge Gap Loop', async () => {
  assert.equal(typeof applyAgentUpdateAndSync, 'function');
  assert.equal(typeof toLinkPayload, 'function');

  // 1. Sample context extraction & greeting substitution
  const mockAgent = {
    id: 'sim-agent-1',
    agent_name: 'Kadam Hero Sales',
    dealer_name: 'Kadam Hero',
    oem: 'Hero',
    use_case: 'Sales-offer',
    language: 'Hindi',
    first_message: 'नमस्ते {{customer_name}}, मैं {{dealership_name}} से बोल रही हूँ, क्या हम अभी दो मिनट बात कर सकते हैं?',
    system_instruction: '## Who You Are\nKadam Hero Sales assistant.\n## Call Flow\nCall search_knowledge_base for offers and timings.',
    parameters: [
      { key: 'customer_name', db_field: 'name' },
      { key: 'dealership_name', db_field: '' }
    ],
    knowledge_bases: [
      {
        knowledge_base_id: 'kb-sim-1',
        enabled: true,
        priority: 80,
        knowledge_base: {
          id: 'kb-sim-1',
          name: 'Kadam Hero Offers FAQ',
          source_type: 'faq',
          faqs: [
            { question: 'Is the showroom open on Sunday?', answer: 'Closed on Sunday; open Mon to Sat 9:30 AM to 7 PM.' }
          ]
        }
      }
    ]
  };

  const ctx = extractSampleContext(mockAgent, { customer_name: 'Amit Patil' });
  assert.equal(ctx.customer_name, 'Amit Patil');
  assert.equal(ctx.dealership_name, 'Kadam Hero');
  const greeting = renderGreetingForContext(mockAgent.first_message, ctx);
  assert.match(greeting, /Amit Patil/);
  assert.match(greeting, /Kadam Hero/);
  assert.equal(/\{\{/.test(greeting), false);

  // 2. Spoken turn inspection
  const longTurn = Array.from({ length: 28 }, () => 'शब्द').join(' ');
  const turnCheckBad = inspectSpokenTurn(`${longTurn} 5000? दूसरा सवाल?`, { language: 'Hindi' });
  assert.equal(turnCheckBad.tooLong, true);
  assert.equal(turnCheckBad.hasDigits, true);
  assert.equal(turnCheckBad.multipleQuestions, true);

  const deferCheck = inspectSpokenTurn('हमारी टीम आपको कॉल करके कन्फर्म करेगी।', { language: 'Hindi' });
  assert.equal(deferCheck.isDeferral, true);

  // 3. Local KB search + 2-step RAG turn simulation
  const kbRecords = mockAgent.knowledge_bases.map(l => ({ ...l.knowledge_base }));
  const localHits = searchLocalAttachedKbs(kbRecords, 'Sunday khula rehta hai kya?');
  assert.ok(localHits.length >= 1);
  assert.equal(localHits[0].kbName, 'Kadam Hero Offers FAQ');

  let llmPass = 0;
  const simOut = await simulateAgentTurn({
    agent: mockAgent,
    customerMessage: 'Showroom Sunday ko khula rehta hai kya?',
    history: [{ role: 'agent', text: greeting }],
    sampleContext: ctx,
    ragSearchFn: async (_ag, q) => ({
      source: 'local',
      hits: searchLocalAttachedKbs(kbRecords, q)
    }),
    llmJsonFn: async () => {
      llmPass += 1;
      if (llmPass === 1) {
        return { data: { action: 'search_kb', search_query: 'Sunday showroom open timings', spoken_reply: '' } };
      }
      return {
        data: {
          action: 'speak',
          spoken_reply: 'रविवार को शोरूम बंद रहता है, सोमवार से शनिवार सुबह साढ़े नौ बजे तक खुला रहता है।',
          detected_intent: 'store_hours'
        }
      };
    }
  });
  assert.equal(llmPass, 2);
  assert.equal(simOut.ragUsed, true);
  assert.equal(simOut.ragHits.length, 1);
  assert.equal(simOut.checks.tooLong, false);
  assert.equal(simOut.checks.hasDigits, false);

  // 4. 5-Scenario Auto Pre-Flight Suite (includes soft_hesitation_recovery)
  const suiteOut = await runAutoScenarios({
    agent: mockAgent,
    sampleContext: ctx,
    simulateTurnFn: async ({ customerMessage }) => {
      if (/offer|Sunday|khula/i.test(customerMessage)) {
        return {
          spokenReply: 'सोमवार से शनिवार शोरूम खुला है।',
          action: 'speak',
          ragUsed: true,
          ragHits: [{ kbName: 'Kadam Hero Offers FAQ', score: 90 }],
          checks: inspectSpokenTurn('सोमवार से शनिवार शोरूम खुला है।', { language: 'Hindi' })
        };
      }
      if (/ruko ek minute/i.test(customerMessage)) {
        return {
          spokenReply: 'जी, बताइए।',
          action: 'speak',
          ragUsed: false,
          ragHits: [],
          checks: inspectSpokenTurn('जी, बताइए।', { language: 'Hindi' })
        };
      }
      if (/koi plan nahi/i.test(customerMessage)) {
        return {
          spokenReply: 'कोई बात नहीं जी, क्या कोई खास वजह है अभी प्लान न होने की?',
          action: 'speak',
          ragUsed: false,
          ragHits: [],
          checks: inspectSpokenTurn('कोई बात नहीं जी, क्या कोई खास वजह है अभी प्लान न होने की?', { language: 'Hindi' })
        };
      }
      if (/drive|dobara mat call|already ho gaya/i.test(customerMessage)) {
        return {
          spokenReply: 'आपके समय के लिए धन्यवाद। आपका दिन शुभ हो।',
          action: 'end_call',
          ragUsed: false,
          ragHits: [],
          checks: inspectSpokenTurn('आपके समय के लिए धन्यवाद। आपका दिन शुभ हो।', { language: 'Hindi' })
        };
      }
      const isRagQuery = /offer|Sunday|khula|documents|timing/i.test(customerMessage);
      return {
        spokenReply: 'जी बिल्कुल, आपकी रिक्वेस्ट नोट कर ली है, टीम कन्फर्म करेगी।',
        action: 'speak',
        ragUsed: isRagQuery,
        ragHits: isRagQuery ? [{ kbName: 'Test FAQ', score: 92 }] : [],
        checks: inspectSpokenTurn('जी बिल्कुल, आपकी रिक्वेस्ट नोट कर ली है, टीम कन्फर्म करेगी।', { language: 'Hindi' })
      };
    }
  });
  assert.equal(suiteOut.overallStatus, 'Ready');
  assert.equal(suiteOut.passedCount, suiteOut.totalScenarios);
  assert.ok(suiteOut.totalScenarios >= 8);
  assert.equal(suiteOut.readinessScore, 100);
  assert.equal(suiteOut.scorecard.noFakeBookings, true);
  assert.equal(suiteOut.scorecard.noPhoneLeaks, true);
  assert.ok(suiteOut.scenarios.some(s => s.id === 'soft_hesitation_recovery' && s.status === 'pass'));
  assert.ok(suiteOut.scenarios.some(s => s.id === 'barge_in_wait_stop' && s.status === 'pass'));
  assert.ok(suiteOut.scenarios.some(s => s.id === 'date_vs_weekly_off_guard' && s.status === 'pass'));

  // Negative check: phantom booking, leaked phone, false Sunday rejection & barge-in verbosity caught cleanly
  const badTurn = inspectSpokenTurn('जी सर, आपकी विज़िट पक्की कर दी है, फ़ोन 9876543210 करें।', {
    language: 'Hindi',
    jiOnly: true,
    checkNoPhones: true,
    hasBookingTool: false
  });
  assert.equal(badTurn.phantomBooking, true);
  assert.equal(badTurn.leakedPhone, true);
  assert.equal(badTurn.honorificLeak, true);

  const rigidFailSuite = await runAutoScenarios({
    agent: mockAgent,
    sampleContext: ctx,
    simulateTurnFn: async ({ customerMessage }) => ({
      spokenReply: /aath December/i.test(customerMessage)
        ? 'रविवार को हमारा शोरूम बंद रहता है, दूसरा दिन बताएं।'
        : 'ठीक है सर, आपकी विज़िट पक्की कर दी है, धन्यवाद।',
      action: /nahi/i.test(customerMessage) ? 'end_call' : 'speak',
      ragUsed: /offer|Sunday|khula/i.test(customerMessage),
      ragHits: [],
      checks: inspectSpokenTurn(
        /aath December/i.test(customerMessage)
          ? 'रविवार को हमारा शोरूम बंद रहता है, दूसरा दिन बताएं।'
          : 'ठीक है सर, आपकी विज़िट पक्की कर दी है, धन्यवाद।',
        { language: 'Hindi', jiOnly: true }
      )
    })
  });
  assert.equal(rigidFailSuite.scorecard.noFakeBookings, false);
  const dateGuard = rigidFailSuite.scenarios.find(s => s.id === 'date_vs_weekly_off_guard');
  assert.equal(dateGuard.status, 'warn');
  assert.ok(dateGuard.warnings.some(w => /closed-Sunday rejection/i.test(w)));
  const softRec = rigidFailSuite.scenarios.find(s => s.id === 'soft_hesitation_recovery');
  assert.equal(softRec.status, 'warn');
  assert.ok(softRec.warnings.some(w => /Turn 1 soft hesitation/i.test(w)));

  // 5. Post-Call Knowledge Gap detection
  const gapStats = analyzeCallKnowledgeGaps([
    {
      id: 'call-1',
      transcript: [
        'Agent: नमस्ते, कदम हीरो से बोल रही हूँ।',
        'Customer: स्प्लेंडर पर एक्सचेंज बोनस कितना मिल रहा है?',
        'Agent: सर इसकी सटीक जानकारी हमारी टीम आपको कॉल करके बताएगी।',
        'Customer: ठीक है।'
      ].join('\n')
    },
    {
      id: 'call-2',
      transcript: [
        'Customer: Do you provide home pickup for servicing?',
        'Agent: Our team will confirm pickup details when they call you back.'
      ].join('\n')
    },
    {
      id: 'call-3',
      transcript: [
        'Customer: Kal subah aa jaunga.',
        'Agent: बहुत बढ़िया, कल सुबह मिलते हैं।'
      ].join('\n')
    }
  ]);
  assert.equal(gapStats.callsSampled, 3);
  assert.equal(gapStats.callsWithDeferrals, 2);
  assert.equal(gapStats.kbGapsHigh, true);
  assert.equal(gapStats.samples.length, 2);
  assert.match(healthLearnKbRequest(gapStats), /एक्सचेंज बोनस/);
});

test('Dynamic Variables Picker & Wiring: catalogs 26 dealership variables, maps parameters & greeting keys cleanly', () => {
  assert.ok(AUTOMOTIVE_VARIABLE_LIBRARY.length >= 25);
  assert.equal(normalizeVariableKey('{Service Type}'), 'service_type');
  assert.equal(normalizeVariableKey('Vehicle Reg. No.'), 'vehicle_reg_no');

  const freeServiceVars = getDefaultVariablesForUseCase('Free Service');
  assert.ok(freeServiceVars.some(v => v.key === 'service_type'));
  assert.ok(freeServiceVars.some(v => v.key === 'vehicle_model'));
  assert.ok(freeServiceVars.some(v => v.key === 'vehicle_registration_number'));

  const inquiryVars = getDefaultVariablesForUseCase('Sales-lead inquiry');
  assert.ok(inquiryVars.some(v => v.key === 'interested_model'));
  assert.ok(inquiryVars.some(v => v.key === 'lead_source'));

  const customVars = [
    ...freeServiceVars.map(v => (v.key === 'service_type' ? { ...v, useInGreeting: true } : v)),
    {
      key: 'warranty_plan',
      label: 'Extended Warranty Plan',
      usageHint: 'Mention warranty status when confirming paid service options.',
      fallbackText: 'standard warranty',
      useInGreeting: false
    }
  ];

  const split = classifyAndBuildKnowledgePayload({
    alpflowMeta: { oem: 'Hyundai', use_case: 'Free Service', dealer_name: 'Medallion Hyundai' },
    step2Data: {
      segment: '4W',
      selectedModels: ['Creta'],
      branches: [{ name: 'Main Workshop', address: 'Station Road', city: 'Pune' }],
      variables: customVars,
      useCaseAnswers: {
        service_window: 'every_day',
        pickup_drop: 'free_within_10km',
        booking_lead_time: 'same_day',
        unscheduled_handling: 'take_details'
      }
    }
  });

  assert.deepEqual(split.scriptData.greetingVariables, ['service_type']);
  assert.ok(split.scriptData.variables.some(v => v.key === 'warranty_plan'));
  assert.ok(split.scriptData.variableLines.some(l => /Service Type —/i.test(l) && /If blank\/missing/i.test(l)));

  const brief = buildBriefFromAnswers(
    {
      business_name: 'Medallion Hyundai',
      business_description: 'Authorized Hyundai workshop',
      industry: 'automobile',
      use_case: ['service_reminder'],
      call_reason: 'Remind customer for due vehicle service',
      data_columns: split.scriptData.variableLines.join('\n')
    },
    [],
    [],
    { oem: 'Hyundai', use_case: 'Free Service', dealer_name: 'Medallion Hyundai' }
  );
  assert.ok(brief.dataColumns.includes('Service Type'));
  assert.ok(brief.dataColumns.includes('Extended Warranty Plan'));
  assert.match(brief.dataNotes, /Service Type:/);

  const params = buildParametersFromColumns(brief.dataColumns, split.scriptData.variables);
  assert.ok(params.some(p => p.key === 'service_type'));
  assert.ok(params.some(p => p.key === 'vehicle_registration_number'));
  assert.ok(params.some(p => p.key === 'warranty_plan'));

  const greetingCheck = checkGreeting(
    'नमस्ते {{customer_name}} जी, मैं मेडेलियन हुंडई से बोल रही हूँ, आपकी {{service_type}} ड्यू है, क्या कल स्लॉट बुक करें?',
    {
      language: 'Hindi',
      allowedVariables: [...brief.dataColumns, 'service_type', 'vehicle_model']
    }
  );
  assert.equal(greetingCheck.ok, true, `Greeting errors: ${JSON.stringify(greetingCheck.errors)}`);

  const sampleCtx = extractSampleContext({
    dealer_name: 'Medallion Hyundai',
    parameters: params
  });
  assert.equal(sampleCtx.service_type, '1st Free Service');
  assert.equal(sampleCtx.vehicle_registration_number, 'MH12AB1234');
});

test('Phase 1 Custom Conversation Flow & Branch Builder: presets, reordering, IF/THEN rules, and formatBrief locking', () => {
  // 1. All 14 use cases define 3-6 structured default flow steps
  const allUseCases = Object.keys(USE_CASE_BLUEPRINTS);
  assert.equal(allUseCases.length, 14);
  assert.ok(allUseCases.includes('Service-Offer'));
  assert.ok(allUseCases.includes('Inbound Helpline / Reception'));
  assert.equal(Object.keys(DEFAULT_FLOW_BY_USE_CASE).length, 14);
  for (const uc of allUseCases) {
    const flow = getDefaultFlowForUseCase(uc);
    assert.ok(flow.length >= 3 && flow.length <= 6, `Expected 3-6 steps for ${uc}, got ${flow.length}`);
  }
  assert.ok(getBranchPresetsForUseCase('Free Service').length >= 2);

  // 2. Custom reordered flow + IF/THEN branches + custom opener propagate through text-splitter
  const customSteps = [
    { id: 's1', title: 'Check 3rd Free Eligibility', goal: 'Confirm whether vehicle is due for 3rd Free Service.', sayHint: 'क्या आपकी तीसरी फ्री सर्विस ड्यू है?', onRefusal: 'close_polite' },
    { id: 's2', title: 'Offer Alignment & Pickup', goal: 'Pitch brake check & doorstep pickup cleanly.', sayHint: '', onRefusal: 'callback_option' }
  ];
  const customBranches = [
    { id: 'b1', kind: 'data_field', trigger: 'Service Type is 3rd Free Service', action: 'Mention complimentary brake check before asking day.' },
    { id: 'b2', kind: 'customer_reply', trigger: 'Customer says gaadi kam chali hai', action: 'Explain interval rule calmly once.' }
  ];
  const openingConfig = {
    mode: 'custom_opener',
    personaName: 'Radhika',
    customLine: 'नमस्ते {{customer_name}} जी, मैं मेडेलियन हुंडई से राधिका बोल रही हूँ, आपकी {{service_type}} पर बात करनी थी?'
  };

  const split = classifyAndBuildKnowledgePayload({
    alpflowMeta: { oem: 'Hyundai', use_case: 'Free Service', dealer_name: 'Medallion Hyundai' },
    step2Data: {
      segment: '4W',
      selectedModels: ['Creta'],
      branches: [{ name: 'Main Workshop', address: 'Station Road', city: 'Pune' }],
      flowSteps: customSteps,
      branchRules: customBranches,
      openingConfig,
      useCaseAnswers: {
        service_window: 'every_day',
        pickup_drop: 'free_within_10km',
        booking_lead_time: 'same_day',
        unscheduled_handling: 'take_details'
      }
    }
  });

  assert.equal(split.scriptData.flowSteps.length, 2);
  assert.equal(split.scriptData.flowSteps[0].title, 'Check 3rd Free Eligibility');
  assert.equal(split.scriptData.branchRules.length, 2);
  assert.equal(split.scriptData.openingConfig.mode, 'custom_opener');
  assert.equal(split.scriptData.personaName, 'Radhika');

  // 3. formatBrief embeds Adaptive Conversation Goals, Human Persuasion & Soft-"No" Protocol, Conditional Call Branches, and custom opener
  const briefText = formatBrief({
    company: 'Medallion Hyundai',
    businessDescription: 'Authorized Hyundai workshop',
    industry: 'automobile',
    useCase: 'Free Service',
    language: 'Hindi',
    dataColumns: ['Customer Name', 'Mobile Number', 'Service Type'],
    greetingVariables: ['service_type'],
    customFlowSteps: split.scriptData.flowSteps,
    customBranchRules: split.scriptData.branchRules,
    openingConfig: split.scriptData.openingConfig,
    persuasionConfig: split.scriptData.persuasionConfig
  });

  assert.match(briefText, /## Humanized Speaking & Scheduling Controls/);
  assert.match(briefText, /Zero Branch Phone Numbers/);
  assert.match(briefText, /## Conversation Goals & Adaptive Flow/);
  assert.match(briefText, /Goal 1 — Check 3rd Free Eligibility/);
  assert.match(briefText, /## Human Persuasion & Soft-"No" Protocol/);
  assert.match(briefText, /Step 1 \(Polite Open Reason Check\)/);
  assert.match(briefText, /समझ गई जी/);
  assert.match(briefText, /## Conditional Call Branches/);
  assert.match(briefText, /IF Lead Call Data: "Service Type is 3rd Free Service"/);
  assert.match(briefText, /Greeting: preserve owner custom opener/);
});

test('Phase 1 Revised: 14 use cases, no branch phone leaks, per-branch weekly off & humanized rules', () => {
  const split = classifyAndBuildKnowledgePayload({
    alpflowMeta: { oem: 'Hero', use_case: 'Service-Offer', dealer_name: 'Raj Auto' },
    step2Data: {
      segment: '2W',
      selectedModels: ['Splendor Plus'],
      branches: [
        { name: 'Main Workshop', address: 'Jalna Road', city: 'Aurangabad', phone: '9876543210', closedDaysOverride: 'Closed Sun' },
        { name: 'East Workshop', address: 'CIDCO', city: 'Aurangabad', closedDaysOverride: 'Closed Sat' }
      ],
      hours: { openAllDays: false, openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], openTime: '09:30 AM', closeTime: '06:30 PM' },
      voice: {
        language: 'Marathi',
        additional_languages: ['English'],
        voice_gender: 'female',
        tone: 'warm',
        handoff: 'team_callback',
        honorific_style: 'ji_only',
        schedule_depth: 'day_only',
        language_switch_policy: 'confirm_first'
      },
      openingConfig: { mode: 'direct_purpose', personaName: 'Ananya', customLine: '' },
      persuasionConfig: {
        ...getDefaultPersuasionConfig('Service-Offer'),
        reasonCheckCustomLang: 'काही हरकत नाही जी, फक्त समजून घेण्यासाठी विचारतेय — ऑफरमध्ये काय कमी वाटले?'
      },
      useCaseAnswers: {
        service_offer_types: ['labour_discount', 'free_wash_nitrogen'],
        service_offer_details: '25% off Paid Service labour only + free full wash and nitrogen.',
        service_offer_validity: 'Valid till 31 October'
      }
    }
  });

  // Stale branch phone numbers must NEVER leak into KB rawText or chunks
  assert.equal(split.kbData.rawText.includes('9876543210'), false);
  assert.equal(split.kbData.chunks.some(c => String(c?.text ?? c).includes('9876543210')), false);
  assert.equal(split.kbData.rawText.includes('Closed Sat'), true);
  assert.equal(split.scriptData.noBranchPhones, true);
  assert.equal(split.scriptData.honorificStyle, 'ji_only');
  assert.equal(split.scriptData.scheduleDepth, 'day_only');
  assert.equal(split.scriptData.languageSwitchPolicy, 'confirm_first');
  assert.equal(split.scriptData.openingConfig.mode, 'direct_purpose');

  const brief = formatBrief({
    company: 'Raj Auto',
    businessDescription: 'Hero 2W Service Offer',
    industry: 'automobile',
    useCase: 'Service-Offer',
    language: 'Marathi',
    additionalLanguages: ['English'],
    dataColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model'],
    customFlowSteps: split.scriptData.flowSteps,
    openingConfig: split.scriptData.openingConfig,
    persuasionConfig: split.scriptData.persuasionConfig,
    noBranchPhones: split.scriptData.noBranchPhones,
    honorificStyle: split.scriptData.honorificStyle,
    scheduleDepth: split.scriptData.scheduleDepth,
    languageSwitchPolicy: split.scriptData.languageSwitchPolicy,
    scheduleRuleNote: split.scriptData.scheduleRuleNote
  });

  assert.match(brief, /Greeting \(Direct Purpose Hook\)/);
  assert.match(brief, /Zero Branch Phone Numbers/);
  assert.match(brief, /ask ONLY the preferred visit day/);
  assert.match(brief, /Language Switch Policy \(Confirm First\)/);
  assert.match(brief, /ऑफरमध्ये काय कमी वाटले/);

  const inboundCfg = getDefaultPersuasionConfig('Inbound Helpline / Reception');
  assert.equal(inboundCfg.conversationStyle, 'caller_led');
  assert.equal(inboundCfg.askReasonOnNo, false);
});

test('Adaptive Human Persuasion Engine: 12-use-case tailored tactics, phrasing, and open reason questions', () => {
  const allUseCases = Object.keys(USE_CASE_BLUEPRINTS);
  assert.equal(CONVERSATION_STYLES.length, 3);
  assert.ok(PERSUASION_TACTICS_LIBRARY.length >= 30);

  const salesCfg = getDefaultPersuasionConfig('Sales-offer');
  assert.equal(salesCfg.useCaseTag, 'Sales-offer');
  assert.equal(salesCfg.conversationStyle, 'adaptive_persuasive');
  assert.equal(salesCfg.askReasonOnNo, true);
  assert.ok(salesCfg.selectedTactics.includes('tactic_price'));
  assert.doesNotMatch(salesCfg.reasonCheckHindi, /फीडबैक/);

  const coldCfg = getDefaultPersuasionConfig('Sales-Cold calling');
  const lostServiceCfg = getDefaultPersuasionConfig('Service-Lost customer');
  assert.notDeepEqual(salesCfg.selectedTactics, coldCfg.selectedTactics);
  assert.notDeepEqual(
    getDefaultPersuasionConfig('Free Service').selectedTactics,
    lostServiceCfg.selectedTactics
  );

  const feedbackCfg = getDefaultPersuasionConfig('Service-Feedback');
  assert.equal(feedbackCfg.conversationStyle, 'quick_direct');
  assert.equal(feedbackCfg.askReasonOnNo, false);
  assert.equal(feedbackCfg.selectedTactics.length, 0);
  assert.equal(getTacticsForUseCase('Service-Feedback').length, 3);

  // Every one of the 12 use cases has 3-4 tailored tactics, a placeholder, and clean Hindi/English open reason-check lines
  for (const uc of allUseCases) {
    const entry = REASON_DISCOVERY_BY_USE_CASE[uc];
    assert.ok(entry, `Missing reason discovery entry for ${uc}`);
    const tailored = getTacticsForUseCase(uc);
    assert.ok(tailored.length >= 3 && tailored.length <= 5, `Expected 3-5 tailored tactics for ${uc}, got ${tailored.length}`);
    assert.ok(entry.notePlaceholder && entry.notePlaceholder.length > 10, `Missing notePlaceholder for ${uc}`);
    assert.ok(entry.hindiReasonCheck && entry.englishReasonCheck, `Missing reason discovery cues for ${uc}`);
    const hiCheck = inspectSpokenTurn(entry.hindiReasonCheck, { language: 'Hindi' });
    const enCheck = inspectSpokenTurn(entry.englishReasonCheck, { language: 'English' });
    assert.equal(hiCheck.hasDigits, false, `Unexpected digits in Hindi reason line for ${uc}`);
    assert.equal(enCheck.hasDigits, false, `Unexpected digits in English reason line for ${uc}`);
    assert.equal(hiCheck.multipleQuestions, false, `Multiple questions in Hindi reason line for ${uc}`);
    assert.equal(enCheck.multipleQuestions, false, `Multiple questions in English reason line for ${uc}`);
    const promptWithCue = makeValidPrompt({
      'Conversation Flow': `- Ask softly: ${entry.hindiReasonCheck}`
    });
    const audit = checkPrompt(promptWithCue, 'Hindi');
    assert.equal(
      audit.warnings.some(w => w.code === 'either_or_question'),
      false,
      `either_or_question triggered on reason discovery line for ${uc}: ${entry.hindiReasonCheck}`
    );
  }
});

test('Phase 2 AI Prompt Architect: validators, dynamic STT aliases, openingMode separation, and U12 deliverables', () => {
  // 1. Prompt-validators: leaked branch phone, phantom booking, ji_only honorific leak, day_only proactive time ask, banned closing starter
  const basePrompt = makeValidPrompt()
    .replace('## Ending the Call\n- Standard instructions for Ending the Call.', '## Ending the Call\n"ठीक है जी, आपकी विज़िट पक्की कर दी है सर, किस समय आएंगे? फ़ोन नंबर 9876543210 पर कॉल करें।"');
  const strictAudit = checkPrompt(basePrompt, {
    language: 'Hindi',
    structure: 'new',
    noBranchPhones: true,
    allowedTransferPhones: ['9111122222'],
    honorificStyle: 'ji_only',
    scheduleDepth: 'day_only',
    hasBookingTool: false
  });
  const errCodes = new Set(strictAudit.errors.map(e => e.code));
  const warnCodes = new Set(strictAudit.warnings.map(w => w.code));
  assert.ok(errCodes.has('leaked_branch_phone'), 'Should catch leaked dealership phone number');
  assert.ok(errCodes.has('phantom_booking_claim'), 'Should catch phantom booking claim');
  assert.ok(warnCodes.has('honorific_leak'), 'Should flag sir/maam under ji_only');
  assert.ok(warnCodes.has('proactive_time_ask_when_day_only'), 'Should flag proactive arrival-time question under day_only');
  assert.ok(warnCodes.has('banned_closing_opener'), 'Should flag banned closing starter');

  // Configured transfer phone is allowed
  const transferOkPrompt = makeValidPrompt().replace('- Standard instructions for Call Data.', '- Transfer Desk: 9111122222');
  const transferAudit = checkPrompt(transferOkPrompt, {
    language: 'Hindi',
    structure: 'new',
    noBranchPhones: true,
    allowedTransferPhones: ['+919111122222']
  });
  assert.equal(transferAudit.errors.some(e => e.code === 'leaked_branch_phone'), false);

  // 2. Greeting check respects Direct Purpose Hook on consultative sales (no false permission/pitch clash)
  const directSalesGreeting = checkGreeting('नमस्ते {{customer_name}} जी, मैं मोटर हब से प्रिया बोल रही हूँ। आपने नई बाइक की इन्क्वायरी की थी, कौन सा मॉडल पसंद है?', {
    language: 'Hindi',
    direction: 'outbound',
    consultative: true,
    openingMode: 'direct_purpose'
  });
  assert.equal(directSalesGreeting.ok, true);
  assert.equal(directSalesGreeting.warnings.some(w => w.code === 'consultative_greeting' || w.code === 'consultative_greeting_pitch'), false);

  // 3. Dynamic STT aliases + unknownTopics + no openingMode conflict in formatBrief
  const split = classifyAndBuildKnowledgePayload({
    alpflowMeta: { oem: 'Hero', use_case: 'Service-Feedback', dealer_name: 'Kadam Hero' },
    step2Data: {
      segment: '2W',
      selectedModels: ['Splendor Plus', 'Xtreme 160R'],
      branches: [{ name: 'Station Road Branch', city: 'Kolhapur', address: 'Station Road' }],
      hours: { openAllDays: false, openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], openTime: '09:30 AM', closeTime: '06:30 PM' },
      voice: { language: 'Hindi', handoff: 'team_callback', honorific_style: 'ji_only', schedule_depth: 'day_only' },
      openingConfig: { mode: 'direct_purpose', personaName: 'राधिका', customLine: '' },
      useCaseAnswers: {
        feedback_questions: [{ id: 'fb1', type: 'rating_5', question: 'सर्विस कैसी रही?', options: '1,2,3,4,5', required: true }]
      }
    }
  });
  assert.ok(split.scriptData.sttAliases.some(s => s.includes('Station Road Branch')));
  assert.ok(split.scriptData.sttAliases.some(s => s.includes('Xtreme 160R')));
  assert.ok(split.scriptData.sttAliases.some(s => s.includes('दस')));
  assert.ok(split.scriptData.unknownTopics.length >= 2);

  const brief = formatBrief({
    company: 'Kadam Hero',
    businessDescription: 'Authorised Hero 2W dealer',
    industry: 'automobile',
    useCase: 'Sales-lead inquiry',
    crmUseCase: 'Sales-lead inquiry',
    consultative: true,
    language: 'Hindi',
    dataColumns: ['Customer Name', 'Mobile Number', 'Interested Model'],
    openingConfig: { mode: 'direct_purpose', personaName: 'प्रिया' },
    sttAliases: split.scriptData.sttAliases,
    unknownTopics: split.scriptData.unknownTopics
  });
  assert.match(brief, /Greeting \(Direct Purpose Hook\)/);
  assert.doesNotMatch(brief, /Greeting: soft permission opening only/);
  assert.match(brief, /## Dynamic STT & Phonetic Recognition Hints/);
  assert.match(brief, /## Not Known — Never Invent or Quote/);
  assert.match(brief, /Model Lock & Fuel Lock/);

  // 4. U12 CRM Deliverables fallback generation
  const insDelivs = defaultU12FallbackDeliverables({ crmUseCase: 'Insurance-Renewal', callDirection: 'outbound' });
  assert.ok(insDelivs.some(d => d.isGoal));
  assert.ok(insDelivs.some(d => /Policy renewal status/i.test(d.question)));
  const fbDelivs = defaultU12FallbackDeliverables({ crmUseCase: 'Service-Feedback', callDirection: 'outbound' });
  assert.ok(fbDelivs.some(d => /Safety or complaint urgency/i.test(d.question)));
});

test('Phase 3 RAG Quality: fixes raw_text chunk search, Devanagari/cross-script matching, atomic branches, and 1-click coverage', () => {
  // 1. searchLocalAttachedKbs now properly retrieves raw_text chunks (not just FAQs)
  const rawOnlyHits = searchLocalAttachedKbs([
    {
      id: 'kb-raw-1',
      name: 'Workshop Policy KB',
      source_type: 'text',
      faqs: [],
      raw_text: '## Service Pickup Facility\nDoorstep pickup and drop is free within five kilometers of Station Road workshop.'
    }
  ], 'पिकअप सुविधा मिलती है क्या?');
  assert.ok(rawOnlyHits.length > 0, 'Expected raw_text chunk match on Hindi query');
  assert.equal(rawOnlyHits[0].sourceType, 'Chunk');
  assert.match(rawOnlyHits[0].text, /Doorstep pickup and drop/);

  // 2. Multi-branch atomic chunking + balanced models + bilingual FAQs + Indic search
  const split = classifyAndBuildKnowledgePayload({
    alpflowMeta: { oem: 'Hero', use_case: 'Service-Offer', dealer_name: 'Shree Hero' },
    step2Data: {
      segment: '2W',
      selectedModels: ['Splendor Plus', 'Xtreme 160R', 'Passion Plus', 'Glamour', 'Pleasure Plus', 'Xoom 110'],
      priceMode: 'share',
      modelPrices: {
        'Splendor Plus': { priceType: 'Ex-showroom', amount: 'Seventy six thousand rupees', isNone: false }
      },
      branches: [
        { name: 'City Center Workshop', address: 'MG Road', city: 'Indore', closedDaysOverride: 'Closed Sunday' },
        { name: 'Bypass Hub', address: 'AB Bypass', city: 'Indore', closedDaysOverride: 'Closed Wednesday' }
      ],
      hours: { openAllDays: false, openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], openTime: '09:30 AM', closeTime: '06:30 PM' },
      useCaseAnswers: {
        service_offer_details: 'Twenty five percent discount on paid service labour plus free nitrogen checkup.',
        service_offer_validity: 'Valid till thirty first December.',
        workshop_perks: ['doorstep_pickup']
      }
    }
  });

  // Per-branch atomic FAQ & balanced 4-model groups
  assert.ok(split.kbData.faqs.some(f => f.question.includes('Bypass Hub')));
  assert.ok(split.kbData.sections.find(s => s.title.includes('Available Hero Models')).text.includes('\n\n'));

  const hiSundayHits = searchPreviewKnowledge({ query: 'रविवार को खुला रहता है क्या?', chunks: split.kbData.chunks, faqs: split.kbData.faqs });
  assert.ok(hiSundayHits.length > 0 && hiSundayHits[0].score >= 35, 'Devanagari Sunday query should match timings');

  const modelHits = searchPreviewKnowledge({ query: 'Xtreme160R कीमत', chunks: split.kbData.chunks, faqs: split.kbData.faqs });
  assert.ok(modelHits.some(h => h.title.includes('Xtreme 160R') || h.displayAnswer.includes('Xtreme 160R')), 'Alphanumeric split should match Xtreme 160R');

  const hiOfferHits = searchPreviewKnowledge({ query: 'ऑफ़र छूट वैलिडिटी कब तक', chunks: split.kbData.chunks, faqs: split.kbData.faqs });
  assert.ok(hiOfferHits.length > 0, 'Devanagari offer/validity query should hit Service-Offer FAQ');

  // 3. 1-click Auto RAG coverage audit
  const coverage = evaluatePreviewRagCoverage({
    kbData: split.kbData,
    step2Data: {
      branches: [{ name: 'City Center Workshop', address: 'MG Road', city: 'Indore' }],
      selectedModels: ['Splendor Plus']
    },
    alpflowMeta: { oem: 'Hero', use_case: 'Service-Offer', dealer_name: 'Shree Hero' }
  });
  assert.ok(coverage.totalCount >= 4);
  assert.ok(coverage.coveragePct >= 75, `Expected >= 75% coverage, got ${coverage.coveragePct}% (${JSON.stringify(coverage.probes)})`);
  const structured = buildStructuredCoverageProbes({
    kbData: split.kbData,
    step2Data: { branches: [{ name: 'City Center Workshop' }], selectedModels: ['Splendor Plus'] },
    alpflowMeta: { oem: 'Hero', use_case: 'Insurance-Renewal', dealer_name: 'Shree Hero' }
  });
  assert.ok(structured.some(p => p.category === 'Insurance Docs & Claim'));
});

test('Pasted Custom Flow & Auto-Adapted OEM/Dealer Objection RAG Engine', () => {
  const rawPasted = [
    '1. Greet warmly as Radhika from dealership and ask how vehicle is running',
    '2. Share maintenance value angle and invite for workshop day',
    '3. Call 9876543210 if customer wants branch phone',
    'If customer says free washing milegi kya -> Offer complimentary dry wash on checkup',
    'Objection: budget tight -> Share upfront estimate policy without pressure'
  ].join('\n');

  const parsed = extractPastedFlowAndObjections({ pastedFlowText: rawPasted, noBranchPhones: true });
  assert.equal(parsed.pastedFlowGoals.length, 3);
  assert.equal(parsed.pastedObjections.length, 2);
  assert.equal(parsed.pastedFlowGoals.some(g => g.includes('9876543210')), false, 'Raw phone numbers must be sanitized');
  assert.ok(parsed.pastedFlowGoals.some(g => g.includes('[team callback]')));

  const paidObj = buildTailoredObjectionPlaybook({
    oem: 'Hero',
    segment: '2W',
    useCase: 'Paid Service',
    dealerName: 'Shree Hero',
    selectedModels: ['Splendor Plus'],
    pastedObjections: parsed.pastedObjections
  });
  assert.ok(paidObj.length >= 5);
  assert.ok(paidObj.some(e => e.chunkText.includes('Shree Hero') && e.chunkText.includes('Hero')));

  const split = classifyAndBuildKnowledgePayload({
    alpflowMeta: { oem: 'Hero', use_case: 'Paid Service', dealer_name: 'Shree Hero' },
    step2Data: {
      segment: '2W',
      selectedModels: ['Splendor Plus'],
      flowMode: 'pasted',
      pastedFlowText: rawPasted,
      branches: [{ name: 'Main Workshop', address: 'Station Road', city: 'Pune' }],
      hours: { openAllDays: false, openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], openTime: '09:30 AM', closeTime: '06:30 PM' }
    }
  });

  assert.equal(split.scriptData.flowMode, 'pasted');
  assert.equal(split.scriptData.pastedFlowGoals.length, 3);
  assert.ok(split.scriptData.tailoredObjectionsCount >= 5);
  assert.ok(split.kbData.sections.some(s => /Objection & Situational Playbook/.test(s.title)));

  // Live RAG matches both pasted objection AND auto-adapted OEM objection
  const objHit = searchPreviewKnowledge({ query: 'बाहर का मैकेनिक सस्ता है', chunks: split.kbData.chunks, faqs: split.kbData.faqs });
  assert.ok(objHit.length > 0 && objHit[0].score >= 35, 'Hindi local mechanic objection should hit Shree Hero tailored RAG');

  const brief = formatBrief({
    company: 'Shree Hero',
    businessDescription: 'Authorised Hero workshop',
    industry: 'automobile',
    useCase: 'Paid Service',
    crmUseCase: 'Paid Service',
    language: 'Hindi',
    flowMode: split.scriptData.flowMode,
    pastedFlowText: split.scriptData.pastedFlowText,
    pastedFlowGoals: split.scriptData.pastedFlowGoals,
    tailoredObjectionsCount: split.scriptData.tailoredObjectionsCount,
    knowledgeBases: [{ name: 'Shree Hero KB', source_type: 'faq', chunk_count: 8 }]
  });
  assert.match(brief, /## Owner Pasted Conversation Flow/);
  assert.match(brief, /## Dealership Objection Playbook in Knowledge Base/);
});

test('4-Family Objection Engine, Custom Override Precedence, Express Script Extractor & Core Rules Formatter', () => {
  const {
    resolveObjectionFamily,
    buildFamilyObjectionDefaults,
    mergeObjectionPlaybooks,
    extractVariablesFromScript,
    extractOpeningLineFromScript
  } = require('../src/config/objectionPlaybooks');
  const { cleanCoreRulesFormatting } = require('../src/services/agent-prompt-generator.service');

  // 1. All 4 families + inbound resolve accurately
  assert.equal(resolveObjectionFamily('Paid Service'), 'service');
  assert.equal(resolveObjectionFamily('Service-Offer'), 'service');
  assert.equal(resolveObjectionFamily('Sales-offer'), 'sales');
  assert.equal(resolveObjectionFamily('Insurance Renewal'), 'insurance');
  assert.equal(resolveObjectionFamily('Service-Feedback'), 'feedback');
  assert.equal(resolveObjectionFamily('Inbound Helpline / Reception'), 'inbound');

  // 2. Service-Offer includes labour-vs-parts + AMC member defaults
  const svcOfferDefaults = buildFamilyObjectionDefaults({
    oem: 'Honda',
    segment: '2W',
    useCase: 'Service-Offer',
    dealerName: 'Sahil Honda',
    weeklyOffSummary: 'Branch 1: closed Sun'
  });
  assert.ok(svcOfferDefaults.some(e => e.id === 'svc_offer_scope'));
  assert.ok(svcOfferDefaults.some(e => e.id === 'svc_already_amc'));
  assert.ok(svcOfferDefaults.length >= 8);

  // 3. Custom objection overrides matching default without losing non-overlapping defaults
  const merged = mergeObjectionPlaybooks({
    customObjections: [
      { trigger: 'local mechanic is cheaper', response: 'Hum genuine Honda parts aur 6 month service guarantee dete hain.' }
    ],
    familyDefaults: svcOfferDefaults,
    dealerName: 'Sahil Honda'
  });
  assert.equal(merged.customCount, 1);
  assert.equal(merged.overriddenCount, 1);
  assert.equal(merged.entries.some(e => e.id === 'svc_local_mechanic'), false);
  assert.ok(merged.entries.some(e => e.source === 'custom_override' && /genuine Honda parts/.test(e.answer)));

  // 4. Express script extractor pulls opening line & {{variables}}
  const rawScript = [
    'Opening: नमस्कार {{customer_name}} जी, मैं साहिल होंडा से राधिका बोल रही हूँ।',
    'Stage 1: Confirm {{vehicle_model}} running condition.',
    'Stage 2: Remind due {{service_type}}.'
  ].join('\n');
  assert.match(extractOpeningLineFromScript(rawScript), /नमस्कार \{\{customer_name\}\} जी/);
  assert.deepEqual(extractVariablesFromScript(rawScript), ['customer_name', 'vehicle_model', 'service_type']);

  // 5. Core Rules formatter breaks jammed sentences into clean bullets
  const jammed = '# Agent\n\n## Core Rules\nNever confirm slot.Ask only day.Health first.\n\n## Next\nKeep it.';
  const cleaned = cleanCoreRulesFormatting(jammed);
  assert.match(cleaned, /- Never confirm slot\.\n- Ask only day\.\n- Health first\./);
  assert.match(cleaned, /## Next\nKeep it\./);

  // 6. formatBrief includes Outbound Identity Lock & anti-repetition rules
  const brief = formatBrief({
    company: 'Sahil Honda',
    businessDescription: 'Honda 2W workshop',
    industry: 'automobile',
    useCase: 'Paid Service',
    language: 'Hindi',
    callDirection: 'outbound',
    scheduleRuleNote: 'Main Workshop: closed Sun'
  });
  assert.match(brief, /Outbound Identity Lock/);
  assert.match(brief, /Anti-repetition/);
  assert.match(brief, /Main Workshop: closed Sun/);
});

test('Custom Opener Lock: owner-written Hindi greeting with {{customer_name}} passes checkGreeting without rewrite', () => {
  const { checkGreeting } = require('../src/services/ai-agent/prompt-validators');
  const ownerLine = 'नमस्कार मैं साहिल होंडा से राधिका बोल रही हूँ। {{customer_name}} जी से बात हो रही है मेरी।';
  const res = checkGreeting(ownerLine, {
    language: 'Hindi',
    direction: 'outbound',
    openingMode: 'custom_opener'
  });
  assert.equal(res.ok, true, `Expected custom_opener to pass checkGreeting, got errors: ${JSON.stringify(res.errors)}`);
});

test('Step 1 Script Compiler: extracts flow, few-shot turns, custom objections override, variables, deliverables & 1-click gap chips', async () => {
  const {
    compileScriptToBlueprint,
    refineScriptWithChat,
    applyGapChipPatch
  } = require('../src/services/ai-agent/script-compiler.service');

  const rawScript = [
    'Opening: नमस्ते {{customer_name}} जी, मैं साहिल होंडा से राधिका बोल रही हूँ। आपकी {{vehicle_model}} की सर्विस ड्यू है, क्या अभी बात हो सकती है?',
    'Step 1: Confirm if vehicle is running smoothly and ask preferred visit day.',
    'Step 2: Call 9876543210 is strictly banned on voice calls; note request and say team confirms.',
    'Objection: local mechanic is cheaper -> सर, हमारे यहाँ असली होंडा पार्ट्स और छह महीने की वारंटी मिलती है।'
  ].join('\n');

  const mockCompilerLlm = async () => ({
    model: 'mock-deepseek',
    data: {
      inferredMeta: {
        agentName: 'Sahil Honda Paid Service Agent',
        dealerName: 'Sahil Honda',
        oem: 'Honda',
        useCase: 'Paid Service',
        callDirection: 'outbound',
        primaryGoal: 'Note customer preferred workshop visit day'
      },
      openingLine: 'ignored when explicit Opening: label exists in script',
      flowStages: [
        { id: 'greet', title: 'Greeting & Context', goal: 'Introduce Sahil Honda and service reminder', condition: 'Call start', spokenSample: 'नमस्ते जी, आपकी गाड़ी की सर्विस ड्यू है।', onYesNext: 'ask_day', onNoNext: 'handle_objection' },
        { id: 'ask_day', title: 'Day Selection', goal: 'Capture preferred day cleanly', condition: 'Customer agrees to discuss', spokenSample: 'आप किस दिन वर्कशॉप ला सकते हैं?', onYesNext: 'closing', onNoNext: 'handle_objection' }
      ],
      fewShotTurns: [
        { stage: 'Day Selection', customerSays: 'कितने पैसे लगेंगे?', idealAgentReply: 'सही एस्टिमेट वर्कशॉप चेकअप के बाद टीम बताएगी जी। किस दिन आना ठीक रहेगा?' }
      ],
      objections: [
        { trigger: 'local mechanic is cheaper', response: 'सर, हमारे यहाँ असली होंडा पार्ट्स और छह महीने की वारंटी मिलती है।' }
      ],
      factsAndPolicies: [
        { topic: 'Genuine Parts Warranty', target: 'kb', detail: 'Genuine Honda parts include six month service warranty.', faqQuestion: 'Are parts genuine?', faqAnswer: 'Yes, genuine Honda parts with six month warranty.' }
      ],
      variables: [
        { key: 'vehicle_model', label: 'Vehicle Model', required: true, emptyFallback: 'Ask which Honda bike/scooter they own' }
      ],
      deliverables: [
        { key: 'preferred_visit_day', label: 'Preferred Visit Day', type: 'text', isGoal: true, description: 'Day customer wants to bring vehicle' }
      ],
      sttAliases: ['साहिल होंडा', 'एक्टिवा सिक्स जी'],
      unknownTopics: ['exact repair invoice amount before physical inspection'],
      gaps: []
    }
  });

  // 1. Short input throws clean 400 validation error
  await assert.rejects(
    () => compileScriptToBlueprint({ rawScript: 'hi', llmJsonFn: mockCompilerLlm }),
    err => err.status === 400
  );

  // 2. Compile full script deterministically + verify masked phone, custom opener lock, override count, variables, deliverables & gaps
  const compiled = await compileScriptToBlueprint({
    rawScript,
    essentials: { dealerName: 'Sahil Honda', oem: 'Honda', useCase: 'Paid Service', language: 'Hindi', additionalLanguages: ['English'] },
    llmJsonFn: mockCompilerLlm
  });

  assert.equal(compiled.openingLine, 'नमस्ते {{customer_name}} जी, मैं साहिल होंडा से राधिका बोल रही हूँ। आपकी {{vehicle_model}} की सर्विस ड्यू है, क्या अभी बात हो सकती है?');
  assert.equal(compiled.flowStages.length, 2);
  assert.equal(compiled.fewShotTurns.length, 1);
  assert.equal(compiled.objectionPlaybook.customCount, 1);
  assert.ok(compiled.objectionPlaybook.overriddenDefaultsCount >= 1);
  assert.ok(compiled.variables.some(v => v.key === 'customer_name'));
  assert.ok(compiled.variables.some(v => v.key === 'vehicle_model'));
  assert.ok(compiled.deliverables.some(d => d.key === 'preferred_visit_day' && d.isGoal));
  assert.ok(compiled.deliverables.some(d => d.key === 'call_outcome'));
  assert.equal(compiled.safetyAudit.totalCount, 12);
  // Hours, pickup-drop, and handoff were omitted from rawScript -> interactive elicitation chips must surface cleanly
  assert.ok(compiled.gaps.some(g => g.id === 'missing_hours_weekly_off'));
  assert.ok(compiled.gaps.some(g => g.id === 'missing_pickup_drop'));
  assert.ok(compiled.gaps.some(g => g.id === 'missing_handoff_rule'));

  // 3. Applying a 1-click gap chip adds the fact + objection cleanly and removes the resolved gap
  const afterPickupChip = applyGapChipPatch({
    compiledBlueprint: compiled,
    gapId: 'missing_pickup_drop',
    chipId: 'free_pickup'
  });
  assert.equal(afterPickupChip.gaps.some(g => g.id === 'missing_pickup_drop'), false);
  assert.ok(afterPickupChip.factsAndPolicies.some(f => /pickup/i.test(f.topic)));
  assert.ok(afterPickupChip.objections.some(o => /pickup/i.test(o.trigger)));

  // 4. Chat refine edits script & compiles updated blueprint in one call
  let callIndex = 0;
  const mockRefineAndCompile = async () => {
    callIndex += 1;
    if (callIndex === 1) {
      return {
        model: 'mock-deepseek',
        data: {
          assistantReply: 'Sunday off rule aur Mon-Sat timings add kar di hain.',
          updatedScript: `${rawScript}\nWorkshop open Mon to Sat nine thirty AM to six thirty PM, closed Sunday.`,
          patchSummary: ['Added Mon-Sat hours and Sunday closed policy']
        }
      };
    }
    return mockCompilerLlm();
  };

  const refined = await refineScriptWithChat({
    currentScript: rawScript,
    instruction: 'Sunday band hai aur Mon-Sat 9:30 to 6:30 open rehta hai add karo',
    essentials: { dealerName: 'Sahil Honda', oem: 'Honda', useCase: 'Paid Service', language: 'Hindi' },
    llmJsonFn: mockRefineAndCompile
  });
  assert.match(refined.assistantReply, /Sunday off/i);
  assert.match(refined.updatedScript, /closed Sunday/i);
  // Once Sunday hours exist in updatedScript, missing_hours_weekly_off gap should vanish automatically!
  assert.equal(refined.compiled.gaps.some(g => g.id === 'missing_hours_weekly_off'), false);
});

test('Step 2 3-Tier Builder: auto-splits compiled script into Scoped RAG KBs, brief few-shot anchors & CRM deliverables', async () => {
  const {
    compileScriptToBlueprint,
    buildKnowledgeFromCompiled,
    mapCompiledDeliverables,
    buildAnswersAndMetaFromCompiled
  } = require('../src/services/ai-agent/script-compiler.service');

  const rawScript = [
    'Opening: नमस्ते {{customer_name}} जी, मैं साहिल होंडा से राधिका बोल रही हूँ। आपकी {{vehicle_model}} की सर्विस के लिए कॉल किया है, क्या अभी बात हो सकती है?',
    'Step 1: Confirm vehicle condition and ask which day suits for workshop visit.',
    'Objection: pickup drop hai kya? -> जी हाँ, नज़दीकी एरिया के लिए फ्री पिकअप उपलब्ध है।'
  ].join('\n');

  const compiled = await compileScriptToBlueprint({
    rawScript,
    essentials: {
      agentName: 'Sahil Honda Paid Service Studio',
      dealerName: 'Sahil Honda',
      oem: 'Honda',
      useCase: 'Paid Service',
      language: 'Hindi',
      additionalLanguages: ['English']
    },
    llmJsonFn: async () => ({
      model: 'mock-deepseek',
      data: {
        inferredMeta: {
          agentName: 'Sahil Honda Paid Service Studio',
          dealerName: 'Sahil Honda',
          oem: 'Honda',
          useCase: 'Paid Service',
          callDirection: 'outbound',
          primaryGoal: 'Note preferred day for paid service'
        },
        openingLine: 'ignored',
        flowStages: [
          { id: 'confirm_condition', title: 'Check Condition', goal: 'Ask how vehicle is running', onYesNext: 'ask_day', onNoNext: 'handle_objection' },
          { id: 'ask_day', title: 'Capture Day', goal: 'Note preferred visit day', onYesNext: 'closing', onNoNext: 'close_polite' }
        ],
        fewShotTurns: [
          { stage: 'Capture Day', customerSays: 'कितना खर्च आएगा?', idealAgentReply: 'चेकअप के बाद सही एस्टिमेट टीम बताएगी जी। किस दिन आना ठीक रहेगा?' }
        ],
        objections: [
          { trigger: 'pickup drop hai kya?', response: 'जी हाँ, नज़दीकी एरिया के लिए फ्री पिकअप उपलब्ध है।' }
        ],
        factsAndPolicies: [
          { topic: 'Pickup & Drop', target: 'kb', detail: 'Free pickup and drop within nearby limits.', faqQuestion: 'Is pickup drop available?', faqAnswer: 'Yes, complimentary pickup and drop is available nearby.' },
          { topic: 'Booking Promise Rule', target: 'prompt', detail: 'Always say request noted and team confirms.' }
        ],
        variables: [
          { key: 'vehicle_model', label: 'Vehicle Model', required: true, emptyFallback: 'Ask which Honda bike/scooter' }
        ],
        deliverables: [
          { key: 'call_outcome', label: 'Call outcome', type: 'fixed', options: 'Success, Not interested, Callback requested, Already done', isGoal: true },
          { key: 'preferred_day', label: 'Preferred Visit Day', type: 'text', isGoal: false }
        ],
        sttAliases: ['साहिल होंडा', 'एक्टिवा'],
        unknownTopics: ['exact bill estimate before inspection'],
        gaps: []
      }
    })
  });

  // 1. Auto KB extraction + deliverables + zero-form answers/meta synthesis
  const kbPayload = buildKnowledgeFromCompiled(compiled);
  assert.ok(kbPayload.chunks.some(c => /Pickup & Drop/i.test(c.title)));
  assert.ok(kbPayload.faqs.some(f => /pickup drop/i.test(f.question)));
  assert.ok(kbPayload.promptAnchorFacts.some(l => /Booking Promise Rule/i.test(l)));

  const deliverables = mapCompiledDeliverables(compiled, { cleanDeliverablesFn: cleanDeliverables, ensureOutcomeOptionsFn: ensureOutcomeOptions });
  assert.equal(deliverables[0].isGoal, true);
  assert.ok(deliverables.some(d => /Do not call/i.test(d.options)));
  assert.ok(deliverables.some(d => /Preferred Visit Day/i.test(d.question)));

  const synthesized = buildAnswersAndMetaFromCompiled({ compiledBlueprint: compiled, rawScript });
  assert.equal(synthesized.alpflowMeta.dealer_name, 'Sahil Honda');
  assert.equal(synthesized.alpflowMeta.oem, 'Honda');
  assert.equal(synthesized.answers.language, 'Hindi');
  assert.deepEqual(synthesized.answers.additional_languages, ['English']);

  // 2. prepareBuildContext creates 2 scoped KBs & formats brief with few-shot + state flow
  const createdKbs = [];
  const ctx = await prepareBuildContext({
    job: { user_id: 'user-1' },
    answers: synthesized.answers,
    followUps: [],
    knowledgeBases: [],
    alpflowMeta: synthesized.alpflowMeta,
    compiledBlueprint: compiled,
    createKbFn: async (cfg) => {
      const id = `kb-auto-${createdKbs.length + 1}`;
      createdKbs.push({ id, ...cfg });
      return { id };
    },
    getKbSummariesFn: async (links) => links.map((l, i) => ({
      id: l.knowledge_base_id,
      name: createdKbs[i]?.name || 'KB',
      source_type: createdKbs[i]?.sourceType || 'faq',
      chunk_count: 5,
      usage_hint: l.usage_hint
    }))
  });

  assert.equal(createdKbs.length, 2);
  assert.equal(ctx.combinedKnowledgeBases.length, 2);
  assert.equal(ctx.brief.flowMode, 'script_studio');
  assert.equal(ctx.brief.openingConfig.mode, 'custom_opener');
  assert.equal(ctx.brief.openingConfig.customLine, compiled.openingLine);
  assert.equal(ctx.brief.fewShotTurns.length, 1);
  assert.ok(Array.isArray(ctx.brief.scriptStudioDeliverables) && ctx.brief.scriptStudioDeliverables.length >= 2);

  const briefText = formatBrief(ctx.brief);
  assert.match(briefText, /Compiled State Flow Stages/);
  assert.match(briefText, /Golden Few-Shot Dialogue Anchors/);
  assert.match(briefText, /चेकअप के बाद सही एस्टिमेट/);
  assert.match(briefText, /Booking Promise Rule/);

  // 3. Graceful fallback when KB creation fails -> inline facts preserved in brief.facts
  const fallbackCtx = await prepareBuildContext({
    job: { user_id: 'user-1' },
    answers: synthesized.answers,
    followUps: [],
    knowledgeBases: [],
    alpflowMeta: synthesized.alpflowMeta,
    compiledBlueprint: compiled,
    createKbFn: async () => { throw new Error('Simulated KB quota error'); },
    getKbSummariesFn: async () => []
  });
  assert.equal(fallbackCtx.combinedKnowledgeBases.length, 0);
  assert.match(fallbackCtx.brief.facts, /Free pickup and drop/);
});

test('Step 3 Train-by-Chat & Pre-Publish Stress Suite: simulates unsaved blueprints, updates KB + prompt cleanly, and replays', async () => {
  const { compileScriptToBlueprint } = require('../src/services/ai-agent/script-compiler.service');

  const compiled = await compileScriptToBlueprint({
    rawScript: [
      'Opening: नमस्ते {{customer_name}} जी, मैं साहिल होंडा से राधिका बोल रही हूँ। आपकी सर्विस के लिए कॉल किया है, क्या बात हो सकती है?',
      'Step 1: Confirm bike running condition and note preferred day.',
      'Fact: Workshop is open Monday to Saturday nine thirty AM to six thirty PM, closed Sunday.'
    ].join('\n'),
    essentials: { dealerName: 'Sahil Honda', oem: 'Honda', useCase: 'Paid Service', language: 'Hindi' },
    llmJsonFn: async () => ({
      model: 'mock-deepseek',
      data: {
        inferredMeta: { dealerName: 'Sahil Honda', oem: 'Honda', useCase: 'Paid Service', callDirection: 'outbound', primaryGoal: 'Note preferred day' },
        openingLine: 'ignored',
        flowStages: [{ id: 'day', title: 'Preferred Day', goal: 'Capture day', onYesNext: 'close', onNoNext: 'close' }],
        fewShotTurns: [{ stage: 'Preferred Day', customerSays: 'रविवार को खुला है?', idealAgentReply: 'रविवार को वर्कशॉप बंद रहती है जी, सोमवार से शनिवार आ सकते हैं।' }],
        objections: [],
        factsAndPolicies: [{ topic: 'Hours', target: 'kb', detail: 'Open Monday to Saturday, closed Sunday.', faqQuestion: 'Sunday khula rehta hai kya?', faqAnswer: 'रविवार को वर्कशॉप बंद रहता है।' }],
        variables: [],
        deliverables: [],
        sttAliases: [],
        unknownTopics: [],
        gaps: []
      }
    })
  });

  // 1. Pre-publish compiled turn simulator invokes RAG search_kb & answers from compiled KB
  let turnCall = 0;
  const compiledTurn = await simulateCompiledTurn({
    compiledBlueprint: compiled,
    customerMessage: 'Sunday khula rehta hai kya?',
    llmJsonFn: async () => {
      turnCall += 1;
      if (turnCall === 1) {
        return { model: 'mock', data: { action: 'search_kb', search_query: 'Sunday khula rehta hai', spoken_reply: '', detected_intent: 'hours_query' } };
      }
      return { model: 'mock', data: { action: 'speak', spoken_reply: 'जी नहीं, रविवार को बंद रहता है। किस दिन आना ठीक रहेगा?', detected_intent: 'hours_query' } };
    }
  });
  assert.equal(compiledTurn.ragUsed, true);
  assert.equal(compiledTurn.ragSource, 'compiled_preview');
  assert.ok(compiledTurn.ragHits.length >= 1);
  assert.match(compiledTurn.spokenReply, /रविवार/);

  // 2. Pre-publish compiled stress suite runs all adversarial scenarios cleanly without DB save
  const suiteOut = await runCompiledStressSuite({
    compiledBlueprint: compiled,
    simulateTurnFn: async ({ customerMessage }) => ({
      spokenReply: /dobara mat|busy|drive/i.test(customerMessage)
        ? 'माफ़ कीजिए जी, अभी कॉल रखती हूँ। आपका दिन शुभ हो।'
        : 'जी बिल्कुल, आपकी रिक्वेस्ट नोट कर ली है जी।',
      action: /dobara mat|busy|drive|rakh raha/i.test(customerMessage) ? 'end_call' : 'speak',
      ragUsed: /offer|sunday|timing/i.test(customerMessage),
      ragHits: /offer|sunday|timing/i.test(customerMessage) ? [{ text: 'Open Mon-Sat' }] : [],
      checks: { wordCount: 9, tooLong: false, hasDigits: false, hasUnfilledToken: false, multipleQuestions: false, phantomBooking: false, leakedPhone: false, indicMismatch: false }
    })
  });
  assert.ok(suiteOut.totalScenarios >= 6);
  assert.equal(suiteOut.passedCount, suiteOut.totalScenarios);
  assert.equal(suiteOut.overallStatus, 'Ready');

  // 3. upsertTrainedAnchorInPrompt inserts cleanly and updates in-place on second teach without extra ## heading
  const basePrompt = makeValidPrompt();
  const once = upsertTrainedAnchorInPrompt(basePrompt, {
    customerUtterance: 'Pickup charges kitne hain?',
    idealReply: 'नज़दीकी एरिया के लिए फ्री पिकअप उपलब्ध है जी।',
    stageHint: 'Service'
  });
  assert.match(once, /### Trained Golden Replies/);
  assert.equal(checkPrompt(once, { language: 'Hindi', structure: 'new' }).ok, true);

  const twice = upsertTrainedAnchorInPrompt(once, {
    customerUtterance: 'Pickup charges kitne hain?',
    idealReply: 'पाँच किलोमीटर तक फ्री पिकअप उपलब्ध है जी।',
    stageHint: 'Service'
  });
  assert.equal((twice.match(/### Trained Golden Replies/g) || []).length, 1);
  assert.match(twice, /पाँच किलोमीटर/);
  assert.doesNotMatch(twice, /नज़दीकी एरिया/);

  // 4. trainTurnFromFeedback syncs KB + prompt + version audit + optional replay check
  const recordedVersions = [];
  let persistedPrompt = basePrompt;
  const trained = await trainTurnFromFeedback({
    agent: {
      id: 'agent-train-1',
      agent_name: 'Sahil Honda Agent',
      language: 'Hindi',
      system_instruction: basePrompt,
      first_message: 'नमस्ते जी!'
    },
    user: { id: 'admin-1' },
    customerUtterance: 'Pickup charges kitne hain?',
    badReply: 'Mujhe iski jaankari nahi hai.',
    idealReply: 'पाँच किलोमीटर तक फ्री पिकअप उपलब्ध है जी, रिक्वेस्ट नोट कर लूँ?',
    stageHint: 'Objection',
    saveAs: 'both',
    verifyReplay: true,
    quickFaqFn: async ({ question, answer }) => ({
      mode: 'updated',
      knowledgeBase: { id: 'kb-learned-1', name: 'Learned FAQs', faqCount: 1 },
      addedFaq: { question, answer },
      agent: null
    }),
    applyUpdateFn: async (ag, _u, fields) => {
      persistedPrompt = fields.system_instruction;
      return { ...ag, system_instruction: fields.system_instruction };
    },
    createVersionFn: async (row) => {
      recordedVersions.push(row);
      return row;
    },
    simulateTurnFn: async () => ({
      spokenReply: 'पाँच किलोमीटर तक फ्री पिकअप उपलब्ध है जी, रिक्वेस्ट नोट कर लूँ?',
      action: 'speak',
      ragUsed: true
    })
  });

  assert.equal(trained.trained, true);
  assert.equal(trained.kbUpdated, true);
  assert.equal(trained.promptUpdated, true);
  assert.equal(recordedVersions.length, 1);
  assert.equal(recordedVersions[0].source, 'chat_train');
  assert.match(persistedPrompt, /पाँच किलोमीटर/);
  assert.match(trained.replay.spokenReply, /फ्री पिकअप/);
});

test('Adaptive Price Table Parser, Particular Vehicle Lineup Lock & Data-Grounded Prompt Brief', async () => {
  const {
    parsePriceTableText,
    compileScriptToBlueprint,
    buildKnowledgeFromCompiled
  } = require('../src/services/ai-agent/script-compiler.service');

  const hondaSheet = [
    'SR. NO \t Model Name \t Ex-Showroom 01/10/26 \t Insurance(1+5) \t RTO \t EW \t ON ROAD \t ACCESSORIES \t On Road+Accessories \t HELMET \t TOTAL  \t Discount \t TOTAL  ',
    ' 1 \t ACTIVA STD-OBD2B \t77722\t 7,342 \t 8,544 \t 738 \t 94,346 \t 4,959 \t 99,305 \t 1,049 \t 1,00,354 \t 3,100 \t 97,254 ',
    ' 10 \t ADV160 STD  \t170000\t 12,764 \t 15,926 \t 894 \t 1,99,584 \t\t 1,99,584 \t 1,049 \t 2,00,633 \t 1,100 \t 1,99,533 ',
    ' 22 \tQC1\t90708\t 6,140 \t 5,404 \t 5,864 \t 1,08,116 \t 2,489 \t 1,10,605 \t 1,049 \t 1,11,654 \t 3,100 \t 1,08,554 '
  ].join('\n');

  const parsed = parsePriceTableText(hondaSheet);
  assert.equal(parsed.rowCount, 3);
  assert.equal(parsed.rows[0].modelName, 'ACTIVA STD-OBD2B');
  assert.match(parsed.rows[0].headline, /Base On-Road ₹94,346/);
  assert.match(parsed.rows[0].headline, /Discount ₹3,100/);
  assert.match(parsed.rows[0].headline, /Final Net Total ₹97,254/);
  assert.match(parsed.rows[0].fullBreakdown, /Total Before Discount: ₹1,00,354/);
  assert.equal(parsed.rows[1].modelName, 'ADV160 STD');
  assert.match(parsed.rows[2].headline, /Final Net Total ₹1,08,554/);

  const compiled = await compileScriptToBlueprint({
    rawScript: [
      'Opening: नमस्ते {{customer_name}} जी, मैं साहिल होंडा से मीरा बोल रही हूँ। आपकी इन्क्वायरी पर बात करनी थी, क्या अभी समय है?',
      'Stage 1: Ask which model customer prefers and quote headline price from Knowledge Base.'
    ].join('\n'),
    essentials: { dealerName: 'Sahil Honda', oem: 'Honda', useCase: 'Sales-lead inquiry', language: 'Hindi' },
    knowledgePack: {
      pricingPolicy: 'auto_from_kb',
      selectedModels: ['ACTIVA STD-OBD2B', 'QC1'],
      strictOnlyListed: true,
      priceTableText: hondaSheet,
      extraFacts: [{ topic: 'Showroom Hours', detail: 'Open Mon-Sat 10 AM to 7 PM, closed Sunday.' }],
      editableObjections: [{ trigger: 'Accessories nahi chahiye', response: 'बिना एक्सेसरीज़ के बेस ऑन-रोड प्राइस मिल जाएगा जी।' }]
    },
    llmJsonFn: async () => ({
      model: 'mock',
      data: {
        inferredMeta: { dealerName: 'Sahil Honda', oem: 'Honda', useCase: 'Sales-lead inquiry', callDirection: 'outbound', primaryGoal: 'Discuss preferred model and book showroom visit' },
        openingLine: 'ignored',
        flowStages: [{ id: 'model_price', title: 'Model & Price', goal: 'Understand preferred model and share headline price cleanly', onYesNext: 'visit', onNoNext: 'close' }],
        fewShotTurns: [{ stage: 'Model & Price', customerSays: 'एक्टिवा का प्राइस क्या है?', idealAgentReply: 'एक्टिवा स्टैंडर्ड डिस्काउंट के बाद सत्तानवे हज़ार दो सौ के करीब पड़ेगा जी, क्या आपको पूरा ब्रेकअप बताऊँ?' }],
        objections: [],
        factsAndPolicies: [],
        variables: [],
        deliverables: [],
        sttAliases: [],
        unknownTopics: [],
        gaps: []
      }
    })
  });

  // 1. Default pricingPolicy no longer forces blanket noPriceQuote!
  assert.equal(compiled.essentials.noPriceQuote, false);
  assert.equal(compiled.stats.priceModelsCount, 3);
  assert.equal(compiled.inventoryConfig.strictOnlyListed, true);
  assert.match(compiled.inventoryConfig.inventorySummary, /STRICTLY ONLY.*ACTIVA STD-OBD2B, QC1/);
  assert.equal(compiled.objectionPlaybook.customCount, 1);

  const kb = buildKnowledgeFromCompiled(compiled);
  assert.ok(kb.chunks.some(c => /ACTIVA STD-OBD2B/.test(c.title) && /97,254/.test(c.content)));
  assert.ok(kb.chunks.some(c => /Showroom Hours/.test(c.title)));

  // 2. prepareBuildContext + formatBrief emit adaptive pricing + inventory scope rules
  const ctx = await prepareBuildContext({
    job: { user_id: 'user-1' },
    answers: { call_direction: 'outbound', call_reason: 'Handle sales inquiry with price sheet', language: 'Hindi' },
    followUps: [],
    alpflowMeta: { oem: 'Honda', use_case: 'Sales-lead inquiry', dealer_name: 'Sahil Honda' },
    compiledBlueprint: compiled,
    createKbFn: async (cfg) => ({ id: `kb-${cfg.sourceType}` }),
    getKbSummariesFn: async (links) => links.map(l => ({ id: l.knowledge_base_id, name: l.knowledge_base_id, source_type: 'faq', chunk_count: 10 }))
  });
  assert.equal(ctx.brief.noPriceQuote, false);
  const briefOut = formatBrief(ctx.brief);
  assert.match(briefOut, /Adaptive Data-Grounded Pricing Rule/);
  assert.match(briefOut, /Dealership Lineup Scope: Dealership sells STRICTLY ONLY/);

  // 3. Single Mega-Script ONLY (zero separate knowledgePack!) auto-extracts lineup lock, prices, facts & objections
  const megaScriptOnly = await compileScriptToBlueprint({
    rawScript: [
      'Opening: नमस्ते {{customer_name}} जी, मैं साहिल होंडा से मीरा बोल रही हूँ। आपकी इन्क्वायरी पर कॉल किया है।',
      'Strictly sell only: ACTIVA STD-OBD2B, QC1',
      'Showroom Hours: Mon-Sat 10 AM to 7 PM, Sunday closed.',
      'Objection: Accessories nahi chahiye -> बिना एक्सेसरीज़ के बेस ऑन-रोड प्राइस मिल जाएगा जी।',
      hondaSheet
    ].join('\n'),
    essentials: { dealerName: 'Sahil Honda', language: 'Hindi' },
    llmJsonFn: async () => ({
      model: 'mock',
      data: {
        inferredMeta: { dealerName: 'Sahil Honda', oem: 'Honda', useCase: 'Sales-lead inquiry', callDirection: 'outbound', primaryGoal: 'Discuss models and prices' },
        openingLine: 'ignored',
        flowStages: [{ id: 's1', title: 'Price & Visit', goal: 'Discuss model price cleanly', onYesNext: 'close', onNoNext: 'close' }],
        fewShotTurns: [],
        objections: [],
        factsAndPolicies: [],
        variables: [],
        deliverables: [],
        sttAliases: [],
        unknownTopics: [],
        gaps: []
      }
    })
  });
  assert.equal(megaScriptOnly.inventoryConfig.strictOnlyListed, true);
  assert.deepEqual(megaScriptOnly.inventoryConfig.selectedModels, ['ACTIVA STD-OBD2B', 'QC1']);
  assert.equal(megaScriptOnly.stats.priceModelsCount, 3);
  assert.ok(megaScriptOnly.factsAndPolicies.some(f => /Showroom Hours/i.test(f.topic)));
  assert.ok(megaScriptOnly.objections.some(o => /Accessories nahi chahiye/i.test(o.trigger)));
});

test('Script Compiler Resilience: disables thinking, compacts huge TSV rows for LLM, and falls back deterministically on LLM timeout', async () => {
  const { compileScriptToBlueprint } = require('../src/services/ai-agent/script-compiler.service');
  const bigTable = [
    'SR. NO\tModel Name\tEx-Showroom\tInsurance\tRTO\tEW\tON ROAD\tACCESSORIES\tOn Road+Accessories\tHELMET\tTOTAL\tDiscount\tTOTAL',
    ...Array.from({ length: 12 }, (_, idx) =>
      `${idx + 1}\tMODEL-${idx + 1}\t${70000 + idx * 1000}\t7,000\t8,000\t700\t85,700\t2,000\t87,700\t1,000\t88,700\t1,500\t87,200`
    )
  ].join('\n');

  let capturedCall = null;
  const compiledFast = await compileScriptToBlueprint({
    rawScript: [
      'Opening: नमस्ते {{customer_name}} जी, मैं साहिल होंडा से बोल रही हूँ।',
      'Stage 1: Confirm preferred model and share net price cleanly.',
      bigTable
    ].join('\n'),
    essentials: { dealerName: 'Sahil Honda', language: 'Hindi' },
    llmJsonFn: async (opts) => {
      capturedCall = opts;
      return {
        model: 'mock',
        data: {
          inferredMeta: { dealerName: 'Sahil Honda', oem: 'Honda', useCase: 'Sales-lead inquiry', callDirection: 'outbound' },
          openingLine: 'ignored',
          flowStages: [{ id: 's1', title: 'Model & Price', goal: 'Share accurate net price', onYesNext: 'close', onNoNext: 'close' }],
          fewShotTurns: [],
          objections: [],
          factsAndPolicies: [],
          variables: [],
          deliverables: [],
          sttAliases: [],
          unknownTopics: [],
          gaps: []
        }
      };
    }
  });
  assert.equal(capturedCall.thinking, false);
  assert.match(capturedCall.user, /additional tabular price\/catalog rows omitted here/);
  assert.equal(compiledFast.stats.priceModelsCount, 12);
  assert.equal(compiledFast.compileMode, 'llm');

  const fallbackCompiled = await compileScriptToBlueprint({
    rawScript: [
      'Opening: नमस्ते {{customer_name}} जी, मैं साहिल होंडा से राधिका बोल रही हूँ। क्या अभी बात हो सकती है?',
      'Strictly sell only: ACTIVA STD-OBD2B, QC1',
      'Showroom Hours: Mon-Sat 10 AM to 7 PM, Sunday closed.',
      'Stage 1 — Check Interest:',
      'Agent: आपकी पसंद कौन सा मॉडल है जी?',
      '- If ok -> Stage 2',
      'Stage 2 — Showroom Visit:',
      'Agent: किस दिन विज़िट करेंगे?',
      'Objections:',
      'Objection: Accessories nahi chahiye -> सर, बिना एक्सेसरीज़ के बेस ऑन-रोड रेट भी मिल जाएगा।',
      bigTable
    ].join('\n'),
    essentials: { dealerName: 'Sahil Honda', oem: 'Honda', useCase: 'Sales-lead inquiry', language: 'Hindi' },
    llmJsonFn: async () => {
      const err = new Error('Gateway 504 timeout');
      err.status = 504;
      throw err;
    }
  });

  assert.equal(fallbackCompiled.compileMode, 'deterministic_fallback');
  assert.match(fallbackCompiled.openingLine, /साहिल होंडा से राधिका/);
  assert.equal(fallbackCompiled.stats.priceModelsCount, 12);
  assert.equal(fallbackCompiled.inventoryConfig.strictOnlyListed, true);
  assert.equal(fallbackCompiled.flowStages.length, 2);
  assert.equal(fallbackCompiled.flowStages[0].title, 'Check Interest');
  assert.equal(fallbackCompiled.flowStages[1].title, 'Showroom Visit');
  assert.match(fallbackCompiled.flowStages[0].spokenSample, /पसंद कौन सा मॉडल/);
  assert.ok(fallbackCompiled.objections.some(o => /Accessories nahi chahiye/i.test(o.trigger)));
  assert.ok(fallbackCompiled.factsAndPolicies.some(f => /Showroom Hours/i.test(f.topic)));

  const { simulateCompiledTurn, runCompiledStressSuite } = require('../src/services/ai-agent/simulator.service');
  const failingLlm = async () => {
    throw new Error('SARVAM_API_KEY is not configured in backend environment variables.');
  };

  const simTurn = await simulateCompiledTurn({
    compiledBlueprint: fallbackCompiled,
    customerMessage: 'Accessories nahi chahiye',
    llmJsonFn: failingLlm
  });
  assert.equal(simTurn.simMode, 'local_fallback');
  assert.equal(simTurn.ragUsed, true);
  assert.equal(simTurn.matchedSource?.type, 'kb');
  assert.match(simTurn.spokenReply, /बेस ऑन-रोड/);

  const customStepBlueprint = {
    ...fallbackCompiled,
    flowStages: [
      { id: 'step_custom', title: 'Pitch Offer', goal: 'Share seasonal discount', spokenSample: 'हमारे शोरूम में त्योहार ऑफर चल रहा है जी, किस दिन आ पाएंगे?' }
    ]
  };
  const stepTurn = await simulateCompiledTurn({
    compiledBlueprint: customStepBlueprint,
    customerMessage: 'Yes, bataiye',
    llmJsonFn: failingLlm
  });
  assert.equal(stepTurn.matchedSource?.type, 'step');
  assert.match(stepTurn.spokenReply, /त्योहार ऑफर/);

  const suiteOut = await runCompiledStressSuite({
    compiledBlueprint: fallbackCompiled,
    llmJsonFn: failingLlm
  });
  assert.ok(suiteOut.totalScenarios >= 7);
  assert.ok(suiteOut.readinessScore > 0);
  assert.equal(suiteOut.scenarios.some(s => s.status === 'error'), false);
});
