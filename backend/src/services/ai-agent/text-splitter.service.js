// Deterministic RAG Text Splitter & Script-vs-Knowledge-Base Classifier for Step 2 intake.
// Separates short live-call behavioral instructions from detailed factual chunks & FAQs.
const {
  DAYS_OF_WEEK,
  AUTOMOTIVE_VARIABLE_LIBRARY,
  PERSUASION_TACTICS_LIBRARY,
  normalizeVariableKey,
  getDefaultFlowForUseCase,
  getDefaultPersuasionConfig,
  getUseCaseBlueprint
} = require('../../config/useCaseBlueprints');

const DEFAULT_MAX_CHUNK_CHARS = 400;
const DEFAULT_OVERLAP_CHARS = 60;

function cleanStr(val) {
  return String(val ?? '').replace(/\s+/g, ' ').trim();
}

function splitLongParagraph(paragraph, maxBodyChars, overlap) {
  const sentences = paragraph
    .split(/(?<=[.!?।])\s+/)
    .map(s => s.trim())
    .filter(Boolean);

  const chunks = [];
  let current = '';

  const pushCurrent = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };

  for (const sentence of sentences) {
    if (sentence.length > maxBodyChars) {
      pushCurrent();
      const words = sentence.split(/\s+/);
      let slice = '';
      for (const word of words) {
        if ((slice ? `${slice} ${word}` : word).length > maxBodyChars) {
          if (slice) chunks.push(slice);
          slice = word;
        } else {
          slice = slice ? `${slice} ${word}` : word;
        }
      }
      if (slice) chunks.push(slice);
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxBodyChars) {
      const prevTail = overlap > 0 && current.length > overlap
        ? current.slice(-overlap).replace(/^\S*\s+/, '').trim()
        : '';
      pushCurrent();
      current = prevTail ? `${prevTail} ${sentence}` : sentence;
    } else {
      current = candidate;
    }
  }
  pushCurrent();
  return chunks;
}

/**
 * Splits a block of text into semantic chunks while keeping the section prefix on every chunk
 * so RAG retrieval never loses model, branch, or dealership context.
 */
function splitTextIntoChunks(text, { prefix = '', maxChars = DEFAULT_MAX_CHUNK_CHARS, overlap = DEFAULT_OVERLAP_CHARS } = {}) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const head = prefix ? `${prefix.trim()}\n` : '';
  const maxBody = Math.max(140, maxChars - head.length);

  const paragraphs = raw.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  const bodyChunks = [];
  for (const para of paragraphs) {
    if (para.length <= maxBody) {
      bodyChunks.push(para);
    } else {
      bodyChunks.push(...splitLongParagraph(para, maxBody, overlap));
    }
  }

  return bodyChunks.map(body => `${head}${body}`.trim());
}

function formatQuestionAnswer(q, raw) {
  if (raw === undefined || raw === null) return '';
  if (q.type === 'multi') {
    const arr = Array.isArray(raw) ? raw : (Array.isArray(raw?.values) ? raw.values : []);
    const other = typeof raw === 'object' && raw?.other ? cleanStr(raw.other) : '';
    const labels = arr.map(v => (q.options || []).find(o => o.value === v)?.label || v);
    if (other) labels.push(other);
    return labels.filter(Boolean).join('; ');
  }
  if (q.type === 'radio') {
    const val = typeof raw === 'object' ? raw.value : raw;
    if (val === '__other__' && typeof raw === 'object') return cleanStr(raw.other);
    return (q.options || []).find(o => o.value === val)?.label || cleanStr(val);
  }
  return String(raw).trim();
}

function formatScheduleSummary(hours = {}) {
  const openAll = Boolean(hours.openAllDays);
  const rawDays = Array.isArray(hours.openDays) && hours.openDays.length
    ? hours.openDays
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const openDays = openAll ? [...DAYS_OF_WEEK] : DAYS_OF_WEEK.filter(d => rawDays.includes(d));
  const closedDays = DAYS_OF_WEEK.filter(d => !openDays.includes(d));
  const openTime = cleanStr(hours.openTime) || '09:30 AM';
  const closeTime = cleanStr(hours.closeTime) || '06:30 PM';
  const note = cleanStr(hours.note);

  const daysText = openAll || closedDays.length === 0
    ? 'Open all 7 days (Monday to Sunday)'
    : `Open on ${openDays.join(', ')}; Closed on ${closedDays.join(', ')}`;

  const fullText = `${daysText}. Working hours: ${openTime} to ${closeTime}.${note ? ` Note: ${note}.` : ''}`;
  return { openAll, openDays, closedDays, openTime, closeTime, note, daysText, fullText };
}

function buildSttAliasHints({ branches = [], selectedModels = [], useCase = '', feedbackQuestions = [] } = {}) {
  const hints = [];
  const uc = String(useCase || '').toLowerCase();

  if (branches.length) {
    const branchLabels = branches.map(b => [b.name, b.city].filter(Boolean).join(' ')).filter(Boolean);
    if (branchLabels.length) {
      hints.push(`Branch & area phonetic STT tolerance: speech recognition may drop vowels or clip endings on configured branches (${branchLabels.join(', ')}). Match close phonetic variants automatically without claiming unclear audio.`);
    }
  }

  if (selectedModels.length) {
    const alphaNum = selectedModels.filter(m => /[0-9]/.test(m) || /\b(pro|plus|ev|4v|gt|abs|cng)\b/i.test(m));
    const sampleList = (alphaNum.length ? alphaNum : selectedModels).slice(0, 8).join(', ');
    hints.push(`OEM model STT tolerance: accept spaced, merged, or phonetic STT renderings of configured models (${sampleList}), e.g. digits read in English vs Hindi words.`);
  }

  if (uc.includes('feedback') || feedbackQuestions.length) {
    hints.push('CSAT Rating STT fix: in 1-to-5 or 1-to-10 numeric rating replies, phonetic mishearings like "बस" indicate "दस" (ten) — confirm gently only if genuinely ambiguous.');
  }

  hints.push('Filler/English STT tolerance: Romanised Hindi tokens or phonetic Devanagari spellings of common words ("सर्विस", "मॉडल", "ऑफ़र") remain primary language and never indicate audio loss.');
  return hints;
}

function buildUnknownDeferralTopics({ useCase = '', hasAnySharedPrice = false, noBranchPhones = true } = {}) {
  const uc = String(useCase || '').toLowerCase();
  const unknowns = [];

  if (!hasAnySharedPrice) {
    unknowns.push('exact on-road price, variant quotes, EMI calculation, exchange valuation, or unquoted discount amounts');
  } else {
    unknowns.push('unlisted variant exact on-road price, customized EMI schedule, or individual old-vehicle exchange value');
  }
  if (noBranchPhones) {
    unknowns.push('direct showroom or workshop telephone numbers');
  }
  if (uc.includes('service') || uc.includes('annual')) {
    unknowns.push('exact repair/parts bill estimate before inspection, live bay waiting duration, or unconfigured pickup/drop availability & charges');
  } else if (uc.includes('insurance')) {
    unknowns.push('policy premium quote before calculation, exact NCB %, exact IDV valuation, or online payment gateway steps');
  } else if (uc.includes('inbound')) {
    unknowns.push('live workshop job-card repair status, spare-part real-time shelf stock, RC/document courier tracking, or billing disputes');
  } else if (uc.includes('feedback')) {
    unknowns.push('refunds, bill reversals, warranty override approvals, or mechanical root-cause diagnosis');
  } else {
    unknowns.push('exact variant ready stock, guaranteed delivery dates, or unapproved extra discounts');
  }
  return unknowns;
}

