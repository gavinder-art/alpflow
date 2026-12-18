import { useMemo, useState } from 'react';
import { Car, Check, Plus, IndianRupee, ShieldAlert } from 'lucide-react';
import { getModelsFor, getSegmentsForOem } from '../../config/oemCatalog';

const PRICE_TYPES = ['Starting Ex-Showroom', 'Starting On-Road', 'Service Package', 'Custom'];

export default function ModelPricingSelector({
  oem,
  showPricing = true,
  pricingLabel = 'Model Pricing',
  segment = '',
  selectedModels = [],
  priceMode = 'none',
  modelPrices = {},
  onChange,
  disabled = false
}) {
  const [customModel, setCustomModel] = useState('');
  const [modelSearch, setModelSearch] = useState('');

  const segments = useMemo(() => getSegmentsForOem(oem), [oem]);
  const catalogModels = useMemo(() => getModelsFor(oem, segment), [oem, segment]);

  const allDisplayModels = useMemo(() => {
    const merged = [...catalogModels];
    for (const m of selectedModels) {
      if (!merged.includes(m)) merged.push(m);
    }
    const q = modelSearch.trim().toLowerCase();
    return q ? merged.filter((m) => m.toLowerCase().includes(q)) : merged;
  }, [catalogModels, selectedModels, modelSearch]);

  const selectSegment = (nextSeg) => {
    if (disabled || nextSeg === segment) return;
    onChange({
      segment: nextSeg,
      selectedModels: [],
      modelPrices: {}
    });
  };

  const toggleModel = (model) => {
    if (disabled) return;
    const exists = selectedModels.includes(model);
    const next = exists
      ? selectedModels.filter((m) => m !== model)
      : [...selectedModels, model];
    onChange({ selectedModels: next });
  };

  const addCustomModel = () => {
    const trimmed = customModel.trim();
    if (!trimmed || disabled) return;
    if (!selectedModels.includes(trimmed)) {
      onChange({ selectedModels: [...selectedModels, trimmed] });
    }
    setCustomModel('');
  };

  const selectAllCatalog = () => {
    if (disabled) return;
    const merged = [...new Set([...selectedModels, ...catalogModels])];
    onChange({ selectedModels: merged });
  };

  const clearModels = () => {
    if (disabled) return;
    onChange({ selectedModels: [] });
  };

  const updateModelPrice = (model, patch) => {
    onChange({
      modelPrices: {
        ...modelPrices,
        [model]: {
          priceType: PRICE_TYPES[0],
          amount: '',
          isNone: false,
          ...(modelPrices[model] || {}),
          ...patch
        }
      }
    });
  };

  return (
    <div className="aib-step2-card">
      <div className="aib-section-head">
        <div className="aib-section-badge">
          <Car size={15} />
        </div>
        <div>
          <h2 className="aib-section-title">Vehicle Segment, Available Models &amp; Pricing</h2>
          <p className="aib-section-desc">
            Select the segment and models available at your showroom. Leave pricing as <strong>None</strong> if the team shares quotes later.
          </p>
        </div>
      </div>

      {/* Segment Pills */}
      <div className="mb-3">
        <span className="aib-field-label">Vehicle Segment ({oem || 'Selected OEM'})</span>
        <div className="aib-options">
          {segments.map((seg) => {
            const active = segment === seg.value;
            return (
              <button
                key={seg.value}
                type="button"
                disabled={disabled}
                className={`aib-option${active ? ' aib-option-selected' : ''}`}
                onClick={() => selectSegment(seg.value)}
              >
                {active && <Check size={14} />}
                <span>{seg.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Available Models Picker */}
      {segment !== 'general' && (
        <div className="mb-3">
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
            <span className="aib-field-label mb-0">
              Available Models at Showroom ({selectedModels.length} selected)
            </span>
            <div className="d-flex align-items-center gap-2">
              {catalogModels.length > 0 && (
                <button type="button" className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold" style={{ color: '#EE5C06', fontSize: '0.78rem' }} onClick={selectAllCatalog} disabled={disabled}>
                  Select all {catalogModels.length}
                </button>
              )}
              {selectedModels.length > 0 && (
                <button type="button" className="btn btn-link btn-sm p-0 text-decoration-none text-secondary" style={{ fontSize: '0.78rem' }} onClick={clearModels} disabled={disabled}>
                  Clear
                </button>
              )}
            </div>
          </div>

          {catalogModels.length > 6 && (
            <input
              type="text"
              className="form-control form-control-sm mb-2"
              style={{ borderRadius: '10px', maxWidth: 320 }}
              placeholder={`Filter ${oem} ${segment} models...`}
              value={modelSearch}
              onChange={(e) => setModelSearch(e.target.value)}
              disabled={disabled}
            />
          )}

          <div className="aib-model-chips">
            {allDisplayModels.map((model) => {
              const active = selectedModels.includes(model);
              return (
                <button
                  key={model}
                  type="button"
                  disabled={disabled}
                  className={`aib-model-chip${active ? ' is-selected' : ''}`}
                  onClick={() => toggleModel(model)}
                >
                  {active && <Check size={13} />}
                  <span>{model}</span>
                </button>
              );
            })}
          </div>

          {/* Add custom model */}
          <div className="d-flex gap-2 mt-2" style={{ maxWidth: 420 }}>
            <input
              type="text"
              className="form-control form-control-sm"
              style={{ borderRadius: '10px' }}
              placeholder="Add another / variant model name..."
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomModel();
                }
              }}
              disabled={disabled}
            />
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
              style={{ borderRadius: '10px', whiteSpace: 'nowrap' }}
              onClick={addCustomModel}
              disabled={disabled || !customModel.trim()}
            >
              <Plus size={14} /> Add Model
            </button>
          </div>
        </div>
      )}

      {/* Pricing Mode & Per-Model Price Table */}
      {showPricing && (
        <div className="aib-pricing-box">
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
            <span className="aib-field-label mb-0 d-inline-flex align-items-center gap-1">
              <IndianRupee size={14} /> {pricingLabel}
            </span>
            <div className="aib-options">
              <button
                type="button"
                disabled={disabled}
                className={`aib-option${priceMode === 'none' ? ' aib-option-selected' : ''}`}
                onClick={() => onChange({ priceMode: 'none' })}
              >
                <ShieldAlert size={14} />
                <span>None — Team will confirm prices</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                className={`aib-option${priceMode === 'share' ? ' aib-option-selected' : ''}`}
                onClick={() => onChange({ priceMode: 'share' })}
              >
                <IndianRupee size={14} />
                <span>Enter prices for selected models</span>
              </button>
            </div>
          </div>

          {priceMode === 'none' ? (
            <p className="aib-field-hint mb-0">
              Voice agent will <strong>never quote or guess prices</strong> on calls and will politely inform customers that your advisor will share the exact quotation.
            </p>
          ) : selectedModels.length === 0 ? (
            <p className="aib-field-hint mb-0">
              Select one or more models above to enter their prices (or switch back to <strong>None</strong>).
            </p>
          ) : (
            <div className="aib-price-rows mt-2">
              {selectedModels.map((model) => {
                const entry = modelPrices[model] || {};
                const isNone = Boolean(entry.isNone);
                return (
                  <div key={model} className="aib-price-row">
                    <div className="aib-price-model">{model}</div>
                    <select
                      className="form-select form-select-sm"
                      style={{ borderRadius: '9px' }}
                      value={entry.priceType || PRICE_TYPES[0]}
                      onChange={(e) => updateModelPrice(model, { priceType: e.target.value })}
                      disabled={disabled || isNone}
                    >
                      {PRICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      style={{ borderRadius: '9px' }}
                      placeholder={isNone ? 'Team will confirm' : 'e.g. ₹76,500 or ₹75k–₹85k'}
                      value={isNone ? '' : (entry.amount || '')}
                      onChange={(e) => updateModelPrice(model, { amount: e.target.value, isNone: false })}
                      disabled={disabled || isNone}
                    />
                    <label className="aib-price-none-toggle">
                      <input
                        type="checkbox"
                        checked={isNone}
                        onChange={(e) => updateModelPrice(model, { isNone: e.target.checked })}
                        disabled={disabled}
                      />
                      <span>None</span>
                    </label>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
