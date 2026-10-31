import React from 'react';
import {
  Trash2,
  Copy,
  Bot,
  RotateCw,
  Plus,
  AlertCircle,
  Clock,
  Calendar,
  GitBranch
} from 'lucide-react';

const BRANCH_PALETTES = [
  { color: '#10b981', handleBg: '#10B981', bg: '#ecfdf5', border: '#a7f3d0', text: '#047857' },
  { color: '#6366f1', handleBg: '#6366F1', bg: '#eff6ff', border: '#bfdbfe', text: '#4338ca' },
  { color: '#f59e0b', handleBg: '#f59e0b', bg: '#fffbeb', border: '#fde68a', text: '#b45309' },
  { color: '#8b5cf6', handleBg: '#8b5cf6', bg: '#f5f3ff', border: '#ddd6fe', text: '#6d28d9' },
  { color: '#06b6d4', handleBg: '#06b6d4', bg: '#ecfeff', border: '#a5f3fc', text: '#0e7490' },
  { color: '#ec4899', handleBg: '#ec4899', bg: '#fdf2f8', border: '#fbcfe8', text: '#be185d' }
];

const DEFAULT_BRANCH_PALETTE = {
  color: '#64748b',
  handleBg: '#64748B',
  bg: '#f8fafc',
  border: '#e2e8f0',
  text: '#334155'
};

const STANDARD_ENTITY_OPTIONS = [
  { value: 'appointment_booked', label: 'appointment_booked (Extracted)' },
  { value: 'interested', label: 'interested (Extracted)' }
];