function synthesizeNaturalBlueprintFaqQuestion(fact, dealerName, useCase) {
  const id = String(fact?.id || '').toLowerCase();
  const label = String(fact?.label || '').toLowerCase();
  const combined = `${id} ${label}`;

  if (/offer|scheme|discount|carnival|benefit/.test(combined) && !/valid|date|expiry/.test(combined)) {
    return `What active offer, discount, or scheme is available at ${dealerName}? (${fact.label} / ऑफ़र / छूट)`;
  }
  if (/valid|last_date|expiry/.test(combined)) {
    return `Till when is the offer valid and what is the last date at ${dealerName}? (ऑफ़र वैलिडिटी / कब तक)`;
  }
  if (/pickup|drop|doorstep|home_service|sow|express/.test(combined)) {
    return `Is pickup and drop, Express service, or doorstep facility available at ${dealerName}? (पिकअप ड्रॉप सुविधा)`;
  }
  if (/amc|joyride|shield|package|maintenance/.test(combined)) {
    return `What are the AMC / maintenance package benefits and charges at ${dealerName}? (${fact.label} / एएमसी पैकेज)`;
  }
  if (/doc|rc|policy|paper|kyc/.test(combined)) {
    return `Which documents (RC, old policy, KYC) are required at ${dealerName}? (डॉक्यूमेंट / आरसी / पॉलिसी)`;
  }
  if (/cashless|idv|zero_dep|ncb|claim|insur/.test(combined)) {
    return `How do cashless claim, zero dep, IDV, and renewal benefits work at ${dealerName}? (${fact.label} / बीमा क्लेम कैशलेस)`;
  }
  if (/finance|emi|loan|downpayment|bank/.test(combined)) {
    return `Are finance, loan, and easy EMI options available at ${dealerName}? (ईएमआई लोन फाइनेंस)`;
  }
  if (/exchange|old_vehicle|valuation/.test(combined)) {
    return `Does ${dealerName} accept old vehicle exchange and valuation? (एक्सचेंज पुरानी गाड़ी)`;
  }
  if (/department|helpline|parts|breakdown|inbound/.test(combined)) {
    return `Which services, spare parts, breakdown support, or departments does ${dealerName} handle? (${fact.label} / हेल्पलाइन पुर्जे)`;
  }
  if (/warranty|service_include|checkup|wash/.test(combined)) {
    return `What is covered under service, checkup, wash, and warranty at ${dealerName}? (${fact.label} / वारंटी सर्विस)`;
  }
  return `${fact.label} at ${dealerName} (${useCase})?`;
}

function sanitizePastedLine(line, noBranchPhones = true) {
  let clean = String(line || '').replace(/\s+/g, ' ').trim();
  if (noBranchPhones) {
    clean = clean.replace(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|(?:\+91[\s-]?)?[6-9]\d{2}[\s-]?\d{3}[\s-]?\d{4}/g, '[team callback]');
  }
  return clean;
}

function extractPastedFlowAndObjections({ pastedFlowText = '', noBranchPhones = true } = {}) {
  const raw = String(pastedFlowText || '').trim();
  if (!raw) return { pastedFlowGoals: [], pastedObjections: [] };

  const lines = raw
    .split(/\r?\n+/)
    .map(l => sanitizePastedLine(l, noBranchPhones))
    .filter(Boolean);

  const pastedFlowGoals = [];
  const pastedObjections = [];
  const OBJECTION_LINE_RE = /^(?:objection|if\s+(?:customer|caller|user)|when\s+(?:customer|caller)|agar\s+(?:grahak|customer)|अगर\s+(?:ग्राहक|कस्टमर)|आपत्ति|faq|q[:\s])/i;
  const TRIGGER_SPLIT_RE = /\s*(?:->|=>|→|:)\s*/;

  for (const line of lines) {
    const cleanLine = line.replace(/^[-*•\d.)]+\s*/, '').trim();
    if (!cleanLine) continue;

    if (OBJECTION_LINE_RE.test(cleanLine) || (line.includes('->') || line.includes('→') || line.includes('=>'))) {
      const idxArrow = cleanLine.search(/->|=>|→/);
      const parts = idxArrow >= 0
        ? [cleanLine.slice(0, idxArrow), cleanLine.slice(idxArrow).replace(/^(?:->|=>|→)\s*/, '')]
        : cleanLine.split(TRIGGER_SPLIT_RE);
      const trigger = cleanStr((parts[0] || '').replace(OBJECTION_LINE_RE, '').replace(/^[\s:-]+/, '')).slice(0, 180);
      const response = cleanStr(parts.slice(1).join(': ')).slice(0, 320);
      if (trigger && response) {
        pastedObjections.push({ trigger, response });
        continue;
      }
    }

    if (pastedFlowGoals.length < 10) {
      const stepMatch = cleanLine.match(/^(?:step|turn|phase|stage|goal)\s*\d*\s*[:.-]?\s*(.+)$/i);
      const body = cleanStr(stepMatch ? stepMatch[1] : cleanLine).slice(0, 260);
      if (body.length >= 6) {
        pastedFlowGoals.push(body);
      }
    }
  }

  return {
    pastedFlowGoals: pastedFlowGoals.slice(0, 8),
    pastedObjections: pastedObjections.slice(0, 12)
  };
}

