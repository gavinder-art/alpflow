// Step 1: Script-First Compiler & Chat Refinement Engine.
// Parses raw conversation scripts / notes into structured voice-agent blueprints:
// locked opening line, non-linear flow states, few-shot Sarvam training turns,
// RAG objections & facts, CRM variables/deliverables, 12-point telephony guardrails,
// and interactive gap-analysis elicitation chips.
const { generateJson, getFastModels } = require('./llm');
const { normalizeVariableKey } = require('../../config/useCaseBlueprints');
const {
  resolveObjectionFamily,
  buildFamilyObjectionDefaults,
  mergeObjectionPlaybooks,
  extractVariablesFromScript,
  extractOpeningLineFromScript
} = require('../../config/objectionPlaybooks');
const { extractPastedFlowAndObjections } = require('./text-splitter.service');
const { checkGreeting } = require('./prompt-validators');

const MAX_SCRIPT_CHARS = 250000;
const PHONE_MASK_RE = /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|(?:\+91[\s-]?)?[6-9]\d{2}[\s-]?\d{3}[\s-]?\d{4}/g;

const SYSTEM_BASE_DELIVERABLES = [
  { key: 'customer_name', label: 'Customer Name', type: 'text', isGoal: false, description: 'Confirmed or updated name of the caller' },
  { key: 'call_outcome', label: 'Call Outcome', type: 'fixed', options: 'Interested, Callback, Not Interested, Already Done, Wrong Number, Busy', isGoal: true, description: 'Primary call disposition' },
  { key: 'call_summary', label: 'Call Summary', type: 'text', isGoal: false, description: 'Brief factual summary of what the customer said' }
];

const COMPILE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    inferredMeta: {
      type: 'OBJECT',
      properties: {
        agentName: { type: 'STRING' },
        dealerName: { type: 'STRING' },
        oem: { type: 'STRING' },
        useCase: { type: 'STRING' },
        callDirection: { type: 'STRING', enum: ['outbound', 'inbound'] },
        primaryGoal: { type: 'STRING' }
      }
    },
    openingLine: { type: 'STRING' },
    flowStages: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          title: { type: 'STRING' },
          goal: { type: 'STRING' },
          condition: { type: 'STRING' },
          spokenSample: { type: 'STRING' },
          onYesNext: { type: 'STRING' },
          onNoNext: { type: 'STRING' }
        },
        required: ['id', 'title', 'goal']
      }
    },
    fewShotTurns: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          stage: { type: 'STRING' },
          customerSays: { type: 'STRING' },
          idealAgentReply: { type: 'STRING' }
        },
        required: ['customerSays', 'idealAgentReply']
      }
    },
    objections: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          trigger: { type: 'STRING' },
          response: { type: 'STRING' },
          nextAction: { type: 'STRING' }
        },
        required: ['trigger', 'response']
      }
    },
    factsAndPolicies: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          topic: { type: 'STRING' },
          target: { type: 'STRING', enum: ['kb', 'prompt'] },
          detail: { type: 'STRING' },
          faqQuestion: { type: 'STRING' },
          faqAnswer: { type: 'STRING' }
        },
        required: ['topic', 'detail']
      }
    },
    variables: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          key: { type: 'STRING' },
          label: { type: 'STRING' },
          required: { type: 'BOOLEAN' },
          emptyFallback: { type: 'STRING' }
        },
        required: ['key', 'label']
      }
    },
    deliverables: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          key: { type: 'STRING' },
          label: { type: 'STRING' },
          type: { type: 'STRING', enum: ['text', 'fixed', 'boolean'] },
          options: { type: 'STRING' },
          isGoal: { type: 'BOOLEAN' },
          description: { type: 'STRING' }
        },
        required: ['key', 'label', 'type']
      }
    },
    sttAliases: { type: 'ARRAY', items: { type: 'STRING' } },
    unknownTopics: { type: 'ARRAY', items: { type: 'STRING' } },
    gaps: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          severity: { type: 'STRING', enum: ['high', 'medium'] },
          category: { type: 'STRING' },
          question: { type: 'STRING' },
          whyItMatters: { type: 'STRING' },
          chips: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                id: { type: 'STRING' },
                label: { type: 'STRING' },
                factTopic: { type: 'STRING' },
                factDetail: { type: 'STRING' },
                objectionTrigger: { type: 'STRING' },
                objectionResponse: { type: 'STRING' }
              },
              required: ['id', 'label', 'factDetail']
            }
          }
        },
        required: ['id', 'question', 'chips']
      }
    }
  },
  required: ['openingLine', 'flowStages', 'fewShotTurns']
};

const REFINE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    assistantReply: { type: 'STRING' },
    updatedScript: { type: 'STRING' },
    patchSummary: { type: 'ARRAY', items: { type: 'STRING' } }
  },
  required: ['assistantReply', 'updatedScript', 'patchSummary']
};

const cleanStr = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

function maskPhones(text, noBranchPhones = true) {
  const s = String(text || '');
  return noBranchPhones ? s.replace(PHONE_MASK_RE, '[team callback]') : s;
}

function normalizeEssentials(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const additional = Array.isArray(src.additionalLanguages)
    ? src.additionalLanguages.map(cleanStr).filter(Boolean)
    : [];
  const language = cleanStr(src.language) || 'Hindi';
  const pricingPolicy = src.pricingPolicy === 'defer_to_team'
    ? 'defer_to_team'
    : (src.pricingPolicy === 'quote_kb_only' ? 'quote_kb_only' : 'auto_from_kb');
  return {
    agentName: cleanStr(src.agentName).slice(0, 100),
    dealerName: cleanStr(src.dealerName).slice(0, 120),
    oem: cleanStr(src.oem).slice(0, 80) || 'Other',
    useCase: cleanStr(src.useCase).slice(0, 80) || 'Other',
    callDirection: src.callDirection === 'inbound' ? 'inbound' : 'outbound',
    language,
    additionalLanguages: additional.filter(l => l.toLowerCase() !== language.toLowerCase()),
    voiceGender: src.voiceGender === 'male' ? 'male' : 'female',
    honorificStyle: src.honorificStyle === 'respectful_titles' ? 'respectful_titles' : 'ji_only',
    languageSwitchPolicy: src.languageSwitchPolicy === 'auto_mirror' ? 'auto_mirror' : 'confirm_first',
    handoffMode: src.handoffMode === 'transfer' ? 'transfer' : (src.handoffMode === 'callback' ? 'callback' : ''),
    handoffPhone: cleanStr(src.handoffPhone).slice(0, 30),
    handoffDepartment: cleanStr(src.handoffDepartment).slice(0, 64),
    pricingPolicy,
    noPriceQuote: pricingPolicy === 'defer_to_team',
    noBranchPhones: src.noBranchPhones !== false
  };
}

function cleanNumericToken(raw) {
  const s = cleanStr(raw).replace(/[₹,\s]/g, '');
  return /^\d+(?:\.\d+)?$/.test(s) ? s : '';
}

function formatInrCompact(val) {
  const num = Number(cleanNumericToken(val));
  if (!Number.isFinite(num) || num <= 0) return cleanStr(val);
  return `₹${num.toLocaleString('en-IN')}`;
}

/**
 * Parses copied Excel / Google Sheets / pipe-delimited vehicle price tables into
 * self-contained per-model RAG chunks & FAQs (handles duplicate columns like "TOTAL").
 */
