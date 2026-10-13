/**
 * Global Calling Window Utility
 * Enforces calling window of 09:00 AM to 07:30 PM Indian Standard Time (IST, UTC+5:30).
 * 
 * Rules:
 * - Calling window: 09:00:00 AM IST to 07:30:00 PM IST daily.
 * - Any call scheduled or initiated after 07:30 PM IST is deferred to 09:00:00 AM IST the next day.
 * - Any call scheduled or initiated before 09:00 AM IST is deferred to 09:00:00 AM IST the same day.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // +05:30 in milliseconds (19,800,000 ms)

const WINDOW_START_HOUR = 9;
const WINDOW_START_MINUTE = 0;
const WINDOW_START_SECONDS = (WINDOW_START_HOUR * 3600) + (WINDOW_START_MINUTE * 60); // 32,400s (09:00 AM)

const WINDOW_END_HOUR = 19;
const WINDOW_END_MINUTE = 30;
const WINDOW_END_SECONDS = (WINDOW_END_HOUR * 3600) + (WINDOW_END_MINUTE * 60); // 70,200s (07:30 PM)

/**
 * Safely converts any Date, string, or timestamp into a valid Date object.
 * @param {Date|string|number} val 
 * @returns {Date}
 */
function toDate(val) {
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? new Date() : val;
  }
  if (!val) return new Date();
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date() : d;
}

/**
 * Extracts calendar and time components in Indian Standard Time (IST).
 * @param {Date|string|number} date 
 * @returns {{ year: number, month: number, day: number, hour: number, minute: number, second: number, timeOfDaySeconds: number }}
 */
function getISTDateComponents(date = new Date()) {
  const d = toDate(date);
  const istTimeMs = d.getTime() + IST_OFFSET_MS;
  const istDate = new Date(istTimeMs);

  const year = istDate.getUTCFullYear();
  const month = istDate.getUTCMonth() + 1; // 1-12
  const day = istDate.getUTCDate();
  const hour = istDate.getUTCHours();
  const minute = istDate.getUTCMinutes();
  const second = istDate.getUTCSeconds();
  const timeOfDaySeconds = (hour * 3600) + (minute * 60) + second;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    timeOfDaySeconds
  };
}

/**
 * Checks whether a given timestamp falls within the active calling window (09:00:00 AM to 07:30:00 PM IST).
 * @param {Date|string|number} date 
 * @returns {boolean}
 */
function isWithinCallingWindow(date = new Date()) {
  const comp = getISTDateComponents(date);
  return comp.timeOfDaySeconds >= WINDOW_START_SECONDS && comp.timeOfDaySeconds <= WINDOW_END_SECONDS;
}

/**
 * Adjusts a target execution date so that it strictly adheres to the calling window.
 * - If within window (09:00 AM - 07:30 PM IST): returns targetDate unchanged.
 * - If before 09:00 AM IST: shifts to 09:00:00 AM IST on the SAME day.
 * - If after 07:30 PM IST: shifts to 09:00:00 AM IST on the NEXT day.
 * 
 * @param {Date|string|number} targetDate 
 * @returns {Date}
 */
function adjustToCallingWindow(targetDate = new Date()) {
  const d = toDate(targetDate);
  const comp = getISTDateComponents(d);

  if (comp.timeOfDaySeconds >= WINDOW_START_SECONDS && comp.timeOfDaySeconds <= WINDOW_END_SECONDS) {
    return new Date(d.getTime());
  }

  if (comp.timeOfDaySeconds < WINDOW_START_SECONDS) {
    // Before 09:00 AM IST -> Today at 09:00:00.000 AM IST
    const todayAt9UtcMs = Date.UTC(comp.year, comp.month - 1, comp.day, WINDOW_START_HOUR, WINDOW_START_MINUTE, 0, 0) - IST_OFFSET_MS;
    return new Date(todayAt9UtcMs);
  }

  // After 07:30 PM IST -> Next day at 09:00:00.000 AM IST
  const nextDayAt9UtcMs = Date.UTC(comp.year, comp.month - 1, comp.day + 1, WINDOW_START_HOUR, WINDOW_START_MINUTE, 0, 0) - IST_OFFSET_MS;
  return new Date(nextDayAt9UtcMs);
}

/**
 * Returns the exact Date for the upcoming calling window start (09:00:00 AM IST).
 * - If evaluated before 09:00 AM IST: returns today at 09:00:00 AM IST.
 * - If evaluated within or after the window: returns tomorrow at 09:00:00 AM IST.
 * 
 * @param {Date|string|number} fromDate 
 * @returns {Date}
 */
function getNextCallingWindowStart(fromDate = new Date()) {
  const d = toDate(fromDate);
  const comp = getISTDateComponents(d);

  if (comp.timeOfDaySeconds < WINDOW_START_SECONDS) {
    const todayAt9UtcMs = Date.UTC(comp.year, comp.month - 1, comp.day, WINDOW_START_HOUR, WINDOW_START_MINUTE, 0, 0) - IST_OFFSET_MS;
    return new Date(todayAt9UtcMs);
  }

  const nextDayAt9UtcMs = Date.UTC(comp.year, comp.month - 1, comp.day + 1, WINDOW_START_HOUR, WINDOW_START_MINUTE, 0, 0) - IST_OFFSET_MS;
  return new Date(nextDayAt9UtcMs);
}

/**
 * Returns human-readable status for monitoring and diagnostics.
 * @param {Date|string|number} date 
 */
function getCallingWindowStatus(date = new Date()) {
  const d = toDate(date);
  const comp = getISTDateComponents(d);
  const withinWindow = isWithinCallingWindow(d);
  const nextStart = getNextCallingWindowStart(d);

  const pad = (n) => String(n).padStart(2, '0');
  const currentTimeIST = `${comp.year}-${pad(comp.month)}-${pad(comp.day)} ${pad(comp.hour)}:${pad(comp.minute)}:${pad(comp.second)} IST`;

  return {
    isWithinCallingWindow: withinWindow,
    currentTimeIST,
    windowStartIST: '09:00:00 AM',
    windowEndIST: '07:30:00 PM',
    nextCallingWindowStart: nextStart.toISOString()
  };
}

module.exports = {
  WINDOW_START_HOUR,
  WINDOW_START_MINUTE,
  WINDOW_END_HOUR,
  WINDOW_END_MINUTE,
  IST_OFFSET_MS,
  getISTDateComponents,
  isWithinCallingWindow,
  adjustToCallingWindow,
  getNextCallingWindowStart,
  getCallingWindowStatus
};