function buildTailoredObjectionPlaybook({
  oem = 'Other',
  segment = '',
  useCase = '',
  dealerName = 'Our Dealership',
  selectedModels = [],
  pastedObjections = []
} = {}) {
  const brand = oem && oem !== 'Other' ? oem : 'authorised dealership';
  const segLabel = segment || 'vehicle';
  const modelText = selectedModels.length ? selectedModels.slice(0, 3).join(', ') : `${brand} ${segLabel}`;
  const uc = String(useCase || '').toLowerCase();
  const entries = [];

  for (const obj of pastedObjections || []) {
    entries.push({
      question: `Objection or situation at ${dealerName}: ${obj.trigger}`,
      answer: obj.response,
      chunkText: `Customer situation (${obj.trigger}): ${obj.response}`
    });
  }

  if (uc.includes('paid') || uc.includes('service-lost') || uc.includes('free service')) {
    entries.push(
      {
        question: `Customer says local outside mechanic is cheaper than ${dealerName} ${brand} workshop (बाहर का मैकेनिक सस्ता है)`,
        answer: `${dealerName} is an authorised ${brand} workshop with trained technicians, genuine OEM parts, and upfront cost estimates before work starts so major repairs are avoided.`,
        chunkText: `Local mechanic vs ${dealerName}: Authorised ${brand} workshop uses genuine parts and trained mechanics, checks small wear early, and confirms estimate before any work.`
      },
      {
        question: `Customer says vehicle is running fine or hardly driven so service is not needed at ${dealerName} (गाड़ी सही चल रही है कम चली है)`,
        answer: `Periodic service depends on both time and kilometers because engine oil ages over months. Getting a preventive check at ${dealerName} keeps ${modelText} smooth, safe, and mileage-ready.`,
        chunkText: `Running fine / low km objection (${dealerName}): Engine oil ages with time as well as km; timely inspection protects ${modelText} mileage and avoids bigger future bills.`
      },
      {
        question: `Customer worries about service cost or wait time at ${dealerName} (खर्चा ज़्यादा टाइम नहीं)`,
        answer: `${dealerName} inspects your vehicle first and shares a transparent estimate before starting work. Quick checkup bays or team callbacks help minimize waiting.`,
        chunkText: `Service cost or time worry (${dealerName}): Workshop shares estimate beforehand before paid work; ask preferred visit day calmly or offer team callback.`
      }
    );
  } else if (uc.includes('service-offer') || uc.includes('annual')) {
    entries.push(
      {
        question: `Customer asks if ${dealerName} service carnival offer or AMC gives free spare parts (पार्ट्स फ्री या छूट)`,
        answer: `Clarify honestly that ${dealerName} carnival/AMC percentage savings apply strictly to the listed labour/service scope in the active offer (spare parts and consumables follow standard charges unless specified).`,
        chunkText: `Offer / AMC scope guard (${dealerName}): Share only verified % savings on labour or package inclusions for ${brand} (${modelText}); spare parts follow standard workshop pricing.`
      },
      {
        question: `Customer already has AMC card or already serviced vehicle at ${dealerName} (पहले से कार्ड या सर्विस हो गई)`,
        answer: `Congratulate warmly without pushing any sales pitch — if already an AMC member, simply invite them for their next due periodic checkup at ${dealerName}; if already serviced, close politely.`,
        chunkText: `Already AMC member / serviced (${dealerName}): Skip pitch immediately, congratulate, and ask preferred day for next maintenance or close warmly.`
      }
    );
  } else if (uc.includes('insurance')) {
    entries.push(
      {
        question: `Customer says online insurance policy is cheaper than ${dealerName} (ऑनलाइन बीमा सस्ता है)`,
        answer: `${dealerName} arranges authorised ${brand} renewal checking equal IDV, zero-depreciation add-ons, NCB protection, and smooth cashless workshop claim support without quoting unverified premiums.`,
        chunkText: `Online cheaper insurance quote (${dealerName}): Remind customer to compare equal IDV, zero-dep, and cashless claim support at ${dealerName} ${brand} workshop; team confirms exact quote.`
      },
      {
        question: `Customer says policy is already lapsed or expiry date in record is wrong at ${dealerName} (पॉलिसी लैप्स या तारीख गलत)`,
        answer: `Never scare the customer — note the corrected policy date respectfully and explain calmly that ${dealerName} team helps complete quick renewal/inspection so cover continues smoothly.`,
        chunkText: `Lapsed policy / wrong date (${dealerName}): Avoid fear language; note caller's policy date in records and offer advisor callback with RC and old policy copy.`
      }
    );
  } else if (uc.includes('feedback')) {
    entries.push(
      {
        question: `Customer says driver or family member took vehicle for service at ${dealerName} (ड्राइवर गया था मैं नहीं गया)`,
        answer: `Ask politely if the vehicle has been running well since service or if the person who visited noticed any concern, before noting feedback cleanly.`,
        chunkText: `Driver / family visited (${dealerName}): Check gently if vehicle performance feels smooth since visit or pass feedback/callback politely.`
      },
      {
        question: `Customer reports brake, smoke, fuel leak, or safety fault on feedback call at ${dealerName} (ब्रेक फेल धुआँ सुरक्षा)`,
        answer: `Stop all survey questions immediately, advise not driving until inspected for safety, apologize empathetically, and escalate for an urgent workshop manager callback at ${dealerName}.`,
        chunkText: `Safety defect escalation (${dealerName}): Advise caller not to ride until inspected; apologize once and schedule immediate senior team callback.`
      }
    );
  } else if (uc.includes('inbound')) {
    entries.push(
      {
        question: `Caller has urgent breakdown, accident, or angry complaint about delay/bill at ${dealerName} (ब्रेकडाउन शिकायत बिल)`,
        answer: `Safety comes first (112 if injured, park safely on brake/smoke faults). For angry complaints or bill doubts, listen completely, apologize once without defending, and note vehicle details for priority team callback at ${dealerName}.`,
        chunkText: `Inbound safety & angry caller (${dealerName}): Safety first (emergency 112 if danger), calm non-defensive apology, zero sales pitch, urgent callback note.`
      }
    );
  } else {
    // Sales (Cold calling, offer, lead inquiry, Lost leads)
    entries.push(
      {
        question: `Customer says price or EMI is high or asks exact discount at ${dealerName} (कीमत ईएमआई ज़्यादा छूट)`,
        answer: `${dealerName} provides tailored finance/EMI options and old ${brand} or multi-brand exchange valuation at the showroom. Exact on-road quote and personalized offers are confirmed by our ${brand} sales advisor.`,
        chunkText: `Price / EMI objection (${dealerName} ${brand}): Highlight low-downpayment EMI and exchange evaluation at ${dealerName}; advisor confirms exact quote on callback or visit.`
      },
      {
        question: `Customer is considering another brand, fuel type, or needs to ask family at ${dealerName} (दूसरा मॉडल परिवार से पूछना)`,
        answer: `Respect their choice without bashing competitors — highlight one ${brand} strength (${modelText}) and invite them for a zero-obligation showroom look or test ride with family at ${dealerName}.`,
        chunkText: `Competitor / family check (${dealerName} ${brand}): Zero competitor bashing; offer zero-obligation test ride or family callback at ${dealerName}.`
      },
      {
        question: `Customer already bought vehicle elsewhere or is only browsing at ${dealerName} (कहीं और से ले ली अभी सिर्फ देख रहे)`,
        answer: `If already bought, congratulate genuinely and note reason once politely without pitching. If just browsing, warmly invite for a no-pressure showroom experience of ${modelText} at ${dealerName}.`,
        chunkText: `Already bought / browsing (${dealerName}): Congratulate warmly if purchased; for browsers offer low-friction showroom test drive.`
      }
    );
  }

  return entries;
}

