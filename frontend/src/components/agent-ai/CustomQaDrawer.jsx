import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';

export default function CustomQaDrawer({
  customQas = [],
  onChange,
  disabled = false
}) {
  // Hidden by default so it stays out of the way unless someone wants to add extra Q&As
  const [open, setOpen] = useState(false);

  const validCount = customQas.filter((item) => item.question?.trim() && item.answer?.trim()).length;

  const updateRow = (idx, patch) => {
    onChange(customQas.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const addRow = () => {
    if (disabled) return;
    if (!open) setOpen(true);
    onChange([...customQas, { id: `qa_${Date.now()}`, question: '', answer: '' }]);
  };

  const removeRow = (idx) => {
    if (disabled) return;
    onChange(customQas.filter((_, i) => i !== idx));
  };

  return (
    <div className="aib-step2-card aib-drawer-card">
      <button
        type="button"
        className="aib-drawer-header"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <span className="d-flex align-items-center gap-2">
          <span className="aib-section-badge" style={{ marginTop: 0 }}>
            <BookOpen size={15} />
          </span>
          <span className="text-start">
            <span className="aib-section-title d-block" style={{ fontSize: '0.94rem' }}>
              + Add Extra Questions &amp; Answers / Special Knowledge (Optional)
            </span>
            <span className="aib-section-desc d-block">
              Hidden by default — expand only if you want to feed extra custom Q&amp;As into the Main Knowledge Base.
            </span>
          </span>
        </span>
        <span className="d-inline-flex align-items-center gap-2">
          {validCount > 0 && (
            <span className="badge rounded-pill" style={{ background: '#FFF7ED', color: '#C2410C', border: '1px solid #FED7AA' }}>
              {validCount} added
            </span>
          )}
          {open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </span>
      </button>

      {open && (
        <div className="mt-3 pt-3" style={{ borderTop: '1px solid #f1f5f9' }}>
          {customQas.length === 0 ? (
            <p className="text-secondary small mb-2">
              No custom Q&amp;As added yet. Add customer questions and approved dealership answers below — they will be chunked into your Knowledge Base automatically.
            </p>
          ) : (
            <div className="d-grid gap-2 mb-3">
              {customQas.map((row, idx) => (
                <div key={row.id || idx} className="aib-qa-row">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="small fw-semibold text-dark">Custom Q&amp;A #{idx + 1}</span>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-danger text-decoration-none d-inline-flex align-items-center gap-1"
                      style={{ fontSize: '0.76rem' }}
                      onClick={() => removeRow(idx)}
                      disabled={disabled}
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  </div>
                  <input
                    type="text"
                    className="form-control form-control-sm mb-2"
                    style={{ borderRadius: '9px' }}
                    placeholder="Customer question (e.g. Do you accept old bikes with active loan?)"
                    value={row.question || ''}
                    onChange={(e) => updateRow(idx, { question: e.target.value })}
                    disabled={disabled}
                  />
                  <textarea
                    rows={2}
                    className="form-control form-control-sm"
                    style={{ borderRadius: '9px' }}
                    placeholder="Exact approved answer for the voice agent to speak from Knowledge Base..."
                    value={row.answer || ''}
                    onChange={(e) => updateRow(idx, { answer: e.target.value })}
                    disabled={disabled}
                  />
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
            style={{ borderRadius: '10px', fontWeight: 600 }}
            onClick={addRow}
            disabled={disabled}
          >
            <Plus size={14} /> Add Q&amp;A Pair
          </button>
        </div>
      )}
    </div>
  );
}
