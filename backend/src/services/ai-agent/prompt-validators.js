// Code checks for agent prompts and greetings, shared by the AI builder and the AI edit helper.
const { isEitherOrQuestion, questionIntent } = require('./conversation-intents');

const REQUIRED_HEADINGS = [
  'Core Rules',
  "Who You Are and Why You're Calling",
  'What You Can and Cannot Do',
  'Call Data',
  'How You Speak',
  'Call Flow',
  'When Things Go Off Script',
  'Facts You Can Use',
  'Never Do',
  'Ending the Call',
  'Remember'
];

const PROMPT_TARGET_CHARS = 10000;
const PROMPT_HARD_LIMIT = 20000;
const PROMPT_FIELD_LIMIT = 45000;
const RAG_PROMPT_TARGET_CHARS = 5500;
const RAG_PROMPT_SOFT_LIMIT = 6500;
const RAG_PROMPT_SOFT_CONSULTATIVE = 7500;
const RAG_PROMPT_HARD_LIMIT = 10000;
const GREETING_MAX_WORDS = 25;
const SPOKEN_LINE_MAX_WORDS = 25;
const SPOKEN_LINE_MAX_WORDS_CONSULTATIVE = 85;
const CONSULTATIVE_RE = /consultative\s+(?:sale|sales)|sales style:\s*consultative/i;
const isConsultativePrompt = (text) => CONSULTATIVE_RE.test(String(text || ''));

const INDIC_LANGS = ['hindi', 'marathi', 'bengali', 'gujarati', 'tamil', 'telugu', 'kannada', 'malayalam', 'punjabi', 'odia', 'assamese'];
const isIndicLanguage = (lang) => INDIC_LANGS.some(l => String(lang || '').toLowerCase().includes(l));

const normalizeApostrophes = (s) => String(s || '').replace(/[’‘]/g, "'");
const norm = (s) => normalizeApostrophes(s).trim().toLowerCase();

function normalizeSpokenBrand(text, _language) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function isNameCheckGreeting(greeting) {
  if (!greeting || typeof greeting !== 'string') return false;
  const lower = greeting.toLowerCase().trim();
  const hasIntro = (
    lower.includes('बोल रही हूँ') || lower.includes('बोल रहा हूँ') ||
    lower.includes('बात कर रही हूँ') || lower.includes('बात कर रहा हूँ') ||
    lower.includes('मेरा नाम') || lower.includes('मेरी तरफ़ से') || lower.includes('की तरफ़ से') || lower.includes('की ओर से') ||
    lower.includes('this is') || lower.includes('my name is') ||
    lower.includes('i am calling from') || lower.includes("i'm calling from") ||
    lower.includes('calling on behalf of') || lower.includes('calling from')
  );
  if (hasIntro) return false;
  const nameCheckPhrases = [
    'क्या मेरी बात', 'से बात हो सकती है', 'से बात हो रही है',
    'speaking with', 'am i speaking to', 'am i speaking with', 'is this'
  ];
  return nameCheckPhrases.some(phrase => lower.includes(phrase));
}