function classifyAndBuildKnowledgePayload({ alpflowMeta = {}, step2Data = {}, step3Overrides = null } = {}) {
  const dealerName = cleanStr(alpflowMeta.dealer_name) || 'Our Dealership';
  const oem = cleanStr(alpflowMeta.oem) || 'Other';
  const useCase = cleanStr(alpflowMeta.use_case) || 'Other';
  const blueprint = getUseCaseBlueprint(useCase);
  const headerTag = `[${dealerName} | ${oem} | ${useCase}]`;
  const overrides = step3Overrides && typeof step3Overrides === 'object' ? step3Overrides : {};
  const movedToKbSet = new Set(Array.isArray(overrides.movedToKbIds) ? overrides.movedToKbIds : []);
  const movedToScriptSet = new Set(Array.isArray(overrides.movedToScriptIds) ? overrides.movedToScriptIds : []);

  // 1. Branches (never store/expose branch phone numbers inside prompts or auto KB)
  const branches = (Array.isArray(step2Data.branches) ? step2Data.branches : [])
    .map(b => ({
      name: cleanStr(b?.name),
      address: cleanStr(b?.address),
      city: cleanStr(b?.city),
      closedDaysOverride: cleanStr(b?.closedDaysOverride)
    }))
    .filter(b => b.name || b.address || b.city);

  // 2. Schedule
  const schedule = formatScheduleSummary(step2Data.hours || {});

  // 3. Segment, Models & Pricing
  const segment = cleanStr(step2Data.segment) || '';
  const selectedModels = (Array.isArray(step2Data.selectedModels) ? step2Data.selectedModels : [])
    .map(cleanStr)
    .filter(Boolean);
  const priceMode = step2Data.priceMode === 'share' ? 'share' : 'none';
  const modelPrices = step2Data.modelPrices && typeof step2Data.modelPrices === 'object' ? step2Data.modelPrices : {};

  const pricingEntries = selectedModels.map(model => {
    const entry = modelPrices[model] || {};
    const isNone = priceMode === 'none' || Boolean(entry.isNone) || !cleanStr(entry.amount);
    return {
      model,
      priceType: cleanStr(entry.priceType) || 'Starting Price',
      amount: isNone ? '' : cleanStr(entry.amount),
      isNone
    };
  });
  const hasAnySharedPrice = pricingEntries.some(p => !p.isNone && p.amount);

  // 4. Use-Case Blueprint Answers split by target
  const ucAnswers = step2Data.useCaseAnswers && typeof step2Data.useCaseAnswers === 'object'
    ? step2Data.useCaseAnswers
    : {};
  const scriptRules = [];
  const kbFacts = [];
  let feedbackQuestions = [];

  for (const q of blueprint.questions || []) {
    if (q.type === 'feedback_builder') {
      const items = Array.isArray(ucAnswers[q.id]) ? ucAnswers[q.id] : [];
      feedbackQuestions = items
        .map(item => ({
          id: cleanStr(item?.id),
          type: cleanStr(item?.type) || 'open',
          question: cleanStr(item?.question),
          options: cleanStr(item?.options),
          expectedAnswer: cleanStr(item?.expectedAnswer),
          branchRule: cleanStr(item?.branchRule),
          required: Boolean(item?.required)
        }))
        .filter(item => item.question);
      continue;
    }

    const answerText = formatQuestionAnswer(q, ucAnswers[q.id]);
    if (!answerText) continue;

    let inScript = q.target === 'script' || q.target === 'both';
    let inKb = q.target === 'kb' || q.target === 'both';
    if (movedToKbSet.has(q.id)) {
      inScript = false;
      inKb = true;
    } else if (movedToScriptSet.has(q.id)) {
      inScript = true;
    }

    if (inScript) {
      scriptRules.push({ id: q.id, label: q.label, answer: answerText, target: q.target || 'script', inScript: true, inKb });
    }
    if (inKb) {
      kbFacts.push({ id: q.id, label: q.label, answer: answerText, target: q.target || 'kb', inScript, inKb: true });
    }
  }

  // 5. Custom Q&As (hidden-by-default optional drawer)
  const customQas = (Array.isArray(step2Data.customQas) ? step2Data.customQas : [])
    .map(item => ({
      question: cleanStr(item?.question),
      answer: cleanStr(item?.answer)
    }))
    .filter(item => item.question && item.answer);

  // 6. Build KB Sections -> Atomic Semantic Chunks & Cross-Script FAQ Pairs
  const kbSections = [];
  const kbFaqs = [];

  if (branches.length) {
    const branchBlocks = branches.map((b, idx) => {
      const label = b.name || `Branch ${idx + 1}`;
      const parts = [
        `${label}`,
        b.address ? `Address: ${b.address}` : '',
        b.city ? `Area/City: ${b.city}` : '',
        b.closedDaysOverride ? `Weekly Off: ${b.closedDaysOverride}` : ''
      ].filter(Boolean);
      return parts.join(' | ');
    });
    kbSections.push({ title: 'Showroom & Workshop Locations', text: branchBlocks.join('\n\n') });
    kbFaqs.push({
      question: `Where is ${dealerName} showroom or workshop located? Address and location (शोरूम पता कहाँ है?)`,
      answer: branches.map(b => `${b.name || dealerName}: ${[b.address, b.city, b.closedDaysOverride].filter(Boolean).join(', ')}`).join(' | ')
    });
    if (branches.length > 1) {
      branches.forEach((b, idx) => {
        const label = b.name || `Branch ${idx + 1}`;
        kbFaqs.push({
          question: `Where is ${label} (${b.city || dealerName}) located? Address and weekly off (${label} पता छुट्टी)`,
          answer: [label, b.address, b.city, b.closedDaysOverride || schedule.daysText].filter(Boolean).join(', ')
        });
      });
    }
  }

  kbSections.push({ title: 'Working Days & Timings', text: schedule.fullText });
  kbFaqs.push({
    question: `What are ${dealerName} opening days and timings? Is showroom or workshop open on Sunday or Saturday? (रविवार शनिवार खुला बंद समय टाइमिंग)`,
    answer: schedule.fullText
  });

  if (selectedModels.length) {
    const modelLines = pricingEntries.map(p => (
      p.isNone
        ? `- ${p.model}: Available at ${dealerName}. Exact price will be shared by our advisor on callback or at the showroom.`
        : `- ${p.model}: Available at ${dealerName}. ${p.priceType}: ${p.amount}.`
    ));
    // Group models into balanced 4-item semantic paragraphs so long model lists never cut mid-line
    const groupedModelBlocks = [];
    for (let i = 0; i < modelLines.length; i += 4) {
      groupedModelBlocks.push(modelLines.slice(i, i + 4).join('\n'));
    }
    kbSections.push({
      title: `Available ${oem} Models & Pricing (${segment || 'Showroom'})`,
      text: groupedModelBlocks.join('\n\n')
    });
    for (const p of pricingEntries) {
      kbFaqs.push({
        question: `Is ${p.model} available at ${dealerName} and what is its price? (${p.model} कीमत दाम उपलब्ध)`,
        answer: p.isNone
          ? `Yes, ${p.model} is available at ${dealerName}. Our team will confirm the exact on-road quotation for your preferred variant.`
          : `Yes, ${p.model} is available at ${dealerName}. ${p.priceType} is ${p.amount}.`
      });
    }
  } else if (priceMode === 'none' && blueprint.showModelPricing) {
    kbSections.push({
      title: 'Pricing Policy',
      text: `Exact vehicle prices and quotations at ${dealerName} are shared directly by the dealership advisor on callback or at the showroom.`
    });
    kbFaqs.push({
      question: `What is the vehicle price or on-road quotation at ${dealerName}? (कीमत दाम ऑन रोड)`,
      answer: `Exact vehicle prices and quotations at ${dealerName} are shared directly by our advisor on callback or at the showroom.`
    });
  }

  for (const fact of kbFacts) {
    kbSections.push({ title: fact.label, text: fact.answer });
    kbFaqs.push({
      question: synthesizeNaturalBlueprintFaqQuestion(fact, dealerName, useCase),
      answer: fact.answer
    });
  }

  for (const fb of feedbackQuestions) {
    if (fb.expectedAnswer) {
      kbSections.push({
        title: `Feedback Reference Answer — ${fb.question}`,
        text: fb.expectedAnswer
      });
      kbFaqs.push({
        question: fb.question,
        answer: fb.expectedAnswer
      });
    }
  }

  for (const qa of customQas) {
    kbSections.push({ title: `FAQ — ${qa.question}`, text: qa.answer });
    kbFaqs.push({ question: qa.question, answer: qa.answer });
  }

  const voice = step2Data.voice && typeof step2Data.voice === 'object' ? step2Data.voice : {};
  const noBranchPhonesFlag = (cleanStr(voice.handoff) || 'team_callback') !== 'transfer';
  const flowMode = step2Data.flowMode === 'pasted' ? 'pasted' : 'guided';
  const pastedFlowText = String(step2Data.pastedFlowText || '').trim().slice(0, 8000);
  const { pastedFlowGoals, pastedObjections } = extractPastedFlowAndObjections({
    pastedFlowText,
    noBranchPhones: noBranchPhonesFlag
  });
  const tailoredObjections = buildTailoredObjectionPlaybook({
    oem,
    segment,
    useCase,
    dealerName,
    selectedModels,
    pastedObjections
  });

  if (tailoredObjections.length) {
    kbSections.push({
      title: `${dealerName} ${oem !== 'Other' ? oem : ''} Objection & Situational Playbook`.replace(/\s+/g, ' ').trim(),
      text: tailoredObjections.map(e => e.chunkText).join('\n\n')
    });
    for (const objEntry of tailoredObjections) {
      kbFaqs.push({
        question: objEntry.question,
        answer: objEntry.answer
      });
    }
  }

  const finalSections = Array.isArray(overrides.editedSections)
    ? overrides.editedSections
      .map(s => ({ title: cleanStr(s?.title), text: String(s?.text ?? '').trim() }))
      .filter(s => s.title && s.text)
    : kbSections;

  const finalFaqs = Array.isArray(overrides.editedFaqs)
    ? overrides.editedFaqs
      .map(f => ({ question: cleanStr(f?.question), answer: cleanStr(f?.answer) }))
      .filter(f => f.question && f.answer)
    : kbFaqs;

  const kbChunks = [];
  for (const sec of finalSections) {
    const chunks = splitTextIntoChunks(sec.text, {
      prefix: `${headerTag} ${sec.title}:`,
      maxChars: DEFAULT_MAX_CHUNK_CHARS,
      overlap: DEFAULT_OVERLAP_CHARS
    });
    for (const chunkText of chunks) {
      kbChunks.push({ section: sec.title, text: chunkText });
    }
  }

  const kbText = finalSections
    .map(sec => `## ${sec.title}\n${sec.text}`)
    .join('\n\n');

  const primaryCity = branches[0]?.city || '';

  const priceGuardrail = !blueprint.showModelPricing
    ? ''
    : hasAnySharedPrice
      ? 'Quote only the exact model prices stored in the Knowledge Base. For any model marked "Team will confirm" or not listed, say the dealership advisor will share the exact quotation.'
      : 'Do NOT quote any vehicle price on the call. If asked about price or EMI, say our dealership team will share the exact quotation on callback or at the showroom.';

  const scriptAnchors = [
    primaryCity ? `Primary location: ${dealerName}${primaryCity ? `, ${primaryCity}` : ''}.` : '',
    `Schedule: ${schedule.daysText} (${schedule.openTime}–${schedule.closeTime}).`,
    selectedModels.length ? `Available models: ${selectedModels.slice(0, 8).join(', ')}${selectedModels.length > 8 ? ` (+${selectedModels.length - 8} more in Knowledge Base)` : ''}.` : '',
    priceGuardrail
  ].filter(Boolean);

  const overrideColumns = Array.isArray(overrides.dataColumns)
    ? overrides.dataColumns.map(cleanStr).filter(Boolean)
    : null;

  const rawVariables = Array.isArray(step2Data.variables) ? step2Data.variables : [];
  const varLibByKey = new Map(AUTOMOTIVE_VARIABLE_LIBRARY.map(v => [v.key, v]));
  const varLibByLabel = new Map(AUTOMOTIVE_VARIABLE_LIBRARY.map(v => [v.label.toLowerCase(), v]));
  const normalizedVarsByKey = new Map();
  const normalizedVarsByLabel = new Map();

  for (const item of rawVariables) {
    const label = cleanStr(item?.label);
    const key = normalizeVariableKey(item?.key || label);
    if (!key || key === 'customer_name' || key === 'mobile_number') continue;
    const preset = varLibByKey.get(key) || varLibByLabel.get(label.toLowerCase());
    const entry = {
      key,
      label: label || preset?.label || key,
      sampleValue: cleanStr(item?.sampleValue || preset?.sampleValue || 'Sample Value'),
      usageHint: cleanStr(item?.usageHint || preset?.usageHint || `Reference ${label || key} from Active Call Context when relevant.`),
      fallbackText: cleanStr(item?.fallbackText || preset?.fallbackText || 'ask customer politely'),
      useInGreeting: Boolean(item?.useInGreeting)
    };
    normalizedVarsByKey.set(key, entry);
    normalizedVarsByLabel.set(entry.label.toLowerCase(), entry);
  }

  const finalDataColumns = overrideColumns && overrideColumns.length
    ? overrideColumns
    : (Array.isArray(step2Data.dataColumns) && step2Data.dataColumns.length
      ? step2Data.dataColumns.map(cleanStr).filter(Boolean)
      : (normalizedVarsByKey.size
        ? ['Customer Name', 'Mobile Number', ...[...normalizedVarsByKey.values()].map(v => v.label)]
        : (blueprint.defaultColumns || ['Customer Name', 'Mobile Number'])));

  const finalVariables = [];
  for (const col of finalDataColumns) {
    const colKey = normalizeVariableKey(col);
    if (!colKey || colKey === 'customer_name' || colKey === 'mobile_number') continue;
    const existing = normalizedVarsByKey.get(colKey)
      || normalizedVarsByLabel.get(col.toLowerCase())
      || varLibByKey.get(colKey)
      || varLibByLabel.get(col.toLowerCase());
    finalVariables.push({
      key: existing?.key || colKey,
      label: existing?.label || col,
      sampleValue: existing?.sampleValue || 'Sample Value',
      usageHint: existing?.usageHint || `Reference ${col} from Active Call Context naturally in the conversation.`,
      fallbackText: existing?.fallbackText || 'ask customer politely if missing',
      useInGreeting: Boolean(existing?.useInGreeting)
    });
  }

  const finalVarsByLabel = new Map(finalVariables.map(v => [v.label.toLowerCase(), v]));
  const finalVarsByKey = new Map(finalVariables.map(v => [v.key, v]));

  const variableLines = finalDataColumns.map((col) => {
    const colKey = normalizeVariableKey(col);
    const metaVar = finalVarsByLabel.get(col.toLowerCase()) || finalVarsByKey.get(colKey);
    if (!metaVar) return col;
    return `${metaVar.label} — ${metaVar.usageHint} (If blank/missing: use "${metaVar.fallbackText}")`;
  });

  const greetingVariables = finalVariables.filter(v => v.useInGreeting).map(v => v.key);

  const rawFlowSteps = Array.isArray(step2Data.flowSteps) && step2Data.flowSteps.length
    ? step2Data.flowSteps
    : getDefaultFlowForUseCase(useCase);
  const flowSteps = rawFlowSteps
    .slice(0, 8)
    .map((s, idx) => ({
      id: cleanStr(s?.id) || `step_${idx + 1}`,
      title: cleanStr(s?.title) || `Step ${idx + 1}`,
      goal: cleanStr(s?.goal),
      sayHint: cleanStr(s?.sayHint),
      onRefusal: cleanStr(s?.onRefusal) || 'close_polite'
    }))
    .filter(s => s.title || s.goal);

  const rawBranchRules = Array.isArray(step2Data.branchRules) ? step2Data.branchRules : [];
  const branchRules = rawBranchRules
    .slice(0, 12)
    .map((b, idx) => ({
      id: cleanStr(b?.id) || `br_${idx + 1}`,
      kind: b?.kind === 'data_field' ? 'data_field' : 'customer_reply',
      trigger: cleanStr(b?.trigger).slice(0, 160),
      action: cleanStr(b?.action).slice(0, 300)
    }))
    .filter(b => b.trigger && b.action);

  const rawOpening = step2Data.openingConfig && typeof step2Data.openingConfig === 'object'
    ? step2Data.openingConfig
    : {};
  const openingConfig = {
    mode: ['custom_opener', 'direct_purpose'].includes(rawOpening.mode) ? rawOpening.mode : 'auto_recommended',
    personaName: cleanStr(rawOpening.personaName || voice.persona_name).slice(0, 60),
    customLine: cleanStr(rawOpening.customLine).slice(0, 400)
  };

  const defaultPersuasion = getDefaultPersuasionConfig(useCase);
  const rawPersuasion = step2Data.persuasionConfig && typeof step2Data.persuasionConfig === 'object'
    ? step2Data.persuasionConfig
    : {};
  const tacticById = new Map(PERSUASION_TACTICS_LIBRARY.map(t => [t.id, t]));
  const selectedIds = Array.isArray(rawPersuasion.selectedTactics)
    ? rawPersuasion.selectedTactics.filter(id => tacticById.has(id))
    : defaultPersuasion.selectedTactics;
  const persuasionConfig = {
    conversationStyle: ['adaptive_persuasive', 'quick_direct', 'caller_led'].includes(rawPersuasion.conversationStyle)
      ? rawPersuasion.conversationStyle
      : defaultPersuasion.conversationStyle,
    askReasonOnNo: rawPersuasion.askReasonOnNo !== undefined
      ? Boolean(rawPersuasion.askReasonOnNo)
      : defaultPersuasion.askReasonOnNo,
    maxPersuasionAttempts: 1,
    reasonCheckHindi: cleanStr(rawPersuasion.reasonCheckHindi || defaultPersuasion.reasonCheckHindi).slice(0, 220),
    reasonCheckEnglish: cleanStr(rawPersuasion.reasonCheckEnglish || defaultPersuasion.reasonCheckEnglish).slice(0, 220),
    reasonCheckCustomLang: cleanStr(rawPersuasion.reasonCheckCustomLang).slice(0, 220),
    selectedTactics: selectedIds,
    tacticRules: selectedIds.map(id => tacticById.get(id)?.promptRule).filter(Boolean),
    customObjectionNote: cleanStr(rawPersuasion.customObjectionNote).slice(0, 300)
  };

  const sttAliases = buildSttAliasHints({ branches, selectedModels, useCase, feedbackQuestions });
  const unknownTopics = buildUnknownDeferralTopics({ useCase, hasAnySharedPrice, noBranchPhones: (cleanStr(voice.handoff) || 'team_callback') !== 'transfer', scriptAnchors, kbFacts });

  return {
    scriptData: {
      dealerName,
      oem,
      useCase,
      segment,
      selectedModels,
      hasAnySharedPrice,
      priceGuardrail,
      language: cleanStr(voice.language) || 'Hindi',
      additionalLanguages: Array.isArray(voice.additional_languages) ? voice.additional_languages : [],
      voiceGender: cleanStr(voice.voice_gender) || 'female',
      personaName: openingConfig.personaName,
      tone: cleanStr(voice.tone) || 'warm',
      handoff: cleanStr(voice.handoff) || 'team_callback',
      handoffPhone: cleanStr(voice.handoff_phone),
      handoffDepartment: cleanStr(voice.handoff_department),
      noBranchPhones: (cleanStr(voice.handoff) || 'team_callback') !== 'transfer',
      honorificStyle: cleanStr(voice.honorific_style) === 'respectful_titles' ? 'respectful_titles' : 'ji_only',
      scheduleDepth: cleanStr(voice.schedule_depth) === 'day_and_time' ? 'day_and_time' : 'day_only',
      languageSwitchPolicy: cleanStr(voice.language_switch_policy) === 'auto_mirror' ? 'auto_mirror' : 'confirm_first',
      scheduleRuleNote: (schedule.closedDays.length || branches.some(b => b.closedDaysOverride))
        ? 'Check weekly-off ONLY when caller names a closed weekday directly with a branch; never calculate weekdays from plain calendar dates like 8 December.'
        : '',
      sttAliases,
      unknownTopics,
      dataColumns: finalDataColumns,
      variables: finalVariables,
      variableLines,
      greetingVariables,
      flowMode,
      pastedFlowText,
      pastedFlowGoals,
      pastedObjectionsCount: pastedObjections.length,
      tailoredObjectionsCount: tailoredObjections.length,
      flowSteps,
      branchRules,
      openingConfig,
      persuasionConfig,
      scriptRules,
      kbOnlyRules: kbFacts.filter(f => !f.inScript),
      feedbackQuestions,
      scriptAnchors
    },
    kbData: {
      kbName: `${dealerName} — ${useCase} Knowledge`,
      usageHint: `Search for ${dealerName} ${oem} ${useCase} details: branch addresses, working days/timings, model availability & pricing, offers, and FAQs.`,
      sections: finalSections,
      chunks: kbChunks,
      faqs: finalFaqs,
      rawText: kbText
    }
  };
}

