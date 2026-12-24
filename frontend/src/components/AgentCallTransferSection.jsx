import React from 'react';
import {
  PhoneForwarded,
  Plus,
  Trash2,
  User,
  Phone,
  Clock,
  ArrowUp,
  ArrowDown,
  Info,
  Building2,
  GitBranch,
  RefreshCw
} from 'lucide-react';

const STRATEGY_OPTIONS = [
  {
    value: 'hierarchy',
    label: 'Hierarchy (Priority Order)',
    hint: 'Rings numbers in order from #1 downward if unanswered.'
  },
  {
    value: 'round_robin',
    label: 'Round Robin (Even Rotation)',
    hint: 'Rotates incoming transfers evenly across all listed numbers.'
  }
];

function formatPhoneOnBlur(raw) {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  if (!cleaned) return '';
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^[1-9]\d{7,14}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

function isPhoneValid(raw) {
  const normalized = formatPhoneOnBlur(raw);
  return /^\+[1-9]\d{7,14}$/.test(normalized);
}

export default function AgentCallTransferSection({ agentForm, setAgentForm }) {
  const destinations = Array.isArray(agentForm.transfer_destinations)
    ? agentForm.transfer_destinations
    : [];

  const updateDestinations = (updater) => {
    setAgentForm((prev) => {
      const current = Array.isArray(prev.transfer_destinations) ? prev.transfer_destinations : [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, transfer_destinations: next };
    });
  };

  const handleAddDepartment = (presetLabel = '') => {
    updateDestinations((current) => [
      ...current,
      {
        label: presetLabel,
        strategy: 'hierarchy',
        ring_timeout: 20,
        numbers: [{ label: '', phone_number: '' }]
      }
    ]);
  };

  const handleRemoveDepartment = (deptIdx) => {
    updateDestinations((current) => current.filter((_, idx) => idx !== deptIdx));
  };

  const handleClearAll = () => {
    updateDestinations([]);
  };

  const handleUpdateDepartment = (deptIdx, field, value) => {
    updateDestinations((current) =>
      current.map((dept, idx) => (idx === deptIdx ? { ...dept, [field]: value } : dept))
    );
  };

  const handleAddNumber = (deptIdx) => {
    updateDestinations((current) =>
      current.map((dept, idx) =>
        idx === deptIdx
          ? { ...dept, numbers: [...(Array.isArray(dept.numbers) ? dept.numbers : []), { label: '', phone_number: '' }] }
          : dept
      )
    );
  };

  const handleRemoveNumber = (deptIdx, numIdx) => {
    updateDestinations((current) =>
      current.map((dept, idx) => {
        if (idx !== deptIdx) return dept;
        const nums = Array.isArray(dept.numbers) ? dept.numbers : [];
        return { ...dept, numbers: nums.filter((_, i) => i !== numIdx) };
      })
    );
  };

  const handleUpdateNumber = (deptIdx, numIdx, field, value) => {
    updateDestinations((current) =>
      current.map((dept, idx) => {
        if (idx !== deptIdx) return dept;
        const nums = Array.isArray(dept.numbers) ? dept.numbers : [];
        return {
          ...dept,
          numbers: nums.map((n, i) => (i === numIdx ? { ...n, [field]: value } : n))
        };
      })
    );
  };

  const handleMoveNumber = (deptIdx, numIdx, direction) => {
    updateDestinations((current) =>
      current.map((dept, idx) => {
        if (idx !== deptIdx) return dept;
        const nums = [...(Array.isArray(dept.numbers) ? dept.numbers : [])];
        const targetIdx = numIdx + direction;
        if (targetIdx < 0 || targetIdx >= nums.length) return dept;
        const temp = nums[numIdx];
        nums[numIdx] = nums[targetIdx];
        nums[targetIdx] = temp;
        return { ...dept, numbers: nums };
      })
    );
  };

  const totalNumbers = destinations.reduce(
    (sum, d) => sum + (Array.isArray(d.numbers) ? d.numbers.length : 0),
    0
  );

  return (
    <div className="d-flex flex-column gap-4">
      {/* Header Row */}
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-3">
        <div>
          <div className="d-flex align-items-center gap-2 mb-1">
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                background: 'rgba(255, 107, 0, 0.1)',
                color: '#EE5C06',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <PhoneForwarded size={18} />
            </div>
            <h5 className="mb-0 text-dark" style={{ fontWeight: 800, fontSize: '1.05rem' }}>
              Call Transfer Destinations
            </h5>
            {destinations.length > 0 && (
              <span
                className="badge rounded-pill"
                style={{
                  background: '#FFF3E8',
                  color: '#C2410C',
                  border: '1px solid #FED7AA',
                  fontSize: '0.73rem',
                  fontWeight: 700
                }}
              >
                {destinations.length} {destinations.length === 1 ? 'Dept' : 'Depts'} · {totalNumbers}{' '}
                {totalNumbers === 1 ? 'Number' : 'Numbers'}
              </span>
            )}
          </div>
          <p className="text-secondary small mb-0" style={{ fontSize: '0.82rem' }}>
            Configure live call transfer departments and agent phone numbers. When enabled, the AI agent can seamlessly hand off calls to your human team.
          </p>
        </div>

        <div className="d-flex align-items-center gap-2">
          {destinations.length > 0 && (
            <button
              type="button"
              className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
              onClick={handleClearAll}
              style={{ borderRadius: '8px', fontWeight: 600, fontSize: '0.8rem', padding: '7px 12px' }}
              title="Remove all transfer destinations (syncs empty list on Save)"
            >
              <Trash2 size={14} />
              Remove All
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1.5"
            onClick={() => handleAddDepartment('')}
            style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.82rem', padding: '7px 14px' }}
          >
            <Plus size={15} />
            Add Department
          </button>
        </div>
      </div>

      {/* Empty State */}
      {destinations.length === 0 ? (
        <div
          className="text-center py-5 px-4"
          style={{
            border: '2px dashed #E2E8F0',
            borderRadius: '14px',
            background: '#F8FAFC'
          }}
        >
          <div
            className="mx-auto mb-3 d-flex align-items-center justify-content-center"
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '14px',
              background: '#FFF3E8',
              color: '#EE5C06'
            }}
          >
            <PhoneForwarded size={24} />
          </div>
          <h6 className="text-dark fw-bold mb-1">No Call Transfer Departments Configured</h6>
          <p className="text-secondary small mx-auto mb-3" style={{ maxWidth: '480px', fontSize: '0.83rem' }}>
            Add a department (like <strong>Sales</strong>, <strong>Service</strong>, or <strong>Support</strong>) with one or more phone numbers so your AI agent can transfer live calls to a human representative.
          </p>
          <div className="d-flex justify-content-center gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1.5"
              onClick={() => handleAddDepartment('Sales')}
              style={{ borderRadius: '8px', fontWeight: 700, padding: '8px 16px' }}
            >
              <Plus size={15} />
              Add Sales Department
            </button>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary bg-white d-inline-flex align-items-center gap-1.5"
              onClick={() => handleAddDepartment('Support')}
              style={{ borderRadius: '8px', fontWeight: 600, padding: '8px 16px' }}
            >
              <Plus size={15} />
              Add Support Department
            </button>
          </div>
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {destinations.map((dept, deptIdx) => {
            const numbers = Array.isArray(dept.numbers) ? dept.numbers : [];
            const activeStrategy = dept.strategy || 'hierarchy';
            const strategyMeta = STRATEGY_OPTIONS.find((s) => s.value === activeStrategy) || STRATEGY_OPTIONS[0];

            return (
              <div
                key={deptIdx}
                className="card border shadow-sm"
                style={{ borderRadius: '14px', borderColor: '#E2E8F0', overflow: 'hidden' }}
              >
                {/* Department Card Header */}
                <div
                  className="px-4 py-3 d-flex flex-wrap justify-content-between align-items-center gap-2 border-bottom"
                  style={{ background: '#F8FAFC' }}
                >
                  <div className="d-flex align-items-center gap-2">
                    <span
                      className="badge rounded-pill"
                      style={{
                        background: '#EE5C06',
                        color: '#fff',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '5px 10px'
                      }}
                    >
                      Department #{deptIdx + 1}
                    </span>
                    <span className="fw-bold text-dark" style={{ fontSize: '0.92rem' }}>
                      {dept.label?.trim() || 'Untitled Department'}
                    </span>
                    <span className="text-muted small" style={{ fontSize: '0.78rem' }}>
                      · {numbers.length} {numbers.length === 1 ? 'number' : 'numbers'} ·{' '}
                      {activeStrategy === 'round_robin' ? 'Round Robin' : 'Hierarchy'} ·{' '}
                      {dept.ring_timeout || 20}s timeout
                    </span>
                  </div>

                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger border-0 d-inline-flex align-items-center gap-1"
                    onClick={() => handleRemoveDepartment(deptIdx)}
                    style={{ borderRadius: '8px', fontWeight: 600, fontSize: '0.78rem' }}
                  >
                    <Trash2 size={14} />
                    Remove Dept
                  </button>
                </div>

                {/* Department Settings */}
                <div className="card-body p-4">
                  <div className="row g-3 mb-4">
                    <div className="col-md-4">
                      <label className="form-label small text-dark d-flex align-items-center gap-1" style={{ fontWeight: 700 }}>
                        <Building2 size={13} className="text-secondary" />
                        Department Label <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Sales, Service, Support"
                        value={dept.label || ''}
                        onChange={(e) => handleUpdateDepartment(deptIdx, 'label', e.target.value)}
                        style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                      />
                      <div className="form-text text-muted" style={{ fontSize: '0.73rem' }}>
                        Exact name referenced in your system instruction.
                      </div>
                    </div>

                    <div className="col-md-5">
                      <label className="form-label small text-dark d-flex align-items-center gap-1" style={{ fontWeight: 700 }}>
                        {activeStrategy === 'round_robin' ? (
                          <RefreshCw size={13} className="text-secondary" />
                        ) : (
                          <GitBranch size={13} className="text-secondary" />
                        )}
                        Routing Strategy
                      </label>
                      <select
                        className="form-select"
                        value={activeStrategy}
                        onChange={(e) => handleUpdateDepartment(deptIdx, 'strategy', e.target.value)}
                        style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                      >
                        {STRATEGY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <div className="form-text text-muted" style={{ fontSize: '0.73rem' }}>
                        {strategyMeta.hint}
                      </div>
                    </div>

                    <div className="col-md-3">
                      <label className="form-label small text-dark d-flex align-items-center gap-1" style={{ fontWeight: 700 }}>
                        <Clock size={13} className="text-secondary" />
                        Ring Timeout (sec)
                      </label>
                      <input
                        type="number"
                        className="form-control"
                        min={5}
                        max={120}
                        value={dept.ring_timeout ?? 20}
                        onChange={(e) => {
                          const val = e.target.value === '' ? '' : Number(e.target.value);
                          handleUpdateDepartment(deptIdx, 'ring_timeout', val);
                        }}
                        onBlur={(e) => {
                          const num = Number(e.target.value);
                          if (!Number.isFinite(num) || num < 5) {
                            handleUpdateDepartment(deptIdx, 'ring_timeout', 20);
                          } else if (num > 120) {
                            handleUpdateDepartment(deptIdx, 'ring_timeout', 120);
                          } else {
                            handleUpdateDepartment(deptIdx, 'ring_timeout', Math.round(num));
                          }
                        }}
                        style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                      />
                      <div className="form-text text-muted" style={{ fontSize: '0.73rem' }}>
                        5–120s per number (default 20s).
                      </div>
                    </div>
                  </div>

                  {/* Numbers Section */}
                  <div
                    className="p-3"
                    style={{
                      background: '#F9FAFB',
                      borderRadius: '12px',
                      border: '1px solid #EDF2F7'
                    }}
                  >
                    <div className="d-flex justify-content-between align-items-center mb-3">
                      <div>
                        <span className="fw-bold text-dark small" style={{ fontSize: '0.84rem' }}>
                          Transfer Phone Numbers
                        </span>
                        <span className="text-muted small ms-2" style={{ fontSize: '0.75rem' }}>
                          (Use country code e.g. +919876543210; 10-digit numbers auto-prefix +91)
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary bg-white d-inline-flex align-items-center gap-1"
                        onClick={() => handleAddNumber(deptIdx)}
                        style={{ borderRadius: '8px', fontWeight: 600, fontSize: '0.78rem', padding: '5px 12px' }}
                      >
                        <Plus size={14} />
                        Add Number
                      </button>
                    </div>

                    {numbers.length === 0 ? (
                      <div className="text-center py-3 text-danger small fw-semibold">
                        At least one phone number is required for this department.{' '}
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 fw-bold"
                          onClick={() => handleAddNumber(deptIdx)}
                        >
                          + Add Number
                        </button>
                      </div>
                    ) : (
                      <div className="d-flex flex-column gap-2">
                        {numbers.map((num, numIdx) => {
                          const phoneEntered = Boolean(String(num.phone_number || '').trim());
                          const phoneInvalid = phoneEntered && !isPhoneValid(num.phone_number);

                          return (
                            <div
                              key={numIdx}
                              className="bg-white p-2 px-3 rounded-3 border d-flex flex-wrap align-items-center gap-2"
                              style={{ borderColor: phoneInvalid ? '#FCA5A5' : '#E2E8F0' }}
                            >
                              {/* Priority Index & Reorder */}
                              <div className="d-flex align-items-center gap-1" style={{ minWidth: '68px' }}>
                                <span
                                  className="badge bg-light text-dark border"
                                  style={{ fontSize: '0.72rem', fontWeight: 700, minWidth: '28px' }}
                                >
                                  #{numIdx + 1}
                                </span>
                                {numbers.length > 1 && (
                                  <div className="d-flex flex-column">
                                    <button
                                      type="button"
                                      className="btn btn-link p-0 text-secondary"
                                      disabled={numIdx === 0}
                                      onClick={() => handleMoveNumber(deptIdx, numIdx, -1)}
                                      title="Move up"
                                      style={{ lineHeight: 1 }}
                                    >
                                      <ArrowUp size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-link p-0 text-secondary"
                                      disabled={numIdx === numbers.length - 1}
                                      onClick={() => handleMoveNumber(deptIdx, numIdx, 1)}
                                      title="Move down"
                                      style={{ lineHeight: 1 }}
                                    >
                                      <ArrowDown size={12} />
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Person Label */}
                              <div className="flex-grow-1" style={{ minWidth: '180px' }}>
                                <div className="input-group input-group-sm">
                                  <span className="input-group-text bg-light border-end-0 text-secondary">
                                    <User size={13} />
                                  </span>
                                  <input
                                    type="text"
                                    className="form-control border-start-0"
                                    placeholder="Agent / Person Name (e.g. Rahul)"
                                    value={num.label || ''}
                                    onChange={(e) => handleUpdateNumber(deptIdx, numIdx, 'label', e.target.value)}
                                    style={{ fontSize: '0.85rem' }}
                                  />
                                </div>
                              </div>

                              {/* Phone Number */}
                              <div className="flex-grow-1" style={{ minWidth: '200px' }}>
                                <div className="input-group input-group-sm">
                                  <span className="input-group-text bg-light border-end-0 text-secondary">
                                    <Phone size={13} />
                                  </span>
                                  <input
                                    type="tel"
                                    className={`form-control border-start-0 ${phoneInvalid ? 'is-invalid' : ''}`}
                                    placeholder="+919876543210"
                                    value={num.phone_number || ''}
                                    onChange={(e) => handleUpdateNumber(deptIdx, numIdx, 'phone_number', e.target.value)}
                                    onBlur={(e) => {
                                      const formatted = formatPhoneOnBlur(e.target.value);
                                      if (formatted !== e.target.value) {
                                        handleUpdateNumber(deptIdx, numIdx, 'phone_number', formatted);
                                      }
                                    }}
                                    style={{ fontSize: '0.85rem' }}
                                  />
                                </div>
                                {phoneInvalid && (
                                  <div className="text-danger mt-1" style={{ fontSize: '0.7rem' }}>
                                    Enter a valid phone number (e.g. +919876543210).
                                  </div>
                                )}
                              </div>

                              {/* Delete Number */}
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger border-0 p-1.5"
                                onClick={() => handleRemoveNumber(deptIdx, numIdx)}
                                disabled={numbers.length <= 1}
                                title={
                                  numbers.length <= 1
                                    ? 'A department needs at least 1 number (remove the department instead)'
                                    : 'Remove this number'
                                }
                                style={{ borderRadius: '7px' }}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Prompt Guidance Info Banner */}
      <div
        className="p-3 d-flex align-items-start gap-2.5"
        style={{
          background: '#F0F9FF',
          border: '1px solid #BAE6FD',
          borderRadius: '12px'
        }}
      >
        <Info size={18} className="text-primary flex-shrink-0 mt-0.5" />
        <div className="small text-dark" style={{ fontSize: '0.8rem', lineHeight: 1.5 }}>
          <strong>How to trigger transfers during calls:</strong> Make sure your agent&apos;s{' '}
          <strong>System Instruction</strong> (Tab 2) clearly tells the AI when to transfer and mentions the exact department label
          {destinations.some((d) => d.label?.trim()) ? (
            <>
              {' '}(e.g.{' '}
              {destinations
                .filter((d) => d.label?.trim())
                .map((d, i) => (
                  <code key={i} className="mx-1 px-1.5 py-0.5 bg-white border rounded text-dark">
                    {d.label.trim()}
                  </code>
                ))}
              )
            </>
          ) : (
            <> (e.g. <code className="px-1 bg-white border rounded text-dark">Sales</code>)</>
          )}
          . Example: <em>&ldquo;Transfer to Sales if the caller asks for pricing or wants to speak with a human.&rdquo;</em> Click{' '}
          <strong>Save</strong> to sync these transfer numbers with your voice agent.
        </div>
      </div>
    </div>
  );
}
