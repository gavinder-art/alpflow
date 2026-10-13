import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import html2canvas from 'html2canvas';
import { Doughnut, Bar } from 'react-chartjs-2';
import Pagination from './Pagination';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend
} from 'chart.js';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend
);

const doughnutOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'right',
      labels: {
        font: { family: 'Inter, sans-serif', size: 9, weight: '600' },
        color: '#4b5563',
        usePointStyle: true,
        padding: 8
      }
    },
    tooltip: {
      backgroundColor: '#1f2937',
      titleFont: { family: 'Inter, sans-serif', weight: '700' },
      bodyFont: { family: 'Inter, sans-serif' },
      padding: 8,
      borderRadius: 8
    }
  },
  cutout: '65%'
};

const barOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: '#1f2937',
      padding: 8,
      borderRadius: 8
    }
  },
  scales: {
    y: {
      grid: { color: 'rgba(22, 22, 22, 0.04)' },
      ticks: { color: '#9ca3af', font: { size: 9 }, stepSize: 1 }
    },
    x: {
      grid: { display: false },
      ticks: { color: '#9ca3af', font: { size: 9 } }
    }
  }
};

function WorkflowResultsTab({ campaignId, onGoalClick }) {
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedContactPath, setSelectedContactPath] = useState(null);
  const [chart3Type, setChart3Type] = useState('doughnut');
  const summaryCardRef = useRef(null);

  // Pagination & Filtering State for Large Scale Campaigns (1,000+ contacts)
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const fetchWorkflowResults = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await axios.get(`/api/campaign/${campaignId}/workflow-results`, { withCredentials: true });
      const payload = res.data?.data || res.data;
      if (payload) {
        setResults(payload);
      }
    } catch (err) {
      console.error('Error fetching workflow results:', err);
      setError(err.response?.data?.error || 'Failed to load workflow results.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (campaignId) {
      fetchWorkflowResults();
    }
  }, [campaignId]);

  const outcomeChartData = useMemo(() => {
    if (!results || !results.summary) {
      return { labels: [], datasets: [] };
    }
    const { summary } = results;
    const mapping = [
      { key: 'successful', label: 'Successful', color: '#10b981', hoverColor: '#059669', value: summary.successful || 0 },
      { key: 'failed', label: 'Failed', color: '#ef4444', hoverColor: '#dc2626', value: summary.failed || 0 },
      { key: 'in_progress', label: 'In Progress', color: '#3b82f6', hoverColor: '#2563eb', value: summary.in_progress || 0 },
      { key: 'pending', label: 'Pending', color: '#f59e0b', hoverColor: '#d97706', value: summary.pending || 0 }
    ];
    const activeMapping = mapping.filter(m => m.value > 0);
    const finalMapping = activeMapping.length > 0 ? activeMapping : mapping;

    return {
      labels: finalMapping.map(m => m.label),
      datasets: [
        {
          label: 'Calls',
          data: finalMapping.map(m => m.value),
          backgroundColor: finalMapping.map(m => m.color),
          hoverBackgroundColor: finalMapping.map(m => m.hoverColor),
          borderWidth: 0
        }
      ]
    };
  }, [results]);

  const rawContactPaths = useMemo(() => {
    return results?.contact_paths || [];
  }, [results]);

  // Memoized Filtering for 1,000+ Contacts High Performance
  const filteredContactPaths = useMemo(() => {
    if (!rawContactPaths || !Array.isArray(rawContactPaths)) return [];
    return rawContactPaths.filter((cp) => {
      const term = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !term ||
        (cp.contact_name && cp.contact_name.toLowerCase().includes(term)) ||
        (cp.contact_number && cp.contact_number.includes(term)) ||
        (cp.final_outcome && cp.final_outcome.toLowerCase().includes(term));
      const matchesStatus = statusFilter === 'ALL' || cp.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [rawContactPaths, searchTerm, statusFilter]);

  // Reset to Page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, itemsPerPage]);

  const totalPages = Math.ceil(filteredContactPaths.length / itemsPerPage) || 1;

  const paginatedContactPaths = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredContactPaths.slice(start, start + itemsPerPage);
  }, [filteredContactPaths, currentPage, itemsPerPage]);

  const handleCopySummary = async () => {
    if (!summaryCardRef.current) return;
    try {
      const canvas = await html2canvas(summaryCardRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true
      });
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        try {
          if (navigator.clipboard && window.ClipboardItem) {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            alert('Summary card image copied to clipboard.');
          }
        } catch (err) {
          console.error('Failed to copy image:', err);
        }
      }, 'image/png');
    } catch (err) {
      console.error('Error generating summary card image:', err);
    }
  };

  const [isExporting, setIsExporting] = useState(false);

  // High Performance Official 12-Column CSV Export via Backend
  const handleExportCSV = async () => {
    if (!campaignId) return;
    try {
      setIsExporting(true);
      const response = await axios.get(`/api/campaign/${campaignId}/export-workflow-csv`, {
        withCredentials: true,
        responseType: 'blob'
      });
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `workflow-campaign-${campaignId}-contacts.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error downloading workflow CSV:', err);
      alert('Failed to export workflow campaign CSV. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary role-status mb-2" style={{ width: '2rem', height: '2rem' }}></div>
        <div className="text-muted small" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Loading workflow analytics...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert alert-danger my-3" style={{ borderRadius: '8px' }}>
        <strong>Error:</strong> {error}
      </div>
    );
  }

  if (!results) return null;

  const { summary, branch_results, agent_results, contact_paths } = results;

  const totalContactsCount = summary.total_contacts || 0;
  const successfulCount = summary.successful || 0;
  const failedCount = summary.failed || 0;
  const inProgressCount = summary.in_progress || 0;
  const pendingCount = summary.pending || 0;

  const connectedCount = successfulCount;
  const connectedRate = totalContactsCount > 0 ? Math.round((connectedCount / totalContactsCount) * 100) : 0;
  const meaningfulCount = successfulCount;
  const meaningfulRate = totalContactsCount > 0 ? Math.round((meaningfulCount / totalContactsCount) * 100) : 0;

  const isInterestedContact = (cp) => {
    const ctx = cp.additional_context || {};
    const appVal = ctx.appointment_booked ?? ctx.appointment_status ?? ctx.interested ?? ctx.service_slot_booked_at;
    if (appVal !== undefined && appVal !== null && appVal !== '') {
      if (typeof appVal === 'boolean') return appVal;
      const s = String(appVal).toLowerCase().trim();
      if (['yes', 'true', 'booked', 'confirmed', 'interested'].includes(s)) return true;
      if (['no', 'false', 'not_booked', 'cancelled', 'uninterested', 'not_interested', 'null', 'na'].includes(s)) return false;
    }
    const outcome = String(cp.final_outcome || '').toLowerCase();
    if (outcome.includes('not_interested') || outcome.includes('not interested') || outcome.includes('no / else')) return false;
    if (outcome.includes('interested') || outcome.includes('booked') || outcome.includes('yes') || outcome.includes('matched branch (yes)')) return true;
    return false;
  };

  const interestedCount = Array.isArray(contact_paths) ? contact_paths.filter(isInterestedContact).length : 0;
  const interestedRate = connectedCount > 0 ? Math.round((interestedCount / connectedCount) * 100) : 0;

  return (
    <div className="campaign-analytics-tab animate-fade-in d-flex flex-column gap-4">
      {/* 1. Metric Summary KPI Cards (6 Horizontal Cards) */}
      <div className="row g-3">
        {/* Total Contacts */}
        <div className="col-lg col-md-4 col-6">
          <div className="metric-card p-3 d-flex align-items-center gap-3 theme-blue">
            <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.06)', color: '#3b82f6', flexShrink: 0 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
            </div>
            <div className="w-100">
              <h3 className="mb-0 text-dark d-flex align-items-baseline justify-content-between" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                {totalContactsCount}
              </h3>
              <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Total Contacts</span>
            </div>
          </div>
        </div>

        {/* Total Dials */}
        <div className="col-lg col-md-4 col-6">
          <div className="metric-card p-3 d-flex align-items-center gap-3 theme-cyan">
            <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(6, 182, 212, 0.06)', color: '#06b6d4', flexShrink: 0 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
              </svg>
            </div>
            <div className="w-100">
              <h3 className="mb-0 text-dark d-flex align-items-baseline justify-content-between" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                {totalContactsCount}
              </h3>
              <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Total Dials</span>
            </div>
          </div>
        </div>

        {/* Connections */}
        <div className="col-lg col-md-4 col-6">
          <div className="metric-card p-3 d-flex align-items-center gap-3 theme-green">
            <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.06)', color: '#10b981', flexShrink: 0 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                <polyline points="22 4 12 14.01 9 11.01"></polyline>
              </svg>
            </div>
            <div className="w-100">
              <h3 className="mb-0 text-dark d-flex align-items-center" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                {connectedCount}
                <span className="kpi-trend-badge trend-up">
                  {connectedRate}%
                </span>
              </h3>
              <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Connections</span>
            </div>
          </div>
        </div>

        {/* Conversations */}
        <div className="col-lg col-md-4 col-6">
          <div className="metric-card p-3 d-flex align-items-center gap-3 theme-amber">
            <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.06)', color: '#f59e0b', flexShrink: 0 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
              </svg>
            </div>
            <div className="w-100">
              <h3 className="mb-0 text-dark d-flex align-items-center" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                {meaningfulCount}
              </h3>
              <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Conversations</span>
            </div>
          </div>
        </div>

        {/* Interested */}
        <div className="col-lg col-md-4 col-6">
          <div
            className="metric-card p-3 d-flex align-items-center gap-3 theme-purple"
            onClick={() => {
              if (onGoalClick) {
                onGoalClick({
                  goalKey: 'appointment_status',
                  goalLabel: 'Interested'
                });
              }
            }}
            style={{ cursor: 'pointer' }}
            title="Click to view contacts matching this goal"
          >
            <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(139, 92, 246, 0.06)', color: '#8b5cf6', flexShrink: 0 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                <polyline points="17 21 17 13 7 13 7 21"></polyline>
              </svg>
            </div>
            <div className="w-100">
              <h3 className="mb-0 text-dark d-flex align-items-center" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                {interestedCount}
                {connectedCount > 0 && (
                  <span className="kpi-trend-badge trend-up" style={{ backgroundColor: 'rgba(139, 92, 246, 0.08)', color: '#8b5cf6' }}>
                    {interestedRate}%
                  </span>
                )}
              </h3>
              <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Interested</span>
            </div>
          </div>
        </div>


      </div>

      {/* 2. Visual Outcome Breakdown Charts */}
      <div className="row g-4">
        {/* Outcome Distribution Chart */}
        <div className="col-lg-6 col-12">
          <div className="glass-panel p-3.5 h-100 d-flex flex-column" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22, 22, 22, 0.05)' }}>
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h5 className="mb-0 text-dark" style={{ fontWeight: 700, fontSize: '0.875rem' }}>Workflow Outcome Distribution</h5>
              <div className="chart-toggle-pill">
                <button
                  className={`toggle-btn ${chart3Type === 'doughnut' ? 'active' : ''}`}
                  onClick={() => setChart3Type('doughnut')}
                >
                  Donut
                </button>
                <button
                  className={`toggle-btn ${chart3Type === 'bar' ? 'active' : ''}`}
                  onClick={() => setChart3Type('bar')}
                >
                  Bar
                </button>
              </div>
            </div>
            <div className="flex-grow-1 position-relative mt-2" style={{ minHeight: '200px' }}>
              {outcomeChartData.datasets.length > 0 ? (
                chart3Type === 'doughnut' ? (
                  <Doughnut data={outcomeChartData} options={doughnutOptions} />
                ) : (
                  <Bar data={outcomeChartData} options={barOptions} />
                )
              ) : (
                <div className="d-flex justify-content-center align-items-center h-100 text-muted small">
                  No outcome data available yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Branch / Decision Conversion Breakdown */}
        <div className="col-lg-6 col-12">
          <div className="glass-panel p-3.5 h-100 d-flex flex-column" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22, 22, 22, 0.05)' }}>
            <h5 className="mb-3 text-dark" style={{ fontWeight: 700, fontSize: '0.875rem' }}>Branch & Rule Breakdown</h5>
            <div className="d-flex flex-column gap-2 overflow-auto" style={{ maxHeight: '220px' }}>
              {Object.keys(branch_results || {}).length === 0 ? (
                <div className="text-center py-4 text-muted small">No branch evaluation logs recorded yet.</div>
              ) : (
                Object.entries(branch_results).map(([branch, count], idx) => (
                  <div key={idx} className="d-flex align-items-center justify-content-between p-2 border rounded-3 bg-light" style={{ borderRadius: '8px' }}>
                    <span className="fw-semibold text-dark small">{branch}</span>
                    <span className="badge bg-primary rounded-pill px-2.5 py-1" style={{ backgroundColor: '#EE5C06' }}>
                      {count} contacts
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Contact-level Workflow Execution Path Log Table Card (Full Width) */}
      <div className="glass-panel p-4" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22, 22, 22, 0.05)' }}>
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
          <div className="d-flex align-items-center gap-2">
            <h5 className="mb-0 text-dark" style={{ fontWeight: 800, fontSize: '0.95rem' }}>Contact-level Workflow Paths</h5>
            <span className="badge text-secondary" style={{ background: '#f1f5f9', color: '#475569', fontSize: '0.75rem', fontWeight: 600, borderRadius: '6px' }}>
              {filteredContactPaths.length} of {contact_paths.length} contacts tracked
            </span>
          </div>

          <div className="d-flex align-items-center gap-2 flex-wrap ms-auto">
            {/* Search Input Box */}
            <div
              className="d-flex align-items-center"
              style={{
                width: '240px',
                height: '32px',
                background: '#ffffff',
                border: '1px solid rgba(22, 22, 22, 0.15)',
                borderRadius: '8px',
                padding: '0 10px',
                gap: '8px'
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#9ca3af"
                strokeWidth="2.5"
                style={{ flexShrink: 0 }}
              >
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              <input
                type="text"
                placeholder="Search name, phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  width: '100%',
                  height: '100%',
                  fontSize: '0.775rem',
                  color: '#1e293b',
                  padding: 0,
                  boxShadow: 'none'
                }}
              />
              {searchTerm && (
                <button
                  type="button"
                  className="btn btn-link p-0 text-muted text-decoration-none"
                  style={{ fontSize: '0.75rem', lineHeight: 1, border: 'none', background: 'transparent', flexShrink: 0 }}
                  onClick={() => setSearchTerm('')}
                  title="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Status Filter Dropdown */}
            <select
              className="form-select form-select-sm py-1 px-2"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ borderRadius: '8px', fontSize: '0.775rem', fontWeight: 600, width: '130px', height: '32px', border: '1px solid rgba(22, 22, 22, 0.15)' }}
            >
              <option value="ALL">All Statuses</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="SUCCESS">Success</option>
              <option value="FAILED">Failed</option>
              <option value="PENDING">Pending</option>
            </select>
          </div>
        </div>

        <div className="table-responsive">
          <table className="table campaign-table align-middle mb-0">
            <thead>
              <tr style={{ borderBottom: '2px solid rgba(22, 22, 22, 0.04)' }}>
                <th style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>CONTACT</th>
                <th style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>STATUS</th>
                <th style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>FINAL OUTCOME</th>
                <th style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>TRAVERSED PATH</th>
                <th className="text-end" style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {paginatedContactPaths.length === 0 ? (
                <tr>
                  <td colSpan="5" className="text-center py-4 text-muted small">
                    {contact_paths.length === 0 ? 'No contacts have entered this workflow yet.' : 'No contact paths match the selected filters.'}
                  </td>
                </tr>
              ) : (
                paginatedContactPaths.map((cp) => (
                  <tr key={cp.id} style={{ borderBottom: '1px solid rgba(22, 22, 22, 0.04)' }}>
                    <td style={{ padding: '12px 16px' }}>
                      <div className="fw-bold text-dark" style={{ fontSize: '0.85rem' }}>{cp.contact_name}</div>
                      <div className="text-secondary small" style={{ fontSize: '0.725rem' }}>{cp.contact_number}</div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        className="badge"
                        style={{
                          borderRadius: '4px',
                          fontSize: '0.725rem',
                          fontWeight: 600,
                          padding: '3px 10px',
                          display: 'inline-block',
                          background:
                            cp.status === 'SUCCESS' ? 'rgba(236, 253, 245, 0.9)' :
                              cp.status === 'FAILED' ? 'rgba(254, 242, 242, 0.9)' :
                                'rgba(239, 246, 255, 0.9)',
                          color:
                            cp.status === 'SUCCESS' ? '#10b981' :
                              cp.status === 'FAILED' ? '#ef4444' :
                                '#3b82f6',
                          border:
                            cp.status === 'SUCCESS' ? '1px solid rgba(16, 185, 129, 0.3)' :
                              cp.status === 'FAILED' ? '1px solid rgba(239, 68, 68, 0.3)' :
                                '1px solid rgba(59, 130, 246, 0.3)'
                        }}
                      >
                        {cp.status}
                      </span>
                      {cp.next_attempt_at && cp.status === 'IN_PROGRESS' && (
                        <div className="mt-1">
                          <span className="badge bg-purple-subtle text-purple border px-1.5 py-0.5" style={{ fontSize: '0.68rem', backgroundColor: '#f3e8ff', color: '#7e22ce', borderColor: '#e9d5ff' }}>
                            📅 Scheduled: {new Date(cp.next_attempt_at).toLocaleString()}
                          </span>
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span className="fw-semibold text-dark" style={{ fontSize: '0.825rem' }}>{cp.final_outcome}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div className="d-flex align-items-center gap-1 flex-wrap">
                        {cp.execution_history && cp.execution_history.length > 0 ? (
                          cp.execution_history.map((h, hIdx) => (
                            <React.Fragment key={hIdx}>
                              <span className="badge bg-light text-dark border px-2 py-1" style={{ fontSize: '0.7rem', borderRadius: '4px' }}>
                                {h.stepName || h.stepId || 'Step'}
                              </span>
                              {hIdx < cp.execution_history.length - 1 && (
                                <span className="text-muted small">&rarr;</span>
                              )}
                            </React.Fragment>
                          ))
                        ) : (
                          <span className="text-muted small" style={{ fontSize: '0.75rem' }}>Initial Step</span>
                        )}
                      </div>
                    </td>
                    <td className="text-end" style={{ padding: '12px 16px' }}>
                      <button
                        className="btn btn-link p-0 text-decoration-none"
                        style={{ fontSize: '0.8rem', fontWeight: 600, color: '#EE5C06' }}
                        onClick={() => setSelectedContactPath(cp)}
                      >
                        View Path Timeline
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar for High-Volume Campaigns */}
        {filteredContactPaths.length > 0 && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItemsCount={filteredContactPaths.length}
            itemsPerPage={itemsPerPage}
            onPageChange={(page) => setCurrentPage(page)}
            onItemsPerPageChange={(limit) => {
              setItemsPerPage(limit);
              setCurrentPage(1);
            }}
            itemName="contacts"
          />
        )}
      </div>

      {/* Contact Timeline Path Modal */}
      {selectedContactPath && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex="-1">
          <div className="modal-dialog modal-lg modal-dialog-centered">
            <div className="modal-content" style={{ borderRadius: '12px', border: 'none' }}>
              <div className="modal-header border-bottom-0">
                <h5 className="modal-title fw-bold text-dark">
                  Workflow Execution Timeline — {selectedContactPath.contact_name}
                </h5>
                <button type="button" className="btn-close" onClick={() => setSelectedContactPath(null)}></button>
              </div>
              <div className="modal-body py-3">
                <div className="mb-3 p-3 bg-light rounded-3 border">
                  <div className="row g-2">
                    <div className="col-md-4"><strong>Mobile:</strong> {selectedContactPath.contact_number}</div>
                    <div className="col-md-4"><strong>Status:</strong> {selectedContactPath.status}</div>
                    <div className="col-md-4"><strong>Attempts:</strong> {selectedContactPath.attempt_count}</div>
                    {selectedContactPath.next_attempt_at && (
                      <div className="col-md-12 text-purple fw-semibold" style={{ fontSize: '0.8rem', color: '#7e22ce' }}>
                        📅 Next Scheduled Call: {new Date(selectedContactPath.next_attempt_at).toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>

                {/* Extracted Variables Context Card */}
                {selectedContactPath.additional_context && Object.keys(selectedContactPath.additional_context).length > 0 && (
                  <div className="mb-3 p-3 bg-white border rounded-3">
                    <h6 className="fw-bold mb-2 text-dark" style={{ fontSize: '0.82rem' }}>Extracted Conversation Variables</h6>
                    <div className="d-flex flex-wrap gap-2">
                      {Object.entries(selectedContactPath.additional_context).map(([k, v], idx) => (
                        <span key={idx} className="badge bg-light text-dark border px-2.5 py-1.5" style={{ fontSize: '0.73rem' }}>
                          <strong className="text-secondary">{k}:</strong> {String(v)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <h6 className="fw-bold mb-3">Step-by-Step Path History</h6>
                <div className="timeline ps-3" style={{ borderLeft: '2px solid #e2e8f0' }}>
                  {selectedContactPath.execution_history?.map((entry, idx) => (
                    <div className="mb-3 position-relative ps-3" key={idx}>
                      <div
                        className="position-absolute rounded-circle bg-primary"
                        style={{ width: '10px', height: '10px', left: '-19px', top: '5px' }}
                      ></div>
                      <div className="fw-bold text-dark">{entry.stepName || entry.stepId}</div>
                      <div className="text-secondary small">
                        Status: {entry.status} {entry.branchLabel ? `(${entry.branchLabel})` : ''}
                      </div>
                      {entry.timestamp && (
                        <div className="text-muted" style={{ fontSize: '11px' }}>
                          {new Date(entry.timestamp).toLocaleString()}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <div className="modal-footer border-top-0">
                <button type="button" className="btn btn-secondary btn-sm px-3" style={{ borderRadius: '6px' }} onClick={() => setSelectedContactPath(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default WorkflowResultsTab;
