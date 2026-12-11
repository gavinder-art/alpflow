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
    calling_numbers: [],
    ai_agent_enabled: true,
    ai_agent_daily_builds: 5,
    ai_agent_daily_edit_sessions: 10,
    ai_agent_session_idle_minutes: 30
  };
  for (const row of rows) {
    if (row.key === 'calling_numbers') {
      map.calling_numbers = parseCallingNumbers(row.value);
    } else if (row.key === 'ai_agent_enabled') {
      map.ai_agent_enabled = row.value !== 'false';
    } else if (row.key === 'ai_agent_daily_builds') {
      map.ai_agent_daily_builds = Number.isFinite(Number(row.value)) ? Math.max(0, Math.trunc(Number(row.value))) : 5;
    } else if (row.key === 'ai_agent_daily_edit_sessions') {
      map.ai_agent_daily_edit_sessions = Number.isFinite(Number(row.value)) ? Math.max(0, Math.trunc(Number(row.value))) : 10;
    } else if (row.key === 'ai_agent_session_idle_minutes') {
      map.ai_agent_session_idle_minutes = Number.isFinite(Number(row.value)) ? Math.max(5, Math.trunc(Number(row.value))) : 30;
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

    if (Object.prototype.hasOwnProperty.call(updates, 'ai_agent_enabled')) {
      const enabledStr = updates.ai_agent_enabled === false || updates.ai_agent_enabled === 'false' ? 'false' : 'true';
      await prisma.systemSetting.upsert({
        where: { key: 'ai_agent_enabled' },
        update: { value: enabledStr },
        create: { key: 'ai_agent_enabled', value: enabledStr }
      });
    }

    const intSettingRules = [
      { key: 'ai_agent_daily_builds', min: 0, max: 100, label: 'Daily AI builds limit' },
      { key: 'ai_agent_daily_edit_sessions', min: 0, max: 100, label: 'Daily AI edit sessions limit' },
      { key: 'ai_agent_session_idle_minutes', min: 5, max: 240, label: 'Session idle timeout (minutes)' }
    ];
    for (const rule of intSettingRules) {
      if (Object.prototype.hasOwnProperty.call(updates, rule.key)) {
        const val = Math.trunc(Number(updates[rule.key]));
        if (!Number.isFinite(val) || val < rule.min || val > rule.max) {
          return Responder.badRequest(res, `${rule.label} must be between ${rule.min} and ${rule.max}.`);
        }
        await prisma.systemSetting.upsert({
          where: { key: rule.key },
          update: { value: String(val) },
          create: { key: rule.key, value: String(val) }
        });
      }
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
