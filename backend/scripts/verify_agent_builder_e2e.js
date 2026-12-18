/* eslint-disable no-console */
// End-to-End Verification across Stages 1–6 (Prisma DB, Seeded Data, Live Express APIs, RAG & Simulator).
// Non-destructive: executes read-only checks + stateless preview endpoints without dialing telephony or mutating Vistara upstream.
require('dotenv').config();
const assert = require('node:assert/strict');
const axios = require('axios');
const prisma = require('../src/config/prisma');
const { OEM_SEGMENTS, getModelsFor } = require('../src/config/oemCatalog');
const { USE_CASE_BLUEPRINTS, getFeedbackPresets } = require('../src/config/useCaseBlueprints');
const { checkPrompt, checkAgentText } = require('../src/services/ai-agent/prompt-validators');
const { mergeFeedbackDeliverables } = require('../src/services/ai-agent/builder.service');
const { classifyAndBuildKnowledgePayload } = require('../src/services/ai-agent/text-splitter.service');
const { formatBrief } = require('../src/services/agent-prompt-generator.service');
const { simulateAgentTurn, runAutoScenarios, inspectSpokenTurn } = require('../src/services/ai-agent/simulator.service');

const BASE_URL = process.env.E2E_BASE_URL || `http://localhost:${process.env.PORT || 3335}`;
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@alpever.com';
const ADMIN_PASS = process.env.E2E_ADMIN_PASSWORD || '12345678';

function extractCookieMap(setCookieHeaders = []) {
  const jar = {};
  for (const raw of setCookieHeaders) {
    const first = String(raw || '').split(';')[0];
    const eq = first.indexOf('=');
    if (eq > 0) {
      jar[first.slice(0, eq).trim()] = first.slice(eq + 1).trim();
    }
  }
  return jar;
}