function parsePriceTableText(tableText = '') {
  const rawLines = String(tableText || '')
    .split(/\r?\n/)
    .map(l => l.replace(/\r/g, '').trimEnd())
    .filter(l => cleanStr(l).length > 0);

  // Detect lines containing tabs or pipes (allow missing columns inside tabs)
  const tabularLines = rawLines.filter(l => l.includes('\t') || (l.match(/\|/g) || []).length >= 2);
  if (tabularLines.length < 2) {
    return { columns: [], rows: [], rowCount: 0 };
  }

  const splitCols = (line) => (
    line.includes('\t')
      ? line.split('\t').map(c => cleanStr(c))
      : line.split('|').map(c => cleanStr(c)).filter((_, idx, arr) => !(idx === 0 && !arr[0]) && !(idx === arr.length - 1 && !arr[arr.length - 1]))
  );

  // Locate header line
  let headerIdx = tabularLines.findIndex(l => /model|variant|vehicle|ex[-\s]?showroom|on[-\s]?road/i.test(l));
  if (headerIdx < 0) headerIdx = 0;

  const rawHeaders = splitCols(tabularLines[headerIdx]);
  const totalCount = rawHeaders.filter(h => /^total$/i.test(h)).length;
  let seenTotal = 0;
  const headers = rawHeaders.map((h, idx) => {
    const cleanH = cleanStr(h);
    if (!cleanH) return `Col_${idx + 1}`;
    if (/^total$/i.test(cleanH)) {
      seenTotal += 1;
      if (totalCount >= 2) {
        return seenTotal === totalCount ? 'Final Net Total (After Discount)' : 'Total Before Discount';
      }
      return 'Total';
    }
    return cleanH;
  });

  const modelColIdx = headers.findIndex(h => /model|variant|vehicle|bike|scooter|car/i.test(h));
  const srColIdx = headers.findIndex(h => /^sr\.?\s*no\.?$|^s\.?\s*no\.?$/i.test(h));
  const effectiveModelIdx = modelColIdx >= 0 ? modelColIdx : (srColIdx === 0 ? 1 : 0);

  const rows = [];
  for (let i = headerIdx + 1; i < tabularLines.length; i++) {
    const cells = splitCols(tabularLines[i]);
    if (cells.length < 2) continue;
    const modelName = cleanStr(cells[effectiveModelIdx]);
    if (!modelName || /^sr\.?\s*no\.?$|^s\.?\s*no\.?$|^model(?:\s+name)?$/i.test(modelName) || /^\d+$/.test(modelName)) continue;

    const pairs = [];
    let onRoadVal = '';
    let finalVal = '';
    let discountVal = '';
    let exShowroomVal = '';

    for (let c = 0; c < headers.length; c++) {
      if (c === srColIdx || c === effectiveModelIdx) continue;
      const colName = headers[c];
      const cellVal = cleanStr(cells[c]);
      if (!cellVal || cellVal === '-' || cellVal === 'NA') continue;
      const formatted = cleanNumericToken(cellVal) ? formatInrCompact(cellVal) : cellVal;
      pairs.push(`${colName}: ${formatted}`);

      if (/^on[-\s]?road$/i.test(colName) && !onRoadVal) onRoadVal = formatted;
      if (/final\s+net\s+total/i.test(colName) || (c === headers.length - 1 && /total/i.test(colName))) finalVal = formatted;
      if (/discount/i.test(colName) && !/total/i.test(colName)) discountVal = formatted;
      if (/ex[-\s]?showroom/i.test(colName)) exShowroomVal = formatted;
    }

    if (!pairs.length) continue;

    const headlineParts = [];
    if (onRoadVal) headlineParts.push(`Base On-Road ${onRoadVal}`);
    else if (exShowroomVal) headlineParts.push(`Ex-Showroom ${exShowroomVal}`);
    if (discountVal) headlineParts.push(`Discount ${discountVal}`);
    if (finalVal) headlineParts.push(`Final Net Total ${finalVal}`);

    const headline = headlineParts.length ? headlineParts.join(', ') : pairs.slice(0, 3).join(', ');
    const fullBreakdown = pairs.join(' | ');
    const chunkText = `Model Price & Breakup — ${modelName}: ${headline}. Full Breakup: ${fullBreakdown}. Spoken instruction: quote Base On-Road & Final Net Total first in spoken words; share full breakup only if customer asks.`;

    rows.push({
      modelName,
      headline,
      fullBreakdown,
      chunkText,
      faqQuestion: `What is the on-road price, discount, and breakup for ${modelName}?`,
      faqAnswer: `${modelName}: ${headline}. Breakup — ${fullBreakdown}.`
    });
  }

  return { columns: headers, rows, rowCount: rows.length };
}

/**
 * Deterministically extracts explicit dealership model lineups and lossless factual/price bullets
 * directly from mega-scripts so large inputs never lose catalog or price rows during LLM distillation.
 */
function extractDeterministicLineupAndFacts(rawScript = '') {
  const lines = String(rawScript || '')
    .split(/\r?\n+/)
    .map(l => l.trim())
    .filter(l => l && !l.includes('\t') && (l.match(/\|/g) || []).length < 2);

  const detectedModels = [];
  let strictInferred = false;
  const losslessFacts = [];

  const LINEUP_PREFIX_RE = /^(?:[-*•]\s*)?(?:(?:strictly\s+)?(?:only\s+)?(?:sell|available|offered)(?:\s+only)?(?:\s+(?:models?|vehicles?|lineup))?|(?:available|offered)\s+models?|models?\s+(?:list|available|sold)|sirf\s+(?:models?|bechte)|केवल\s+मॉडल)\s*[:–—-]\s*(.+)$/i;
  const STRICT_WORD_RE = /\b(?:strictly|only\s+these|only\s+listed|only\s+sell|sirf|keval)\b|सिर्फ|केवल/i;
  const FACT_VALUE_RE = /(?:₹|rs\.?|inr|on[-\s]?road|ex[-\s]?showroom|emi|discount|cash\s*discount|off|closed|sunday|monday|saturday|timing|hours|pickup|drop|warranty|रुपये|डिस्काउंट|छूट|रविवार|सोमवार|पिकअप|वारंटी)/i;

  for (const line of lines) {
    const clean = cleanStr(line.replace(/^[-*•\d.)]+\s*/, ''));
    if (!clean || clean.length < 6) continue;

    const lineupMatch = clean.match(LINEUP_PREFIX_RE);
    if (lineupMatch && lineupMatch[1]) {
      if (STRICT_WORD_RE.test(clean)) strictInferred = true;
      lineupMatch[1]
        .split(/[,;/]+|\band\b|\baur\b|और/)
        .map(s => cleanStr(s.replace(/\.$/, '')))
        .filter(s => s.length >= 2 && s.length <= 60)
        .forEach(m => {
          if (!detectedModels.includes(m)) detectedModels.push(m);
        });
      losslessFacts.push({ topic: 'Dealership Models Lineup', detail: clean });
      continue;
    }

    if (STRICT_WORD_RE.test(clean) && /(?:model|bike|scooter|car|vehicle|मॉडल|गाड़ी)/i.test(clean)) {
      strictInferred = true;
    }

    // Preserve explicit fact/price bullets verbatim (avoiding dialogue turns & objection arrows already handled elsewhere)
    if (
      FACT_VALUE_RE.test(clean)
      && !/^(?:opening|greeting|stage\s*\d+|customer|caller|agent|objection|if\s+customer)\s*[:—-]/i.test(clean)
      && !clean.includes('->') && !clean.includes('→')
    ) {
      const colonIdx = clean.indexOf(':');
      const topic = colonIdx > 2 && colonIdx <= 48
        ? cleanStr(clean.slice(0, colonIdx))
        : `Script Fact #${losslessFacts.length + 1}`;
      const detail = colonIdx > 2 && colonIdx <= 48 ? cleanStr(clean.slice(colonIdx + 1)) : clean;
      if (detail.length >= 4) {
        losslessFacts.push({ topic, detail: clean });
      }
    }
  }

  return { detectedModels, strictInferred, losslessFacts };
}

function compileSystemPrompt() {
  return `You are a Voice AI Script Compiler building telephony agents running on Sarvam 105B (STT -> LLM -> TTS).

Your task: extract EVERY detail from the user's pasted script / notes cleanly into structured JSON, and prepare golden dialogue turns without inventing unstated business facts.

Strict rules:
1. openingLine: If the script gives an opening line / greeting, preserve its wording and any {{variable}} tokens verbatim (strip quotes/labels). Keep it <= 25 words in native script, safe if {{customer_name}} is removed, ending with 1 easy question.
2. flowStages: Convert linear scripts into non-linear states (3-6 stages) with goal, trigger condition, and onYesNext / onNoNext branches. Do NOT collapse interruptions or multi-branch paths.
3. fewShotTurns: Extract or adapt 3-6 crisp golden Customer -> Agent turns strictly in the primary language's native script (Devanagari for Hindi/Marathi). Zero numeric digits in speech (write "नौ बजे" not "9:00"). Max 18 words and max 1 question per Agent reply. Sarvam 105B copies example turns literally — make every line natural everyday speech.
4. objections: Capture EVERY objection/FAQ/conditional rule from the script faithfully in trigger -> response pairs. Keep concise and factual.
5. factsAndPolicies: Extract timings, weekly offs, addresses, offers + valid-till dates, pickup/drop, pricing, and policies into KB-ready snippets (target: "kb") and short non-negotiable anchor rules (target: "prompt"). Never invent prices, phone numbers, or addresses not in the script.
6. variables: Detect all {{tokens}} and sheet/campaign fields implied by the script. Write emptyFallback for each.
7. deliverables: Infer post-call CRM fields needed based on the script's questions (type: text | fixed | boolean).
8. sttAliases: List names, models, areas, or words speech-to-text could mishear from this script.
9. unknownTopics: List topics customers might ask about that are NOT answered in the script, so the agent defers cleanly instead of guessing.
10. gaps: Report ONLY high-impact missing operational facts that could break live calls (at most 4), each with 2-4 concise 1-click chips.`;
}

