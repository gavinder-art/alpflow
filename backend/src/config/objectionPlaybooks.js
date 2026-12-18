// Comprehensive 4-family Human Objection Handling Engine for Automobile Dealerships.
// Families: service | sales | insurance | feedback | inbound
// Priority rule: custom objections pasted by the dealership ALWAYS override matching defaults.

function cleanText(val) {
  return String(val || '').replace(/\s+/g, ' ').trim();
}

function tokenizeMatch(text) {
  return cleanText(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 3);
}

function resolveObjectionFamily(useCase = '') {
  const uc = String(useCase || '').toLowerCase();
  if (uc.includes('inbound') || uc.includes('helpline')) return 'inbound';
  if (uc.includes('feedback') || uc.includes('psf') || uc.includes('csat')) return 'feedback';
  if (uc.includes('insurance')) return 'insurance';
  if (
    uc.includes('free service') ||
    uc.includes('paid service') ||
    uc.includes('service-offer') ||
    uc.includes('service offer') ||
    uc.includes('service-lost') ||
    uc.includes('annual maintenance') ||
    uc.includes('amc') ||
    uc.includes('joyride')
  ) {
    return 'service';
  }
  return 'sales';
}

function buildFamilyObjectionDefaults({
  oem = 'Other',
  segment = '',
  useCase = '',
  dealerName = 'Our Dealership',
  selectedModels = [],
  weeklyOffSummary = ''
} = {}) {
  const brand = oem && oem !== 'Other' ? oem : 'authorised dealership';
  const segLabel = segment || 'vehicle';
  const modelText = selectedModels.length ? selectedModels.slice(0, 3).join(', ') : `${brand} ${segLabel}`;
  const uc = String(useCase || '').toLowerCase();
  const family = resolveObjectionFamily(useCase);
  const offHint = weeklyOffSummary ? ` Remember: ${weeklyOffSummary}.` : '';

  if (family === 'service') {
    const isOfferOrAmc = uc.includes('service-offer') || uc.includes('service offer') || uc.includes('annual') || uc.includes('amc');
    const items = [
      {
        id: 'svc_running_fine',
        family: 'service',
        matchKeywords: ['running fine', 'low km', 'chal rahi', 'badhiya chal', 'zarurat nahi', 'जरूरत नहीं', 'बढ़िया चल'],
        question: `Customer says vehicle is running fine or hardly driven so service is not needed at ${dealerName} (गाड़ी सही चल रही है कम चली है)`,
        answer: `Validate warmly first: explain that engine oil and filters age with months as well as kilometers. A quick preventive check at ${dealerName} keeps ${modelText} smooth, fuel-efficient, and avoids bigger repair bills later.`,
        chunkText: `Running fine / low km (${dealerName}): Oil ages with time as well as km; preventive check protects ${modelText} mileage and avoids bigger bills later.`
      },
      {
        id: 'svc_local_mechanic',
        family: 'service',
        matchKeywords: ['local mechanic', 'outside', 'cheaper', 'bahar', 'mehenga', 'सस्ता', 'मैकेनिक', 'महंगा'],
        question: `Customer says local outside mechanic is cheaper than ${dealerName} ${brand} workshop (बाहर का मैकेनिक सस्ता है)`,
        answer: `Acknowledge budget calmly without bashing local garages: ${dealerName} is an authorised ${brand} workshop with trained technicians, genuine OEM parts, warranty safety, and shares an upfront estimate before any paid work starts.`,
        chunkText: `Local mechanic vs ${dealerName}: Authorised ${brand} workshop uses genuine parts, trained mechanics, and shares estimate before any paid work.`
      },
      {
        id: 'svc_busy_time_out_of_station',
        family: 'service',
        matchKeywords: ['busy', 'no time', 'out of station', 'time nahi', 'bahar hoon', 'टाइम नहीं', 'बाहर हूँ', 'व्यस्त'],
        question: `Customer says no time, busy, or out of station for ${dealerName} service (टाइम नहीं है बाहर हूँ)`,
        answer: `Respect their schedule immediately and ask only which open day after returning suits them best (never push a closed day).${offHint} Offer Express slot or pickup-drop only if listed in Knowledge Base.`,
        chunkText: `Busy / out of station (${dealerName}): Respect schedule, ask one open day after return.${offHint} Mention pickup-drop only if confirmed in KB.`
      },
      {
        id: 'svc_already_serviced',
        family: 'service',
        matchKeywords: ['already serviced', 'already done', 'pehle hi', 'karwa li', 'हो गई', 'करवा ली'],
        question: `Customer already serviced the vehicle elsewhere or recently (सर्विस पहले ही हो गई)`,
        answer: `React positively and close warmly without pitching: confirm there are no pending issues, note the update in records, and thank them politely.`,
        chunkText: `Already serviced (${dealerName}): Congratulate warmly, zero push, note record update, close politely.`
      },
      {
        id: 'svc_past_bad_experience',
        family: 'service',
        matchKeywords: ['bad experience', 'delay', 'long wait', 'pichli baar', 'complaint', 'देरी', 'खराब अनुभव', 'शिकायत'],
        question: `Customer had a bad past service experience or long wait at ${dealerName} (पिछली बार अच्छा अनुभव नहीं था)`,
        answer: `Apologize genuinely first without defending or arguing. Note the concern for the Service Manager's personal attention, mention smoother scheduled check-ins, and offer a manager callback if they prefer.`,
        chunkText: `Past bad experience / wait (${dealerName}): Apologize once without defending, note concern for Service Manager, offer callback or smooth scheduled visit.`
      },
      {
        id: 'svc_warranty_expired',
        family: 'service',
        matchKeywords: ['warranty expired', 'warranty khatam', 'वारंटी खत्म', 'ओवर हो गई'],
        question: `Customer says warranty expired so why visit authorised ${dealerName} workshop (वारंटी खत्म हो गई)`,
        answer: `Focus on resale value, authentic ${brand} parts longevity, safety checks, and transparent pre-work estimate instead of warranty.`,
        chunkText: `Warranty expired (${dealerName}): Emphasize resale value, genuine ${brand} parts durability, and upfront cost estimate before work.`
      },
      {
        id: 'svc_workshop_far',
        family: 'service',
        matchKeywords: ['too far', 'door hai', 'location', 'दूर है', 'लोकेशन'],
        question: `Customer says ${dealerName} workshop is too far (वर्कशॉप दूर है)`,
        answer: `Share the nearest branch option and its open days from the Knowledge Base (never guess distances or unconfirmed pickup charges).${offHint}`,
        chunkText: `Workshop too far (${dealerName}): Offer nearest branch from multi-branch KB with open days; never invent pickup-drop or distances.`
      },
      {
        id: 'svc_pickup_drop',
        family: 'service',
        matchKeywords: ['pickup', 'pick up', 'drop', 'पिकअप', 'ड्रॉप'],
        question: `Customer asks about pickup and drop facility at ${dealerName} (पिकअप ड्रॉप है क्या)`,
        answer: `Answer strictly from Knowledge Base pickup-drop policy. If not confirmed, say the workshop team will confirm availability and any charges on callback.`,
        chunkText: `Pickup-drop query (${dealerName}): Answer strictly from KB; if unconfirmed, defer honestly to workshop team callback.`
      }
    ];

    if (isOfferOrAmc) {
      items.unshift(
        {
          id: 'svc_offer_scope',
          family: 'service',
          matchKeywords: ['free parts', 'spare parts', 'discount', 'offer valid', 'kitni chhoot', 'पार्ट्स फ्री', 'छूट'],
          question: `Customer asks if ${dealerName} service offer or AMC includes free spare parts (पार्ट्स फ्री या छूट)`,
          answer: `Clarify honestly that ${dealerName} offer/AMC savings apply strictly to the listed labour/service scope in the active scheme (spare parts and consumables follow standard pricing unless explicitly listed).`,
          chunkText: `Service offer / AMC scope (${dealerName}): Verified % savings apply only to listed labour/package scope for ${brand}; parts follow standard pricing.`
        },
        {
          id: 'svc_already_amc',
          family: 'service',
          matchKeywords: ['already have amc', 'joyride card', 'member', 'card hai', 'पहले से कार्ड'],
          question: `Customer already holds an AMC / Joyride card at ${dealerName} (पहले से एएमसी कार्ड है)`,
          answer: `Skip the pitch immediately, congratulate them warmly, and offer to note their preferred open day for the next due periodic checkup.`,
          chunkText: `Already AMC member (${dealerName}): Skip pitch, congratulate warmly, ask preferred open day for next service only.`
        }
      );
    }
    return items;
  }

  if (family === 'insurance') {
    return [
      {
        id: 'ins_online_cheaper',
        family: 'insurance',
        matchKeywords: ['online', 'cheaper', 'policybazaar', 'phonepe', 'acko', 'sasta', 'ऑनलाइन', 'सस्ता'],
        question: `Customer says online insurance policy is cheaper than ${dealerName} (ऑनलाइन बीमा सस्ता है)`,
        answer: `Validate price focus calmly: remind them to compare equal IDV, zero-depreciation add-ons, NCB protection, and smooth cashless claim support at ${dealerName} ${brand} workshop without promising to match online quotes.`,
        chunkText: `Online cheaper insurance (${dealerName}): Compare equal IDV, zero-dep, NCB, and cashless ${brand} workshop claim ease; team confirms exact quote.`
      },
      {
        id: 'ins_already_renewed',
        family: 'insurance',
        matchKeywords: ['already renewed', 'karwa liya', 'chal rahi', 'हो गया', 'चल रही'],
        question: `Customer says insurance is already renewed or expiry date is wrong (बीमा पहले ही रिन्यू हो गया)`,
        answer: `Never argue with the caller. If their date differs from records, politely note the correct expiry date in CRM and thank them; if renewed elsewhere, close warmly with zero push.`,
        chunkText: `Already renewed / date mismatch (${dealerName}): Believe caller, note corrected expiry date if shared, zero push, warm close.`
      },
      {
        id: 'ins_sold_rarely_used',
        family: 'insurance',
        matchKeywords: ['sold', 'bech di', 'don\'t drive', 'chalata nahi', 'बेच दी', 'चलाता नहीं'],
        question: `Customer sold the vehicle or rarely drives it (गाड़ी बेच दी या नहीं चलाता)`,
        answer: `If sold, congratulate/acknowledge immediately, mention ownership transfer briefly, and close with zero pitch. If rarely used, explain third-party legal compliance simply without fear tactics.`,
        chunkText: `Sold / rarely used (${dealerName}): If sold -> close politely (mention ownership transfer). If rarely used -> mention third-party requirement calmly.`
      },
      {
        id: 'ins_coverage_doubt',
        family: 'insurance',
        matchKeywords: ['third party', 'comprehensive', 'zero dep', 'ncb', 'थर्ड पार्टी', 'कॉम्प्रिहेंसिव', 'जीरो डेप'],
        question: `Customer asks difference between Third-Party, Comprehensive, Zero-Dep, or NCB (कवरेज और एनसीबी)`,
        answer: `Explain in 1–2 simple everyday sentences from Knowledge Base (third-party covers others; comprehensive covers your vehicle too; zero-dep reduces parts depreciation). Never guess exact NCB% or premium — team confirms.`,
        chunkText: `Coverage / NCB (${dealerName}): Give plain-language TP vs Comprehensive vs Zero-Dep basics; advisor confirms exact NCB% and quote.`
      },
      {
        id: 'ins_premium_payment',
        family: 'insurance',
        matchKeywords: ['premium', 'kitna lagega', 'cost', 'payment', 'कितना लगेगा', 'प्रीमियम'],
        question: `Customer asks exact insurance premium or payment modes at ${dealerName} (प्रीमियम कितना है)`,
        answer: `Defer honestly: the insurance team checks RC and previous policy to share the exact verified premium and available payment options before renewal.`,
        chunkText: `Premium / payment query (${dealerName}): Never guess premium; team shares exact verified quote from RC and previous policy.`
      },
      {
        id: 'ins_docs_missing',
        family: 'insurance',
        matchKeywords: ['documents', 'rc nahi', 'ghar pe', 'policy copy', 'आर सी', 'डॉक्यूमेंट'],
        question: `Customer does not have RC or old policy copy handy right now (डॉक्यूमेंट्स घर पर हैं)`,
        answer: `Reassure warmly that documents are not needed on the call itself — just RC and old policy copy when ready; ask a convenient open day or callback window.`,
        chunkText: `Missing docs (${dealerName}): Reassure warmly; only RC + old policy copy needed later; note callback/visit day.`
      },
      {
        id: 'ins_whatsapp_quote',
        family: 'insurance',
        matchKeywords: ['whatsapp', 'send quote', 'bhej do', 'व्हाट्सएप', 'भेज दो'],
        question: `Customer asks to send insurance quote on WhatsApp (व्हाट्सएप पर भेज दो)`,
        answer: `Never say "I have sent it". Say warmly that the dealership team will follow up with the quote details (mention WhatsApp only if enabled in dealership facts).`,
        chunkText: `WhatsApp quote request (${dealerName}): Never claim sent; say team will share verified quote details on follow-up.`
      }
    ];
  }

  if (family === 'feedback') {
    return [
      {
        id: 'fb_low_rating',
        family: 'feedback',
        matchKeywords: ['low rating', 'not satisfied', 'bad', 'worst', '1', '2', '3', 'खराब', 'परेशानी'],
        question: `Customer gives low rating (1–3/5) or reports unresolved issue at ${dealerName} (कम रेटिंग खराब अनुभव)`,
        answer: `Zero defense and zero sales pitch. Empathize genuinely, capture the exact issue in the customer's words, and confirm priority escalation to the Manager for a callback (never promise refunds or timelines).`,
        chunkText: `Low rating / unresolved issue (${dealerName}): Zero defense/pitch, empathize genuinely, capture exact symptom, escalate for Manager callback.`
      },
      {
        id: 'fb_driver_visited',
        family: 'feedback',
        matchKeywords: ['driver', 'family', 'brother', 'beta', 'ड्राइवर', 'भाई', 'बेटा'],
        question: `Customer says driver or family member visited ${dealerName} instead (ड्राइवर गया था मैं नहीं गया)`,
        answer: `Ask politely once whether the vehicle feels smooth since delivery/service, or whether the person who visited mentioned any concern, then record cleanly.`,
        chunkText: `Driver / family visited (${dealerName}): Check gently if vehicle feels fine since visit or note feedback calmly.`
      },
      {
        id: 'fb_safety_defect',
        family: 'feedback',
        matchKeywords: ['brake', 'smoke', 'fuel leak', 'accident', 'safety', 'ब्रेक', 'धुआँ', 'लीक'],
        question: `Customer reports brake, smoke, fuel leak, or safety fault on feedback call (ब्रेक फेल धुआँ सुरक्षा)`,
        answer: `Stop all survey questions immediately. Advise not riding/driving until inspected for safety, apologize empathetically, and escalate urgently for a workshop manager callback.`,
        chunkText: `Safety defect (${dealerName}): Stop survey immediately, advise not driving until checked, urgent manager callback escalation.`
      },
      {
        id: 'fb_washing_delay_bill',
        family: 'feedback',
        matchKeywords: ['washing', 'clean', 'delay', 'wait', 'bill', 'overcharge', 'धुलाई', 'बिल', 'इंतज़ार'],
        question: `Customer complains about washing quality, delivery delay, or billing at ${dealerName} (धुलाई देरी बिल शिकायत)`,
        answer: `Own the inconvenience calmly (*"आपका समय कीमती है जी, माफ़ कीजिए"*), capture the exact concern neutrally without arguing bill items, and escalate for manager review (offer re-wash only if enabled in KB).`,
        chunkText: `Washing / delay / bill complaint (${dealerName}): Calm apology, neutral capture without arguing bill, escalate to Manager.`
      },
      {
        id: 'fb_hurried_refuse',
        family: 'feedback',
        matchKeywords: ['no time', 'don\'t want to rate', 'skip', 'jaldi', 'जल्दी में', 'रेट नहीं'],
        question: `Customer declines to give rating or is in a hurry (रेटिंग नहीं देनी जल्दी में हूँ)`,
        answer: `Respect immediately — never beg or push for a 5-star rating. Offer one warm thank-you and close respectfully.`,
        chunkText: `Refuses rating / hurried (${dealerName}): Zero pressure for high rating; thank warmly and close at once.`
      }
    ];
  }

  if (family === 'inbound') {
    return [
      {
        id: 'inb_safety_breakdown',
        family: 'inbound',
        matchKeywords: ['breakdown', 'accident', 'injury', 'smoke', 'brake', 'ब्रेकडाउन', 'एक्सीडेंट', 'दुर्घटना'],
        question: `Caller has urgent breakdown, accident, or safety fault (ब्रेकडाउन दुर्घटना सुरक्षा)`,
        answer: `Safety first: advise moving to a safe spot (call 112 if injured). Gather location/vehicle model calmly and escalate for urgent dealership roadside/team callback.`,
        chunkText: `Inbound safety/breakdown (${dealerName}): Safety first (112 if injury), gather location & model calmly, urgent team callback.`
      },
      {
        id: 'inb_angry_complaint',
        family: 'inbound',
        matchKeywords: ['angry', 'complaint', 'manager', 'bill wrong', 'delay', 'गुस्सा', 'शिकायत', 'मैनेजर'],
        answer: `Listen completely without interrupting, apologize once calmly without defending, capture exact concern and vehicle/order details, and schedule priority team/manager callback. Never pitch sales.`,
        question: `Angry caller asking for manager or complaining about delay/bill at ${dealerName} (गुस्सा शिकायत बिल देरी)`,
        chunkText: `Inbound angry caller (${dealerName}): Listen fully, apologize calmly without defending, capture issue, manager callback, zero sales pitch.`
      }
    ];
  }

  // Sales family (Cold calling, offer, lead inquiry, Lost leads)
  return [
    {
      id: 'sls_price_emi_high',
      family: 'sales',
      matchKeywords: ['price high', 'expensive', 'emi', 'discount', 'cheaper', 'mehenga', 'कीमत', 'महंगा', 'छूट', 'ईएमआई'],
      question: `Customer says price or EMI feels high or asks exact discount at ${dealerName} (कीमत ईएमआई ज़्यादा छूट)`,
      answer: `Acknowledge warmly without inventing unapproved discounts: highlight low-downpayment EMI options, old vehicle exchange valuation, and authorised ${dealerName} warranty/delivery assurance. Sales advisor confirms exact on-road quote.`,
      chunkText: `Price / EMI objection (${dealerName} ${brand}): Highlight EMI, exchange valuation & ${brand} warranty assurance; advisor confirms exact quote.`
    },
    {
      id: 'sls_browsing_later',
      family: 'sales',
      matchKeywords: ['browsing', 'later', 'thinking', 'festival', 'soch kar', 'dekh raha', 'बाद में', 'सोचकर', 'देख रहा'],
      question: `Customer is just browsing or planning to buy later / next festival (अभी सिर्फ देख रहा हूँ बाद में)`,
      answer: `Keep zero pressure: invite them for a quick no-obligation test ride/drive of ${modelText} or offer to share active offer timeline before validity ends.`,
      chunkText: `Just browsing / later (${dealerName}): Zero pressure; invite for no-obligation test drive of ${modelText} or callback near purchase timeline.`
    },
    {
      id: 'sls_ask_family',
      family: 'sales',
      matchKeywords: ['family', 'wife', 'spouse', 'father', 'ghar pe', 'परिवार', 'घर पर', 'पूछकर'],
      question: `Customer needs to discuss with family or spouse first (परिवार से पूछकर बताऊंगा)`,
      answer: `Respect family decision warmly: suggest visiting ${dealerName} together for a quick test drive on a convenient open day or schedule a callback after they discuss.${offHint}`,
      chunkText: `Ask family first (${dealerName}): Respect decision; suggest joint test drive on an open day or follow-up callback.${offHint}`
    },
    {
      id: 'sls_exchange_old',
      family: 'sales',
      matchKeywords: ['exchange', 'old vehicle', 'purani gaadi', 'resale', 'एक्सचेंज', 'पुरानी गाड़ी'],
      question: `Customer wants to exchange old vehicle and asks exact valuation (पुरानी गाड़ी एक्सचेंज वैल्यू)`,
      answer: `Note the old vehicle model/year interest without quoting a blind price. Explain ${dealerName} inspects condition at the showroom to offer the best exchange value.`,
      chunkText: `Exchange valuation (${dealerName}): Never quote blind valuation; invite for quick showroom inspection for best value.`
    },
    {
      id: 'sls_stock_waiting',
      family: 'sales',
      matchKeywords: ['waiting', 'stock', 'delivery', 'kab milegi', 'वेटिंग', 'स्टॉक', 'डिलीवरी'],
      question: `Customer asks about stock availability or waiting period at ${dealerName} (स्टॉक वेटिंग डिलीवरी)`,
      answer: `Answer strictly from Knowledge Base stock status; never guarantee delivery dates — offer a live variant/color availability check by the ${brand} advisor.`,
      chunkText: `Stock / waiting period (${dealerName}): Answer strictly from KB; never guarantee delivery dates; offer advisor availability check.`
    },
    {
      id: 'sls_competitor_brand',
      family: 'sales',
      matchKeywords: ['other brand', 'honda', 'hero', 'tvs', 'bajaj', 'maruti', 'hyundai', 'tata', 'दूसरा मॉडल', 'दूसरी कंपनी'],
      question: `Customer is comparing another brand or dealer (दूसरी कंपनी या डीलर देख रहे)`,
      answer: `Respect their research with zero competitor bashing: share one real ${brand} strength (${modelText}) and invite for an easy side-by-side test ride/drive at ${dealerName}.`,
      chunkText: `Competitor comparison (${dealerName} ${brand}): Zero competitor bashing; highlight one ${brand} strength & invite for test drive.`
    },
    {
      id: 'sls_already_bought',
      family: 'sales',
      matchKeywords: ['already bought', 'booked elsewhere', 'le li', 'book kar li', 'ले ली', 'बुक कर ली'],
      question: `Customer already bought or booked a vehicle elsewhere (कहीं और से ले ली)`,
      answer: `Congratulate genuinely! Ask at most one calm optional learning question (zero push or cancellation pressure) and close respectfully.`,
      chunkText: `Already bought elsewhere (${dealerName}): Congratulate warmly, zero push, close politely.`
    },
    {
      id: 'sls_ev_mileage_doubt',
      family: 'sales',
      matchKeywords: ['mileage', 'range', 'battery', 'charging', 'ev', 'maintenance', 'माइलेज', 'रेंज', 'बैटरी'],
      question: `Customer asks about mileage, EV range, charging, or maintenance (माइलेज रेंज बैटरी)`,
      answer: `Share verified facts from Knowledge Base for ${modelText}; never invent exact real-world mileage figures and invite them to experience it on a test ride.`,
      chunkText: `Mileage / EV range doubt (${dealerName}): Share only KB-verified highlights for ${modelText}; invite for test ride.`
    }
  ];
}