async function run() {
  const summary = [];
  const pass = (stage, detail) => {
    summary.push({ stage, detail });
    console.log(`  ✔ [${stage}] ${detail}`);
  };

  console.log(`\n=== Alpflow Agent Builder E2E Verification (${BASE_URL}) ===\n`);

  // STAGE 1 & 6: PostgreSQL Schema, Indexes & Seeded Dealership Agents
  const serviceAgent = await prisma.callAgent.findUnique({
    where: { id: 'e913ef94-7afb-41b4-8029-1fd6f70a2e60' },
    include: { knowledgeBases: { include: { knowledgeBase: true } } }
  });
  const salesAgent = await prisma.callAgent.findUnique({
    where: { id: 'fd71502d-46d7-4d78-88c6-e7e91c1ca9bd' },
    include: { knowledgeBases: { include: { knowledgeBase: true } } }
  });

  const serviceOfferAgent = await prisma.callAgent.findUnique({
    where: { id: '22222222-2222-4222-8222-222222222201' },
    include: { knowledgeBases: { include: { knowledgeBase: true } } }
  });
  const inboundAgent = await prisma.callAgent.findUnique({
    where: { id: '22222222-2222-4222-8222-222222222202' },
    include: { knowledgeBases: { include: { knowledgeBase: true } } }
  });

  assert.ok(serviceAgent, 'Seeded Service Agent missing from PostgreSQL');
  assert.ok(salesAgent, 'Seeded Sales Agent missing from PostgreSQL');
  assert.ok(serviceOfferAgent, 'Seeded Service-Offer Agent missing from PostgreSQL');
  assert.ok(inboundAgent, 'Seeded Inbound Helpline Agent missing from PostgreSQL');
  assert.equal(serviceAgent.dealer_name, 'Medallion Hyundai');
  assert.equal(serviceAgent.oem, 'Hyundai');
  assert.equal(serviceAgent.use_case, 'Service');
  assert.equal(salesAgent.dealer_name, 'Kadam Hero');
  assert.equal(salesAgent.oem, 'Hero');
  assert.equal(salesAgent.use_case, 'Sales-offer');
  assert.equal(serviceOfferAgent.use_case, 'Service-Offer');
  assert.equal(inboundAgent.use_case, 'Inbound Helpline / Reception');
  assert.ok(serviceAgent.knowledgeBases.length >= 1, 'Seeded Service Agent has no attached KnowledgeBase');
  assert.ok(salesAgent.knowledgeBases.length >= 1, 'Seeded Sales Agent has no attached KnowledgeBase');
  assert.ok(serviceOfferAgent.knowledgeBases.length >= 1, 'Seeded Service-Offer Agent has no attached KnowledgeBase');
  assert.ok(inboundAgent.knowledgeBases.length >= 1, 'Seeded Inbound Helpline Agent has no attached KnowledgeBase');

  const indexes = await prisma.$queryRawUnsafe(`
    SELECT indexname FROM pg_indexes WHERE tablename = 'CallAgents';
  `);
  const indexNames = new Set((indexes || []).map(r => r.indexname));
  assert.ok(indexNames.has('CallAgents_org_id_is_deleted_idx'), 'Missing CallAgents_org_id_is_deleted_idx');
  assert.ok(indexNames.has('CallAgents_user_id_idx'), 'Missing CallAgents_user_id_idx');
  assert.ok(indexNames.has('CallAgents_oem_use_case_idx'), 'Missing CallAgents_oem_use_case_idx');
  pass('Stage 1 & 6 DB', 'Verified all 4 seeded dealership agents (incl. Service-Offer & Inbound Helpline), KBs, and indexes.');

  // STAGE 2: OEM & All-14 CRM Use-Case Catalog Sweep
  assert.equal(Object.keys(OEM_SEGMENTS).filter(k => k !== 'Other').length, 13);
  const allUseCases = Object.keys(USE_CASE_BLUEPRINTS);
  assert.equal(allUseCases.length, 14);
  for (const uc of allUseCases) {
    const ucSplit = classifyAndBuildKnowledgePayload({
      alpflowMeta: { oem: 'Hero', use_case: uc, dealer_name: 'Demo Motors' },
      step2Data: {
        segment: '2W',
        selectedModels: ['Splendor Plus'],
        branches: [{ name: 'Main Showroom', address: 'MG Road', city: 'Pune' }],
        hours: { openAllDays: false, openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], openTime: '09:30 AM', closeTime: '06:30 PM' }
      }
    });
    assert.ok(ucSplit.kbData.chunks.length >= 2, `Expected KB chunks for ${uc}`);
    const ucBrief = formatBrief({
      company: 'Demo Motors',
      businessDescription: `Hero ${uc}`,
      industry: 'automobile',
      useCase: uc,
      crmUseCase: uc,
      language: 'Hindi',
      dataColumns: ucSplit.scriptData.dataColumns,
      sttAliases: ucSplit.scriptData.sttAliases,
      unknownTopics: ucSplit.scriptData.unknownTopics
    });
    assert.match(ucBrief, /## Humanized Speaking & Scheduling Controls/);
  }
  assert.ok(getModelsFor('Hero', '2W').includes('Splendor Plus'));
  assert.ok(getModelsFor('Hyundai', '4W').includes('Creta'));
  assert.ok(getFeedbackPresets('Service-Feedback').length >= 3);
  pass('Stage 2 Catalog', 'Verified 13 OEMs, all 14 CRM use-case RAG splits & briefs, and feedback presets.');

  // STAGE 3: Live HTTP Auth + Split-Preview & Hinglish RAG Search
  const healthRes = await axios.get(`${BASE_URL}/api/health-check`, { timeout: 5000 });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.data.status, 'UP');

  const loginRes = await axios.post(`${BASE_URL}/api/auth/login`, {
    email: ADMIN_EMAIL,
    password: ADMIN_PASS
  }, { timeout: 5000 });
  assert.equal(loginRes.status, 200);

  const jar = extractCookieMap(loginRes.headers['set-cookie']);
  assert.ok(jar['__Secure-session'], 'Session cookie missing after login');
  assert.ok(jar['__Secure-csrf'], 'CSRF cookie missing after login');

  const authHeaders = {
    Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '),
    'X-CSRF-Token': jar['__Secure-csrf']
  };

  const cfgRes = await axios.get(`${BASE_URL}/api/ai-agent/config`, { headers: authHeaders, timeout: 5000 });
  assert.equal(cfgRes.status, 200);
  assert.equal(cfgRes.data.enabled, true);

  const splitPayload = {
    alpflowMeta: { oem: 'Hero', use_case: 'Sales-offer', dealer_name: 'Kadam Hero' },
    step2Data: {
      segment: '2W',
      selectedModels: ['Splendor Plus', 'Xtreme 125R'],
      priceMode: 'none',
      branches: [{ name: 'Main Showroom', address: 'Station Road', city: 'Kolhapur' }],
      hours: { openAllDays: false, openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], openTime: '09:30 AM', closeTime: '07:00 PM' },
      useCaseAnswers: {
        offer_types: ['cash_discount'],
        offer_details: 'Flat ₹5,000 festive discount on Splendor Plus.',
        offer_validity: 'Valid till 31 Dec 2026',
        primary_cta: 'showroom_visit'
      }
    },
    step3Overrides: {
      movedToKbIds: ['offer_validity']
    }
  };

  const splitRes = await axios.post(`${BASE_URL}/api/ai-agent/split-preview`, splitPayload, { headers: authHeaders, timeout: 5000 });
  assert.equal(splitRes.status, 200);
  assert.ok(splitRes.data.kbData.chunks.length >= 3);
  assert.ok(splitRes.data.kbData.faqs.length >= 2);
  assert.equal(splitRes.data.scriptData.kbOnlyRules.some(r => r.id === 'offer_validity'), true);

  const ragRes = await axios.post(`${BASE_URL}/api/ai-agent/test-rag-preview`, {
    ...splitPayload,
    query: 'Kya Sunday ko showroom khula rehta hai?'
  }, { headers: authHeaders, timeout: 5000 });
  assert.equal(ragRes.status, 200);
  assert.ok(ragRes.data.matches.length >= 1, 'Expected Hinglish Sunday RAG match');

  const covRes = await axios.post(`${BASE_URL}/api/ai-agent/test-rag-coverage`, splitPayload, { headers: authHeaders, timeout: 5000 });
  assert.equal(covRes.status, 200);
  assert.ok(covRes.data.coveragePct >= 75, `Expected live RAG coverage >= 75%, got ${covRes.data.coveragePct}%`);
  pass('Stage 3 Live APIs', `Auth + split-preview (${splitRes.data.kbData.chunks.length} chunks) + Hinglish RAG (${ragRes.data.matches[0].score}% top) + Coverage (${covRes.data.coveragePct}%).`);

  // STAGE 4: Compact RAG Validator & Strict Phase 2 Checks across Seeded Agents
  const checkOk = checkPrompt(salesAgent.system_instruction, {
    language: 'Hindi',
    structure: 'new',
    ragMode: true,
    noPriceQuote: true
  });
  assert.equal(checkOk.ok, true, `Seeded Sales Agent prompt check errors: ${JSON.stringify(checkOk.errors)}`);

  const offerCheck = checkAgentText({
    systemInstruction: serviceOfferAgent.system_instruction,
    firstMessage: serviceOfferAgent.first_message,
    language: 'Hindi',
    structure: 'new',
    direction: 'outbound',
    allowedVariables: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Last Service Date'],
    ragMode: true,
    noBranchPhones: true,
    honorificStyle: 'ji_only',
    scheduleDepth: 'day_only',
    hasBookingTool: false,
    openingMode: 'direct_purpose'
  });
  assert.equal(offerCheck.ok, true, `Service-Offer check errors: ${JSON.stringify(offerCheck.errors)}`);

  const inboundCheck = checkAgentText({
    systemInstruction: inboundAgent.system_instruction,
    firstMessage: inboundAgent.first_message,
    language: 'Hindi',
    structure: 'new',
    direction: 'inbound',
    ragMode: true,
    noBranchPhones: true,
    honorificStyle: 'ji_only',
    scheduleDepth: 'day_only',
    hasBookingTool: false
  });
  assert.equal(inboundCheck.ok, true, `Inbound Helpline check errors: ${JSON.stringify(inboundCheck.errors)}`);

  const fbDeliverables = mergeFeedbackDeliverables([], { feedbackQuestions: getFeedbackPresets('Service-Feedback') });
  assert.equal(fbDeliverables[0].isGoal, true);
  pass('Stage 4 RAG Guard', 'Validated seeded Sales, Service-Offer & Inbound Helpline strict prompts + feedback deliverables.');

  // STAGE 5: Live Agent Health API (kbGapStats) + Pre-Flight Simulator
  const healthAgentRes = await axios.get(`${BASE_URL}/api/agent/${serviceAgent.id}/health`, { headers: authHeaders, timeout: 15000 });
  assert.equal(healthAgentRes.status, 200);
  assert.equal(healthAgentRes.data.kbGapStats.kbGapsHigh, true, 'Expected seeded transcripts to surface kbGapsHigh');
  assert.ok(healthAgentRes.data.kbGapStats.samples.length >= 2, 'Expected deferral samples in kbGapStats');
  assert.ok(healthAgentRes.data.learnKbRequest.length > 0, 'Expected non-empty learnKbRequest CTA prompt');

  const simTurn = await simulateAgentTurn({
    agent: {
      ...salesAgent,
      knowledge_bases: salesAgent.knowledgeBases
    },
    customerMessage: 'Sunday showroom khula rehta hai kya?',
    history: [{ role: 'agent', text: salesAgent.first_message }],
    ragSearchFn: async (_ag, q) => ({
      source: 'local',
      hits: [{
        kbName: 'Kadam Hero – Sales & Offers FAQs',
        title: 'Sunday Hours',
        text: 'Open Sunday 10:00 AM to 4:00 PM.',
        score: 92
      }]
    }),
    llmJsonFn: async () => ({
      data: {
        action: 'search_kb',
        search_query: 'Sunday showroom timings',
        spoken_reply: ''
      }
    })
  });
  assert.equal(simTurn.ragUsed, true);
  assert.equal(simTurn.ragHits.length, 1);

  const suite = await runAutoScenarios({
    agent: salesAgent,
    simulateTurnFn: async ({ customerMessage }) => {
      const reply = /koi plan nahi/i.test(customerMessage)
        ? 'कोई बात नहीं जी, क्या कोई खास वजह है जैसे बजट या टाइमिंग की?'
        : /ruko ek minute/i.test(customerMessage)
          ? 'जी, बताइए।'
          : 'जी बिल्कुल, आपकी रिक्वेस्ट नोट कर ली है, टीम कन्फर्म करेगी।';
      const isRag = /offer|Sunday|timing|documents|रविवार/i.test(customerMessage);
      return {
        spokenReply: reply,
        action: /drive|dobara mat call|already ho gaya/i.test(customerMessage) ? 'end_call' : 'speak',
        ragUsed: isRag,
        ragHits: isRag ? [{ kbName: 'Seed FAQ', score: 90 }] : [],
        checks: inspectSpokenTurn(reply, { language: 'Hindi' })
      };
    }
  });
  assert.equal(suite.overallStatus, 'Ready');
  assert.equal(suite.passedCount, suite.totalScenarios);
  assert.equal(suite.readinessScore, 100);
  assert.ok(suite.scenarios.some(s => s.id === 'soft_hesitation_recovery' && s.status === 'pass'));
  assert.ok(suite.scenarios.some(s => s.id === 'barge_in_wait_stop' && s.status === 'pass'));
  pass('Stage 5 Health & Sim', `Health API detected ${healthAgentRes.data.kbGapStats.samples.length} KB gap(s); ${suite.passedCount}/${suite.totalScenarios} Pre-Flight scenarios passed.`);

  console.log(`\n✅ ALL ${summary.length} VERIFICATION CHECKS PASSED!\n`);
}

run()
  .catch((err) => {
    console.error('\n❌ E2E Verification Failed:', err?.response?.data || err?.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