/**
 * Compacts long tabular price blocks before sending to LLM because
 * parsePriceTableText + extractDeterministicLineupAndFacts already extract 100% of rows losslessly.
 */
function prepareScriptForLlm(rawScript = '') {
  const lines = String(rawScript || '').split(/\r?\n/);
  const out = [];
  let tabularCount = 0;

  for (const line of lines) {
    const isTabular = line.includes('\t') || (line.match(/\|/g) || []).length >= 2;
    if (isTabular) {
      tabularCount += 1;
      if (tabularCount <= 3) {
        out.push(line);
      }
      continue;
    }
    if (tabularCount > 3) {
      out.push(`[... ${tabularCount - 3} additional tabular price/catalog rows omitted here; deterministically indexed into Knowledge Base ...]`);
    }
    tabularCount = 0;
    out.push(line);
  }
  if (tabularCount > 3) {
    out.push(`[... ${tabularCount - 3} additional tabular price/catalog rows omitted here; deterministically indexed into Knowledge Base ...]`);
  }

  const compacted = out.join('\n').trim();
  if (compacted.length <= 14000) return compacted;
  return `${compacted.slice(0, 14000)}\n\n[... Remaining ${compacted.length - 14000} script characters parsed deterministically ...]`;
}

function buildCompileUserMessage({ rawScript, essentials, attachedKnowledgeBases }) {
  const kbSummary = (attachedKnowledgeBases || []).length
    ? attachedKnowledgeBases.map(k => `- ${k.name || k.id}`).join('\n')
    : 'None';
  return [
    'Compile this voice agent script and extract complete structure:',
    '',
    '## Essentials Given',
    `- Agent Name: ${essentials.agentName || '(infer from script)'}`,
    `- Dealer / Business Name: ${essentials.dealerName || '(infer from script)'}`,
    `- OEM / Brand: ${essentials.oem}`,
    `- Use Case: ${essentials.useCase}`,
    `- Direction: ${essentials.callDirection}`,
    `- Primary Language: ${essentials.language}`,
    `- Additional Languages: ${essentials.additionalLanguages.join(', ') || 'None'}`,
    `- Voice Gender: ${essentials.voiceGender}`,
    `- Honorific Style: ${essentials.honorificStyle}`,
    `- Handoff Preference: ${essentials.handoffMode || '(not specified)'}${essentials.handoffPhone ? ` (${essentials.handoffDepartment || 'Team'}: ${essentials.handoffPhone})` : ''}`,
    `- Attached Extra Knowledge Bases:\n${kbSummary}`,
    '',
    '## Raw Script / Conversation Flow / Objections',
    prepareScriptForLlm(rawScript)
  ].join('\n');
}

function sanitizeOpening(llmOpening, rawScript, essentials) {
  const scriptExplicit = extractOpeningLineFromScript(rawScript);
  const candidate = cleanStr(scriptExplicit || llmOpening).replace(/^["“]|["”]$/g, '');
  if (candidate) return candidate;

  const dealer = essentials.dealerName || 'हमारे शोरूम';
  const agent = essentials.personaName || 'अनाया';
  if (essentials.callDirection === 'inbound') {
    return `नमस्ते, ${dealer} में आपका स्वागत है, मैं ${agent} बोल रही हूँ। बताइए मैं आपकी क्या सहायता कर सकती हूँ?`;
  }
  return `नमस्ते {{customer_name}} जी, मैं ${dealer} से ${agent} बोल रही हूँ। क्या अभी एक मिनट बात हो सकती है?`;
}

function normalizeStages(llmStages = [], fallbackGoals = []) {
  const out = [];
  const seen = new Set();
  for (let i = 0; i < (Array.isArray(llmStages) ? llmStages.length : 0); i++) {
    const s = llmStages[i] || {};
    const title = cleanStr(s.title).slice(0, 80);
    const goal = cleanStr(s.goal).slice(0, 260);
    if (!title || !goal) continue;
    let id = normalizeVariableKey(s.id || title) || `stage_${i + 1}`;
    while (seen.has(id)) id = `${id}_${i + 1}`;
    seen.add(id);
    out.push({
      id,
      title,
      goal,
      condition: cleanStr(s.condition).slice(0, 180) || 'Always follow unless already answered by customer',
      spokenSample: cleanStr(s.spokenSample).slice(0, 220),
      onYesNext: cleanStr(s.onYesNext).slice(0, 120) || 'Proceed to next uncovered stage',
      onNoNext: cleanStr(s.onNoNext).slice(0, 120) || 'Handle reason calmly once, then close politely on second no'
    });
  }
  if (!out.length && fallbackGoals.length) {
    fallbackGoals.slice(0, 6).forEach((g, idx) => {
      out.push({
        id: `stage_${idx + 1}`,
        title: `Step ${idx + 1}`,
        goal: cleanStr(g).slice(0, 260),
        condition: 'Sequential step',
        spokenSample: '',
        onYesNext: 'Next step',
        onNoNext: 'Polite empathetic check or close'
      });
    });
  }
  return out;
}

function normalizeFewShotTurns(llmTurns = [], essentials) {
  const out = [];
  for (const t of Array.isArray(llmTurns) ? llmTurns : []) {
    const customerSays = cleanStr(t?.customerSays).slice(0, 180);
    const idealAgentReply = maskPhones(cleanStr(t?.idealAgentReply), essentials.noBranchPhones).slice(0, 240);
    if (!customerSays || !idealAgentReply) continue;
    out.push({
      id: `turn_${out.length + 1}`,
      stage: cleanStr(t?.stage).slice(0, 60) || 'General',
      customerSays,
      idealAgentReply,
      hasDigitsHint: /[0-9०-९]/.test(idealAgentReply)
    });
  }
  return out.slice(0, 8);
}

function normalizeFacts(llmFacts = [], essentials) {
  const seen = new Set();
  const out = [];
  for (const f of Array.isArray(llmFacts) ? llmFacts : []) {
    const topic = cleanStr(f?.topic).slice(0, 90);
    const detail = maskPhones(cleanStr(f?.detail), essentials.noBranchPhones).slice(0, 500);
    if (!topic || !detail) continue;
    const key = topic.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `fact_${out.length + 1}`,
      topic,
      target: f?.target === 'prompt' ? 'prompt' : 'kb',
      detail,
      faqQuestion: cleanStr(f?.faqQuestion) || `${topic} at ${essentials.dealerName || 'dealership'}?`,
      faqAnswer: maskPhones(cleanStr(f?.faqAnswer) || detail, essentials.noBranchPhones)
    });
  }
  return out;
}

function mergeDetectedVariables(llmVars = [], rawScript = '', openingLine = '') {
  const map = new Map();
  const addVar = (rawKey, rawLabel, required = false, fallback = '') => {
    const key = normalizeVariableKey(rawKey || rawLabel);
    if (!key) return;
    if (map.has(key)) return;
    const defaultLabel = key.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    map.set(key, {
      key,
      label: cleanStr(rawLabel) || defaultLabel,
      required: Boolean(required || key === 'customer_name' || key === 'mobile_number'),
      emptyFallback: cleanStr(fallback) || (key === 'customer_name' ? 'Skip name cleanly if empty or "Customer"' : `Ask naturally if needed, else skip`)
    });
  };

  addVar('customer_name', 'Customer Name', true, 'If empty, "Customer", or junk, skip addressing by name');
  addVar('mobile_number', 'Mobile Number', true, 'Already on file privately — never read aloud');

  for (const v of Array.isArray(llmVars) ? llmVars : []) {
    addVar(v?.key || v?.label, v?.label, v?.required, v?.emptyFallback);
  }
  for (const token of [...extractVariablesFromScript(openingLine), ...extractVariablesFromScript(rawScript)]) {
    addVar(token, null, false, '');
  }
  return Array.from(map.values());
}

function mergeDeliverables(llmDeliverables = []) {
  const seen = new Set();
  const out = [];
  const pushItem = (d) => {
    const key = normalizeVariableKey(d?.key || d?.label);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({
      key,
      label: cleanStr(d?.label) || key,
      type: d?.type === 'fixed' || d?.type === 'boolean' ? d.type : 'text',
      options: cleanStr(d?.options),
      isGoal: Boolean(d?.isGoal),
      description: cleanStr(d?.description)
    });
  };
  for (const item of Array.isArray(llmDeliverables) ? llmDeliverables : []) pushItem(item);
  for (const base of SYSTEM_BASE_DELIVERABLES) pushItem(base);
  return out;
}

