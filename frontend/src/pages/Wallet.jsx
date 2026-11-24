import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import axios from 'axios';
import CustomDropdown from '../components/CustomDropdown';

const TIME_INTERVAL_OPTIONS = [
  { id: 'Today', name: 'Today' },
  { id: 'Yesterday', name: 'Yesterday' },
  { id: 'Last7Days', name: 'Last 7 Days' },
  { id: 'Last30Days', name: 'Last 30 Days' },
  { id: 'ThisMonth', name: 'This Month' },
  { id: 'Custom', name: 'Custom Range' }
];

const getTodayStr = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getMaxEndDate = (startStr) => {
  if (!startStr) return getTodayStr();
  const s = new Date(startStr);
  s.setDate(s.getDate() + 89); // 90 days inclusive
  const sStr = s.toISOString().split('T')[0];
  const today = getTodayStr();
  return sStr < today ? sStr : today;
};

const getMinStartDate = (endStr) => {
  if (!endStr) return undefined;
  const e = new Date(endStr);
  e.setDate(e.getDate() - 89); // 90 days inclusive
  return e.toISOString().split('T')[0];
};

const getDaysDifference = (startStr, endStr) => {
  if (!startStr || !endStr) return 0;
  const s = new Date(startStr);
  const e = new Date(endStr);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return 0;
  const utc1 = Date.UTC(s.getFullYear(), s.getMonth(), s.getDate());
  const utc2 = Date.UTC(e.getFullYear(), e.getMonth(), e.getDate());
  return Math.floor((utc2 - utc1) / (1000 * 60 * 60 * 24)) + 1;
};

