import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import SearchableDropdown from '../components/SearchableDropdown';
import { useAuth } from '../context/AuthContext';

function Workflows() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const [workflows, setWorkflows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchName, setSearchName] = useState('');
  const [mappedUserFilter, setMappedUserFilter] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [dateFilterDropdownOpen, setDateFilterDropdownOpen] = useState(false);
  const [dateFilterField, setDateFilterField] = useState('created');
  const [dateFilterFrom, setDateFilterFrom] = useState('');
  const [dateFilterTo, setDateFilterTo] = useState('');
  const [page, setPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [deleteModal, setDeleteModal] = useState({ show: false, workflow: null });
  const [assignModal, setAssignModal] = useState({ show: false, workflow: null });
  const [selectedAssignUser, setSelectedAssignUser] = useState('');
  const [adminUsers, setAdminUsers] = useState([]);
  const [assignLoading, setAssignLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fetchWorkflows = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const res = await axios.get('/api/workflow', { withCredentials: true });
      const data = Array.isArray(res.data) ? res.data : (res.data?.data || []);
      setWorkflows(data);
    } catch (err) {
      console.error('Error fetching workflows:', err);
      setErrorMsg(err.response?.data?.message || err.response?.data?.error || 'Failed to load workflows.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkflows();
    if (isSuperAdmin) {
      axios.get('/api/users', { withCredentials: true })
        .then(res => {
          const usersData = Array.isArray(res.data) ? res.data : (res.data?.data || []);
          setAdminUsers(usersData);
        })
        .catch(err => console.error('Error prefetching users for assignment:', err));
    }
  }, [isSuperAdmin]);

  const handleResetFilters = () => {
    setFilterStatus('All');
    setSearchName('');
    setMappedUserFilter('');
    setDateFilterField('created');
    setDateFilterFrom('');
    setDateFilterTo('');
    setPage(1);
  };

  const filteredWorkflows = useMemo(() => {
    const query = searchName.trim().toLowerCase();
    const mappedQuery = mappedUserFilter.trim().toLowerCase();

    return (Array.isArray(workflows) ? workflows : []).filter(w => {
      if (filterStatus && filterStatus !== 'All') {
        if ((w.status || '').toLowerCase() !== filterStatus.toLowerCase()) {
          return false;
        }
      }

      if (query && !w.name.toLowerCase().includes(query) && !(w.description || '').toLowerCase().includes(query)) {
        return false;
      }

      if (mappedQuery) {
        const userEmail = (w.user?.email || 'unassigned').toLowerCase();
        if (!userEmail.includes(mappedQuery)) {
          return false;
        }
      }

      if (dateFilterFrom || dateFilterTo) {
        const dateStr = dateFilterField === 'created' ? w.created_at : w.updated_at;
        if (dateStr) {
          try {
            const itemDate = new Date(dateStr).toISOString().split('T')[0];
            if (dateFilterFrom && itemDate < dateFilterFrom) return false;
            if (dateFilterTo && itemDate > dateFilterTo) return false;
          } catch (e) {
            // ignore date parsing error
          }
        }
      }

      return true;
    });
  }, [workflows, filterStatus, searchName, mappedUserFilter, dateFilterField, dateFilterFrom, dateFilterTo]);

  const totalPages = Math.ceil(filteredWorkflows.length / itemsPerPage) || 1;
  const pageWorkflows = useMemo(() => {
    const start = (page - 1) * itemsPerPage;
    return filteredWorkflows.slice(start, start + itemsPerPage);
  }, [filteredWorkflows, page, itemsPerPage]);

  const handleDuplicate = async (wf) => {
    try {
      setErrorMsg('');
      const res = await axios.post(`/api/workflow/${wf.id}/duplicate`, {}, { withCredentials: true });
      const dupObj = res.data?.data || res.data;
      if (res.status === 200 || res.status === 201 || dupObj?.id) {
        setSuccessMsg(`Duplicated "${wf.name}" successfully.`);
        fetchWorkflows();
        setTimeout(() => setSuccessMsg(''), 4000);
      }
    } catch (err) {
      console.error('Error duplicating workflow:', err);
      setErrorMsg(err.response?.data?.message || err.response?.data?.error || 'Failed to duplicate workflow.');
    }
  };

  const handleDelete = async () => {
    if (!deleteModal.workflow) return;
    try {
      setErrorMsg('');
      const res = await axios.delete(`/api/workflow/${deleteModal.workflow.id}`, { withCredentials: true });
      if (res.status === 200 || res.data?.message || res.data?.success) {
        setSuccessMsg(`Workflow "${deleteModal.workflow.name}" deleted.`);
        setDeleteModal({ show: false, workflow: null });
        fetchWorkflows();
        setTimeout(() => setSuccessMsg(''), 4000);
      }
    } catch (err) {
      console.error('Error deleting workflow:', err);
      setErrorMsg(err.response?.data?.message || err.response?.data?.error || 'Failed to delete workflow.');
      setDeleteModal({ show: false, workflow: null });
    }
  };

  const handleStatusToggle = async (wf, newStatus) => {
    try {
      setErrorMsg('');
      const res = await axios.patch(`/api/workflow/${wf.id}/status`, { status: newStatus }, { withCredentials: true });
      if (res.status === 200 || res.data?.id || res.data?.success) {
        setSuccessMsg(`Workflow "${wf.name}" status updated to ${newStatus}.`);
        fetchWorkflows();
        setTimeout(() => setSuccessMsg(''), 3000);
      }
    } catch (err) {
      console.error('Error updating workflow status:', err);
      setErrorMsg(err.response?.data?.message || err.response?.data?.error || 'Failed to update workflow status.');
    }
  };

  const handleOpenAssignModal = async (wf) => {
    if (!isSuperAdmin) return;
    setAssignModal({ show: true, workflow: wf });
    setSelectedAssignUser(wf.user_id || '');
    try {
      const res = await axios.get('/api/users', { withCredentials: true });
      const usersData = Array.isArray(res.data) ? res.data : (res.data?.data || []);
      setAdminUsers(usersData.filter(u => (u.role || '').toUpperCase() !== 'SUPERADMIN'));
    } catch (err) {
      console.error('Error fetching users for assignment:', err);
    }
  };

  const handleAssignSubmit = async () => {
    if (!isSuperAdmin || !assignModal.workflow) return;
    try {
      setAssignLoading(true);
      setErrorMsg('');
      const payload = { user_id: selectedAssignUser || null };
      const res = await axios.patch(`/api/workflow/${assignModal.workflow.id}/assign`, payload, { withCredentials: true });
      if (res.status === 200 || res.data?.workflow || res.data?.message) {
        const assignedTarget = adminUsers.find(u => u.id === selectedAssignUser);
        setSuccessMsg(selectedAssignUser ? `Workflow "${assignModal.workflow.name}" assigned to ${assignedTarget?.email || 'admin'}.` : `Workflow "${assignModal.workflow.name}" set to global / unassigned.`);
        setAssignModal({ show: false, workflow: null });
        fetchWorkflows();
        setTimeout(() => setSuccessMsg(''), 4000);
      }
    } catch (err) {
      console.error('Error assigning workflow:', err);
      setErrorMsg(err.response?.data?.message || err.response?.data?.error || 'Failed to assign workflow.');
    } finally {
      setAssignLoading(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    try {
      return new Date(dateStr).toISOString().split('T')[0];
    } catch (e) {
      return dateStr;
    }
  };

  return (
    <div className="dashboard-page-container animate-fade-in">
      {/* Page Subtitle Header Bar */}
      <div className="d-flex justify-content-between align-items-center mb-3">
        <span className="page-subtitle text-uppercase font-weight-bold" style={{ letterSpacing: '0.5px', color: '#64748b', fontSize: '0.75rem' }}>
          WORKFLOW ORCHESTRATION MANAGER (ADMIN CONSOLE)
        </span>

        <div className="d-flex align-items-center gap-2">
          <button
            className="btn-secondary-nav btn-sm d-inline-flex align-items-center justify-content-center gap-1.5"
            onClick={() => navigate('/campaign')}
            style={{ height: '28px', fontSize: '0.75rem' }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
              <line x1="4" y1="22" x2="4" y2="15"></line>
            </svg>
            <span>Campaigns</span>
          </button>

          {isSuperAdmin && (
            <button
              className="btn-primary btn-sm d-inline-flex align-items-center justify-content-center gap-1.5"
              onClick={() => navigate('/workflows/builder/new')}
              style={{ height: '28px', fontSize: '0.75rem', minWidth: '130px' }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
              <span>Create Workflow</span>
            </button>
          )}
        </div>
      </div>

      {/* Alert Messages */}
      {errorMsg && (
        <div className="alert alert-danger alert-dismissible fade show mb-3" role="alert" style={{ borderRadius: '6px' }}>
          <strong>Error:</strong> {errorMsg}
          <button type="button" className="btn-close" onClick={() => setErrorMsg('')}></button>
        </div>
      )}
      {successMsg && (
        <div className="alert alert-success alert-dismissible fade show mb-3" role="alert" style={{ borderRadius: '6px' }}>
          {successMsg}
          <button type="button" className="btn-close" onClick={() => setSuccessMsg('')}></button>
        </div>
      )}

      {/* Filter Control Panel */}
      <section className="filter-panel mb-4" style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem 1.25rem' }}>
        <div className="row g-2 align-items-end">
          <div className="col-md-3">
            <div className="filter-group">
              <label style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.05em', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px', display: 'block' }}>
                SEARCH WORKFLOW
              </label>
              <input
                type="text"
                className="filter-input w-100"
                placeholder="Search by name or description..."
                value={searchName}
                onChange={(e) => { setSearchName(e.target.value); setPage(1); }}
                style={{ height: '34px', borderRadius: '6px', fontSize: '0.78rem', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>

          <div className="col-md-3">
            <div className="filter-group">
              <label style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.05em', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px', display: 'block' }}>
                MAPPED USER
              </label>
              <input
                type="text"
                className="filter-input w-100"
                placeholder="Search by mapped user..."
                value={mappedUserFilter}
                onChange={(e) => { setMappedUserFilter(e.target.value); setPage(1); }}
                style={{ height: '34px', borderRadius: '6px', fontSize: '0.78rem', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>

          <div className="col-md-2">
            <div className="filter-group">
              <label style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.05em', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px', display: 'block' }}>
                STATUS
              </label>
              <SearchableDropdown
                value={filterStatus}
                onChange={(val) => { setFilterStatus(val); setPage(1); }}
                options={[
                  { id: 'All', name: 'All Statuses' },
                  { id: 'ACTIVE', name: 'Active' },
                  { id: 'DRAFT', name: 'Draft' },
                  { id: 'INACTIVE', name: 'Inactive' }
                ]}
                placeholder="Search status..."
              />
            </div>
          </div>

          <div className="col-md-2">
            <div className="filter-group position-relative">
              <label style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.05em', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px', display: 'block' }}>
                DATE FILTER
              </label>
              <div
                className="form-select text-start d-flex justify-content-between align-items-center"
                onClick={() => setDateFilterDropdownOpen(!dateFilterDropdownOpen)}
                style={{ height: '34px', borderRadius: '6px', fontSize: '0.78rem', border: '1px solid #e2e8f0', cursor: 'pointer', background: '#fff' }}
              >
                <span className={(dateFilterFrom || dateFilterTo) ? 'text-dark fw-medium' : 'text-muted'}>
                  {dateFilterField === 'created' ? 'Created' : 'Updated'}
                  {(dateFilterFrom || dateFilterTo)
                    ? `: ${dateFilterFrom || '...'} → ${dateFilterTo || '...'}`
                    : ' Date'}
                </span>
              </div>

              {dateFilterDropdownOpen && (
                <>
                  <div
                    style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999 }}
                    onClick={() => setDateFilterDropdownOpen(false)}
                  />
                  <div
                    className="card border shadow-lg p-3 position-absolute"
                    style={{ zIndex: 1000, borderRadius: '12px', minWidth: '270px', backgroundColor: '#fff', right: 0, top: '100%', marginTop: '4px' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>Filter By</label>
                    <div className="d-flex gap-2 mb-3">
                      <button
                        type="button"
                        className={`btn btn-sm flex-fill ${dateFilterField === 'created' ? 'btn-primary' : 'btn-outline-secondary'}`}
                        onClick={() => setDateFilterField('created')}
                        style={{ borderRadius: '6px', fontSize: '0.75rem' }}
                      >
                        Created Date
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm flex-fill ${dateFilterField === 'updated' ? 'btn-primary' : 'btn-outline-secondary'}`}
                        onClick={() => setDateFilterField('updated')}
                        style={{ borderRadius: '6px', fontSize: '0.75rem' }}
                      >
                        Updated Date
                      </button>
                    </div>

                    <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>From</label>
                    <input
                      type="date"
                      className="form-control mb-2"
                      value={dateFilterFrom}
                      max={dateFilterTo || undefined}
                      onChange={(e) => setDateFilterFrom(e.target.value)}
                      style={{ height: '34px', borderRadius: '6px', fontSize: '0.78rem', border: '1px solid #e2e8f0' }}
                    />
                    <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>To</label>
                    <input
                      type="date"
                      className="form-control mb-2"
                      value={dateFilterTo}
                      min={dateFilterFrom || undefined}
                      onChange={(e) => setDateFilterTo(e.target.value)}
                      style={{ height: '34px', borderRadius: '6px', fontSize: '0.78rem', border: '1px solid #e2e8f0' }}
                    />

                    <div className="d-flex justify-content-between mt-1">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() => {
                          setDateFilterFrom('');
                          setDateFilterTo('');
                        }}
                        style={{ borderRadius: '6px', fontSize: '0.75rem' }}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => setDateFilterDropdownOpen(false)}
                        style={{ borderRadius: '6px', fontSize: '0.75rem', padding: '4px 12px' }}
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="col-md-auto ms-auto d-flex gap-2 justify-content-end">
            <button
              className="btn-secondary btn-sm d-flex align-items-center justify-content-center"
              onClick={handleResetFilters}
              style={{
                fontSize: '0.78rem',
                height: '28px',
                padding: '0 16px'
              }}
            >
              Reset
            </button>
            <button
              className="btn-primary btn-sm d-flex align-items-center justify-content-center"
              onClick={() => setPage(1)}
              style={{
                fontSize: '0.78rem',
                height: '28px',
                padding: '0 18px'
              }}
            >
              Filter
            </button>
          </div>
        </div>
      </section>

      {/* Workflows Table Card */}
      <div className="card border-0 shadow-sm p-0 mb-4 bg-white" style={{ borderRadius: '12px', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
        <div className="table-responsive">
          <table className="table align-middle mb-0" style={{ margin: 0 }}>
            <thead style={{ background: '#f8fafc' }}>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>WORKFLOW</th>
                <th style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>MAPPED USER</th>
                <th style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>STATUS</th>
                <th style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>STEPS / AGENTS</th>
                <th style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase' }}>LAST UPDATED</th>
                <th className="text-end" style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', padding: '12px 16px', textTransform: 'uppercase', width: '180px' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="skeleton-row">
                    <td style={{ padding: '12px 16px' }}><div className="skeleton-line" style={{ width: '180px', height: '14px' }}></div></td>
                    <td style={{ padding: '12px 16px' }}><div className="skeleton-line" style={{ width: '140px', height: '14px' }}></div></td>
                    <td style={{ padding: '12px 16px' }}><div className="skeleton-line" style={{ width: '80px', height: '14px', borderRadius: '4px' }}></div></td>
                    <td style={{ padding: '12px 16px' }}><div className="skeleton-line" style={{ width: '90px', height: '14px', borderRadius: '4px' }}></div></td>
                    <td style={{ padding: '12px 16px' }}><div className="skeleton-line" style={{ width: '100px', height: '14px' }}></div></td>
                    <td className="text-end" style={{ padding: '12px 16px' }}><div className="skeleton-line" style={{ width: '120px', height: '14px', marginLeft: 'auto' }}></div></td>
                  </tr>
                ))
              ) : workflows.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-5 text-center text-muted">
                    No workflows found. Click "+ Create Workflow" above to build your first template.
                  </td>
                </tr>
              ) : pageWorkflows.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-5 text-center text-muted">
                    No workflows matching the search criteria.
                  </td>
                </tr>
              ) : (
                pageWorkflows.map((item) => (
                  <tr
                    key={item.id}
                    className="table-data-row cursor-pointer"
                    onClick={() => navigate(`/workflows/builder/${item.id}`)}
                    style={{ borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle' }}
                  >
                    <td className="campaign-name" style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                      <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.875rem', lineHeight: '1.3' }}>{item.name}</div>
                      <div className="text-secondary" style={{ fontSize: '0.725rem', marginTop: '2px', color: '#64748b', lineHeight: '1.2' }}>
                        Created {formatDate(item.created_at)}
                      </div>
                    </td>

                    <td className="text-secondary" style={{ padding: '12px 16px', fontSize: '0.825rem', fontWeight: 500, color: '#64748b', verticalAlign: 'middle' }}>
                      {item.user?.email || 'Unassigned'}
                    </td>

                    <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                      <span
                        className="badge"
                        style={{
                          borderRadius: '4px',
                          fontSize: '0.725rem',
                          fontWeight: 600,
                          padding: '3px 10px',
                          display: 'inline-block',
                          background:
                            (item.status || 'DRAFT').toUpperCase() === 'ACTIVE' ? 'rgba(236, 253, 245, 0.9)' :
                              (item.status || 'DRAFT').toUpperCase() === 'DRAFT' ? 'rgba(255, 251, 230, 0.9)' :
                                'rgba(254, 242, 242, 0.9)',
                          color:
                            (item.status || 'DRAFT').toUpperCase() === 'ACTIVE' ? '#10b981' :
                              (item.status || 'DRAFT').toUpperCase() === 'DRAFT' ? '#d97706' :
                                '#ef4444',
                          border:
                            (item.status || 'DRAFT').toUpperCase() === 'ACTIVE' ? '1px solid rgba(16, 185, 129, 0.3)' :
                              (item.status || 'DRAFT').toUpperCase() === 'DRAFT' ? '1px solid rgba(245, 158, 11, 0.3)' :
                                '1px solid rgba(239, 68, 68, 0.3)'
                        }}
                      >
                        {(item.status || 'DRAFT').toUpperCase() === 'ACTIVE' ? 'Active' : (item.status || 'DRAFT').toUpperCase() === 'DRAFT' ? 'Draft' : 'Inactive'}
                      </span>
                    </td>

                    <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                      <span className="badge text-secondary" style={{ background: '#f1f5f9', color: '#475569', fontSize: '0.75rem', fontWeight: 600, borderRadius: '6px', padding: '4px 8px' }}>
                        {item.agent_count || item.steps_count || 0} Agent Steps
                      </span>
                    </td>

                    <td className="text-secondary" style={{ padding: '12px 16px', fontSize: '0.825rem', fontWeight: 500, color: '#64748b', verticalAlign: 'middle' }}>
                      {formatDate(item.updated_at)}
                    </td>

                    <td className="text-end" style={{ padding: '12px 16px', verticalAlign: 'middle' }} onClick={(e) => e.stopPropagation()}>
                      {isSuperAdmin ? (
                        <div className="d-flex justify-content-end gap-2" style={{ whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                          <button
                            className="btn btn-sm btn-outline-secondary border-0 p-1.5"
                            style={{ borderRadius: '6px' }}
                            onClick={() => handleOpenAssignModal(item)}
                            title="Assign / Reassign Workflow"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="m8 3-4 4 4 4" />
                              <path d="M4 7h16" />
                              <path d="m16 21 4-4-4-4" />
                              <path d="M20 17H4" />
                            </svg>
                          </button>

                          <button
                            className="btn btn-sm btn-outline-primary border-0 p-1.5"
                            style={{ borderRadius: '6px' }}
                            onClick={() => handleDuplicate(item)}
                            title="Duplicate Workflow"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                            </svg>
                          </button>

                          {item.status === 'ACTIVE' ? (
                            <button
                              className="btn btn-sm btn-outline-warning border-0 p-1.5"
                              style={{ borderRadius: '6px' }}
                              onClick={() => handleStatusToggle(item, 'INACTIVE')}
                              title="Pause Workflow"
                            >
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <rect x="6" y="4" width="4" height="16"></rect>
                                <rect x="14" y="4" width="4" height="16"></rect>
                              </svg>
                            </button>
                          ) : (
                            <button
                              className="btn btn-sm btn-outline-success border-0 p-1.5"
                              style={{ borderRadius: '6px' }}
                              onClick={() => handleStatusToggle(item, 'ACTIVE')}
                              title="Activate Workflow"
                            >
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <polygon points="5 3 19 12 5 21 5 3"></polygon>
                              </svg>
                            </button>
                          )}

                          <button
                            className="btn btn-sm btn-outline-danger border-0 p-1.5"
                            style={{ borderRadius: '6px' }}
                            onClick={() => setDeleteModal({ show: true, workflow: item })}
                            title="Delete Workflow"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <polyline points="3 6 5 6 21 6"></polyline>
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                              <line x1="10" y1="11" x2="10" y2="17"></line>
                              <line x1="14" y1="11" x2="14" y2="17"></line>
                            </svg>
                          </button>
                        </div>
                      ) : (
                        <button
                          className="btn btn-sm btn-outline-primary border-0 p-1.5 d-inline-flex align-items-center gap-1.5"
                          style={{ borderRadius: '6px', fontSize: '0.8rem', fontWeight: 600 }}
                          onClick={() => navigate(`/workflows/builder/${item.id}`)}
                          title="View Workflow Structure"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                            <circle cx="12" cy="12" r="3"></circle>
                          </svg>
                          <span>View Structure</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {filteredWorkflows.length > 0 && (
          <div className="d-flex justify-content-between align-items-center p-3 border-top" style={{ background: '#ffffff', borderColor: '#e2e8f0' }}>
            <div className="text-secondary small" style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Showing {Math.min((page - 1) * itemsPerPage + 1, filteredWorkflows.length)} to {Math.min(page * itemsPerPage, filteredWorkflows.length)} of {filteredWorkflows.length} workflows
            </div>

            <div className="d-flex align-items-center gap-2">
              <span className="text-secondary small">Show</span>
              <select
                className="form-select form-select-sm"
                value={itemsPerPage}
                onChange={(e) => { setItemsPerPage(Number(e.target.value)); setPage(1); }}
                style={{ width: '70px', height: '28px', fontSize: '0.75rem' }}
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
              <span className="text-secondary small">per page</span>

              <div className="btn-group ms-2">
                <button
                  className="btn btn-outline-secondary btn-sm"
                  disabled={page === 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  style={{ height: '28px', fontSize: '0.75rem' }}
                >
                  &lt; Prev
                </button>
                <button
                  className="btn btn-outline-secondary btn-sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  style={{ height: '28px', fontSize: '0.75rem' }}
                >
                  Next &gt;
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteModal.show && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content" style={{ borderRadius: '12px', border: 'none' }}>
              <div className="modal-header border-bottom-0 pb-0">
                <h5 className="modal-title text-danger fw-bold">Delete Workflow</h5>
                <button type="button" className="btn-close" onClick={() => setDeleteModal({ show: false, workflow: null })}></button>
              </div>
              <div className="modal-body py-3">
                <p className="mb-2">
                  Are you sure you want to delete <strong>"{deleteModal.workflow?.name}"</strong>?
                </p>
                <p className="text-secondary small mb-0">
                  This action will soft-delete the workflow definition. Active campaigns associated with this workflow must be updated before deletion.
                </p>
              </div>
              <div className="modal-footer border-top-0 pt-0">
                <button type="button" className="btn btn-light btn-sm px-3" onClick={() => setDeleteModal({ show: false, workflow: null })} style={{ borderRadius: '6px' }}>
                  Cancel
                </button>
                <button type="button" className="btn btn-danger btn-sm px-3" onClick={handleDelete} style={{ borderRadius: '6px' }}>
                  Delete Workflow
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assign / Reassign Workflow Modal (Superadmin Only) */}
      {isSuperAdmin && assignModal.show && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content" style={{ borderRadius: '12px', border: 'none' }}>
              <div className="modal-header border-bottom-0 pb-0">
                <h5 className="modal-title fw-bold text-dark">Assign / Reassign Workflow</h5>
                <button type="button" className="btn-close" onClick={() => setAssignModal({ show: false, workflow: null })}></button>
              </div>
              <div className="modal-body py-3">
                <p className="small text-secondary mb-3">
                  Assign or reassign workflow <strong>"{assignModal.workflow?.name}"</strong> to a specific Admin or Dealer User.
                </p>

                <div className="mb-3">
                  <label className="form-label small text-dark" style={{ fontWeight: 700 }}>
                    Select User to Assign
                  </label>
                  <select
                    className="form-select form-select-sm"
                    value={selectedAssignUser}
                    onChange={(e) => setSelectedAssignUser(e.target.value)}
                    style={{ borderRadius: '8px', padding: '8px 12px', fontSize: '0.85rem' }}
                  >
                    <option value="">-- Global / Unassigned --</option>
                    {adminUsers.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.email} ({u.role || 'USER'}) {u.org?.name ? `- ${u.org.name}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="modal-footer border-top-0 pt-0">
                <button type="button" className="btn btn-light btn-sm px-3" onClick={() => setAssignModal({ show: false, workflow: null })} style={{ borderRadius: '6px' }}>
                  Cancel
                </button>
                <button type="button" className="btn btn-primary btn-sm px-3" onClick={handleAssignSubmit} disabled={assignLoading} style={{ borderRadius: '6px' }}>
                  {assignLoading ? 'Saving...' : 'Save Assignment'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Workflows;
