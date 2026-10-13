import React from 'react';

function Pagination({
  currentPage = 1,
  totalPages = 1,
  totalItems,
  totalItemsCount,
  itemsPerPage = 10,
  onPageChange,
  onItemsPerPageChange,
  itemName = 'items'
}) {
  const total = typeof totalItems === 'number' ? totalItems : (typeof totalItemsCount === 'number' ? totalItemsCount : 0);
  const startItem = total === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, total);

  return (
    <div className="table-pagination mt-4 d-flex justify-content-between align-items-center">
      <div className="pagination-info-wrapper d-flex align-items-center gap-3">
        <span className="pagination-info">
          Showing <strong>{startItem}</strong> to <strong>{endItem}</strong> of <strong>{total}</strong> {itemName}
        </span>
        
        {onItemsPerPageChange && (
          <div className="page-limit-selector d-flex align-items-center gap-2">
            <span className="text-secondary small" style={{ fontSize: '0.775rem', fontWeight: 500 }}>Show</span>
            <select
              className="filter-select py-1 px-2"
              value={itemsPerPage}
              onChange={(e) => onItemsPerPageChange(parseInt(e.target.value, 10))}
              style={{ 
                height: '30px', 
                borderRadius: '6px', 
                fontSize: '0.775rem', 
                fontWeight: '600',
                border: '1px solid rgba(22, 22, 22, 0.08)',
                background: '#ffffff',
                color: '#4b5563',
                cursor: 'pointer',
                padding: '0 8px'
              }}
            >
              {[10, 20, 50, 100].map(limit => (
                <option key={limit} value={limit}>{limit}</option>
              ))}
            </select>
            <span className="text-secondary small" style={{ fontSize: '0.775rem', fontWeight: 500 }}>per page</span>
          </div>
        )}
      </div>

      <div className="pagination-actions">
        <button
          className="page-btn"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
          <span>Prev</span>
        </button>
        <button
          className="page-btn"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages || totalPages === 0}
        >
          <span>Next</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
        </button>
      </div>
    </div>
  );
}

export default Pagination;
