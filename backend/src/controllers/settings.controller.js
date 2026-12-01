const prisma = require('../config/prisma');
const Responder = require('../utils/responder');

function normalizeIndianPhone(raw) {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  let digits = cleaned;
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^\d{10}$/.test(digits)) {
    return null;
  }
  return `+91${digits}`;
}

function parseCallingNumbers(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function loadSettingsMap() {
  const rows = await prisma.systemSetting.findMany();
  const map = {
    default_calling_number: '',
    calling_numbers: []
  };
  for (const row of rows) {
    if (row.key === 'calling_numbers') {
      map.calling_numbers = parseCallingNumbers(row.value);
    } else {
      map[row.key] = row.value || '';
    }
  }
  return map;
}

/**
 * GET /api/admin/settings - Fetch global system settings (SUPERADMIN only)
 */
const getSettings = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'SuperAdmin privileges are required.');
    }
    const settings = await loadSettingsMap();
    return Responder.success(res, settings);
  } catch (error) {
    console.error('[Settings Controller] Error fetching settings:', error.message);
    return Responder.error(res, 'Failed to fetch admin settings.');
  }
};

/**
 * PUT /api/admin/settings - Update global system settings (SUPERADMIN only)
 */
const updateSettings = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'SuperAdmin privileges are required.');
    }

    const updates = req.body || {};

    if (Object.prototype.hasOwnProperty.call(updates, 'default_calling_number')) {
      const rawVal = updates.default_calling_number;
      const trimmed = rawVal !== null && rawVal !== undefined ? String(rawVal).trim() : '';
      let cleanVal = '';

      if (trimmed) {
        const normalized = normalizeIndianPhone(trimmed);
        if (!normalized) {
          return Responder.badRequest(res, 'Enter a valid 10-digit phone number.');
        }
        cleanVal = normalized;
      }

      await prisma.systemSetting.upsert({
        where: { key: 'default_calling_number' },
        update: { value: cleanVal || null },
        create: { key: 'default_calling_number', value: cleanVal || null }
      });
    }

    if (Object.prototype.hasOwnProperty.call(updates, 'calling_numbers')) {
      const list = Array.isArray(updates.calling_numbers) ? updates.calling_numbers : [];
      const sanitized = [];
      const seen = new Set();

      for (const item of list) {
        const rawNum = String(item?.number || '').trim();
        const label = String(item?.label || '').trim();
        if (!rawNum) continue;
        const normalized = normalizeIndianPhone(rawNum);
        if (!normalized) {
          return Responder.badRequest(res, `Enter a valid 10-digit phone number (invalid: ${rawNum}).`);
        }
        if (seen.has(normalized)) continue;
        seen.add(normalized);
        sanitized.push({ number: normalized, label });
      }

      // Prevent deleting the active default_calling_number if it currently exists in the saved list
      const [currentDefault, existingListRow] = await Promise.all([
        prisma.systemSetting.findUnique({ where: { key: 'default_calling_number' } }),
        prisma.systemSetting.findUnique({ where: { key: 'calling_numbers' } })
      ]);
      const previousList = parseCallingNumbers(existingListRow?.value);
      const wasDefaultInList =
        currentDefault?.value && previousList.some((item) => item.number === currentDefault.value);

      if (wasDefaultInList && !seen.has(currentDefault.value)) {
        return Responder.badRequest(
          res,
          'Cannot delete the active default calling number. Please set another number as default first.'
        );
      }

      await prisma.systemSetting.upsert({
        where: { key: 'calling_numbers' },
        update: { value: JSON.stringify(sanitized) },
        create: { key: 'calling_numbers', value: JSON.stringify(sanitized) }
      });
    }

    const settings = await loadSettingsMap();
    return Responder.success(res, settings);
  } catch (error) {
    console.error('[Settings Controller] Error updating settings:', error.message);
    return Responder.error(res, 'Failed to update admin settings.');
  }
};

module.exports = {
  getSettings,
  updateSettings
};
