import { useMemo, useState } from 'react';
import { Building2, ChevronDown, ChevronUp, Clock, MapPin, Mic, Plus, Trash2, Check } from 'lucide-react';
import { AGENT_LANGUAGES } from '../../config/agentBuilderQuestions';
import { DAYS_OF_WEEK } from '../../config/useCaseBlueprints';

const TIME_SLOTS = [
  '08:00 AM', '08:30 AM', '09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM',
  '11:00 AM', '11:30 AM', '12:00 PM', '01:00 PM', '02:00 PM', '03:00 PM',
  '04:00 PM', '05:00 PM', '05:30 PM', '06:00 PM', '06:30 PM', '07:00 PM',
  '07:30 PM', '08:00 PM', '08:30 PM', '09:00 PM'
];

export default function BranchHoursEditor({
  dealerName = '',
  branches = [],
  hours = {},
  voice = {},
  simpleMode = false,
  onChange,
  disabled = false
}) {
  const [showAdvancedVoice, setShowAdvancedVoice] = useState(false);
  const openAll = Boolean(hours.openAllDays);
  const openDays = useMemo(() => (
    openAll ? [...DAYS_OF_WEEK] : (Array.isArray(hours.openDays) && hours.openDays.length ? hours.openDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
  ), [openAll, hours.openDays]);
  const closedDays = DAYS_OF_WEEK.filter((d) => !openDays.includes(d));

  const defaultOpenDays = useMemo(() => (
    openAll ? [...DAYS_OF_WEEK] : (Array.isArray(hours.openDays) && hours.openDays.length ? hours.openDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
  ), [openAll, hours.openDays]);

  const getBranchSchedule = (b = {}) => {
    const bOpenAll = typeof b.openAllDays === 'boolean' ? b.openAllDays : openAll;
    const bOpenDays = bOpenAll
      ? [...DAYS_OF_WEEK]
      : (Array.isArray(b.openDays) && b.openDays.length ? b.openDays : defaultOpenDays);
    const bClosedDays = DAYS_OF_WEEK.filter((d) => !bOpenDays.includes(d));
    return {
      openAllDays: bOpenAll,
      openDays: bOpenDays,
      closedDays: bClosedDays,
      openTime: b.openTime || hours.openTime || '09:30 AM',
      closeTime: b.closeTime || hours.closeTime || '06:30 PM',
      note: b.note ?? hours.note ?? ''
    };
  };

  const updateBranch = (idx, patch) => {
    const next = branches.map((b, i) => (i === idx ? { ...b, ...patch } : b));
    const payload = { branches: next };
    if (idx === 0) {
      const s0 = getBranchSchedule(next[0]);
      payload.hours = {
        ...hours,
        openAllDays: s0.openAllDays,
        openDays: s0.openDays,
        openTime: s0.openTime,
        closeTime: s0.closeTime,
        note: s0.note
      };
    }
    onChange(payload);
  };

  const toggleBranchDay = (idx, day) => {
    if (disabled) return;
    const cur = getBranchSchedule(branches[idx]);
    const exists = cur.openDays.includes(day);
    const nextDays = exists
      ? cur.openDays.filter((d) => d !== day)
      : DAYS_OF_WEEK.filter((d) => d === day || cur.openDays.includes(d));
    if (!nextDays.length) return;
    const closed = DAYS_OF_WEEK.filter((d) => !nextDays.includes(d));
    updateBranch(idx, {
      openAllDays: nextDays.length === 7,
      openDays: nextDays,
      closedDaysOverride: closed.length ? `Closed ${closed.join(', ')}` : 'Open All 7 Days'
    });
  };

  const toggleBranchAllSeven = (idx) => {
    if (disabled) return;
    const cur = getBranchSchedule(branches[idx]);
    if (cur.openAllDays) {
      updateBranch(idx, {
        openAllDays: false,
        openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        closedDaysOverride: 'Closed Sun'
      });
    } else {
      updateBranch(idx, {
        openAllDays: true,
        openDays: [...DAYS_OF_WEEK],
        closedDaysOverride: 'Open All 7 Days'
      });
    }
  };

  const addBranch = () => {
    if (disabled || branches.length >= 6) return;
    const ref = getBranchSchedule(branches[0] || {});
    onChange({
      branches: [
        ...branches,
        {
          name: '',
          address: '',
          city: '',
          openAllDays: ref.openAllDays,
          openDays: [...ref.openDays],
          openTime: ref.openTime,
          closeTime: ref.closeTime,
          note: '',
          closedDaysOverride: ref.closedDays.length ? `Closed ${ref.closedDays.join(', ')}` : 'Open All 7 Days'
        }
      ]
    });
  };

  const removeBranch = (idx) => {
    if (disabled || branches.length <= 1) return;
    onChange({ branches: branches.filter((_, i) => i !== idx) });
  };

  const toggleDay = (day) => {
    if (disabled) return;
    const exists = openDays.includes(day);
    const next = exists
      ? openDays.filter((d) => d !== day)
      : DAYS_OF_WEEK.filter((d) => d === day || openDays.includes(d));
    if (!next.length) return;
    onChange({
      hours: {
        ...hours,
        openAllDays: next.length === 7,
        openDays: next
      }
    });
  };

  const toggleAllSeven = () => {
    if (disabled) return;
    if (openAll) {
      onChange({
        hours: {
          ...hours,
          openAllDays: false,
          openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
        }
      });
    } else {
      onChange({
        hours: {
          ...hours,
          openAllDays: true,
          openDays: [...DAYS_OF_WEEK]
        }
      });
    }
  };

  const updateVoice = (patch) => {
    onChange({ voice: { ...voice, ...patch } });
  };

  const toggleExtraLang = (lang) => {
    if (disabled || lang === (voice.language || 'Hindi')) return;
    const cur = Array.isArray(voice.additional_languages) ? voice.additional_languages : [];
    const next = cur.includes(lang) ? cur.filter((l) => l !== lang) : [...cur, lang];
    updateVoice({ additional_languages: next });
  };

  return (
    <div className="aib-step2-card">
      <div className="aib-section-head">
        <div className="aib-section-badge">
          <MapPin size={15} />
        </div>
        <div>
          <h2 className="aib-section-title">Showroom / Workshop Locations, Open Days &amp; Voice</h2>
          <p className="aib-section-desc">
            Add one or multiple branches &amp; open/closed days — saved in Knowledge Base with zero branch phone numbers exposed in the prompt.
          </p>
        </div>
      </div>

      {/* Multi-Branch Locations */}
      <div className="mb-4">
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
          <span className="aib-field-label mb-0 d-inline-flex align-items-center gap-1">
            <Building2 size={14} /> Showroom / Workshop Locations ({branches.length})
          </span>
          {branches.length < 6 && (
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
              style={{ borderRadius: '9px', fontSize: '0.78rem', fontWeight: 600 }}
              onClick={addBranch}
              disabled={disabled}
            >
              <Plus size={13} /> Add Another Branch
            </button>
          )}
        </div>

        <div className="d-grid gap-3">
          {branches.map((b, idx) => {
            const sched = getBranchSchedule(b);
            return (
              <div key={idx} className="aib-branch-row">
                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                  <div className="d-flex align-items-center gap-2">
                    <span className="badge rounded-pill" style={{ background: '#FFF2EB', color: '#EE5C06', fontWeight: 700, fontSize: '0.74rem', padding: '5px 10px' }}>
                      Branch #{idx + 1}{idx === 0 ? ' · Primary' : ''}
                    </span>
                    <span className="aib-schedule-pill">
                      {sched.openAllDays || sched.closedDays.length === 0
                        ? 'Open all 7 days'
                        : `Closed: ${sched.closedDays.join(', ')}`}
                    </span>
                  </div>
                  {branches.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-danger text-decoration-none d-inline-flex align-items-center gap-1"
                      style={{ fontSize: '0.76rem' }}
                      onClick={() => removeBranch(idx)}
                      disabled={disabled}
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  )}
                </div>
                <div className="row g-2">
                  <div className="col-md-4">
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      style={{ borderRadius: '9px' }}
                      placeholder={idx === 0 ? `${dealerName || 'Main'} Showroom` : 'e.g. Branch 2 Workshop'}
                      value={b.name || ''}
                      onChange={(e) => updateBranch(idx, { name: e.target.value })}
                      disabled={disabled}
                    />
                  </div>
                  <div className="col-md-3">
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      style={{ borderRadius: '9px' }}
                      placeholder="City / Area"
                      value={b.city || ''}
                      onChange={(e) => updateBranch(idx, { city: e.target.value })}
                      disabled={disabled}
                    />
                  </div>
                  <div className="col-md-5">
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      style={{ borderRadius: '9px' }}
                      placeholder="Full address & nearby landmark"
                      value={b.address || ''}
                      onChange={(e) => updateBranch(idx, { address: e.target.value })}
                      disabled={disabled}
                    />
                  </div>
                </div>

                {/* Per-Branch Open Days & Timings */}
                <div className="mt-3 pt-3" style={{ borderTop: '1px solid #eef2f6' }}>
                  <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                    <span className="small fw-semibold text-secondary d-inline-flex align-items-center gap-1 me-1" style={{ fontSize: '0.75rem' }}>
                      <Clock size={13} /> Open Days:
                    </span>
                    {DAYS_OF_WEEK.map((day) => {
                      const active = sched.openDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          disabled={disabled}
                          className={`aib-day-pill${active ? ' is-open' : ''}`}
                          onClick={() => toggleBranchDay(idx, day)}
                        >
                          {day}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      disabled={disabled}
                      className={`aib-option ms-md-1${sched.openAllDays ? ' aib-option-selected' : ''}`}
                      style={{ padding: '5px 11px', fontSize: '0.75rem' }}
                      onClick={() => toggleBranchAllSeven(idx)}
                    >
                      {sched.openAllDays && <Check size={12} />}
                      <span>Open All 7</span>
                    </button>
                  </div>

                  <div className="row g-2 align-items-center mt-1">
                    <div className="col-sm-4 col-md-3">
                      <label className="form-label small text-secondary mb-1" style={{ fontSize: '0.72rem' }}>Opening Time</label>
                      <select
                        className="form-select form-select-sm"
                        style={{ borderRadius: '9px' }}
                        value={sched.openTime}
                        onChange={(e) => updateBranch(idx, { openTime: e.target.value })}
                        disabled={disabled}
                      >
                        {TIME_SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div className="col-sm-4 col-md-3">
                      <label className="form-label small text-secondary mb-1" style={{ fontSize: '0.72rem' }}>Closing Time</label>
                      <select
                        className="form-select form-select-sm"
                        style={{ borderRadius: '9px' }}
                        value={sched.closeTime}
                        onChange={(e) => updateBranch(idx, { closeTime: e.target.value })}
                        disabled={disabled}
                      >
                        {TIME_SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div className="col-sm-4 col-md-6">
                      <label className="form-label small text-secondary mb-1" style={{ fontSize: '0.72rem' }}>Lunch / Holiday Note (optional)</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        style={{ borderRadius: '9px' }}
                        placeholder="e.g. Lunch 1:30–2:00 PM; Sat half day"
                        value={sched.note}
                        onChange={(e) => updateBranch(idx, { note: e.target.value })}
                        disabled={disabled}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact Voice & Handoff Strip */}
      <div>
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <span className="aib-field-label d-inline-flex align-items-center gap-1 mb-0">
            <Mic size={14} /> Voice, Language &amp; Human Handoff
          </span>
          {simpleMode && (
            <button
              type="button"
              className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
              style={{ color: '#EE5C06', fontSize: '0.78rem' }}
              onClick={() => setShowAdvancedVoice(v => !v)}
            >
              <span>{showAdvancedVoice ? 'Hide Extra Voice Controls' : 'Customize Voice, Addressing ("जी" only) & Handoff'}</span>
              {showAdvancedVoice ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
        </div>
        <div className="row g-3">
          <div className="col-md-3 col-sm-6">
            <label className="form-label small text-secondary mb-1">Main Language</label>
            <select
              className="form-select form-select-sm"
              style={{ borderRadius: '9px' }}
              value={voice.language || 'Hindi'}
              onChange={(e) => updateVoice({ language: e.target.value })}
              disabled={disabled}
            >
              {AGENT_LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          {simpleMode && !showAdvancedVoice && (
            <div className="col-md-9 col-sm-6 d-flex align-items-end">
              <div className="small text-secondary p-2 rounded-3 bg-light border w-100" style={{ fontSize: '0.78rem' }}>
                Smart Defaults Active: <strong>{voice.voice_gender === 'male' ? 'Male (Rohan)' : 'Female (Meera)'}</strong> · <strong>{voice.honorific_style === 'respectful_titles' ? 'Respectful जी/सर/मैम' : 'Polite "जी" Only'}</strong> · <strong>{voice.schedule_depth === 'day_and_time' ? 'Day + Time' : 'Day Only (Faster)'}</strong> · <strong>{voice.handoff === 'transfer' ? 'Call Transfer' : 'Team Callback'}</strong>
              </div>
            </div>
          )}
          {(!simpleMode || showAdvancedVoice) && (
            <>
          <div className="col-md-3 col-sm-6">
            <label className="form-label small text-secondary mb-1">Voice Gender</label>
            <select
              className="form-select form-select-sm"
              style={{ borderRadius: '9px' }}
              value={voice.voice_gender || 'female'}
              onChange={(e) => updateVoice({ voice_gender: e.target.value })}
              disabled={disabled}
            >
              <option value="female">Female (Meera)</option>
              <option value="male">Male (Rohan)</option>
            </select>
          </div>
          <div className="col-md-3 col-sm-6">
            <label className="form-label small text-secondary mb-1">Tone</label>
            <select
              className="form-select form-select-sm"
              style={{ borderRadius: '9px' }}
              value={voice.tone || 'warm'}
              onChange={(e) => updateVoice({ tone: e.target.value })}
              disabled={disabled}
            >
              <option value="warm">Warm and friendly</option>
              <option value="formal">Polite and formal</option>
              <option value="energetic">Energetic and upbeat</option>
            </select>
          </div>
          <div className="col-md-3 col-sm-6">
            <label className="form-label small text-secondary mb-1">When Customer Wants a Person</label>
            <select
              className="form-select form-select-sm"
              style={{ borderRadius: '9px' }}
              value={voice.handoff || 'team_callback'}
              onChange={(e) => updateVoice({ handoff: e.target.value })}
              disabled={disabled}
            >
              <option value="team_callback">Team calls back</option>
              <option value="transfer">Transfer call to number</option>
            </select>
          </div>

          {voice.handoff === 'transfer' && (
            <>
              <div className="col-md-4">
                <label className="form-label small text-secondary mb-1">Transfer Number</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  style={{ borderRadius: '9px' }}
                  placeholder="+919876543210"
                  value={voice.handoff_phone || ''}
                  onChange={(e) => updateVoice({ handoff_phone: e.target.value })}
                  disabled={disabled}
                />
              </div>
              <div className="col-md-4">
                <label className="form-label small text-secondary mb-1">Department Name</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  style={{ borderRadius: '9px' }}
                  placeholder="e.g. Service Advisor / Sales Desk"
                  value={voice.handoff_department || ''}
                  onChange={(e) => updateVoice({ handoff_department: e.target.value })}
                  disabled={disabled}
                />
              </div>
            </>
          )}

          {/* Humanized Addressing, Visit Scheduling & Language Switch Controls */}
          <div className="col-md-4 col-sm-6">
            <label className="form-label small text-secondary mb-1">Customer Addressing Style</label>
            <select
              className="form-select form-select-sm"
              style={{ borderRadius: '9px' }}
              value={voice.honorific_style || 'ji_only'}
              onChange={(e) => updateVoice({ honorific_style: e.target.value })}
              disabled={disabled}
            >
              <option value="ji_only">Polite &ldquo;जी&rdquo; Only (Recommended — no सर/मैम)</option>
              <option value="respectful_titles">Respectful &ldquo;जी / सर / मैम&rdquo;</option>
            </select>
          </div>
          <div className="col-md-4 col-sm-6">
            <label className="form-label small text-secondary mb-1">Appointment / Visit Depth</label>
            <select
              className="form-select form-select-sm"
              style={{ borderRadius: '9px' }}
              value={voice.schedule_depth || 'day_only'}
              onChange={(e) => updateVoice({ schedule_depth: e.target.value })}
              disabled={disabled}
            >
              <option value="day_only">Ask Preferred Day Only (Faster calls)</option>
              <option value="day_and_time">Ask Day, then Time Window</option>
            </select>
          </div>
          {Array.isArray(voice.additional_languages) && voice.additional_languages.length > 0 && (
            <div className="col-md-4 col-sm-6">
              <label className="form-label small text-secondary mb-1">Mid-Call Language Switch Rule</label>
              <select
                className="form-select form-select-sm"
                style={{ borderRadius: '9px' }}
                value={voice.language_switch_policy || 'confirm_first'}
                onChange={(e) => updateVoice({ language_switch_policy: e.target.value })}
                disabled={disabled}
              >
                <option value="confirm_first">Confirm before switching (Recommended)</option>
                <option value="auto_mirror">Auto-mirror caller language immediately</option>
              </select>
            </div>
          )}

          <div className="col-12">
            <span className="form-label small text-secondary d-block mb-1">
              Other languages it may switch to (optional)
            </span>
            <div className="d-flex flex-wrap gap-1">
              {AGENT_LANGUAGES.filter((l) => l !== (voice.language || 'Hindi')).map((lang) => {
                const active = Array.isArray(voice.additional_languages) && voice.additional_languages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    disabled={disabled}
                    className={`aib-model-chip${active ? ' is-selected' : ''}`}
                    style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                    onClick={() => toggleExtraLang(lang)}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
