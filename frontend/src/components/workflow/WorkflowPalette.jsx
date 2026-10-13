import React, { useState } from 'react';
import {
  Play,
  PhoneCall,
  GitBranch,
  CheckCircle2,
  GripVertical,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

const paletteItems = [
  {
    category: 'Triggers',
    items: [
      {
        type: 'start',
        label: 'Start Entry Point',
        desc: 'Initial entry point for campaigns',
        icon: Play,
        color: '#10b981',
        bg: '#ecfdf5',
        data: { label: 'Start Entry Point', triggerType: 'CAMPAIGN' }
      }
    ]
  },
  {
    category: 'Telephony & AI Agents',
    items: [
      {
        type: 'agent',
        label: 'Call Agent Step',
        desc: 'Executes phone call via Call Agent',
        icon: PhoneCall,
        color: '#EE5C06',
        bg: '#fff5eb',
        data: {
          label: 'Call Agent Step',
          agent_id: '',
          retryConfig: {
            retry_enabled: true,
            retry_max: 1,
            retry_delay: { value: 30, type: 'MINUTES' },
            retry_conditions: ['NO_ANSWER', 'BUSY'],
            after_max_attempts: 'END'
          }
        }
      }
    ]
  },
  {
    category: 'Outcomes',
    items: [
      {
        type: 'end',
        label: 'End Flow',
        desc: 'Marks workflow execution complete',
        icon: CheckCircle2,
        color: '#ef4444',
        bg: '#fef2f2',
        data: {
          label: 'End Workflow',
          outcome: 'Workflow Completed'
        }
      }
    ]
  }
];

export function WorkflowPalette({ onAddNode }) {
  const [isCollapsed, setIsCollapsed] = useState(false);

  const onDragStart = (event, nodeType, itemData) => {
    event.dataTransfer.setData('application/reactflow/type', nodeType);
    event.dataTransfer.setData('application/reactflow/data', JSON.stringify(itemData));
    event.dataTransfer.effectAllowed = 'move';
  };

  if (isCollapsed) {
    return (
      <div className="wf-sidebar collapsed" style={{ width: '46px', minWidth: '46px', transition: 'all 0.25s ease', backgroundColor: '#f8fafc', borderRight: '1px solid #e2e8f0' }}>
        <div className="d-flex flex-column align-items-center py-3 gap-3">
          <button
            type="button"
            className="btn btn-sm btn-white border shadow-sm p-1.5 d-flex align-items-center justify-content-center"
            style={{ borderRadius: '8px', cursor: 'pointer', backgroundColor: '#ffffff' }}
            title="Open Node Palette"
            onClick={() => setIsCollapsed(false)}
          >
            <ChevronRight size={18} className="text-primary" />
          </button>
          <div
            onClick={() => setIsCollapsed(false)}
            style={{
              writingMode: 'vertical-rl',
              transform: 'rotate(180deg)',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              color: '#64748b',
              cursor: 'pointer',
              textTransform: 'uppercase'
            }}
          >
            Node Palette
          </div>
        </div>
      </div>
    );
  }

  return (
    <div 
      className="wf-sidebar" 
      style={{ width: '250px', minWidth: '250px', transition: 'all 0.25s ease' }}
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <div className="wf-sidebar-body">
        {paletteItems.map((cat, idx) => (
          <div key={idx}>
            <div className={`d-flex align-items-center justify-content-between ${idx === 0 ? 'mb-2' : 'mt-3 mb-2'}`}>
              <div className="wf-category-title m-0">
                {cat.category}
              </div>
              {idx === 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-light border p-1 d-flex align-items-center justify-content-center"
                  style={{ borderRadius: '6px', cursor: 'pointer', width: '24px', height: '24px' }}
                  title="Collapse Node Palette"
                  onClick={() => setIsCollapsed(true)}
                >
                  <ChevronLeft size={16} className="text-secondary" />
                </button>
              )}
            </div>
            <div>
              {cat.items.map((item, iIdx) => {
                const IconComponent = item.icon;

                return (
                  <div
                    key={iIdx}
                    draggable
                    onDragStart={(e) => onDragStart(e, item.type, item.data)}
                    onClick={() => onAddNode(item.type, item.data)}
                    className="wf-palette-card"
                  >
                    <div className="d-flex align-items-center gap-2 overflow-hidden">
                      <div
                        className="wf-palette-icon"
                        style={{ backgroundColor: item.bg, color: item.color }}
                      >
                        <IconComponent size={15} />
                      </div>
                      <div className="text-truncate">
                        <div className="fw-semibold text-dark text-truncate" style={{ fontSize: '0.8rem' }}>
                          {item.label}
                        </div>
                        <div className="text-secondary text-truncate" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          {item.desc}
                        </div>
                      </div>
                    </div>

                    <div className="text-secondary ms-1">
                      <GripVertical size={14} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
