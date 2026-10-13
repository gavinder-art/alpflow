import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Alert, Modal } from 'react-bootstrap';
import { CAMPAIGN_STATUS } from '../config/constants';
import CampaignAnalytics from '../components/CampaignAnalytics';
import CampaignContacts from '../components/CampaignContacts';
import WorkflowResultsTab from '../components/WorkflowResultsTab';

function CampaignDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [campaignDetails, setCampaignDetails] = useState(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(true);
  const [error, setError] = useState(null);

  const [activeTab, setActiveTab] = useState('analytics'); // Default selected tab
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [createSuccess, setCreateSuccess] = useState(null);
  const [goalFilter, setGoalFilter] = useState(null);

  const fetchCampaignMetadata = async () => {
    setIsLoadingDetails(true);
    setError(null);
    try {
      const res = await axios.get(`/api/campaign/${id}`);
      const details = res.data.campaign || null;
      setCampaignDetails(details);
      if (details?.workflow_enabled) {
        setActiveTab('workflow-results');
      }
    } catch (err) {
      console.error('Failed to fetch campaign metadata:', err);
      setError(err.response?.data?.message || 'Failed to load campaign metadata.');
    } finally {
      setIsLoadingDetails(false);
    }
  };

  useEffect(() => {
    fetchCampaignMetadata();
  }, [id]);

  const [showStopModal, setShowStopModal] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const handleUpdateStatus = async (newStatus) => {
    if (!campaignDetails || statusUpdating) return;
    setStatusUpdating(true);

    try {
      const res = await axios.patch(`/api/campaign/${campaignDetails.id}/status`, {
        status: newStatus
      });

      setCampaignDetails(prev => ({
        ...prev,
        status: res.data.status || newStatus
      }));
    } catch (err) {
      console.error('Failed to update campaign status:', err);
      alert(err.response?.data?.message || err.response?.data?.error || 'Failed to update campaign status.');
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleConfirmStop = async () => {
    setShowStopModal(false);
    await handleUpdateStatus(CAMPAIGN_STATUS.STOPPED);
  };

  const formatStartedDate = (dateVal) => {
    if (!dateVal) return 'N/A';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return 'N/A';
    const dateStr = d.toLocaleDateString('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    const timeStr = d.toLocaleTimeString('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
    return `${dateStr}, ${timeStr}`;
  };

  const handleBackToList = () => {
    navigate('/campaign');
  };

  return (
    <div className="campaign-page-container">
      <header className="campaign-header d-flex justify-content-between align-items-center mb-3 pb-2">
        <div className="d-flex align-items-center gap-3">
          {/* Back Button */}
          <button
            className="glass-btn-secondary d-flex align-items-center justify-content-center p-2"
            onClick={handleBackToList}
            title="Back to Campaigns Console"
            style={{ width: '38px', height: '38px', borderRadius: '12px' }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
          </button>
          <div>
            <h1 className="h3 mb-1 animate-glow" style={{ fontWeight: 800 }}>Campaign Insights</h1>
            <p className="text-secondary small mb-0">HOME / CAMPAIGNS / {campaignDetails?.name?.toUpperCase() || 'LOADING...'}</p>
          </div>
        </div>

        {!isLoadingDetails && campaignDetails && (
          <div className="d-flex align-items-center gap-3">
            <span className="text-secondary small" style={{ fontSize: '0.8rem', color: '#6b7280', fontWeight: 500 }}>
              Started on: {formatStartedDate(campaignDetails.created_date || campaignDetails.created_at || campaignDetails.createdAt)}
            </span>
            {/* Action buttons based on campaign status: Stopped and Completed cannot be modified */}
            {campaignDetails.status !== CAMPAIGN_STATUS.COMPLETED && campaignDetails.status !== CAMPAIGN_STATUS.STOPPED && (
              <div className="d-flex align-items-center gap-2">
                {/* Pause Button (When Running) */}
                {campaignDetails.status === CAMPAIGN_STATUS.RUNNING && (
                  <button
                    className="glass-btn-secondary py-2 px-3 d-flex align-items-center gap-2"
                    onClick={() => handleUpdateStatus(CAMPAIGN_STATUS.PAUSED)}
                    disabled={statusUpdating}
                    style={{
                      fontSize: '0.85rem',
                      borderRadius: '12px',
                      color: '#e28743',
                      border: '1px solid rgba(226, 135, 67, 0.3)',
                      background: 'rgba(226, 135, 67, 0.05)',
                      fontWeight: 600
                    }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="6" y="4" width="4" height="16"></rect>
                      <rect x="14" y="4" width="4" height="16"></rect>
                    </svg>
                    <span>Pause Campaign</span>
                  </button>
                )}

                {/* Resume Button (Only When Paused - Stopped cannot be resumed) */}
                {campaignDetails.status === CAMPAIGN_STATUS.PAUSED && (
                  <button
                    className="glass-btn-secondary py-2 px-3 d-flex align-items-center gap-2"
                    onClick={() => handleUpdateStatus(CAMPAIGN_STATUS.RUNNING)}
                    disabled={statusUpdating}
                    style={{
                      fontSize: '0.85rem',
                      borderRadius: '12px',
                      color: '#10b981',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                      background: 'rgba(16, 185, 129, 0.05)',
                      fontWeight: 600
                    }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="5 3 19 12 5 21 5 3"></polygon>
                    </svg>
                    <span>Resume Campaign</span>
                  </button>
                )}

                {/* Stop Button (When Running or Paused) */}
                {(campaignDetails.status === CAMPAIGN_STATUS.RUNNING || campaignDetails.status === CAMPAIGN_STATUS.PAUSED) && (
                  <button
                    className="glass-btn-secondary py-2 px-3 d-flex align-items-center gap-2"
                    onClick={() => setShowStopModal(true)}
                    disabled={statusUpdating}
                    style={{
                      fontSize: '0.85rem',
                      borderRadius: '12px',
                      color: '#ef4444',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      background: 'rgba(239, 68, 68, 0.05)',
                      fontWeight: 600
                    }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="5" y="5" width="14" height="14" rx="2" ry="2"></rect>
                    </svg>
                    <span>Stop Campaign</span>
                  </button>
                )}
              </div>
            )}

            {/* Upload Contacts Action Button in Header */}
            {campaignDetails.status !== CAMPAIGN_STATUS.PAUSED && campaignDetails.status !== CAMPAIGN_STATUS.STOPPED && campaignDetails.status !== CAMPAIGN_STATUS.COMPLETED && (
              <button
                className="glass-btn-primary py-2 px-3.5 d-flex align-items-center gap-2"
                onClick={() => {
                  setActiveTab('contacts');
                  setShowUploadModal(true);
                }}
                style={{ fontSize: '0.85rem', borderRadius: '12px' }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="17 8 12 3 7 8"></polyline>
                  <line x1="12" y1="3" x2="12" y2="15"></line>
                </svg>
                <span>Upload Contacts</span>
              </button>
            )}
          </div>
        )}
      </header>

      {createSuccess && (
        <Alert variant="success" className="mb-4 d-flex align-items-center gap-2" style={{ borderRadius: '12px' }} onClose={() => setCreateSuccess(null)} dismissible>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
            <polyline points="22 4 12 14.01 9 11.01"></polyline>
          </svg>
          <span>{createSuccess}</span>
        </Alert>
      )}

      {error && (
        <Alert variant="danger" className="mb-4 d-flex align-items-center gap-2" style={{ borderRadius: '12px' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <span>{error}</span>
        </Alert>
      )}

      {isLoadingDetails ? (
        <>
          {/* Campaign Header Stats Grid Skeleton */}
          <div className="row g-3 mb-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="col-md-3 col-6">
                <div className="py-2 px-3 border rounded-3 text-center bg-light skeleton-card">
                  <span className="skeleton-line mb-2" style={{ width: '40%', height: '12px' }}></span>
                  <strong className="skeleton-line" style={{ width: '70%', height: '22px' }}></strong>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : campaignDetails ? (
        <>
          {/* Campaign Header Stats Grid */}
          <div className="row g-3 mb-3">
            <div className="col-md-3 col-6">
              <div className="py-2 px-3 border rounded-3 text-center bg-light glass-panel">
                <span className="text-secondary small font-weight-bold d-block mb-1">CAMPAIGN NAME</span>
                <strong className="text-dark h5" style={{ fontWeight: 800 }}>
                  {campaignDetails.name}
                  {campaignDetails.is_api && (
                    <span
                      className="badge ms-2"
                      style={{
                        borderRadius: '10px',
                        fontSize: '0.6rem',
                        fontWeight: 800,
                        background: 'rgba(99, 102, 241, 0.08)',
                        color: '#6366f1',
                        letterSpacing: '0.05em',
                        verticalAlign: 'middle'
                      }}
                    >
                      API
                    </span>
                  )}
                  {campaignDetails.workflow_enabled && (
                    <span
                      className="badge ms-2 bg-success-subtle text-success border border-success-subtle"
                      style={{
                        borderRadius: '10px',
                        fontSize: '0.6rem',
                        fontWeight: 800,
                        letterSpacing: '0.05em',
                        verticalAlign: 'middle'
                      }}
                    >
                      WORKFLOW
                    </span>
                  )}
                </strong>
              </div>
            </div>
            <div className="col-md-3 col-6">
              <div className="py-2 px-3 border rounded-3 text-center bg-light glass-panel">
                <span className="text-secondary small font-weight-bold d-block mb-1">
                  {campaignDetails.workflow_enabled ? 'WORKFLOW TEMPLATE' : 'ASSIGNED AGENT'}
                </span>
                <strong className="text-dark h5" style={{ fontWeight: 800 }}>
                  {campaignDetails.workflow_enabled
                    ? (campaignDetails.workflow?.name || 'Active Workflow')
                    : (campaignDetails.agent ? `${campaignDetails.agent.agent_name}` : 'Unassigned')}
                </strong>
              </div>
            </div>
            <div className="col-md-3 col-6">
              <div className="py-2 px-3 border rounded-3 text-center bg-light glass-panel">
                <span className="text-secondary small font-weight-bold d-block mb-1">TOTAL CONTACTS</span>
                <strong className="text-primary h5" style={{ fontWeight: 800 }}>{campaignDetails.total_contacts || 0}</strong>
              </div>
            </div>
            <div className="col-md-3 col-6">
              <div className="py-2 px-3 border rounded-3 text-center bg-light glass-panel">
                <span className="text-secondary small font-weight-bold d-block mb-1">STATUS</span>
                <strong
                  className="h5"
                  style={{
                    fontWeight: 800,
                    color:
                      campaignDetails.status.toLowerCase() === CAMPAIGN_STATUS.COMPLETED.toLowerCase() ? '#3b82f6' :
                        campaignDetails.status.toLowerCase() === CAMPAIGN_STATUS.RUNNING.toLowerCase() ? '#10b981' :
                          campaignDetails.status.toLowerCase() === CAMPAIGN_STATUS.STOPPED?.toLowerCase() ? '#ef4444' :
                            '#f59e0b'
                  }}
                >
                  {campaignDetails.status}
                </strong>
              </div>
            </div>
          </div>

          {/* Tab Switcher */}
          <div className="campaign-tabs-container mb-4">
            {campaignDetails.workflow_enabled ? (
              <button
                className={`campaign-tab-btn ${activeTab === 'workflow-results' ? 'active' : ''}`}
                onClick={() => {
                  setGoalFilter(null);
                  setActiveTab('workflow-results');
                }}
              >
                <svg className="tab-icon me-2" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="18" cy="18" r="3"></circle>
                  <circle cx="6" cy="6" r="3"></circle>
                  <path d="M6 9v12"></path>
                  <path d="M18 9v3a3 3 0 0 1-3 3H9"></path>
                </svg>
                <span>Workflow Results</span>
              </button>
            ) : (
              <button
                className={`campaign-tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
                onClick={() => {
                  setGoalFilter(null);
                  setActiveTab('analytics');
                }}
              >
                <svg className="tab-icon me-2" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="20" x2="18" y2="10"></line>
                  <line x1="12" y1="20" x2="12" y2="4"></line>
                  <line x1="6" y1="20" x2="6" y2="14"></line>
                </svg>
                <span>Analytics</span>
              </button>
            )}
            <button
              className={`campaign-tab-btn ${activeTab === 'contacts' ? 'active' : ''}`}
              onClick={() => {
                setGoalFilter(null);
                setActiveTab('contacts');
              }}
            >
              <svg className="tab-icon me-2" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              <span>Contacts</span>
            </button>
          </div>

          {/* Workspace Content */}
          {activeTab === 'workflow-results' && campaignDetails.workflow_enabled ? (
            <WorkflowResultsTab
              campaignId={id}
              onGoalClick={(goalInfo) => {
                setGoalFilter(goalInfo || { active: true });
                setActiveTab('contacts');
              }}
            />
          ) : activeTab === 'analytics' && !campaignDetails.workflow_enabled ? (
            <CampaignAnalytics
              campaignId={id}
              campaignName={campaignDetails.name}
              onGoalClick={(goalInfo) => {
                setGoalFilter(goalInfo || { active: true });
                setActiveTab('contacts');
              }}
            />
          ) : (
            <CampaignContacts
              campaignId={id}
              campaignName={campaignDetails.name}
              campaignStatus={campaignDetails.status}
              showUploadModal={showUploadModal}
              setShowUploadModal={setShowUploadModal}
              initialGoalFilter={goalFilter}
              onClearGoalFilter={() => setGoalFilter(null)}
              onUploadSuccess={(successMsg) => {
                setCreateSuccess(successMsg);
                fetchCampaignMetadata();
              }}
            />
          )}
        </>
      ) : null}
      {/* Stop Campaign Confirmation Modal */}
      <Modal show={showStopModal} onHide={() => setShowStopModal(false)} centered>
        <Modal.Header closeButton style={{ borderBottom: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <Modal.Title style={{ fontWeight: 800, fontSize: '1.2rem', color: '#ef4444' }}>Stop Campaign</Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4">
          <p className="text-secondary mb-2" style={{ fontSize: '0.9rem' }}>
            Are you sure you want to stop campaign <strong>"{campaignDetails?.name}"</strong>?
          </p>
          <p className="small text-muted mb-0">
            Stopping the campaign will immediately halt ongoing call dispatching and pending retry queues. <strong>Note: A stopped campaign cannot be resumed.</strong>
          </p>
        </Modal.Body>
        <Modal.Footer style={{ borderTop: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <button className="glass-btn-secondary py-2 px-3.5" onClick={() => setShowStopModal(false)}>
            Cancel
          </button>
          <button
            className="btn btn-danger py-2 px-3.5"
            onClick={handleConfirmStop}
            style={{ borderRadius: '10px', fontWeight: 600 }}
          >
            Yes, Stop Campaign
          </button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}

export default CampaignDetail;