const DEALERSHIP_SYNONYMS = {
  // Open / Closed / Weekdays (English + Hinglish + Devanagari/Regional)
  khula: 'open', khul: 'open', khulti: 'open', open: 'open', opens: 'open', working: 'open', chalu: 'open',
  'खुला': 'open', 'खुलता': 'open', 'खुली': 'open', 'चालू': 'open', 'सुरू': 'open',
  band: 'closed', bandh: 'closed', chutti: 'closed', off: 'closed', holiday: 'closed', closed: 'closed', close: 'closed',
  'बंद': 'closed', 'छुट्टी': 'closed', 'अवकाश': 'closed',
  ravivar: 'sunday', itwar: 'sunday', sunday: 'sunday', sun: 'sunday',
  'रविवार': 'sunday', 'इतवार': 'sunday', 'संडे': 'sunday', 'आदित्यवार': 'sunday',
  shaniwar: 'saturday', saturday: 'saturday', sat: 'saturday', 'शनिवार': 'saturday', 'सैटरडे': 'saturday',
  somvar: 'monday', monday: 'monday', 'सोमवार': 'monday',
  mangalvar: 'tuesday', tuesday: 'tuesday', 'मंगलवार': 'tuesday',
  budhvar: 'wednesday', wednesday: 'wednesday', 'बुधवार': 'wednesday',
  guruvar: 'thursday', thursday: 'thursday', 'गुरुवार': 'thursday',
  shukravar: 'friday', friday: 'friday', 'शुक्रवार': 'friday',

  // Price / Quotes / EMI / Exchange / Finance
  kimat: 'price', keemat: 'price', daam: 'price', rate: 'price', cost: 'price', quote: 'price', quotation: 'price', onroad: 'price', exshowroom: 'price', kitne: 'price', kitna: 'price', price: 'price', pricing: 'price', charges: 'price', charge: 'price', kharcha: 'price', bill: 'price',
  'कीमत': 'price', 'दाम': 'price', 'रेट': 'price', 'खर्च': 'price', 'बिल': 'price', 'प्राइस': 'price',
  emi: 'finance', kist: 'finance', downpayment: 'finance', loan: 'finance', finance: 'finance', interest: 'finance',
  'किस्त': 'finance', 'लोन': 'finance', 'फाइनेंस': 'finance', 'ईएमआई': 'finance', 'डाउनपेमेंट': 'finance',
  exchange: 'exchange', purani: 'exchange', old: 'exchange', valuation: 'exchange', 'एक्सचेंज': 'exchange', 'पुरानी': 'exchange',

  // Address / Branch / Locations / Timing
  pata: 'address', kahan: 'address', location: 'address', locate: 'address', located: 'address', address: 'address', jagah: 'address', map: 'address', branch: 'address', branches: 'address', showroom: 'showroom', workshop: 'workshop',
  'पता': 'address', 'कहाँ': 'address', 'कहां': 'address', 'जगह': 'address', 'लोकेशन': 'address', 'शाखा': 'address', 'ब्रांच': 'address', 'शोरूम': 'showroom', 'वर्कशॉप': 'workshop',
  baje: 'timing', samay: 'timing', time: 'timing', timings: 'timing', hours: 'timing', subah: 'timing', shaam: 'timing',
  'समय': 'timing', 'बजे': 'timing', 'टाइमिंग': 'timing', 'टाइम': 'timing',

  // Offers / Service Carnival / Benefits / Perks
  chhoot: 'offer', choot: 'offer', discount: 'offer', scheme: 'offer', carnival: 'offer', offer: 'offer', offers: 'offer', valid: 'validity', validity: 'validity', expiry: 'validity', expire: 'validity', kabtak: 'validity',
  'ऑफ़र': 'offer', 'ऑफर': 'offer', 'छूट': 'offer', 'स्कीम': 'offer', 'डिस्काउंट': 'offer', 'कब': 'validity', 'वैलिड': 'validity', 'एक्सपायरी': 'validity',
  pickup: 'pickup', drop: 'pickup', doorstep: 'pickup', home: 'pickup', express: 'express', bay: 'express', wash: 'wash', nitrogen: 'nitrogen', checkup: 'checkup', facility: 'pickup', suvidha: 'pickup',
  'पिकअप': 'pickup', 'ड्रॉप': 'pickup', 'सुविधा': 'pickup', 'वॉश': 'wash', 'धुलाई': 'wash', 'एक्सप्रेस': 'express', 'चेकअप': 'checkup',

  // Service / AMC / Warranty / Parts / Sales / Insurance / Inbound
  service: 'service', sarvis: 'service', servicing: 'service', paid: 'paid', free: 'free', warranty: 'warranty', guarantee: 'warranty', parts: 'parts', spare: 'parts', genuine: 'parts',
  'सर्विस': 'service', 'मरम्मत': 'service', 'फ्री': 'free', 'मुफ़्त': 'free', 'वारंटी': 'warranty', 'पुर्जे': 'parts', 'पार्ट्स': 'parts',
  amc: 'amc', joyride: 'amc', shield: 'amc', package: 'amc', membership: 'amc', card: 'amc', 'एएमसी': 'amc', 'जॉयराइड': 'amc', 'पैकेज': 'amc',
  beema: 'insurance', bima: 'insurance', insurance: 'insurance', policy: 'insurance', renewal: 'insurance', renew: 'insurance', idv: 'insurance', ncb: 'insurance', cashless: 'insurance', zerodep: 'insurance', claim: 'insurance', lapsed: 'insurance',
  'बीमा': 'insurance', 'इंश्योरेंस': 'insurance', 'पॉलिसी': 'insurance', 'रिन्यूअल': 'insurance', 'क्लेम': 'insurance', 'कैशलेस': 'insurance',
  docs: 'documents', doc: 'documents', document: 'documents', documents: 'documents', kagaz: 'documents', rc: 'documents', license: 'documents',
  'डॉक्यूमेंट': 'documents', 'डॉक्यूमेंट्स': 'documents', 'दस्तावेज': 'documents', 'कागज': 'documents', 'आरसी': 'documents',
  testride: 'testride', testdrive: 'testride', trial: 'testride', 'टेस्ट': 'testride', 'राइड': 'testride', 'ड्राइव': 'testride',
  available: 'available', availability: 'available', stock: 'stock', delivery: 'delivery', waiting: 'delivery', booking: 'booking',
  'उपलब्ध': 'available', 'स्टॉक': 'stock', 'डिलीवरी': 'delivery', 'बुकिंग': 'booking',
  breakdown: 'breakdown', accident: 'breakdown', towing: 'breakdown', complaint: 'complaint', helpdesk: 'inbound', helpline: 'inbound',
  'ब्रेकडाउन': 'breakdown', 'एक्सीडेंट': 'breakdown', 'शिकायत': 'complaint', 'हेल्पलाइन': 'inbound'
};

