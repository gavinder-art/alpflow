import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import axios from 'axios';
import { 
  ArrowLeft, 
  Bot, 
  Mic, 
  PhoneCall, 
  Sliders, 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Plus, 
  Trash2, 
  Save, 
  Sparkles, 
  Phone, 
  Volume2, 
  Globe, 
  Layers,
  Target 
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const VOICE_OPTIONS = [
  { id: 'meera', name: 'Meera', description: 'Female Hindi · Natural & Warm', gender: 'Female' },
  { id: 'mishka', name: 'Mishka', description: 'Female Hindi · Conversational & Responsive', gender: 'Female' },
  { id: 'aarti', name: 'Aarti', description: 'Female Hindi · Formal & Professional', gender: 'Female' },
  { id: 'rohan', name: 'Rohan', description: 'Male Hindi · Energetic & Confident', gender: 'Male' },
  { id: 'aravind', name: 'Aravind', description: 'Male Hindi · Executive & Reassuring', gender: 'Male' }
];

const LANGUAGE_OPTIONS = [
  { id: 'Hindi', label: 'Hindi (Devanagari)', flag: '🇮🇳' },
  { id: 'Bengali', label: 'Bengali', flag: '🇮🇳' },
  { id: 'English', label: 'English', flag: '🇬🇧' },
  { id: 'Hinglish', label: 'Hinglish', flag: '🇮🇳' },
  { id: 'Marathi', label: 'Marathi', flag: '🇮🇳' },
  { id: 'Gujarati', label: 'Gujarati', flag: '🇮🇳' },
  { id: 'Tamil', label: 'Tamil', flag: '🇮🇳' },
  { id: 'Telugu', label: 'Telugu', flag: '🇮🇳' },
  { id: 'Kannada', label: 'Kannada', flag: '🇮🇳' },
  { id: 'Punjabi', label: 'Punjabi', flag: '🇮🇳' }
];

const DEFAULT_PARAMETERS = [
  { label: 'Customer Name', key: 'customer_name', required: true, db_field: 'name' },
  { label: 'Mobile Number', key: 'mobile_number', required: true, db_field: 'number' }
];

export default function AgentFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user: currentUser } = useAuth();
  const isEditMode = Boolean(id);

  // Active navigation tab
  const [activeTab, setActiveTab] = useState('settings'); // 'settings' | 'prompt' | 'parameters' | 'deliverables'

  // Loading states
  const [loading, setLoading] = useState(isEditMode);
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState([]);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');

  // Toast feedback
  const [toast, setToast] = useState({ message: '', type: '' });
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast({ message: '', type: '' }), 5000);
  };

  // Form State
  const [agentForm, setAgentForm] = useState({
    id: '',
    agent_name: '',
    description: '',
    parameters: DEFAULT_PARAMETERS.map(p => ({ ...p })),
    goal_key: '',
    goal_value: '',
    user_id: '',
    system_instruction: '',
    first_message: '',
    language: 'Hindi',
    voice: 'meera',
    calling_method: 'traditional',
    deliverables: [],
    webhook_url: ''
  });

  // Test Call state
  const [testCallModalOpen, setTestCallModalOpen] = useState(false);
  const [testCallForm, setTestCallForm] = useState({ mobile_number: '', customer_name: 'Test Customer' });
  const [testCalling, setTestCalling] = useState(false);
  const testCallInFlight = useRef(false);

  // Fetch Users for Mapped Dealership User
  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const res = await axios.get('/api/users');
        setUsers(Array.isArray(res.data) ? res.data : (res.data?.data || []));
      } catch (err) {
        console.error('Failed to load users:', err);
      }
    };
    fetchUsers();
  }, []);

  // Fetch Agent data if editing or duplicating
  useEffect(() => {
    if (isEditMode) {
      const fetchAgent = async () => {
        setLoading(true);
        try {
          const res = await axios.get(`/api/agent/${id}`);
          const agent = res.data?.data || res.data;
          if (!agent) {
            showToast('Agent not found.', 'danger');
            navigate('/admin/agents');
            return;
          }

          let parsedParams = DEFAULT_PARAMETERS.map(p => ({ ...p }));
          if (agent.parameters) {
            if (Array.isArray(agent.parameters) && agent.parameters.length > 0) {
              parsedParams = agent.parameters.map(p => ({ ...p }));
            } else if (typeof agent.parameters === 'string') {
              try {
                const parsed = JSON.parse(agent.parameters);
                if (Array.isArray(parsed) && parsed.length > 0) {
                  parsedParams = parsed.map(p => ({ ...p }));
                }
              } catch (e) {}
            }
          }

          setAgentForm({
            id: agent.id || '',
            agent_name: agent.agent_name || '',
            description: agent.description || '',
            parameters: parsedParams,
            goal_key: agent.goal_key || '',
            goal_value: agent.goal_value || '',
            user_id: agent.user_id || '',
            system_instruction: agent.system_instruction || '',
            first_message: agent.first_message || '',
            language: agent.language || 'Hindi',
            voice: agent.voice || 'meera',
            calling_method: agent.calling_method || 'traditional',
            deliverables: Array.isArray(agent.deliverables) ? agent.deliverables : [],
            webhook_url: agent.webhook_url || ''
          });
        } catch (err) {
          console.error('Failed to load agent:', err);
          showToast('Failed to load agent details.', 'danger');
          navigate('/admin/agents');
        } finally {
          setLoading(false);
        }
      };
      fetchAgent();
    } else if (location.state?.duplicateFrom) {
      const agent = location.state.duplicateFrom;
      let parsedParams = DEFAULT_PARAMETERS.map(p => ({ ...p }));
      if (agent.parameters) {
        if (Array.isArray(agent.parameters) && agent.parameters.length > 0) {
          parsedParams = agent.parameters.map(p => ({ ...p }));
        } else if (typeof agent.parameters === 'string') {
          try {
            const parsed = JSON.parse(agent.parameters);
            if (Array.isArray(parsed) && parsed.length > 0) {
              parsedParams = parsed.map(p => ({ ...p }));
            }
          } catch (e) {}
        }
      }

      setAgentForm({
        id: '',
        agent_name: `${agent.agent_name} (Copy)`,
        description: agent.description || '',
        parameters: parsedParams,
        goal_key: agent.goal_key || '',
        goal_value: agent.goal_value || '',
        user_id: '',
        system_instruction: agent.system_instruction || '',
        first_message: agent.first_message || '',
        language: agent.language || 'Hindi',
        voice: agent.voice || 'meera',
        calling_method: agent.calling_method || 'traditional',
        deliverables: Array.isArray(agent.deliverables) ? agent.deliverables : []
      });
    }
  }, [id, isEditMode, location.state, navigate]);

  // Dynamic parameters for testing
  const agentTestParameters = useMemo(() => {
    const rawParams = Array.isArray(agentForm.parameters) ? agentForm.parameters : [];
    return rawParams.filter(p => {
      if (!p || typeof p !== 'object') return false;
      const key = (p.key || '').trim().toLowerCase();
      const dbField = (p.db_field || '').trim().toLowerCase();
      return dbField !== 'name' && dbField !== 'number' && key !== 'customer_name' && key !== 'mobile_number';
    });
  }, [agentForm.parameters]);

  const getInitialTestValue = (param) => {
    const key = (param.key || '').trim().toLowerCase();
    const label = (param.label || '').trim().toLowerCase();
    if (key.includes('vehicle_number') || key.includes('car_number') || key.includes('reg') || label.includes('vehicle number')) return 'RJ14AB7777';
    if (key.includes('date') || label.includes('date')) return '2026-10-25';
    if (key.includes('city') || label.includes('city')) return 'Kolkata';
    if (key.includes('company') || key.includes('dealership') || label.includes('dealership')) return 'Lexus Motors';
    if (key.includes('model') || label.includes('model')) return 'Nexon EV';
    return `Test ${param.label || param.key}`;
  };

  const openTestCallModal = () => {
    const initialForm = {
      mobile_number: '',
      customer_name: 'Test Customer'
    };
    agentTestParameters.forEach(param => {
      if (param.key) {
        initialForm[param.key] = getInitialTestValue(param);
      }
    });
    setTestCallForm(initialForm);
    setTestCallModalOpen(true);
  };

  const submitTestCall = async (e) => {
    e.preventDefault();
    if (!id || testCallInFlight.current) return;

    const mobileNumber = testCallForm.mobile_number.replace(/[\s-()]/g, '');
    if (!/^\+?[1-9]\d{7,14}$/.test(mobileNumber)) {
      showToast('Enter a valid mobile number with country code (e.g. +919876543210).', 'danger');
      return;
    }

    testCallInFlight.current = true;
    setTestCalling(true);

    try {
      const csrfToken = document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '';
      await axios.post(`/api/agent/${id}/test-call`, testCallForm, {
        headers: { 'X-CSRF-Token': csrfToken }
      });
      showToast('Test call queued successfully! Check Call History for status.');
      setTestCallModalOpen(false);
    } catch (err) {
      showToast(err.response?.data?.message || err.response?.data?.error || 'Failed to dispatch test call.', 'danger');
    } finally {
      setTestCalling(false);
      testCallInFlight.current = false;
    }
  };

  // Parameters Table Handlers
  const handleAddParameter = () => {
    setAgentForm(prev => ({
      ...prev,
      parameters: [
        ...prev.parameters,
        { label: '', key: '', required: false, db_field: '' }
      ]
    }));
  };

  const handleRemoveParameter = (index) => {
    setAgentForm(prev => ({
      ...prev,
      parameters: prev.parameters.filter((_, idx) => idx !== index)
    }));
  };

  const handleUpdateParameter = (index, field, value) => {
    setAgentForm(prev => ({
      ...prev,
      parameters: prev.parameters.map((p, idx) => {
        if (idx === index) {
          return { ...p, [field]: value };
        }
        return p;
      })
    }));
  };

  // Deliverables Handlers
  const handleAddDeliverable = () => {
    if (Array.isArray(agentForm.deliverables) && agentForm.deliverables.length >= 20) {
      showToast('Maximum 20 deliverables allowed per agent by Vistara AI.', 'danger');
      return;
    }
    const currentList = Array.isArray(agentForm.deliverables) ? agentForm.deliverables : [];
    const isFirst = currentList.length === 0;
    const newDeliverable = {
      id: Date.now(),
      question: '',
      type: 'fixed',
      options: 'Yes, No, Not Sure',
      description: '',
      isGoal: isFirst,
      goalValue: isFirst ? 'Yes' : ''
    };
    setAgentForm(prev => ({
      ...prev,
      deliverables: [...(prev.deliverables || []), newDeliverable]
    }));
  };

  const handleRemoveDeliverable = (index) => {
    setAgentForm(prev => {
      const currentList = Array.isArray(prev.deliverables) ? prev.deliverables : [];
      const updated = currentList.filter((_, idx) => idx !== index);
      const goalItem = updated.find(d => d.isGoal);
      return {
        ...prev,
        deliverables: updated,
        goal_key: goalItem ? goalItem.question : '',
        goal_value: goalItem ? goalItem.goalValue : ''
      };
    });
  };

  const handleUpdateDeliverable = (index, field, value) => {
    setAgentForm(prev => {
      const currentList = Array.isArray(prev.deliverables) ? prev.deliverables : [];
      const updated = currentList.map((item, idx) => {
        if (idx === index) {
          const newItem = { ...item, [field]: value };
          if (field === 'type') {
            if (value === 'short') {
              newItem.options = '';
            } else if (value === 'fixed' && !newItem.options) {
              newItem.options = 'Yes, No, Not Sure';
            }
          }
          if (field === 'isGoal' && value === false) {
            newItem.goalValue = '';
          } else if (field === 'isGoal' && value === true && !newItem.goalValue) {
            newItem.goalValue = newItem.options ? newItem.options.split(',')[0].trim() : 'Yes';
          }
          return newItem;
        }
        if (field === 'isGoal' && value === true) {
          return { ...item, isGoal: false, goalValue: '' };
        }
        return item;
      });

      const goalItem = updated.find(d => d.isGoal);
      return {
        ...prev,
        deliverables: updated,
        goal_key: goalItem ? goalItem.question : prev.goal_key,
        goal_value: goalItem ? goalItem.goalValue : prev.goal_value
      };
    });
  };

  // Submit & Save Agent
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!agentForm.agent_name.trim()) {
      showToast('Agent display name is required.', 'danger');
      setActiveTab('settings');
      return;
    }

    // Validate parameter keys
    if (Array.isArray(agentForm.parameters)) {
      const keys = agentForm.parameters.map(p => (p.key || '').trim().toLowerCase());
      const hasEmptyKey = agentForm.parameters.some(p => !(p.key || '').trim());
      if (hasEmptyKey) {
        showToast('All parameter keys must be filled out.', 'danger');
        setActiveTab('parameters');
        return;
      }
      const uniqueKeys = new Set(keys);
      if (uniqueKeys.size !== keys.length) {
        showToast('Parameter keys must be unique. Duplicate keys are not allowed.', 'danger');
        setActiveTab('parameters');
        return;
      }
      const hasEmptyLabel = agentForm.parameters.some(p => !(p.label || '').trim());
      if (hasEmptyLabel) {
        showToast('All parameter labels must be filled out.', 'danger');
        setActiveTab('parameters');
        return;
      }
      if (agentForm.goal_key) {
        const goalKeyTrimmed = agentForm.goal_key.trim();
        const goalKeyRegex = /^[a-zA-Z0-9_\s-]+$/;
        if (!goalKeyRegex.test(goalKeyTrimmed)) {
          showToast('Goal Parameter Key contains invalid special characters.', 'danger');
          setActiveTab('parameters');
          return;
        }
      }
    }

    // Validate deliverables
    if (Array.isArray(agentForm.deliverables) && agentForm.deliverables.length > 0) {
      const hasEmptyQuestion = agentForm.deliverables.some(d => !(d.question || '').trim());
      if (hasEmptyQuestion) {
        showToast('All deliverable questions must have a valid question title.', 'danger');
        setActiveTab('deliverables');
        return;
      }
      const questions = agentForm.deliverables.map(d => (d.question || '').trim().toLowerCase());
      const uniqueQuestions = new Set(questions);
      if (uniqueQuestions.size !== questions.length) {
        showToast('Deliverable questions must be unique. Duplicate questions are not allowed.', 'danger');
        setActiveTab('deliverables');
        return;
      }
    }

    setSaving(true);
    try {
      const csrfToken = document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '';
      if (isEditMode) {
        await axios.put(`/api/agent/${id}`, agentForm, {
          headers: { 'X-CSRF-Token': csrfToken }
        });
        showToast('Voice agent updated and synchronized with provider successfully.');
      } else {
        const res = await axios.post('/api/agent', agentForm, {
          headers: { 'X-CSRF-Token': csrfToken }
        });
        showToast('Voice agent created and provisioned successfully.');
        const newAgentId = res.data?.data?.id || res.data?.id;
        if (newAgentId) {
          navigate(`/admin/agents/edit/${newAgentId}`, { replace: true });
        } else {
          navigate('/admin/agents');
        }
      }
    } catch (err) {
      console.error('Save error:', err);
      showToast(err.response?.data?.message || err.response?.data?.error || 'Failed to save agent.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100" style={{ background: '#F9FAFB' }}>
        <div className="text-center">
          <div className="spinner-border text-primary mb-3" role="status" style={{ width: '3rem', height: '3rem' }}>
            <span className="visually-hidden">Loading...</span>
          </div>
          <p className="text-secondary font-weight-bold">Loading Voice Agent Builder...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container-fluid py-4 px-xl-5" style={{ minHeight: '100vh', background: '#F9FAFB' }}>
      {/* Toast Notification */}
      {toast.message && (
        <div 
          className={`alert alert-${toast.type} alert-dismissible fade show shadow-lg position-fixed d-flex align-items-center gap-2`}
          style={{ top: '24px', right: '24px', zIndex: 9999, borderRadius: '12px', minWidth: '320px' }}
        >
          {toast.type === 'danger' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <div className="flex-grow-1" style={{ fontSize: '0.875rem', fontWeight: 600 }}>{toast.message}</div>
          <button type="button" className="btn-close" onClick={() => setToast({ message: '', type: '' })}></button>
        </div>
      )}

      {/* Breadcrumb & Navigation Bar */}
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <Link 
            to="/admin/agents" 
            className="d-inline-flex align-items-center gap-2 text-decoration-none text-secondary mb-2"
            style={{ fontSize: '0.85rem', fontWeight: 600 }}
          >
            <ArrowLeft size={16} />
            Back to Telephony Agents
          </Link>
          <div className="d-flex align-items-center gap-3 flex-wrap">
            <div 
              style={{ 
                width: '46px', 
                height: '46px', 
                borderRadius: '12px', 
                background: 'linear-gradient(135deg, #FF6B00 0%, #FF8800 100%)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                color: '#fff',
                boxShadow: '0 4px 12px rgba(255, 107, 0, 0.25)'
              }}
            >
              <Bot size={24} />
            </div>
            <div>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <h3 className="mb-0 text-dark" style={{ fontWeight: 800, fontSize: '1.45rem' }}>
                  {isEditMode ? agentForm.agent_name || 'Configure Voice Agent' : 'Create New Voice Agent'}
                </h3>
                <span 
                  className="badge" 
                  style={{ 
                    backgroundColor: 'rgba(255, 107, 0, 0.12)', 
                    color: '#FF6B00', 
                    fontSize: '0.75rem', 
                    fontWeight: 700, 
                    borderRadius: '8px', 
                    padding: '6px 10px' 
                  }}
                >
                  Vistara AI Provider
                </span>
                {(isEditMode || agentForm.id) && (
                  <span className="badge bg-success-subtle text-success border border-success-subtle" style={{ fontSize: '0.75rem', fontWeight: 600, borderRadius: '8px', padding: '6px 10px' }}>
                    Active Synced
                  </span>
                )}
              </div>
              <p className="text-secondary small mb-0 mt-1" style={{ fontSize: '0.8rem' }}>
                Automated 2-way sync: modifications in this builder immediately sync with the voice telephony provider.
              </p>
            </div>
          </div>
        </div>

        {/* Action Header Buttons */}
        <div className="d-flex align-items-center gap-2">
          {isEditMode && currentUser?.role === 'SUPERADMIN' && (
            <button
              type="button"
              className="btn btn-outline-primary d-inline-flex align-items-center gap-2"
              onClick={openTestCallModal}
              style={{ borderRadius: '10px', fontWeight: 700, fontSize: '0.85rem', padding: '9px 16px' }}
            >
              <PhoneCall size={16} />
              Test Call
            </button>
          )}

          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => navigate('/admin/agents')}
            style={{ borderRadius: '10px', fontWeight: 600, fontSize: '0.85rem', padding: '9px 18px' }}
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="glass-btn-primary d-inline-flex align-items-center gap-2"
            style={{ borderRadius: '10px', fontWeight: 700, fontSize: '0.85rem', padding: '9px 24px' }}
          >
            {saving ? (
              <>
                <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                Syncing with Provider...
              </>
            ) : (
              <>
                <Save size={16} />
                {isEditMode ? 'Save & Sync with Provider' : 'Create & Provision Agent'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Workspace Layout */}
      <div className="row g-4">
        {/* Left Column: Form & Tabs (8 cols) */}
        <div className="col-lg-8 col-xl-9">
          <div className="card border-0 shadow-sm" style={{ borderRadius: '16px', overflow: 'hidden' }}>
            {/* Tab Navigation */}
            <div className="px-4 pt-3 border-bottom bg-white d-flex gap-2 flex-wrap" style={{ borderTopLeftRadius: '16px', borderTopRightRadius: '16px' }}>
              <button
                type="button"
                className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'settings' ? 'btn-primary' : 'btn-light'}`}
                onClick={() => setActiveTab('settings')}
                style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
              >
                <Sliders size={15} />
                1. Core & Telephony
              </button>
              <button
                type="button"
                className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'prompt' ? 'btn-primary' : 'btn-light'}`}
                onClick={() => setActiveTab('prompt')}
                style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
              >
                <FileText size={15} />
                2. Voice Persona & Instructions
              </button>
              <button
                type="button"
                className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'parameters' ? 'btn-primary' : 'btn-light'}`}
                onClick={() => setActiveTab('parameters')}
                style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
              >
                <Layers size={15} />
                3. Goals & Call Parameters
              </button>
              {Array.isArray(agentForm.deliverables) && agentForm.deliverables.length > 0 && (
                <button
                  type="button"
                  className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'deliverables' ? 'btn-primary' : 'btn-light'}`}
                  onClick={() => setActiveTab('deliverables')}
                  style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
                >
                  <Sparkles size={15} />
                  4. Extraction Deliverables ({agentForm.deliverables.length})
                </button>
              )}
            </div>

            {/* Tab Contents */}
            <div className="card-body p-4 bg-white">
              {/* TAB 1: CORE & TELEPHONY */}
              {activeTab === 'settings' && (
                <div className="row g-4">
                  <div className="col-md-6">
                    <label className="form-label small text-dark" style={{ fontWeight: 700 }}>
                      Agent Display Name <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      className="form-control"
                      value={agentForm.agent_name}
                      onChange={(e) => setAgentForm({ ...agentForm, agent_name: e.target.value })}
                      placeholder="e.g. Sales Hyundai (Priya)"
                      style={{ borderRadius: '10px', fontSize: '0.9rem', padding: '10px 14px' }}
                    />
                    <span className="text-secondary small mt-1 d-block" style={{ fontSize: '0.75rem' }}>
                      Visible across your CRM campaigns, workflows and reports.
                    </span>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small text-dark" style={{ fontWeight: 700 }}>
                      Telephony Engine Provider
                    </label>
                    <div className="input-group">
                      <span className="input-group-text bg-light border-end-0" style={{ borderRadius: '10px 0 0 10px' }}>
                        <Bot size={18} className="text-primary" />
                      </span>
                      <input
                        type="text"
                        disabled
                        className="form-control bg-light border-start-0"
                        value="Vistara AI (Active Integration)"
                        style={{ borderRadius: '0 10px 10px 0', fontSize: '0.9rem', fontWeight: 600, color: '#333' }}
                      />
                    </div>
                  </div>

                  <div className="col-12">
                    <label className="form-label small text-dark" style={{ fontWeight: 700 }}>
                      Description & Business Objective
                    </label>
                    <textarea
                      className="form-control"
                      rows="2"
                      value={agentForm.description || ''}
                      onChange={(e) => setAgentForm({ ...agentForm, description: e.target.value })}
                      placeholder="e.g. Outbound retention agent for lapsed Tata Motors customers booking service appointments."
                      style={{ borderRadius: '10px', fontSize: '0.9rem', padding: '10px 14px' }}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small text-dark d-flex align-items-center gap-1.5" style={{ fontWeight: 700 }}>
                      <Volume2 size={16} className="text-primary" />
                      Voice Model
                    </label>
                    <select
                      className="form-select"
                      value={agentForm.voice || 'meera'}
                      onChange={(e) => setAgentForm({ ...agentForm, voice: e.target.value })}
                      style={{ borderRadius: '10px', fontSize: '0.9rem', padding: '10px 14px' }}
                    >
                      {VOICE_OPTIONS.map(v => (
                        <option key={v.id} value={v.id}>{v.name} ({v.description})</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small text-dark d-flex align-items-center gap-1.5" style={{ fontWeight: 700 }}>
                      <Globe size={16} className="text-primary" />
                      Primary Call Language
                    </label>
                    <select
                      className="form-select"
                      value={agentForm.language || 'Hindi'}
                      onChange={(e) => setAgentForm({ ...agentForm, language: e.target.value })}
                      style={{ borderRadius: '10px', fontSize: '0.9rem', padding: '10px 14px' }}
                    >
                      {LANGUAGE_OPTIONS.map(lang => (
                        <option key={lang.id} value={lang.id}>{lang.flag} {lang.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small text-dark d-flex align-items-center gap-1.5" style={{ fontWeight: 700 }}>
                      <Phone size={16} className="text-primary" />
                      Calling Method
                    </label>
                    <select
                      className="form-select"
                      value={agentForm.calling_method || 'traditional'}
                      onChange={(e) => setAgentForm({ ...agentForm, calling_method: e.target.value })}
                      style={{ borderRadius: '10px', fontSize: '0.9rem', padding: '10px 14px' }}
                    >
                      <option value="traditional">Traditional (Outbound PSTN Telecom)</option>
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small text-dark" style={{ fontWeight: 700 }}>
                      Vistara AI Agent ID <span className="text-muted fw-normal">({isEditMode ? 'Permanent' : 'Optional'})</span>
                    </label>
                    <input
                      type="text"
                      className="form-control font-monospace"
                      value={isEditMode ? id : (agentForm.id || '')}
                      onChange={(e) => setAgentForm({ ...agentForm, id: e.target.value })}
                      placeholder="e.g. 632bc491-d525-4f79-ba5b-e0d32dc653bb"
                      disabled={isEditMode}
                      style={{ borderRadius: '10px', fontSize: '0.85rem', padding: '10px 14px', backgroundColor: isEditMode ? '#f8f9fa' : '#fff' }}
                    />
                    <div className="text-muted small mt-1" style={{ fontSize: '0.74rem' }}>
                      {isEditMode ? 'This is the primary ID synced with Vistara AI.' : 'Leave empty to auto-provision a new agent on Vistara AI, or paste an existing agent UUID to link.'}
                    </div>
                  </div>

                  <div className="col-md-6 position-relative">
                    <label className="form-label small text-dark" style={{ fontWeight: 700 }}>
                      Mapped Dealership Account User
                    </label>
                    <div
                      className="form-select text-start d-flex justify-content-between align-items-center"
                      onClick={() => {
                        setUserDropdownOpen(!userDropdownOpen);
                        setUserSearchQuery('');
                      }}
                      style={{
                        borderRadius: '10px',
                        fontSize: '0.9rem',
                        cursor: 'pointer',
                        backgroundColor: '#fff',
                        minHeight: '44px'
                      }}
                    >
                      <span className={agentForm.user_id ? 'text-dark font-weight-bold' : 'text-muted'}>
                        {users.find(u => u.id === agentForm.user_id)?.email || 'Select User (Unassigned / General)'}
                      </span>
                      <span className="dropdown-caret" style={{ borderTop: '5px solid #6c757d', borderRight: '4px solid transparent', borderLeft: '4px solid transparent', display: 'inline-block', width: 0, height: 0 }}></span>
                    </div>

                    {userDropdownOpen && (
                      <>
                        <div
                          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999 }}
                          onClick={() => setUserDropdownOpen(false)}
                        />
                        <div
                          className="card border shadow-lg mt-1 p-2 position-absolute w-100"
                          style={{
                            zIndex: 1000,
                            borderRadius: '12px',
                            maxHeight: '260px',
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column',
                            backgroundColor: '#fff'
                          }}
                        >
                          <div className="mb-2">
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              placeholder="Search user email..."
                              value={userSearchQuery}
                              onChange={(e) => setUserSearchQuery(e.target.value)}
                              autoFocus
                              style={{ borderRadius: '8px', fontSize: '0.85rem' }}
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>
                          <div style={{ overflowY: 'auto', flex: 1, maxHeight: '190px' }}>
                            <div
                              className="dropdown-item py-2 px-3 text-muted"
                              onClick={() => {
                                setAgentForm({ ...agentForm, user_id: '' });
                                setUserDropdownOpen(false);
                              }}
                              style={{ cursor: 'pointer', fontSize: '0.85rem', borderBottom: '1px solid rgba(0, 0, 0, 0.05)' }}
                            >
                              Select User (Unassigned / General)
                            </div>
                            {users
                              .filter(u => (u.email || '').toLowerCase().includes(userSearchQuery.toLowerCase()))
                              .map(u => (
                                <div
                                  key={u.id}
                                  className={`dropdown-item py-2 px-3 ${u.id === agentForm.user_id ? 'bg-primary text-white' : 'text-dark'}`}
                                  onClick={() => {
                                    setAgentForm({ ...agentForm, user_id: u.id });
                                    setUserDropdownOpen(false);
                                  }}
                                  style={{ cursor: 'pointer', fontSize: '0.85rem', borderBottom: '1px solid rgba(0, 0, 0, 0.05)' }}
                                >
                                  {u.email} <span className="opacity-75 small">({u.role || 'USER'})</span>
                                </div>
                              ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Vistara AI Webhook URL Integration Info */}
                  <div className="col-12 mt-1">
                    <div className="p-3 rounded-3" style={{ background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <label className="form-label small text-dark mb-0 d-flex align-items-center gap-1.5" style={{ fontWeight: 700 }}>
                          <CheckCircle2 size={16} className="text-success" />
                          Vistara AI Webhook Endpoint (Call Results Callback)
                        </label>
                        <span className="badge bg-success-subtle text-success border border-success-subtle" style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                          Automatically Saved on Vistara AI
                        </span>
                      </div>
                      <div className="input-group">
                        <input
                          type="text"
                          className="form-control font-monospace"
                          readOnly
                          value={agentForm.webhook_url || 'https://alpflow.alpever.com/api/webhook/vistara?token=...'}
                          style={{ borderRadius: '8px', fontSize: '0.82rem', padding: '8px 12px', backgroundColor: '#fff', color: '#334155' }}
                        />
                      </div>
                      <div className="text-muted small mt-1" style={{ fontSize: '0.74rem' }}>
                        Whenever this agent is created or saved, this webhook endpoint is automatically registered in Vistara AI to receive call status, recordings, sentiments, and extracted deliverables.
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: VOICE PERSONA & INSTRUCTIONS */}
              {activeTab === 'prompt' && (
                <div className="d-flex flex-column gap-4">
                  <div className="p-3 rounded-3" style={{ background: 'rgba(255, 107, 0, 0.05)', border: '1px solid rgba(255, 107, 0, 0.15)' }}>
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <label className="form-label small text-dark mb-0 d-flex align-items-center gap-1.5" style={{ fontWeight: 700 }}>
                        <Mic size={16} className="text-primary" />
                        First Message / Opening Line
                      </label>
                      <span className="badge bg-warning-subtle text-warning-emphasis" style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                        Spoken directly as audio upon answer
                      </span>
                    </div>
                    <input
                      type="text"
                      className="form-control"
                      value={agentForm.first_message || ''}
                      onChange={(e) => setAgentForm({ ...agentForm, first_message: e.target.value })}
                      placeholder="e.g. নমস্কার {{customer_name}} জি! আমি সাক্ষী বলছি, Lexus Motors থেকে.. এক মিনিট সময় হবে কি?"
                      style={{ borderRadius: '10px', fontSize: '0.92rem', padding: '10px 14px' }}
                    />
                    <div className="text-secondary small mt-2" style={{ fontSize: '0.76rem' }}>
                      💡 <strong>Vistara Rule:</strong> Use <code className="text-dark">{'{{customer_name}}'}</code> for greeting personalization. Keep it under 2 sentences to allow the contact to respond immediately.
                    </div>
                  </div>

                  <div>
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <div>
                        <label className="form-label small text-dark mb-0 d-flex align-items-center gap-1.5" style={{ fontWeight: 700 }}>
                          <FileText size={16} className="text-primary" />
                          System Instruction (Master Agent Script & Persona Prompt)
                        </label>
                        <span className="text-secondary small" style={{ fontSize: '0.76rem' }}>
                          Complete 10-section conversational instructions, language mirroring, rules, and objections handling.
                        </span>
                      </div>
                      <span className="badge bg-light text-secondary border" style={{ fontSize: '0.75rem' }}>
                        {(agentForm.system_instruction || '').length} characters
                      </span>
                    </div>
                    <textarea
                      className="form-control font-monospace"
                      rows="20"
                      value={agentForm.system_instruction || ''}
                      onChange={(e) => setAgentForm({ ...agentForm, system_instruction: e.target.value })}
                      placeholder="# Sakshi — Customer Retention Voice Agent..."
                      style={{ 
                        borderRadius: '12px', 
                        fontSize: '0.84rem', 
                        lineHeight: '1.5', 
                        backgroundColor: '#fafbfc',
                        padding: '16px' 
                      }}
                    />
                    <div className="d-flex justify-content-between align-items-center mt-2">
                      <div className="text-secondary small" style={{ fontSize: '0.75rem' }}>
                        Dynamic tokens like <code className="text-dark">{'{{customer_name}}'}</code>, <code className="text-dark">{'{{vehicle_model_1}}'}</code>, <code className="text-dark">{'{{visit_date}}'}</code> are populated per call.
                      </div>
                      <div className="text-muted small" style={{ fontSize: '0.75rem' }}>
                        Supports Markdown structure & native Indian scripts
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: GOALS & CALL PARAMETERS */}
              {activeTab === 'parameters' && (
                <div className="d-flex flex-column gap-4">
                  {/* Goal Definition Card */}
                  <div className="p-3 rounded-3" style={{ background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <h6 style={{ fontWeight: 800, fontSize: '0.9rem', marginBottom: '10px' }} className="text-dark d-flex align-items-center gap-1.5">
                      <CheckCircle2 size={16} className="text-success" />
                      Primary Campaign Conversion Goal
                    </h6>
                    <div className="row g-3">
                      <div className="col-md-6">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Goal Deliverable / Parameter Key</label>
                        <input
                          type="text"
                          className="form-control"
                          value={agentForm.goal_key || ''}
                          onChange={(e) => setAgentForm({ ...agentForm, goal_key: e.target.value })}
                          placeholder="e.g. Interest"
                          style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                        />
                        <span className="text-muted small mt-1 d-block" style={{ fontSize: '0.72rem' }}>
                          Matches the question key from Vistara AI deliverables or dynamic metadata.
                        </span>
                      </div>
                      <div className="col-md-6">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Goal Success Target Value</label>
                        <input
                          type="text"
                          className="form-control"
                          value={agentForm.goal_value || ''}
                          onChange={(e) => setAgentForm({ ...agentForm, goal_value: e.target.value })}
                          placeholder="e.g. Yes"
                          style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                        />
                        <span className="text-muted small mt-1 d-block" style={{ fontSize: '0.72rem' }}>
                          When this value is extracted in call results, the call is marked as a positive conversion.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Parameters Table */}
                  <div className="border rounded-3 p-3 bg-white">
                    <div className="d-flex justify-content-between align-items-center mb-3">
                      <div>
                        <h6 style={{ fontWeight: 800, fontSize: '0.9rem', margin: 0 }} className="text-dark">
                          Dynamic Call Variables & CRM Field Mapping
                        </h6>
                        <span className="text-secondary" style={{ fontSize: '0.75rem' }}>
                          Variables injected into the agent prompt & returned in webhook results.
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary d-flex align-items-center gap-1.5"
                        onClick={handleAddParameter}
                        style={{ fontSize: '0.8rem', borderRadius: '8px', padding: '6px 12px', fontWeight: 600 }}
                      >
                        <Plus size={14} />
                        Add Field
                      </button>
                    </div>

                    <div className="table-responsive border rounded-2" style={{ maxHeight: '350px', overflowY: 'auto' }}>
                      <table className="table table-sm align-middle mb-0" style={{ fontSize: '0.82rem' }}>
                        <thead className="bg-light sticky-top">
                          <tr>
                            <th style={{ width: '28%', fontWeight: 700, padding: '8px' }} className="text-secondary small">Display Label</th>
                            <th style={{ width: '28%', fontWeight: 700, padding: '8px' }} className="text-secondary small">Variable Key (Token)</th>
                            <th style={{ width: '14%', fontWeight: 700, padding: '8px' }} className="text-center text-secondary small">Required</th>
                            <th style={{ width: '20%', fontWeight: 700, padding: '8px' }} className="text-secondary small">CRM Field</th>
                            <th style={{ width: '10%', fontWeight: 700, padding: '8px' }} className="text-center text-secondary small">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Array.isArray(agentForm.parameters) && agentForm.parameters.map((param, index) => {
                            const isSystem = index === 0 || index === 1;
                            return (
                              <tr key={param.key || `param-${index}`}>
                                <td style={{ padding: '6px' }}>
                                  <input
                                    type="text"
                                    required
                                    className="form-control form-control-sm"
                                    value={param.label}
                                    onChange={(e) => handleUpdateParameter(index, 'label', e.target.value)}
                                    placeholder="e.g. Vehicle Model"
                                    style={{ borderRadius: '6px', fontSize: '0.8rem' }}
                                  />
                                </td>
                                <td style={{ padding: '6px' }}>
                                  <input
                                    type="text"
                                    required
                                    disabled={isSystem}
                                    className="form-control form-control-sm font-monospace"
                                    value={param.key}
                                    onChange={(e) => handleUpdateParameter(index, 'key', e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                                    placeholder="e.g. vehicle_model_1"
                                    style={{ borderRadius: '6px', fontSize: '0.78rem' }}
                                  />
                                </td>
                                <td style={{ padding: '6px' }} className="text-center">
                                  <input
                                    type="checkbox"
                                    disabled={isSystem}
                                    className="form-check-input m-0"
                                    checked={param.required === true || param.required === 'true'}
                                    onChange={(e) => handleUpdateParameter(index, 'required', e.target.checked)}
                                    style={{ cursor: isSystem ? 'not-allowed' : 'pointer' }}
                                  />
                                </td>
                                <td style={{ padding: '6px' }}>
                                  <select
                                    disabled={isSystem}
                                    className="form-select form-select-sm"
                                    value={param.db_field || ''}
                                    onChange={(e) => handleUpdateParameter(index, 'db_field', e.target.value || undefined)}
                                    style={{ borderRadius: '6px', fontSize: '0.78rem' }}
                                  >
                                    <option value="">None (Custom Input)</option>
                                    <option value="name">Contact Name</option>
                                    <option value="number">Phone Number</option>
                                  </select>
                                </td>
                                <td style={{ padding: '6px' }} className="text-center">
                                  <button
                                    type="button"
                                    disabled={isSystem}
                                    className="btn btn-sm btn-outline-danger border-0 p-1"
                                    onClick={() => handleRemoveParameter(index)}
                                    style={{ borderRadius: '6px' }}
                                    title={isSystem ? 'Required system variable' : 'Delete variable'}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: DELIVERABLES */}
              {activeTab === 'deliverables' && (
                <div className="d-flex flex-column gap-3">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <div>
                      <h6 style={{ fontWeight: 800, fontSize: '0.95rem', margin: 0 }} className="text-dark">
                        Post-Call Extraction Deliverables
                      </h6>
                      <span className="text-secondary" style={{ fontSize: '0.75rem' }}>
                        Questions evaluated by Vistara AI upon call completion and returned in call results. Up to 20 deliverables supported.
                      </span>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <span className="badge bg-light text-secondary border font-monospace" style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                        {(agentForm.deliverables || []).length} / 20 Deliverables
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary d-flex align-items-center gap-1.5 shadow-sm"
                        onClick={handleAddDeliverable}
                        style={{ borderRadius: '8px', fontSize: '0.82rem', fontWeight: 600, padding: '7px 14px' }}
                      >
                        <Plus size={15} />
                        Add Deliverable
                      </button>
                    </div>
                  </div>

                  {(!agentForm.deliverables || agentForm.deliverables.length === 0) ? (
                    <div className="text-center py-5 border rounded-3 bg-light">
                      <Target size={36} className="text-muted mb-2 opacity-50" />
                      <h6 className="text-dark fw-bold mb-1">No Deliverables Configured</h6>
                      <p className="text-secondary small mb-3">Add extraction questions that Vistara AI evaluates after each call to capture leads, appointments, or reasons.</p>
                      <button type="button" className="btn btn-primary btn-sm" onClick={handleAddDeliverable} style={{ borderRadius: '8px' }}>
                        <Plus size={14} className="me-1" /> Add First Deliverable
                      </button>
                    </div>
                  ) : (
                    <div className="row g-3">
                      {agentForm.deliverables.map((item, idx) => (
                        <div className="col-12" key={item.id || idx}>
                          <div 
                            className="card border shadow-sm" 
                            style={{ 
                              borderRadius: '12px', 
                              borderColor: item.isGoal ? '#10b981' : '#e2e8f0',
                              background: item.isGoal ? 'rgba(16, 185, 129, 0.02)' : '#fff'
                            }}
                          >
                            {/* Card Header */}
                            <div className="card-header bg-transparent px-3 py-2 border-bottom d-flex justify-content-between align-items-center">
                              <div className="d-flex align-items-center gap-2">
                                <span className="badge bg-dark-subtle text-dark border font-monospace" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                                  #{idx + 1}
                                </span>
                                <select
                                  className="form-select form-select-sm"
                                  value={item.type || 'fixed'}
                                  onChange={(e) => handleUpdateDeliverable(idx, 'type', e.target.value)}
                                  style={{ width: 'auto', fontSize: '0.78rem', borderRadius: '6px', fontWeight: 600, padding: '4px 28px 4px 10px' }}
                                >
                                  <option value="fixed">Fixed Options (Multiple Choice)</option>
                                  <option value="short">Short Text (Free-Form / Date / Reason)</option>
                                </select>
                              </div>

                              <div className="d-flex align-items-center gap-2">
                                <button
                                  type="button"
                                  className={`btn btn-sm d-flex align-items-center gap-1 ${item.isGoal ? 'btn-success text-white' : 'btn-outline-secondary'}`}
                                  onClick={() => handleUpdateDeliverable(idx, 'isGoal', !item.isGoal)}
                                  style={{ borderRadius: '6px', fontSize: '0.74rem', fontWeight: 600, padding: '4px 10px' }}
                                  title={item.isGoal ? 'Primary conversion goal (active)' : 'Set as primary conversion goal for campaign stats'}
                                >
                                  <Target size={13} />
                                  {item.isGoal ? `Primary Goal (${item.goalValue || 'Success'})` : 'Set as Goal'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-danger border-0 p-1"
                                  onClick={() => handleRemoveDeliverable(idx)}
                                  style={{ borderRadius: '6px' }}
                                  title="Delete deliverable"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </div>

                            {/* Card Body */}
                            <div className="card-body p-3">
                              <div className="row g-2">
                                <div className={item.type === 'fixed' ? 'col-md-6' : 'col-12'}>
                                  <label className="form-label small text-dark mb-1" style={{ fontWeight: 700 }}>
                                    Question / Output Key <span className="text-danger">*</span>
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    className="form-control form-control-sm font-weight-bold"
                                    value={item.question || ''}
                                    onChange={(e) => handleUpdateDeliverable(idx, 'question', e.target.value)}
                                    placeholder="e.g. Interest, Appointment Booked, Reason for refusal"
                                    style={{ borderRadius: '8px', fontSize: '0.85rem' }}
                                  />
                                  <div className="text-muted small mt-1" style={{ fontSize: '0.72rem' }}>
                                    Key returned in <code>data.answers</code> after call completion.
                                  </div>
                                </div>

                                {item.type === 'fixed' && (
                                  <div className="col-md-6">
                                    <label className="form-label small text-dark mb-1" style={{ fontWeight: 700 }}>
                                      Allowed Options <span className="text-muted fw-normal">(Comma separated)</span> <span className="text-danger">*</span>
                                    </label>
                                    <input
                                      type="text"
                                      required
                                      className="form-control form-control-sm font-monospace"
                                      value={item.options || ''}
                                      onChange={(e) => handleUpdateDeliverable(idx, 'options', e.target.value)}
                                      placeholder="e.g. Yes, No, Not Sure"
                                      style={{ borderRadius: '8px', fontSize: '0.82rem' }}
                                    />
                                    <div className="text-muted small mt-1" style={{ fontSize: '0.72rem' }}>
                                      Vistara AI strictly classifies the answer into one of these exact tokens.
                                    </div>
                                  </div>
                                )}

                                {item.isGoal && (
                                  <div className="col-12 mt-2">
                                    <div className="p-2.5 rounded-2" style={{ background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                                      <div className="d-flex justify-content-between align-items-center mb-1">
                                        <label className="form-label small text-success-emphasis mb-0" style={{ fontWeight: 700 }}>
                                          Target Goal Success Value (Counts as Call Converted)
                                        </label>
                                        <span className="badge bg-success text-white" style={{ fontSize: '0.68rem' }}>
                                          Campaign Conversion Metric
                                        </span>
                                      </div>
                                      <input
                                        type="text"
                                        required
                                        className="form-control form-control-sm border-success"
                                        value={item.goalValue || ''}
                                        onChange={(e) => handleUpdateDeliverable(idx, 'goalValue', e.target.value)}
                                        placeholder="e.g. Yes"
                                        style={{ borderRadius: '6px', fontSize: '0.82rem' }}
                                      />
                                      <div className="text-muted small mt-1" style={{ fontSize: '0.72rem' }}>
                                        When the customer answer matches this exact value, the call is recorded as a successful conversion in analytics.
                                      </div>
                                    </div>
                                  </div>
                                )}

                                <div className="col-12 mt-2">
                                  <label className="form-label small text-dark mb-1" style={{ fontWeight: 700 }}>
                                    Extraction Instruction / Description <span className="text-muted fw-normal">(Optional prompt guideline for evaluator)</span>
                                  </label>
                                  <input
                                    type="text"
                                    className="form-control form-control-sm"
                                    value={item.description || ''}
                                    onChange={(e) => handleUpdateDeliverable(idx, 'description', e.target.value)}
                                    placeholder="e.g. Yes only if customer agreed to a visit date. Use customer's own words."
                                    style={{ borderRadius: '8px', fontSize: '0.82rem' }}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Bar inside Card */}
            <div className="card-footer bg-light px-4 py-3 d-flex justify-content-between align-items-center border-top">
              <div className="text-muted small" style={{ fontSize: '0.8rem' }}>
                {(isEditMode || agentForm.id) ? (
                  <span>
                    Vistara Agent ID: <code className="text-dark font-weight-bold">{isEditMode ? id : agentForm.id}</code>
                  </span>
                ) : (
                  <span>New agent will be provisioned directly at Vistara AI</span>
                )}
              </div>
              <div className="d-flex gap-2">
                <button
                  type="button"
                  className="btn btn-light"
                  onClick={() => navigate('/admin/agents')}
                  style={{ borderRadius: '10px', fontSize: '0.85rem', fontWeight: 600, padding: '8px 16px' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={saving}
                  className="glass-btn-primary"
                  style={{ borderRadius: '10px', fontSize: '0.85rem', fontWeight: 700, padding: '8px 20px' }}
                >
                  {saving ? 'Syncing...' : (isEditMode ? 'Save & Sync with Provider' : 'Create & Provision Agent')}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Agent Overview & Status (4 cols) */}
        <div className="col-lg-4 col-xl-3">
          <div className="d-flex flex-column gap-3 sticky-top" style={{ top: '85px' }}>
            {/* Summary Card */}
            <div className="card border-0 shadow-sm p-4 bg-white" style={{ borderRadius: '16px' }}>
              <div className="d-flex align-items-center gap-3 mb-3">
                <div 
                  style={{ 
                    width: '42px', 
                    height: '42px', 
                    borderRadius: '10px', 
                    background: '#fff3ea', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    color: '#FF6B00' 
                  }}
                >
                  <Volume2 size={20} />
                </div>
                <div>
                  <h6 className="mb-0 text-dark" style={{ fontWeight: 800, fontSize: '0.95rem' }}>
                    {VOICE_OPTIONS.find(v => v.id === agentForm.voice)?.name || 'Meera'}
                  </h6>
                  <span className="text-secondary small" style={{ fontSize: '0.75rem' }}>
                    {LANGUAGE_OPTIONS.find(l => l.id === agentForm.language)?.label || 'Hindi'}
                  </span>
                </div>
              </div>

              <div className="border-top pt-3 d-flex flex-column gap-2" style={{ fontSize: '0.82rem' }}>
                <div className="d-flex justify-content-between">
                  <span className="text-secondary">Provider:</span>
                  <span className="text-dark font-weight-bold">Vistara AI</span>
                </div>
                <div className="d-flex justify-content-between">
                  <span className="text-secondary">Calling Protocol:</span>
                  <span className="text-dark font-weight-bold">Outbound PSTN</span>
                </div>
                <div className="d-flex justify-content-between">
                  <span className="text-secondary">Parameters:</span>
                  <span className="badge bg-light text-dark border">{agentForm.parameters?.length || 0} fields</span>
                </div>
                <div className="d-flex justify-content-between">
                  <span className="text-secondary">Deliverables:</span>
                  <span className="badge bg-light text-dark border">{agentForm.deliverables?.length || 0} questions</span>
                </div>
                <div className="d-flex justify-content-between">
                  <span className="text-secondary">Assigned User:</span>
                  <span className="text-dark font-weight-bold text-truncate" style={{ maxWidth: '140px' }}>
                    {users.find(u => u.id === agentForm.user_id)?.email || 'Unassigned'}
                  </span>
                </div>
              </div>

              {isEditMode && currentUser?.role === 'SUPERADMIN' && (
                <div className="border-top pt-3 mt-3">
                  <button
                    type="button"
                    className="btn btn-outline-primary w-100 d-flex align-items-center justify-content-center gap-2"
                    onClick={openTestCallModal}
                    style={{ borderRadius: '10px', fontSize: '0.85rem', fontWeight: 700, padding: '9px' }}
                  >
                    <PhoneCall size={16} />
                    Place Live Test Call
                  </button>
                </div>
              )}
            </div>

            {/* Vistara AI Guide / Integration Note Card */}
            <div className="card border-0 shadow-sm p-3 bg-white" style={{ borderRadius: '14px', borderLeft: '4px solid #FF6B00' }}>
              <div className="d-flex align-items-center gap-2 mb-2">
                <Sparkles size={16} className="text-primary" />
                <span style={{ fontWeight: 800, fontSize: '0.82rem' }} className="text-dark">Telephony Engine Note</span>
              </div>
              <p className="text-secondary small mb-0" style={{ fontSize: '0.76rem', lineHeight: '1.45' }}>
                Agents created or modified here are synchronized with Vistara AI. Inbound call outcomes and recordings flow through the webhook endpoint automatically.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Standalone Test Call Modal */}
      {testCallModalOpen && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.5)', backdropFilter: 'blur(5px)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '440px' }}>
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px', overflow: 'hidden' }}>
              <div className="modal-header border-bottom px-4 pt-4 pb-3" style={{ background: '#fafbfc' }}>
                <div className="d-flex align-items-center gap-2.5">
                  <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: 'rgba(255, 107, 0, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FF6B00' }}>
                    <PhoneCall size={18} />
                  </div>
                  <div>
                    <h5 className="modal-title font-weight-bold mb-0" style={{ fontSize: '1rem', fontWeight: 800 }}>
                      Live Verification Call
                    </h5>
                    <span className="text-secondary small" style={{ fontSize: '0.72rem' }}>
                      Testing agent: {agentForm.agent_name}
                    </span>
                  </div>
                </div>
                <button type="button" className="btn-close" onClick={() => setTestCallModalOpen(false)} aria-label="Close"></button>
              </div>

              <form onSubmit={submitTestCall}>
                <div className="modal-body p-4 d-flex flex-column gap-3">
                  <div>
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Mobile Number (with Country Code) *</label>
                    <input
                      type="text"
                      required
                      className="form-control"
                      value={testCallForm.mobile_number}
                      onChange={(e) => setTestCallForm({ ...testCallForm, mobile_number: e.target.value })}
                      placeholder="+919876543210"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>

                  <div>
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Customer Name</label>
                    <input
                      type="text"
                      className="form-control"
                      value={testCallForm.customer_name}
                      onChange={(e) => setTestCallForm({ ...testCallForm, customer_name: e.target.value })}
                      placeholder="e.g. Ramesh Kumar"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>

                  {agentTestParameters.map(param => (
                    <div key={param.key}>
                      <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>{param.label}</label>
                      <input
                        type="text"
                        className="form-control"
                        value={testCallForm[param.key] || ''}
                        onChange={(e) => setTestCallForm({ ...testCallForm, [param.key]: e.target.value })}
                        style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                      />
                    </div>
                  ))}
                </div>

                <div className="modal-footer border-top bg-light px-4 py-3 d-flex justify-content-end gap-2">
                  <button type="button" className="btn btn-light" onClick={() => setTestCallModalOpen(false)} style={{ borderRadius: '10px', fontSize: '0.85rem' }}>
                    Cancel
                  </button>
                  <button type="submit" disabled={testCalling} className="glass-btn-primary d-inline-flex align-items-center gap-1.5" style={{ borderRadius: '10px', fontSize: '0.85rem', padding: '8px 18px' }}>
                    {testCalling ? 'Dialing...' : 'Place Call'}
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