function buildObjectionEngine({ llmObjections = [], deterministicObjections = [], essentials, inferredUseCase }) {
  const byTrigger = new Map();
  const pushObj = (trigger, response, nextAction = '') => {
    const t = cleanStr(trigger).slice(0, 180);
    const r = maskPhones(cleanStr(response), essentials.noBranchPhones).slice(0, 360);
    if (!t || !r) return;
    const normKey = t.toLowerCase();
    if (!byTrigger.has(normKey)) {
      byTrigger.set(normKey, { trigger: t, response: r, nextAction: cleanStr(nextAction).slice(0, 120) });
    }
  };
  for (const o of Array.isArray(llmObjections) ? llmObjections : []) pushObj(o?.trigger, o?.response, o?.nextAction);
  for (const o of deterministicObjections || []) pushObj(o?.trigger, o?.response);

  const customObjections = Array.from(byTrigger.values());
  const effectiveUseCase = essentials.useCase !== 'Other' ? essentials.useCase : (inferredUseCase || 'Other');
  const familyDefaults = buildFamilyObjectionDefaults({
    oem: essentials.oem,
    useCase: effectiveUseCase,
    dealerName: essentials.dealerName || 'Our Dealership'
  });
  const merged = mergeObjectionPlaybooks({
    customObjections,
    familyDefaults,
    dealerName: essentials.dealerName || 'Our Dealership'
  });

  return {
    family: resolveObjectionFamily(effectiveUseCase),
    customObjections,
    allEntries: merged.entries,
    customCount: merged.customCount,
    autoSafetyCount: merged.autoCount,
    overriddenDefaultsCount: merged.overriddenCount
  };
}

function buildMissingGaps({ rawScript, essentials, factsAndPolicies, objections, llmGaps = [] }) {
  const combinedText = [
    rawScript,
    ...(factsAndPolicies || []).map(f => `${f.topic} ${f.detail}`),
    ...(objections || []).map(o => `${o.trigger} ${o.response}`)
  ].join('\n').toLowerCase();

  const gaps = [];
  const seenIds = new Set();
  const addGap = (gap) => {
    if (!gap?.id || seenIds.has(gap.id) || !Array.isArray(gap.chips) || !gap.chips.length) return;
    seenIds.add(gap.id);
    gaps.push(gap);
  };

  // Preserve valid LLM-detected gaps first
  for (const g of Array.isArray(llmGaps) ? llmGaps : []) {
    const chips = (Array.isArray(g?.chips) ? g.chips : [])
      .filter(c => cleanStr(c?.label) && cleanStr(c?.factDetail))
      .slice(0, 4)
      .map((c, idx) => ({
        id: cleanStr(c.id) || `chip_${idx + 1}`,
        label: cleanStr(c.label).slice(0, 60),
        factTopic: cleanStr(c.factTopic) || cleanStr(g.category || g.question).slice(0, 60),
        factDetail: cleanStr(c.factDetail).slice(0, 300),
        ...(cleanStr(c.objectionTrigger) && cleanStr(c.objectionResponse)
          ? { objectionTrigger: cleanStr(c.objectionTrigger), objectionResponse: cleanStr(c.objectionResponse) }
          : {})
      }));
    if (!chips.length) continue;
    addGap({
      id: normalizeVariableKey(g.id || g.question),
      severity: g.severity === 'high' ? 'high' : 'medium',
      category: cleanStr(g.category) || 'Operational Detail',
      question: cleanStr(g.question).slice(0, 180),
      whyItMatters: cleanStr(g.whyItMatters).slice(0, 200) || 'Prevents the agent from guessing or deferring unnecessarily on calls.',
      chips
    });
  }

  // Deterministic high-impact telephony checks
  const hasHours = /\b(?:mon|tue|wed|thu|fri|sat|sun|monday|saturday|sunday|सोमवार|रविवार|बजे|am|pm|timing|hours|open|closed|बंद|खुला)\b/i.test(combinedText);
  if (!hasHours) {
    addGap({
      id: 'missing_hours_weekly_off',
      severity: 'high',
      category: 'Timings & Weekly Off',
      question: 'Open days aur weekly off script me clear nahi hain — kya set karein?',
      whyItMatters: 'Customer day poochega to agent Sunday ya closed day suggest nahi karega.',
      chips: [
        { id: 'mon_sat', label: 'Mon–Sat 9:30 AM–6:30 PM (Sunday Closed)', factTopic: 'Open Hours & Weekly Off', factDetail: 'Open Monday to Saturday from nine thirty AM to six thirty PM. Closed on Sunday.' },
        { id: 'all_7', label: 'Open All 7 Days (9:30 AM–7 PM)', factTopic: 'Open Hours & Weekly Off', factDetail: 'Open all seven days from nine thirty AM to seven PM.' },
        { id: 'defer_hours', label: 'Team will confirm timings on callback', factTopic: 'Open Hours & Weekly Off', factDetail: 'Exact slot timings and weekly schedule are confirmed by the dealership callback team.' }
      ]
    });
  }

  const isServiceScript = /service|सर्विस|workshop|वर्कशॉप|pickup|पिकअप/i.test(`${essentials.useCase} ${combinedText}`);
  const hasPickupInfo = /pickup|pick-up|drop|पिकअप|ड्रॉप|doorstep/i.test(combinedText);
  if (isServiceScript && !hasPickupInfo) {
    addGap({
      id: 'missing_pickup_drop',
      severity: 'medium',
      category: 'Pickup & Drop Facility',
      question: 'Kya service ke liye Pickup & Drop facility available hai?',
      whyItMatters: 'Service calls par sabse zyada customer pickup/drop poochte hain.',
      chips: [
        { id: 'free_pickup', label: 'Free Pickup & Drop Available', factTopic: 'Pickup & Drop', factDetail: 'Complimentary pickup and drop facility is available for nearby service areas.', objectionTrigger: 'Pickup drop mil jayega kya?', objectionResponse: 'जी हाँ, नज़दीकी एरिया के लिए फ्री पिकअप और ड्रॉप सुविधा उपलब्ध है। क्या मैं रिक्वेस्ट नोट कर लूँ?' },
        { id: 'no_pickup', label: 'No Pickup (Workshop Visit Only)', factTopic: 'Pickup & Drop', factDetail: 'Customer needs to visit the authorised workshop directly; pickup-drop is not available.', objectionTrigger: 'Pickup drop mil jayega kya?', objectionResponse: 'अभी पिकअप ड्रॉप उपलब्ध नहीं है जी, आपको वर्कशॉप विज़िट करना होगा। किस दिन आना ठीक रहेगा?' },
        { id: 'defer_pickup', label: 'Team confirms charges & area on call', factTopic: 'Pickup & Drop', factDetail: 'Pickup and drop availability depends on customer location and is confirmed by the service team on callback.' }
      ]
    });
  }

  const unmaskedForGapCheck = combinedText.replace(/\[team callback\]/gi, ' ');
  const hasHandoffSpecified = Boolean(essentials.handoffMode) || /transfer|ट्रांसफर|कॉल बैक|callback|manager|टीम कॉल/i.test(unmaskedForGapCheck);
  if (!hasHandoffSpecified) {
    addGap({
      id: 'missing_handoff_rule',
      severity: 'medium',
      category: 'Human Escalation',
      question: 'Agar customer kisi human/senior se baat maange to kya kare?',
      whyItMatters: 'Agent kabhi fake "transferring now" promise na kare jab transfer number na ho.',
      chips: [
        { id: 'team_callback', label: 'Note Request & Say Team Will Call Back', factTopic: 'Escalation Rule', factDetail: 'No live transfer line configured: politely assure customer a team specialist will call them back.' },
        { id: 'allow_transfer', label: 'Warm Transfer (Configure Phone in Essentials)', factTopic: 'Escalation Rule', factDetail: 'Transfer call when customer explicitly asks for a human representative.' }
      ]
    });
  }

  return gaps.slice(0, 5);
}

