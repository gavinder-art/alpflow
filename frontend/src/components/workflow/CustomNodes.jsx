import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { 
  Play, 
  PhoneCall, 
  GitBranch, 
  Sliders, 
  FileSpreadsheet, 
  Globe, 
  CheckCircle2, 
  Bot,
  Calendar,
  Clock
} from 'lucide-react';

const NodeContainer = ({ selected, children, borderColor = '#EE5C06', minWidth, maxWidth }) => (
  <div 
    className="bg-white rounded-3 shadow-sm border transition-all"
    style={{
      minWidth: minWidth || '210px',
      maxWidth: maxWidth || '250px',
      borderColor: selected ? borderColor : '#e2e8f0',
      borderWidth: selected ? '2px' : '1px',
      boxShadow: selected 
        ? `0 0 0 3px ${borderColor}33, 0 8px 18px -4px rgba(0, 0, 0, 0.08)` 
        : '0 4px 12px rgba(15, 23, 42, 0.04)',
      fontFamily: 'Inter, system-ui, sans-serif',
      borderRadius: '12px'
    }}
  >
    {children}
  </div>
);

// 1. START NODE (Trigger)
export const StartNode = memo(({ data, selected }) => {
  return (
    <NodeContainer selected={selected} borderColor="#10b981">
      <div 
        className="p-2 px-3 text-white d-flex align-items-center justify-content-between"
        style={{ background: 'linear-gradient(135deg, #059669, #10b981)', borderTopLeftRadius: '11px', borderTopRightRadius: '11px' }}
      >
        <div className="d-flex align-items-center gap-2">
          <Play size={13} className="text-white fill-white" />
          <span className="fw-bold text-uppercase" style={{ fontSize: '0.72rem', letterSpacing: '0.5px' }}>
            Trigger
          </span>
        </div>
      </div>

      <div className="p-3 bg-white" style={{ borderBottomLeftRadius: '11px', borderBottomRightRadius: '11px' }}>
        <div className="fw-bold text-dark text-truncate" style={{ fontSize: '0.85rem' }}>
          {data?.label || 'Start Entry Point'}
        </div>
        <div className="text-secondary text-truncate mt-1" style={{ fontSize: '0.75rem', color: '#64748b' }}>
          {data?.triggerType === 'WEBHOOK' ? 'Incoming Webhook' : 'Campaign Entry'}
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        id="out"
        style={{
          backgroundColor: '#10b981',
          right: '-6px'
        }}
      />
    </NodeContainer>
  );
});

