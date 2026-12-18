import { useState } from 'react';
import { ChevronDown, ChevronUp, MessageSquarePlus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { FEEDBACK_QUESTION_TYPES, getFeedbackPresets } from '../../config/useCaseBlueprints';

export default function FeedbackQuestionBuilder({
  useCase,
  questions = [],
  onChange,
  disabled = false
}) {
  // Expected Answer / Reply Guide panels stay hidden by default until explicitly opened
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const updateItem = (idx, patch) => {
    onChange(questions.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const addQuestion = () => {
    if (disabled) return;
    const id = `fb_custom_${Date.now()}`;
    onChange([
      ...questions,
      {
        id,
        type: 'yes_no',
        question: '',
        options: '',
        expectedAnswer: '',
        branchRule: '',
        required: false
      }
    ]);
  };

  const removeQuestion = (idx) => {
    if (disabled || questions.length <= 1) return;
    onChange(questions.filter((_, i) => i !== idx));
  };

  const resetPresets = () => {
    if (disabled) return;
    onChange(getFeedbackPresets(useCase));
    setExpandedIds(new Set());
  };

  return (
    <div className="aib-fb-builder">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
        <span className="small text-secondary">
          {questions.length} question{questions.length === 1 ? '' : 's'} configured
        </span>
        <button
          type="button"
          className="btn btn-link btn-sm p-0 text-decoration-none text-secondary d-inline-flex align-items-center gap-1"
          style={{ fontSize: '0.78rem' }}
          onClick={resetPresets}
          disabled={disabled}
        >
          <RotateCcw size={12} /> Reset to recommended presets
        </button>
      </div>

      <div className="d-grid gap-2">
        {questions.map((item, idx) => {
          const itemKey = item.id || `fb_${idx}`;
          const hasAnswerGuide = Boolean((item.expectedAnswer || '').trim() || (item.branchRule || '').trim());
          const isOpen = expandedIds.has(itemKey);

          return (
            <div key={itemKey} className="aib-fb-item">
              <div className="aib-fb-row">
                <span className="aib-fb-num">Q{idx + 1}</span>
                <select
                  className="form-select form-select-sm aib-fb-type"
                  value={item.type || 'open'}
                  onChange={(e) => updateItem(idx, { type: e.target.value })}
                  disabled={disabled}
                >
                  {FEEDBACK_QUESTION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  style={{ borderRadius: '9px' }}
                  placeholder="Enter feedback question to ask the customer..."
                  value={item.question || ''}
                  onChange={(e) => updateItem(idx, { question: e.target.value })}
                  disabled={disabled}
                />
                {questions.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-1 text-danger"
                    title="Remove question"
                    onClick={() => removeQuestion(idx)}
                    disabled={disabled}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>

              {item.type === 'choice' && (
                <div className="mt-2">
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    style={{ borderRadius: '9px' }}
                    placeholder="Comma-separated options, e.g. Washing, Advisor behavior, Billing clarity"
                    value={item.options || ''}
                    onChange={(e) => updateItem(idx, { options: e.target.value })}
                    disabled={disabled}
                  />
                </div>
              )}

              {/* Hidden-by-default toggle for Expected Answer & Reply Rule */}
              <div className="mt-2 d-flex align-items-center justify-content-between flex-wrap gap-2">
                <button
                  type="button"
                  className="aib-fb-toggle-btn"
                  onClick={() => toggleExpand(itemKey)}
                  disabled={disabled}
                >
                  <MessageSquarePlus size={13} />
                  <span>
                    {isOpen
                      ? 'Hide Answer / Reply Guide'
                      : hasAnswerGuide
                        ? 'Edit Answer / Reply Guide (configured)'
                        : '+ Add Expected Answer / Reply Guide (optional)'}
                  </span>
                  {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>

              {isOpen && (
                <div className="aib-fb-guide">
                  <div className="mb-2">
                    <label className="form-label small fw-semibold text-dark mb-1">
                      Approved Answer / Dealership Remedy (saved to Main Knowledge Base)
                    </label>
                    <textarea
                      rows={2}
                      className="form-control form-control-sm"
                      style={{ borderRadius: '9px' }}
                      placeholder="e.g. If customer mentions poor wash or unresolved issue, offer a free priority re-inspection within 48 hours."
                      value={item.expectedAnswer || ''}
                      onChange={(e) => updateItem(idx, { expectedAnswer: e.target.value })}
                      disabled={disabled}
                    />
                  </div>
                  <div>
                    <label className="form-label small fw-semibold text-dark mb-1">
                      Good vs Low-Score Handling Rule (kept in Short Script)
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      style={{ borderRadius: '9px' }}
                      placeholder="e.g. If rating <= 3 or No, apologize and escalate to Service Manager."
                      value={item.branchRule || ''}
                      onChange={(e) => updateItem(idx, { branchRule: e.target.value })}
                      disabled={disabled}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1 mt-2"
        style={{ borderRadius: '10px', fontWeight: 600 }}
        onClick={addQuestion}
        disabled={disabled}
      >
        <Plus size={14} /> Add Feedback Question
      </button>
    </div>
  );
}