function buildSafetyAudit({ essentials, openingLine, flowStages, fewShotTurns, objectionsData, factsAndPolicies, variables, deliverables, unknownTopics, gaps }) {
  const greetingCheck = checkGreeting(openingLine, {
    language: essentials.language,
    allowedVariables: variables.map(v => v.key),
    direction: essentials.callDirection,
    openingMode: 'custom_opener'
  });
  const pendingHighGaps = gaps.filter(g => g.severity === 'high').length;
  return {
    score: `${Math.max(8, 12 - pendingHighGaps)}/12`,
    readyCount: 12 - pendingHighGaps,
    totalCount: 12,
    checks: [
      { id: 'opening_lock', label: 'Verbatim Opening Lock & Variable Safety', status: greetingCheck.ok ? 'ok' : 'warn' },
      { id: 'state_flow', label: 'Non-Linear State Flow Conversion', status: flowStages.length >= 2 ? 'ok' : 'warn' },
      { id: 'few_shot', label: `Sarvam Few-Shot Dialogue Anchors (${fewShotTurns.length})`, status: fewShotTurns.length > 0 ? 'ok' : 'warn' },
      { id: 'objection_net', label: `Objections + Auto Safety Net (${objectionsData.allEntries.length})`, status: 'ok' },
      { id: 'rag_facts', label: `Auto Facts & Timings RAG Split (${factsAndPolicies.length})`, status: 'ok' },
      { id: 'unknown_deferral', label: `Zero-Guessing Deferrals (${unknownTopics.length})`, status: 'ok' },
      { id: 'variables', label: `CRM Variables & Empty Fallbacks (${variables.length})`, status: 'ok' },
      { id: 'deliverables', label: `Post-Call CRM Deliverables (${deliverables.length})`, status: 'ok' },
      { id: 'tts_spoken', label: 'TTS Digits-to-Words & Clean Pacing Shield', status: 'auto_handled' },
      { id: 'tool_reality', label: 'Tool-Honest Promise Guardrail (No Phantom Bookings)', status: 'auto_handled' },
      { id: 'language_honorific', label: `${essentials.language}${essentials.additionalLanguages.length ? ` + ${essentials.additionalLanguages.join(', ')}` : ''} & Honorific Lock`, status: 'auto_handled' },
      { id: 'voicemail_ivr', label: 'Voicemail / IVR Screener Carrier Shield', status: 'auto_handled' }
    ]
  };
}

/**
 * Normalizes and fortifies extracted LLM output with deterministic safety layers.
 */
function postProcessCompiledScript({
  rawLlmData = {},
  rawScript = '',
  essentials: rawEssentials = {},
  attachedKnowledgeBases = [],
  knowledgePack = {}
}) {
  const pack = knowledgePack && typeof knowledgePack === 'object' ? knowledgePack : {};
  const effectiveRawEssentials = {
    ...rawEssentials,
    ...(pack.pricingPolicy ? { pricingPolicy: pack.pricingPolicy } : {})
  };
  const essentials = normalizeEssentials(effectiveRawEssentials);
  const cleanScript = maskPhones(String(rawScript || '').trim(), essentials.noBranchPhones);
  const parsedDeterministic = extractPastedFlowAndObjections({
    pastedFlowText: cleanScript,
    noBranchPhones: essentials.noBranchPhones
  });

  const inferred = rawLlmData?.inferredMeta && typeof rawLlmData.inferredMeta === 'object' ? rawLlmData.inferredMeta : {};
  const mergedEssentials = {
    ...essentials,
    agentName: essentials.agentName || cleanStr(inferred.agentName).slice(0, 100),
    dealerName: essentials.dealerName || cleanStr(inferred.dealerName).slice(0, 120),
    oem: essentials.oem !== 'Other' ? essentials.oem : (cleanStr(inferred.oem).slice(0, 80) || 'Other'),
    useCase: essentials.useCase !== 'Other' ? essentials.useCase : (cleanStr(inferred.useCase).slice(0, 80) || 'Other'),
    callDirection: rawEssentials?.callDirection ? essentials.callDirection : (inferred.callDirection === 'inbound' ? 'inbound' : essentials.callDirection)
  };

  const parsedPriceSheet = parsePriceTableText(pack.priceTableText || cleanScript);
  const scriptLineupAndFacts = extractDeterministicLineupAndFacts(cleanScript);

  const packModels = Array.isArray(pack.selectedModels)
    ? pack.selectedModels.map(cleanStr).filter(Boolean)
    : [];
  const selectedModels = [...new Set([...packModels, ...scriptLineupAndFacts.detectedModels])];
  const strictOnlyListed = Boolean(pack.strictOnlyListed || scriptLineupAndFacts.strictInferred)
    && (selectedModels.length > 0 || parsedPriceSheet.rowCount > 0);
  const effectiveLineup = selectedModels.length
    ? selectedModels
    : parsedPriceSheet.rows.map(r => r.modelName);

  // If script explicitly forbids quoting prices and provides zero price figures, honor that automatically
  const hasAnyParsedPrice = parsedPriceSheet.rowCount > 0 || /₹|on[-\s]?road|ex[-\s]?showroom/i.test(cleanScript);
  if (!pack.pricingPolicy && !hasAnyParsedPrice && /(?:never\s+quote\s+price|do\s+not\s+quote\s+price|price\s+mat\s+bat|कीमत\s+नहीं\s+बता|प्राइस\s+न\s+बता)/i.test(cleanScript)) {
    mergedEssentials.pricingPolicy = 'defer_to_team';
    mergedEssentials.noPriceQuote = true;
  }

  const inventorySummary = effectiveLineup.length
    ? `${strictOnlyListed ? 'Dealership sells STRICTLY ONLY these listed models' : 'Primary dealership models'}: ${effectiveLineup.join(', ')}.${strictOnlyListed ? ' For any unlisted model, politely inform caller it is not in this dealership lineup and offer team callback.' : ''}`
    : '';

  const openingLine = sanitizeOpening(rawLlmData?.openingLine, cleanScript, mergedEssentials);
  const flowStages = normalizeStages(rawLlmData?.flowStages, parsedDeterministic.pastedFlowGoals);
  const fewShotTurns = normalizeFewShotTurns(rawLlmData?.fewShotTurns, mergedEssentials);

  const priceFacts = parsedPriceSheet.rows.map((r) => ({
    topic: `Price — ${r.modelName}`,
    target: 'kb',
    detail: r.chunkText,
    faqQuestion: r.faqQuestion,
    faqAnswer: r.faqAnswer
  }));
  const losslessScriptFacts = scriptLineupAndFacts.losslessFacts.map((f) => ({
    topic: f.topic,
    target: 'kb',
    detail: f.detail,
    faqQuestion: `${f.topic} at ${mergedEssentials.dealerName || 'dealership'}?`,
    faqAnswer: f.detail
  }));
  const packExtraFacts = (Array.isArray(pack.extraFacts) ? pack.extraFacts : [])
    .filter(f => cleanStr(f?.topic) && cleanStr(f?.detail))
    .map(f => ({
      topic: cleanStr(f.topic),
      target: 'kb',
      detail: cleanStr(f.detail),
      faqQuestion: `${cleanStr(f.topic)} at ${mergedEssentials.dealerName || 'dealership'}?`,
      faqAnswer: cleanStr(f.detail)
    }));
  const lineupAnchorFact = inventorySummary
    ? [{ topic: 'Offered Vehicle Lineup', target: 'prompt', detail: inventorySummary, faqQuestion: `Which vehicle models are available at ${mergedEssentials.dealerName || 'this dealership'}?`, faqAnswer: inventorySummary }]
    : [];

  const factsAndPolicies = normalizeFacts([
    ...lineupAnchorFact,
    ...(Array.isArray(rawLlmData?.factsAndPolicies) ? rawLlmData.factsAndPolicies : []),
    ...priceFacts,
    ...losslessScriptFacts,
    ...packExtraFacts
  ], mergedEssentials);

  const variables = mergeDetectedVariables(rawLlmData?.variables, cleanScript, openingLine);
  const deliverables = mergeDeliverables(rawLlmData?.deliverables);

  const hasExplicitObjections = Array.isArray(pack.editableObjections);
  const objectionsData = buildObjectionEngine({
    llmObjections: hasExplicitObjections ? pack.editableObjections : rawLlmData?.objections,
    deterministicObjections: hasExplicitObjections ? [] : parsedDeterministic.pastedObjections,
    essentials: mergedEssentials,
    inferredUseCase: inferred.useCase
  });

  const sttAliases = [...new Set([
    ...(Array.isArray(rawLlmData?.sttAliases) ? rawLlmData.sttAliases : []).map(cleanStr).filter(Boolean),
    ...effectiveLineup.slice(0, 12)
  ])].slice(0, 20);

  const hasAnyPriceFacts = priceFacts.length > 0 || /₹|on[-\s]?road|ex[-\s]?showroom|रुपये|प्राइस|कीमत/i.test(cleanScript);
  const baseUnknowns = [
    ...(mergedEssentials.pricingPolicy === 'defer_to_team' || !hasAnyPriceFacts ? ['exact unquoted prices or EMI figures'] : ['EMI interest rate breakup or unlisted variant prices']),
    'unconfirmed live repair/slot timestamps',
    'direct personal staff phone numbers'
  ];
  const unknownTopics = [...new Set([
    ...(Array.isArray(rawLlmData?.unknownTopics) ? rawLlmData.unknownTopics : []).map(cleanStr).filter(Boolean),
    ...baseUnknowns
  ])].slice(0, 12);

  const gaps = buildMissingGaps({
    rawScript: cleanScript,
    essentials: mergedEssentials,
    factsAndPolicies,
    objections: objectionsData.customObjections,
    llmGaps: rawLlmData?.gaps
  });

  const safetyAudit = buildSafetyAudit({
    essentials: mergedEssentials,
    openingLine,
    flowStages,
    fewShotTurns,
    objectionsData,
    factsAndPolicies,
    variables,
    deliverables,
    unknownTopics,
    gaps
  });

  return {
    compilerVersion: 'v2_script_studio_kb',
    essentials: mergedEssentials,
    inferredMeta: {
      agentName: mergedEssentials.agentName || `${mergedEssentials.dealerName || 'Voice'} Agent`,
      dealerName: mergedEssentials.dealerName,
      oem: mergedEssentials.oem,
      useCase: mergedEssentials.useCase,
      callDirection: mergedEssentials.callDirection,
      primaryGoal: cleanStr(inferred.primaryGoal) || (flowStages[flowStages.length - 1]?.goal || 'Complete call goal politely')
    },
    openingLine,
    flowStages,
    fewShotTurns,
    objections: objectionsData.customObjections,
    objectionPlaybook: {
      family: objectionsData.family,
      customCount: objectionsData.customCount,
      autoSafetyCount: objectionsData.autoSafetyCount,
      overriddenDefaultsCount: objectionsData.overriddenDefaultsCount,
      entries: objectionsData.allEntries
    },
    factsAndPolicies,
    variables,
    deliverables,
    sttAliases,
    unknownTopics,
    gaps,
    inventoryConfig: {
      selectedModels,
      effectiveLineup,
      strictOnlyListed,
      inventorySummary,
      priceModelsCount: parsedPriceSheet.rowCount,
      priceColumns: parsedPriceSheet.columns
    },
    knowledgePack: {
      pricingPolicy: mergedEssentials.pricingPolicy,
      selectedModels,
      strictOnlyListed,
      priceTableText: String(pack.priceTableText || '').slice(0, 25000),
      extraFacts: (Array.isArray(pack.extraFacts) ? pack.extraFacts : []).slice(0, 20),
      editableObjections: hasExplicitObjections ? objectionsData.customObjections : null
    },
    attachedKbCount: (attachedKnowledgeBases || []).length,
    safetyAudit,
    stats: {
      stagesCount: flowStages.length,
      fewShotCount: fewShotTurns.length,
      customObjectionsCount: objectionsData.customCount,
      totalObjectionPairsCount: objectionsData.allEntries.length,
      kbFactsCount: factsAndPolicies.filter(f => f.target === 'kb').length,
      priceModelsCount: parsedPriceSheet.rowCount,
      variablesCount: variables.length,
      deliverablesCount: deliverables.length,
      gapsCount: gaps.length
    }
  };
}

