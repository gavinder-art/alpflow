import React, { useState, useRef, useEffect, useMemo } from 'react';

function SearchableDropdown({ options = [], value, onChange, placeholder = 'Search...', id }) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  // Toggle dropdown state
  const toggleDropdown = () => {
    setIsOpen(!isOpen);
    setSearchQuery('');
  };

  // Close dropdown state
  const closeDropdown = () => {
    setIsOpen(false);
    setSearchQuery('');
  };

  // Manage click outside and auto-focus events
  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        closeDropdown();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      if (searchInputRef.current) {
        // Shift execution to end of call stack to safely focus when browser mounts elements
        setTimeout(() => {
          if (searchInputRef.current) searchInputRef.current.focus();
        }, 10);
      }
    }

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  // Deduplicate options by id to prevent duplicate entries and React key collision
  const uniqueOptions = useMemo(() => {
    const seen = new Set();
    return (options || []).filter(opt => {
      if (!opt) return false;
      const key = opt.id !== undefined && opt.id !== null ? opt.id : opt.name;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [options]);

  const selectedOption = uniqueOptions.find(opt => opt.id === value);
  const selectedName = selectedOption ? selectedOption.name : (uniqueOptions[0] ? uniqueOptions[0].name : '');

  const filteredOptions = useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    return uniqueOptions.filter(opt =>
      !q || (opt.name || '').toLowerCase().includes(q)
    );
  }, [uniqueOptions, searchQuery]);

  const handleOptionSelect = (optionId) => {
    onChange(optionId);
    closeDropdown();
  };

  return (
    <div className="searchable-select-container" ref={containerRef} id={id}>
      <button
        type="button"
        className={`searchable-select-trigger ${isOpen ? 'active' : ''}`}
        onClick={toggleDropdown}
      >
        <span className="selected-value-text">{selectedName}</span>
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
        <div className="searchable-select-dropdown">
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
            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt, idx) => (
                <button
                  key={`${opt.id}-${idx}`}
                  type="button"
                  className={`searchable-option-item d-flex align-items-center justify-content-between ${opt.id === value ? 'selected' : ''}`}
                  onClick={() => handleOptionSelect(opt.id)}
                >
                  <span className="option-text">{opt.name}</span>
                  {opt.id === value && (
                    <svg
                      className="selected-check-icon text-primary"
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                    >
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  )}
                </button>
              ))
            ) : (
              <div className="searchable-no-options p-3 text-center text-muted small italic">
                No matching results
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default SearchableDropdown;