const STOP_WORDS = new Set([
  'the', 'is', 'are', 'a', 'an', 'and', 'or', 'in', 'on', 'at', 'to', 'of', 'for', 'with', 'till', 'from', 'by', 'about',
  'what', 'when', 'where', 'how', 'can', 'do', 'does', 'will', 'you', 'your', 'me', 'my', 'our', 'we', 'this', 'that',
  'kya', 'hai', 'hain', 'ho', 'ka', 'ki', 'ke', 'ko', 'mein', 'me', 'se', 'aur', 'par', 'kab', 'tak', 'mil', 'milta', 'milti', 'milega', 'milegi',
  'rehta', 'rehti', 'hota', 'hoti', 'aapka', 'aapki', 'aapke', 'yahan', 'yaha', 'humare', 'hamare', 'chahiye', 'bataiye', 'bataye',
  'क्या', 'है', 'हैं', 'का', 'की', 'के', 'को', 'में', 'से', 'और', 'पर', 'तक', 'मिलता', 'मिलती', 'मिलेगा', 'रहता', 'रहती', 'होता', 'आपका', 'आपकी', 'यहाँ', 'हमारे', 'बताइए'
]);

function normalizeTokens(text) {
  const cleaned = String(text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ');

  const rawWords = cleaned.split(/\s+/).filter(Boolean);
  const words = [];
  for (const w of rawWords) {
    if (STOP_WORDS.has(w)) continue;
    words.push(w);
    // Split alphanumeric joined product names (e.g. "xtreme160r" -> "xtreme", "160r", "160")
    if (/[a-z]/.test(w) && /[0-9]/.test(w)) {
      const splitParts = w.split(/(?<=[a-z])(?=[0-9])|(?<=[0-9])(?=[a-z])/i).filter(Boolean);
      for (const part of splitParts) {
        if (!STOP_WORDS.has(part)) words.push(part);
      }
      const digitsOnly = w.replace(/[^0-9]/g, '');
      if (digitsOnly) words.push(digitsOnly);
    }
  }

  const expanded = [];
  for (const w of words) {
    expanded.push(w);
    const syn = DEALERSHIP_SYNONYMS[w];
    if (syn && syn !== w) expanded.push(syn);
    // Light stem trim for common English/Hinglish inflections (offers -> offer, timings -> timing)
    if (w.length > 4 && w.endsWith('s')) {
      const singular = w.slice(0, -1);
      expanded.push(singular);
      if (DEALERSHIP_SYNONYMS[singular]) expanded.push(DEALERSHIP_SYNONYMS[singular]);
    }
  }
  return [...new Set(expanded)];
}

function searchPreviewKnowledge({ query, chunks = [], faqs = [] } = {}) {
  const rawTokens = normalizeTokens(query);
  // Keep raw non-stopword surface tokens separately to compute exact denominator fairly
  const baseQueryTokens = [...new Set(
    String(query || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(w => w && !STOP_WORDS.has(w))
  )];
  if (!rawTokens.length || !baseQueryTokens.length) return [];

  const qTokens = rawTokens;
  const denom = Math.max(1, baseQueryTokens.length);
  const queryBigrams = [];
  for (let i = 0; i < qTokens.length - 1; i++) {
    queryBigrams.push(`${qTokens[i]} ${qTokens[i + 1]}`);
  }

  const candidates = [
    ...(Array.isArray(faqs) ? faqs : []).map((f, idx) => ({
      id: `faq-${idx}`,
      sourceType: 'FAQ',
      title: String(f?.question || `FAQ #${idx + 1}`),
      text: `${f?.question || ''}\n${f?.answer || ''}`,
      displayAnswer: String(f?.answer || '')
    })),
    ...(Array.isArray(chunks) ? chunks : []).map((c, idx) => {
      const isStr = typeof c === 'string';
      const chunkText = isStr ? c : String(c?.text || '');
      const sectionTitle = isStr
        ? (chunkText.split('\n')[0]?.replace(/^\[[^\]]+\]\s*/, '').replace(/:$/, '').trim() || `Chunk #${idx + 1}`)
        : (c?.section || `Chunk #${idx + 1}`);
      return {
        id: `chunk-${idx}`,
        sourceType: 'Chunk',
        title: sectionTitle,
        text: chunkText,
        displayAnswer: chunkText
      };
    })
  ].filter(item => item.text.trim());

  const scored = candidates.map((item) => {
    const docTokenList = normalizeTokens(item.text);
    const docTokens = new Set(docTokenList);
    const titleTokens = new Set(normalizeTokens(item.title));

    let matchedUnits = 0;
    let titleHits = 0;
    for (const bq of baseQueryTokens) {
      const syn = DEALERSHIP_SYNONYMS[bq];
      const hitDirect = docTokens.has(bq) || (syn && docTokens.has(syn));
      // Prefix tolerance for longer words (e.g. kitna/kitne or documents/document)
      const hitPrefix = !hitDirect && bq.length >= 4 && [...docTokens].some(dt => dt.startsWith(bq.slice(0, 4)) && Math.abs(dt.length - bq.length) <= 3);
      if (hitDirect || hitPrefix) matchedUnits += 1;

      if (titleTokens.has(bq) || (syn && titleTokens.has(syn))) titleHits += 1;
    }

    const bigramHits = queryBigrams.filter((bg) => {
      const [a, b] = bg.split(' ');
      return docTokens.has(a) && docTokens.has(b);
    }).length;

    const baseRatio = Math.min(1, matchedUnits / denom);
    const titleBoost = Math.min(0.28, (titleHits / denom) * 0.25);
    const bigramBoost = queryBigrams.length ? Math.min(0.12, (bigramHits / queryBigrams.length) * 0.12) : 0;
    const faqBonus = item.sourceType === 'FAQ' && matchedUnits > 0 ? 0.08 : 0;

    const score = Math.min(1, baseRatio + titleBoost + bigramBoost + faqBonus);
    const pct = Math.round(score * 100);
    const confidence = pct >= 65 ? 'High' : pct >= 35 ? 'Medium' : 'Low';
    return {
      ...item,
      score: pct,
      confidence
    };
  }).filter(m => m.score >= 25);

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 4);
}

module.exports = {
  splitTextIntoChunks,
  formatScheduleSummary,
  buildSttAliasHints,
  buildUnknownDeferralTopics,
  extractPastedFlowAndObjections,
  buildTailoredObjectionPlaybook,
  classifyAndBuildKnowledgePayload,
  searchPreviewKnowledge
};