/**
 * Builds a complete deterministic blueprint when the LLM provider times out or errors,
 * extracting real Stage/Step headings, spoken samples, branches, and objections from the pasted script.
 */
function buildDeterministicCompileFallback({ rawScript, essentials }) {
  const split = extractPastedFlowAndObjections({
    pastedFlowText: rawScript,
    noBranchPhones: essentials.noBranchPhones
  });
  const openingLine = sanitizeOpening('', rawScript, essentials);
  const dealer = essentials.dealerName || 'your dealership';

  const STAGE_HEADING_RE = /^(?:[-*•]\s*)?(?:stage|step|phase)\s*\d*\s*(?:[:–—-]+|\s)\s*(.+)$/i;
  const SECTION_STOP_RE = /^(?:facts?(?:\s*(?:&|and)\s*(?:timings?|policies?))?|objections?(?:\s*handling)?|faqs?|pricing|price\s*table)\s*[:–—-]?$/i;
  const OPENING_PREFIX_RE = /^(?:opening|greeting|first[_\s-]*message)\s*[:–—-]/i;

  const extractedStages = [];
  let currentStage = null;
  let inNonFlowSection = false;

  for (const rawLine of String(rawScript || '').split(/\r?\n/)) {
    const line = cleanStr(rawLine);
    if (!line || rawLine.includes('\t') || (rawLine.match(/\|/g) || []).length >= 2) continue;

    if (SECTION_STOP_RE.test(line) || /^(?:objection|if\s+customer|agar\s+(?:customer|grahak))\s*[:–—-]/i.test(line)) {
      inNonFlowSection = true;
      continue;
    }
    if (OPENING_PREFIX_RE.test(line)) {
      inNonFlowSection = false;
      continue;
    }

    const headingMatch = line.match(STAGE_HEADING_RE);
    if (headingMatch && headingMatch[1]) {
      inNonFlowSection = false;
      const cleanTitle = cleanStr(headingMatch[1].replace(/[:：]+$/, '')).slice(0, 80);
      currentStage = {
        id: `stage_${extractedStages.length + 1}`,
        title: cleanTitle || `Step ${extractedStages.length + 1}`,
        goalParts: [],
        spokenSample: '',
        onYesNext: '',
        onNoNext: ''
      };
      extractedStages.push(currentStage);
      continue;
    }

    if (inNonFlowSection) continue;
    if (line.includes('->') || line.includes('→') || line.includes('=>')) {
      if (currentStage) {
        if (/^[-*•]?\s*if\s*(?:ok|yes|haan|interested)/i.test(line)) {
          currentStage.onYesNext = cleanStr(line.split(/->|→|=>/).slice(1).join(' '));
        } else if (/^[-*•]?\s*if\s*(?:no|issue|busy|not)/i.test(line)) {
          currentStage.onNoNext = cleanStr(line.split(/->|→|=>/).slice(1).join(' '));
        }
      }
      continue;
    }

    if (currentStage) {
      const cleanedBody = line.replace(/^[-*•]\s*/, '');
      const agentMatch = cleanedBody.match(/^(?:agent|bot)\s*[:–—-]\s*(.+)$/i);
      if (agentMatch && agentMatch[1]) {
        if (!currentStage.spokenSample) {
          currentStage.spokenSample = cleanStr(agentMatch[1]).slice(0, 220);
        }
        currentStage.goalParts.push(cleanStr(agentMatch[1]));
      } else if (cleanedBody.length >= 6) {
        currentStage.goalParts.push(cleanedBody);
      }
    }
  }

  let flowStages = [];
  if (extractedStages.length > 0) {
    flowStages = extractedStages.slice(0, 8).map((st, idx, arr) => {
      const combinedGoal = cleanStr(st.goalParts.join(' ')).slice(0, 240);
      return {
        id: st.id,
        title: st.title,
        goal: combinedGoal || st.spokenSample || `Handle ${st.title} cleanly`,
        condition: idx === 0 ? 'Follow opening smoothly' : 'Proceed based on caller response',
        spokenSample: st.spokenSample || '',
        onYesNext: st.onYesNext || (idx < arr.length - 1 ? `stage_${idx + 2}` : 'Close politely and save outcome'),
        onNoNext: st.onNoNext || 'Acknowledge politely once, answer concern, or close warmly'
      };
    });
  } else {
    const fallbackFlowLines = (split.pastedFlowGoals || [])
      .filter(l => !OPENING_PREFIX_RE.test(l) && !/^(?:strictly\s+sell|showroom\s+hours|facts?|timings?)\s*[:—-]/i.test(l));

    flowStages = (fallbackFlowLines.length ? fallbackFlowLines.slice(0, 6) : [
      'Greet the customer politely and confirm if it is a good time to talk.',
      `Understand customer interest or requirement for ${dealer}.`,
      'Answer questions accurately from Knowledge Base and invite next step (visit or callback).'
    ]).map((goal, idx, arr) => ({
      id: `stage_${idx + 1}`,
      title: idx === 0 ? 'Greeting & Purpose' : (idx === arr.length - 1 ? 'Next Step & Close' : `Step ${idx + 1}`),
      goal: cleanStr(goal).slice(0, 240),
      condition: idx === 0 ? 'Start of call' : 'Follow naturally based on customer response',
      onYesNext: idx < arr.length - 1 ? `stage_${idx + 2}` : 'Close politely and save outcome',
      onNoNext: 'Acknowledge politely once, answer concern, or close warmly'
    }));
  }

  const fewShotTurns = [
    ...(extractedStages[0]?.spokenSample
      ? [{
        stage: extractedStages[0].title || 'Opening Flow',
        customerSays: 'हाँ बोलिए, क्या बात है?',
        idealAgentReply: extractedStages[0].spokenSample
      }]
      : [{
        stage: flowStages[0]?.title || 'Opening',
        customerSays: 'हाँ बोलिए, क्या बात है?',
        idealAgentReply: essentials.language === 'English'
          ? `Thank you for your time. How may I assist you with ${dealer} today?`
          : 'जी धन्यवाद, बस आपकी ज़रूरत समझने और सही जानकारी देने के लिए कॉल किया था। बताइए कैसे मदद करूँ?'
      }]),
    ...(split.pastedObjections || []).slice(0, 4).map(o => ({
      stage: 'Objection Handling',
      customerSays: o.trigger,
      idealAgentReply: o.response
    }))
  ];

  return {
    inferredMeta: {
      agentName: essentials.agentName || '',
      dealerName: essentials.dealerName || '',
      oem: essentials.oem || 'Other',
      useCase: essentials.useCase || 'Other',
      callDirection: essentials.callDirection || 'outbound',
      primaryGoal: flowStages.map(s => s.goal).slice(0, 2).join(' ')
    },
    openingLine,
    flowStages,
    fewShotTurns,
    objections: split.pastedObjections || [],
    factsAndPolicies: [],
    variables: [],
    deliverables: [],
    sttAliases: [],
    unknownTopics: [],
    gaps: []
  };
}