export function NodeInspector({ selectedNode, agents = [], onUpdateNodeData, onDeleteNode, onDuplicateNode, onClose }) {
  if (!selectedNode) return null;

  const nodeType = selectedNode.type ? selectedNode.type.toLowerCase() : 'agent';
  const data = selectedNode.data || {};

  const handleDataChange = (key, val) => {
    onUpdateNodeData(selectedNode.id, { [key]: val });
  };

  const handleScheduleTimingChange = (newTiming) => {
    const updates = { scheduleTiming: newTiming };
    if (newTiming === 'DYNAMIC_DATE') {
      if (!data.dateVariableKey) updates.dateVariableKey = 'appointment_date';
      if (data.offsetDays === undefined) updates.offsetDays = -1;
      if (!data.executionTime) updates.executionTime = '09:00';
      if (!data.fallbackDelay) updates.fallbackDelay = { value: 1, type: 'HOURS' };
    } else if (newTiming === 'FIXED') {
      if (!data.fixedDelay) {
        updates.fixedDelay = { value: 1, type: 'DAYS' };
      }
    }
    onUpdateNodeData(selectedNode.id, updates);
  };

  const handleRetryChange = (key, val) => {
    const currentRetry = data.retryConfig || {};
    handleDataChange('retryConfig', { ...currentRetry, [key]: val });
  };

  // Helper to get fallback/initial conditions for Agent Node Decision Branching
  const getAgentInitialConditions = () => [
    {
      id: 'cond_default_interest',
      name: data?.yesBranchLabel || 'If Interest Confirmed',
      entityName: 'interested',
      operator: 'equals',
      value: 'true',
      ...BRANCH_PALETTES[0]
    },
    {
      id: 'cond_default_followup',
      name: 'If Wants Follow-up',
      entityName: 'appointment_booked',
      operator: 'equals',
      value: 'yes',
      ...BRANCH_PALETTES[1]
    },
    {
      id: 'out_default',
      name: data?.noBranchLabel || 'Default Branch',
      isDefault: true,
      ...DEFAULT_BRANCH_PALETTE
    }
  ];

  const currentConditions = (Array.isArray(data.conditions) && data.conditions.length > 0)
    ? data.conditions
    : getAgentInitialConditions();

  const ruleBranches = currentConditions.filter(c => !c.isDefault);
  const defaultBranch = currentConditions.find(c => c.isDefault) || {
    id: 'out_default',
    name: data?.noBranchLabel || 'Default Branch',
    isDefault: true,
    ...DEFAULT_BRANCH_PALETTE
  };

  const handleUpdateCondition = (condId, patch) => {
    const updated = currentConditions.map(c => (c.id === condId ? { ...c, ...patch } : c));
    const firstRule = updated.find(c => !c.isDefault);
    const defRule = updated.find(c => c.isDefault);
    onUpdateNodeData(selectedNode.id, {
      conditions: updated,
      yesBranchLabel: firstRule?.name || data.yesBranchLabel,
      noBranchLabel: defRule?.name || data.noBranchLabel
    });
  };

  const handleAddBranchRule = () => {
    const palette = BRANCH_PALETTES[ruleBranches.length % BRANCH_PALETTES.length];
    const newBranch = {
      id: `cond_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: `Branch ${ruleBranches.length + 1}`,
      entityName: 'interested',
      operator: 'equals',
      value: 'true',
      ...palette
    };
    const updated = [...ruleBranches, newBranch, defaultBranch];
    onUpdateNodeData(selectedNode.id, {
      conditions: updated
    });
  };

  const handleDeleteBranchRule = (condId) => {
    if (ruleBranches.length <= 1) return;
    const updated = currentConditions.filter(c => c.id !== condId);
    onUpdateNodeData(selectedNode.id, {
      conditions: updated
    });
  };

  const handleUpdateDefaultBranch = (patch) => {
    const updated = currentConditions.map(c => (c.isDefault ? { ...c, ...patch } : c));
    if (!currentConditions.some(c => c.isDefault)) {
      updated.push({ ...defaultBranch, ...patch });
    }
    onUpdateNodeData(selectedNode.id, {
      conditions: updated,
      noBranchLabel: patch.name || defaultBranch.name
    });
  };

  return (
    <div 
      className="wf-inspector"
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="wf-inspector-header">
        <div>
          <span className="text-uppercase fw-bold text-muted d-block" style={{ fontSize: '0.68rem', letterSpacing: '0.5px' }}>
            Node Inspector
          </span>
          <h6 className="fw-bold text-dark text-truncate mb-0" style={{ fontSize: '0.9rem' }}>
            {data.label || 'Step Details'}
          </h6>
        </div>
        <div className="d-flex align-items-center gap-1">
          <button
            onClick={() => onDuplicateNode(selectedNode.id)}
            className="btn btn-sm btn-outline-secondary p-1 border-0 rounded-2"
            title="Duplicate Node"
          >
            <Copy size={15} />
          </button>
          <button
            onClick={() => onDeleteNode(selectedNode.id)}
            className="btn btn-sm btn-outline-danger p-1 border-0 rounded-2"
            title="Delete Node"
          >
            <Trash2 size={15} />
          </button>
          <button
            onClick={onClose}
            className="btn-close ms-2"
            style={{ fontSize: '0.8rem' }}
          ></button>
        </div>
      </div>

      {/* Body Form */}
      <div className="wf-inspector-body">
        {/* Step Label */}
        <div className="mb-3">
          <label className="form-label small fw-bold text-secondary mb-1">
            Step Title / Label
          </label>
          <input
            type="text"
            className="form-control form-control-sm rounded-2"
            value={data.label || ''}
            onChange={(e) => handleDataChange('label', e.target.value)}
            placeholder="Step Name"
          />
        </div>

        {/* AGENT STEP CONFIGURATION */}
        {(nodeType === 'agent' || nodeType === 'AGENT') && (
          <div className="pt-3 border-top mb-3">
            <div className="mb-3">
              <label className="form-label small fw-bold text-secondary d-flex align-items-center gap-1 mb-1">
                <Bot size={14} className="text-primary" />
                Assigned Call Agent <span className="text-danger">*</span>
              </label>
              <select
                className="form-select form-select-sm rounded-2"
                value={data.agent_id || ''}
                onChange={(e) => {
                  const selectedAgent = agents.find(a => a.id === e.target.value);
                  onUpdateNodeData(selectedNode.id, {
                    agent_id: e.target.value,
                    agentName: selectedAgent ? selectedAgent.agent_name : ''
                  });
                }}
              >
                <option value="">-- Select Call Agent --</option>
                {agents.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.agent_name}{a.oem || a.use_case ? ` (${[a.oem, a.use_case].filter(Boolean).join(' · ')})` : ''}
                  </option>
                ))}
              </select>
              {!data.agent_id && (
                <div className="text-danger small mt-1 d-flex align-items-center gap-1" style={{ fontSize: '0.75rem' }}>
                  <AlertCircle size={12} /> Agent assignment is required to activate.
                </div>
              )}
            </div>

            {/* Call Timing & Dynamic Delay Section */}
            <div className="p-3 bg-light border rounded-3 mb-3">
              <div className="d-flex align-items-center justify-content-between mb-2">
                <span className="fw-bold small text-dark d-flex align-items-center gap-1">
                  <Calendar size={14} className="text-primary" />
                  Scheduled Call Timing
                </span>
              </div>

              <div className="mb-2">
                <select
                  className="form-select form-select-sm fw-semibold"
                  value={data.scheduleTiming || 'IMMEDIATE'}
                  onChange={(e) => handleScheduleTimingChange(e.target.value)}
                >
                  <option value="IMMEDIATE">⚡ Immediate (Call as soon as step is reached)</option>
                  <option value="DYNAMIC_DATE">📅 Dynamic Date (Wait for extracted date variable)</option>
                  <option value="FIXED">⏱️ Fixed Delay (Wait N Minutes/Hours/Days)</option>
                </select>
              </div>

              {data.scheduleTiming === 'DYNAMIC_DATE' && (
                <div className="bg-white p-2.5 rounded border">
                  <div className="mb-2">
                    <label className="form-label text-muted fw-semibold" style={{ fontSize: '0.72rem' }}>
                      Date Variable Key
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm font-monospace"
                      value={data.dateVariableKey || 'appointment_date'}
                      onChange={(e) => handleDataChange('dateVariableKey', e.target.value)}
                      placeholder="appointment_date"
                    />
                    <span className="text-muted small" style={{ fontSize: '0.68rem' }}>
                      Extracted key from previous agent (e.g. appointment_date)
                    </span>
                  </div>

                  <div className="row g-2 mb-2">
                    <div className="col-6">
                      <label className="form-label text-muted" style={{ fontSize: '0.72rem' }}>Relative Offset</label>
                      <select
                        className="form-select form-select-sm"
                        value={data.offsetDays ?? -1}
                        onChange={(e) => handleDataChange('offsetDays', parseInt(e.target.value, 10))}
                      >
                        <option value={-3}>-3 Days Before</option>
                        <option value={-2}>-2 Days Before</option>
                        <option value={-1}>-1 Day Before (Recommended)</option>
                        <option value={0}>0 Days (Same Day)</option>
                        <option value={1}>+1 Day After</option>
                        <option value={2}>+2 Days After</option>
                      </select>
                    </div>
                    <div className="col-6">
                      <label className="form-label text-muted" style={{ fontSize: '0.72rem' }}>Time of Day</label>
                      <input
                        type="time"
                        className="form-control form-control-sm"
                        value={data.executionTime || '09:00'}
                        onChange={(e) => handleDataChange('executionTime', e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="form-label text-muted" style={{ fontSize: '0.72rem' }}>If Variable Missing (Fallback)</label>
                    <div className="row g-2">
                      <div className="col-6">
                        <input
                          type="number"
                          min="1"
                          className="form-control form-control-sm"
                          value={data.fallbackDelay?.value || 1}
                          onChange={(e) => handleDataChange('fallbackDelay', {
                            type: data.fallbackDelay?.type || 'HOURS',
                            ...data.fallbackDelay,
                            value: parseInt(e.target.value, 10) || 1
                          })}
                        />
                      </div>
                      <div className="col-6">
                        <select
                          className="form-select form-select-sm"
                          value={data.fallbackDelay?.type || 'HOURS'}
                          onChange={(e) => handleDataChange('fallbackDelay', {
                            value: data.fallbackDelay?.value || 1,
                            ...data.fallbackDelay,
                            type: e.target.value
                          })}
                        >
                          <option value="MINUTES">Minutes</option>
                          <option value="HOURS">Hours</option>
                          <option value="DAYS">Days</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {data.scheduleTiming === 'FIXED' && (
                <div className="bg-white p-2.5 rounded border">
                  <label className="form-label text-muted fw-semibold" style={{ fontSize: '0.72rem' }}>Fixed Wait Interval</label>
                  <div className="row g-2">
                    <div className="col-6">
                      <input
                        type="number"
                        min="1"
                        className="form-control form-control-sm"
                        value={data.fixedDelay?.value ?? 1}
                        onChange={(e) => handleDataChange('fixedDelay', {
                          type: data.fixedDelay?.type || 'DAYS',
                          ...data.fixedDelay,
                          value: parseInt(e.target.value, 10) || 1
                        })}
                      />
                    </div>
                    <div className="col-6">
                      <select
                        className="form-select form-select-sm"
                        value={data.fixedDelay?.type || 'DAYS'}
                        onChange={(e) => handleDataChange('fixedDelay', {
                          value: data.fixedDelay?.value ?? 1,
                          ...data.fixedDelay,
                          type: e.target.value
                        })}
                      >
                        <option value="MINUTES">Minutes</option>
                        <option value="HOURS">Hours</option>
                        <option value="DAYS">Days</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Step Retry Section */}
            <div className="p-3 bg-light border rounded-3 mb-3">
              <div className="d-flex align-items-center justify-content-between mb-2">
                <span className="fw-bold small text-dark d-flex align-items-center gap-1">
                  <RotateCw size={14} className="text-primary" />
                  Step Retry Rules
                </span>
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    checked={data.retryConfig?.retry_enabled ?? true}
                    onChange={(e) => handleRetryChange('retry_enabled', e.target.checked)}
                  />
                </div>
              </div>

              {(data.retryConfig?.retry_enabled ?? true) && (
                <>
                  <div className="row g-2 mb-2">
                    <div className="col-6">
                      <label className="form-label text-muted mb-0.5" style={{ fontSize: '0.72rem' }}>Max Retries</label>
                      <input
                        type="number"
                        min="0"
                        max="10"
                        className="form-control form-control-sm"
                        value={data.retryConfig?.retry_max ?? 1}
                        onChange={(e) => handleRetryChange('retry_max', parseInt(e.target.value, 10) || 0)}
                      />
                      <span className="text-muted d-block mt-0.5" style={{ fontSize: '0.64rem' }}>
                        {data.retryConfig?.retry_max !== undefined && Number(data.retryConfig.retry_max) > 0
                          ? `1 main + ${data.retryConfig.retry_max} retry (${1 + Number(data.retryConfig.retry_max)} total)`
                          : '0 retries (main call only)'}
                      </span>
                    </div>
                    <div className="col-6">
                      <label className="form-label text-muted" style={{ fontSize: '0.72rem' }}>Interval (Min)</label>
                      <input
                        type="number"
                        min="1"
                        className="form-control form-control-sm"
                        value={data.retryConfig?.retry_delay?.value ?? 30}
                        onChange={(e) => handleRetryChange('retry_delay', {
                          ...data.retryConfig?.retry_delay,
                          value: parseInt(e.target.value, 10) || 1,
                          type: 'MINUTES'
                        })}
                      />
                    </div>
                  </div>

                  <div className="mb-2">
                    <label className="form-label text-muted fw-semibold" style={{ fontSize: '0.72rem' }}>
                      Trigger Conditions
                    </label>
                    <div className="p-2 bg-white rounded border">
                      {['NO_ANSWER', 'BUSY', 'FAILED', 'MEANINGFUL_NO'].map(cond => {
                        const currentConds = data.retryConfig?.retry_conditions || [];
                        const isChecked = currentConds.includes(cond);

                        return (
                          <div className="form-check" key={cond}>
                            <input
                              className="form-check-input"
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const newConds = e.target.checked
                                  ? [...currentConds, cond]
                                  : currentConds.filter(c => c !== cond);
                                handleRetryChange('retry_conditions', newConds);
                              }}
                            />
                            <label className="form-check-label small" style={{ fontSize: '0.75rem' }}>
                              {cond.replace('_', ' ')}
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="form-label text-muted" style={{ fontSize: '0.72rem' }}>After Max Attempts</label>
                    <select
                      className="form-select form-select-sm"
                      value={data.retryConfig?.after_max_attempts || 'END'}
                      onChange={(e) => handleRetryChange('after_max_attempts', e.target.value)}
                    >
                      <option value="END">End Workflow (Failed)</option>
                      <option value="FALLBACK_BRANCH">Route to Fallback</option>
                      <option value="NEXT_BRANCH">Route to Next Step</option>
                    </select>
                  </div>
                </>
              )}
            </div>

            {/* Direct Agent Decision Branching Section */}
            <div className="bg-light border rounded-3 mb-3" style={{ padding: '8px 10px' }}>
              <div className="d-flex align-items-center justify-content-between mb-2">
                <span className="fw-bold small text-dark d-flex align-items-center gap-1.5">
                  <GitBranch size={15} className="text-amber-600" style={{ color: '#d97706' }} />
                  Decision Branching
                </span>
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    checked={Boolean(data.branchingEnabled)}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      const updates = { branchingEnabled: enabled };
                      if (enabled && (!data.conditions || data.conditions.length === 0)) {
                        updates.conditions = currentConditions;
                      }
                      onUpdateNodeData(selectedNode.id, updates);
                    }}
                  />
                </div>
              </div>

              {data.branchingEnabled && (
                <div className="mt-2">
                  <div className="text-muted mb-2" style={{ fontSize: '0.73rem', lineHeight: '1.35' }}>
                    Configure condition branch buttons. The branch <strong>name</strong> is displayed directly on the agent card buttons to map to the next step.
                  </div>

                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <span className="fw-semibold text-secondary" style={{ fontSize: '0.75rem' }}>
                      Condition Rules ({ruleBranches.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddBranchRule}
                      className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold d-flex align-items-center gap-1"
                      style={{ fontSize: '0.72rem' }}
                    >
                      <Plus size={12} /> Add Rule
                    </button>
                  </div>

                  {/* List of Branch Rules */}
                  {ruleBranches.map((cond, rIdx) => {
                    const isStandard = STANDARD_ENTITY_OPTIONS.some(opt => opt.value === cond.entityName);
                    const branchColor = cond.color || '#10b981';

                    return (
                      <div 
                        key={cond.id || rIdx} 
                        className="bg-white mb-2 rounded-3 border shadow-sm position-relative"
                        style={{ borderLeft: `3.5px solid ${branchColor}`, padding: '10px 12px' }}
                      >
                        <div className="d-flex align-items-center justify-content-between mb-2">
                          <div className="d-flex align-items-center gap-1.5">
                            <span
                              style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                backgroundColor: branchColor
                              }}
                            />
                            <span className="fw-bold text-dark" style={{ fontSize: '0.74rem' }}>
                              Rule #{rIdx + 1}
                            </span>
                          </div>
                          {ruleBranches.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBranchRule(cond.id)}
                              className="btn btn-sm btn-link text-danger p-0 text-decoration-none"
                              title="Delete branch rule"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>

                        {/* 1. Name */}
                        <div className="mb-2">
                          <label className="form-label text-muted mb-0.5 d-flex align-items-center justify-content-between" style={{ fontSize: '0.68rem', fontWeight: 600 }}>
                            <span>Name</span>
                            <span className="text-secondary" style={{ fontSize: '0.62rem', fontWeight: 400 }}>Visible in card button</span>
                          </label>
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            value={cond.name || ''}
                            onChange={(e) => handleUpdateCondition(cond.id, { name: e.target.value })}
                            placeholder="e.g. If Interest Confirmed"
                            style={{ fontSize: '0.78rem', fontWeight: 500 }}
                          />
                        </div>

                        {/* 2. Entity Name */}
                        <div className="mb-2">
                          <label className="form-label text-muted mb-0.5" style={{ fontSize: '0.68rem', fontWeight: 600 }}>
                            Entity Name
                          </label>
                          <select
                            className="form-select form-select-sm"
                            value={isStandard ? cond.entityName : 'custom'}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === 'custom') {
                                handleUpdateCondition(cond.id, {
                                  entityName: cond.customEntity || 'custom_key',
                                  isCustom: true
                                });
                              } else {
                                handleUpdateCondition(cond.id, {
                                  entityName: val,
                                  isCustom: false
                                });
                              }
                            }}
                            style={{ fontSize: '0.75rem' }}
                          >
                            {STANDARD_ENTITY_OPTIONS.map(opt => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                            <option value="custom">Custom Variable Key...</option>
                          </select>
                          {(!isStandard || cond.isCustom) && (
                            <input
                              type="text"
                              className="form-control form-control-sm mt-1"
                              placeholder="Enter variable key (e.g. callback_requested)"
                              value={cond.entityName || ''}
                              onChange={(e) => handleUpdateCondition(cond.id, {
                                entityName: e.target.value,
                                customEntity: e.target.value
                              })}
                              style={{ fontSize: '0.75rem' }}
                            />
                          )}
                        </div>

                        {/* 3 & 4. Condition Operator & Value */}
                        <div className="row g-2">
                          <div className="col-6">
                            <label className="form-label text-muted mb-0.5" style={{ fontSize: '0.68rem', fontWeight: 600 }}>
                              Condition Operator
                            </label>
                            <select
                              className="form-select form-select-sm"
                              value={cond.operator || 'equals'}
                              onChange={(e) => handleUpdateCondition(cond.id, { operator: e.target.value })}
                              style={{ fontSize: '0.75rem' }}
                            >
                              <option value="equals">equals (==)</option>
                              <option value="not_equals">not equals (!=)</option>
                              <option value="contains">contains</option>
                              <option value="is_true">is true / yes</option>
                              <option value="is_false">is false / no</option>
                              <option value="greater_than">greater than (&gt;)</option>
                              <option value="less_than">less than (&lt;)</option>
                            </select>
                          </div>
                          <div className="col-6">
                            <label className="form-label text-muted mb-0.5" style={{ fontSize: '0.68rem', fontWeight: 600 }}>
                              Value
                            </label>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              value={cond.operator === 'is_true' ? 'true' : cond.operator === 'is_false' ? 'false' : (cond.value ?? '')}
                              onChange={(e) => handleUpdateCondition(cond.id, { value: e.target.value })}
                              placeholder="yes / true / 1"
                              disabled={cond.operator === 'is_true' || cond.operator === 'is_false'}
                              style={{ fontSize: '0.75rem' }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Default Fallback Branch */}
                  <div className="bg-white rounded-3 border mt-2" style={{ borderStyle: 'dashed', borderLeft: '3.5px solid #64748b', padding: '10px 12px' }}>
                    <div className="d-flex align-items-center justify-content-between mb-1">
                      <div className="d-flex align-items-center gap-1.5">
                        <span
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            backgroundColor: '#64748b'
                          }}
                        />
                        <span className="fw-bold text-dark" style={{ fontSize: '0.74rem' }}>
                          Default Branch (Fallback)
                        </span>
                      </div>
                      <span className="badge bg-light text-secondary border rounded-pill" style={{ fontSize: '0.62rem' }}>
                        Else
                      </span>
                    </div>
                    <div className="text-muted mb-2" style={{ fontSize: '0.68rem' }}>
                      Executed when none of the conditions above match.
                    </div>
                    <div>
                      <label className="form-label text-muted mb-0.5 d-flex align-items-center justify-content-between" style={{ fontSize: '0.68rem', fontWeight: 600 }}>
                        <span>Name</span>
                        <span className="text-secondary" style={{ fontSize: '0.62rem', fontWeight: 400 }}>Visible in card button</span>
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={defaultBranch.name || 'Default Branch'}
                        onChange={(e) => handleUpdateDefaultBranch({ name: e.target.value })}
                        placeholder="Default Branch"
                        style={{ fontSize: '0.78rem' }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* DECISION NODE CONFIGURATION */}
        {(nodeType === 'decision' || nodeType === 'DECISION') && (
          <div className="pt-3 border-top mb-3">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="fw-bold small text-secondary">Condition Rules</span>
              <button
                onClick={() => {
                  const currentRules = data.rules || [];
                  handleDataChange('rules', [...currentRules, { field: 'interested', operator: 'equals', value: 'true' }]);
                }}
                className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold d-flex align-items-center gap-1"
                style={{ fontSize: '0.75rem' }}
              >
                <Plus size={12} /> Add Rule
              </button>
            </div>

            {(data.rules || []).map((rule, rIdx) => (
              <div key={rIdx} className="bg-light p-2 mb-2 rounded border position-relative">
                <button
                  onClick={() => {
                    const updated = data.rules.filter((_, idx) => idx !== rIdx);
                    handleDataChange('rules', updated);
                  }}
                  className="btn-close position-absolute top-0 end-0 m-2"
                  style={{ fontSize: '0.65rem' }}
                ></button>

                <div className="mb-1">
                  <label className="form-label text-muted mb-0" style={{ fontSize: '0.7rem' }}>Field</label>
                  <select
                    className="form-select form-select-sm"
                    value={rule.field || 'interested'}
                    onChange={(e) => {
                      const updated = [...data.rules];
                      updated[rIdx].field = e.target.value;
                      handleDataChange('rules', updated);
                    }}
                  >
                    <option value="interested">interested</option>
                    <option value="meaningful_conversation">meaningful_conversation</option>
                    <option value="appointment_booked">appointment_booked</option>
                    <option value="status">status</option>
                  </select>
                </div>

                <div className="mb-1">
                  <label className="form-label text-muted mb-0" style={{ fontSize: '0.7rem' }}>Operator</label>
                  <select
                    className="form-select form-select-sm"
                    value={rule.operator || 'equals'}
                    onChange={(e) => {
                      const updated = [...data.rules];
                      updated[rIdx].operator = e.target.value;
                      handleDataChange('rules', updated);
                    }}
                  >
                    <option value="equals">equals</option>
                    <option value="not_equals">not equals</option>
                    <option value="contains">contains</option>
                  </select>
                </div>

                <div>
                  <label className="form-label text-muted mb-0" style={{ fontSize: '0.7rem' }}>Value</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={rule.value || ''}
                    onChange={(e) => {
                      const updated = [...data.rules];
                      updated[rIdx].value = e.target.value;
                      handleDataChange('rules', updated);
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* DELAY / WAIT NODE CONFIGURATION */}
        {(nodeType === 'delay' || nodeType === 'DELAY' || nodeType === 'wait' || nodeType === 'WAIT') && (
          <div className="pt-3 border-top mb-3">
            <div className="mb-3">
              <label className="form-label small fw-bold text-secondary mb-1">
                Delay Type
              </label>
              <div className="btn-group w-100" role="group">
                <button
                  type="button"
                  className={`btn btn-sm ${data.delayMode === 'DYNAMIC_DATE' ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => handleDataChange('delayMode', 'DYNAMIC_DATE')}
                  style={{ fontSize: '0.75rem' }}
                >
                  <Calendar size={13} className="me-1" /> Dynamic Date
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${data.delayMode === 'FIXED' ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => handleDataChange('delayMode', 'FIXED')}
                  style={{ fontSize: '0.75rem' }}
                >
                  <Clock size={13} className="me-1" /> Fixed Duration
                </button>
              </div>
            </div>

            {data.delayMode === 'DYNAMIC_DATE' ? (
              <div className="p-3 bg-light border rounded-3 mb-3">
                <div className="mb-2">
                  <label className="form-label text-muted fw-semibold" style={{ fontSize: '0.72rem' }}>
                    Extracted Date Variable Key
                  </label>
                  <input
                    type="text"
                    className="form-control form-control-sm font-monospace"
                    value={data.dateVariableKey || 'appointment_date'}
                    onChange={(e) => handleDataChange('dateVariableKey', e.target.value)}
                    placeholder="e.g. appointment_date, callback_date"
                  />
                  <span className="text-muted small" style={{ fontSize: '0.68rem' }}>
                    Key extracted from post-call analysis (e.g. appointment_date)
                  </span>
                </div>

                <div className="row g-2 mb-2">
                  <div className="col-6">
                    <label className="form-label text-muted" style={{ fontSize: '0.72rem' }}>Relative Offset</label>
                    <select
                      className="form-select form-select-sm"
                      value={data.offsetDays ?? -1}
                      onChange={(e) => handleDataChange('offsetDays', parseInt(e.target.value, 10))}
                    >
                      <option value={-3}>-3 Days Before</option>
                      <option value={-2}>-2 Days Before</option>
                      <option value={-1}>-1 Day Before (Recommended)</option>
                      <option value={0}>0 Days (Same Day)</option>
                      <option value={1}>+1 Day After</option>
                      <option value={2}>+2 Days After</option>
                    </select>
                  </div>
                  <div className="col-6">
                    <label className="form-label text-muted" style={{ fontSize: '0.72rem' }}>Time of Day</label>
                    <input
                      type="time"
                      className="form-control form-control-sm"
                      value={data.executionTime || '09:00'}
                      onChange={(e) => handleDataChange('executionTime', e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label className="form-label text-muted" style={{ fontSize: '0.72rem' }}>If Variable Missing (Fallback)</label>
                  <div className="row g-2">
                    <div className="col-6">
                      <input
                        type="number"
                        min="1"
                        className="form-control form-control-sm"
                        value={data.fallbackDelay?.value || 1}
                        onChange={(e) => handleDataChange('fallbackDelay', {
                          ...data.fallbackDelay,
                          value: parseInt(e.target.value, 10) || 1
                        })}
                      />
                    </div>
                    <div className="col-6">
                      <select
                        className="form-select form-select-sm"
                        value={data.fallbackDelay?.type || 'HOURS'}
                        onChange={(e) => handleDataChange('fallbackDelay', {
                          ...data.fallbackDelay,
                          type: e.target.value
                        })}
                      >
                        <option value="MINUTES">Minutes</option>
                        <option value="HOURS">Hours</option>
                        <option value="DAYS">Days</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-light border rounded-3 mb-3">
                <label className="form-label text-muted fw-semibold" style={{ fontSize: '0.72rem' }}>Fixed Wait Interval</label>
                <div className="row g-2">
                  <div className="col-6">
                    <input
                      type="number"
                      min="1"
                      className="form-control form-control-sm"
                      value={data.fixedDelay?.value || 1}
                      onChange={(e) => handleDataChange('fixedDelay', {
                        ...data.fixedDelay,
                        value: parseInt(e.target.value, 10) || 1
                      })}
                    />
                  </div>
                  <div className="col-6">
                    <select
                      className="form-select form-select-sm"
                      value={data.fixedDelay?.type || 'DAYS'}
                      onChange={(e) => handleDataChange('fixedDelay', {
                        ...data.fixedDelay,
                        type: e.target.value
                      })}
                    >
                      <option value="MINUTES">Minutes</option>
                      <option value="HOURS">Hours</option>
                      <option value="DAYS">Days</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* END NODE CONFIGURATION */}
        {(nodeType === 'end' || nodeType === 'END') && (
          <div className="pt-3 border-top mb-3">
            <div className="mb-2">
              <label className="form-label small fw-bold text-secondary mb-1">
                Final Outcome Status
              </label>
              <input
                type="text"
                className="form-control form-control-sm text-success fw-bold bg-success-subtle border-success-subtle"
                value={data.outcome || ''}
                onChange={(e) => handleDataChange('outcome', e.target.value)}
                placeholder="e.g. Completed - Lead Qualified"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
