// Lightweight classification for spoken-question validation.
const norm = (text) => String(text || '').normalize('NFC').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();

function questionClause(text) {
  const s = norm(text);
  const at = Math.max(s.lastIndexOf('?'), s.lastIndexOf('？'));
  if (at < 0) return '';
  const sentence = s.slice(0, at + 1).split(/(?<=[.!?।？])\s+|(?<=[।])|\s*;\s*/).at(-1);
  return sentence.split(/[,،]\s*(?=(?:क्या\s+(?:आप|यह|ये|इस)|(?:are|do|would|could|can) you\b|which\b|what\b))/i).at(-1);
}

function isEitherOrQuestion(text) {
  return (String(text || '').match(/[^?？]+[?？]/g) || []).some(part => /(?:\sया\s|\sअथवा\s|\sor\s|\sकिंवा\s|\sনাকি\s|\sঅথবা\s|\sકે\s.*\sકે\s|\sઅથવા\s)/i.test(questionClause(part)));
}

const TIMELINE = /(?:(?:कितने समय में|कब तक|कब|कितने दिनों में).{0,32}(?:लेन[ेा]|खरीद)|\btimeline\b|how soon.{0,35}(?:buy|purchase)|when (?:do|would) you (?:plan|want) to (?:buy|take|get)|when (?:are|were) you (?:planning|looking) to (?:buy|take|get)|\btime ?frame\b)/i;
const TRY_BRIDGE = /(?:चलाकर देखना|चलाकर देख|टेस्ट ड्राइव.*चाह|टेस्ट ड्राइव.*लेना|test drive.*(?:like|want)|try (?:the|it|a )?(?:demo|vehicle)|demo.*(?:like|want)|डेमो.*चाह)/i;
const BUY_INTEREST = /(?:काम (?:का|की) लगत|काम आएग|लेने की सोच रहे|लेना चाहेंगे|लेना चाहते|रुचि|दिलचस्पी|\binterested\b|think of (?:buying|taking)|would you like to buy)/i;
const DAY = /(?:किस दिन|कौन सा दिन|which day|what day|कब आना|कब आएँगे|कब आ पाएँगे|किस तारीख)/i;
const TIME = /(?:कितने बजे|किस समय|कितने बजे तक|what time|which time|कब कॉल)/i;
const CALLBACK = /(?:कॉल करूँ|callback|call back|कब कॉल|किस समय कॉल|फिर कॉल)/i;
const PRICE = /(?:कीमत|प्राइस|price|cost|rate|कितना पैसा)/i;
const MODEL = /(?:कौन सी (?:कार|गाड़ी)|which (?:car|model))/i;

function questionIntent(text) {
  const q = questionClause(text);
  if (!q) return null;
  if (TIMELINE.test(q)) return 'timeline';
  if (CALLBACK.test(q)) return 'callback';
  if (DAY.test(q)) return 'day';
  if (TIME.test(q)) return 'time';
  if (PRICE.test(q)) return 'price';
  if (MODEL.test(q)) return 'model';
  if (TRY_BRIDGE.test(q)) return 'try_bridge';
  if (BUY_INTEREST.test(q)) return 'interest';
  return null;
}

module.exports = {
  questionClause,
  isEitherOrQuestion,
  questionIntent
};
