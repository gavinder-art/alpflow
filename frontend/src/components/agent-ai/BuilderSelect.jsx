import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export default function BuilderSelect({
  id,
  options = [],
  value = '',
  onChange,
  placeholder = 'Select an option...',
  searchPlaceholder = 'Search...',
  icon = null,
  error = false,
  disabled = false,
  allowClear = false
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
        setQuery('');
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    const t = setTimeout(() => searchRef.current?.focus(), 15);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      clearTimeout(t);
    };
  }, [open]);

  const normalizedOptions = useMemo(() => (
    (options || []).map((opt) => (typeof opt === 'string' ? { value: opt, label: opt } : opt))
  ), [options]);

  const selected = useMemo(
    () => normalizedOptions.find((o) => o.value === value) || null,
    [normalizedOptions, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter((o) =>
      String(o.label || '').toLowerCase().includes(q)
      || String(o.sublabel || '').toLowerCase().includes(q)
      || String(o.badge || '').toLowerCase().includes(q)
    );
  }, [normalizedOptions, query]);

  const choose = (nextVal) => {
    onChange?.(nextVal);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="aib-select" ref={rootRef} id={id}>
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`aib-select-trigger${open ? ' is-open' : ''}${error ? ' is-error' : ''}${selected ? ' has-value' : ''}`}
        onClick={() => !disabled && setOpen((prev) => !prev)}
      >
        <span className="aib-select-value-wrap">
          {icon && <span className="aib-select-icon">{icon}</span>}
          <span className="aib-select-text">
            {selected ? selected.label : placeholder}
          </span>
          {selected?.badge && (
            <span className="aib-select-badge">{selected.badge}</span>
          )}
        </span>
        <span className="aib-select-actions">
          {allowClear && selected && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              className="aib-select-clear"
              onClick={(e) => {
                e.stopPropagation();
                choose('');
              }}
            >
              <X size={14} />
            </span>
          )}
          <ChevronDown size={16} className={`aib-select-chevron${open ? ' is-open' : ''}`} />
        </span>
      </button>

      {open && (
        <div className="aib-select-menu" role="listbox">
          <div className="aib-select-search">
            <Search size={14} className="aib-select-search-icon" />
            <input
              ref={searchRef}
              type="text"
              className="aib-select-search-input"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="aib-select-list">
            {filtered.length ? filtered.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value === '' ? '__empty__' : opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`aib-select-option${isSelected ? ' is-selected' : ''}`}
                  onClick={() => choose(opt.value)}
                >
                  <span className="aib-select-option-main">
                    <span className="aib-select-option-label">{opt.label}</span>
                    {opt.sublabel && <span className="aib-select-option-sub">{opt.sublabel}</span>}
                  </span>
                  <span className="aib-select-option-right">
                    {opt.badge && <span className="aib-select-badge">{opt.badge}</span>}
                    {isSelected && <Check size={15} className="aib-select-check" />}
                  </span>
                </button>
              );
            }) : (
              <div className="aib-select-empty">No matching options</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
