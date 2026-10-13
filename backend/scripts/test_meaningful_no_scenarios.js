const { parseISTDate } = require('../src/utils/dateHelper');
const { adjustToCallingWindow } = require('../src/utils/callingWindow');

// Replicate the exact helper from workflowEngine.service.js
function extractCallbackDateTime(contact, callHistory) {
  const sources = [
    contact?.additional_context,
    callHistory?.extracted_entities,
    contact
  ];

  const preferredKeys = [
    'callback_date',
    'callback_date_&_time',
    'callback_date_time',
    'callback_datetime',
    'callback_time',
    'callback date time',
    'Callback Date Time',
    'callback date',
    'Callback Date',
    'callback'
  ];

  const isValidValue = (v) => {
    if (v === undefined || v === null || v === '') return false;
    if (typeof v === 'string') {
      const lower = v.trim().toLowerCase();
      if (['not specified', 'time_not_specified', 'day_not_specified', 'none', 'null', 'n/a', 'undefined'].includes(lower)) {
        return false;
      }
    }
    return true;
  };

  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const key of preferredKeys) {
      if (isValidValue(src[key])) {
        return src[key];
      }
    }
  }

  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const [k, v] of Object.entries(src)) {
      if (/callback/i.test(k) && isValidValue(v)) {
        return v;
      }
    }
  }

  return null;
}

function getIntervalInSeconds(value, type = 'MINUTES') {
  const numValue = Number(value) || 0;
  switch (String(type).toUpperCase()) {
    case 'SEC':
    case 'SECOND':
    case 'SECONDS':
      return numValue;
    case 'MIN':
    case 'MINUTE':
    case 'MINUTES':
      return numValue * 60;
    case 'HOUR':
    case 'HOURS':
      return numValue * 3600;
    case 'DAY':
    case 'DAYS':
    default:
      return numValue * 86400;
  }
}

function simulateMeaningfulNoEvaluation(contact, callHistory, retryConfig) {
  const retryConditions = retryConfig.retry_conditions || [];
  const isMeaningfulFalse = callHistory.meaningful_conversation === false ||
    callHistory.extracted_entities?.meaningful_conversation === false ||
    callHistory.extracted_entities?.meaningful_conversation === 'false' ||
    contact.additional_context?.meaningful_conversation === false ||
    contact.additional_context?.meaningful_conversation === 'false';

  let needsRetry = false;
  let isMeaningfulNo = false;
  let retryReason = null;

  if (retryConditions.includes('MEANINGFUL_NO') && isMeaningfulFalse) {
    needsRetry = true;
    isMeaningfulNo = true;
    retryReason = 'MEANINGFUL_NO';
  }

  if (!needsRetry) {
    return { needsRetry: false };
  }

  const retryDelay = retryConfig.retry_delay || { value: 30, type: 'MINUTES' };
  let nextAttemptAt;
  let scheduleReason = retryReason;

  if (isMeaningfulNo) {
    const rawCallback = extractCallbackDateTime(contact, callHistory);
    const parsedCallback = rawCallback ? parseISTDate(rawCallback) : null;

    if (parsedCallback && !isNaN(parsedCallback.getTime())) {
      // Scenario B: callback captured
      const targetDate = parsedCallback.getTime() <= Date.now() ? new Date() : parsedCallback;
      nextAttemptAt = adjustToCallingWindow(targetDate);
      scheduleReason = 'MEANINGFUL_NO_CALLBACK_CAPTURED';
    } else {
      // Scenario A: callback not captured -> retry_delay
      const delaySeconds = getIntervalInSeconds(retryDelay.value, retryDelay.type);
      nextAttemptAt = adjustToCallingWindow(new Date(Date.now() + delaySeconds * 1000));
      scheduleReason = 'MEANINGFUL_NO';
    }
  }

  return {
    needsRetry: true,
    scheduleReason,
    nextAttemptAt
  };
}

// RUN TESTS
console.log('--- TEST 1: Scenario A (meaningful=false, NO callback date) ---');
const test1 = simulateMeaningfulNoEvaluation(
  { additional_context: {} },
  { status: 'CONNECTED', meaningful_conversation: false, extracted_entities: {} },
  { retry_conditions: ['MEANINGFUL_NO'], retry_delay: { value: 45, type: 'MINUTES' } }
);
console.log('Result:', test1);
if (test1.scheduleReason === 'MEANINGFUL_NO' && test1.nextAttemptAt instanceof Date) {
  console.log('PASS: Scenario A correctly scheduled via retry_delay with reason MEANINGFUL_NO');
} else {
  console.error('FAIL: Scenario A failed', test1);
}

console.log('\n--- TEST 2: Scenario B (meaningful=false, callback date captured in extracted_entities) ---');
const test2 = simulateMeaningfulNoEvaluation(
  { additional_context: {} },
  { 
    status: 'CONNECTED', 
    meaningful_conversation: false, 
    extracted_entities: { 'callback_date_&_time': '2026-09-22 15:30:00' } 
  },
  { retry_conditions: ['MEANINGFUL_NO'], retry_delay: { value: 30, type: 'MINUTES' } }
);
console.log('Result:', test2);
if (test2.scheduleReason === 'MEANINGFUL_NO_CALLBACK_CAPTURED' && test2.nextAttemptAt.toISOString().includes('2026-09-22T10:00:00')) { // 15:30 IST is 10:00 UTC
  console.log('PASS: Scenario B correctly scheduled via callback datetime with reason MEANINGFUL_NO_CALLBACK_CAPTURED');
} else {
  console.error('FAIL: Scenario B failed', test2);
}

console.log('\n--- TEST 3: Scenario B (meaningful=false, callback date in contact.additional_context) ---');
const test3 = simulateMeaningfulNoEvaluation(
  { additional_context: { callback_date: '2026-09-23 11:00:00' } },
  { status: 'CONNECTED', meaningful_conversation: false, extracted_entities: {} },
  { retry_conditions: ['MEANINGFUL_NO'], retry_delay: { value: 30, type: 'MINUTES' } }
);
console.log('Result:', test3);
if (test3.scheduleReason === 'MEANINGFUL_NO_CALLBACK_CAPTURED' && test3.nextAttemptAt.toISOString().includes('2026-09-23T05:30:00')) { // 11:00 IST is 05:30 UTC
  console.log('PASS: Scenario B correctly scheduled via contact context with reason MEANINGFUL_NO_CALLBACK_CAPTURED');
} else {
  console.error('FAIL: Scenario B failed', test3);
}

console.log('\n--- TEST 4: Scenario A fallback when callback is "not specified" ---');
const test4 = simulateMeaningfulNoEvaluation(
  { additional_context: { callback_date: 'not specified' } },
  { status: 'CONNECTED', meaningful_conversation: false, extracted_entities: { callback_date: 'not specified' } },
  { retry_conditions: ['MEANINGFUL_NO'], retry_delay: { value: 30, type: 'MINUTES' } }
);
console.log('Result:', test4);
if (test4.scheduleReason === 'MEANINGFUL_NO' && test4.nextAttemptAt instanceof Date) {
  console.log('PASS: "not specified" correctly falls back to Scenario A (retry_delay)');
} else {
  console.error('FAIL: Test 4 failed', test4);
}

console.log('\n--- ALL TESTS COMPLETED ---');
