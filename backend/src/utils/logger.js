const util = require('util');

/**
 * Generates an Indian Standard Time (IST, UTC+5:30) timestamp string:
 * Format: YYYY-MM-DD HH:mm:ss.SSS IST
 */
function getTimestamp() {
  const now = new Date();
  try {
    const istFormatter = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const parts = istFormatter.formatToParts(now);
    const m = {};
    for (const p of parts) m[p.type] = p.value;
    const ms = String(now.getMilliseconds()).padStart(3, '0');
    return `${m.year}-${m.month}-${m.day} ${m.hour}:${m.minute}:${m.second}.${ms} IST`;
  } catch (e) {
    return now.toISOString();
  }
}

/**
 * Patches global console methods so that all existing console.log, console.error,
 * console.warn, and console.info calls across the entire application automatically
 * include structured timestamps and level indicators.
 */
let isPatched = false;
function patchConsole() {
  if (isPatched) return;
  isPatched = true;

  const methods = {
    log: 'INFO',
    info: 'INFO',
    warn: 'WARN',
    error: 'ERROR',
    debug: 'DEBUG'
  };

  for (const [method, level] of Object.entries(methods)) {
    const original = console[method].bind(console);
    console[method] = function (...args) {
      if (args.length === 0) {
        original();
        return;
      }
      const prefix = `[${getTimestamp()}] [${level}]`;
      const formatted = util.format(...args);
      original(`${prefix} ${formatted}`);
    };
  }
}

// Automatically patch console upon import
patchConsole();

const logger = {
  getTimestamp,
  info: (...args) => console.info(...args),
  warn: (...args) => console.warn(...args),
  error: (...args) => console.error(...args),
  debug: (...args) => console.debug(...args)
};

module.exports = logger;