function Wallet() {
  const { user } = useAuth();

  // Core Wallet States
  const [balance, setBalance] = useState({
    walletAmount: 0,
    ratePerMinute: 0,
    remainingMinutes: 0,
    expiryDate: null
  });
  const [transactions, setTransactions] = useState([]);

  // Transaction Filters
  const [txType, setTxType] = useState('All');
  const [txDealerName, setTxDealerName] = useState('');
  const [txDateRange, setTxDateRange] = useState('Today');
  const [txStartDate, setTxStartDate] = useState('');
  const [txEndDate, setTxEndDate] = useState('');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [dateFilterDropdownOpen, setDateFilterDropdownOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [txPage, setTxPage] = useState(1);
  const [txTotalPages, setTxTotalPages] = useState(1);
  const [txOrgId, setTxOrgId] = useState('');
  const [configureModalOpen, setConfigureModalOpen] = useState(false);

  // Super Admin Specific States
  const modalRef = useRef(null);

  // Disable scrolling on body when modal is open
  useEffect(() => {
    if (configureModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [configureModalOpen]);

  // Trap focus and handle Escape to close modal
  useEffect(() => {
    if (!configureModalOpen) return;

    // Focus the select dropdown (first element) inside the modal on open
    const focusableElements = modalRef.current?.querySelectorAll(
      'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])'
    );
    if (focusableElements && focusableElements.length > 0) {
      focusableElements[0].focus();
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Tab') {
        const elements = modalRef.current?.querySelectorAll(
          'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])'
        );
        if (!elements || elements.length === 0) return;
        const first = elements[0];
        const last = elements[elements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            last.focus();
            e.preventDefault();
          }
        } else {
          if (document.activeElement === last) {
            first.focus();
            e.preventDefault();
          }
        }
      } else if (e.key === 'Escape') {
        setConfigureModalOpen(false);
        setError(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [configureModalOpen]);
  const [allOems, setAllOems] = useState([]);
  const [oemsList, setOemsList] = useState([]);
  const [oemPage, setOemPage] = useState(1);
  const [oemTotalPages, setOemTotalPages] = useState(1);
  const [oemForm, setOemForm] = useState({
    oemUserId: '',
    amountToAdd: '',
    ratePerMinute: '',
    remarks: ''
  });
  const [submittingOem, setSubmittingOem] = useState(false);

  // OEM Specific States
  const [allDealers, setAllDealers] = useState([]);
  const [dealersList, setDealersList] = useState([]);
  const [dealerPage, setDealerPage] = useState(1);
  const [dealerTotalPages, setDealerTotalPages] = useState(1);
  const [transferForm, setTransferForm] = useState({
    dealerUserId: '',
    amount: '',
    remarks: ''
  });
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  // Success message state
  const [successMsg, setSuccessMsg] = useState(null);

  // Fetch Wallet Balance and Transactions
  const fetchWalletDetails = async () => {
    try {
      const balanceRes = await axios.get('/api/wallet/balance');
      if (balanceRes.data) {
        setBalance(balanceRes.data);
      }
      
      let txUrl = `/api/wallet/transactions?page=${txPage}&limit=10`;
      if (user?.role === 'SUPERADMIN' && txOrgId) {
        txUrl += `&orgId=${txOrgId}`;
      }
      if (txType && txType !== 'All') {
        txUrl += `&type=${txType}`;
      }
      if (txDealerName && txDealerName.trim() !== '') {
        txUrl += `&dealerName=${encodeURIComponent(txDealerName.trim())}`;
      }
      if (txDateRange && txDateRange !== 'All') {
        txUrl += `&dateRange=${txDateRange}`;
        if (txDateRange === 'Custom') {
          if (txStartDate) txUrl += `&startDate=${txStartDate}`;
          if (txEndDate) txUrl += `&endDate=${txEndDate}`;
        }
      }
      const txRes = await axios.get(txUrl);
      if (txRes.data) {
        setTransactions(txRes.data.data || []);
        setTxTotalPages(txRes.data.pagination?.totalPages || 1);
      }
    } catch (err) {
      console.error('Error fetching wallet details:', err);
      setError('Failed to fetch wallet information.');
    }
  };

  const handleDateRangeChange = (val) => {
    setTxDateRange(val);
    setTxPage(1);
    if (val === 'Custom') {
      setCustomStartDate(txStartDate);
      setCustomEndDate(txEndDate);
      setDateFilterDropdownOpen(true);
    } else {
      setDateFilterDropdownOpen(false);
      setCustomStartDate('');
      setCustomEndDate('');
      setTxStartDate('');
      setTxEndDate('');
    }
  };

  const handleExportCSV = async () => {
    if (txDateRange === 'Custom') {
      if (!txStartDate || !txEndDate) {
        setError('Please select both Start Date and End Date for custom date range before exporting.');
        return;
      }
      const days = getDaysDifference(txStartDate, txEndDate);
      if (days > 90) {
        setError(`Custom date range cannot exceed 90 days. Currently selected: ${days} days.`);
        return;
      }
      if (days <= 0) {
        setError('Start date cannot be after end date.');
        return;
      }
    }

    setExporting(true);
    setError(null);
    try {
      const params = {};
      if (user?.role === 'SUPERADMIN' && txOrgId) {
        params.orgId = txOrgId;
      }
      if (txType && txType !== 'All') {
        params.type = txType;
      }
      if (txDealerName && txDealerName.trim() !== '') {
        params.dealerName = txDealerName.trim();
      }
      if (txDateRange && txDateRange !== 'All') {
        params.dateRange = txDateRange;
        if (txDateRange === 'Custom') {
          if (txStartDate) params.startDate = txStartDate;
          if (txEndDate) params.endDate = txEndDate;
        }
      }

      const response = await axios.get('/api/wallet/transactions/export', {
        params,
        responseType: 'blob'
      });

      // Trigger download
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const todayStr = getTodayStr();
      link.setAttribute('download', `wallet_transactions_${todayStr}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export wallet transactions CSV:', err);
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const json = JSON.parse(text);
          setError(json.message || 'Failed to export wallet transactions.');
        } catch {
          setError('Failed to export wallet transactions.');
        }
      } else {
        setError(err.response?.data?.message || 'Failed to generate export file. Please try again.');
      }
    } finally {
      setExporting(false);
    }
  };

  // Fetch Subordinates lists based on role
  const fetchSubordinates = async () => {
    if (user?.role === 'SUPERADMIN') {
      try {
        // Fetch all ORGs for dropdown using the same API as the ORGs page
        const allOemsRes = await axios.get('/api/orgs');
        setAllOems(allOemsRes.data || []);

        // Fetch paginated list of OEMs for the sidebar balances list
        const listRes = await axios.get(`/api/wallet/admin/oems?page=${oemPage}&limit=5`);
        if (listRes.data) {
          setOemsList(listRes.data.data || []);
          setOemTotalPages(listRes.data.pagination?.totalPages || 1);
        }
      } catch (err) {
        console.error('Error fetching ORGs:', err);
      }
    } else if (user?.role === 'ADMIN') {
      try {
        // Fetch all Dealers for dropdown
        const allDealersRes = await axios.get('/api/wallet/oem/dealers');
        setAllDealers(allDealersRes.data || []);

        // Fetch paginated list of Dealers for the sidebar balances list
        const listRes = await axios.get(`/api/wallet/oem/dealers?page=${dealerPage}&limit=5`);
        if (listRes.data) {
          setDealersList(listRes.data.data || []);
          setDealerTotalPages(listRes.data.pagination?.totalPages || 1);
        }
      } catch (err) {
        console.error('Error fetching Dealers:', err);
      }
    }
  };

  useEffect(() => {
    fetchWalletDetails();
  }, [user, txPage, txOrgId, txType, txDealerName, txDateRange, txStartDate, txEndDate]);

  useEffect(() => {
    fetchSubordinates();
  }, [user, oemPage, dealerPage]);

  // Handle Super Admin Updates
  const handleOemUpdate = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmittingOem(true);

    try {
      const payload = {
        oemUserId: oemForm.oemUserId,
        orgId: oemForm.oemUserId,
        remarks: oemForm.remarks
      };
      if (oemForm.amountToAdd) payload.amountToAdd = oemForm.amountToAdd;

      const res = await axios.post('/api/wallet/admin/update', payload);
      setSuccessMsg(res.data?.message || 'ORG Wallet updated successfully!');
      setOemForm({
        oemUserId: '',
        amountToAdd: '',
        ratePerMinute: '',
        remarks: ''
      });
      fetchWalletDetails();
      fetchSubordinates();
      setConfigureModalOpen(false);
    } catch (err) {
      console.error('Failed to update ORG wallet:', err);
      setError(err.response?.data?.message || 'Failed to update ORG wallet.');
    } finally {
      setSubmittingOem(false);
    }
  };

  // Handle OEM Transfer
  const handleTransfer = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmittingTransfer(true);

    try {
      const payload = {
        dealerUserId: transferForm.dealerUserId,
        amount: transferForm.amount,
        remarks: transferForm.remarks
      };

      const res = await axios.post('/api/wallet/transfer', payload);
      setSuccessMsg(res.data?.message || 'Credits transferred successfully!');
      setTransferForm({
        dealerUserId: '',
        amount: '',
        remarks: ''
      });
      fetchWalletDetails();
      fetchSubordinates();
    } catch (err) {
      console.error('Failed to transfer credits:', err);
      setError(err.response?.data?.message || 'Failed to transfer credits.');
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    return new Date(dateStr).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  };

  return (
    <div className="dashboard-page-container">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <span className="page-subtitle text-uppercase font-weight-bold" style={{ letterSpacing: '0.5px' }}>
          {user?.role === 'USER' ? 'My Wallet Balance' : 'Wallet Management Dashboard'}
        </span>
        {user?.role === 'SUPERADMIN' && (
          <button
            onClick={() => setConfigureModalOpen(true)}
            disabled={configureModalOpen}
            className="glass-btn-primary d-flex align-items-center gap-2 py-2 px-3"
            style={{ borderRadius: '10px', fontSize: '0.85rem', fontWeight: '600' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
            <span>Configure ORG Wallet</span>
          </button>
        )}
      </div>

      {error && (
        <div className="alert alert-danger alert-dismissible fade show" role="alert">
          <strong>Error:</strong> {error}
          <button type="button" className="btn-close" onClick={() => setError(null)}></button>
        </div>
      )}

      {successMsg && (
        <div className="alert alert-success alert-dismissible fade show" role="alert">
          <strong>Success:</strong> {successMsg}
          <button type="button" className="btn-close" onClick={() => setSuccessMsg(null)}></button>
        </div>
      )}

      {/* Summary Cards */}
      {user?.role !== 'SUPERADMIN' && (
        <section className="metrics-grid mb-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.5rem' }}>
          {/* Balance Card */}
          <div className="metric-card theme-orange">
            <p className="metric-label text-secondary mb-1">Current Balance</p>
            <div className="d-flex justify-content-between align-items-center">
              <h3 className="metric-value mb-0" style={{ color: '#FF6B00', fontWeight: '800' }}>
                ₹{balance.walletAmount?.toFixed(2) || '0.00'}
              </h3>
              <div className="p-2.5 rounded-3" style={{ background: 'rgba(255, 107, 0, 0.05)', color: '#FF6B00' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <rect x="2" y="4" width="20" height="16" rx="2" ry="2"></rect>
                  <line x1="12" y1="4" x2="12" y2="20"></line>
                  <line x1="2" y1="10" x2="22" y2="10"></line>
                </svg>
              </div>
            </div>
            <span className="text-secondary small d-block mt-2" style={{ fontSize: '0.7rem', fontWeight: 600 }}>
              Available call credits
            </span>
          </div>

          {/* Rate Card */}
          <div className="metric-card theme-light-orange">
            <p className="metric-label text-secondary mb-1">Rate Per Minute</p>
            <div className="d-flex justify-content-between align-items-center">
              <h3 className="metric-value mb-0" style={{ color: '#EE5C06', fontWeight: '800' }}>
                ₹{balance.ratePerMinute?.toFixed(2) || '0.00'}/min
              </h3>
              <div className="p-2.5 rounded-3" style={{ background: 'rgba(255, 144, 19, 0.05)', color: '#EE5C06' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="12" y1="8" x2="12" y2="16"></line>
                  <line x1="8" y1="12" x2="16" y2="12"></line>
                </svg>
              </div>
            </div>
            <span className="text-secondary small d-block mt-2" style={{ fontSize: '0.7rem', fontWeight: 600 }}>
              {user?.role === 'USER' ? 'Inherited from ORG' : 'Standard billing rate'}
            </span>
          </div>

          {/* Remaining Minutes Card */}
          <div className="metric-card theme-green">
            <p className="metric-label text-secondary mb-1">Remaining Talktime</p>
            <div className="d-flex justify-content-between align-items-center">
              <h3 className="metric-value mb-0" style={{ color: '#10b981', fontWeight: '800' }}>
                {balance.remainingMinutes || 0} min
              </h3>
              <div className="p-2.5 rounded-3" style={{ background: 'rgba(16, 185, 129, 0.05)', color: '#10b981' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
              </div>
            </div>
            <span className="text-secondary small d-block mt-2" style={{ fontSize: '0.7rem', fontWeight: 600 }}>
              Est. remaining minutes
            </span>
          </div>

          {/* Expiry Date Card (ORG Admin Only) */}
          {user?.role === 'ADMIN' && (
            <div className="metric-card theme-purple">
              <p className="metric-label text-secondary mb-1">Expiry Date</p>
              <div className="d-flex justify-content-between align-items-center">
                <h3 className="metric-value mb-0" style={{ color: '#8b5cf6', fontWeight: '800' }}>
                  {balance.expiryDate ? new Date(balance.expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' }) : 'N/A'}
                </h3>
                <div className="p-2.5 rounded-3" style={{ background: 'rgba(139, 92, 246, 0.05)', color: '#8b5cf6' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                  </svg>
                </div>
              </div>
              <span className="text-secondary small d-block mt-2" style={{ fontSize: '0.7rem', fontWeight: 600 }}>
                ORG Plan Expiry
              </span>
            </div>
          )}
        </section>
      )}

      {/* Main Split Grid */}
      <div className="row g-4 mb-4">
        {/* Left column: Admin Actions & Subordinate balances */}
        {false && (
          <div className="col-12 col-lg-5">
            {/* Form Panel */}
            <div className="glass-panel p-4 mb-4" style={{ borderRadius: '12px' }}>
              <h5 className="panel-title mb-3" style={{ fontWeight: '700' }}>
                {user?.role === 'SUPERADMIN' ? 'Credit & Rate Configuration' : 'Distribute Credits'}
              </h5>

              {user?.role === 'SUPERADMIN' ? (
                <form onSubmit={handleOemUpdate}>
                  <div className="mb-3">
                    <label className="form-label small text-secondary">Select ORG</label>
                    <select
                      className="form-select"
                      value={oemForm.oemUserId}
                      onChange={(e) => setOemForm({ ...oemForm, oemUserId: e.target.value })}
                      required
                      style={{ fontSize: '0.85rem' }}
                    >
                      <option value="">-- Choose ORG --</option>
                      {allOems.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {oemForm.oemUserId && (() => {
                    const selectedOrg = allOems.find(o => o.id === oemForm.oemUserId);
                    if (!selectedOrg) return null;
                    const remMin = selectedOrg.ratePerMinute > 0 ? (selectedOrg.walletAmount / selectedOrg.ratePerMinute) : 0;
                    return (
                      <div className="alert alert-info p-3 mb-3" style={{ fontSize: '0.85rem', borderRadius: '8px', background: 'rgba(255, 107, 0, 0.05)', color: '#161616', border: '1px solid rgba(255, 107, 0, 0.2)' }}>
                        <div className="mb-1"><strong>ORG Name:</strong> {selectedOrg.name}</div>
                        <div className="mb-1"><strong>ORG ID:</strong> <span className="font-monospace small">{selectedOrg.id}</span></div>
                        <div className="mb-1"><strong>Current Balance:</strong> ₹{selectedOrg.walletAmount?.toFixed(2)}</div>
                        <div className="mb-1"><strong>Rate Per Minute:</strong> ₹{selectedOrg.ratePerMinute?.toFixed(2)}/min</div>
                        <div><strong>Remaining Minutes:</strong> {remMin.toFixed(2)} mins</div>
                      </div>
                    );
                  })()}
                  <div className="row g-2 mb-3">
                    <div className="col">
                      <label className="form-label small text-secondary">Add Credits (₹)</label>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="e.g. 500"
                        value={oemForm.amountToAdd}
                        onChange={(e) => setOemForm({ ...oemForm, amountToAdd: e.target.value })}
                        min="0"
                        step="0.01"
                        style={{ fontSize: '0.85rem' }}
                      />
                    </div>
                    <div className="col">
                      <label className="form-label small text-secondary">Rate Per Min (₹)</label>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="e.g. 2.50"
                        value={oemForm.ratePerMinute}
                        onChange={(e) => setOemForm({ ...oemForm, ratePerMinute: e.target.value })}
                        min="0"
                        step="0.01"
                        style={{ fontSize: '0.85rem' }}
                      />
                    </div>
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary">Remarks / Audit Note</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Monthly allocation"
                      value={oemForm.remarks}
                      onChange={(e) => setOemForm({ ...oemForm, remarks: e.target.value })}
                      style={{ fontSize: '0.85rem' }}
                    />
                  </div>
                  <button
                    type="submit"
                    className="glass-btn-primary w-100 py-2"
                    disabled={submittingOem}
                    style={{ borderRadius: '8px', fontSize: '0.85rem', fontWeight: '600' }}
                  >
                    {submittingOem ? 'Updating Wallet...' : 'Save Configuration'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleTransfer}>
                  <div className="mb-3">
                    <label className="form-label small text-secondary">Select Dealer</label>
                    <select
                      className="form-select"
                      value={transferForm.dealerUserId}
                      onChange={(e) => setTransferForm({ ...transferForm, dealerUserId: e.target.value })}
                      required
                      style={{ fontSize: '0.85rem' }}
                    >
                      <option value="">-- Choose Dealer --</option>
                      {allDealers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name || d.email} (Bal: ₹{d.walletAmount?.toFixed(2)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary">Transfer Amount (₹)</label>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="Enter credits amount"
                      value={transferForm.amount}
                      onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })}
                      required
                      min="0.01"
                      step="0.01"
                      style={{ fontSize: '0.85rem' }}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary">Remarks</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Weekly distribution"
                      value={transferForm.remarks}
                      onChange={(e) => setTransferForm({ ...transferForm, remarks: e.target.value })}
                      style={{ fontSize: '0.85rem' }}
                    />
                  </div>
                  <button
                    type="submit"
                    className="glass-btn-primary w-100 py-2"
                    disabled={submittingTransfer}
                    style={{ borderRadius: '8px', fontSize: '0.85rem', fontWeight: '600' }}
                  >
                    {submittingTransfer ? 'Transferring...' : 'Send Credits'}
                  </button>
                </form>
              )}
            </div>

            {/* List of subordinate wallets */}
            {user?.role !== 'SUPERADMIN' && (
              <div className="glass-panel p-4" style={{ borderRadius: '12px' }}>
                <h5 className="panel-title mb-3" style={{ fontWeight: '700' }}>
                  {user?.role === 'SUPERADMIN' ? 'ORG Balances' : 'Dealer Balances'}
                </h5>
              <div className="table-responsive mb-2">
                <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.82rem' }}>
                  <thead>
                    <tr className="text-secondary">
                      <th>Name / Email</th>
                      <th className="text-end">Balance</th>
                      {user?.role === 'SUPERADMIN' && <th className="text-end">Rate</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {user?.role === 'SUPERADMIN' ? (
                      oemsList.length === 0 ? (
                        <tr>
                          <td colSpan="3" className="text-center py-3 text-muted">No ORGs found.</td>
                        </tr>
                      ) : (
                        oemsList.map((o) => (
                          <tr key={o.id}>
                            <td className="text-truncate" style={{ maxWidth: '160px' }} title={o.email}>
                              <div className="fw-semibold">{o.name || 'ORG'}</div>
                              <div className="text-secondary small">{o.id.substring(0, 8)}...</div>
                            </td>
                            <td className="text-end fw-semibold">₹{o.walletAmount?.toFixed(2)}</td>
                            <td className="text-end text-secondary">₹{o.ratePerMinute?.toFixed(2)}/m</td>
                          </tr>
                        ))
                      )
                    ) : (
                      dealersList.length === 0 ? (
                        <tr>
                          <td colSpan="2" className="text-center py-3 text-muted">No Dealers found.</td>
                        </tr>
                      ) : (
                        dealersList.map((d) => (
                          <tr key={d.id}>
                            <td className="text-truncate" style={{ maxWidth: '180px' }} title={d.email}>
                              <div className="fw-semibold">{d.name || 'Dealer'}</div>
                              <div className="text-secondary small">{d.email}</div>
                            </td>
                            <td className="text-end fw-semibold">₹{d.walletAmount?.toFixed(2)}</td>
                          </tr>
                        ))
                      )
                    )}
                  </tbody>
                </table>
              </div>

              {/* Subordinate Balances Pagination */}
              {user?.role === 'SUPERADMIN' && oemTotalPages > 1 && (
                <div className="d-flex justify-content-between align-items-center pt-2 border-top">
                  <span className="small text-secondary" style={{ fontSize: '0.75rem' }}>
                    Page {oemPage} of {oemTotalPages}
                  </span>
                  <div className="d-flex gap-1">
                    <button
                      type="button"
                      className="glass-btn-primary"
                      disabled={oemPage === 1}
                      onClick={() => setOemPage(oemPage - 1)}
                      style={{ padding: '2px 8px', fontSize: '0.72rem', borderRadius: '4px' }}
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      className="glass-btn-primary"
                      disabled={oemPage === oemTotalPages}
                      onClick={() => setOemPage(oemPage + 1)}
                      style={{ padding: '2px 8px', fontSize: '0.72rem', borderRadius: '4px' }}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}

              {user?.role === 'ADMIN' && dealerTotalPages > 1 && (
                <div className="d-flex justify-content-between align-items-center pt-2 border-top">
                  <span className="small text-secondary" style={{ fontSize: '0.75rem' }}>
                    Page {dealerPage} of {dealerTotalPages}
                  </span>
                  <div className="d-flex gap-1">
                    <button
                      type="button"
                      className="glass-btn-primary"
                      disabled={dealerPage === 1}
                      onClick={() => setDealerPage(dealerPage - 1)}
                      style={{ padding: '2px 8px', fontSize: '0.72rem', borderRadius: '4px' }}
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      className="glass-btn-primary"
                      disabled={dealerPage === dealerTotalPages}
                      onClick={() => setDealerPage(dealerPage + 1)}
                      style={{ padding: '2px 8px', fontSize: '0.72rem', borderRadius: '4px' }}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
        )}

        {/* Right column: Transaction History (Takes full width for Super Admin, Admin, and User) */}
        <div className="col-12 col-lg-12">
          <div className="glass-panel p-4 h-100" style={{ borderRadius: '12px' }}>
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="panel-title mb-0" style={{ fontWeight: '700' }}>
                Transaction Log
              </h5>
              <button
                type="button"
                className="btn-primary btn-sm d-inline-flex align-items-center justify-content-center gap-1.5"
                onClick={handleExportCSV}
                disabled={exporting}
                style={{ height: '32px', fontSize: '0.78rem', minWidth: '105px', borderRadius: '8px' }}
              >
                {exporting ? (
                  <>
                    <div className="spinner-border spinner-border-sm" role="status" style={{ width: '12px', height: '12px' }}></div>
                    <span>Exporting...</span>
                  </>
                ) : (
                  <>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="7 10 12 15 17 10"></polyline>
                      <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                    <span>Export CSV</span>
                  </>
                )}
              </button>
            </div>

            {(user?.role === 'SUPERADMIN' || user?.role === 'ADMIN') && (
              <div className="d-flex flex-wrap align-items-end gap-3 mb-4 p-3 bg-light rounded" style={{ fontSize: '0.85rem' }}>
                <div className="filter-group m-0" style={{ minWidth: '160px', flex: '1 1 160px' }}>
                  <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.7rem' }}>Dealer/Agent Name</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Search by name..."
                    value={txDealerName}
                    onChange={(e) => {
                      setTxDealerName(e.target.value);
                      setTxPage(1);
                    }}
                    disabled={configureModalOpen}
                    style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem' }}
                  />
                </div>

                <div className="filter-group m-0" style={{ minWidth: '120px', flex: '1 1 120px' }}>
                  <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.7rem' }}>Type</label>
                  <select
                    className="form-select"
                    value={txType}
                    onChange={(e) => {
                      setTxType(e.target.value);
                      setTxPage(1);
                    }}
                    disabled={configureModalOpen}
                    style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem' }}
                  >
                    <option value="All">All Types</option>
                    <option value="DEDUCTION">Deductions</option>
                    <option value="ADD">Credits Added</option>
                  </select>
                </div>

                {user?.role === 'SUPERADMIN' && (
                  <div className="filter-group m-0" style={{ minWidth: '160px', flex: '1 1 160px' }}>
                    <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.7rem' }}>Search ORG</label>
                    <select
                      className="form-select"
                      value={txOrgId}
                      onChange={(e) => {
                        setTxOrgId(e.target.value);
                        setTxPage(1);
                      }}
                      disabled={configureModalOpen}
                      style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem' }}
                    >
                      <option value="">All ORGs</option>
                      {allOems.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="filter-group m-0 position-relative" style={{ minWidth: (txDateRange === 'Custom' && txStartDate && txEndDate) ? '210px' : '160px', flex: (txDateRange === 'Custom' && txStartDate && txEndDate) ? '1 1 210px' : '1 1 160px' }}>
                  <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.7rem' }}>TIME INTERVAL</label>
                  <CustomDropdown
                    value={txDateRange}
                    onChange={handleDateRangeChange}
                    options={TIME_INTERVAL_OPTIONS}
                    disabled={configureModalOpen}
                    displayValue={txDateRange === 'Custom' && txStartDate && txEndDate ? `${txStartDate} → ${txEndDate}` : undefined}
                  />

                  {dateFilterDropdownOpen && txDateRange === 'Custom' && (
                    <>
                      <div
                        style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999 }}
                        onClick={() => setDateFilterDropdownOpen(false)}
                      />
                      <div
                        className="card border shadow-lg mt-1 p-3 position-absolute"
                        style={{ zIndex: 1000, borderRadius: '12px', minWidth: '280px', backgroundColor: '#fff', right: 0, top: '100%' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>From</label>
                        <input
                          type="date"
                          className="form-control mb-2"
                          value={customStartDate}
                          max={customEndDate || getTodayStr()}
                          min={customEndDate ? getMinStartDate(customEndDate) : undefined}
                          onChange={(e) => {
                            const newStart = e.target.value;
                            setCustomStartDate(newStart);
                            if (customEndDate && newStart) {
                              const diff = getDaysDifference(newStart, customEndDate);
                              if (diff > 90) {
                                setCustomEndDate(getMaxEndDate(newStart));
                              }
                            }
                          }}
                          style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem' }}
                        />
                        <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>To</label>
                        <input
                          type="date"
                          className="form-control mb-2"
                          value={customEndDate}
                          min={customStartDate || undefined}
                          max={customStartDate ? getMaxEndDate(customStartDate) : getTodayStr()}
                          onChange={(e) => {
                            const newEnd = e.target.value;
                            setCustomEndDate(newEnd);
                            if (customStartDate && newEnd) {
                              const diff = getDaysDifference(customStartDate, newEnd);
                              if (diff > 90) {
                                setCustomStartDate(getMinStartDate(newEnd));
                              }
                            }
                          }}
                          style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem' }}
                        />

                        {/* 90-day range validation message */}
                        {customStartDate && customEndDate && (() => {
                          const diffDays = getDaysDifference(customStartDate, customEndDate);
                          if (diffDays <= 0) {
                            return (
                              <div className="text-danger small mb-2" style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                                Start date cannot be after end date.
                              </div>
                            );
                          }
                          if (diffDays > 90) {
                            return (
                              <div className="text-danger small mb-2" style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                                Selected: {diffDays} days. Maximum allowed range is 90 days.
                              </div>
                            );
                          }
                          return (
                            <div className="text-success small mb-2" style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                              Selected: {diffDays} day{diffDays > 1 ? 's' : ''} (Max 90 days)
                            </div>
                          );
                        })()}

                        <div className="d-flex justify-content-between mt-1 pt-2 border-top">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => {
                              setCustomStartDate('');
                              setCustomEndDate('');
                              setTxStartDate('');
                              setTxEndDate('');
                              setTxDateRange('Today');
                              setDateFilterDropdownOpen(false);
                            }}
                            style={{ borderRadius: '6px', fontSize: '0.75rem' }}
                          >
                            Reset
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={!customStartDate || !customEndDate || getDaysDifference(customStartDate, customEndDate) > 90 || getDaysDifference(customStartDate, customEndDate) <= 0}
                            onClick={() => {
                              const diff = getDaysDifference(customStartDate, customEndDate);
                              if (diff > 90) {
                                setError('Date range cannot exceed 90 days.');
                                return;
                              }
                              setTxStartDate(customStartDate);
                              setTxEndDate(customEndDate);
                              setDateFilterDropdownOpen(false);
                              setTxPage(1);
                            }}
                            style={{
                              borderRadius: '6px',
                              fontSize: '0.75rem',
                              padding: '4px 14px',
                              backgroundColor: '#FF6B00',
                              borderColor: '#FF6B00',
                              opacity: (!customStartDate || !customEndDate || getDaysDifference(customStartDate, customEndDate) > 90 || getDaysDifference(customStartDate, customEndDate) <= 0) ? 0.5 : 1,
                              cursor: (!customStartDate || !customEndDate || getDaysDifference(customStartDate, customEndDate) > 90 || getDaysDifference(customStartDate, customEndDate) <= 0) ? 'not-allowed' : 'pointer'
                            }}
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {(txDealerName || txType !== 'All' || txDateRange !== 'Today' || txStartDate || txEndDate || txOrgId) && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger"
                    onClick={() => {
                      setTxDealerName('');
                      setTxType('All');
                      setTxDateRange('Today');
                      setCustomStartDate('');
                      setCustomEndDate('');
                      setTxStartDate('');
                      setTxEndDate('');
                      setTxOrgId('');
                      setTxPage(1);
                    }}
                    disabled={configureModalOpen}
                    style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem', padding: '0 15px' }}
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            )}
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-3" style={{ fontSize: '0.82rem' }}>
                <thead>
                  <tr className="text-secondary border-bottom">
                    <th>Date & Time</th>
                    <th>Type</th>
                    <th>Dealer/Agent Name</th>
                    <th>Customer Phone</th>
                    <th>Call Duration</th>
                    <th className="text-end">Amount Deducted</th>
                    <th className="text-end">Balance After</th>
                    <th>Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="text-center py-4 text-muted">
                        No transactions logged yet.
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx) => {
                      let typeBadge = null;
                      if (tx.type === 'ADD') {
                        typeBadge = <span className="badge bg-success-light text-success">Credit Add</span>;
                      } else if (tx.type === 'TRANSFER') {
                        typeBadge = tx.amount < 0 ? (
                          <span className="badge bg-danger-light text-danger">Transfer Sent</span>
                        ) : (
                          <span className="badge bg-success-light text-success">Transfer Recv</span>
                        );
                      } else if (tx.type === 'DEDUCTION') {
                        typeBadge = <span className="badge bg-warning-light text-warning">Call Charge</span>;
                      } else {
                        typeBadge = <span className="badge bg-secondary-light text-secondary">{tx.type}</span>;
                      }

                      const amtColor = tx.amount < 0 ? 'text-danger' : 'text-success';
                      const amtSign = tx.amount < 0 ? '-' : '+';

                      // Call details fallback
                      const phone = tx.callDetails?.customerPhone || '-';
                      const duration = tx.callDetails?.formattedDuration || '-';
                      const dealerName = tx.callDetails?.dealerName || tx.userDisplayName || (tx.remarks && tx.remarks.startsWith('Dealer:') ? tx.remarks.split('|')[0].replace('Dealer:', '').trim() : '-');
                      const balanceAfter = tx.walletAmountAfter !== undefined ? `₹${tx.walletAmountAfter.toFixed(2)}` : '-';

                      // Format remarks for call charge transactions
                      let displayRemarks = tx.remarks;
                      if (tx.type === 'DEDUCTION') {
                        if (tx.callDetails) {
                          displayRemarks = `Phone: ${tx.callDetails.customerPhone} | Duration: ${tx.callDetails.formattedDuration} | Rate: ₹${tx.callDetails.ratePerMinute?.toFixed(2)}/min`;
                        } else {
                          // Fallback to parse old remarks format if callDetails not available
                          const rateMatch = tx.remarks?.match(/rate:\s*₹?([\d.]+)/i);
                          const durationMatch = tx.remarks?.match(/duration:\s*(\d+)/i);
                          const rateStr = rateMatch ? `₹${parseFloat(rateMatch[1]).toFixed(2)}/min` : '-';
                          const durSec = durationMatch ? parseInt(durationMatch[1], 10) : 0;
                          
                          const formatDuration = (seconds) => {
                            const mins = Math.floor(seconds / 60);
                            const secs = seconds % 60;
                            return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
                          };
                          displayRemarks = `Duration: ${formatDuration(durSec)} | Rate: ${rateStr}`;
                        }
                      } else {
                        displayRemarks = tx.remarks || '-';
                      }

                      return (
                        <tr key={tx.id} className="border-bottom">
                          <td className="text-nowrap">{formatDate(tx.createdAt)}</td>
                          <td>{typeBadge}</td>
                          <td className="text-nowrap">{dealerName}</td>
                          <td className="text-nowrap">{phone}</td>
                          <td className="text-nowrap">{duration}</td>
                          <td className={`text-end fw-semibold ${amtColor} text-nowrap`}>
                            {amtSign}₹{Math.abs(tx.amount).toFixed(2)}
                          </td>
                          <td className="text-end text-nowrap">{balanceAfter}</td>
                          <td>
                            <div style={{ wordBreak: 'break-word', whiteSpace: 'normal', minWidth: '220px' }}>
                              {displayRemarks}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination controls */}
            {txTotalPages > 1 && (
              <div className="d-flex justify-content-between align-items-center mt-3 pt-2 border-top">
                <span className="small text-secondary">
                  Page {txPage} of {txTotalPages}
                </span>
                <div className="d-flex gap-2">
                  <button
                    className="glass-btn-primary"
                    disabled={txPage === 1 || configureModalOpen}
                    onClick={() => setTxPage(txPage - 1)}
                    style={{ padding: '4px 12px', fontSize: '0.8rem', borderRadius: '6px' }}
                  >
                    Previous
                  </button>
                  <button
                    className="glass-btn-primary"
                    disabled={txPage === txTotalPages || configureModalOpen}
                    onClick={() => setTxPage(txPage + 1)}
                    style={{ padding: '4px 12px', fontSize: '0.8rem', borderRadius: '6px' }}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Configure ORG Wallet Modal */}
      {configureModalOpen && (
        <div ref={modalRef} className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1050 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '500px' }}>
            <div className="modal-content border-0 p-3 shadow-lg" style={{ borderRadius: '18px' }}>
              <div className="modal-header border-0 pb-1">
                <h5 className="modal-title font-weight-bold" style={{ fontWeight: 800 }}>
                  Credit & Rate Configuration
                </h5>
                <button type="button" className="btn-close" onClick={() => { setConfigureModalOpen(false); setError(null); }} aria-label="Close"></button>
              </div>
              <form onSubmit={handleOemUpdate}>
                <div className="modal-body border-0 py-3">
                  {error && (
                    <div className="alert alert-danger alert-dismissible fade show mb-3" role="alert" style={{ fontSize: '0.85rem' }}>
                      <strong>Error:</strong> {error}
                      <button type="button" className="btn-close" onClick={() => setError(null)} style={{ padding: '0.5rem' }}></button>
                    </div>
                  )}
                  
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Select ORG</label>
                    <select
                      className="form-select"
                      value={oemForm.oemUserId}
                      onChange={(e) => setOemForm({ ...oemForm, oemUserId: e.target.value })}
                      required
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    >
                      <option value="">-- Choose ORG --</option>
                      {allOems.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {oemForm.oemUserId && (() => {
                    const selectedOrg = allOems.find(o => o.id === oemForm.oemUserId);
                    if (!selectedOrg) return null;
                    const remMin = selectedOrg.ratePerMinute > 0 ? (selectedOrg.walletAmount / selectedOrg.ratePerMinute) : 0;
                    return (
                      <div className="alert alert-info p-3 mb-3" style={{ fontSize: '0.85rem', borderRadius: '8px', background: 'rgba(255, 107, 0, 0.05)', color: '#161616', border: '1px solid rgba(255, 107, 0, 0.2)' }}>
                        <div className="mb-1"><strong>ORG Name:</strong> {selectedOrg.name}</div>
                        <div className="mb-1"><strong>ORG ID:</strong> <span className="font-monospace small">{selectedOrg.id}</span></div>
                        <div className="mb-1"><strong>Current Balance:</strong> ₹{selectedOrg.walletAmount?.toFixed(2)}</div>
                        <div className="mb-1"><strong>Rate Per Minute:</strong> ₹{selectedOrg.ratePerMinute?.toFixed(2)}/min</div>
                        <div><strong>Remaining Minutes:</strong> {remMin.toFixed(2)} mins</div>
                      </div>
                    );
                  })()}
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Add Credits (₹)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={oemForm.amountToAdd}
                      onChange={(e) => setOemForm({ ...oemForm, amountToAdd: e.target.value })}
                      min="0"
                      step="0.01"
                      placeholder="e.g. 500"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Remarks / Audit Note</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Monthly allocation"
                      value={oemForm.remarks}
                      onChange={(e) => setOemForm({ ...oemForm, remarks: e.target.value })}
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>
                <div className="modal-footer border-0 pt-1">
                  <button
                    type="button"
                    className="btn btn-light py-2 px-3"
                    style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    onClick={() => { setConfigureModalOpen(false); setError(null); }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="glass-btn-primary py-2 px-4"
                    disabled={submittingOem}
                    style={{ borderRadius: '10px', fontSize: '0.85rem', fontWeight: '600' }}
                  >
                    {submittingOem ? 'Updating Wallet...' : 'Save Configuration'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Wallet;
