/**
 * Utility functions for Indian Standard Time (IST, UTC+5:30) date parsing and calculations.
 * Ensures relative dates ("1 hour"), string dates ("2026-09-09 13:46:00"), and time strings ("13:46")
 * are correctly parsed as IST regardless of server timezone.
 */

/**
 * Parses any date, datetime, time-only, or relative duration string into a JS Date in IST.
 * @param {string|Date} val - Raw date string or Date object
 * @returns {Date|null} Parsed Date object or null
 */
function parseISTDate(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;

  const str = String(val).trim();
  if (!str || str.toLowerCase().includes('not specified') || str.toLowerCase().includes('time_not_specified') || str.toLowerCase().includes('day_not_specified')) {
    return null;
  }

  // 1. Relative duration check (e.g. "in 1 hour", "1 hour", "after 30 mins", "2 hours", "1 hr", "in 15 minutes")
  const relHourMatch = str.match(/(?:in|after)?\s*(\d+(?:\.\d+)?)\s*(?:hour|hours|hr|hrs)\b/i);
  if (relHourMatch) {
    const hours = parseFloat(relHourMatch[1]);
    if (!isNaN(hours)) {
      return new Date(Date.now() + hours * 3600 * 1000);
    }
  }

  const relMinMatch = str.match(/(?:in|after)?\s*(\d+)\s*(?:min|mins|minute|minutes)\b/i);
  if (relMinMatch) {
    const mins = parseInt(relMinMatch[1], 10);
    if (!isNaN(mins)) {
      return new Date(Date.now() + mins * 60 * 1000);
    }
  }

  // 2. Explicit timezone check (e.g. "2026-09-09T13:46:00+05:30" or "2026-09-09T08:16:00Z")
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(str)) {
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }

  // 3. Check YYYY-MM-DD or YYYY/MM/DD with optional time
  const ymdMatch = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (ymdMatch) {
    const [, year, month, day, hrs, mins, secs] = ymdMatch;
    const h = hrs ? hrs.padStart(2, '0') : '00';
    const m = mins ? mins.padStart(2, '0') : '00';
    const s = secs ? secs.padStart(2, '0') : '00';
    const isoString = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${h}:${m}:${s}+05:30`;
    const d = new Date(isoString);
    return isNaN(d.getTime()) ? null : d;
  }

  // 4. Check DD/MM/YYYY or DD-MM-YYYY with optional time
  const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (dmyMatch) {
    const [, day, month, year, hrs, mins, secs] = dmyMatch;
    const h = hrs ? hrs.padStart(2, '0') : '00';
    const m = mins ? mins.padStart(2, '0') : '00';
    const s = secs ? secs.padStart(2, '0') : '00';
    const isoString = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${h}:${m}:${s}+05:30`;
    const d = new Date(isoString);
    return isNaN(d.getTime()) ? null : d;
  }

  // 5. Time only check (e.g. "13:46", "1:46 PM", "05:30 PM", "5 PM")
  const timeOnlyMatch = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (timeOnlyMatch) {
    let [, hrs, mins, secs, ampm] = timeOnlyMatch;
    let h = parseInt(hrs, 10);
    const m = parseInt(mins, 10);
    if (ampm) {
      ampm = ampm.toUpperCase();
      if (ampm === 'PM' && h < 12) h += 12;
      if (ampm === 'AM' && h === 12) h = 0;
    }
    
    // Get current date in IST
    const nowISTStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
    const nowIST = new Date(nowISTStr);
    const year = nowIST.getFullYear();
    const month = String(nowIST.getMonth() + 1).padStart(2, '0');
    const day = String(nowIST.getDate()).padStart(2, '0');

    const isoString = `${year}-${month}-${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+05:30`;
    let d = new Date(isoString);
    if (isNaN(d.getTime())) return null;

    // If time has already passed today in IST, assume tomorrow at that time
    if (d.getTime() < Date.now()) {
      d = new Date(d.getTime() + 24 * 3600 * 1000);
    }
    return d;
  }

  // Fallback to standard Date parsing
  const fallbackDate = new Date(str);
  return isNaN(fallbackDate.getTime()) ? null : fallbackDate;
}

