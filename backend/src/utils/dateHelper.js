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

module.exports = {
  parseISTDate,
  setISTTime
};
