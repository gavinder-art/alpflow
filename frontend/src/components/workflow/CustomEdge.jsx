import React, { useState } from 'react';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath } from '@xyflow/react';
import { X, Trash2, Edit2, Check } from 'lucide-react';

export function CustomEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  label,
  selected,
  data
}) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 8
  });

  const [showMenu, setShowMenu] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [labelText, setLabelText] = useState(label || 'Next');

  const handleDelete = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (data?.onDeleteEdge) {
      data.onDeleteEdge(id);
    }
  };

  const handleSaveLabel = (e) => {
    e.stopPropagation();
    setIsEditing(false);
    if (data?.onUpdateLabel) {
      data.onUpdateLabel(id, labelText);
    }
  };

  const handleBadgeClick = (e) => {
    e.stopPropagation();
    setShowMenu(!showMenu);
  };

  // Show delete cross ONLY when edge or connected node is selected, or on hover/menu open
  const showDeleteCross = Boolean(selected || showMenu || isHovered || data?.isNodeSelected);

  return (
    <>
      <BaseEdge 
        path={edgePath} 
        markerEnd={markerEnd} 
        style={{
          ...style,
          stroke: (selected || showDeleteCross) ? '#EE5C06' : (style.stroke || '#cbd5e1'),
          strokeWidth: (selected || showDeleteCross) ? 3 : 2,
          cursor: 'pointer'
        }} 
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
            zIndex: selected || showMenu || showDeleteCross ? 1005 : 1000
          }}
          className="nodrag nopan"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {/* Edge Label Badge */}
          <div 
            onClick={handleBadgeClick}
            className="d-flex align-items-center gap-1.5 bg-white border rounded-pill px-2.5 py-1 shadow-sm position-relative"
            style={{
              borderColor: showDeleteCross ? '#EE5C06' : '#cbd5e1',
              boxShadow: showDeleteCross 
                ? '0 0 0 2.5px rgba(238, 92, 6, 0.2), 0 4px 12px rgba(0,0,0,0.08)' 
                : '0 2px 5px rgba(0,0,0,0.05)',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: showDeleteCross ? '#1e293b' : '#475569',
              cursor: 'pointer',
              userSelect: 'none',
              transition: 'all 0.15s ease-in-out'
            }}
            title="Click to manage branch options"
          >
            <span>{label || 'Next'}</span>

            {/* Quick 1-Click Delete Button - ONLY shown when node/edge clicked or hovered */}
            {showDeleteCross && (
              <button
                type="button"
                onClick={handleDelete}
                className="btn btn-sm p-0 text-danger d-flex align-items-center justify-content-center rounded-circle ms-1 animate-fade-in"
                style={{
                  width: '18px',
                  height: '18px',
                  backgroundColor: '#fee2e2',
                  border: '1px solid #fca5a5',
                  transition: 'all 0.15s ease',
                  cursor: 'pointer'
                }}
                title="Delete Branch Connection"
              >
                <X size={11} className="text-danger" />
              </button>
            )}
          </div>

          {/* Interactive Popover Menu when clicked */}
          {(showMenu || selected) && (
            <div 
              className="position-absolute bg-white border rounded-3 shadow-lg p-2.5 d-flex flex-column gap-2"
              style={{
                top: '110%',
                left: '50%',
                transform: 'translateX(-50%)',
                width: '210px',
                borderColor: '#EE5C06',
                zIndex: 1010
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="d-flex justify-content-between align-items-center pb-1 border-bottom">
                <span className="fw-bold text-dark" style={{ fontSize: '0.72rem' }}>Branch Connection</span>
                <button 
                  type="button" 
                  className="btn-close" 
                  style={{ fontSize: '0.6rem' }}
                  onClick={() => setShowMenu(false)}
                ></button>
              </div>

              {/* Edit Label Input */}
              {isEditing ? (
                <div className="d-flex align-items-center gap-1">
                  <input
                    type="text"
                    className="form-control form-control-sm py-0 px-2"
                    style={{ fontSize: '0.75rem', height: '26px' }}
                    value={labelText}
                    onChange={(e) => setLabelText(e.target.value)}
                    autoFocus
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary py-0 px-2 d-flex align-items-center justify-content-center"
                    style={{ height: '26px', backgroundColor: '#EE5C06', borderColor: '#EE5C06' }}
                    onClick={handleSaveLabel}
                  >
                    <Check size={12} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="btn btn-light btn-sm d-flex align-items-center justify-content-start gap-2 py-1 text-secondary"
                  style={{ fontSize: '0.75rem', borderRadius: '6px' }}
                >
                  <Edit2 size={12} />
                  <span>Rename Label ({label || 'Next'})</span>
                </button>
              )}

              {/* Delete Connection Action */}
              <button
                type="button"
                onClick={handleDelete}
                className="btn btn-outline-danger btn-sm d-flex align-items-center justify-content-center gap-2 py-1"
                style={{ fontSize: '0.75rem', borderRadius: '6px', backgroundColor: '#fff5f5' }}
              >
                <Trash2 size={13} />
                <span className="fw-semibold">Delete Connection</span>
              </button>
            </div>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const edgeTypes = {
  customSmoothStep: CustomEdge,
  smoothstep: CustomEdge
};