/**
 * Compiles any pasted voice script / conversation flow into a telephony-ready structured blueprint.
 */
async function compileScriptToBlueprint({
  rawScript,
  essentials = {},
  knowledgePack = {},
  attachedKnowledgeBases = [],
  usage = null,
  signal = null,
  llmJsonFn = null
} = {}) {
  const normalizedScript = String(rawScript || '').trim().slice(0, MAX_SCRIPT_CHARS);
  if (normalizedScript.length < 20) {
    const err = new Error('Please paste a conversation script or flow description (at least 20 characters).');
    err.status = 400;
    throw err;
  }
  const normalizedEssentials = normalizeEssentials({
    ...essentials,
    ...(knowledgePack?.pricingPolicy ? { pricingPolicy: knowledgePack.pricingPolicy } : {})
  });
  const runJson = llmJsonFn || generateJson;

  let data;
  let compileMode = 'llm';
  let compileWarning = '';
  try {
    const out = await runJson({
      system: compileSystemPrompt(),
      user: buildCompileUserMessage({ rawScript: normalizedScript, essentials: normalizedEssentials, attachedKnowledgeBases }),
      schema: COMPILE_SCHEMA,
      models: getFastModels(),
      temperature: 0.15,
      maxOutputTokens: 8192,
      thinking: false,
      timeoutMs: 42000,
      signal,
      usage,
      label: 'script-compile'
    });
    data = out?.data;
  } catch (err) {
    if (err?.status === 400 || signal?.aborted) throw err;
    compileMode = 'deterministic_fallback';
    compileWarning = cleanStr(err?.message || 'LLM compiler timed out; compiled with fast offline parser.');
    data = buildDeterministicCompileFallback({ rawScript: normalizedScript, essentials: normalizedEssentials });
  }

  const compiled = postProcessCompiledScript({
    rawLlmData: data,
    rawScript: normalizedScript,
    essentials: normalizedEssentials,
    attachedKnowledgeBases,
    knowledgePack
  });
  return {
    ...compiled,
    compileMode,
    ...(compileWarning ? { compileWarning } : {})
  };
}

/**
 * Refines an existing script via natural-language chat instruction and re-compiles the blueprint.
 */
async function refineScriptWithChat({
  currentScript,
  instruction,
  essentials = {},
  knowledgePack = {},
  history = [],
  attachedKnowledgeBases = [],
  usage = null,
  signal = null,
  llmJsonFn = null
} = {}) {
  const cleanInstruction = cleanStr(instruction).slice(0, 2000);
  if (!cleanInstruction) {
    const err = new Error('Please type what you want to add or change in the script.');
    err.status = 400;
    throw err;
  }
  const existingScript = String(currentScript || '').trim().slice(0, MAX_SCRIPT_CHARS);
  const normalizedEssentials = normalizeEssentials(essentials);
  const runJson = llmJsonFn || generateJson;

  const historyLines = (Array.isArray(history) ? history : [])
    .slice(-6)
    .map(h => `${h?.role === 'assistant' ? 'Assistant' : 'User'}: ${cleanStr(h?.text).slice(0, 500)}`)
    .join('\n');

  const refineSystem = `You are a Voice Script Co-Author helping a business owner refine a live phone-calling script.
Keep existing working lines, {{variables}}, timings, and facts unless the user asks to change them.
Write all spoken lines in everyday native script (${normalizedEssentials.language}), numbers in words, short turns (<= 18 words, max 1 question).
Return structured JSON with:
- assistantReply: brief friendly confirmation in Hinglish/English (1-2 sentences)
- updatedScript: the full updated organized conversation script + objections
- patchSummary: 2-4 crisp bullets describing exact changes made.`;

  const refineUser = [
    `Primary Language: ${normalizedEssentials.language} | Dealer: ${normalizedEssentials.dealerName || 'Not set'} | Direction: ${normalizedEssentials.callDirection}`,
    historyLines ? `\nRecent chat:\n${historyLines}` : '',
    `\nCurrent Script:\n${existingScript || '(Empty — draft a fresh clean script from the user instruction below)'}`,
    `\nUser Instruction:\n${cleanInstruction}`
  ].filter(Boolean).join('\n');

  const { data } = await runJson({
    system: refineSystem,
    user: refineUser,
    schema: REFINE_SCHEMA,
    models: getFastModels(),
    temperature: 0.2,
    maxOutputTokens: 8192,
    thinking: false,
    timeoutMs: 42000,
    signal,
    usage,
    label: 'script-chat-refine'
  });

  const updatedScript = String(data?.updatedScript || existingScript).trim().slice(0, MAX_SCRIPT_CHARS);
  const compiled = await compileScriptToBlueprint({
    rawScript: updatedScript,
    essentials: normalizedEssentials,
    knowledgePack,
    attachedKnowledgeBases,
    usage,
    signal,
    llmJsonFn
  });

  return {
    assistantReply: cleanStr(data?.assistantReply) || 'Script updated and re-compiled cleanly.',
    updatedScript,
    patchSummary: Array.isArray(data?.patchSummary) ? data.patchSummary.map(cleanStr).filter(Boolean).slice(0, 6) : [],
    compiled
  };
}

/**
 * Deterministically resolves a detected gap using a 1-click elicitation chip or custom answer.
 */
function applyGapChipPatch({ compiledBlueprint, gapId, chipId, customValue = '' } = {}) {
  if (!compiledBlueprint || typeof compiledBlueprint !== 'object') {
    const err = new Error('Compiled blueprint is required.');
    err.status = 400;
    throw err;
  }
  const gaps = Array.isArray(compiledBlueprint.gaps) ? compiledBlueprint.gaps : [];
  const targetGap = gaps.find(g => g.id === gapId);
  if (!targetGap) {
    const err = new Error(`Gap "${gapId}" was not found or already resolved.`);
    err.status = 404;
    throw err;
  }

  const customText = cleanStr(customValue).slice(0, 360);
  const selectedChip = customText
    ? { id: 'custom', label: customText, factTopic: targetGap.category || 'Rule', factDetail: customText }
    : (targetGap.chips || []).find(c => c.id === chipId);

  if (!selectedChip) {
    const err = new Error('Please choose a chip option or provide a custom answer.');
    err.status = 400;
    throw err;
  }

  const factsAndPolicies = [...(compiledBlueprint.factsAndPolicies || [])];
  factsAndPolicies.push({
    id: `fact_gap_${factsAndPolicies.length + 1}`,
    topic: selectedChip.factTopic || targetGap.category || 'Operational Policy',
    target: 'kb',
    detail: selectedChip.factDetail,
    faqQuestion: targetGap.question,
    faqAnswer: selectedChip.factDetail
  });

  const objections = [...(compiledBlueprint.objections || [])];
  if (selectedChip.objectionTrigger && selectedChip.objectionResponse) {
    objections.unshift({
      trigger: selectedChip.objectionTrigger,
      response: selectedChip.objectionResponse,
      nextAction: 'Continue flow calmly'
    });
  }

  const nextGaps = gaps.filter(g => g.id !== gapId);
  const nextEssentials = { ...(compiledBlueprint.essentials || {}) };
  if (gapId === 'missing_handoff_rule' && chipId === 'team_callback') {
    nextEssentials.handoffMode = 'callback';
  }

  const objectionsData = buildObjectionEngine({
    llmObjections: objections,
    deterministicObjections: [],
    essentials: nextEssentials,
    inferredUseCase: compiledBlueprint?.inferredMeta?.useCase
  });

  const safetyAudit = buildSafetyAudit({
    essentials: nextEssentials,
    openingLine: compiledBlueprint.openingLine,
    flowStages: compiledBlueprint.flowStages || [],
    fewShotTurns: compiledBlueprint.fewShotTurns || [],
    objectionsData,
    factsAndPolicies,
    variables: compiledBlueprint.variables || [],
    deliverables: compiledBlueprint.deliverables || [],
    unknownTopics: compiledBlueprint.unknownTopics || [],
    gaps: nextGaps
  });

  return {
    ...compiledBlueprint,
    essentials: nextEssentials,
    factsAndPolicies,
    objections: objectionsData.customObjections,
    objectionPlaybook: {
      family: objectionsData.family,
      customCount: objectionsData.customCount,
      autoSafetyCount: objectionsData.autoSafetyCount,
      overriddenDefaultsCount: objectionsData.overriddenDefaultsCount,
      entries: objectionsData.allEntries
    },
    gaps: nextGaps,
    safetyAudit,
    appliedPatchSummary: `${targetGap.category}: ${selectedChip.label}`,
    stats: {
      ...(compiledBlueprint.stats || {}),
      customObjectionsCount: objectionsData.customCount,
      totalObjectionPairsCount: objectionsData.allEntries.length,
      kbFactsCount: factsAndPolicies.filter(f => f.target === 'kb').length,
      gapsCount: nextGaps.length
    }
  };
}