// 2. CALL AGENT NODE (Primary Alpever Brand Node)
export const AgentNode = memo(({ data, selected }) => {
  const agentName = data?.agentName || (data?.agent_id ? 'Assigned Agent' : 'Unassigned Agent');
  const retryEnabled = data?.retryConfig?.retry_enabled ?? true;
  const maxRetries = data?.retryConfig?.retry_max || 3;
  const retryInterval = data?.retryConfig?.retry_delay?.value ?? 30;
  const branchingEnabled = Boolean(data?.branchingEnabled);

  // Dynamic schedule timing calculations
  const offset = data?.offsetDays !== undefined ? Number(data.offsetDays) : -1;
  const offsetStr = offset === 0 ? '0d' : (offset > 0 ? `+${offset}d` : `${offset}d`);

  // Fixed delay timing calculations
  const fixedVal = data?.fixedDelay?.value ?? 1;
  const fixedType = String(data?.fixedDelay?.type || 'DAYS').toUpperCase();
  const fixedDelayText = fixedType === 'MINUTES' 
    ? `${fixedVal}m` 
    : fixedType === 'HOURS' 
    ? `${fixedVal}h` 
    : `${fixedVal}d`;

  // Conditions list:
  const conditions = (Array.isArray(data?.conditions) && data.conditions.length > 0)
    ? data.conditions
    : [
        {
          id: 'cond_default_interest',
          name: data?.yesBranchLabel || 'If Interest Confirmed',
          label: data?.yesBranchLabel || 'If Interest Confirmed',
          entityName: 'interested',
          operator: 'equals',
          value: 'true',
          color: '#10b981',
          handleBg: '#10B981',
          bg: '#ecfdf5',
          border: '#a7f3d0',
          text: '#047857'
        },
        {
          id: 'cond_default_followup',
          name: 'If Wants Follow-up',
          label: 'If Wants Follow-up',
          entityName: 'appointment_booked',
          operator: 'equals',
          value: 'yes',
          color: '#6366f1',
          handleBg: '#6366F1',
          bg: '#eff6ff',
          border: '#bfdbfe',
          text: '#4338ca'
        },
        {
          id: 'out_default',
          name: data?.noBranchLabel || 'Default Branch',
          label: data?.noBranchLabel || 'Default Branch',
          color: '#64748b',
          handleBg: '#64748B',
          bg: '#f8fafc',
          border: '#e2e8f0',
          text: '#334155',
          isDefault: true
        }
      ];

  return (
    <NodeContainer 
      selected={selected} 
      borderColor="#EE5C06"
      minWidth={branchingEnabled ? '290px' : '240px'}
      maxWidth={branchingEnabled ? '330px' : '275px'}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        style={{
          backgroundColor: '#EE5C06',
          left: '-6px',
          width: '10px',
          height: '10px',
          border: '2px solid #ffffff'
        }}
      />

      <div 
        className="text-white d-flex align-items-center justify-content-between"
        style={{ 
          background: 'linear-gradient(135deg, #EE5C06, #ea580c)', 
          borderTopLeftRadius: '11px', 
          borderTopRightRadius: '11px',
          minHeight: '42px',
          padding: '10px 14px'
        }}
      >
        <div className="d-flex align-items-center gap-2 min-w-0">
          <PhoneCall size={13.5} className="text-white flex-shrink-0" />
          <span className="fw-bold text-uppercase text-truncate" style={{ fontSize: '0.74rem', letterSpacing: '0.5px' }}>
            Call Agent
          </span>
        </div>
        {branchingEnabled && (
          <span className="badge bg-white text-dark rounded-pill px-2.5 d-flex align-items-center gap-1 shadow-sm flex-shrink-0 ms-1" style={{ fontSize: '0.62rem', fontWeight: 600, padding: '3px 8px' }}>
            <GitBranch size={10} className="text-warning" /> Branching
          </span>
        )}
      </div>

      <div 
        className="bg-white" 
        style={{ 
          padding: '12px 14px', 
          borderBottomLeftRadius: '11px', 
          borderBottomRightRadius: '11px' 
        }}
      >
        {/* Step Title / Label */}
        <div className="fw-bold text-dark text-truncate mb-1" style={{ fontSize: '0.84rem', lineHeight: '1.25' }}>
          {data?.label || 'Call Agent Step'}
        </div>

        {/* Name Row */}
        <div className="d-flex align-items-center gap-1.5 mb-2" style={{ color: '#ea580c' }}>
          <Bot size={13.5} className="flex-shrink-0" />
          <span className="fw-semibold text-truncate" style={{ fontSize: '0.78rem' }}>
            {agentName}
          </span>
        </div>

        {/* Dynamic Date Wait Pill */}
        {data?.scheduleTiming === 'DYNAMIC_DATE' && (
          <div 
            className="mb-2 p-1 px-2 border rounded d-flex align-items-center gap-1.5" 
            style={{ 
              fontSize: '0.68rem', 
              backgroundColor: '#f3e8ff', 
              borderColor: '#e9d5ff', 
              color: '#7e22ce',
              borderRadius: '6px'
            }}
            title={`Dynamic Wait: ${data.dateVariableKey || 'appointment_date'} (${offsetStr})${data.executionTime ? ` @ ${data.executionTime}` : ''}`}
          >
            <Calendar size={11.5} className="flex-shrink-0" style={{ color: '#7e22ce' }} />
            <span className="text-truncate fw-medium">
              Wait: {data.dateVariableKey || 'appointment_date'} {offsetStr}
            </span>
          </div>
        )}

        {/* Fixed Delay Wait Pill */}
        {data?.scheduleTiming === 'FIXED' && (
          <div 
            className="mb-2 p-1 px-2 border rounded d-flex align-items-center gap-1.5" 
            style={{ 
              fontSize: '0.68rem', 
              backgroundColor: '#f3e8ff', 
              borderColor: '#e9d5ff', 
              color: '#7e22ce',
              borderRadius: '6px'
            }}
            title={`Fixed Delay: Wait ${fixedVal} ${fixedType.toLowerCase()}`}
          >
            <Clock size={11.5} className="flex-shrink-0" style={{ color: '#7e22ce' }} />
            <span className="text-truncate fw-medium">
              Wait: {fixedDelayText}
            </span>
          </div>
        )}

        {/* Retry & Branching Footer */}
        <div className="d-flex align-items-center justify-content-between pt-2 border-top text-secondary" style={{ fontSize: '0.68rem', color: '#64748b', borderColor: '#f1f5f9' }}>
          <span>Retry: {retryEnabled ? `Max ${maxRetries}x` : 'Off'}</span>
          {branchingEnabled ? (
            <span className="text-amber-600 fw-semibold" style={{ color: '#d97706' }}>
              {conditions.length} Branch(es)
            </span>
          ) : (
            <span>{retryInterval}m int.</span>
          )}
        </div>

        {/* Condition Bottom Buttons */}
        {branchingEnabled && (
          <div className="mt-2 pt-1 d-flex flex-column" style={{ gap: '6px' }}>
            {conditions.map((cond, cIdx) => {
              const displayName = cond.name || cond.label || (cond.isDefault ? 'Default Branch' : `Branch ${cIdx + 1}`);
              const branchColor = cond.color || (cond.isDefault ? '#64748b' : '#10b981');
              const branchBg = cond.bg || (cond.isDefault ? '#f8fafc' : '#ecfdf5');
              const branchBorder = cond.border || (cond.isDefault ? '#e2e8f0' : '#a7f3d0');
              const branchText = cond.text || (cond.isDefault ? '#334155' : '#047857');

              return (
                <div
                  key={cond.id || cIdx}
                  className="position-relative d-flex align-items-center"
                  style={{
                    minHeight: '32px',
                    padding: '6px 12px',
                    backgroundColor: branchBg,
                    border: `1.5px solid ${branchBorder}`,
                    color: branchText,
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    borderRadius: '7px',
                    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)'
                  }}
                >
                  <span className="text-truncate pe-2">{displayName}</span>

                  {/* Dedicated Condition Output Handle */}
                  <Handle
                    type="source"
                    position={Position.Right}
                    id={cond.id}
                    style={{
                      right: '-21px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: '10px',
                      height: '10px',
                      backgroundColor: cond.handleBg || branchColor,
                      border: '2px solid #ffffff',
                      boxShadow: `0 0 0 2px ${branchColor}40`,
                      zIndex: 10
                    }}
                    title={`Branch: ${displayName}`}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!branchingEnabled && (
        <Handle
          type="source"
          position={Position.Right}
          id="out"
          style={{
            backgroundColor: '#EE5C06',
            right: '-6px',
            width: '10px',
            height: '10px',
            border: '2px solid #ffffff'
          }}
        />
      )}
    </NodeContainer>
  );
});

// 3. DECISION NODE
export const DecisionNode = memo(({ data, selected }) => {
  const rulesCount = data?.rules?.length || 0;

  return (
    <NodeContainer selected={selected} borderColor="#f59e0b">
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        style={{
          backgroundColor: '#f59e0b',
          left: '-6px'
        }}
      />

      <div 
        className="p-2 px-3 text-white d-flex align-items-center"
        style={{ background: 'linear-gradient(135deg, #d97706, #f59e0b)', borderTopLeftRadius: '11px', borderTopRightRadius: '11px' }}
      >
        <div className="d-flex align-items-center gap-2">
          <GitBranch size={13} className="text-white" />
          <span className="fw-bold text-uppercase" style={{ fontSize: '0.72rem', letterSpacing: '0.5px' }}>
            Decision
          </span>
        </div>
      </div>

      <div className="p-3 bg-white" style={{ borderBottomLeftRadius: '11px', borderBottomRightRadius: '11px' }}>
        <div className="fw-bold text-dark text-truncate mb-1" style={{ fontSize: '0.85rem' }}>
          {data?.label || 'Condition Rules'}
        </div>
        <div className="text-secondary small" style={{ fontSize: '0.75rem', color: '#64748b' }}>
          {rulesCount > 0 ? `${rulesCount} rule condition(s) set` : 'Evaluates Call Result'}
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        id="out"
        style={{
          backgroundColor: '#f59e0b',
          right: '-6px'
        }}
      />
    </NodeContainer>
  );
});

// 4. VARIABLE NODE
export const VariableNode = memo(({ data, selected }) => {
  return (
    <NodeContainer selected={selected} borderColor="#3b82f6">
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        style={{
          backgroundColor: '#3b82f6',
          left: '-6px'
        }}
      />

      <div 
        className="p-2 px-3 text-white d-flex align-items-center"
        style={{ background: 'linear-gradient(135deg, #2563eb, #3b82f6)', borderTopLeftRadius: '11px', borderTopRightRadius: '11px' }}
      >
        <div className="d-flex align-items-center gap-2">
          <Sliders size={13} className="text-white" />
          <span className="fw-bold text-uppercase" style={{ fontSize: '0.72rem', letterSpacing: '0.5px' }}>
            Set Variables
          </span>
        </div>
      </div>

      <div className="p-3 bg-white" style={{ borderBottomLeftRadius: '11px', borderBottomRightRadius: '11px' }}>
        <div className="fw-bold text-dark text-truncate" style={{ fontSize: '0.85rem' }}>
          {data?.label || 'Configure Variables'}
        </div>
        <div className="text-secondary small mt-1" style={{ fontSize: '0.75rem', color: '#64748b' }}>
          {data?.variables?.length ? `${data.variables.length} custom param(s)` : 'Context & Data'}
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        id="out"
        style={{
          backgroundColor: '#3b82f6',
          right: '-6px'
        }}
      />
    </NodeContainer>
  );
});

// 5. INTEGRATION NODE
export const IntegrationNode = memo(({ data, selected }) => {
  const isSheet = data?.service === 'GOOGLE_SHEETS';

  return (
    <NodeContainer selected={selected} borderColor={isSheet ? '#10b981' : '#8b5cf6'}>
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        style={{
          backgroundColor: isSheet ? '#10b981' : '#8b5cf6',
          left: '-6px'
        }}
      />

      <div 
        className="p-2 px-3 text-white d-flex align-items-center"
        style={{ background: isSheet ? 'linear-gradient(135deg, #047857, #10b981)' : 'linear-gradient(135deg, #7c3aed, #8b5cf6)', borderTopLeftRadius: '11px', borderTopRightRadius: '11px' }}
      >
        <div className="d-flex align-items-center gap-2">
          {isSheet ? <FileSpreadsheet size={13} className="text-white" /> : <Globe size={13} className="text-white" />}
          <span className="fw-bold text-uppercase" style={{ fontSize: '0.72rem', letterSpacing: '0.5px' }}>
            {isSheet ? 'Google Sheets' : 'API Webhook'}
          </span>
        </div>
      </div>

      <div className="p-3 bg-white" style={{ borderBottomLeftRadius: '11px', borderBottomRightRadius: '11px' }}>
        <div className="fw-bold text-dark text-truncate" style={{ fontSize: '0.85rem' }}>
          {data?.label || (isSheet ? 'Append Sheet Row' : 'Send Webhook')}
        </div>
        <div className="text-secondary small mt-1 text-truncate" style={{ fontSize: '0.75rem', color: '#64748b' }}>
          {isSheet ? (data?.sheetName || 'Row Logger') : (data?.url || 'POST Endpoint')}
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        id="out"
        style={{
          backgroundColor: isSheet ? '#10b981' : '#8b5cf6',
          right: '-6px'
        }}
      />
    </NodeContainer>
  );
});

// 6. END NODE
export const EndNode = memo(({ data, selected }) => {
  return (
    <NodeContainer selected={selected} borderColor="#ef4444">
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        style={{
          backgroundColor: '#ef4444',
          left: '-6px'
        }}
      />

      <div 
        className="p-2 px-3 text-white d-flex align-items-center"
        style={{ background: 'linear-gradient(135deg, #dc2626, #ef4444)', borderTopLeftRadius: '11px', borderTopRightRadius: '11px' }}
      >
        <div className="d-flex align-items-center gap-2">
          <CheckCircle2 size={13} className="text-white" />
          <span className="fw-bold text-uppercase" style={{ fontSize: '0.72rem', letterSpacing: '0.5px' }}>
            End Flow
          </span>
        </div>
      </div>

      <div className="p-3 bg-white" style={{ borderBottomLeftRadius: '11px', borderBottomRightRadius: '11px' }}>
        <div className="fw-bold text-dark text-truncate mb-1" style={{ fontSize: '0.85rem' }}>
          {data?.label || 'End Workflow'}
        </div>
        <div className="text-success fw-semibold small text-truncate" style={{ fontSize: '0.75rem' }}>
          Outcome: {data?.outcome || 'Workflow Completed'}
        </div>
      </div>
    </NodeContainer>
  );
});

// 7. DELAY / WAIT NODE
export const DelayNode = memo(({ data, selected }) => {
  const isDynamic = data?.delayMode === 'DYNAMIC_DATE';
  const varKey = data?.dateVariableKey || 'appointment_date';
  const offset = Number(data?.offsetDays) || 0;
  const offsetStr = offset === 0 ? 'Same Day' : (offset < 0 ? `${offset} Day(s)` : `+${offset} Day(s)`);
  const execTime = data?.executionTime ? `@ ${data.executionTime}` : '';

  return (
    <NodeContainer selected={selected} borderColor="#8b5cf6">
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        style={{
          backgroundColor: '#8b5cf6',
          left: '-6px'
        }}
      />

      <div 
        className="p-2 px-3 text-white d-flex align-items-center justify-content-between"
        style={{ background: 'linear-gradient(135deg, #7c3aed, #8b5cf6)', borderTopLeftRadius: '11px', borderTopRightRadius: '11px' }}
      >
        <div className="d-flex align-items-center gap-2">
          {isDynamic ? <Calendar size={13} className="text-white" /> : <Clock size={13} className="text-white" />}
          <span className="fw-bold text-uppercase" style={{ fontSize: '0.72rem', letterSpacing: '0.5px' }}>
            {isDynamic ? 'Dynamic Date Wait' : 'Fixed Delay'}
          </span>
        </div>
      </div>

      <div className="p-3 bg-white" style={{ borderBottomLeftRadius: '11px', borderBottomRightRadius: '11px' }}>
        <div className="fw-bold text-dark text-truncate mb-1" style={{ fontSize: '0.85rem' }}>
          {data?.label || (isDynamic ? 'Dynamic Scheduled Wait' : 'Fixed Wait')}
        </div>
        {isDynamic ? (
          <div className="text-secondary small" style={{ fontSize: '0.75rem', color: '#64748b' }}>
            <span className="badge bg-purple-subtle text-purple border border-purple-subtle px-1.5 py-0.5 rounded me-1" style={{ fontSize: '0.68rem', backgroundColor: '#f3e8ff', color: '#7e22ce' }}>
              {varKey}
            </span>
            <span>{offsetStr} {execTime}</span>
          </div>
        ) : (
          <div className="text-secondary small" style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Wait {data?.fixedDelay?.value || 1} {String(data?.fixedDelay?.type || 'DAYS').toLowerCase()}
          </div>
        )}
      </div>

      <Handle
        type="source"
        position={Position.Right}
        id="out"
        style={{
          backgroundColor: '#8b5cf6',
          right: '-6px'
        }}
      />
    </NodeContainer>
  );
});

export const nodeTypes = {
  start: StartNode,
  agent: AgentNode,
  decision: DecisionNode,
  variable: VariableNode,
  integration: IntegrationNode,
  delay: DelayNode,
  wait: DelayNode,
  end: EndNode,
  START: StartNode,
  AGENT: AgentNode,
  DECISION: DecisionNode,
  VARIABLE: VariableNode,
  INTEGRATION: IntegrationNode,
  DELAY: DelayNode,
  WAIT: DelayNode,
  END: EndNode
};
