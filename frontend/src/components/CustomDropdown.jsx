import React, { useState, useRef, useEffect } from 'react';

function CustomDropdown({ options = [], value, onChange, id, disabled, displayValue }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  // Toggle dropdown state
  const toggleDropdown = () => {
    setIsOpen(!isOpen);
  };

  // Close dropdown state
  const closeDropdown = () => {
    setIsOpen(false);
  };

  // Manage click outside events
  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        closeDropdown();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  const selectedOption = options.find(opt => opt.id === value);
  const selectedName = displayValue !== undefined && displayValue !== null ? displayValue : (selectedOption ? selectedOption.name : (options[0] ? options[0].name : ''));

  const handleOptionSelect = (optionId) => {
    onChange(optionId);
    closeDropdown();
  };

  return (
    <div className="custom-select-container" ref={containerRef} id={id}>
      <button
        type="button"
        className={`custom-select-trigger ${isOpen ? 'active' : ''}`}
        onClick={disabled ? undefined : toggleDropdown}
        disabled={disabled}
        style={disabled ? { cursor: 'not-allowed', opacity: 0.65, backgroundColor: 'rgba(0,0,0,0.04)' } : {}}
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
        <div className="custom-select-dropdown">
          <div className="custom-select-options">
            {options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`custom-option-item d-flex align-items-center justify-content-between ${opt.id === value ? 'selected' : ''}`}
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
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default CustomDropdown;
