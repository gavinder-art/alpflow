/**
 * Helper to parse Excel dates (whether Date objects, serial numbers, or strings)
 * and format them into yyyy-mm-dd format.
 */
export const formatExcelDate = (val) => {
  if (val === undefined || val === null || val === '') return '';
  if (val instanceof Date) {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0) {
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      }
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }
  const num = Number(val);
  if (!isNaN(num) && num >= 30000 && num <= 60000) {
    const date = new Date((num - 25569) * 86400 * 1000);
    if (!isNaN(date.getTime())) {
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    }
  }
  const str = String(val).trim();
  if (!str) return '';
  const ymdMatch = str.match(/^(\d{4})[\-\/](\d{1,2})[\-\/](\d{1,2})$/);
  if (ymdMatch) return `${ymdMatch[1]}-${ymdMatch[2].padStart(2, '0')}-${ymdMatch[3].padStart(2, '0')}`;
  const dmyMatch = str.match(/^(\d{1,2})[\-\/](\d{1,2})[\-\/](\d{4})$/);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  return str;
};

const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i;
const ISO_DATETIME_NO_TZ_REGEX = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/;
const ALREADY_FORMATTED_IST_REGEX = /^(\d{2}\/\d{2}\/\d{4}),\s*(\d{2}:\d{2})\s*(AM|PM)$/i;
const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Formats a date/ISO datetime value into IST "DD/MM/YYYY, hh:mm AM/PM" (e.g. "18/11/2026, 03:00 PM").
 */
export const formatISTDateTime = (val) => {
  if (val === undefined || val === null) return '';
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return '';
    return formatDatePartsIST(val);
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
};

const formatDatePartsIST = (dateObj) => {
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
};

/**
 * Formats dynamic extracted entity values for CSV/Excel exports.
 * Converts ISO timestamps and callback date/time fields to IST "DD/MM/YYYY, hh:mm AM/PM",
 * leaving non-date values untouched.
 */
export const formatExportEntityValue = (key, val) => {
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

    // Avoid DD/MM/YYYY day-month swap by native Date parser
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
};
