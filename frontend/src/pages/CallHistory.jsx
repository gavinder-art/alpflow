import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLocation } from 'react-router-dom';
import axios from 'axios';
import Pagination from '../components/Pagination';
import AudioPlayerModal from '../components/AudioPlayerModal';
import TranscriptView from '../components/TranscriptView';
import SearchableDropdown from '../components/SearchableDropdown';
import CustomDropdown from '../components/CustomDropdown';

function CallHistory() {
  const { user } = useAuth();

  // API Data States
  const [campaigns, setCampaigns] = useState([]);
  const [agents, setAgents] = useState([]);
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filter States
  const [selectedCampaign, setSelectedCampaign] = useState('All');
  const [selectedAgent, setSelectedAgent] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [dateRange, setDateRange] = useState('Today'); // 'Today', 'Last7Days', 'Last30Days', 'ThisMonth', 'Custom'
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [dateFilterDropdownOpen, setDateFilterDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [totalCallsCount, setTotalCallsCount] = useState(0);
  const [syncingCallId, setSyncingCallId] = useState(null);

  const location = useLocation();

  const formatColumnLabel = (key) => {
    return key
      .split('_')
      .map(word => {
        if (word === '&') return '&';
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  };

  const formatEntityValue = (val, key) => {
    if (val === null || val === undefined) return 'N/A';
    if (typeof val === 'boolean') return val ? 'Yes' : 'No';
    if (typeof val === 'string') {
      const lower = val.toLowerCase().trim();
      if (lower === 'true') return 'Yes';
      if (lower === 'false') return 'No';
      if (lower === 'time_not_specified' || lower === 'not specified') return 'N/A';
      if (lower === 'not mentioned') return 'N/A';
      if (lower === 'not booked') return 'N/A';
      
      if (key.includes('date') || key.includes('time') || key.includes('at')) {
        const d = new Date(val);
        if (!isNaN(d.getTime())) {
          return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        }
      }
      return val;
    }
    return String(val);
  };

  const isFiltered = useMemo(() => {
    return selectedCampaign !== 'All' || selectedAgent !== 'All' || selectedStatus !== 'All' || dateRange !== 'Last7Days' || searchQuery.trim() !== '';
  }, [selectedCampaign, selectedAgent, selectedStatus, dateRange, searchQuery]);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Audio Player State
  const [audioModalOpen, setAudioModalOpen] = useState(false);
  const [currentCall, setCurrentCall] = useState(null);

  // Call Details Modal State
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [detailsCall, setDetailsCall] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [exporting, setExporting] = useState(false);

  // Mask PII Email for UI Display
  const maskEmail = (email) => {
    if (!email) return '';
    const [name, domain] = email.split('@');
    if (name.length <= 3) {
      return `${name[0]}***@${domain}`;
    }
    return `${name.slice(0, 2)}***${name.slice(-1)}@${domain}`;
  };

  // Format UUIDs for visual premium quality
  const formatUUID = (uuid) => {
    if (!uuid) return '';
    return `${uuid.slice(0, 8)}...${uuid.slice(-6)}`;
  };

  // Fetch Data on mount
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [campaignsRes, agentsRes] = await Promise.all([
          axios.get('/api/campaign'),
          axios.get('/api/agent')
        ]);

        setCampaigns(Array.isArray(campaignsRes.data) ? campaignsRes.data : []);
        setAgents(Array.isArray(agentsRes.data) ? agentsRes.data : []);

        // Check if there are initial filters passed via location.state (e.g. from Reports page card clicks)
        if (location.state) {
          const { campaign_id, agent, dateRange: range, startDate, endDate, status } = location.state;

          if (campaign_id) setSelectedCampaign(campaign_id);
          if (agent) setSelectedAgent(agent);
          if (range) setDateRange(range);
          if (startDate) setCustomStartDate(startDate);
          if (endDate) setCustomEndDate(endDate);
          if (status) setSelectedStatus(status);

          // Fetch calls with initial state filters
          const params = { page: 1, limit: itemsPerPage };
          if (campaign_id && campaign_id !== 'All') params.campaign_id = campaign_id;
          if (agent && agent !== 'All') params.agent = agent;
          if (status && status !== 'All') params.status = status;
          if (range && range !== 'All') {
            params.dateRange = range;
            if (range === 'Custom') {
              if (startDate) params.startDate = startDate;
              if (endDate) params.endDate = endDate;
            }
          }
          const callsRes = await axios.get('/api/report/calls', { params });
          setCalls(Array.isArray(callsRes.data?.data) ? callsRes.data.data : []);
          setTotalCallsCount(callsRes.data?.pagination?.total || 0);
        } else {
          // Default load (no filters)
          const callsRes = await axios.get('/api/report/calls', { params: { dateRange: 'Last7Days', page: 1, limit: itemsPerPage } });
          setCalls(Array.isArray(callsRes.data?.data) ? callsRes.data.data : []);
          setTotalCallsCount(callsRes.data?.pagination?.total || 0);
        }
      } catch (err) {
        console.error('Failed to load call history data:', err);
        setError('Could not establish real-time dashboard connection.');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [location.state]);

  // Fetch calls with backend-driven filters
  const fetchFilteredCalls = async (filters = {}, pageNum = 1, limitNum = itemsPerPage) => {
    setLoading(true);
    setError(null);
    try {
      const params = {
        page: pageNum,
        limit: limitNum
      };
      if (filters.campaign_id && filters.campaign_id !== 'All') params.campaign_id = filters.campaign_id;
      if (filters.agent && filters.agent !== 'All') params.agent = filters.agent;
      if (filters.status && filters.status !== 'All') params.status = filters.status;
      if (filters.dateRange && filters.dateRange !== 'All') {
        params.dateRange = filters.dateRange;
        if (filters.dateRange === 'Custom') {
          if (filters.startDate) params.startDate = filters.startDate;
          if (filters.endDate) params.endDate = filters.endDate;
        }
      }
      if (filters.search && filters.search.trim() !== '') params.search = filters.search;

      const callsRes = await axios.get('/api/report/calls', { params });
      setCalls(Array.isArray(callsRes.data?.data) ? callsRes.data.data : []);
      setTotalCallsCount(callsRes.data?.pagination?.total || 0);
    } catch (err) {
      console.error('Failed to load dashboard calls data:', err);
      setError('Could not establish real-time dashboard connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitFilters = () => {
    setCurrentPage(1);
    fetchFilteredCalls({
      campaign_id: selectedCampaign,
      agent: selectedAgent,
      dateRange: dateRange,
      startDate: customStartDate,
      endDate: customEndDate,
      status: selectedStatus,
      search: searchQuery
    }, 1);
  };

  // Reset all filters
  const handleResetFilters = () => {
    setSelectedCampaign('All');
    setSelectedAgent('All');
    setSelectedStatus('All');
    setDateRange('Last7Days');
    setCustomStartDate('');
    setCustomEndDate('');
    setDateFilterDropdownOpen(false);
    setSearchQuery('');
    setCurrentPage(1);

    fetchFilteredCalls({ dateRange: 'Last7Days' }, 1);
  };

  // Pagination processing
  const paginatedCalls = useMemo(() => {
    return Array.isArray(calls) ? calls : [];
  }, [calls]);

  const totalPages = useMemo(() => {
    return Math.max(1, Math.ceil(totalCallsCount / itemsPerPage));
  }, [totalCallsCount, itemsPerPage]);

  // Handle page changes safely
  const handlePageChange = (page) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
      fetchFilteredCalls({
        campaign_id: selectedCampaign,
        agent: selectedAgent,
        dateRange: dateRange,
        startDate: customStartDate,
        endDate: customEndDate,
        status: selectedStatus,
        search: searchQuery
      }, page, itemsPerPage);
    }
  };

  const handleItemsPerPageChange = (newLimit) => {
    setItemsPerPage(newLimit);
    setCurrentPage(1);
    fetchFilteredCalls({
      campaign_id: selectedCampaign,
      agent: selectedAgent,
      dateRange: dateRange,
      startDate: customStartDate,
      endDate: customEndDate,
      status: selectedStatus,
      search: searchQuery
    }, 1, newLimit);
  };

  // Map campaign_id to Campaign Name for UI Display
  const getCampaignName = (campaignId) => {
    if (!campaignId) return 'Test Call';
    const camp = campaigns.find(c => c.id === campaignId);
    return camp ? camp.name : 'Test Call';
  };

  // Format Duration into clean MM:SS format
  const formatDuration = (seconds) => {
    if (!seconds) return '0s';
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  // Sync / Verify Call with Provider
  const handleSyncCall = async (callId) => {
    setSyncingCallId(callId);
    try {
      const res = await axios.post(`/api/report/calls/${callId}/sync`);
      if (res.data?.success) {
        const updated = res.data.data;
        setCalls(prev => prev.map(c => c.id === callId ? { ...c, ...updated } : c));
      }
    } catch (err) {
      console.error('Failed to sync call with provider:', err);
    } finally {
      setSyncingCallId(null);
    }
  };

  // Audio Playback Helper Functions
  const handleOpenAudio = (call) => {
    setCurrentCall(call);
    setAudioModalOpen(true);
  };

  const handleCloseAudio = () => {
    setAudioModalOpen(false);
  };

  // Call Details Fetch & Overlay
  const handleOpenDetails = async (callId) => {
    setDetailsModalOpen(true);
    setDetailsLoading(true);
    setDetailsCall(null);
    try {
      const res = await axios.get(`/api/report/calls/${callId}`);
      setDetailsCall(res.data);
    } catch (err) {
      console.error('Failed to load call details:', err);
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleCloseDetails = () => {
    setDetailsModalOpen(false);
    setDetailsCall(null);
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const params = {};
      if (selectedCampaign && selectedCampaign !== 'All') params.campaign_id = selectedCampaign;
      if (selectedAgent && selectedAgent !== 'All') params.agent = selectedAgent;
      if (selectedStatus && selectedStatus !== 'All') params.status = selectedStatus;
      if (dateRange && dateRange !== 'All') {
        params.dateRange = dateRange;
        if (dateRange === 'Custom') {
          if (customStartDate) params.startDate = customStartDate;
          if (customEndDate) params.endDate = customEndDate;
        }
      }
      if (searchQuery && searchQuery.trim() !== '') params.search = searchQuery;

      const response = await axios.get('/api/report/calls/export', {
        params,
        responseType: 'blob'
      });

      // Trigger download
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `call_history_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export CSV from server:', err);
      alert('Failed to generate export file. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="dashboard-page-container">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <span className="page-subtitle text-uppercase font-weight-bold" style={{ letterSpacing: '0.5px' }}>Outbound Performance Logs</span>
        <button
          className="btn-primary btn-sm d-inline-flex align-items-center justify-content-center gap-1.5"
          onClick={handleExportCSV}
          disabled={exporting}
          style={{ height: '28px', fontSize: '0.75rem', minWidth: '100px' }}
        >
          {exporting ? (
            <>
              <div className="spinner-border spinner-border-sm" role="status" style={{ width: '12px', height: '12px' }}></div>
              <span>Exporting...</span>
            </>
          ) : (
            <>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
              <span>Export CSV</span>
            </>
          )}
        </button>
      </div>

      {/* Multi-Dimensional Filter Control Panel */}
      <section className="filter-panel">
        <div className="row g-2 align-items-end">
          <div className="col-md-2">
            <div className="filter-group">
              <label>Campaign</label>
              <SearchableDropdown
                value={selectedCampaign}
                onChange={(val) => { setSelectedCampaign(val); setCurrentPage(1); }}
                options={[{ id: 'All', name: 'All Campaigns' }, { id: 'test-calls', name: 'Test Calls' }, ...campaigns]}
                placeholder="Search campaigns..."
              />
            </div>
          </div>

          <div className="col-md-2">
            <div className="filter-group">
              <label>Call Agent</label>
              <CustomDropdown
                value={selectedAgent}
                onChange={(val) => { setSelectedAgent(val); setCurrentPage(1); }}
                options={[{ id: 'All', name: 'All Agents' }, ...agents.map(a => ({ id: a.id, name: a.agent_name }))]}
              />
            </div>
          </div>

          <div className="col-md-2">
            <div className="filter-group">
              <label>Status</label>
              <CustomDropdown
                value={selectedStatus}
                onChange={(val) => { setSelectedStatus(val); setCurrentPage(1); }}
                options={[
                  { id: 'All', name: 'All Statuses' },
                  { id: 'Queued', name: 'Queued' },
                  { id: 'Initiated', name: 'Initiated' },
                  { id: 'Connected', name: 'Connected' },
                  { id: 'Busy', name: 'Busy' },
                  { id: 'No Answer', name: 'No Answer' },
                  { id: 'Failed', name: 'Failed' },
                  { id: 'Cancelled', name: 'Cancelled' }
                ]}
              />
            </div>
          </div>

          <div className="col-md-2 position-relative">
            <div className="filter-group">
              <label>Date Filter</label>
              <CustomDropdown
                value={dateRange}
                onChange={(val) => {
                  setDateRange(val);
                  setCurrentPage(1);
                  if (val === 'Custom') {
                    setDateFilterDropdownOpen(true);
                  } else {
                    setDateFilterDropdownOpen(false);
                    setCustomStartDate('');
                    setCustomEndDate('');
                    fetchFilteredCalls({
                      campaign_id: selectedCampaign,
                      agent: selectedAgent,
                      dateRange: val,
                      status: selectedStatus,
                      search: searchQuery
                    }, 1);
                  }
                }}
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

            {dateFilterDropdownOpen && dateRange === 'Custom' && (
              <>
                <div
                  style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999 }}
                  onClick={() => setDateFilterDropdownOpen(false)}
                />
                <div
                  className="card border shadow-lg mt-1 p-3 position-absolute"
                  style={{ zIndex: 1000, borderRadius: '12px', minWidth: '270px', backgroundColor: '#fff', right: 0, top: '100%' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>FROM</label>
                  <input
                    type="date"
                    className="form-control mb-2"
                    value={customStartDate}
                    max={customEndDate || undefined}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem', border: '1px solid hsl(var(--border))' }}
                  />
                  <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>TO</label>
                  <input
                    type="date"
                    className="form-control mb-2"
                    value={customEndDate}
                    min={customStartDate || undefined}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem', border: '1px solid hsl(var(--border))' }}
                  />

                  <div className="d-flex justify-content-between mt-1 pt-1 border-top">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={() => {
                        setCustomStartDate('');
                        setCustomEndDate('');
                      }}
                      style={{ borderRadius: '6px', fontSize: '0.75rem' }}
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      className="glass-btn-primary"
                      onClick={() => {
                        setDateFilterDropdownOpen(false);
                        handleSubmitFilters();
                      }}
                      style={{ borderRadius: '6px', fontSize: '0.75rem', padding: '4px 14px' }}
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="col text-end d-flex gap-2">
            <button className="glass-btn-primary w-100 d-inline-flex align-items-center justify-content-center gap-1.5" onClick={handleSubmitFilters} style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', fontWeight: '600' }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
              <span>Apply</span>
            </button>
            <button className="reset-btn w-100 d-inline-flex align-items-center justify-content-center gap-1.5" onClick={handleResetFilters} style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', fontWeight: '600' }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M23 4v6h-6"></path>
                <path d="M1 20v-6h6"></path>
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
              </svg>
              <span>Reset</span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Call History Data Table Panel */}
      <section className="table-panel">
        <div className="panel-header">
          <h4 className="panel-title">Call Performance History</h4>
          <div className="search-wrapper">
            <svg className="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              className="search-input"
              placeholder="Search by number "
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSubmitFilters(); }}
            />
          </div>
        </div>

        <div className="table-responsive">
          <table className="table premium-table align-middle">
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Campaign</th>
                <th>Agent</th>
                <th>Contact</th>
                <th>Duration</th>
                <th>Status</th>
                <th className="text-end" style={{ paddingRight: '20px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="skeleton-row">
                    <td><div className="skeleton-line" style={{ width: '130px', height: '14px' }}></div></td>
                    <td><div className="skeleton-line" style={{ width: '120px', height: '14px' }}></div></td>
                    <td><div className="skeleton-line" style={{ width: '100px', height: '14px' }}></div></td>
                    <td><div className="skeleton-line" style={{ width: '100px', height: '14px' }}></div></td>
                    <td><div className="skeleton-line" style={{ width: '60px', height: '14px' }}></div></td>
                    <td><div className="skeleton-line" style={{ width: '90px', height: '14px', borderRadius: '12px' }}></div></td>
                    <td className="text-end" style={{ paddingRight: '20px' }}><div className="skeleton-line ms-auto" style={{ width: '50px', height: '14px' }}></div></td>
                  </tr>
                ))
              ) : paginatedCalls.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-5 text-muted small">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mb-2 text-secondary d-block mx-auto">
                      <circle cx="12" cy="12" r="10"></circle>
                      <line x1="8" y1="12" x2="16" y2="12"></line>
                    </svg>
                    {isFiltered ? (
                      "No call records matched your active filter query."
                    ) : (
                      "No call history logs available. Outbound campaign dials will appear here in real-time."
                    )}
                  </td>
                </tr>
              ) : (
                paginatedCalls.map((call) => (
                  <tr key={call.id}>
                    <td className="font-weight-medium">
                      {new Date(call.created_date).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td style={{ fontWeight: 600, color: '#161616' }}>
                      {call.campaign_id ? (
                        getCampaignName(call.campaign_id)
                      ) : (
                        <span className="badge" style={{ backgroundColor: 'rgba(255, 107, 0, 0.12)', color: '#ff6b00', fontSize: '0.75rem', fontWeight: 700, borderRadius: '6px', padding: '3px 8px' }}>
                          Test Call
                        </span>
                      )}
                    </td>
                    <td className="font-weight-medium">
                      {call.agent}
                    </td>
                    <td className="font-monospace text-secondary">
                      {call.contact_number}
                    </td>
                    <td className="font-weight-bold" style={{ color: call.duration > 0 ? '#161616' : '#9ca3af' }}>
                      {formatDuration(call.duration)}
                    </td>
                    <td>
                      <span className={`badge px-2 py-1 rounded-2 text-capitalize`} style={{
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        backgroundColor:
                          call.status === 'QUEUED' || call.status === 'NOT_YET_CALLED' ? '#F1F5F9'
                          : call.status === 'CONNECTED' || call.status === 'COMPLETED' || call.status === 'CALLBACK_SCHEDULED' ? '#ECFDF5' 
                          : call.status === 'INITIATED' ? '#EFF6FF' 
                          : call.status === 'BUSY' ? '#FFF7ED'
                          : call.status === 'NO_ANSWER' ? '#FEFCE8'
                          : '#FEF2F2',
                        color:
                          call.status === 'QUEUED' || call.status === 'NOT_YET_CALLED' ? '#475569'
                          : call.status === 'CONNECTED' || call.status === 'COMPLETED' || call.status === 'CALLBACK_SCHEDULED' ? '#059669' 
                          : call.status === 'INITIATED' ? '#2563EB' 
                          : call.status === 'BUSY' ? '#C2410C'
                          : call.status === 'NO_ANSWER' ? '#A16207'
                          : '#DC2626',
                        border: `1px solid ${
                          call.status === 'QUEUED' || call.status === 'NOT_YET_CALLED' ? '#CBD5E1'
                          : call.status === 'CONNECTED' || call.status === 'COMPLETED' || call.status === 'CALLBACK_SCHEDULED' ? '#A7F3D0' 
                          : call.status === 'INITIATED' ? '#BFDBFE' 
                          : call.status === 'BUSY' ? '#FFEDD5'
                          : call.status === 'NO_ANSWER' ? '#FEF08A'
                          : '#FCA5A5'
                        }`
                      }}>
                        {call.status ? (
                          (call.status === 'QUEUED' || call.status === 'NOT_YET_CALLED') ? 'Queued'
                          : (call.status === 'CONNECTED' || call.status === 'COMPLETED' || call.status === 'CALLBACK_SCHEDULED')
                            ? 'Connected'
                            : call.status === 'NO_ANSWER' ? 'No Answer' 
                            : call.status.toLowerCase().replace(/_/g, ' ')
                        ) : 'unknown'}
                      </span>
                    </td>
                    <td className="text-end" style={{ paddingRight: '20px' }} onClick={(e) => e.stopPropagation()}>
                      <div className="d-flex justify-content-end gap-1.5">
                        {call.recording_url && (
                          <button
                            className="btn btn-sm btn-outline-secondary border-0 p-1.5"
                            onClick={() => handleOpenAudio(call)}
                            style={{ borderRadius: '6px' }}
                            title="Play recording"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                              <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                            </svg>
                          </button>
                        )}
                        {call.status !== 'QUEUED' && call.status !== 'NOT_YET_CALLED' && (
                          <button
                            className="btn btn-sm btn-outline-secondary border-0 p-1.5"
                            onClick={() => handleSyncCall(call.id)}
                            disabled={syncingCallId === call.id}
                            style={{ borderRadius: '6px' }}
                            title="Sync / Refresh latest status"
                          >
                            <svg 
                              width="14" 
                              height="14" 
                              viewBox="0 0 24 24" 
                              fill="none" 
                              stroke="currentColor" 
                              strokeWidth="2.5"
                              style={{ animation: syncingCallId === call.id ? 'spin 1s linear infinite' : 'none' }}
                            >
                              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
                            </svg>
                          </button>
                        )}
                        <button
                          className="btn btn-sm btn-outline-primary border-0 p-1.5"
                          onClick={() => handleOpenDetails(call.id)}
                          style={{ borderRadius: '6px' }}
                          title="View transcript & analysis"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="16" y1="13" x2="8" y2="13"></line>
                            <line x1="16" y1="17" x2="8" y2="17"></line>
                            <polyline points="10 9 9 9 8 9"></polyline>
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Custom Premium Pagination Controls */}
        {!loading && totalCallsCount > 0 && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalCallsCount}
            itemsPerPage={itemsPerPage}
            onPageChange={handlePageChange}
            onItemsPerPageChange={handleItemsPerPageChange}
            itemName="dials"
          />
        )}
      </section>

      {/* Audio Playback Modal Overlay */}
      <AudioPlayerModal
        isOpen={audioModalOpen}
        onClose={handleCloseAudio}
        call={currentCall}
        campaignName={currentCall ? getCampaignName(currentCall.campaign_id) : ""}
      />

      {/* Call Details Modal Overlay */}
      {detailsModalOpen && (
        <div className="call-details-backdrop" onClick={handleCloseDetails}>
          <div className="call-details-modal animate-glow" onClick={(e) => e.stopPropagation()}>
            <div className="details-modal-header d-flex justify-content-between align-items-center mb-3">
              <h5 className="modal-title m-0">Call Details & Analytics</h5>
              <button className="btn-close-modal" onClick={handleCloseDetails} title="Close Overlay">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>

            {detailsLoading ? (
              <div className="text-center py-5">
                <div className="spinner-border text-primary spinner-border-sm me-2" role="status"></div>
                <span className="text-secondary small">Loading conversation analysis...</span>
              </div>
            ) : detailsCall ? (
              <div className="details-modal-body">
                {/* Meta details */}
                <div className="call-meta-summary p-3 rounded-3 mb-4">
                  <div className="row g-2">
                    <div className="col-6 col-sm-3">
                      <span className="detail-label">Agent</span>
                      <span className="detail-value">{detailsCall.agent}</span>
                    </div>
                    <div className="col-6 col-sm-3">
                      <span className="detail-label">Contact</span>
                      <span className="detail-value">{detailsCall.contact_number}</span>
                    </div>
                    <div className="col-6 col-sm-3">
                      <span className="detail-label">Campaign</span>
                      <span className="detail-value">{getCampaignName(detailsCall.campaign_id)}</span>
                    </div>
                    <div className="col-6 col-sm-3">
                      <span className="detail-label">Duration</span>
                      <span className="detail-value">{formatDuration(detailsCall.duration)}</span>
                    </div>
                    <div className="col-6 col-sm-3">
                      <span className="detail-label">Meaningful Conv.</span>
                      <span className="detail-value">
                        {detailsCall.meaningful_conversation === true ? (
                          <span className="badge" style={{ background: "#ECFDF5", color: "#059669", border: "1px solid #A7F3D0", fontSize: "0.75rem" }}>Yes</span>
                        ) : detailsCall.meaningful_conversation === false ? (
                          <span className="badge" style={{ background: "#FFFBEB", color: "#D97706", border: "1px solid #FDE68A", fontSize: "0.75rem" }}>No</span>
                        ) : (
                          <span className="text-muted" style={{ fontSize: "0.75rem" }}>-</span>
                        )}
                      </span>
                    </div>
                    {(() => {
                      const entities = detailsCall.extracted_entities || {};
                      let rawCb = detailsCall.callback_date
                        || entities['Callback Date Time']
                        || entities['callback_date_time']
                        || entities['callback_datetime']
                        || entities['callback_date']
                        || entities['Callback Date']
                        || entities['callback']
                        || detailsCall.contact?.next_attempt_at
                        || detailsCall.contact?.additional_context?.callback_date;

                      if (!rawCb && typeof entities === 'object') {
                        const cbKey = Object.keys(entities).find(k => k.toLowerCase().includes('callback'));
                        if (cbKey && entities[cbKey]) rawCb = entities[cbKey];
                      }

                      const isScheduled = detailsCall.status === 'CALLBACK_SCHEDULED'
                        || detailsCall.contact?.status === 'CALLBACK_SCHEDULED'
                        || entities.is_callback_scheduled === true
                        || (rawCb && String(rawCb).toLowerCase() !== 'no' && String(rawCb).toLowerCase() !== 'none' && String(rawCb).toLowerCase() !== 'false');

                      let formattedDate = null;
                      if (rawCb) {
                        const d = new Date(rawCb);
                        if (!isNaN(d.getTime())) {
                          formattedDate = d.toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: true
                          });
                        } else {
                          formattedDate = String(rawCb);
                        }
                      }

                      return (
                        <div className="col-6 col-sm-3">
                          <span className="detail-label">Callback</span>
                          <span className="detail-value">
                            {isScheduled ? (
                              <div className="d-flex flex-column align-items-start">
                                <span className="badge" style={{ background: "#F5F3FF", color: "#7C3AED", border: "1px solid #DDD6FE", fontSize: "0.75rem" }}>
                                  Scheduled
                                </span>
                                {formattedDate && (
                                  <span className="text-secondary" style={{ fontSize: "0.72rem", fontWeight: 500, marginTop: "2px" }}>
                                    {formattedDate}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="badge" style={{ background: "#F3F4F6", color: "#6B7280", border: "1px solid #E5E7EB", fontSize: "0.75rem" }}>
                                No
                              </span>
                            )}
                          </span>
                        </div>
                      );
                    })()}
                    {detailsCall.call_end_reason && (
                      <div className="col-6 col-sm-3">
                        <span className="detail-label">End Reason</span>
                        <span className="detail-value font-weight-bold" style={{ fontSize: '0.775rem' }}>
                          {detailsCall.call_end_reason.replace('_', ' ')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Conversation Summary Section */}
                {(() => {
                  let summaryText = detailsCall.voice_call_summary_default;
                  if (!summaryText && detailsCall.extracted_entities) {
                    const summaryKey = Object.keys(detailsCall.extracted_entities).find(k => k.toLowerCase().includes('summary'));
                    summaryText = summaryKey ? detailsCall.extracted_entities[summaryKey] : null;
                  }
                  return (
                    <div className="conversation-summary-section mb-4">
                      <h6 className="section-title mb-2">Conversation Summary</h6>
                      <div className="summary-content p-3 rounded-3">
                        {summaryText ? (
                          <p className="summary-text m-0">{summaryText}</p>
                        ) : (
                          <p className="summary-text-empty m-0 text-muted italic">No summary available for this call.</p>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Dynamic Extracted Entities Section */}
                {/* {detailsCall.extracted_entities && Object.keys(detailsCall.extracted_entities).length > 0 && (
                  <div className="extracted-entities-section mb-4">
                    <h6 className="section-title mb-2">Extracted Call Analytics</h6>
                    <div className="p-3 rounded-3 bg-light">
                      <div className="row g-3">
                        {Object.entries(detailsCall.extracted_entities).map(([key, val]) => {
                          // Skip summary since it's displayed above
                          if (key.toLowerCase().includes('summary')) return null;
                          return (
                            <div className="col-6 col-sm-4" key={key}>
                              <span className="detail-label text-uppercase text-secondary font-weight-bold" style={{ fontSize: '0.65rem', display: 'block', marginBottom: '2px' }}>
                                {formatColumnLabel(key)}
                              </span>
                              <span className="detail-value text-dark font-weight-medium" style={{ fontSize: '0.825rem' }}>
                                {formatEntityValue(val, key)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )} */}

                {/* Transcript Accordion Section */}
                <TranscriptView transcript={detailsCall.transcript} />
              </div>
            ) : (
              <div className="text-center py-5 text-danger small">
                Failed to load call details. Please try again.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default CallHistory;
