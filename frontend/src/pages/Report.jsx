import { useEffect, useState, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Alert } from 'react-bootstrap';
import { CALL_STATUS } from '../config/constants';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js';
import { Line, Doughnut } from 'react-chartjs-2';
import SearchableDropdown from '../components/SearchableDropdown';
import CustomDropdown from '../components/CustomDropdown';
import MultiSelectDropdown from '../components/MultiSelectDropdown';

// Register necessary ChartJS components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);

function Report() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPERADMIN';

  const handleCardClick = (statusFilter) => {
    navigate('/call-history', {
      state: {
        campaign_id: selectedCampaigns.length > 0 ? selectedCampaigns.join(',') : 'All',
        user_id: selectedUser,
        agent: selectedAgent,
        dateRange: dateRange,
        startDate: customStartDate,
        endDate: customEndDate,
        status: statusFilter
      }
    });
  };

  // Data States
  const [campaigns, setCampaigns] = useState([]);
  const [agents, setAgents] = useState([]);
  const [users, setUsers] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [denialReasons, setDenialReasons] = useState([]);
  const [callEndReasons, setCallEndReasons] = useState([]);

  // UI States
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(null); // 'goal_achieved' | 'all_results' | null
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState('');

  // Filter States
  const [selectedCampaigns, setSelectedCampaigns] = useState([]);
  const [selectedAgent, setSelectedAgent] = useState('All');
  const [selectedUser, setSelectedUser] = useState('All');
  const [dateRange, setDateRange] = useState('Today'); // 'Today', 'Last7Days', 'Last30Days', 'ThisMonth', 'Custom'
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Fetch initial data
  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const promises = [
        axios.get('/api/campaign'),
        axios.get('/api/agent'),
        axios.get('/api/report/analytics', { params: { dateRange: 'Today' } }),
        axios.get('/api/report/denial-reasons', { params: { dateRange: 'Today' } }),
        axios.get('/api/report/call-end-reasons', { params: { dateRange: 'Today' } })
      ];

      if (user?.role === 'ADMIN' || user?.role === 'SUPERADMIN') {
        promises.push(axios.get('/api/users').catch(() => ({ data: [] })));
      }

      const results = await Promise.all(promises);
      const [campaignsRes, agentsRes, analyticsRes, denialReasonsRes, callEndReasonsRes, usersRes] = results;

      setCampaigns(Array.isArray(campaignsRes.data) ? campaignsRes.data : []);
      setAgents(Array.isArray(agentsRes.data) ? agentsRes.data : []);
      setAnalytics(analyticsRes.data || null);
      setDenialReasons(Array.isArray(denialReasonsRes.data) ? denialReasonsRes.data : []);
      setCallEndReasons(Array.isArray(callEndReasonsRes.data) ? callEndReasonsRes.data : []);
      if (usersRes && Array.isArray(usersRes.data)) {
        setUsers(usersRes.data);
      }

      // Format current timestamp for "Last updated: DD MMM, HH:MM am/pm"
      const now = new Date();
      const options = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true };
      const formattedDate = now.toLocaleDateString('en-US', options);
      const parts = formattedDate.replace(',', '').split(' ');
      if (parts.length >= 4) {
        const [month, day, time, ampm] = parts;
        setLastUpdated(`${day} ${month}, ${time} ${ampm.toLowerCase()}`);
      } else {
        setLastUpdated(now.toLocaleString());
      }
    } catch (err) {
      console.error('Failed to fetch reporting data:', err);
      setError('Failed to retrieve campaign data and call histories. Please check server connection.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [user]);

  // Function to fetch filtered calls from backend
  const fetchFilteredCalls = async (filters = {}) => {
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (filters.campaign_id && filters.campaign_id !== 'All') params.campaign_id = filters.campaign_id;
      if (filters.user_id && filters.user_id !== 'All') params.user_id = filters.user_id;
      if (filters.agent && filters.agent !== 'All') params.agent = filters.agent;
      if (filters.dateRange && filters.dateRange !== 'All') {
        params.dateRange = filters.dateRange;
        if (filters.dateRange === 'Custom') {
          if (filters.startDate) params.startDate = filters.startDate;
          if (filters.endDate) params.endDate = filters.endDate;
        }
      }

      const [analyticsRes, denialReasonsRes, callEndReasonsRes] = await Promise.all([
        axios.get('/api/report/analytics', { params }),
        axios.get('/api/report/denial-reasons', { params }),
        axios.get('/api/report/call-end-reasons', { params })
      ]);
      setAnalytics(analyticsRes.data || null);
      setDenialReasons(Array.isArray(denialReasonsRes.data) ? denialReasonsRes.data : []);
      setCallEndReasons(Array.isArray(callEndReasonsRes.data) ? callEndReasonsRes.data : []);

      // Format current timestamp for "Last updated: DD MMM, HH:MM am/pm"
      const now = new Date();
      const options = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true };
      const formattedDate = now.toLocaleDateString('en-US', options);
      const parts = formattedDate.replace(',', '').split(' ');
      if (parts.length >= 4) {
        const [month, day, time, ampm] = parts;
        setLastUpdated(`${day} ${month}, ${time} ${ampm.toLowerCase()}`);
      } else {
        setLastUpdated(now.toLocaleString());
      }
    } catch (err) {
      console.error('Failed to load filtered report data:', err);
      setError('Failed to retrieve campaign data and call histories. Please check server connection.');
    } finally {
      setLoading(false);
    }
  };

  // Export report to Excel
  const handleExportExcel = async (type) => {
    try {
      setExporting(type);
      const params = { type };
      if (selectedCampaigns.length > 0) {
        params.campaign_id = selectedCampaigns.join(',');
      }
      if (selectedAgent && selectedAgent !== 'All') params.agent = selectedAgent;
      if (selectedUser && selectedUser !== 'All') params.user_id = selectedUser;
      if (dateRange && dateRange !== 'All') {
        params.dateRange = dateRange;
        if (dateRange === 'Custom') {
          if (customStartDate) params.startDate = customStartDate;
          if (customEndDate) params.endDate = customEndDate;
        }
      }

      const response = await axios.get('/api/report/export-excel', {
        params,
        responseType: 'blob'
      });

      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const typeLabel = type === 'goal_achieved' ? 'Goal_Achieved' : 'All_Results';
      link.setAttribute('download', `Report_${typeLabel}_${new Date().toISOString().split('T')[0]}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export report excel:', err);
      setError('Failed to export Excel report. Please try again.');
    } finally {
      setExporting(null);
    }
  };

  // Dynamic KPI Metric Calculations from backend aggregated analytics
  const summary = analytics?.summary || {};
  const totalCallsMade = summary.totalCalls || 0;
  const callsConnected = summary.connectedCalls || 0;
  const callsInitiated = summary.initiatedCalls || 0;
  const callFailures = summary.failedCalls || 0;
  const callsBusy = summary.busyCalls || 0;
  const callsCanceled = summary.canceledCalls || 0;
  const avgCallDuration = summary.avgDuration || 0;

  // Dynamic Tone statistics derived directly from backend analytics
  const toneStats = useMemo(() => {
    return analytics?.toneStats || {
      Neutral: 0,
      Happy: 0,
      Cooperative: 0,
      Frustrated: 0,
      Dismissive: 0
    };
  }, [analytics]);

  // Group and count records based on the call_end_reason values
  const callEndReasonStats = useMemo(() => {
    const stats = {
      CUSTOMER_HANGUP: 0,
      INTERNAL_ERROR: 0,
      AI_END_CALL: 0,
      AI_VOICEMAIL: 0,
      AI_TRANSFER: 0,
      SILENCE_TIMEOUT: 0
    };

    if (Array.isArray(callEndReasons)) {
      callEndReasons.forEach(item => {
        if (item.reason && stats[item.reason] !== undefined) {
          stats[item.reason] = item.count;
        }
      });
    }

    return stats;
  }, [callEndReasons]);

  // Reset filters back to initial values
  const handleResetFilters = () => {
    setSelectedCampaigns([]);
    setSelectedAgent('All');
    setSelectedUser('All');
    setDateRange('Today');
    setCustomStartDate('');
    setCustomEndDate('');
    fetchFilteredCalls({ dateRange: 'Today' });
  };

  const handleApplyFilters = () => {
    fetchFilteredCalls({
      campaign_id: selectedCampaigns.length > 0 ? selectedCampaigns.join(',') : 'All',
      agent: selectedAgent,
      user_id: selectedUser,
      dateRange: dateRange,
      startDate: customStartDate,
      endDate: customEndDate
    });
  };

  // 1. Line Chart: Daily Call Grouping & Metrics from backend analytics
  const dailyGroups = useMemo(() => {
    return analytics?.dailyTrends || [];
  }, [analytics]);

  const lineData = {
    labels: dailyGroups.map(g => g.label),
    datasets: [
      {
        label: 'Calls Made',
        data: dailyGroups.map(g => g.callsMade),
        borderColor: '#3B82F6',
        backgroundColor: 'rgba(59, 130, 246, 0.05)',
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 6,
      },
      {
        label: 'Connected',
        data: dailyGroups.map(g => g.connected),
        borderColor: '#10B981',
        backgroundColor: 'transparent',
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 6,
      },
      {
        label: 'Meaningful',
        data: dailyGroups.map(g => g.meaningful),
        borderColor: '#8B5CF6',
        backgroundColor: 'transparent',
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 6,
      },
      {
        label: 'Failed',
        data: dailyGroups.map(g => g.failed),
        borderColor: '#EF4444',
        backgroundColor: 'transparent',
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 6,
      }
    ]
  };

  const lineOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        backgroundColor: '#1f2937',
        titleFont: { family: 'Inter, sans-serif', weight: '700' },
        bodyFont: { family: 'Inter, sans-serif' },
        padding: 10,
        borderRadius: 8,
        mode: 'index',
        intersect: false
      }
    },
    scales: {
      y: {
        grid: {
          color: 'rgba(22, 22, 22, 0.04)'
        },
        ticks: {
          color: '#9ca3af',
          font: { family: 'Inter, sans-serif', size: 10 }
        },
        border: {
          dash: [4, 4]
        }
      },
      x: {
        grid: {
          display: false
        },
        ticks: {
          color: '#9ca3af',
          font: { family: 'Inter, sans-serif', size: 10 }
        }
      }
    }
  };

  // 2. Donut Chart: Service Denial Reasons (Aggregated by Backend)
  const groupedDenialReasons = useMemo(() => {
    const reasonsArray = Array.isArray(denialReasons) ? denialReasons : [];
    const total = reasonsArray.reduce((sum, item) => sum + (item.count || 0), 0);
    return {
      reasons: reasonsArray,
      total
    };
  }, [denialReasons]);

  const denialColors = ['#EE5C06', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#06B6D4', '#EC4899', '#3B82F6', '#14B8A6'];
  const denialData = {
    labels: groupedDenialReasons.reasons.map(r => r.reason),
    datasets: [
      {
        data: groupedDenialReasons.reasons.map(r => r.count),
        backgroundColor: groupedDenialReasons.reasons.map((_, i) => denialColors[i % denialColors.length]),
        borderWidth: 0,
        hoverOffset: 4
      }
    ]
  };

  const donutOptions = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '70%',
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        backgroundColor: '#1f2937',
        titleFont: { family: 'Inter, sans-serif', weight: '700' },
        bodyFont: { family: 'Inter, sans-serif' },
        padding: 8,
        borderRadius: 8
      }
    }
  };

  return (
    <div className="report-page-container">
      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
        <span className="page-subtitle text-uppercase font-weight-bold" style={{ letterSpacing: '0.5px' }}>
          Performance Analytics Overview
        </span>

        {/* Download Buttons: only appear when campaign(s) are selected */}
        {selectedCampaigns && selectedCampaigns.length > 0 && (
          <div className="export-actions-header d-flex align-items-center gap-2">
            <button
              type="button"
              className="btn-export-goal"
              onClick={() => handleExportExcel('goal_achieved')}
              disabled={exporting !== null}
              title="Download Goal Achieved calls in Excel"
            >
              {exporting === 'goal_achieved' ? (
                <div className="spinner-border spinner-border-sm" role="status" style={{ width: '11px', height: '11px' }}></div>
              ) : (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                </svg>
              )}
              <span>Download Goal Achieved</span>
            </button>
            <button
              type="button"
              className="btn-export-all"
              onClick={() => handleExportExcel('all_results')}
              disabled={exporting !== null}
              title="Download All call logs in Excel"
            >
              {exporting === 'all_results' ? (
                <div className="spinner-border spinner-border-sm" role="status" style={{ width: '11px', height: '11px' }}></div>
              ) : (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
              )}
              <span>Download All Results</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <Alert variant="danger" className="glass-alert mb-4">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <span>{error}</span>
        </Alert>
      )}

      {/* Top Custom Filters Panel */}
      <section className="filters-panel">
        {/* Campaign Select */}
        <div className="filter-item">
          <label htmlFor="campaign-filter">Campaign(s)</label>
          <MultiSelectDropdown
            id="campaign-filter"
            value={selectedCampaigns}
            onChange={(val) => setSelectedCampaigns(val)}
            options={campaigns}
            placeholder="Search campaigns..."
            allLabel="All Campaigns"
          />
        </div>

        {/* User Account Select (Only for Admin & Super Admin) */}
        {isAdmin && (
          <div className="filter-item">
            <label htmlFor="user-filter">User Account</label>
            <SearchableDropdown
              id="user-filter"
              value={selectedUser}
              onChange={(val) => setSelectedUser(val)}
              options={[{ id: 'All', name: 'All Users' }, ...users.map(u => ({ id: u.id, name: u.name || u.email }))]}
              placeholder="Search user..."
            />
          </div>
        )}

        {/* Assistant (Agent) Select */}
        <div className="filter-item">
          <label htmlFor="assistant-filter">Assistant</label>
          <CustomDropdown
            id="assistant-filter"
            value={selectedAgent}
            onChange={(val) => setSelectedAgent(val)}
            options={[{ id: 'All', name: 'All Agents' }, ...agents.map(a => ({ id: a.id, name: a.agent_name }))]}
          />
        </div>

        {/* Date Range Select */}
        <div className="filter-item">
          <label htmlFor="date-range-filter">Date Range</label>
          <CustomDropdown
            id="date-range-filter"
            value={dateRange}
            onChange={(val) => setDateRange(val)}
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

        {/* Custom Date Inputs */}
        {dateRange === 'Custom' && (
          <>
            <div className="filter-item">
              <label htmlFor="start-date-input">Start Date</label>
              <input
                id="start-date-input"
                type="date"
                className="filter-select"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', border: '1px solid hsl(var(--border))' }}
              />
            </div>
            <div className="filter-item">
              <label htmlFor="end-date-input">End Date</label>
              <input
                id="end-date-input"
                type="date"
                className="filter-select"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', border: '1px solid hsl(var(--border))' }}
              />
            </div>
          </>
        )}

        {/* Reset Actions and Timestamp details */}
        <div className="reset-btn-container d-flex gap-2">
          <button
            className="btn-apply-filters d-inline-flex align-items-center justify-content-center gap-1.5"
            onClick={handleApplyFilters}
            id="apply-filters-btn"
            style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', fontWeight: '600' }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span>Apply</span>
          </button>
          <button
            className="btn-reset-filters d-inline-flex align-items-center justify-content-center gap-1.5"
            onClick={handleResetFilters}
            id="reset-filters-btn"
            style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', fontWeight: '600' }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M23 4v6h-6"></path>
              <path d="M1 20v-6h6"></path>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
            </svg>
            <span>Reset</span>
          </button>
        </div>
      </section>

      {loading ? (
        <>
          {/* Premium Visual Metrics Cards Skeleton */}
          <section className="metrics-grid">
            {Array.from({ length: 7 }).map((_, idx) => (
              <div key={idx} className="metric-card skeleton-card">
                <div className="skeleton-line mb-3" style={{ width: '40%', height: '14px' }}></div>
                <div className="d-flex justify-content-between align-items-center">
                  <div className="skeleton-line" style={{ width: '50%', height: '32px' }}></div>
                  <div className="skeleton-icon" style={{ width: '36px', height: '36px', borderRadius: '8px' }}></div>
                </div>
              </div>
            ))}
          </section>


          {/* Skeleton Section 1 (Line Chart) */}
          <section className="row g-4 analytics-section-row">
            <div className="col-12">
              <div className="analytics-card skeleton-card" style={{ height: '390px' }}>
                <div className="skeleton-line mb-4" style={{ width: '40%', height: '20px' }}></div>
                <div className="skeleton-line w-100 flex-grow-1" style={{ height: '240px', borderRadius: '12px' }}></div>
              </div>
            </div>
          </section>


        </>
      ) : (
        <>
          {/* Premium Visual Metrics Cards */}
          <section className="metrics-grid">
            {/* Card 1: Total Calls Made */}
            <div className="metric-card theme-orange" onClick={() => handleCardClick('All')} style={{ cursor: 'pointer' }}>
              <p className="metric-label text-secondary mb-1">Total Calls Made</p>
              <div className="d-flex justify-content-between align-items-center">
                <h3 className="metric-value mb-0" style={{ color: '#FF6B00', fontWeight: '800' }}>{totalCallsMade}</h3>
                <div className="p-2.5 rounded-3" style={{ background: 'rgba(255, 107, 0, 0.05)', color: '#FF6B00' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                  </svg>
                </div>
              </div>
            </div>

            {/* Card 2: Initiated Calls */}
            <div className="metric-card theme-blue" onClick={() => handleCardClick('Initiated')} style={{ cursor: 'pointer' }}>
              <p className="metric-label text-secondary mb-1">Initiated</p>
              <div className="d-flex justify-content-between align-items-center">
                <h3 className="metric-value mb-0" style={{ color: '#3b82f6', fontWeight: '800' }}>{callsInitiated}</h3>
                <div className="p-2.5 rounded-3" style={{ background: 'rgba(59, 130, 246, 0.05)', color: '#3b82f6' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10"></circle>
                    <polygon points="10 8 16 12 10 16 10 8"></polygon>
                  </svg>
                </div>
              </div>
            </div>

            {/* Card 3: Connected Calls */}
            <div className="metric-card theme-green" onClick={() => handleCardClick('Connected')} style={{ cursor: 'pointer' }}>
              <p className="metric-label text-secondary mb-1">Connected</p>
              <div className="d-flex justify-content-between align-items-center">
                <h3 className="metric-value mb-0" style={{ color: '#10b981', fontWeight: '800' }}>{callsConnected}</h3>
                <div className="p-2.5 rounded-3" style={{ background: 'rgba(16, 185, 129, 0.05)', color: '#10b981' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                    <polyline points="22 4 12 14.01 9 11.01"></polyline>
                  </svg>
                </div>
              </div>
            </div>

            {/* Card 4: Busy Calls */}
            <div className="metric-card theme-light-orange" onClick={() => handleCardClick('Busy')} style={{ cursor: 'pointer' }}>
              <p className="metric-label text-secondary mb-1">Busy</p>
              <div className="d-flex justify-content-between align-items-center">
                <h3 className="metric-value mb-0" style={{ color: '#EE5C06', fontWeight: '800' }}>{callsBusy}</h3>
                <div className="p-2.5 rounded-3" style={{ background: 'rgba(255, 144, 19, 0.05)', color: '#EE5C06' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                  </svg>
                </div>
              </div>
            </div>

            {/* Card 5: Failed Calls */}
            <div className="metric-card theme-red" onClick={() => handleCardClick('Failed')} style={{ cursor: 'pointer' }}>
              <p className="metric-label text-secondary mb-1">Failed</p>
              <div className="d-flex justify-content-between align-items-center">
                <h3 className="metric-value mb-0" style={{ color: '#ef4444', fontWeight: '800' }}>{callFailures}</h3>
                <div className="p-2.5 rounded-3" style={{ background: 'rgba(239, 68, 68, 0.05)', color: '#ef4444' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                  </svg>
                </div>
              </div>
            </div>

            {/* Card 6: Cancelled Calls */}
            <div className="metric-card theme-orange" onClick={() => handleCardClick('Cancelled')} style={{ cursor: 'pointer' }}>
              <p className="metric-label text-secondary mb-1">Cancelled</p>
              <div className="d-flex justify-content-between align-items-center">
                <h3 className="metric-value mb-0" style={{ color: '#FF6B00', fontWeight: '800' }}>{callsCanceled}</h3>
                <div className="p-2.5 rounded-3" style={{ background: 'rgba(255, 107, 0, 0.05)', color: '#FF6B00' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="15" y1="9" x2="9" y2="15"></line>
                    <line x1="9" y1="9" x2="15" y2="15"></line>
                  </svg>
                </div>
              </div>
            </div>

            {/* Card 7: Avg Call Duration */}
            <div className="metric-card theme-purple">
              <p className="metric-label text-secondary mb-1">Avg Call Duration</p>
              <div className="d-flex justify-content-between align-items-center">
                <h3 className="metric-value mb-0" style={{ color: '#8b5cf6', fontWeight: '800' }}>
                  {avgCallDuration ? `${Math.floor(avgCallDuration / 60)}m ${avgCallDuration % 60}s` : '0s'}
                </h3>
                <div className="p-2.5 rounded-3" style={{ background: 'rgba(139, 92, 246, 0.05)', color: '#8b5cf6' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10"></circle>
                    <polyline points="12 6 12 12 16 14"></polyline>
                  </svg>
                </div>
              </div>
            </div>
          </section>

          {/* ADVANCED ANALYTICS SECTION 1: LINE CHART */}
          <section className="row g-4 analytics-section-row">
            <div className="col-12">
              <div className="analytics-card">
                <h4 className="card-title-with-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#EE5C06" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline>
                    <polyline points="17 6 23 6 23 12"></polyline>
                  </svg>
                  {(dateRange === 'Today' || dateRange === 'Yesterday') ? 'Hourly Call Metrics (9 AM – 8 PM) & Service Acceptance' : 'Daily Call Metrics & Service Acceptance'}
                </h4>
                <div className="chart-canvas-wrapper">
                  <Line data={lineData} options={lineOptions} />
                </div>
                {/* Custom Legend */}
                <div className="d-flex justify-content-center flex-wrap gap-4 mt-4" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#4b5563' }}>
                  <div className="d-flex align-items-center gap-2">
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#3B82F6', display: 'inline-block' }}></span>
                    <span>Calls Made</span>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#10B981', display: 'inline-block' }}></span>
                    <span>Connected</span>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#8B5CF6', display: 'inline-block' }}></span>
                    <span>Meaningful</span>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#EF4444', display: 'inline-block' }}></span>
                    <span>Failed</span>
                  </div>
                </div>
              </div>
            </div>
          </section>


        </>
      )}
    </div>
  );
}

export default Report;
