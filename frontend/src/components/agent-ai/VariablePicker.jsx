import { useMemo, useState } from 'react';
import { Braces, Download, Plus, Check, X } from 'lucide-react';
import {
  AUTOMOTIVE_VARIABLE_LIBRARY,
  USE_CASE_VARIABLE_DEFAULTS,
  normalizeVariableKey
} from '../../config/useCaseBlueprints';

const CATEGORIES = [
  { id: 'Recommended', label: 'Recommended' },
  { id: 'All', label: 'All Fields' },
  { id: 'Vehicle', label: 'Vehicle' },
  { id: 'Service', label: 'Service' },
  { id: 'Sales', label: 'Sales' },
  { id: 'Insurance', label: 'Insurance' },
  { id: 'Feedback & Location', label: 'Location & Advisor' }
];

export default function VariablePicker({
  useCase = '',
  variables = [],
  onChange,
  disabled = false
}) {
  const [activeCategory, setActiveCategory] = useState('Recommended');
  const [showCustomRow, setShowCustomRow] = useState(false);
  const [customLabel, setCustomLabel] = useState('');

  const recommendedKeys = useMemo(
    () => new Set(USE_CASE_VARIABLE_DEFAULTS[useCase] || USE_CASE_VARIABLE_DEFAULTS.Other),
    [useCase]
  );

  const selectedList = useMemo(
    () => (Array.isArray(variables) ? variables : []),
    [variables]
  );
  const selectedKeySet = useMemo(
    () => new Set(selectedList.map(v => v.key)),
    [selectedList]
  );
  const libraryKeySet = useMemo(
    () => new Set(AUTOMOTIVE_VARIABLE_LIBRARY.map(v => v.key)),
    []
  );
  const customSelected = useMemo(
    () => selectedList.filter(v => !libraryKeySet.has(v.key)),
    [selectedList, libraryKeySet]
  );

  const syncNext = (nextVars) => {
    const cleanCols = [
      'Customer Name',
      'Mobile Number',
      ...nextVars.map(v => v.label).filter(Boolean)
    ];
    onChange({
      variables: nextVars,
      dataColumns: [...new Set(cleanCols)]
    });
  };

  const togglePreset = (preset) => {
    if (disabled) return;
    if (selectedKeySet.has(preset.key)) {
      syncNext(selectedList.filter(v => v.key !== preset.key));
    } else {
      syncNext([
        ...selectedList,
        {
          key: preset.key,
          label: preset.label,
          category: preset.category,
          sampleValue: preset.sampleValue,
          usageHint: preset.usageHint,
          fallbackText: preset.fallbackText,
          useInGreeting: false
        }
      ]);
    }
  };

  const addCustomVariable = () => {
    const cleanLabel = customLabel.replace(/[{}]/g, '').trim();
    const key = normalizeVariableKey(cleanLabel);
    if (!cleanLabel || !key || key === 'customer_name' || key === 'mobile_number') return;
    if (selectedKeySet.has(key)) {
      setCustomLabel('');
      setShowCustomRow(false);
      return;
    }
    syncNext([
      ...selectedList,
      {
        key,
        label: cleanLabel.slice(0, 60),
        category: 'Custom',
        sampleValue: 'Sample Value',
        usageHint: `Reference ${cleanLabel} from Active Call Context naturally in the conversation.`,
        fallbackText: 'confirm with customer if blank',
        useInGreeting: false
      }
    ]);
    setCustomLabel('');
    setShowCustomRow(false);
  };

  const downloadCsvHeaders = () => {
    const cols = ['Customer Name', 'Mobile Number', ...selectedList.map(v => v.label).filter(Boolean)];
    const uniqueCols = [...new Set(cols)];
    const csvLine = uniqueCols.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',') + '\n';
    const blob = new Blob([csvLine], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${normalizeVariableKey(useCase || 'campaign') || 'campaign'}_headers.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const visiblePresets = useMemo(() => {
    if (activeCategory === 'Recommended') {
      const rec = AUTOMOTIVE_VARIABLE_LIBRARY.filter(v => recommendedKeys.has(v.key));
      return [...rec, ...customSelected];
    }
    if (activeCategory === 'All') {
      return [...AUTOMOTIVE_VARIABLE_LIBRARY, ...customSelected];
    }
    return AUTOMOTIVE_VARIABLE_LIBRARY.filter(v => v.category === activeCategory);
  }, [activeCategory, recommendedKeys, customSelected]);

  return (
    <section id="aib-step2-variables" className="aib-step2-card">
      <div className="aib-section-head">
        <div className="aib-section-badge">
          <Braces size={15} />
        </div>
        <div className="flex-grow-1">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <h2 className="aib-section-title mb-0">Lead Data Fields</h2>
            <span className="text-muted small" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
              {selectedList.length} selected · Customer Name & Mobile Number always included
            </span>
          </div>
          <p className="aib-section-desc mb-0 mt-1">
            Choose the fields your Excel sheet or CRM will provide for each caller so the voice agent can use them automatically.
          </p>
        </div>
      </div>

      {/* Category Filter Tabs + Add Custom */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div className="aib-var-tabs">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              disabled={disabled}
              onClick={() => setActiveCategory(cat.id)}
              className={`aib-var-tab ${activeCategory === cat.id ? 'is-active' : ''}`}
            >
              {cat.id === 'Recommended' ? `${cat.label} (${recommendedKeys.size})` : cat.label}
            </button>
          ))}
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={downloadCsvHeaders}
            className="btn btn-sm btn-outline-secondary rounded-pill d-inline-flex align-items-center gap-1"
            style={{ fontSize: '0.78rem', fontWeight: 600, padding: '5px 12px' }}
            title="Download ready-to-use Excel/CSV template headers matching these variables"
          >
            <Download size={13} /> Download CSV Headers
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setShowCustomRow(v => !v)}
            className="btn btn-sm btn-light border rounded-pill d-inline-flex align-items-center gap-1"
            style={{ fontSize: '0.78rem', fontWeight: 600, padding: '5px 12px' }}
          >
            <Plus size={13} /> Add Custom Field
          </button>
        </div>
      </div>

      {/* Inline Custom Field Creator */}
      {showCustomRow && (
        <div className="d-flex flex-wrap align-items-center gap-2 p-2.5 rounded-3 bg-light border mb-3">
          <input
            type="text"
            className="form-control form-control-sm bg-white"
            style={{ maxWidth: 300, borderRadius: '9px' }}
            placeholder="Enter field name (e.g. Old Car Model)"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomVariable(); } }}
            autoFocus
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            style={{ borderRadius: '8px', fontWeight: 600 }}
            disabled={!normalizeVariableKey(customLabel)}
            onClick={addCustomVariable}
          >
            Add Field
          </button>
          <button
            type="button"
            className="btn btn-sm btn-light border"
            style={{ borderRadius: '8px' }}
            onClick={() => { setShowCustomRow(false); setCustomLabel(''); }}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Uniform Selectable Variable Boxes */}
      <div className="aib-var-grid">
        {visiblePresets.map((item) => {
          const isSelected = selectedKeySet.has(item.key);
          const isCustom = !libraryKeySet.has(item.key);
          return (
            <button
              key={item.key}
              type="button"
              disabled={disabled}
              onClick={() => togglePreset(item)}
              className={`aib-var-box ${isSelected ? 'is-selected' : ''}`}
            >
              <span className="aib-var-check">
                {isSelected && <Check size={12} strokeWidth={3} />}
              </span>
              <span className="aib-var-label">{item.label}</span>
              {isCustom && (
                <X
                  size={14}
                  className="text-muted flex-shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    syncNext(selectedList.filter(v => v.key !== item.key));
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
