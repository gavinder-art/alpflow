import { useEffect, useState, useMemo, useRef } from 'react';
import axios from 'axios';
import html2canvas from 'html2canvas';
import { Doughnut, Bar } from 'react-chartjs-2';
import CustomDropdown from './CustomDropdown';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend
} from 'chart.js';

// Register necessary ChartJS components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend
);

const chartOptionsBase = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      display: true,
      position: 'top',
      labels: {
        font: { family: 'Outfit, sans-serif', size: 10, weight: '600' },
        color: '#4b5563',
        usePointStyle: true,
        padding: 10
      }
    },
    tooltip: {
      backgroundColor: '#1f2937',
      titleFont: { family: 'Outfit, sans-serif', weight: '700' },
      bodyFont: { family: 'Outfit, sans-serif' },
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
        font: { family: 'Outfit, sans-serif', size: 9 },
        stepSize: 1,
        precision: 0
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
        font: { family: 'Outfit, sans-serif', size: 9 }
      }
    }
  }
};

const doughnutOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      display: false
    },
    tooltip: {
      backgroundColor: '#1f2937',
      titleFont: { family: 'Outfit, sans-serif', weight: '700' },
      bodyFont: { family: 'Outfit, sans-serif' },
      padding: 8,
      borderRadius: 8,
    }
  },
  cutout: '65%'
};