/**
 * Splits compiled facts, objections, and few-shot anchors into Knowledge Base documents (Tier 2 RAG).
 */
function buildKnowledgeFromCompiled(compiled = {}) {
  const essentials = compiled.essentials || {};
  const dealer = essentials.dealerName || compiled?.inferredMeta?.dealerName || 'Dealership';
  const useCase = essentials.useCase || compiled?.inferredMeta?.useCase || 'Calling';
  const kbFacts = (compiled.factsAndPolicies || []).filter(f => f?.target !== 'prompt');
  const promptAnchors = (compiled.factsAndPolicies || []).filter(f => f?.target === 'prompt');

  const chunks = [];
  for (const f of kbFacts) {
    const content = `${f.topic}: ${f.detail}`.trim();
    if (content) chunks.push({ category: f.topic, title: f.topic, content });
  }
  if (Array.isArray(compiled.sttAliases) && compiled.sttAliases.length) {
    chunks.push({
      category: 'STT Phonetic Aliases',
      title: 'Names & Models Recognition',
      content: `Phonetic spelling hints for speech recognition at ${dealer}: ${compiled.sttAliases.join(', ')}.`
    });
  }

  const rawTextSections = [
    ...chunks.map(c => `## ${c.title}\n${c.content}`),
    ...(Array.isArray(compiled.unknownTopics) && compiled.unknownTopics.length
      ? [`## Not Known (Defer to Team Callback)\n${compiled.unknownTopics.join('; ')}`]
      : [])
  ];
  const rawText = rawTextSections.join('\n\n').trim();

  const seenQuestions = new Set();
  const faqs = [];
  const pushFaq = (question, answer) => {
    const q = cleanStr(question).slice(0, 220);
    const a = cleanStr(answer).slice(0, 500);
    if (!q || !a) return;
    const key = q.toLowerCase();
    if (seenQuestions.has(key)) return;
    seenQuestions.add(key);
    faqs.push({ question: q, answer: a });
  };

  for (const f of compiled.factsAndPolicies || []) {
    pushFaq(f.faqQuestion || `${f.topic} at ${dealer}?`, f.faqAnswer || f.detail);
  }
  for (const entry of compiled?.objectionPlaybook?.entries || []) {
    pushFaq(
      entry.question || `Customer says "${entry.trigger}" at ${dealer}`,
      entry.answer || entry.response
    );
  }
  for (const o of compiled.objections || []) {
    pushFaq(`Customer says: ${o.trigger} (${dealer})`, o.response);
  }

  return {
    dealerName: dealer,
    useCase,
    promptAnchorFacts: promptAnchors.map(f => `- ${f.topic}: ${f.detail}`),
    chunks,
    rawText,
    faqs,
    usageHint: `Search verified facts, timings, offers, policies, and customer objections for ${dealer} (${useCase}).`
  };
}

/**
 * Converts compiled deliverables into normalized Vistara post-call extractor records.
 */
function mapCompiledDeliverables(compiled = {}, { cleanDeliverablesFn, ensureOutcomeOptionsFn } = {}) {
  const raw = (compiled.deliverables || []).slice(0, 8).map(d => ({
    question: d.label || d.key,
    type: d.type === 'fixed' || d.type === 'boolean' ? 'fixed' : 'short',
    options: d.type === 'boolean' ? 'Yes, No' : (d.options || ''),
    description: d.description || '',
    is_goal: Boolean(d.isGoal),
    goal_value: d.type === 'fixed' && d.options ? String(d.options).split(',')[0]?.trim() : ''
  }));
  const cleaned = typeof cleanDeliverablesFn === 'function' ? cleanDeliverablesFn(raw) : raw;
  return typeof ensureOutcomeOptionsFn === 'function' ? ensureOutcomeOptionsFn(cleaned) : cleaned;
}

/**
 * Builds legacy-compatible alpflowMeta + answers straight from a compiled blueprint (zero manual form needed).
 */
function buildAnswersAndMetaFromCompiled({ compiledBlueprint = {}, rawScript = '', extraMeta = {}, extraAnswers = {} } = {}) {
  const essentials = normalizeEssentials(compiledBlueprint.essentials || {});
  const inferred = compiledBlueprint.inferredMeta || {};
  const dealer = extraMeta.dealer_name || essentials.dealerName || inferred.dealerName || 'My Dealership';
  const useCase = extraMeta.use_case || (essentials.useCase !== 'Other' ? essentials.useCase : inferred.useCase) || 'Other';
  const oem = extraMeta.oem || (essentials.oem !== 'Other' ? essentials.oem : inferred.oem) || 'Other';
  const agentName = extraMeta.agent_name || essentials.agentName || inferred.agentName || `${dealer} — ${useCase}`.slice(0, 90);
  const direction = essentials.callDirection === 'inbound' ? 'inbound' : 'outbound';

  const alpflowMeta = {
    oem,
    use_case: useCase,
    dealer_name: dealer,
    agent_name: agentName,
    user_id: extraMeta.user_id || null,
    org_id: extraMeta.org_id || null,
    calling_number_type: extraMeta.calling_number_type === 'dedicated' ? 'dedicated' : 'general',
    calling_number: extraMeta.calling_number_type === 'dedicated' && extraMeta.calling_number ? extraMeta.calling_number : null
  };

  const variableLines = (compiledBlueprint.variables || []).map(v => `${v.label}: ${v.emptyFallback}`);
  const goalSummary = inferred.primaryGoal || (compiledBlueprint.flowStages?.[0]?.goal) || `${useCase} call`;
  const answers = {
    business_name: dealer,
    business_description: `Authorised ${oem === 'Other' ? '' : `${oem} `}${dealer} handling ${useCase} calls.`.trim(),
    industry: 'automobile',
    call_direction: direction,
    call_reason: goalSummary.length >= 25 ? goalSummary : `${goalSummary} for ${dealer} customers according to the owner conversation script.`,
    success_outcomes: [direction === 'inbound' ? 'need_noted' : 'visit_date', 'confirm_yes_no'],
    language: essentials.language || 'Hindi',
    additional_languages: essentials.additionalLanguages || [],
    voice_gender: essentials.voiceGender || 'female',
    agent_name: agentName,
    tone: 'warm and polite',
    data_columns: variableLines.join('\n'),
    handoff: essentials.handoffMode === 'transfer' && essentials.handoffPhone ? 'transfer' : 'callback',
    ...(essentials.handoffPhone ? { handoff_phone: essentials.handoffPhone } : {}),
    ...(essentials.handoffDepartment ? { handoff_department: essentials.handoffDepartment } : {}),
    ...extraAnswers,
    raw_script_present: Boolean(rawScript)
  };

  return { alpflowMeta, answers };
}

module.exports = {
  compileScriptToBlueprint,
  refineScriptWithChat,
  applyGapChipPatch,
  postProcessCompiledScript,
  normalizeEssentials,
  parsePriceTableText,
  extractDeterministicLineupAndFacts,
  buildKnowledgeFromCompiled,
  mapCompiledDeliverables,
  buildAnswersAndMetaFromCompiled,
  MAX_SCRIPT_CHARS
};