/**
 * Sets execution hours and minutes on a Date object specifically in IST timezone.
 * @param {Date} dateObj - Source Date object
 * @param {number} targetHours - Hours in IST (0-23)
 * @param {number} targetMins - Minutes in IST (0-59)
 * @returns {Date} Updated Date object
 */
function setISTTime(dateObj, targetHours, targetMins) {
  if (!dateObj || isNaN(dateObj.getTime())) return dateObj;

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const ymd = formatter.format(dateObj); // YYYY-MM-DD in IST

  const hStr = String(targetHours).padStart(2, '0');
  const mStr = String(targetMins).padStart(2, '0');

  const istIsoStr = `${ymd}T${hStr}:${mStr}:00+05:30`;
  const newDate = new Date(istIsoStr);
  return isNaN(newDate.getTime()) ? dateObj : newDate;
}

const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i;
const ISO_DATETIME_NO_TZ_REGEX = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/;
const ALREADY_FORMATTED_IST_REGEX = /^(\d{2}\/\d{2}\/\d{4}),\s*(\d{2}:\d{2})\s*(AM|PM)$/i;
const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function formatDatePartsIST(dateObj) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).formatToParts(dateObj);

  const get = (type) => parts.find(p => p.type === type)?.value || '';
  return `${get('day')}/${get('month')}/${get('year')}, ${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()}`;
}

function formatISTDateTime(val) {
  if (val === undefined || val === null) return '';
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? '' : formatDatePartsIST(val);
  }

  const str = String(val).trim();
  if (!str) return '';

  const alreadyMatch = str.match(ALREADY_FORMATTED_IST_REGEX);
  if (alreadyMatch) {
    return `${alreadyMatch[1]}, ${alreadyMatch[2]} ${alreadyMatch[3].toUpperCase()}`;
  }

  let normalized = str;
  if (ISO_DATETIME_NO_TZ_REGEX.test(normalized)) {
    normalized = normalized.replace(' ', 'T') + '+05:30';
  }

  const d = new Date(normalized);
  if (isNaN(d.getTime())) return str;

  return formatDatePartsIST(d);
}

function formatExportEntityValue(key, val) {
  if (val === undefined || val === null) return '';
  if (typeof val === 'object') return JSON.stringify(val);

  const raw = String(val);
  const str = raw.trim();
  if (!str) return '';

  if (ISO_DATETIME_REGEX.test(str)) {
    return formatISTDateTime(str);
  }

  const normKey = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const isCallbackDateKey = normKey.includes('callback') && (normKey.includes('date') || normKey.includes('time'));

  if (isCallbackDateKey) {
    const lower = str.toLowerCase();
    if (
      /^\d+$/.test(str) ||
      lower.includes('not specified') ||
      lower.includes('time_not_specified') ||
      lower === 'none' ||
      lower === 'n/a' ||
      lower === 'no' ||
      lower === 'false' ||
      lower === 'true'
    ) {
      return raw;
    }

    const alreadyMatch = str.match(ALREADY_FORMATTED_IST_REGEX);
    if (alreadyMatch) {
      return `${alreadyMatch[1]}, ${alreadyMatch[2]} ${alreadyMatch[3].toUpperCase()}`;
    }

    const dateOnlyMatch = str.match(ISO_DATE_ONLY_REGEX);
    if (dateOnlyMatch) {
      return `${dateOnlyMatch[3]}/${dateOnlyMatch[2]}/${dateOnlyMatch[1]}`;
    }

    const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[,\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i);
    if (dmyMatch) {
      const [, dd, mm, yyyy, hh, min, sec, ampm] = dmyMatch;
      if (hh !== undefined && min !== undefined) {
        let h = parseInt(hh, 10);
        if (ampm) {
          const ap = ampm.toUpperCase();
          if (ap === 'PM' && h < 12) h += 12;
          if (ap === 'AM' && h === 12) h = 0;
        }
        const iso = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h).padStart(2, '0')}:${min}:${(sec || '00').padStart(2, '0')}+05:30`;
        return formatISTDateTime(iso);
      }
      return `${dd.padStart(2, '0')}/${mm.padStart(2, '0')}/${yyyy}`;
    }

    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return formatDatePartsIST(parsed);
    }
  }

  return raw;
}

module.exports = {
  parseISTDate,
  setISTTime,
  formatISTDateTime,
  formatExportEntityValue
};