function CampaignAnalytics({ campaignId, campaignName, onGoalClick }) {
  const cardColClass = 'col-lg col-md-4 col-6';

  const [agentFilter, setAgentFilter] = useState('All');
  const [chart3Type, setChart3Type] = useState('doughnut');

  const [analyticsData, setAnalyticsData] = useState(null);
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState(null);

  const [analyticsDateRange, setAnalyticsDateRange] = useState('All');
  const [analyticsStartDate, setAnalyticsStartDate] = useState('');
  const [analyticsEndDate, setAnalyticsEndDate] = useState('');

  const fetchAnalyticsData = async (
    range = analyticsDateRange,
    start = analyticsStartDate,
    end = analyticsEndDate,
    agent = agentFilter
  ) => {
    if (!campaignId) return;
    setIsLoadingAnalytics(true);
    setAnalyticsError(null);
    try {
      const params = {
        dateRange: range,
        timezoneOffset: new Date().getTimezoneOffset()
      };
      if (range === 'Custom') {
        if (start) params.startDate = start;
        if (end) params.endDate = end;
      }
      if (agent && agent !== 'All') {
        params.agentId = agent;
      }
      const res = await axios.get(`/api/campaign/${campaignId}/analytics`, { params });
      setAnalyticsData(res.data);
    } catch (err) {
      console.error('Failed to fetch campaign analytics:', err);
      setAnalyticsError(err.response?.data?.message || 'Failed to load campaign analytics.');
    } finally {
      setIsLoadingAnalytics(false);
    }
  };

  useEffect(() => {
    setAgentFilter('All');
    fetchAnalyticsData('All', '', '', 'All');
  }, [campaignId]);

  const handleApplyAnalyticsFilters = () => {
    fetchAnalyticsData(analyticsDateRange, analyticsStartDate, analyticsEndDate, agentFilter);
  };

  // Compile agent selection dropdown options dynamically
  const agentOptions = useMemo(() => {
    const list = [{ id: 'All', name: 'All Agents' }];
    if (analyticsData?.agentsList) {
      analyticsData.agentsList.forEach(a => {
        if (a.id !== 'All' && !list.some(item => item.id === a.id)) {
          list.push({ id: a.id, name: a.name });
        }
      });
    }
    return list;
  }, [analyticsData]);

  const selectedAgentName = useMemo(() => {
    const matched = agentOptions.find(o => o.id === agentFilter);
    return matched ? matched.name : agentFilter;
  }, [agentFilter, agentOptions]);

  // Outcome stats list for table view & chart
  const outcomeStats = useMemo(() => {
    if (!analyticsData || !analyticsData.statusDistribution) {
      return { items: [], total: 0 };
    }
    const dist = { ...analyticsData.statusDistribution };
    if (dist.RETRY_SCHEDULED) {
      dist.CALLBACK_SCHEDULED = (dist.CALLBACK_SCHEDULED || 0) + dist.RETRY_SCHEDULED;
    }
    const mapping = [
      { key: 'CONNECTED', label: 'Connected', color: '#10b981', hoverColor: '#059669' },
      { key: 'CALLBACK_SCHEDULED', label: 'Callback Scheduled', color: '#7c3aed', hoverColor: '#6d28d9' },
      { key: 'BUSY', label: 'Busy', color: '#f59e0b', hoverColor: '#d97706' },
      { key: 'NO_ANSWER', label: 'No Answer', color: '#3b82f6', hoverColor: '#2563eb' },
      { key: 'INITIATED', label: 'Initiated', color: '#06b6d4', hoverColor: '#0891b2' },
      { key: 'QUEUED', label: 'Queued', color: '#94a3b8', hoverColor: '#64748b' },
      { key: 'FAILED', label: 'Failed', color: '#ef4444', hoverColor: '#dc2626' },
      { key: 'FAILED_DND', label: 'DND Failed', color: '#ec4899', hoverColor: '#db2777' },
      { key: 'CANCELED', label: 'Canceled', color: '#6b7280', hoverColor: '#4b5563' },
    ];
    const activeMapping = mapping.filter(m => dist[m.key] > 0);
    const finalMapping = activeMapping.length > 0 ? activeMapping : mapping;
    const items = finalMapping.map(m => ({
      ...m,
      value: dist[m.key] || 0
    }));
    const total = items.reduce((sum, item) => sum + item.value, 0);
    return { items, total };
  }, [analyticsData]);

  // Call Outcomes Chart data
  const outcomeChartData = useMemo(() => {
    const { items } = outcomeStats;
    if (items.length === 0) {
      return { labels: [], datasets: [] };
    }
    return {
      labels: items.map(m => m.label),
      datasets: [
        {
          label: 'Contacts',
          data: items.map(m => m.value),
          backgroundColor: items.map(m => m.color),
          hoverBackgroundColor: items.map(m => m.hoverColor),
          borderWidth: chart3Type === 'doughnut' ? 2 : 1.5,
          borderColor: chart3Type === 'doughnut' ? '#ffffff' : items.map(m => m.color),
          borderRadius: chart3Type === 'doughnut' ? 0 : 8,
          barThickness: 18,
        }
      ]
    };
  }, [outcomeStats, chart3Type]);

  // Duration stats percentages
  const durationStats = useMemo(() => {
    if (!analyticsData || !analyticsData.durationDistribution) {
      return { under15s: 0, from15sTo60s: 0, from1mTo3m: 0, over3m: 0, total: 0 };
    }
    const dist = analyticsData.durationDistribution;
    const total = (dist.under15s || 0) + (dist.from15sTo60s || 0) + (dist.from1mTo3m || 0) + (dist.over3m || 0);
    if (total === 0) return { under15s: 0, from15sTo60s: 0, from1mTo3m: 0, over3m: 0, total: 0 };
    return {
      under15s: Math.round(((dist.under15s || 0) / total) * 100),
      from15sTo60s: Math.round(((dist.from15sTo60s || 0) / total) * 100),
      from1mTo3m: Math.round(((dist.from1mTo3m || 0) / total) * 100),
      over3m: Math.round(((dist.over3m || 0) / total) * 100),
      total,
      rawUnder15s: dist.under15s || 0,
      rawFrom15sTo60s: dist.from15sTo60s || 0,
      rawFrom1mTo3m: dist.from1mTo3m || 0,
      rawOver3m: dist.over3m || 0
    };
  }, [analyticsData]);

  const handleClearAgentFilter = () => {
    setAgentFilter('All');
    fetchAnalyticsData(analyticsDateRange, analyticsStartDate, analyticsEndDate, 'All');
  };

  const totalCalls = (analyticsData?.summary?.totalContacts !== undefined && analyticsData?.summary?.totalContacts !== null)
    ? analyticsData.summary.totalContacts
    : (analyticsData?.summary?.totalCallsInitiated || 0);
  const connectedCalls = analyticsData?.summary?.totalCallsConnected || 0;
  const meaningfulConversations = analyticsData?.summary?.totalMeaningfulConversations || 0;
  const goalCount = analyticsData?.summary?.totalGoalsAchieved || 0;

  // Funnel Conversion Logic
  const totalCallsRatio = totalCalls > 0 ? 100 : 0;
  const connectedRatio = totalCalls > 0 ? Math.round((connectedCalls / totalCalls) * 100) : 0;
  const meaningfulConversationRatio = connectedCalls > 0 ? Math.round((meaningfulConversations / connectedCalls) * 100) : 0;

  const goalKey = analyticsData?.summary?.goalKey || 'appointment_status';
  const goalRatio = connectedCalls > 0 ? Math.round((goalCount / connectedCalls) * 100) : 0;

  const formatGoalKeyLabel = (key) => {
    if (!key) return '';
    return key
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };
  const goalLabel = formatGoalKeyLabel(goalKey);

  const [toast, setToast] = useState({ message: '', type: '' });
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast({ message: '', type: '' }), 3000);
  };

  const summaryCardRef = useRef(null);

  const handleCopySummary = async () => {
    if (!summaryCardRef.current) return;
    try {
      const canvas = await html2canvas(summaryCardRef.current, {
        scale: 2,
        backgroundColor: '#f8fafc',
        useCORS: true,
        logging: false,
        onclone: (clonedDoc, element) => {
          element.style.background = 'linear-gradient(135deg, #ffffff 0%, #fffcf8 100%)';
          element.style.border = '1px solid rgba(255, 144, 19, 0.2)';
          element.style.boxShadow = '0 10px 25px -5px rgba(255, 144, 19, 0.08)';
          element.style.padding = '20px';
          const headerElement = element.querySelector('h5');
          if (headerElement) {
            headerElement.style.color = '#111827';
            headerElement.style.borderLeft = '3.5px solid #EE5C06';
            headerElement.style.paddingLeft = '10px';
          }
        }
      });

      canvas.toBlob(async (blob) => {
        if (!blob) {
          showToast('Failed to generate image.', 'danger');
          return;
        }
        try {
          if (navigator.clipboard && window.ClipboardItem) {
            const item = new ClipboardItem({ 'image/png': blob });
            await navigator.clipboard.write([item]);
            showToast('Campaign summary copied to clipboard as image.', 'success');
          } else {
            showToast('Clipboard image copy not supported in this browser.', 'warning');
          }
        } catch (err) {
          console.error('Failed to copy image to clipboard:', err);
          showToast('Failed to copy image to clipboard.', 'danger');
        }
      }, 'image/png');
    } catch (err) {
      console.error('Error rendering summary card image:', err);
      showToast('Failed to generate card image.', 'danger');
    }
  };

  return (
    <div className="campaign-analytics-tab animate-fade-in">

      {/* Metric summary KPI Cards */}
      {isLoadingAnalytics ? (
        <div className="row g-3 mb-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className={cardColClass}>
              <div className="metric-card p-3 d-flex align-items-center gap-3 skeleton-card">
                <div className="skeleton-icon" style={{ width: '40px', height: '40px', borderRadius: '12px' }}></div>
                <div className="flex-grow-1">
                  <div className="skeleton-line mb-2" style={{ width: '35px', height: '16px' }}></div>
                  <div className="skeleton-line" style={{ width: '70px', height: '10px' }}></div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="row g-3 mb-4">

          {/* Total Contacts */}
          <div className={cardColClass}>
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
                  {analyticsData?.summary?.totalContacts || 0}
                </h3>
                <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Total Contacts</span>
              </div>
            </div>
          </div>

          {/* Total Dials */}
          <div className={cardColClass}>
            <div className="metric-card p-3 d-flex align-items-center gap-3 theme-cyan">
              <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(6, 182, 212, 0.06)', color: '#06b6d4', flexShrink: 0 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                </svg>
              </div>
              <div className="w-100">
                <h3 className="mb-0 text-dark d-flex align-items-baseline justify-content-between" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                  {analyticsData?.summary?.totalCallsInitiated || 0}
                </h3>
                <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Total Dials</span>
              </div>
            </div>
          </div>

          {/* Total Connected Calls */}
          <div className={cardColClass}>
            <div className="metric-card p-3 d-flex align-items-center gap-3 theme-green">
              <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.06)', color: '#10b981', flexShrink: 0 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M15.05 5A5 5 0 0 1 19 8.95M15.05 1A9 9 0 0 1 23 8.94m-1 7.98v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                </svg>
              </div>
              <div className="w-100">
                <h3 className="mb-0 text-dark d-flex align-items-baseline justify-content-between" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                  {analyticsData?.summary?.totalConnectedCalls || 0}
                </h3>
                <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Total Connected Calls</span>
              </div>
            </div>
          </div>

          {/* Connections */}
          <div className={cardColClass}>
            <div className="metric-card p-3 d-flex align-items-center gap-3 theme-green">
              <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.06)', color: '#10b981', flexShrink: 0 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
              </div>
              <div className="w-100">
                <h3 className="mb-0 text-dark d-flex align-items-center" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                  {analyticsData?.summary?.totalCallsConnected || 0}
                  {(analyticsData?.summary?.totalContacts > 0 || analyticsData?.summary?.totalCallsInitiated > 0) && (
                    <span className="kpi-trend-badge trend-up">
                      {Math.round((analyticsData.summary.totalCallsConnected / (analyticsData.summary.totalContacts || analyticsData.summary.totalCallsInitiated)) * 100)}%
                    </span>
                  )}
                </h3>
                <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Connections</span>
              </div>
            </div>
          </div>

          {/* Meaningful Ratio */}
          <div className={cardColClass}>
            <div className="metric-card p-3 d-flex align-items-center gap-3 theme-amber">
              <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.06)', color: '#f59e0b', flexShrink: 0 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
              </div>
              <div className="w-100">
                <h3 className="mb-0 text-dark d-flex align-items-center" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                  {analyticsData?.summary?.totalMeaningfulConversations || 0}
                  {(analyticsData?.summary?.totalContacts > 0 || analyticsData?.summary?.totalCallsConnected > 0) && (
                    <span className="kpi-trend-badge trend-neutral" style={{ backgroundColor: 'rgba(245, 158, 11, 0.08)', color: '#f59e0b' }}>
                      {Math.round((analyticsData.summary.totalMeaningfulConversations / (analyticsData.summary.totalContacts || analyticsData.summary.totalCallsConnected)) * 100)}%
                    </span>
                  )}
                </h3>
                <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>Conversations</span>
              </div>
            </div>
          </div>

          {/* Goals Achieved */}
          <div className={cardColClass}>
            <div
              className="metric-card p-3 d-flex align-items-center gap-3 theme-purple"
              onClick={() => {
                if (onGoalClick) {
                  onGoalClick({
                    goalKey: analyticsData?.summary?.goalKey,
                    goalLabel: analyticsData?.summary?.goalLabel || 'Goal Achieved'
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
                  <polyline points="7 3 7 8 15 8"></polyline>
                </svg>
              </div>
              <div className="w-100">
                <h3 className="mb-0 text-dark d-flex align-items-center" style={{ fontWeight: 800, fontSize: '1.25rem' }}>
                  {analyticsData?.summary?.totalGoalsAchieved !== undefined ? analyticsData.summary.totalGoalsAchieved : (analyticsData?.summary?.totalAppointmentsBooked || 0)}
                  {(analyticsData?.summary?.totalContacts > 0 || analyticsData?.summary?.totalCallsConnected > 0) && (
                    <span className="kpi-trend-badge trend-up" style={{ backgroundColor: 'rgba(139, 92, 246, 0.08)', color: '#8b5cf6' }}>
                      {Math.round(((analyticsData?.summary?.totalGoalsAchieved || 0) / (analyticsData.summary.totalContacts || analyticsData.summary.totalCallsConnected)) * 100)}%
                    </span>
                  )}
                </h3>
                <span className="text-secondary small" style={{ fontSize: '0.725rem', fontWeight: 600 }}>
                  {analyticsData?.summary?.goalLabel || 'Goal Achieved'}
                </span>
              </div>
            </div>
          </div>



        </div>
      )}

      {/* Grid Dashboard Layout */}
      {isLoadingAnalytics ? (
        <div className="row g-4">
          <div className="col-lg-4 col-md-6 col-12">
            <div className="glass-panel p-4 skeleton-card mb-4" style={{ height: '280px' }}></div>
          </div>
          <div className="col-lg-4 col-md-6 col-12">
            <div className="glass-panel p-4 skeleton-card mb-4" style={{ height: '280px' }}></div>
          </div>
          <div className="col-lg-4 col-md-12 col-12">
            <div className="glass-panel p-4 skeleton-card" style={{ height: '280px' }}></div>
          </div>
        </div>
      ) : analyticsError ? (
        <div className="alert alert-danger" role="alert">
          {analyticsError}
        </div>
      ) : (
        <>
          {(!analyticsData || analyticsData.summary?.totalCallsInitiated === 0) ? (
            /* Empty State */
            <div className="d-flex flex-column align-items-center justify-content-center text-center p-5 border bg-white rounded-3 shadow-sm mb-4" style={{ minHeight: '300px', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)' }}>
              <div className="p-3 bg-light rounded-circle mb-3">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="1.5">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="9" y1="9" x2="15" y2="9"></line>
                  <line x1="9" y1="13" x2="15" y2="13"></line>
                  <line x1="9" y1="17" x2="13" y2="17"></line>
                </svg>
              </div>
              <h5 className="mb-2" style={{ fontWeight: 700, color: '#161616' }}>No Analytics Data Found</h5>
              <p className="text-secondary small mb-0" style={{ maxWidth: '400px' }}>
                No calls logged for this {agentFilter !== 'All' ? 'agent' : 'campaign'} during the selected date range.
              </p>
            </div>
          ) : (
            <div className="row g-4 analytics-dashboard-grid mb-4">

              {/* COLUMN 1: Outcome Doughnut */}
              <div className="col-lg-4 col-md-6 col-12">
                <div className="glass-panel p-3.5 d-flex flex-column h-100" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)', minHeight: '280px', overflow: 'hidden' }}>
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <h5 className="mb-0 text-dark" style={{ fontWeight: 700, fontSize: '0.875rem' }}>Call Outcomes</h5>
                    <div className="chart-toggle-pill" style={{ padding: '2px' }}>
                      <button
                        className={`toggle-btn ${chart3Type === 'doughnut' ? 'active' : ''}`}
                        onClick={() => setChart3Type('doughnut')}
                        style={{ padding: '2px 8px', fontSize: '0.65rem' }}
                      >
                        Pie
                      </button>
                      <button
                        className={`toggle-btn ${chart3Type === 'bar' ? 'active' : ''}`}
                        onClick={() => setChart3Type('bar')}
                        style={{ padding: '2px 8px', fontSize: '0.65rem' }}
                      >
                        Bar
                      </button>
                    </div>
                  </div>

                  {chart3Type === 'doughnut' ? (
                    <div className="d-flex align-items-center justify-content-center flex-grow-1 my-auto" style={{ minHeight: '190px', gap: '16px' }}>
                      {/* Donut Chart - Prominent & clean */}
                      <div style={{ position: 'relative', width: '185px', height: '185px', flexShrink: 0 }}>
                        <Doughnut data={outcomeChartData} options={doughnutOptions} />
                      </div>

                      {/* Outcomes Table - Compact width, tight gap between label & number */}
                      <div className="my-auto" style={{ maxHeight: '185px', overflowY: 'auto' }}>
                        <table style={{ width: 'auto', borderCollapse: 'collapse', fontSize: '0.725rem' }}>
                          <tbody>
                            {outcomeStats.items.map((item) => (
                              <tr key={item.key}>
                                <td style={{ padding: '3px 16px 3px 0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                                  <div className="d-flex align-items-center" style={{ gap: '8px' }}>
                                    <span
                                      style={{
                                        display: 'inline-block',
                                        width: '7px',
                                        height: '7px',
                                        borderRadius: '50%',
                                        backgroundColor: item.color,
                                        flexShrink: 0
                                      }}
                                    />
                                    <span
                                      style={{
                                        fontWeight: 500,
                                        color: '#4b5563',
                                        fontSize: '0.725rem'
                                      }}
                                    >
                                      {item.label}
                                    </span>
                                  </div>
                                </td>
                                <td style={{ padding: '3px 0 3px 0', textAlign: 'right', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                                  <span
                                    className="text-dark"
                                    style={{
                                      fontWeight: 700,
                                      fontSize: '0.75rem'
                                    }}
                                  >
                                    {item.value}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="chart-container mt-auto mb-auto" style={{ position: 'relative', height: '190px', width: '100%', overflow: 'hidden' }}>
                      <Bar data={outcomeChartData} options={{ ...chartOptionsBase, plugins: { ...chartOptionsBase.plugins, legend: { display: false } } }} />
                    </div>
                  )}
                </div>
              </div>

              {/* COLUMN 2: Goals division progress bar */}
              <div className="col-lg-4 col-md-6 col-12">
                <div className="glass-panel p-3.5 d-flex flex-column h-100" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)', minHeight: '280px' }}>
                  <h5 className="mb-2.5 text-dark" style={{ fontWeight: 700, fontSize: '0.875rem' }}>
                    Goal Breakdown: {analyticsData?.summary?.goalLabel || 'Goal Key'}
                  </h5>

                  <div className="d-flex flex-column gap-2 flex-grow-1 justify-content-start" style={{ overflowY: 'auto', paddingRight: '4px' }}>
                    {(() => {
                      const dist = analyticsData?.goalValuesDistribution || {};
                      const keys = Object.keys(dist);
                      if (keys.length === 0) return <div className="text-secondary small text-center py-4 my-auto">No goal responses logged yet</div>;

                      const total = keys.reduce((sum, k) => sum + dist[k], 0);
                      const colors = [
                        '#8b5cf6', '#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4', '#6b7280'
                      ];

                      return keys.map((key, idx) => {
                        const count = dist[key];
                        const percent = total > 0 ? Math.round((count / total) * 100) : 0;
                        const color = colors[idx % colors.length];
                        return (
                          <div key={key} className="goal-value-item">
                            <div className="d-flex justify-content-between align-items-center mb-1" style={{ fontSize: '0.75rem' }}>
                              <span className="d-flex align-items-center gap-1.5 text-secondary" style={{ fontWeight: 600 }}>
                                <span style={{ display: 'inline-block', width: '7px', height: '7px', borderRadius: '50%', backgroundColor: color }}></span>
                                {key}
                              </span>
                              <span className="text-dark" style={{ fontWeight: 700 }}>
                                {count} <span className="text-secondary small" style={{ fontWeight: 500 }}>({percent}%)</span>
                              </span>
                            </div>
                            <div className="progress" style={{ height: '5px', borderRadius: '3px', backgroundColor: 'rgba(22, 22, 22, 0.04)' }}>
                              <div
                                className="progress-bar"
                                role="progressbar"
                                style={{
                                  width: `${percent}%`,
                                  backgroundColor: color,
                                  borderRadius: '3px',
                                  transition: 'width 0.4s ease'
                                }}
                                aria-valuenow={percent}
                                aria-valuemin="0"
                                aria-valuemax="100"
                              ></div>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>

              {/* COLUMN 3: Call Durations Horizontal bars */}
              <div className="col-lg-4 col-md-12 col-12">
                <div className="glass-panel p-3.5 d-flex flex-column h-100" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)', minHeight: '280px' }}>
                  <h5 className="mb-2.5 text-dark" style={{ fontWeight: 700, fontSize: '0.875rem' }}>Call Durations</h5>

                  <div className="d-flex flex-column gap-2.5 flex-grow-1 justify-content-center">
                    {durationStats.total === 0 ? (
                      <div className="text-secondary small text-center py-4 my-auto">No connected calls logged</div>
                    ) : (
                      <>
                        {/* < 15s */}
                        <div>
                          <div className="d-flex justify-content-between align-items-center mb-1" style={{ fontSize: '0.75rem' }}>
                            <span className="text-secondary" style={{ fontWeight: 600 }}>Under 15s (Short Calls)</span>
                            <span className="text-dark" style={{ fontWeight: 700 }}>
                              {durationStats.rawUnder15s} <span className="text-secondary small" style={{ fontWeight: 500 }}>({durationStats.under15s}%)</span>
                            </span>
                          </div>
                          <div className="progress" style={{ height: '5px', borderRadius: '3px', backgroundColor: 'rgba(22, 22, 22, 0.04)' }}>
                            <div className="progress-bar" role="progressbar" style={{ width: `${durationStats.under15s}%`, backgroundColor: '#ef4444', borderRadius: '3px' }}></div>
                          </div>
                        </div>

                        {/* 15s - 60s */}
                        <div>
                          <div className="d-flex justify-content-between align-items-center mb-1" style={{ fontSize: '0.75rem' }}>
                            <span className="text-secondary" style={{ fontWeight: 600 }}>15s to 60s (Medium Calls)</span>
                            <span className="text-dark" style={{ fontWeight: 700 }}>
                              {durationStats.rawFrom15sTo60s} <span className="text-secondary small" style={{ fontWeight: 500 }}>({durationStats.from15sTo60s}%)</span>
                            </span>
                          </div>
                          <div className="progress" style={{ height: '5px', borderRadius: '3px', backgroundColor: 'rgba(22, 22, 22, 0.04)' }}>
                            <div className="progress-bar" role="progressbar" style={{ width: `${durationStats.from15sTo60s}%`, backgroundColor: '#f59e0b', borderRadius: '3px' }}></div>
                          </div>
                        </div>

                        {/* 1m - 3m */}
                        <div>
                          <div className="d-flex justify-content-between align-items-center mb-1" style={{ fontSize: '0.75rem' }}>
                            <span className="text-secondary" style={{ fontWeight: 600 }}>1m to 3m (Long Calls)</span>
                            <span className="text-dark" style={{ fontWeight: 700 }}>
                              {durationStats.rawFrom1mTo3m} <span className="text-secondary small" style={{ fontWeight: 500 }}>({durationStats.from1mTo3m}%)</span>
                            </span>
                          </div>
                          <div className="progress" style={{ height: '5px', borderRadius: '3px', backgroundColor: 'rgba(22, 22, 22, 0.04)' }}>
                            <div className="progress-bar" role="progressbar" style={{ width: `${durationStats.from1mTo3m}%`, backgroundColor: '#3b82f6', borderRadius: '3px' }}></div>
                          </div>
                        </div>

                        {/* > 3m */}
                        <div>
                          <div className="d-flex justify-content-between align-items-center mb-1" style={{ fontSize: '0.75rem' }}>
                            <span className="text-secondary" style={{ fontWeight: 600 }}>Over 3m (Deep Conversations)</span>
                            <span className="text-dark" style={{ fontWeight: 700 }}>
                              {durationStats.rawOver3m} <span className="text-secondary small" style={{ fontWeight: 500 }}>({durationStats.over3m}%)</span>
                            </span>
                          </div>
                          <div className="progress" style={{ height: '5px', borderRadius: '3px', backgroundColor: 'rgba(22, 22, 22, 0.04)' }}>
                            <div className="progress-bar" role="progressbar" style={{ width: `${durationStats.over3m}%`, backgroundColor: '#10b981', borderRadius: '3px' }}></div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

            </div>
          )}

          {/* Campaign Summary Section */}
          <div className="row g-4 mt-1">
            <div className="col-lg-4 col-md-12 col-12">
              <div ref={summaryCardRef} className="glass-panel p-3.5 d-flex flex-column" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22, 22, 22, 0.05)' }}>
                <div className="d-flex justify-content-between align-items-center mb-2.5">
                  <h5 className="mb-0 text-dark" style={{ fontWeight: 700, fontSize: '0.875rem' }}>Campaign Summary</h5>
                  <button
                    data-html2canvas-ignore="true"
                    className="btn btn-sm btn-outline-primary border-0 p-1.5"
                    onClick={handleCopySummary}
                    style={{ borderRadius: '6px' }}
                    title="Copy summary card image to clipboard"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                  </button>
                </div>
                <div className="d-flex flex-column justify-content-start gap-1 mt-2">
                  <div className="d-flex align-items-center pb-2 border-bottom text-uppercase" style={{ borderColor: 'rgba(22, 22, 22, 0.08)', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.04em', color: '#9ca3af' }}>
                    <span className="flex-grow-1 text-truncate">Metric</span>
                    <span className="text-end ms-2" style={{ minWidth: '55px' }}>Count</span>
                    <span className="text-end ms-2" style={{ minWidth: '120px' }}>Conversion Rate</span>
                  </div>
                  <div className="d-flex align-items-center py-2 border-bottom" style={{ borderColor: 'rgba(22, 22, 22, 0.04)', fontSize: '0.75rem' }}>
                    <span className="text-secondary flex-grow-1 text-truncate" style={{ fontWeight: 600 }}>Total Calls</span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '55px' }}>{totalCalls}</span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '120px' }}>{totalCallsRatio}%</span>
                  </div>
                  <div className="d-flex align-items-center py-2 border-bottom" style={{ borderColor: 'rgba(22, 22, 22, 0.04)', fontSize: '0.75rem' }}>
                    <span className="text-secondary flex-grow-1 text-truncate" style={{ fontWeight: 600 }}>Connected Calls</span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '55px' }}>{connectedCalls}</span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '120px' }}>{connectedRatio}%</span>
                  </div>
                  <div className="d-flex align-items-center py-2 border-bottom" style={{ borderColor: 'rgba(22, 22, 22, 0.04)', fontSize: '0.75rem' }}>
                    <span className="text-secondary flex-grow-1 text-truncate" style={{ fontWeight: 600 }}>Meaningful Conversations</span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '55px' }}>{meaningfulConversations}</span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '120px' }}>{meaningfulConversationRatio}%</span>
                  </div>
                  <div className="d-flex align-items-center py-2 border-bottom" style={{ borderColor: 'rgba(22, 22, 22, 0.04)', fontSize: '0.75rem' }}>
                    <span className="text-secondary flex-grow-1 text-truncate" style={{ fontWeight: 600 }}>{goalLabel || 'Goal Count'}</span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '55px' }}>{goalCount}</span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '120px' }}>{goalRatio}%</span>
                  </div>
                  <div className="d-flex align-items-center py-2" style={{ fontSize: '0.75rem' }}>
                    <span className="text-secondary flex-grow-1 text-truncate" style={{ fontWeight: 600 }}>Total Campaign Cost</span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '55px' }}></span>
                    <span className="text-dark text-end ms-2" style={{ fontWeight: 700, minWidth: '120px' }}>₹{Math.round(Number(analyticsData?.summary?.totalCampaignCost || 0))}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
      {toast.message && (
        <div className={`alert alert-${toast.type} position-fixed top-3 end-3 shadow-lg`} style={{ zIndex: 1100, borderRadius: '12px', right: '20px', top: '20px' }} role="alert">
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default CampaignAnalytics;