function getHeadings(prompt) {
  return String(prompt || '')
    .split('\n')
    .map(l => l.match(/^##(?!#)\s*(.+?)\s*$/))
    .filter(Boolean)
    .map(m => m[1].replace(/^\d+[.)]\s*/, '').replace(/[*_`]/g, '').trim());
}

function missingHeadings(prompt) {
  const have = new Set(getHeadings(prompt).map(norm));
  return REQUIRED_HEADINGS.filter(h => !have.has(norm(h)));
}

function extractQuotedLines(text) {
  const out = [];
  const re = /"([^"\n]{2,1000})"|“([^”\n]{2,1000})”/g;
  let m;
  while ((m = re.exec(String(text || '')))) out.push((m[1] || m[2]).trim());
  return out;
}

const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const hasDigits = (s) => /[0-9०-९০-৯૦-૯௦-௯౦-౯೦-೯൦-൯੦-੯]/.test(s);
const questionMarks = (s) => (String(s).match(/[?？]/g) || []).length;
const isEitherOr = isEitherOrQuestion;
const PLACEHOLDER_TOKEN = /\{\{[^{}\n]{1,80}\}\}/g;
const SINGLE_BRACE_TOKEN = /(?<![{$])\{\s*[A-Za-z_][A-Za-z0-9_ ]{0,40}\s*\}(?!\})/g;
const PASTE_DEBRIS = /<\/?(em|strong|b|i|u|br|p|div|span|ul|li|ol)\b[^>]*>|^\s*#{1,6}\s*\*{2,}\s*$|^\s*\*{2,}\s*$/im;
const RISKY_CLAIMS = /(guarantee|guaranteed|गारंटी|no side[- ]effects?|कोई\s+(?:भी\s+)?साइड\s*इफ़?फेक्ट\s+नहीं|100\s*%|सौ\s+प्रतिशत|गोरा|गोरी|fair(?:ness)?\s+skin|रंग\s+गोरा|approval\s+(?:is\s+)?(?:assured|guaranteed)|पक्का\s+फायदा)/i;
const TO_FILL = /\[TO FILL[^\]]*\]/gi;
const NEGATION_BEFORE = /(?:^|[\s"'(])(never|not|no|cannot|can't|don't|do not|won't|without|नहीं|मत|ना)[\s,.!?]+(?:[\p{L}\p{M}']+[\s,.!?]+){0,3}$/iu;
const hasIndicChars = (s) => /[\u0900-\u0DFF]/.test(s);
const ROMAN_HINDI = /\b(hai|hain|hoon|hun|main|mein|aap|aapka|aapki|aapko|ji|kya|nahi|nahin|kar|karna|raha|rahi|rahe|hum|bol|baat|kaise|kab|kitna|theek|accha|achha|bataiye|batao|dijiye|chahiye|sakte|sakti)\b/gi;
const PROFESSIONAL_PERSONA = /(?:मैं|main|i am|i'm|this is)\s+(?:डॉक्टर|डॉ\.?|dr\.?|doctor)(?=[\s,.]|$)|(?:डॉक्टर|डॉ\.|dr\.?)\s*[\p{L}\p{M}]+\s+(?:बोल|बात\s+कर|speaking|here)/iu;

function riskyClaims(text) {
  const out = [];
  const re = new RegExp(RISKY_CLAIMS.source, 'gi');
  let m;
  while ((m = re.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    if (!NEGATION_BEFORE.test(before)) out.push(m[0]);
  }
  return out;
}

function scriptSafetyFlags({ systemInstruction = '', firstMessage = '' } = {}) {
  const text = `${firstMessage || ''}\n${systemInstruction || ''}`;
  const flags = [];
  const indicShare = (l) => {
    const ind = (l.match(/[ऀ-෿]/g) || []).length;
    const lat = (l.match(/[A-Za-z]/g) || []).length;
    return ind + lat ? ind / (ind + lat) : 0;
  };
  const spoken = [firstMessage || '', ...extractQuotedLines(systemInstruction || ''), ...String(systemInstruction || '').split('\n').filter(l => indicShare(l) >= 0.5)];
  const NEGATED_LINE = /\b(never|not|no|don't|do not|avoid|mat|nahi|nahin)\b|मत|नहीं|ना\s/i;
  const unlabeled = (l) => l.replace(/\*\*[^*\n]{1,60}\*\*\s*:?/g, ' ').replace(/^\s*#+\s.*$/, '');
  const risky = spoken.filter(l => !NEGATED_LINE.test(l)).flatMap(l => riskyClaims(unlabeled(l)));
  if (risky.length) {
    flags.push({
      code: 'risky_claim',
      message: 'The script promises a guarantee, "no side effects", fair skin or a "100%" result. These claims are risky and can mislead customers.',
      sample: risky[0]
    });
  }
  const m = text.match(PROFESSIONAL_PERSONA);
  if (m && !NEGATION_BEFORE.test(text.slice(Math.max(0, m.index - 40), m.index))) {
    flags.push({
      code: 'professional_persona',
      message: 'The agent introduces itself as a doctor. An AI agent must not claim to be a doctor or other professional.',
      sample: m[0]
    });
  }
  return flags;
}

function scriptShare(text, scriptRe) {
  const letters = (String(text).match(/\p{L}/gu) || []).length;
  const hits = (String(text).match(scriptRe) || []).length;
  return letters ? hits / letters : 0;
}

const PHONE_LEAK_RE = /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|(?:\+91[\s-]?)?[6-9]\d{2}[\s-]?\d{3}[\s-]?\d{4}|\b1800[\s-]?\d{3,4}[\s-]?\d{3,4}\b/;
const PHANTOM_BOOKING_RE = /(बुक\s+हो\s+ग(?:ई|या|यी)|बुकिंग\s+कन्फर्म|बुकिंग\s+पक्की|विज़िट\s+पक्की\s+कर\s+द(?:ी|ूँ)|पक्की\s+कर\s+द(?:ी|ूँ)|अपॉइंटमेंट\s+बुक\s+(?:हो|कर)|slot\s+(?:is\s+)?booked|appointment\s+(?:is\s+)?confirmed|visit\s+(?:is\s+)?confirmed|i\s+have\s+booked\s+your)/i;
const HONORIFIC_TITLE_RE = /(?:^|[\s,।?!.])(?:सर|मैम|मैडम|sir|ma['’]?am|madam)(?=[\s,।?!.]|$)/i;
const BANNED_CLOSING_STARTER_RE = /^(?:ठीक\s+है|अच्छा|ओके|ok|okay)(?:[\s,.।!]+|$)/i;
const PROACTIVE_TIME_ASK_RE = /(?:किस\s+समय\s+(?:आ|पहुँच|विज़िट)|कितने\s+बजे\s+(?:आ|पहुँच|विज़िट)|सुबह\s+या\s+(?:दोपहर|शाम)|morning\s+or\s+evening|which\s+time\s+(?:suits|works)|what\s+time\s+(?:will|can)\s+you\s+(?:come|visit))/i;

function extractSectionBody(prompt, headingName) {
  const escaped = headingName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = String(prompt || '').match(new RegExp(`^##\\s*${escaped}\\s*$\\n([\\s\\S]*?)(?=^##\\s|$)`, 'im'));
  return m ? m[1] : '';
}

function checkPrompt(prompt, {
  language = 'Hindi',
  structure = 'new',
  additionalLanguages = [],
  ragMode = false,
  noPriceQuote = false,
  noBranchPhones = false,
  allowedTransferPhones = [],
  honorificStyle = '',
  scheduleDepth = '',
  hasBookingTool = false
} = {}) {
  const errors = [];
  const warnings = [];
  const text = String(prompt || '');
  const add = (list, code, message, sample) => list.push(sample ? { code, message, sample: String(sample).slice(0, 160) } : { code, message });

  if (!text.trim()) add(errors, 'empty', 'The prompt is empty.');

  const limit = structure === 'new'
    ? (ragMode ? RAG_PROMPT_HARD_LIMIT : PROMPT_HARD_LIMIT)
    : PROMPT_FIELD_LIMIT;
  const target = ragMode
    ? (isConsultativePrompt(text) ? RAG_PROMPT_SOFT_CONSULTATIVE : RAG_PROMPT_SOFT_LIMIT)
    : (isConsultativePrompt(text) ? 15000 : PROMPT_TARGET_CHARS);
  if (text.length > limit) add(errors, 'too_long', `The prompt is ${text.length.toLocaleString('en-US')} characters; the limit is ${limit.toLocaleString('en-US')}.`);
  else if (structure === 'new' && text.length > target) add(warnings, 'long', `The prompt is ${text.length.toLocaleString('en-US')} characters; aim for under ${target.toLocaleString('en-US')}.`);

  if (structure === 'new' && ragMode) {
    if (!/search_knowledge_base|\bknowledge base\b/i.test(text)) {
      add(errors, 'missing_rag_tool_rule', 'Knowledge Bases are attached, so the prompt must instruct calling search_knowledge_base for detailed facts instead of guessing.');
    }
  }

  if (structure === 'new') {
    const missing = missingHeadings(text);
    if (missing.length) add(errors, 'missing_headings', `Missing sections: ${missing.join(', ')}.`);
    const obsoleteCalendar = text.match(/\b(?:next[ -](?:7[ -]|14[ -])?days|upcoming[ -]days)\s+(?:line|list)\b/i);
    if (obsoleteCalendar) add(errors, 'obsolete_calendar_source', 'Use the Current Date & Time line; there is no precomputed date list to copy.', obsoleteCalendar[0]);
    const restated = text.match(/(?:max(?:imum)?\s*)?(?:15|20)\s*words|one fact per turn|two[- ]ask limit|never ask the same question/i);
    if (restated) {
      add(warnings, 'platform_rules_restated', 'The draft restates platform rules (word limits, "one fact per turn", two-ask). The runtime already enforces these; remove them from the agent prompt to keep it short.', restated[0]);
    }
    if (isConsultativePrompt(text)) {
      if (!/(permission|अनुमति|एक मिनट|one minute|minute)/i.test(text)) {
        add(warnings, 'consultative_opening', 'This is a consultative sale prompt but it has no soft permission opening. Add one short permission line after the greeting.');
      }
      if (!/(discovery|find out|ask 3|तीन|questions|सवाल)/i.test(text)) {
        add(warnings, 'consultative_discovery', 'This is a consultative sale prompt but it has no discovery step. Add only questions whose answer changes the recommendation or the next step, one at a time; there is no minimum count.');
      }
      if (!/(team will call|team calls|callback|कॉल करेगी|कॉल करेगा|fix the meeting|meeting time)/i.test(text)) {
        add(warnings, 'consultative_close', 'This is a consultative sale prompt but it has no team-callback/meeting close. Add a close that asks for a time window and says the team will call to fix the meeting.');
      }
    }
    const nums = [...text.matchAll(/\bStep\s+(\d+)\b/gi)].map(m => Number(m[1]));
    const uniq = [...new Set(nums)].sort((a, b) => a - b);
    if (uniq.length >= 3) {
      const max = uniq[uniq.length - 1];
      const gaps = Array.from({ length: max }, (_, i) => i + 1).filter(n => !uniq.includes(n));
      if (gaps.length) add(errors, 'step_numbering', `The steps skip ${gaps.length > 1 ? 'numbers' : 'number'} ${gaps.join(', ')} (found ${uniq.join(', ')}). Number every flow's steps consecutively from 1.`);
    }
  }

  const tokens = text.match(PLACEHOLDER_TOKEN) || [];
  if (tokens.length) add(errors, 'token_in_prompt', `The prompt contains placeholders the platform never fills: ${[...new Set(tokens)].slice(0, 5).join(', ')}. Refer to the call-context labels in words instead.`, tokens[0]);
  const singles = (text.match(SINGLE_BRACE_TOKEN) || []).filter(t => !/^\{\s*\}$/.test(t));
  if (singles.length) add(errors, 'single_brace_token', `The prompt contains {single-brace} placeholders that are never filled: ${[...new Set(singles)].slice(0, 5).join(', ')}.`, singles[0]);

  if (PASTE_DEBRIS.test(text)) add(errors, 'paste_debris', 'The prompt contains HTML tags or broken markdown from copy-paste.', (text.match(PASTE_DEBRIS) || [''])[0]);

  const toFill = text.match(TO_FILL) || [];
  if (toFill.length) add(warnings, 'to_fill', `${toFill.length} fact${toFill.length > 1 ? 's are' : ' is'} still marked [TO FILL]. The agent must not call customers until these are filled.`, toFill[0]);

  const risky = riskyClaims(text);
  if (risky.length) add(warnings, 'risky_claim', 'The prompt contains a guarantee, "no side effects", fairness or "100%" style claim.', risky[0]);

  const allQuoted = extractQuotedLines(text);
  const indic = isIndicLanguage(language);
  const quoted = indic ? allQuoted.filter(hasIndicChars) : allQuoted;
  const digitLines = quoted.filter(hasDigits);
  if (digitLines.length) add(errors, 'digits_in_spoken_line', `${digitLines.length} spoken line${digitLines.length > 1 ? 's contain' : ' contains'} digits. Write numbers in words (digits were misread on live calls).`, digitLines[0]);
  if (noPriceQuote) {
    const PRICE_LEAK_RE = /(?:₹|rs\.?|inr|rupees?|रुपये|हज़ार|हजार|लाख|करोड़)\s*(?:[0-9०-९]|एक|दो|तीन|चार|पांच|पाँच|दस|बीस|तीस|पचास|सत्तर|अस्सी|नब्बे)|(?:[0-9०-९]+|एक|दो|तीन|चार|पांच|पाँच|दस|बीस|तीस|पचास|साठ|सत्तर|अस्सी|नब्बे)\s*(?:हज़ार|हजार|लाख|करोड़|rupees?|rs\.?)/i;
    const DEFERRAL_RE = /(team|advisor|confirm|टीम|एडवाइजर|बताएगी|बताएंगे|कन्फर्म|नहीं|not quote|don't quote)/i;
    const leakedPrice = allQuoted.find(q => PRICE_LEAK_RE.test(q) && !DEFERRAL_RE.test(q));
    if (leakedPrice) {
      add(errors, 'unapproved_price_in_script', 'Pricing mode is set to "None — Team will confirm", so spoken lines must not quote rupee amounts.', leakedPrice);
    }
  }
  const maxSpokenWords = isConsultativePrompt(text) ? SPOKEN_LINE_MAX_WORDS_CONSULTATIVE : SPOKEN_LINE_MAX_WORDS;
  const longLines = quoted.filter(q => wordCount(q) > maxSpokenWords);
  if (longLines.length) add(warnings, 'long_spoken_line', `${longLines.length} spoken line${longLines.length > 1 ? 's are' : ' is'} over ${maxSpokenWords} words. The agent will say them word for word.`, longLines[0]);
  const doubleQ = quoted.filter(q => questionMarks(q) > 1);
  if (doubleQ.length) add(warnings, 'two_questions_in_line', `${doubleQ.length} spoken line${doubleQ.length > 1 ? 's ask' : ' asks'} two questions.`, doubleQ[0]);
  const eitherOr = quoted.filter(isEitherOr);
  if (eitherOr.length) add(warnings, 'either_or_question', `${eitherOr.length} spoken line${eitherOr.length > 1 ? 's are' : ' is an'} either/or question${eitherOr.length > 1 ? 's' : ''}. Ask one open or yes/no question instead.`, eitherOr[0]);

  if (noBranchPhones) {
    const allowedDigits = new Set((allowedTransferPhones || []).map(p => String(p || '').replace(/\D/g, '').slice(-10)).filter(Boolean));
    const lines = text.split('\n');
    const leakedPhoneLine = lines.find((line) => {
      if (/\b(?:never|do not|don't|banned)\b|नहीं|मत\b/i.test(line) && !/["“]/.test(line)) return false;
      const m = line.match(PHONE_LEAK_RE);
      if (!m) return false;
      const normPhone = m[0].replace(/\D/g, '').slice(-10);
      return !allowedDigits.has(normPhone);
    });
    if (leakedPhoneLine) {
      add(errors, 'leaked_branch_phone', 'Zero Branch Phone Numbers mode is enabled, so dealership/workshop phone numbers must not appear in the prompt.', leakedPhoneLine.trim());
    }
  }

  if (structure === 'new' && !hasBookingTool) {
    const NOT_BOOKED_SAFE_RE = /(?:नोट\s+कर\s+ल(?:ी|ूँगी)|नहीं|never|not\s+(?:booked|confirmed)|do\s+not\s+say|avoid|avoided)/i;
    const phantomLine = allQuoted.find(q => PHANTOM_BOOKING_RE.test(q) && !NOT_BOOKED_SAFE_RE.test(q));
    if (phantomLine) {
      add(errors, 'phantom_booking_claim', 'No booking tool is configured, so spoken lines must say the request is noted for team confirmation rather than claiming booked/confirmed.', phantomLine);
    }
  }

  if (honorificStyle === 'ji_only') {
    const sirLeak = allQuoted.find(q => HONORIFIC_TITLE_RE.test(q) && !/\b(never|avoid|banned)\b|नहीं|मत/i.test(q));
    if (sirLeak) {
      add(warnings, 'honorific_leak', 'Honorific mode is set to "जी only", so spoken lines should avoid "सर / मैम / sir / ma\'am".', sirLeak);
    }
  }

  if (scheduleDepth === 'day_only') {
    const proactiveTime = allQuoted.find(q => PROACTIVE_TIME_ASK_RE.test(q) && !/\b(never|avoid|don't)\b|नहीं|मत/i.test(q));
    if (proactiveTime) {
      add(warnings, 'proactive_time_ask_when_day_only', 'Scheduling depth is "Ask Day Only", so spoken lines should ask for the preferred visit day instead of arrival time.', proactiveTime);
    }
  }

  const closingBody = extractSectionBody(text, 'Ending the Call');
  if (closingBody) {
    const closingQuotes = extractQuotedLines(closingBody);
    const badStarter = closingQuotes.find(q => BANNED_CLOSING_STARTER_RE.test(q));
    if (badStarter) {
      add(warnings, 'banned_closing_opener', 'Closing lines should not start with stock filler openers like "ठीक है / अच्छा / ओके". Start directly with warm acknowledgement.', badStarter);
    }
  }

  if (isIndicLanguage(language)) {
    const unquoted = text.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, '');
    const nonLatin = (unquoted.match(/[ऀ-෿]/g) || []).length;
    const latin = (unquoted.match(/[A-Za-z]/g) || []).length;
    if (nonLatin + latin > 0 && nonLatin / (nonLatin + latin) >= 0.5) add(errors, 'instructions_not_english', 'The instructions are written in the call language. Instructions must be English; only spoken lines are in the call language.');
    const romanised = allQuoted.filter(q => !hasIndicChars(q) && wordCount(q) >= 3 && (q.match(ROMAN_HINDI) || []).length >= 2);
    if (romanised.length) add(warnings, 'romanised_spoken_line', `${romanised.length} spoken line${romanised.length > 1 ? 's are' : ' is'} in Latin letters. Write ${language} lines in native script (romanised lines are spoken badly).`, romanised[0]);
  } else if (String(language || '').toLowerCase().includes('english')) {
    const indicExtra = (additionalLanguages || []).some(l => /hindi|hinglish|marathi|gujarati|bengali|tamil|telugu|kannada|malayalam|punjabi/i.test(String(l)));
    if (!indicExtra && /[ऀ-෿]/.test(text)) add(warnings, 'indic_script_in_english_prompt', 'This English agent\'s prompt contains Indian-script text. It leaked into speech on live calls; use English spellings.', (text.match(/[^\n]{0,30}[ऀ-෿]+[^\n]{0,30}/) || [''])[0]);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: { chars: text.length, spokenLines: quoted.length, headings: getHeadings(text).length, toFill: toFill.length }
  };
}

function checkGreeting(greeting, { language = 'Hindi', allowedVariables = [], direction = 'outbound', consultative = false, openingMode = 'auto_recommended' } = {}) {
  const errors = [];
  const warnings = [];
  const text = String(greeting || '').trim();
  const add = (list, code, message, sample) => list.push(sample ? { code, message, sample: String(sample).slice(0, 160) } : { code, message });

  if (!text) {
    add(errors, 'empty_greeting', 'The greeting is empty.');
    return { ok: false, errors, warnings };
  }
  if (text.length > 5000) add(errors, 'greeting_too_long', 'The greeting is over 5,000 characters.');

  const isCustomOpener = openingMode === 'custom_opener';
  const allowed = new Set(['customer_name', ...allowedVariables.map(v => String(v).trim().toLowerCase())]);
  const vars = [...text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(m => m[1]);
  const unknown = vars.filter(v => !allowed.has(v.toLowerCase()));
  if (unknown.length) add(isCustomOpener ? warnings : errors, 'unknown_greeting_variable', `The greeting uses ${unknown.map(v => `{{${v}}}`).join(', ')}, which is not a column in the customer sheet.`);
  if (/(?<![{$])\{\s*[A-Za-z_][A-Za-z0-9_ ]{0,40}\s*\}(?!\})/.test(text.replace(/\{\{[^{}]*\}\}/g, ''))) add(isCustomOpener ? warnings : errors, 'single_brace_token', 'The greeting contains a {single-brace} placeholder that is never filled.');

  const nameAsObject = /(speaking\s+(?:with|to)|am\s+i\s+speaking|talking\s+(?:with|to)|is\s+this|with|to)\s*\{\{\s*customer_name\s*\}\}|\{\{\s*customer_name\s*\}\}\s*(?:जी\s*)?(?:से|को|ला|ना|শী|কে|সাথে|সঙ্গে|ને|સાથે|ಅವರ|அவர்கள்)(?=[\s?।,]|$)|\{\{\s*customer_name\s*\}\}\s*[?？]/i;
  if (nameAsObject.test(text)) add(isCustomOpener ? warnings : errors, 'greeting_breaks_without_name', 'When the customer name is missing the platform removes {{customer_name}}, and this greeting becomes broken.');

  if (hasDigits(text.replace(/\{\{[^{}]*\}\}/g, ''))) add(isCustomOpener ? warnings : errors, 'digits_in_greeting', 'The greeting contains digits. Write numbers in words.');

  if (isIndicLanguage(language)) {
    const spoken = text.replace(/\{\{[^{}]*\}\}/g, '');
    if (scriptShare(spoken, /[A-Za-z]/g) > 0.5) add(isCustomOpener ? warnings : errors, 'romanised_greeting', `The greeting is written in Latin letters. Write it in ${language} native script.`);
  }

  const words = wordCount(text.replace(/\{\{[^{}]*\}\}/g, 'X'));
  if (words > GREETING_MAX_WORDS) add(warnings, 'greeting_long', `The greeting is ${words} words. Keep it under ${GREETING_MAX_WORDS}.`);
  if (!/[?？]\s*["”]?\s*$/.test(text)) add(warnings, 'greeting_no_question', 'The greeting does not end with a question, so the customer does not know it is their turn.');
  if (questionMarks(text) > 1) add(warnings, 'greeting_two_questions', 'The greeting asks more than one question.');
  if (consultative && direction !== 'inbound' && openingMode === 'auto_recommended') {
    if (!/(minute|मिनट|permission|अनुमति|बात\s+हो\s+सकती)/i.test(text)) add(warnings, 'consultative_greeting', 'This is a consultative sale greeting but it has no soft permission line.');
    if (/(सर्विस|इंश्योरेंस|कॉलिंग|सॉफ्टवेयर|प्रोडक्ट|डेमो|सीआरएम|CRM|service|insurance|calling|software|product|demo)/i.test(text)) {
      add(warnings, 'consultative_greeting_pitch', 'The consultative greeting mentions the product or service. Keep it to name + company + permission.');
    }
  } else if (openingMode !== 'custom_opener' && /(दो\s+मिनट|अभी\s+बात\s+(?:हो\s+सकती|कर\s+सकते)|good\s+time|bad\s+time|a\s+minute\s+to\s+talk|free\s+to\s+talk|एक\s+मिनट\s+बात)/i.test(text)) {
    add(warnings, 'greeting_permission_gate', 'The greeting asks for permission to talk. State the reason and ask one relevant question instead.');
  }
  if (direction === 'inbound' && /\{\{\s*customer_name\s*\}\}/i.test(text)) add(warnings, 'greeting_name_inbound', 'Leave {{customer_name}} out of an inbound greeting.');
  if (isNameCheckGreeting(text)) add(warnings, 'greeting_name_check_only', 'The greeting only checks the customer\'s name. Include who is calling and why.');

  return { ok: errors.length === 0, errors, warnings };
}

function checkEngagement({ systemInstruction = '', firstMessage = '', direction = 'outbound', consultative = false } = {}) {
  const warnings = [];
  if (String(direction || '').toLowerCase() === 'inbound') return warnings;
  const text = String(systemInstruction || '');
  const greeting = String(firstMessage || '');
  const add = (code, message, sample) => warnings.push(sample ? { code, message, sample: String(sample).slice(0, 160) } : { code, message });

  const specific = /(order|product|vehicle|service|due|delivery|booking|renewal|policy|amount|date|status|parcel|shipment|ऑर्डर|गाड़ी|सर्विस|डिलीवरी|बुकिंग|रिन्यूअल|पॉलिसी|तारीख|स्थिति|पार्सल)/i;
  if (!specific.test(`${greeting}\n${text}`)) {
    add('engagement_no_context', 'The script has no specific customer detail (order, vehicle, service, date or status).');
  }

  const value = /(warranty|delivery|pickup|drop|branch|AMC|guarantee|benefit|value|usage|support|वारंटी|डिलीवरी|पिकअप|ब्रांच|गारंटी|फायदा|सहायता)/i;
  if (!value.test(text)) {
    add('engagement_no_value', consultative
      ? 'The script has no concrete benefits. Explain the relevant ones together in the first explanation turn.'
      : 'The script has no concrete value step. Add 2–3 benefits the agent can give across the call.');
  }

  if (consultative) {
    const interestAsks = extractQuotedLines(text).filter(q => questionIntent(q) === 'interest');
    if (interestAsks.length >= 2) {
      add('repeated_interest_ask', 'The script asks about interest more than once in different words.', interestAsks[1]);
    }
  }

  const branches = (text.match(/\b(?:if|when)\b|अगर|जब/gi) || []).length;
  if (branches < 3) {
    add('engagement_no_branches', 'The script has fewer than three "if/when" branches.');
  }

  const quoted = extractQuotedLines(text);
  const max = consultative ? SPOKEN_LINE_MAX_WORDS_CONSULTATIVE : 45;
  const long = quoted.filter(q => wordCount(q) > max);
  if (long.length) {
    add('engagement_monologue', `${long.length} spoken line${long.length > 1 ? 's are' : ' is'} over ${max} words.`, long[0]);
  }
  return warnings;
}

function checkAgentText({
  systemInstruction,
  firstMessage,
  language,
  structure = 'new',
  allowedVariables = [],
  direction = 'outbound',
  additionalLanguages = [],
  consultative = false,
  ragMode = false,
  noPriceQuote = false,
  noBranchPhones = false,
  allowedTransferPhones = [],
  honorificStyle = '',
  scheduleDepth = '',
  hasBookingTool = false,
  openingMode = 'auto_recommended'
}) {
  const p = checkPrompt(systemInstruction, {
    language,
    structure,
    additionalLanguages,
    ragMode,
    noPriceQuote,
    noBranchPhones,
    allowedTransferPhones,
    honorificStyle,
    scheduleDepth,
    hasBookingTool
  });
  const g = checkGreeting(firstMessage, {
    language,
    allowedVariables,
    direction,
    consultative: consultative || isConsultativePrompt(systemInstruction),
    openingMode
  });
  const e = checkEngagement({ systemInstruction, firstMessage, direction, consultative: consultative || isConsultativePrompt(systemInstruction) });
  return {
    ok: p.ok && g.ok,
    errors: [...p.errors, ...g.errors],
    warnings: [...p.warnings, ...g.warnings, ...e],
    stats: p.stats
  };
}

function detectStructure(prompt) {
  return missingHeadings(prompt).length <= 2 ? 'new' : 'legacy';
}

function formatIssues(issues, max = 8) {
  return issues.slice(0, max).map(i => `- [${i.code}] ${i.message}${i.sample ? ` (e.g. "${i.sample}")` : ''}`).join('\n');
}

module.exports = {
  REQUIRED_HEADINGS,
  PROMPT_TARGET_CHARS,
  PROMPT_HARD_LIMIT,
  PROMPT_FIELD_LIMIT,
  RAG_PROMPT_TARGET_CHARS,
  RAG_PROMPT_SOFT_LIMIT,
  RAG_PROMPT_SOFT_CONSULTATIVE,
  RAG_PROMPT_HARD_LIMIT,
  GREETING_MAX_WORDS,
  SPOKEN_LINE_MAX_WORDS,
  SPOKEN_LINE_MAX_WORDS_CONSULTATIVE,
  isConsultativePrompt,
  isIndicLanguage,
  isNameCheckGreeting,
  normalizeSpokenBrand,
  getHeadings,
  missingHeadings,
  extractQuotedLines,
  scriptSafetyFlags,
  checkPrompt,
  checkGreeting,
  checkEngagement,
  checkAgentText,
  detectStructure,
  formatIssues,
  PHONE_LEAK_RE,
  PHANTOM_BOOKING_RE,
  HONORIFIC_TITLE_RE,
  BANNED_CLOSING_STARTER_RE
};
