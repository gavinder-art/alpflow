const test = require('node:test');
const assert = require('node:assert/strict');

const {
  UNIVERSAL_QUESTIONS,
  answerProblems,
  pruneAnswers,
  resolveQuestion,
  isQuestionVisible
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
  toFillQuestions,
  replaceToFill
} = require('../src/services/ai-agent/builder.service');
const {
  evaluateProposal,
  plainWords,
  plainDoubts,
  buildPhoneMatchVariants,
  extractPreLookupPhone
} = require('../src/services/ai-agent/helper.service');
const {
  extractGoalFromDeliverables,
  agentContentRevision
} = require('../src/services/ai-agent/agent-helpers');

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
