import React, { useState, useRef, useEffect, useMemo } from 'react';

function MultiSelectDropdown({
  options = [],
  value = [],
  onChange,
  placeholder = 'Search campaigns...',
  id,
  allLabel = 'All Campaigns'
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  const toggleDropdown = () => {
    setIsOpen(!isOpen);
    setSearchQuery('');
  };

  const closeDropdown = () => {
    setIsOpen(false);
    setSearchQuery('');
  };

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        closeDropdown();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      if (searchInputRef.current) {
        setTimeout(() => {
          if (searchInputRef.current) searchInputRef.current.focus();
        }, 10);
      }
    }

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  // Deduplicate options by id
  const uniqueOptions = useMemo(() => {
    const seen = new Set();
    return (options || []).filter(opt => {
      if (!opt || opt.id === 'All') return false;
      const key = opt.id !== undefined && opt.id !== null ? opt.id : opt.name;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [options]);

  const allOptionIds = useMemo(() => uniqueOptions.map(o => o.id), [uniqueOptions]);

  // Determine trigger display text
  const selectedCount = Array.isArray(value) ? value.length : 0;
  const isAllSelected = selectedCount === 0 || (allOptionIds.length > 0 && selectedCount === allOptionIds.length);

  const triggerDisplayText = useMemo(() => {
    if (selectedCount === 0 || selectedCount === allOptionIds.length) {
      return allLabel;
    }
    if (selectedCount === 1) {
      const match = uniqueOptions.find(o => o.id === value[0]);
      return match ? match.name : value[0];
    }
    return `${selectedCount} Campaigns Selected`;
  }, [selectedCount, allOptionIds.length, uniqueOptions, value, allLabel]);

  // Filtered options based on search query
  const filteredOptions = useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    return uniqueOptions.filter(opt =>
      !q || (opt.name || '').toLowerCase().includes(q)
    );
  }, [uniqueOptions, searchQuery]);

  const handleToggleOption = (optionId) => {
    let nextValue;
    if (selectedCount === 0) {
      // If previously "All" (empty array), clicking one campaign selects just that campaign
      nextValue = [optionId];
    } else if (value.includes(optionId)) {
      nextValue = value.filter(id => id !== optionId);
    } else {
      nextValue = [...value, optionId];
    }
    onChange(nextValue);
  };

  const handleToggleAll = () => {
    if (selectedCount === 0 || selectedCount === allOptionIds.length) {
      // Deselect all
      onChange([]);
    } else {
      // Reset to all
      onChange([]);
    }
  };

  return (
    <div className="searchable-select-container multiselect-dropdown-container" ref={containerRef} id={id}>
      <button
        type="button"
        className={`searchable-select-trigger ${isOpen ? 'active' : ''}`}
        onClick={toggleDropdown}
      >
        <span className="selected-value-text">{triggerDisplayText}</span>
        <svg
          className={`dropdown-arrow-icon ${isOpen ? 'rotate-180' : ''}`}
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
        >
          <polyline points="6 9 12 15 18 9"></polyline>
        </svg>
      </button>

      {isOpen && (
        <div className="searchable-select-dropdown multiselect-dropdown-popup">
          {/* Search Input Bar */}
          <div className="search-input-wrapper d-flex align-items-center px-2 py-1">
            <svg
              className="search-icon text-muted me-2"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              className="search-input w-100"
              placeholder={placeholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              ref={searchInputRef}
            />
          </div>

          <div className="searchable-select-options">
            {/* Standard "All Campaigns" option */}
            <button
              type="button"
              className={`searchable-option-item d-flex align-items-center ${isAllSelected ? 'selected' : ''}`}
              onClick={handleToggleAll}
            >
              <div className={`custom-checkbox-box me-2 ${isAllSelected ? 'checked' : ''}`}>
                {isAllSelected && (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3.5">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                )}
              </div>
              <span className="option-text">{allLabel}</span>
            </button>

            <div className="dropdown-divider my-1" style={{ borderTop: '1px solid hsl(var(--border))' }}></div>

            {/* Campaign Options List */}
            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt) => {
                const isSelected = !isAllSelected && value.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`searchable-option-item d-flex align-items-center ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleToggleOption(opt.id)}
                  >
                    <div className={`custom-checkbox-box me-2 ${isSelected ? 'checked' : ''}`}>
                      {isSelected && (
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3.5">
                          <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                      )}
                    </div>
                    <span className="option-text">{opt.name}</span>
                  </button>
                );
              })
            ) : (
              <div className="searchable-no-options p-3 text-center text-muted small italic">
                No matching campaigns
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default MultiSelectDropdown;
