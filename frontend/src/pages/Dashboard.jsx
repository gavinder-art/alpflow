import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { CALL_STATUS } from '../config/constants';
import CustomDropdown from '../components/CustomDropdown';

function Dashboard() {
  const { user } = useAuth();

  // API Data States
  const [metrics, setMetrics] = useState({
    totalCalls: 0,
    connectedCalls: 0,
    successRate: 0,
    avgDuration: 0
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Filter States
  const [dateRange, setDateRange] = useState('Today');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Fetch Data function
  const fetchData = async (range = dateRange, start = customStartDate, end = customEndDate, silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const params = { dateRange: range };
      if (range === 'Custom') {
        if (start) params.startDate = start;
        if (end) params.endDate = end;
      }
      const res = await axios.get('/api/report/analytics', { params });
      if (res.data && res.data.summary) {
        setMetrics(res.data.summary);
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
      setError('Could not establish real-time dashboard connection.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await fetchData(dateRange, customStartDate, customEndDate, true);
    } finally {
      setRefreshing(false);
    }
  };

  // Fetch Data on mount with default Last7Days
  useEffect(() => {
    fetchData('Today');
  }, []);

  // Handle dropdown change
  const handleDateRangeChange = (newRange) => {
    setDateRange(newRange);
    if (newRange !== 'Custom') {
      fetchData(newRange);
    }
  };

  // Handle applying custom range
  const handleApplyCustomRange = () => {
    if (customStartDate || customEndDate) {
      fetchData('Custom', customStartDate, customEndDate);
    }
  };

  // Format Duration into clean MM:SS format
  const formatDuration = (seconds) => {
    if (!seconds) return '0s';
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  return (
    <div className="dashboard-page-container">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <span className="page-subtitle text-uppercase font-weight-bold" style={{ letterSpacing: '0.5px' }}>Performance Overview</span>

        {/* Date Filter Panel on the Top-Right */}
        <div className="filter-panel border-0 bg-transparent p-0 m-0 shadow-none d-flex align-items-center gap-2">
          <div className="filter-group m-0" style={{ minWidth: '140px' }}>
            <CustomDropdown
              value={dateRange}
              onChange={(val) => handleDateRangeChange(val)}
              options={[
                { id: 'Today', name: 'Today' },
                  { id: 'Yesterday', name: 'Yesterday' },
                { id: 'Last7Days', name: 'Last 7 Days' },
                { id: 'Last30Days', name: 'Last 30 Days' },
                { id: 'ThisMonth', name: 'This Month' },
                { id: 'Custom', name: 'Custom Range' }
              ]}
            />
          </div>

          {dateRange === 'Custom' && (
            <div className="d-flex align-items-center gap-1.5">
              <input
                type="date"
                className="filter-input"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', width: '120px' }}
              />
              <span className="text-secondary small">to</span>
              <input
                type="date"
                className="filter-input"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', width: '120px' }}
              />
              <button 
                className="glass-btn-primary d-inline-flex align-items-center justify-content-center"
                onClick={handleApplyCustomRange}
                style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', padding: '0 12px', fontWeight: '600' }}
              >
                Apply
              </button>
            </div>
          )}

          {/* Real-time Refresh Button */}
          <button
            type="button"
            className="btn btn-sm d-inline-flex align-items-center justify-content-center"
            onClick={handleRefresh}
            disabled={refreshing}
            title="Refresh real-time data"
            style={{
              height: '32px',
              width: '32px',
              borderRadius: '8px',
              border: '1px solid hsl(var(--border))',
              background: 'hsl(var(--surface))',
              color: 'hsl(var(--text-secondary))',
              transition: 'all 0.2s ease',
              padding: 0,
              cursor: refreshing ? 'not-allowed' : 'pointer'
            }}
            onMouseEnter={(e) => {
              if (!refreshing) {
                e.currentTarget.style.borderColor = 'hsl(var(--brand))';
                e.currentTarget.style.color = 'hsl(var(--brand))';
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = 'hsl(var(--border))';
              e.currentTarget.style.color = 'hsl(var(--text-secondary))';
            }}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                animation: refreshing ? 'spin 0.8s linear infinite' : 'none'
              }}
            >
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger mb-4" role="alert">
          {error}
        </div>
      )}

      {/* Premium Visual Metrics Cards / Skeleton Loader */}
      {loading ? (
        <section className="metrics-grid">
          {/* Card 1 Skeleton */}
          <div className="metric-card skeleton-card">
            <div className="skeleton-line mb-3" style={{ width: '40%', height: '14px' }}></div>
            <div className="d-flex justify-content-between align-items-center">
              <div className="skeleton-line" style={{ width: '50%', height: '32px' }}></div>
              <div className="skeleton-icon" style={{ width: '36px', height: '36px', borderRadius: '8px' }}></div>
            </div>
            <div className="skeleton-line mt-3" style={{ width: '65%', height: '10px' }}></div>
          </div>
          {/* Card 2 Skeleton */}
          <div className="metric-card skeleton-card">
            <div className="skeleton-line mb-3" style={{ width: '45%', height: '14px' }}></div>
            <div className="d-flex justify-content-between align-items-center">
              <div className="skeleton-line" style={{ width: '45%', height: '32px' }}></div>
              <div className="skeleton-icon" style={{ width: '36px', height: '36px', borderRadius: '8px' }}></div>
            </div>
            <div className="skeleton-line mt-3" style={{ width: '55%', height: '10px' }}></div>
          </div>
          {/* Card 3 Skeleton */}
          <div className="metric-card skeleton-card">
            <div className="skeleton-line mb-3" style={{ width: '35%', height: '14px' }}></div>
            <div className="d-flex justify-content-between align-items-center">
              <div className="skeleton-line" style={{ width: '55%', height: '32px' }}></div>
              <div className="skeleton-icon" style={{ width: '36px', height: '36px', borderRadius: '8px' }}></div>
            </div>
            <div className="skeleton-line mt-3" style={{ width: '70%', height: '10px' }}></div>
          </div>
          {/* Card 4 Skeleton */}
          <div className="metric-card skeleton-card">
            <div className="skeleton-line mb-3" style={{ width: '50%', height: '14px' }}></div>
            <div className="d-flex justify-content-between align-items-center">
              <div className="skeleton-line" style={{ width: '40%', height: '32px' }}></div>
              <div className="skeleton-icon" style={{ width: '36px', height: '36px', borderRadius: '8px' }}></div>
            </div>
            <div className="skeleton-line mt-3" style={{ width: '60%', height: '10px' }}></div>
          </div>
        </section>
      ) : (
        <section className="metrics-grid">
          <div className="metric-card theme-orange">
            <p className="metric-label text-secondary mb-1">Total Calls</p>
            <div className="d-flex justify-content-between align-items-center">
              <h3 className="metric-value mb-0" style={{ color: '#FF6B00', fontWeight: '800' }}>{metrics.totalCalls}</h3>
              <div className="p-2.5 rounded-3" style={{ background: 'rgba(255, 107, 0, 0.05)', color: '#FF6B00' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                </svg>
              </div>
            </div>
            <span className="text-secondary small d-block mt-2" style={{ fontSize: '0.7rem', fontWeight: 600 }}>All outbound dials</span>
          </div>

          <div className="metric-card theme-light-orange">
            <p className="metric-label text-secondary mb-1">Connected Calls</p>
            <div className="d-flex justify-content-between align-items-center">
              <h3 className="metric-value mb-0" style={{ color: '#EE5C06', fontWeight: '800' }}>{metrics.connectedCalls}</h3>
              <div className="p-2.5 rounded-3" style={{ background: 'rgba(255, 144, 19, 0.05)', color: '#EE5C06' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
              </div>
            </div>
            <span className="text-success small d-block mt-2" style={{ fontSize: '0.7rem', fontWeight: 600 }}>
              ● Dynamic Live Ratio
            </span>
          </div>

          <div className="metric-card theme-green">
            <p className="metric-label text-secondary mb-1">Success Rate</p>
            <div className="d-flex justify-content-between align-items-center">
              <h3 className="metric-value mb-0" style={{ color: '#10b981', fontWeight: '800' }}>{metrics.successRate}%</h3>
              <div className="p-2.5 rounded-3" style={{ background: 'rgba(16, 185, 129, 0.05)', color: '#10b981' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M23 6l-9.5 9.5-5-5L1 18"></path>
                  <polyline points="17 6 23 6 23 12"></polyline>
                </svg>
              </div>
            </div>
            <span className="text-secondary small d-block mt-2" style={{ fontSize: '0.7rem', fontWeight: 600 }}>Conversion effectiveness</span>
          </div>

          <div className="metric-card theme-purple">
            <p className="metric-label text-secondary mb-1">Avg Call Time</p>
            <div className="d-flex justify-content-between align-items-center">
              <h3 className="metric-value mb-0" style={{ color: '#8b5cf6', fontWeight: '800' }}>{formatDuration(metrics.avgDuration)}</h3>
              <div className="p-2.5 rounded-3" style={{ background: 'rgba(139, 92, 246, 0.05)', color: '#8b5cf6' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
              </div>
            </div>
            <span className="text-secondary small d-block mt-2" style={{ fontSize: '0.7rem', fontWeight: 600 }}>Per successful dial</span>
          </div>
        </section>
      )}

      {/* Dashboard Shortcut Action Panel / Skeleton Loader */}
      {loading ? (
        <section className="dashboard-welcome-panel skeleton-welcome position-relative overflow-hidden p-4 mb-4">
          <div className="skeleton-line mb-3" style={{ width: '40%', height: '24px' }}></div>
          <div className="skeleton-line mb-2" style={{ width: '85%', height: '14px' }}></div>
          <div className="skeleton-line mb-4" style={{ width: '60%', height: '14px' }}></div>
          <div className="d-flex gap-3">
            <div className="skeleton-btn" style={{ width: '180px', height: '38px', borderRadius: '10px' }}></div>
            <div className="skeleton-btn" style={{ width: '150px', height: '38px', borderRadius: '10px' }}></div>
          </div>
        </section>
      ) : (
        <section className="dashboard-welcome-panel position-relative overflow-hidden p-4 mb-4">
          <div className="welcome-glow position-absolute" />
          <h4 className="welcome-title mb-2">Deploy and Monitor Dialing Sheets</h4>
          <p className="welcome-subtext mb-3">
            Configure campaigns, allocate active agents, process phone contact spreadsheets, and track dial metrics natively from this unified telecalling terminal.
          </p>
          <div className="d-flex gap-3">
            <Link to="/campaign" className="glass-btn-primary d-inline-flex align-items-center gap-2 py-2 px-3.5" style={{ borderRadius: '10px', fontSize: '0.85rem' }}>
              <span>Open Campaigns Console</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="5" y1="12" x2="19" y2="12"></line>
                <polyline points="12 5 19 12 12 19"></polyline>
              </svg>
            </Link>
            <Link to="/call-history" className="glass-btn-primary d-inline-flex align-items-center gap-2 py-2 px-3.5" style={{ borderRadius: '10px', fontSize: '0.85rem', background: 'rgba(22, 22, 22, 0.05)', border: '1px solid rgba(22, 22, 22, 0.1)', color: '#161616' }}>
              <span>View Call History</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
              </svg>
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

export default Dashboard;
