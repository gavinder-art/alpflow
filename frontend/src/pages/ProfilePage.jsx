import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

function ProfilePage() {
  const { user, setUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Edit form states
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', phone: '' });
  const [saveLoading, setSaveLoading] = useState(false);
  const [editError, setEditError] = useState(null);

  // Notification Recipients state & pagination
  const [notificationRecipients, setNotificationRecipients] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  const totalPages = Math.ceil(notificationRecipients.length / itemsPerPage) || 1;

  const paginatedRecipients = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return notificationRecipients.slice(start, start + itemsPerPage);
  }, [notificationRecipients, currentPage, itemsPerPage]);

  // Unified Recipient modal & state
  const [isAddingRecipient, setIsAddingRecipient] = useState(false);
  const [editingRecipient, setEditingRecipient] = useState(null);
  const [recipientForm, setRecipientForm] = useState({ name: '', designation: '', email: '', phone: '' });
  const [addRecipientLoading, setAddRecipientLoading] = useState(false);
  const [addRecipientError, setAddRecipientError] = useState(null);

  // State for expanded recipient contact details
  const [expandedId, setExpandedId] = useState(null);

  const fetchNotificationRecipients = async () => {
    try {
      const res = await axios.get('/api/profile/notification-recipients');
      if (res.data) {
        setNotificationRecipients(res.data);
      }
    } catch (err) {
      console.error('Error fetching notification recipients:', err);
    }
  };

  const handleEditRecipientClick = (item) => {
    setAddRecipientError(null);
    setRecipientForm({
      name: item.name || '',
      designation: item.designation || '',
      email: item.email || '',
      phone: item.phone || ''
    });
    setEditingRecipient(item);
  };

  const handleUnifiedAddRecipient = async (e) => {
    e.preventDefault();
    setAddRecipientError(null);

    const cleanEmail = recipientForm.email.trim().toLowerCase();
    const cleanPhone = recipientForm.phone.trim();
    const cleanName = recipientForm.name.trim();
    const cleanDesignation = recipientForm.designation.trim();

    if (!cleanEmail && !cleanPhone) {
      setAddRecipientError('Please provide at least an Email address or a WhatsApp number.');
      return;
    }

    if (cleanEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        setAddRecipientError('Please enter a valid email address.');
        return;
      }
    }

    if (cleanPhone) {
      const digitsOnly = cleanPhone.replace(/\D/g, '');
      if (digitsOnly.length < 10 || digitsOnly.length > 15) {
        setAddRecipientError('Please enter a valid phone number (10 to 15 digits).');
        return;
      }
    }

    setAddRecipientLoading(true);

    try {
      await axios.post('/api/profile/notification-recipients', {
        name: cleanName,
        designation: cleanDesignation,
        email: cleanEmail,
        phone: cleanPhone
      });

      await fetchNotificationRecipients();
      setCurrentPage(1);
      setIsAddingRecipient(false);
      setRecipientForm({ name: '', designation: '', email: '', phone: '' });
    } catch (err) {
      console.error('Error adding recipient:', err);
      setAddRecipientError(err.response?.data?.message || 'Failed to add recipient. Please try again.');
    } finally {
      setAddRecipientLoading(false);
    }
  };

  const handleUnifiedUpdateRecipient = async (e) => {
    e.preventDefault();
    setAddRecipientError(null);

    const cleanEmail = recipientForm.email.trim().toLowerCase();
    const cleanPhone = recipientForm.phone.trim();
    const cleanName = recipientForm.name.trim();
    const cleanDesignation = recipientForm.designation.trim();

    if (!cleanEmail && !cleanPhone) {
      setAddRecipientError('Please provide at least an Email address or a WhatsApp number.');
      return;
    }

    if (cleanEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        setAddRecipientError('Please enter a valid email address.');
        return;
      }
    }

    if (cleanPhone) {
      const digitsOnly = cleanPhone.replace(/\D/g, '');
      if (digitsOnly.length < 10 || digitsOnly.length > 15) {
        setAddRecipientError('Please enter a valid phone number (10 to 15 digits).');
        return;
      }
    }

    setAddRecipientLoading(true);

    try {
      await axios.put(`/api/profile/notification-recipients/${editingRecipient.id}`, {
        name: cleanName,
        designation: cleanDesignation,
        email: cleanEmail,
        phone: cleanPhone
      });

      await fetchNotificationRecipients();
      setEditingRecipient(null);
      setRecipientForm({ name: '', designation: '', email: '', phone: '' });
    } catch (err) {
      console.error('Error updating recipient:', err);
      setAddRecipientError(err.response?.data?.message || 'Failed to update recipient. Please try again.');
    } finally {
      setAddRecipientLoading(false);
    }
  };

  const handleUnifiedDeleteRecipient = async (item) => {
    try {
      await axios.delete(`/api/profile/notification-recipients/${item.id}`);
      if (paginatedRecipients.length === 1 && currentPage > 1) {
        setCurrentPage(prev => prev - 1);
      }
      fetchNotificationRecipients();
    } catch (err) {
      console.error('Error deleting recipient:', err);
    }
  };

  const fetchProfile = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await axios.get('/api/profile');
      if (res.data) {
        setProfile(res.data);
        setEditForm({
          name: res.data.name || '',
          phone: res.data.phone || ''
        });
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
      setError(err.response?.data?.message || 'Failed to load profile details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
    fetchNotificationRecipients();
  }, []);

  const handleEditClick = () => {
    setEditError(null);
    setEditForm({
      name: profile?.name || '',
      phone: profile?.phone || ''
    });
    setIsEditing(true);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    try {
      setSaveLoading(true);
      setEditError(null);
      const res = await axios.put('/api/profile', {
        name: editForm.name,
        phone: editForm.phone
      });
      if (res.data) {
        setProfile(res.data);
        setUser(prev => prev ? { ...prev, ...res.data } : res.data);
        setIsEditing(false);
      }
    } catch (err) {
      console.error('Error saving profile:', err);
      setEditError(err.response?.data?.message || 'Failed to update profile details.');
    } finally {
      setSaveLoading(false);
    }
  };

  const getInitials = (name, email) => {
    const displayName = name || email || 'A';
    return displayName.charAt(0).toUpperCase();
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'Never';
    return new Date(dateString).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  };

  if (loading) {
    return (
      <div className="profile-container">
        {/* Header Skeleton */}
        <div className="profile-hero-card skeleton-card">
          <div className="profile-hero-header">
            <div className="profile-hero-main">
              <div className="skeleton-avatar"></div>
              <div className="skeleton-hero-info">
                <div className="skeleton-line skeleton-title"></div>
                <div className="skeleton-line skeleton-subtitle"></div>
                <div className="skeleton-meta-group">
                  <div className="skeleton-line skeleton-meta"></div>
                  <div className="skeleton-line skeleton-meta"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Info Grid Skeleton */}
        <div className="profile-info-grid">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="info-item-card skeleton-card">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <div className="skeleton-line" style={{ width: '35%', height: '0.7rem' }}></div>
                <div className="skeleton-line" style={{ width: '1.5rem', height: '1.5rem', borderRadius: '6px' }}></div>
              </div>
              <div className="skeleton-line" style={{ width: '65%', height: '1.1rem' }}></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="profile-container">
        <div className="profile-error-card">
          <div className="error-icon-wrapper">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
          </div>
          <h3 className="error-title">Unable to Load Profile</h3>
          <p className="error-message">{error}</p>
          <button className="btn-retry" onClick={fetchProfile}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"></path>
            </svg>
            Retry Loading
          </button>
        </div>
      </div>
    );
  }

  const roleDisplayName = profile?.role === 'SUPERADMIN'
    ? 'Super Administrator'
    : profile?.role === 'ADMIN'
    ? 'ORG Admin'
    : 'Dealer Agent';

  return (
    <div className="profile-container">
      {/* Page Header */}
      <div className="profile-page-header">
        <h1 className="profile-page-title">Account Profile</h1>
        <p className="profile-page-subtitle">Manage your personal credentials, contact details, and organization settings</p>
      </div>

      {/* Hero Header Card */}
      <div className="profile-hero-card">
        <div className="profile-hero-header">
          <div className="profile-hero-main">
            <div className="profile-avatar-container">
              <div className="profile-avatar">
                {getInitials(profile?.name, profile?.email)}
              </div>
            </div>

            <div className="profile-hero-details">
              <div className="profile-hero-title-row">
                <h2 className="profile-hero-name">
                  {profile?.name || profile?.email?.split('@')[0].replace(/^\w/, c => c.toUpperCase())}
                </h2>
                <div className={`profile-status-badge ${profile?.is_deleted ? 'inactive' : 'active'}`}>
                  <span className="status-dot"></span>
                  <span>{profile?.is_deleted ? 'Inactive' : 'Active'}</span>
                </div>
              </div>

              <div className="profile-hero-subtext">
                <span className="profile-role-tag">{roleDisplayName}</span>
                {profile?.org?.name && (
                  <>
                    <span className="bullet-separator">•</span>
                    <span className="profile-org-tag">{profile.org.name}</span>
                  </>
                )}
              </div>

              <div className="profile-hero-meta">
                <div className="meta-item">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                    <polyline points="22,6 12,13 2,6"></polyline>
                  </svg>
                  <span>{profile?.email}</span>
                </div>

                {profile?.phone && (
                  <div className="meta-item">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81 7A2 2 0 0 1 22 16.92z"></path>
                    </svg>
                    <span>{profile?.phone}</span>
                  </div>
                )}

                <div className="meta-item">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <polyline points="12 6 12 12 16 14"></polyline>
                  </svg>
                  <span>Last Login: {formatDate(profile?.lastLogin)}</span>
                </div>

                <div className="meta-item">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                  </svg>
                  <span>Member Since: {formatDate(profile?.created_date)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="profile-hero-actions">
            <button className="btn-edit-profile" onClick={handleEditClick}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4z"></path>
              </svg>
              <span>Edit Profile</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2-Column Info Cards Grid */}
      <div className="profile-info-grid">
        {/* Full Name */}
        <div className="info-item-card">
          <div className="info-card-top">
            <span className="info-label">Full Name</span>
            <div className="info-icon-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
            </div>
          </div>
          <div className="info-value text-truncate" title={profile?.name}>
            {profile?.name || 'Not Provided'}
          </div>
        </div>

        {/* Username */}
        <div className="info-item-card">
          <div className="info-card-top">
            <span className="info-label">Username</span>
            <div className="info-icon-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                <polyline points="22,6 12,13 2,6"></polyline>
              </svg>
            </div>
          </div>
          <div className="info-value text-truncate" title={profile?.email}>
            {profile?.email}
          </div>
        </div>

        {/* Phone Number */}
        <div className="info-item-card">
          <div className="info-card-top">
            <span className="info-label">Phone Number</span>
            <div className="info-icon-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81 7A2 2 0 0 1 22 16.92z"></path>
              </svg>
            </div>
          </div>
          <div className="info-value">
            {profile?.phone || 'Not Provided'}
          </div>
        </div>

        {/* System Role */}
        <div className="info-item-card">
          <div className="info-card-top">
            <span className="info-label">System Role</span>
            <div className="info-icon-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
              </svg>
            </div>
          </div>
          <div className="info-value">
            {roleDisplayName}
          </div>
        </div>

        {/* Organization */}
        <div className="info-item-card">
          <div className="info-card-top">
            <span className="info-label">Organization</span>
            <div className="info-icon-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect>
                <line x1="9" y1="6" x2="9" y2="6.01"></line>
                <line x1="15" y1="6" x2="15" y2="6.01"></line>
                <line x1="9" y1="10" x2="9" y2="10.01"></line>
                <line x1="15" y1="10" x2="15" y2="10.01"></line>
                <line x1="9" y1="14" x2="9" y2="14.01"></line>
                <line x1="15" y1="14" x2="15" y2="14.01"></line>
                <line x1="9" y1="18" x2="15" y2="18"></line>
              </svg>
            </div>
          </div>
          <div className="info-value text-truncate" title={profile?.org?.name}>
            {profile?.org?.name || 'No Associated ORG'}
          </div>
        </div>

        {/* Account Created At / Member Since */}
        <div className="info-item-card">
          <div className="info-card-top">
            <span className="info-label">Member Since</span>
            <div className="info-icon-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
            </div>
          </div>
          <div className="info-value">
            {formatDate(profile?.created_date)}
          </div>
        </div>
      </div>


      {/* Section Header for Notification Recipients */}
      <div className="profile-section-header mt-4">
        <div>
          <h2 className="profile-section-title">Notification Recipients</h2>
          <p className="profile-section-subtitle">Manage email and WhatsApp recipients for automated Campaign Started and Completion notifications</p>
        </div>
      </div>

      {/* Unified Notification Recipients Container */}
      <div className="profile-hero-card p-4 mb-4">
        <div className="d-flex align-items-center justify-content-between flex-wrap gap-3 mb-4 pb-3 border-bottom">
          <div className="d-flex align-items-center gap-3">
            <div className="d-flex align-items-center justify-content-center" style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(249, 115, 22, 0.08)', color: '#F97316', flexShrink: 0 }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
              </svg>
            </div>
            <div>
              <h5 className="fw-bold text-dark mb-0" style={{ fontSize: '1.05rem' }}>Active Recipients List</h5>
              <span className="text-muted small">Configured team members receiving instant email & WhatsApp campaign updates</span>
            </div>
          </div>

          <button
            type="button"
            className="btn profile-btn-save d-flex align-items-center gap-2 shadow-sm"
            onClick={() => {
              setEditingRecipient(null);
              setRecipientForm({ name: '', designation: '', email: '', phone: '' });
              setAddRecipientError(null);
              setIsAddingRecipient(true);
            }}
            style={{ padding: '0.55rem 1.25rem', fontSize: '0.85rem', borderRadius: '10px' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            <span>Add Recipient</span>
          </button>
        </div>

        {notificationRecipients.length === 0 ? (
          <div className="text-center py-5 px-3 rounded-3" style={{ background: '#F8FAFC', border: '1.5px dashed #CBD5E1' }}>
            <div className="d-inline-flex align-items-center justify-content-center mb-3" style={{ width: '48px', height: '48px', borderRadius: '50%', background: '#FFF', border: '1px solid #E2E8F0', color: '#94A3B8' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <line x1="23" y1="11" x2="17" y2="11"></line>
              </svg>
            </div>
            <h6 className="fw-bold text-dark mb-1">No Recipients Added Yet</h6>
            <p className="text-muted small mb-3" style={{ maxWidth: '420px', margin: '0 auto' }}>Click the <strong>Add Recipient</strong> button above to configure team members for campaign notifications.</p>
            <button
              type="button"
              className="btn profile-btn-save btn-sm px-3"
              onClick={() => {
                setAddRecipientError(null);
                setIsAddingRecipient(true);
              }}
            >
              + Add Recipient Now
            </button>
          </div>
        ) : (
          <div className="d-flex flex-column gap-2.5">
            {paginatedRecipients.map((r) => {
              const displayName = r.name || r.email || r.phone || 'Recipient';
              const initial = displayName.charAt(0).toUpperCase();
              const isExpanded = expandedId === r.id;

              return (
                <div
                  key={r.id}
                  className="p-3 rounded-3 border bg-white shadow-xs transition-all"
                  style={{ borderColor: '#E2E8F0' }}
                >
                  {/* Single Line Header */}
                  <div className="d-flex align-items-center justify-content-between gap-3 flex-wrap">
                    
                    {/* Left: Avatar + Name + Designation */}
                    <div className="d-flex align-items-center gap-3">
                      <div
                        className="d-flex align-items-center justify-content-center fw-bold text-white shadow-xs"
                        style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '10px',
                          background: 'linear-gradient(135deg, #F97316 0%, #ea580c 100%)',
                          fontSize: '0.95rem',
                          flexShrink: 0
                        }}
                      >
                        {initial}
                      </div>

                      <div className="d-flex align-items-center gap-2.5 flex-wrap">
                        <h6 className="fw-bold text-dark mb-0" style={{ fontSize: '0.95rem', lineHeight: '1.2' }}>
                          {displayName}
                        </h6>

                        {r.designation ? (
                          <span className="badge" style={{ background: '#FFF7ED', color: '#C2410C', border: '1px solid #FFEDD5', fontWeight: 600, fontSize: '0.7rem', borderRadius: '6px', padding: '0.25rem 0.55rem' }}>
                            {r.designation}
                          </span>
                        ) : (
                          <span className="text-muted small" style={{ fontSize: '0.75rem' }}>Notification Contact</span>
                        )}
                      </div>
                    </div>

                    {/* Right: Contact Info Button & Delete */}
                    <div className="d-flex align-items-center gap-2.5">
                      <button
                        type="button"
                        className="btn btn-sm d-flex align-items-center gap-2.5 px-3 py-1.5 text-nowrap border"
                        style={{
                          borderRadius: '10px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          background: isExpanded ? '#FFF7ED' : '#FFFFFF',
                          borderColor: isExpanded ? '#FDBA74' : '#E2E8F0',
                          color: isExpanded ? '#EA580C' : '#334155',
                          boxShadow: isExpanded ? '0 2px 8px rgba(249, 115, 22, 0.12)' : 'none',
                          transition: 'all 0.2s ease'
                        }}
                        onClick={() => setExpandedId(isExpanded ? null : r.id)}
                      >
                        <div className="d-flex align-items-center gap-1.5">
                          {r.email && (
                            <div className="d-flex align-items-center justify-content-center rounded-circle" style={{ width: '20px', height: '20px', background: 'rgba(59, 130, 246, 0.1)', color: '#2563EB', flexShrink: 0 }}>
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                                <polyline points="22,6 12,13 2,6"></polyline>
                              </svg>
                            </div>
                          )}
                          {r.phone && (
                            <div className="d-flex align-items-center justify-content-center rounded-circle" style={{ width: '20px', height: '20px', background: 'rgba(22, 163, 74, 0.1)', color: '#16A34A', flexShrink: 0 }}>
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                              </svg>
                            </div>
                          )}
                          <span style={{ marginLeft: '2px' }}>Contact Info</span>
                        </div>
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          style={{
                            transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                            transition: 'transform 0.2s ease',
                            opacity: 0.7
                          }}
                        >
                          <path d="M6 9l6 6 6-6"></path>
                        </svg>
                      </button>

                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary border-0 p-1.5 rounded-circle"
                        title="Edit Recipient"
                        onClick={() => handleEditRecipientClick(r)}
                        style={{ color: '#475569' }}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                          <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4z"></path>
                        </svg>
                      </button>

                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger border-0 p-1.5 rounded-circle"
                        title="Delete Recipient"
                        onClick={() => handleUnifiedDeleteRecipient(r)}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Expandable Contact Info Details */}
                  {isExpanded && (
                    <div className="mt-3 pt-3 border-top d-flex flex-wrap gap-2.5">
                      {r.email && (
                        <div className="d-inline-flex align-items-center gap-2 px-3 py-1.5 rounded-2" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#3B82F6" strokeWidth="2">
                            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                            <polyline points="22,6 12,13 2,6"></polyline>
                          </svg>
                          <span className="text-muted small fw-medium">Email:</span>
                          <span className="text-dark small fw-semibold">{r.email}</span>
                        </div>
                      )}

                      {r.phone && (
                        <div className="d-inline-flex align-items-center gap-2 px-3 py-1.5 rounded-2" style={{ background: '#F0FDF4', border: '1px solid #DCFCE7' }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                          </svg>
                          <span className="text-muted small fw-medium">WhatsApp:</span>
                          <span className="text-dark small fw-semibold">{r.phone}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Pagination Controls Bar */}
            {notificationRecipients.length > itemsPerPage && (
              <div className="d-flex align-items-center justify-content-between flex-wrap gap-3 mt-3 pt-3 border-top">
                <div className="text-muted small" style={{ fontSize: '0.82rem' }}>
                  Showing <span className="fw-bold text-dark">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="fw-bold text-dark">{Math.min(currentPage * itemsPerPage, notificationRecipients.length)}</span> of <span className="fw-bold text-dark">{notificationRecipients.length}</span> recipients
                </div>

                <div className="d-flex align-items-center gap-1.5">
                  <button
                    type="button"
                    className="btn btn-sm btn-light border d-flex align-items-center justify-content-center"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    style={{ width: '32px', height: '32px', borderRadius: '8px', cursor: currentPage === 1 ? 'not-allowed' : 'pointer' }}
                    title="Previous Page"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="15 18 9 12 15 6"></polyline>
                    </svg>
                  </button>

                  {[...Array(totalPages)].map((_, idx) => {
                    const pageNum = idx + 1;
                    const isActive = pageNum === currentPage;
                    return (
                      <button
                        key={pageNum}
                        type="button"
                        className={`btn btn-sm ${isActive ? 'btn-primary' : 'btn-light border'}`}
                        onClick={() => setCurrentPage(pageNum)}
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          fontSize: '0.8rem',
                          fontWeight: isActive ? 700 : 500,
                          background: isActive ? 'linear-gradient(135deg, #F97316 0%, #EA580C 100%)' : '#FFFFFF',
                          borderColor: isActive ? '#EA580C' : '#E2E8F0',
                          color: isActive ? '#FFFFFF' : '#334155',
                          boxShadow: isActive ? '0 2px 6px rgba(249, 115, 22, 0.25)' : 'none'
                        }}
                      >
                        {pageNum}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    className="btn btn-sm btn-light border d-flex align-items-center justify-content-center"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                    style={{ width: '32px', height: '32px', borderRadius: '8px', cursor: currentPage === totalPages ? 'not-allowed' : 'pointer' }}
                    title="Next Page"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="9 18 15 12 9 6"></polyline>
                    </svg>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Recipient Modal */}
      {(isAddingRecipient || editingRecipient) && (
        <div className="modal fade show d-block profile-modal-backdrop" tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content profile-modal-content border-0 shadow-lg" style={{ borderRadius: '16px', overflow: 'hidden' }}>
              <div className="modal-header profile-modal-header border-bottom px-4 py-3 bg-light">
                <div>
                  <h5 className="modal-title fw-bold text-dark mb-0" style={{ fontSize: '1.05rem' }}>
                    {editingRecipient ? 'Edit Notification Recipient' : 'Add Notification Recipient'}
                  </h5>
                  <span className="text-muted small">
                    {editingRecipient ? 'Update recipient details for email & WhatsApp alerts' : 'Enter details to add recipient for email & WhatsApp alerts'}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => {
                    setIsAddingRecipient(false);
                    setEditingRecipient(null);
                  }}
                  aria-label="Close"
                ></button>
              </div>

              <form onSubmit={editingRecipient ? handleUnifiedUpdateRecipient : handleUnifiedAddRecipient}>
                <div className="modal-body profile-modal-body p-4">
                  {addRecipientError && (
                    <div className="alert alert-danger border-0 p-3 small mb-3 rounded-3 d-flex align-items-center gap-2">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="8" x2="12" y2="12"></line>
                        <line x1="12" y1="16" x2="12.01" y2="16"></line>
                      </svg>
                      <span>{addRecipientError}</span>
                    </div>
                  )}

                  <div className="row g-3 mb-3">
                    <div className="col-12 col-md-6">
                      <label className="form-label profile-form-label fw-semibold">Full Name</label>
                      <input
                        type="text"
                        className="form-control profile-form-control"
                        placeholder="e.g. Rahul Sharma"
                        value={recipientForm.name}
                        onChange={(e) => setRecipientForm(prev => ({ ...prev, name: e.target.value }))}
                      />
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="form-label profile-form-label fw-semibold">Designation / Role</label>
                      <input
                        type="text"
                        className="form-control profile-form-control"
                        placeholder="e.g. Campaign Manager"
                        value={recipientForm.designation}
                        onChange={(e) => setRecipientForm(prev => ({ ...prev, designation: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label profile-form-label fw-semibold d-flex align-items-center gap-1.5">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#3B82F6" strokeWidth="2">
                        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                        <polyline points="22,6 12,13 2,6"></polyline>
                      </svg>
                      <span>Email Address</span>
                    </label>
                    <input
                      type="email"
                      className="form-control profile-form-control"
                      placeholder="e.g. rahul@alpever.com"
                      value={recipientForm.email}
                      onChange={(e) => setRecipientForm(prev => ({ ...prev, email: e.target.value }))}
                    />
                  </div>

                  <div className="mb-2">
                    <label className="form-label profile-form-label fw-semibold d-flex align-items-center gap-1.5">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2">
                        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                      </svg>
                      <span>WhatsApp Number</span>
                    </label>
                    <input
                      type="text"
                      className="form-control profile-form-control"
                      placeholder="e.g. +91 9876543210"
                      value={recipientForm.phone}
                      onChange={(e) => setRecipientForm(prev => ({ ...prev, phone: e.target.value }))}
                    />
                    <span className="form-text text-muted" style={{ fontSize: '0.73rem' }}>
                      Provide at least an Email address or WhatsApp number (or both).
                    </span>
                  </div>
                </div>

                <div className="modal-footer profile-modal-footer px-4 py-3 bg-light border-top">
                  <button
                    type="button"
                    className="btn btn-light px-3 fw-semibold border"
                    onClick={() => {
                      setIsAddingRecipient(false);
                      setEditingRecipient(null);
                    }}
                    style={{ borderRadius: '8px', fontSize: '0.85rem' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn profile-btn-save px-4 d-flex align-items-center gap-2"
                    disabled={addRecipientLoading}
                    style={{ borderRadius: '8px', fontSize: '0.85rem' }}
                  >
                    {addRecipientLoading ? (
                      <>
                        <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>{editingRecipient ? 'Update Recipient' : 'Save Recipient'}</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {isEditing && (
        <div className="modal fade show d-block profile-modal-backdrop" tabIndex="-1">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content profile-modal-content">
              <div className="modal-header profile-modal-header">
                <div>
                  <h5 className="modal-title fw-bold text-dark mb-0">Edit Profile</h5>
                  <span className="text-muted small">Update your personal profile details</span>
                </div>
                <button type="button" className="btn-close" onClick={() => setIsEditing(false)} aria-label="Close"></button>
              </div>
              <form onSubmit={handleEditSubmit}>
                <div className="modal-body profile-modal-body">
                  {editError && (
                    <div className="alert alert-danger border-0 p-3 small mb-3 rounded-3">
                      {editError}
                    </div>
                  )}

                  <div className="mb-3">
                    <label htmlFor="edit-name" className="form-label profile-form-label">Full Name</label>
                    <input
                      type="text"
                      className="form-control profile-form-control"
                      id="edit-name"
                      placeholder="Enter your full name"
                      value={editForm.name}
                      onChange={(e) => setEditForm(prev => ({ ...prev, name: e.target.value }))}
                      maxLength={100}
                    />
                  </div>

                  <div className="mb-3">
                    <label htmlFor="edit-phone" className="form-label profile-form-label">Phone Number</label>
                    <input
                      type="text"
                      className="form-control profile-form-control"
                      id="edit-phone"
                      placeholder="Enter phone number"
                      value={editForm.phone}
                      onChange={(e) => setEditForm(prev => ({ ...prev, phone: e.target.value }))}
                      maxLength={20}
                    />
                  </div>

                  <div className="mb-3">
                    <label className="form-label profile-form-label d-block mb-1">Username</label>
                    <input type="text" className="form-control profile-form-control disabled-input" value={profile?.email || ''} readOnly disabled />
                    <span className="form-text text-muted" style={{ fontSize: '0.75rem' }}>Username cannot be changed.</span>
                  </div>

                  <div className="mb-3">
                    <label className="form-label profile-form-label d-block mb-1">Organization</label>
                    <input type="text" className="form-control profile-form-control disabled-input" value={profile?.org?.name || 'No Associated ORG'} readOnly disabled />
                  </div>

                  <div className="mb-2">
                    <label className="form-label profile-form-label d-block mb-1">System Role</label>
                    <input type="text" className="form-control profile-form-control disabled-input" value={profile?.role || ''} readOnly disabled />
                  </div>
                </div>
                <div className="modal-footer profile-modal-footer">
                  <button type="button" className="btn profile-btn-cancel" onClick={() => setIsEditing(false)} disabled={saveLoading}>
                    Cancel
                  </button>
                  <button type="submit" className="btn profile-btn-save" disabled={saveLoading}>
                    {saveLoading ? (
                      <>
                        <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                        Saving...
                      </>
                    ) : (
                      'Save Changes'
                    )}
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

export default ProfilePage;