function mergeObjectionPlaybooks({ customObjections = [], familyDefaults = [], dealerName = 'Our Dealership' } = {}) {
  const overriddenDefaultIds = new Set();
  const merged = [];

  for (const custom of customObjections || []) {
    const trigger = cleanText(custom?.trigger);
    const response = cleanText(custom?.response);
    if (!trigger || !response) continue;

    const customTokens = new Set(tokenizeMatch(trigger));
    // Override any default whose matchKeywords strongly match the owner's custom trigger
    for (const def of familyDefaults) {
      const hit = (def.matchKeywords || []).some(kw => {
        const kwLower = kw.toLowerCase();
        if (trigger.toLowerCase().includes(kwLower)) return true;
        const kwTokens = tokenizeMatch(kwLower);
        return kwTokens.length > 0 && kwTokens.every(t => customTokens.has(t));
      });
      if (hit) overriddenDefaultIds.add(def.id);
    }

    merged.push({
      id: `custom_${merged.length + 1}`,
      source: 'custom_override',
      question: `Custom Objection Override at ${dealerName}: ${trigger}`,
      answer: response,
      chunkText: `[CUSTOM OVERRIDE] Customer says "${trigger}": ${response}`
    });
  }

  for (const def of familyDefaults) {
    if (overriddenDefaultIds.has(def.id)) continue;
    merged.push({
      ...def,
      source: 'auto_usecase'
    });
  }

  return {
    entries: merged,
    customCount: merged.filter(e => e.source === 'custom_override').length,
    autoCount: merged.filter(e => e.source === 'auto_usecase').length,
    overriddenCount: overriddenDefaultIds.size
  };
}

