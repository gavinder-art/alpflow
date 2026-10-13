import React, { useState, useEffect } from 'react';
import axios from 'axios';
import Pagination from '../components/Pagination';

function DeveloperPage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCampaignId, setCopiedCampaignId] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/developer/profile');
      if (res.data && res.data.success) {
        setProfile(res.data.data);
      } else {
        setError('Failed to load profile.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Error connecting to developer API.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerateKey = async () => {
    if (!window.confirm('Are you sure you want to regenerate your API key? This will instantly invalidate your current key, and any existing API M2M integrations using it will fail.')) {
      return;
    }
    setRegenerating(true);
    try {
      const res = await axios.post('/api/developer/api-key/regenerate');
      if (res.data && res.data.success) {
        setProfile(prev => ({
          ...prev,
          proxy_api_key: res.data.data.proxy_api_key
        }));
        alert('API key regenerated successfully.');
      } else {
        alert(res.data?.message || 'Failed to regenerate API key.');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error regenerating API key.');
    } finally {
      setRegenerating(false);
    }
  };

  const copyToClipboard = (text, type, campaignId = null) => {
    navigator.clipboard.writeText(text);
    if (type === 'api_key') {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } else if (type === 'campaign_id') {
      setCopiedCampaignId(campaignId);
      setTimeout(() => setCopiedCampaignId(null), 2000);
    } else if (type === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ minHeight: '300px' }}>
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert alert-danger m-3" role="alert">
        {error}
      </div>
    );
  }

  const apiBaseUrl = `${window.location.origin}/api/developer/v1/initiate`;
  const curlExample = `curl -X POST "${apiBaseUrl}" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${profile?.proxy_api_key || 'YOUR_API_KEY'}" \\
  -d '{
    "campaign_id": "${profile?.campaigns?.[0]?.id || 'YOUR_CAMPAIGN_ID'}",
    "mobile_number": "9999999988",
    "customer_name": "Deepak Gaur",
    "vehicle_number": "MH12AB1234",
    "service_due_date": "2026-08-15"
  }'`;

  return (
    <div className="container-fluid py-4" style={{ color: '#161616' }}>
      <div className="row g-4">
        {/* API Credentials */}
        <div className="col-12 col-lg-6">
          <div className="card border-0 shadow-sm p-4 h-100" style={{ borderRadius: '12px' }}>
            <h5 className="mb-3 d-flex align-items-center fw-semibold">
              <svg width="20" height="20" className="me-2 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
              </svg>
              API Credentials
            </h5>
            <p className="text-muted small">Use this API key in the <code>X-API-Key</code> request header to authenticate M2M initiate call requests.</p>

            <div className="mb-4">
              <label className="form-label text-muted small fw-medium">API Base URL</label>
              <div>{apiBaseUrl}</div>
            </div>

            <div>
              <label className="form-label text-muted small fw-medium">Developer API Key</label>
              <div className="d-flex align-items-center gap-2">
                <span className="font-monospace">
                  {profile?.proxy_api_key || 'No API key provisioned. Contact administrator.'}
                </span>
                <button
                  className="btn btn-outline-danger border-0"
                  onClick={handleRegenerateKey}
                  disabled={regenerating}
                >
                  {regenerating ? 'Regenerating...' : 'Regenerate'}
                </button>
                <button
                  className="btn btn-outline-primary border-0"
                  onClick={() => copyToClipboard(profile?.proxy_api_key, 'api_key')}
                  disabled={!profile?.proxy_api_key}
                >
                  {copiedKey ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Active Campaign IDs */}
        <div className="col-12 col-lg-6">
          <div className="card border-0 shadow-sm p-4 h-100 d-flex flex-column justify-content-between" style={{ borderRadius: '12px' }}>
            <div>
              <h5 className="mb-3 d-flex align-items-center fw-semibold">
                <svg width="20" height="20" className="me-2 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M22 12h-4l-3 9L9 3l-3 9H2"></path>
                </svg>
                Active Campaign IDs
              </h5>
              <p className="text-muted small">Select a campaign ID below to initiate calls specifically routed through that campaign's assigned AI Agent.</p>

              <div className="table-responsive small">
                <table className="table table-hover align-middle">
                  <thead>
                    <tr className="text-muted">
                      <th>Name</th>
                      <th>Agent</th>
                      <th>Campaign ID</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const allCampaigns = profile?.campaigns || [];
                      const paginatedCampaigns = allCampaigns.slice(
                        (currentPage - 1) * itemsPerPage,
                        currentPage * itemsPerPage
                      );

                      if (allCampaigns.length === 0) {
                        return (
                          <tr>
                            <td colSpan="3" className="text-center text-muted py-3">No active campaigns. Please create a campaign first.</td>
                          </tr>
                        );
                      }

                      return paginatedCampaigns.map((camp) => (
                        <tr key={camp.id}>
                          <td className="fw-medium">{camp.name}</td>
                          <td className="text-muted">{camp.agent_name}</td>
                          <td>
                            <div className="d-flex align-items-center gap-1 font-monospace text-muted">
                              <span className="text-truncate" style={{ maxWidth: '120px' }} title={camp.id}>{camp.id}</span>
                              <button
                                className="btn btn-sm btn-link p-0 text-primary"
                                onClick={() => copyToClipboard(camp.id, 'campaign_id', camp.id)}
                              >
                                {copiedCampaignId === camp.id ? 'Copied' : 'Copy'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>

            {profile?.campaigns && profile.campaigns.length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalPages={Math.ceil(profile.campaigns.length / itemsPerPage) || 1}
                totalItems={profile.campaigns.length}
                itemsPerPage={itemsPerPage}
                onPageChange={(page) => setCurrentPage(page)}
                onItemsPerPageChange={(limit) => {
                  setItemsPerPage(limit);
                  setCurrentPage(1);
                }}
                itemName="campaigns"
              />
            )}
          </div>
        </div>

        {/* Quick Integration Guide (Full Width) */}
        <div className="col-12">
          <div className="card border-0 shadow-sm p-4" style={{ borderRadius: '12px' }}>
            <h5 className="mb-3 d-flex align-items-center fw-semibold">
              <svg width="20" height="20" className="me-2 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10 9 9 9 8 9"></polyline>
              </svg>
              Quick Integration Guide
            </h5>

            <div className="mb-3 d-flex justify-content-between align-items-center">
              <span className="text-muted small fw-medium">HTTP POST Request Example</span>
              <button className="btn btn-sm btn-outline-secondary" onClick={() => copyToClipboard(curlExample, 'code')}>
                {copiedCode ? 'Copied Code Example!' : 'Copy cURL'}
              </button>
            </div>

            <pre className="bg-dark text-white p-3 font-monospace small rounded-3 overflow-auto mb-0" style={{ maxHeight: '350px' }}>
              <code>{curlExample}</code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

export default DeveloperPage;