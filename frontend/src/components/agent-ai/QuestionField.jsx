const OTHER = '__other__';

export default function QuestionField({ question: q, value, onChange, error, disabled = false }) {
  const id = `q-${q.id}`;
  const label = (
    <label className="aib-q-label" htmlFor={q.type === 'text' || q.type === 'textarea' ? id : undefined} id={`${id}-label`}>
      {q.label}{q.required && <span className="aib-q-req" aria-hidden="true">*</span>}
    </label>
  );
  const help = q.help ? <p className="aib-q-help">{q.help}</p> : null;

  if (q.type === 'text' || q.type === 'textarea') {
    const Tag = q.type === 'textarea' ? 'textarea' : 'input';
    return (
      <div className="aib-q">
        {label}{help}
        <Tag
          id={id}
          className="form-control"
          style={{ borderRadius: '10px', fontSize: '0.88rem' }}
          value={typeof value === 'string' ? value : ''}
          placeholder={q.placeholder || ''}
          maxLength={q.maxLength || (q.type === 'textarea' ? 3000 : 200)}
          rows={q.type === 'textarea' ? 4 : undefined}
          onChange={e => onChange(e.target.value)}
          disabled={disabled}
          aria-invalid={Boolean(error)}
        />
        {error && <div className="aib-q-error">{error}</div>}
      </div>
    );
  }

  if (q.type === 'radio') {
    const current = typeof value === 'object' && value ? value.value : value;
    const otherText = typeof value === 'object' && value ? value.other || '' : '';
    return (
      <div className="aib-q" role="radiogroup" aria-labelledby={`${id}-label`}>
        {label}{help}
        <div className="aib-options">
          {(q.options || []).map(o => (
            <label key={o.value} className={`aib-option${current === o.value ? ' aib-option-selected' : ''}`}>
              <input type="radio" name={id} checked={current === o.value} onChange={() => onChange(o.value)} disabled={disabled} />
              <span>{o.label}</span>
            </label>
          ))}
          {q.allowOther && (
            <label className={`aib-option${current === OTHER ? ' aib-option-selected' : ''}`}>
              <input type="radio" name={id} checked={current === OTHER} onChange={() => onChange({ value: OTHER, other: otherText })} disabled={disabled} />
              <span>Other</span>
            </label>
          )}
        </div>
        {q.allowOther && current === OTHER && (
          <input
            className="form-control aib-other"
            style={{ borderRadius: '10px', fontSize: '0.86rem' }}
            placeholder="Please describe"
            value={otherText}
            maxLength={200}
            onChange={e => onChange({ value: OTHER, other: e.target.value })}
            disabled={disabled}
          />
        )}
        {error && <div className="aib-q-error">{error}</div>}
      </div>
    );
  }

  const selected = Array.isArray(value) ? value : (value && Array.isArray(value.values) ? value.values : []);
  const otherText = value && !Array.isArray(value) ? value.other || '' : '';
  const emit = (values, other) => onChange(other ? { values, other } : values);
  const atCap = Boolean(q.maxSelections) && selected.length >= q.maxSelections;
  const toggle = (v) => {
    if (selected.includes(v)) return emit(selected.filter(x => x !== v), otherText);
    if (atCap) return undefined;
    return emit([...selected, v], otherText);
  };

  return (
    <div className="aib-q" role="group" aria-labelledby={`${id}-label`}>
      {label}{help}
      <div className="aib-options">
        {(q.options || []).map(o => {
          const isOn = selected.includes(o.value);
          const blocked = atCap && !isOn;
          return (
            <label key={o.value} className={`aib-option${isOn ? ' aib-option-selected' : ''}${blocked ? ' aib-option-disabled' : ''}`}>
              <input type="checkbox" checked={isOn} onChange={() => toggle(o.value)} disabled={disabled || blocked} />
              <span>{o.label}</span>
            </label>
          );
        })}
      </div>
      {atCap && <div className="aib-q-help" style={{ marginTop: 6 }}>You can pick up to {q.maxSelections}. Untick one to choose another.</div>}
      {q.allowOther && (
        <input
          className="form-control aib-other"
          style={{ borderRadius: '10px', fontSize: '0.86rem' }}
          placeholder="Anything else? (optional)"
          value={otherText}
          maxLength={200}
          onChange={e => emit(selected, e.target.value)}
          disabled={disabled}
        />
      )}
      {error && <div className="aib-q-error">{error}</div>}
    </div>
  );
}