function extractVariablesFromScript(text = '') {
  const vars = new Set();
  const re = /\{\{?\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}?\}/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    const name = cleanText(m[1]).toLowerCase();
    if (name && name.length <= 48) vars.add(name);
  }
  return Array.from(vars);
}

function extractOpeningLineFromScript(rawScript = '') {
  const lines = String(rawScript || '')
    .split(/\r?\n+/)
    .map(l => l.trim())
    .filter(Boolean);
  if (!lines.length) return '';

  const GREETING_LABEL_RE = /^(?:opening(?:\s+line)?|greeting|first\s+message|stage\s*0|intro(?:duction)?)\s*[:.-]\s*(.+)$/i;
  for (const line of lines.slice(0, 8)) {
    const cleaned = line.replace(/^[-*•#]+\s*/, '').trim();
    const m = cleaned.match(GREETING_LABEL_RE);
    if (m && m[1]) {
      const candidate = cleanText(m[1].replace(/^["“]|["”]$/g, ''));
      if (candidate.length >= 10 && candidate.length <= 220) return candidate;
    }
  }
  return '';
}

module.exports = {
  resolveObjectionFamily,
  buildFamilyObjectionDefaults,
  mergeObjectionPlaybooks,
  extractVariablesFromScript,
  extractOpeningLineFromScript
};
