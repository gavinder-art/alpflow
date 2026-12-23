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
  Target,
  ArrowRight,
  Gauge,
  Database,
  History,
  AlertTriangle,
  Play,
  BookOpen,
  Pencil,
  PhoneForwarded
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AGENT_USE_CASES, AGENT_OEMS } from '../config/constants';
import AgentKnowledgeTab from '../components/AgentKnowledgeTab';
import AgentSimulatorTab from '../components/AgentSimulatorTab';
import AgentCallTransferSection from '../components/AgentCallTransferSection';
import AiHelperDrawer from '../components/agent-ai/AiHelperDrawer';
import VersionHistoryModal from '../components/agent-ai/VersionHistoryModal';
import { safeStorage } from '../components/agent-ai/api';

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
  { id: 'Malayalam', label: 'Malayalam', flag: '🇮🇳' },
  { id: 'Punjabi', label: 'Punjabi', flag: '🇮🇳' }
];

const ADDITIONAL_LANGUAGE_OPTIONS = [
  { id: 'Hindi', label: 'Hindi', flag: '🇮🇳' },
  { id: 'English', label: 'English', flag: '🇬🇧' },
  { id: 'Malayalam', label: 'Malayalam', flag: '🇮🇳' },
  { id: 'Bengali', label: 'Bengali', flag: '🇮🇳' },
  { id: 'Marathi', label: 'Marathi', flag: '🇮🇳' },
  { id: 'Gujarati', label: 'Gujarati', flag: '🇮🇳' },
  { id: 'Tamil', label: 'Tamil', flag: '🇮🇳' },
  { id: 'Telugu', label: 'Telugu', flag: '🇮🇳' },
  { id: 'Kannada', label: 'Kannada', flag: '🇮🇳' },
  { id: 'Punjabi', label: 'Punjabi', flag: '🇮🇳' }
];

const DEFAULT_PARAMETERS = [
  { id: 'param_customer_name', label: 'Customer Name', key: 'customer_name', required: true, db_field: 'name' },
  { id: 'param_mobile_number', label: 'Mobile Number', key: 'mobile_number', required: true, db_field: 'number' }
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
  const userDropdownRef = useRef(null);

  const [langDropdownOpen, setLangDropdownOpen] = useState(false);
  const langDropdownRef = useRef(null);

  const [voiceDropdownOpen, setVoiceDropdownOpen] = useState(false);
  const voiceDropdownRef = useRef(null);

  const [goalKeyDropdownOpen, setGoalKeyDropdownOpen] = useState(false);
  const goalKeyDropdownRef = useRef(null);

  const [callingNumbers, setCallingNumbers] = useState([]);
  const [callerIdDropdownOpen, setCallerIdDropdownOpen] = useState(false);
  const [callerIdSearch, setCallerIdSearch] = useState('');
  const [callerIdManualMode, setCallerIdManualMode] = useState(false);
  const callerIdDropdownRef = useRef(null);

  const [goalValueDropdownOpen, setGoalValueDropdownOpen] = useState(false);
  const goalValueDropdownRef = useRef(null);

  const [oemDropdownOpen, setOemDropdownOpen] = useState(false);
  const [oemSearchQuery, setOemSearchQuery] = useState('');
  const oemDropdownRef = useRef(null);

  const [useCaseDropdownOpen, setUseCaseDropdownOpen] = useState(false);
  const [useCaseSearchQuery, setUseCaseSearchQuery] = useState('');
  const useCaseDropdownRef = useRef(null);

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
    additional_languages: [],
    voice: 'meera',
    calling_method: 'traditional',
    calling_number_type: 'general',
    calling_number: '',
    tts_pace: 1.05,
    max_call_duration: 5,
    deliverables: [],
    transfer_destinations: [],
    knowledge_bases: [],
    webhook_url: '',
    oem: '',
    use_case: ''
  });

  // Test Call state
  const [testCallModalOpen, setTestCallModalOpen] = useState(false);
  const [testCallForm, setTestCallForm] = useState({ mobile_number: '', customer_name: 'Test Customer' });
  const [testCalling, setTestCalling] = useState(false);
  const testCallInFlight = useRef(false);

  // AI Helper, Version History & Health state (SUPERADMIN edit mode)
  const [contentRev, setContentRev] = useState('');
  const baselineRef = useRef('');
  const [showHelper, setShowHelper] = useState(false);
  const [helperSeed, setHelperSeed] = useState('');
  const [helperMode, setHelperMode] = useState('chat');
  const [helperTriggerKey, setHelperTriggerKey] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  const [buildBanner, setBuildBanner] = useState(null);
  const [health, setHealth] = useState(null);
  const [healthDismissed, setHealthDismissed] = useState(false);

  const isSuperAdminEdit = isEditMode && currentUser?.role === 'SUPERADMIN';
  const isDirty = isSuperAdminEdit && baselineRef.current !== '' && JSON.stringify(agentForm) !== baselineRef.current;

  const hydrateAgentForm = (agent) => {
    let parsedParams = DEFAULT_PARAMETERS.map(p => ({ ...p }));
    if (agent.parameters) {
      if (Array.isArray(agent.parameters) && agent.parameters.length > 0) {
        parsedParams = agent.parameters.map((p, idx) => ({
          ...p,
          id: p.id || `param_${idx}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
        }));
      } else if (typeof agent.parameters === 'string') {
        try {
          const parsed = JSON.parse(agent.parameters);
          if (Array.isArray(parsed) && parsed.length > 0) {
            parsedParams = parsed.map((p, idx) => ({
              ...p,
              id: p.id || `param_${idx}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
            }));
          }
        } catch (e) { }
      }
    }

    let parsedDeliverables = [];
    if (agent.deliverables) {
      if (Array.isArray(agent.deliverables)) {
        parsedDeliverables = agent.deliverables.map(d => ({ ...d }));
      } else if (typeof agent.deliverables === 'string') {
        try {
          const parsed = JSON.parse(agent.deliverables);
          if (Array.isArray(parsed)) parsedDeliverables = parsed.map(d => ({ ...d }));
        } catch (e) { }
      }
    }
    parsedDeliverables = parsedDeliverables.filter(d => {
      if (d && d.is_system) return false;
      const q = String(d?.question || d?.key || '').trim().toLowerCase();
      return q !== 'callback date time' && q !== 'callback_date_time';
    });

    if (agent.goal_key && parsedDeliverables.length > 0) {
      const trimmedGoalKey = agent.goal_key.trim().toLowerCase();
      const hasActiveGoal = parsedDeliverables.some(d => d.isGoal);
      if (!hasActiveGoal) {
        parsedDeliverables = parsedDeliverables.map(d => {
          const isMatch = (d.question || '').trim().toLowerCase() === trimmedGoalKey;
          return {
            ...d,
            isGoal: isMatch,
            goalValue: isMatch ? (d.goalValue || agent.goal_value || 'Yes') : d.goalValue
          };
        });
      }
    }

    let parsedAdditionalLangs = [];
    if (agent.additional_languages) {
      if (Array.isArray(agent.additional_languages)) {
        parsedAdditionalLangs = agent.additional_languages;
      } else if (typeof agent.additional_languages === 'string') {
        try {
          parsedAdditionalLangs = JSON.parse(agent.additional_languages);
        } catch (e) { }
      }
    }

    let parsedTransferDestinations = [];
    if (agent.transfer_destinations) {
      if (Array.isArray(agent.transfer_destinations)) {
        parsedTransferDestinations = agent.transfer_destinations.map(d => ({
          label: d.label || '',
          strategy: d.strategy || 'hierarchy',
          ring_timeout: d.ring_timeout !== undefined && d.ring_timeout !== null ? Number(d.ring_timeout) : 20,
          numbers: Array.isArray(d.numbers)
            ? d.numbers.map(n => ({ label: n.label || '', phone_number: n.phone_number || '' }))
            : []
        }));
      } else if (typeof agent.transfer_destinations === 'string') {
        try {
          const parsed = JSON.parse(agent.transfer_destinations);
          if (Array.isArray(parsed)) parsedTransferDestinations = parsed;
        } catch (e) { }
      }
    }

    const nextForm = {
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
      additional_languages: parsedAdditionalLangs,
      voice: agent.voice || 'meera',
      calling_method: agent.calling_method || 'traditional',
      calling_number_type: agent.calling_number_type || 'general',
      calling_number: agent.calling_number || '',
      tts_pace: agent.tts_pace !== undefined && agent.tts_pace !== null ? Number(agent.tts_pace) : 1.05,
      max_call_duration: agent.max_call_duration !== undefined && agent.max_call_duration !== null ? Number(agent.max_call_duration) : 5,
      deliverables: parsedDeliverables,
      transfer_destinations: parsedTransferDestinations,
      knowledge_bases: Array.isArray(agent.knowledge_bases) ? agent.knowledge_bases : [],
      webhook_url: agent.webhook_url || '',
      oem: agent.oem || '',
      use_case: agent.use_case || ''
    };
    baselineRef.current = JSON.stringify(nextForm);
    setContentRev(agent.content_rev || '');
    setAgentForm(nextForm);
  };

  useEffect(() => {
    if (!id) return;
    const key = `alpflow_ai_build_result_${id}`;
    const result = safeStorage.get(key, 'session');
    if (result) {
      setBuildBanner(result);
      safeStorage.remove(key, 'session');
    }
  }, [id]);

  useEffect(() => {
    if (!isSuperAdminEdit || !id) return undefined;
    let alive = true;
    axios.get(`/api/agent/${id}/health`, { withCredentials: true })
      .then(res => { if (alive) setHealth(res.data); })
      .catch(() => { });
    return () => { alive = false; };
  }, [isSuperAdminEdit, id]);

  const openHelper = (seed = '', mode = 'chat') => {
    setHelperSeed(seed);
    setHelperMode(mode);
    setHelperTriggerKey(k => k + 1);
    setShowHelper(true);
  };

  const handleHelperApplied = (updatedAgent) => {
    if (!updatedAgent) return;
    hydrateAgentForm(updatedAgent);
    setHealthDismissed(true);
  };

  const discardFormChanges = () => {
    if (baselineRef.current) {
      setAgentForm(JSON.parse(baselineRef.current));
    }
  };

  // Fetch Users for Mapped Dealership User (exclude SUPERADMIN since Super Admins have global access)
  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const res = await axios.get('/api/users');
        const rawUsers = Array.isArray(res.data) ? res.data : (res.data?.data || []);
        setUsers(rawUsers.filter(u => (u.role || '').toUpperCase() !== 'SUPERADMIN'));
      } catch (err) {
        console.error('Failed to load users:', err);
      }
    };
    fetchUsers();
  }, []);

  useEffect(() => {
    const fetchCallingNumbers = async () => {
      try {
        const res = await axios.get('/api/admin/settings');
        const data = res.data?.data || res.data || {};
        setCallingNumbers(Array.isArray(data.calling_numbers) ? data.calling_numbers : []);
      } catch (err) {
        // Non-blocking: manual entry remains available
      }
    };
    if (currentUser?.role === 'SUPERADMIN') {
      fetchCallingNumbers();
    }
  }, [currentUser]);

  // Click outside to close custom dropdowns
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (userDropdownRef.current && !userDropdownRef.current.contains(e.target)) {
        setUserDropdownOpen(false);
      }
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target)) {
        setLangDropdownOpen(false);
      }
      if (voiceDropdownRef.current && !voiceDropdownRef.current.contains(e.target)) {
        setVoiceDropdownOpen(false);
      }
      if (goalKeyDropdownRef.current && !goalKeyDropdownRef.current.contains(e.target)) {
        setGoalKeyDropdownOpen(false);
      }
      if (callerIdDropdownRef.current && !callerIdDropdownRef.current.contains(e.target)) {
        setCallerIdDropdownOpen(false);
      }
      if (goalValueDropdownRef.current && !goalValueDropdownRef.current.contains(e.target)) {
        setGoalValueDropdownOpen(false);
      }
      if (oemDropdownRef.current && !oemDropdownRef.current.contains(e.target)) {
        setOemDropdownOpen(false);
      }
      if (useCaseDropdownRef.current && !useCaseDropdownRef.current.contains(e.target)) {
        setUseCaseDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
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
          hydrateAgentForm(agent);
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
          parsedParams = agent.parameters.map((p, idx) => ({
            ...p,
            id: p.id || `param_${idx}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
          }));
        } else if (typeof agent.parameters === 'string') {
          try {
            const parsed = JSON.parse(agent.parameters);
            if (Array.isArray(parsed) && parsed.length > 0) {
              parsedParams = parsed.map((p, idx) => ({
                ...p,
                id: p.id || `param_${idx}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
              }));
            }
          } catch (e) { }
        }
      }

      let parsedDeliverables = [];
      if (agent.deliverables) {
        if (Array.isArray(agent.deliverables)) {
          parsedDeliverables = agent.deliverables.map(d => ({ ...d }));
        } else if (typeof agent.deliverables === 'string') {
          try {
            const parsed = JSON.parse(agent.deliverables);
            if (Array.isArray(parsed)) {
              parsedDeliverables = parsed.map(d => ({ ...d }));
            }
          } catch (e) { }
        }
      }
      parsedDeliverables = parsedDeliverables.filter(d => {
        if (d && d.is_system) return false;
        const q = String(d?.question || d?.key || '').trim().toLowerCase();
        return q !== 'callback date time' && q !== 'callback_date_time';
      });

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
        additional_languages: Array.isArray(agent.additional_languages) ? [...agent.additional_languages] : [],
        voice: agent.voice || 'meera',
        calling_method: agent.calling_method || 'traditional',
        calling_number_type: agent.calling_number_type || 'general',
        calling_number: agent.calling_number || '',
        tts_pace: agent.tts_pace !== undefined && agent.tts_pace !== null ? Number(agent.tts_pace) : 1.05,
        max_call_duration: agent.max_call_duration !== undefined && agent.max_call_duration !== null ? Number(agent.max_call_duration) : 5,
        deliverables: parsedDeliverables,
        transfer_destinations: Array.isArray(agent.transfer_destinations)
          ? agent.transfer_destinations.map(d => ({
              label: d.label || '',
              strategy: d.strategy || 'hierarchy',
              ring_timeout: d.ring_timeout !== undefined && d.ring_timeout !== null ? Number(d.ring_timeout) : 20,
              numbers: Array.isArray(d.numbers)
                ? d.numbers.map(n => ({ label: n.label || '', phone_number: n.phone_number || '' }))
                : []
            }))
          : [],
        knowledge_bases: Array.isArray(agent.knowledge_bases) ? [...agent.knowledge_bases] : [],
        oem: agent.oem || '',
        use_case: agent.use_case || ''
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

  // Fixed deliverables eligible for goal selection
  const fixedDeliverables = useMemo(() => {
    const list = Array.isArray(agentForm.deliverables) ? agentForm.deliverables : [];
    return list.filter(d => d.type === 'fixed' && (d.question || '').trim());
  }, [agentForm.deliverables]);

  // Active deliverable mapped to current goal_key
  const activeGoalDeliverable = useMemo(() => {
    if (!agentForm.goal_key) {
      return fixedDeliverables[0] || null;
    }
    const match = fixedDeliverables.find(
      d => (d.question || '').trim().toLowerCase() === (agentForm.goal_key || '').trim().toLowerCase()
    );
    return match || fixedDeliverables[0] || null;
  }, [fixedDeliverables, agentForm.goal_key]);

  // Allowed options parsed from active goal deliverable (comma-separated: "Yes, No, Not Sure" -> ["Yes", "No", "Not Sure"])
  const allowedGoalOptions = useMemo(() => {
    if (!activeGoalDeliverable || !activeGoalDeliverable.options) {
      return ['Yes', 'No'];
    }
    const parsed = activeGoalDeliverable.options
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    return parsed.length > 0 ? parsed : ['Yes', 'No'];
  }, [activeGoalDeliverable]);

  const getInitialTestValue = (param) => {
    const key = (param.key || '').trim().toLowerCase();
    const label = (param.label || '').trim().toLowerCase();
    if (key.includes('last_four') || key.includes('last_4') || key.includes('last4') || label.includes('last 4') || label.includes('last four')) return '7777';
    if (key.includes('vehicle_number') || key.includes('car_number') || key.includes('reg') || label.includes('vehicle number') || label.includes('registration')) return 'RJ14AB7777';
    if (key.includes('validity') || key.includes('offer') || label.includes('validity') || label.includes('offer')) return 'Valid till end of this month';
    if (key.includes('visit') || key.includes('service_date') || label.includes('visit') || label.includes('service date')) return '10-09-2026';
    if (key.includes('date') || label.includes('date')) return '2026-10-25';
    if (key.includes('city') || label.includes('city')) return 'Kolkata';
    if (key.includes('company') || key.includes('dealership') || label.includes('dealership')) return 'Lexus Motors';
    if (key.includes('model') || label.includes('model')) return 'Nexon EV';
    return `Test ${param.label || param.key}`;
  };

  const getTestCallStorageKey = () => {
    return currentUser?.id
      ? `alpflow_test_phone_${currentUser.id}`
      : (currentUser?.email ? `alpflow_test_phone_${currentUser.email}` : 'alpflow_test_phone');
  };

  const getTestCallParamsStorageKey = () => {
    return currentUser?.id
      ? `alpflow_test_params_${currentUser.id}`
      : (currentUser?.email ? `alpflow_test_params_${currentUser.email}` : 'alpflow_test_params');
  };

  const updateTestCallFormField = (key, value) => {
    setTestCallForm(prev => {
      const next = { ...prev, [key]: value };
      try {
        if (key === 'mobile_number') {
          if (value.trim()) {
            localStorage.setItem(getTestCallStorageKey(), value.trim());
          }
        } else {
          let savedParams = {};
          try {
            const raw = localStorage.getItem(getTestCallParamsStorageKey());
            if (raw) savedParams = JSON.parse(raw);
          } catch (e) { }
          savedParams[key] = value;
          localStorage.setItem(getTestCallParamsStorageKey(), JSON.stringify(savedParams));
        }
      } catch (err) { }
      return next;
    });
  };

  const openTestCallModal = () => {
    let savedMobile = '';
    let savedParams = {};
    try {
      savedMobile = localStorage.getItem(getTestCallStorageKey()) || '';
      const raw = localStorage.getItem(getTestCallParamsStorageKey());
      if (raw) savedParams = JSON.parse(raw);
    } catch (e) { }

    const initialForm = {
      mobile_number: savedMobile,
      customer_name: savedParams.customer_name !== undefined ? savedParams.customer_name : 'Test Customer'
    };
    agentTestParameters.forEach(param => {
      if (param.key) {
        if (savedParams[param.key] !== undefined && savedParams[param.key] !== null) {
          initialForm[param.key] = savedParams[param.key];
        } else {
          initialForm[param.key] = getInitialTestValue(param);
        }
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

    try {
      localStorage.setItem(getTestCallStorageKey(), testCallForm.mobile_number.trim());
      const paramsToSave = { ...testCallForm };
      delete paramsToSave.mobile_number;
      localStorage.setItem(getTestCallParamsStorageKey(), JSON.stringify(paramsToSave));
    } catch (e) { }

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
        { id: `param_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`, label: '', key: '', required: false, db_field: '' }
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
          const updated = { ...p, [field]: value };
          if (field === 'label' && idx > 1) {
            updated.key = value.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_');
          }
          return updated;
        }
        return p;
      })
    }));
  };

  // Deliverables Handlers
  const handleAddDeliverable = () => {
    if (Array.isArray(agentForm.deliverables) && agentForm.deliverables.length >= 20) {
      showToast('Maximum 20 deliverables allowed per agent.', 'danger');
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
      const hasFixed = updated.some(d => d.type === 'fixed');
      const goalItem = updated.find(d => d.isGoal && d.type === 'fixed');
      return {
        ...prev,
        deliverables: updated,
        goal_key: hasFixed && goalItem ? goalItem.question : (hasFixed ? prev.goal_key : ''),
        goal_value: hasFixed && goalItem ? goalItem.goalValue : (hasFixed ? prev.goal_value : '')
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
              newItem.isGoal = false;
              newItem.goalValue = '';
            } else if (value === 'fixed' && !newItem.options) {
              newItem.options = 'Yes, No, Not Sure';
            }
          }
          if (field === 'isGoal' && value === false) {
            newItem.goalValue = '';
          } else if (field === 'isGoal' && value === true && !newItem.goalValue) {
            newItem.goalValue = newItem.options ? newItem.options.split(',')[0].trim() : (prev.goal_value || 'Yes');
          }
          return newItem;
        }
        if (field === 'isGoal' && value === true) {
          return { ...item, isGoal: false, goalValue: '' };
        }
        return item;
      });

      const hasFixed = updated.some(d => d.type === 'fixed');
      const goalItem = updated.find(d => d.isGoal && d.type === 'fixed');
      return {
        ...prev,
        deliverables: updated,
        goal_key: hasFixed ? (goalItem ? goalItem.question : prev.goal_key) : '',
        goal_value: hasFixed ? (goalItem ? goalItem.goalValue : prev.goal_value) : ''
      };
    });
  };

  // Synchronized Goal Handlers (from Goal Definition Card)
  const handleUpdateGoalKey = (newKey) => {
    setAgentForm(prev => {
      const currentDeliverables = Array.isArray(prev.deliverables) ? prev.deliverables : [];
      const trimmed = (newKey || '').trim().toLowerCase();
      let updatedDeliverables = currentDeliverables;
      let nextGoalValue = prev.goal_value;

      if (currentDeliverables.length > 0) {
        const matchIdx = currentDeliverables.findIndex(d => (d.question || '').trim().toLowerCase() === trimmed);
        if (matchIdx !== -1) {
          const matched = currentDeliverables[matchIdx];
          const parsedOpts = (matched.options || '').split(',').map(s => s.trim()).filter(Boolean);
          const firstOpt = parsedOpts[0] || 'Yes';
          const hasCurrentVal = parsedOpts.some(o => o.toLowerCase() === (prev.goal_value || '').trim().toLowerCase());
          nextGoalValue = hasCurrentVal ? prev.goal_value : (matched.goalValue || firstOpt);

          updatedDeliverables = currentDeliverables.map((d, i) => ({
            ...d,
            isGoal: i === matchIdx,
            goalValue: i === matchIdx ? nextGoalValue : (d.isGoal ? '' : d.goalValue)
          }));
        } else {
          updatedDeliverables = currentDeliverables.map(d => (d.isGoal ? { ...d, isGoal: false } : d));
        }
      }

      return {
        ...prev,
        goal_key: newKey,
        goal_value: nextGoalValue,
        deliverables: updatedDeliverables
      };
    });
  };

  const handleUpdateGoalValue = (newValue) => {
    setAgentForm(prev => {
      const currentDeliverables = Array.isArray(prev.deliverables) ? prev.deliverables : [];
      const updatedDeliverables = currentDeliverables.map(d => {
        if (d.isGoal) {
          return { ...d, goalValue: newValue };
        }
        return d;
      });
      return {
        ...prev,
        goal_value: newValue,
        deliverables: updatedDeliverables
      };
    });
  };

  const handleSelectGoalFromDeliverable = (question, defaultGoalValue) => {
    setAgentForm(prev => {
      const currentDeliverables = Array.isArray(prev.deliverables) ? prev.deliverables : [];
      const trimmed = (question || '').trim().toLowerCase();
      const matched = currentDeliverables.find(d => (d.question || '').trim().toLowerCase() === trimmed);
      const parsedOpts = matched?.options ? matched.options.split(',').map(s => s.trim()).filter(Boolean) : [];
      const resolvedGoalVal = defaultGoalValue || matched?.goalValue || parsedOpts[0] || prev.goal_value || 'Yes';

      const updatedDeliverables = currentDeliverables.map(d => {
        const isMatch = (d.question || '').trim().toLowerCase() === trimmed;
        return {
          ...d,
          isGoal: isMatch,
          goalValue: isMatch ? resolvedGoalVal : (d.isGoal ? '' : d.goalValue)
        };
      });

      return {
        ...prev,
        goal_key: question,
        goal_value: resolvedGoalVal,
        deliverables: updatedDeliverables
      };
    });
  };

  // Submit & Save Agent
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!agentForm.agent_name.trim()) {
      showToast('Agent display name is required.', 'danger');
      setActiveTab('settings');
      return { ok: false };
    }

    if (!agentForm.oem || !agentForm.oem.trim()) {
      showToast('OEM (Manufacturer) is required.', 'danger');
      setActiveTab('settings');
      return { ok: false };
    }

    if (!agentForm.use_case || !agentForm.use_case.trim()) {
      showToast('Use Case is required.', 'danger');
      setActiveTab('settings');
      return { ok: false };
    }

    if (agentForm.system_instruction && agentForm.system_instruction.length > 45000) {
      showToast('System instruction cannot exceed 45,000 characters.', 'danger');
      setActiveTab('prompt');
      return { ok: false };
    }

    // Validate parameter labels and auto-derive keys
    if (Array.isArray(agentForm.parameters)) {
      const sanitizedParams = agentForm.parameters.map((p, idx) => {
        let k = (p.key || '').trim();
        if (!k && p.label) {
          k = p.label.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_');
        }
        return { ...p, key: k };
      });
      agentForm.parameters = sanitizedParams;

      const hasEmptyLabel = sanitizedParams.some(p => !(p.label || '').trim());
      if (hasEmptyLabel) {
        showToast('All parameter labels must be filled out.', 'danger');
        setActiveTab('parameters');
        return { ok: false };
      }
      const labels = sanitizedParams.map(p => (p.label || '').trim().toLowerCase());
      const uniqueLabels = new Set(labels);
      if (uniqueLabels.size !== labels.length) {
        showToast('Parameter labels must be unique. Duplicate labels are not allowed.', 'danger');
        setActiveTab('parameters');
        return { ok: false };
      }
      if (agentForm.goal_key) {
        const goalKeyTrimmed = agentForm.goal_key.trim();
        if (goalKeyTrimmed.length > 100) {
          showToast('Goal Parameter Key must not exceed 100 characters.', 'danger');
          setActiveTab('parameters');
          return { ok: false };
        }
      }
    }

    // Validate deliverables
    if (Array.isArray(agentForm.deliverables) && agentForm.deliverables.length > 0) {
      const hasEmptyQuestion = agentForm.deliverables.some(d => !(d.question || '').trim());
      if (hasEmptyQuestion) {
        showToast('All deliverable questions must have a valid question title.', 'danger');
        setActiveTab('parameters');
        return { ok: false };
      }
      const questions = agentForm.deliverables.map(d => (d.question || '').trim().toLowerCase());
      const uniqueQuestions = new Set(questions);
      if (uniqueQuestions.size !== questions.length) {
        showToast('Deliverable questions must be unique. Duplicate questions are not allowed.', 'danger');
        setActiveTab('parameters');
        return { ok: false };
      }
      const hasEmptyOptions = agentForm.deliverables.some(d => d.type === 'fixed' && !(d.options || '').trim());
      if (hasEmptyOptions) {
        showToast('Fixed-type deliverables must have at least one allowed option (e.g. Yes, No).', 'danger');
        setActiveTab('parameters');
        return { ok: false };
      }
      const hasFixed = Array.isArray(agentForm.deliverables) && agentForm.deliverables.some(d => d.type === 'fixed');
      if (hasFixed && agentForm.goal_key && !(agentForm.goal_value || '').trim()) {
        showToast('Please specify a Goal Success Target Value for the primary goal.', 'danger');
        setActiveTab('parameters');
        return { ok: false };
      }
    }

    // Validate & normalize transfer_destinations
    let normalizedTransfers = [];
    if (Array.isArray(agentForm.transfer_destinations) && agentForm.transfer_destinations.length > 0) {
      const seenDeptLabels = new Set();
      for (let i = 0; i < agentForm.transfer_destinations.length; i++) {
        const dept = agentForm.transfer_destinations[i];
        const deptLabel = String(dept?.label || '').trim();
        if (!deptLabel) {
          showToast(`Call Transfer: Department #${i + 1} needs a label (e.g. Sales).`, 'danger');
          setActiveTab('transfer');
          return { ok: false };
        }
        const deptKey = deptLabel.toLowerCase();
        if (seenDeptLabels.has(deptKey)) {
          showToast(`Call Transfer: Duplicate department label "${deptLabel}".`, 'danger');
          setActiveTab('transfer');
          return { ok: false };
        }
        seenDeptLabels.add(deptKey);

        const timeoutNum = Number(dept?.ring_timeout ?? 20);
        if (!Number.isFinite(timeoutNum) || timeoutNum < 5 || timeoutNum > 120) {
          showToast(`Call Transfer: Ring timeout for "${deptLabel}" must be between 5 and 120 seconds.`, 'danger');
          setActiveTab('transfer');
          return { ok: false };
        }

        const rawNumbers = Array.isArray(dept?.numbers) ? dept.numbers : [];
        if (rawNumbers.length === 0) {
          showToast(`Call Transfer: Add at least one phone number in "${deptLabel}".`, 'danger');
          setActiveTab('transfer');
          return { ok: false };
        }

        const seenPhones = new Set();
        const cleanNumbers = [];
        for (let j = 0; j < rawNumbers.length; j++) {
          const entry = rawNumbers[j];
          const numLabel = String(entry?.label || '').trim();
          if (!numLabel) {
            showToast(`Call Transfer: Enter a contact name for number #${j + 1} in "${deptLabel}".`, 'danger');
            setActiveTab('transfer');
            return { ok: false };
          }
          let cleanedPhone = String(entry?.phone_number || '').replace(/[\s\-()]/g, '');
          if (/^\d{10}$/.test(cleanedPhone)) cleanedPhone = `+91${cleanedPhone}`;
          else if (/^[1-9]\d{7,14}$/.test(cleanedPhone)) cleanedPhone = `+${cleanedPhone}`;
          if (!/^\+[1-9]\d{7,14}$/.test(cleanedPhone)) {
            showToast(`Call Transfer: Enter a valid phone number for "${numLabel}" in "${deptLabel}" (e.g. +919876543210).`, 'danger');
            setActiveTab('transfer');
            return { ok: false };
          }
          if (seenPhones.has(cleanedPhone)) {
            showToast(`Call Transfer: Duplicate phone number ${cleanedPhone} in "${deptLabel}".`, 'danger');
            setActiveTab('transfer');
            return { ok: false };
          }
          seenPhones.add(cleanedPhone);
          cleanNumbers.push({ label: numLabel, phone_number: cleanedPhone });
        }

        normalizedTransfers.push({
          label: deptLabel,
          strategy: dept?.strategy === 'round_robin' ? 'round_robin' : 'hierarchy',
          ring_timeout: Math.round(timeoutNum),
          numbers: cleanNumbers
        });
      }
    }

    const submitPayload = {
      ...agentForm,
      transfer_destinations: normalizedTransfers
    };

    setSaving(true);
    try {
      const csrfToken = document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '';
      if (isEditMode) {
        const res = await axios.put(`/api/agent/${id}`, submitPayload, {
          headers: { 'X-CSRF-Token': csrfToken }
        });
        const saved = res.data?.data || res.data;
        if (saved?.content_rev) setContentRev(saved.content_rev);
        setAgentForm(submitPayload);
        baselineRef.current = JSON.stringify(submitPayload);
        showToast('Voice agent updated and synchronized with provider successfully.');
        return { ok: true, contentRev: saved?.content_rev || contentRev };
      } else {
        const res = await axios.post('/api/agent', submitPayload, {
          headers: { 'X-CSRF-Token': csrfToken }
        });
        showToast('Voice agent created and provisioned successfully.');
        const newAgentId = res.data?.data?.id || res.data?.id;
        if (newAgentId) {
          navigate(`/admin/agents/edit/${newAgentId}`, { replace: true });
        } else {
          navigate('/admin/agents');
        }
        return { ok: true };
      }
    } catch (err) {
      console.error('Save error:', err);
      showToast(err.response?.data?.message || err.response?.data?.error || 'Failed to save agent.', 'danger');
      return { ok: false };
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
    <div className="container-fluid pt-2 pb-4 px-xl-5" style={{ minHeight: '100vh', background: '#F9FAFB' }}>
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
              </div>
              <p className="text-secondary small mb-0 mt-1" style={{ fontSize: '0.8rem' }}>
                Automated 2-way sync: modifications in this builder immediately sync with the voice telephony provider.
              </p>
            </div>
          </div>
        </div>

        {/* Action Header Buttons */}
        <div className="d-flex align-items-center gap-2 flex-wrap">
          {!isEditMode && currentUser?.role === 'SUPERADMIN' && (
            <button
              type="button"
              className="btn btn-outline-warning text-dark d-inline-flex align-items-center gap-2"
              onClick={() => navigate('/admin/agents/create?fresh=1')}
              style={{ borderRadius: '10px', fontWeight: 700, fontSize: '0.85rem', padding: '9px 15px', background: '#fffaf5' }}
              title="Switch to Script-First AI Agent Builder"
            >
              <Sparkles size={15} color="#EE5C06" />
              Agent Builder (AI Studio)
            </button>
          )}
          {isSuperAdminEdit && (
            <>
              <button
                type="button"
                className={`btn d-inline-flex align-items-center gap-2 ${showHelper ? 'btn-primary' : 'btn-outline-warning text-dark'}`}
                onClick={() => (showHelper ? setShowHelper(false) : openHelper())}
                style={{ borderRadius: '10px', fontWeight: 700, fontSize: '0.85rem', padding: '9px 16px' }}
              >
                <Sparkles size={16} color={showHelper ? '#fff' : '#EE5C06'} />
                Ask AI
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary d-inline-flex align-items-center gap-2"
                onClick={() => setShowHistory(true)}
                style={{ borderRadius: '10px', fontWeight: 700, fontSize: '0.85rem', padding: '9px 14px' }}
              >
                <History size={16} />
                History
              </button>
              <button
                type="button"
                className="btn btn-outline-warning text-dark d-inline-flex align-items-center gap-2"
                onClick={() => navigate(id ? `/admin/agents/create?fromAgent=${id}` : '/admin/agents/create?fresh=1')}
                style={{ borderRadius: '10px', fontWeight: 700, fontSize: '0.85rem', padding: '9px 14px' }}
                title="Edit this agent inside the guided wizard"
              >
                <Pencil size={15} color="#EE5C06" />
                Edit Agent
              </button>
            </>
          )}
          {isEditMode && (currentUser?.role === 'SUPERADMIN' || currentUser?.role === 'ADMIN') && (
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
          {activeTab !== 'settings' && (
            <>
              <button
                type="button"
                className="btn btn-light"
                onClick={() => navigate('/admin/agents')}
                style={{ borderRadius: '10px', fontSize: '0.85rem', fontWeight: 600, padding: '9px 16px' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={saving}
                className="glass-btn-primary d-inline-flex align-items-center gap-1.5"
                style={{ borderRadius: '10px', fontSize: '0.85rem', fontWeight: 700, padding: '9px 20px' }}
              >
                {saving ? (
                  <>
                    <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                    Saving...
                  </>
                ) : (
                  <>
                    <Save size={15} />
                    Save
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {/* AI Build Result & Health Banners */}
      {isSuperAdminEdit && buildBanner && (
        <div className={`alert ${buildBanner.toFill?.length ? 'alert-warning' : 'alert-success'} d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3 shadow-sm`} style={{ borderRadius: '14px' }}>
          <div>
            <div className="fw-bold d-flex align-items-center gap-2 flex-wrap">
              {buildBanner.toFill?.length ? <AlertTriangle size={17} /> : <Sparkles size={17} />}
              <span>{buildBanner.toFill?.length ? 'Your AI agent is almost ready' : 'Your AI agent is ready'}</span>
              {Number.isFinite(Number(buildBanner.chars)) && (
                <span className="badge rounded-pill bg-white text-dark border" style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                  {Number(buildBanner.chars).toLocaleString('en-US')} chars{buildBanner.ragMode ? ' · Compact RAG Mode' : ''}
                </span>
              )}
              {buildBanner.ragVerification?.checked && (
                <span
                  className={`badge rounded-pill ${buildBanner.ragVerification.passed > 0 ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-warning-subtle text-warning-emphasis border border-warning-subtle'}`}
                  style={{ fontSize: '0.72rem', fontWeight: 600 }}
                >
                  {buildBanner.ragVerification.passed > 0
                    ? `Live RAG Check: ${buildBanner.ragVerification.passed}/${buildBanner.ragVerification.total} queries matched`
                    : 'RAG Indexing in Progress'}
                </span>
              )}
            </div>
            <div className="small mt-1">
              {buildBanner.toFill?.length ? (
                <>
                  A few facts still need filling in before live campaigns:
                  <ul className="mb-0 mt-1 ps-3">
                    {buildBanner.toFill.slice(0, 6).map((item, idx) => <li key={idx}>{item}</li>)}
                  </ul>
                </>
              ) : 'Review the generated instructions and greeting, place a test call, then launch a campaign.'}
            </div>
          </div>
          <div>
            {buildBanner.toFill?.length ? (
              <button
                type="button"
                className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1"
                style={{ borderRadius: '8px', fontWeight: 600 }}
                onClick={() => openHelper(`Please fill in these missing facts:\n${buildBanner.toFill.map(item => `- ${item}: `).join('\n')}`)}
              >
                <Sparkles size={14} /> Fill with AI
              </button>
            ) : (
              <div className="d-flex flex-wrap gap-2">
                {isSuperAdminEdit && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1"
                    style={{ borderRadius: '8px', fontWeight: 600 }}
                    onClick={() => setActiveTab('simulator')}
                  >
                    <Play size={14} /> Run Stress Test Suite
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-outline-success d-inline-flex align-items-center gap-1"
                  style={{ borderRadius: '8px', fontWeight: 600 }}
                  onClick={openTestCallModal}
                >
                  <PhoneCall size={14} /> Make Real Test Call
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {isSuperAdminEdit && health?.needsAttention && !healthDismissed && !buildBanner && (
        <div className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3 shadow-sm" style={{ borderRadius: '14px' }}>
          <div>
            <div className="fw-bold d-flex align-items-center gap-2">
              <AlertTriangle size={17} /> This agent needs a look
            </div>
            <ul className="small mb-0 mt-1 ps-3">
              {health.longTurnsHigh && (
                <li>In its last {health.calls} calls, {Math.round(health.longShare * 100)}% of agent turns were over 25 words. Long turns cause callers to interrupt or hang up.</li>
              )}
              {health.kbGapStats?.kbGapsHigh && (
                <li>
                  In {health.kbGapStats.callsWithDeferrals} of the last {health.kbGapStats.callsSampled} calls, callers asked questions the agent deferred to the team
                  {health.kbGapStats.samples?.[0]?.customerQuestion ? ` (e.g. "${health.kbGapStats.samples[0].customerQuestion}")` : ''}.
                </li>
              )}
              {(health.flags || []).map((flag) => <li key={flag.code}>{flag.message}</li>)}
            </ul>
          </div>
          <div className="d-flex flex-wrap gap-2">
            {health.kbGapStats?.kbGapsHigh && (
              <button
                type="button"
                className="btn btn-sm btn-outline-primary bg-white d-inline-flex align-items-center gap-1"
                style={{ borderRadius: '8px', fontWeight: 600 }}
                onClick={() => openHelper(health.learnKbRequest || '', 'learn_kb')}
              >
                <BookOpen size={14} /> Learn FAQs from Calls
              </button>
            )}
            {(health.longTurnsHigh || (health.flags || []).length > 0) && (
              <button
                type="button"
                className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1"
                style={{ borderRadius: '8px', fontWeight: 600 }}
                onClick={() => openHelper(health.fixRequest, 'chat')}
              >
                <Sparkles size={14} /> Fix with AI
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Workspace Layout */}
      <div className="d-flex align-items-start gap-4">
        <div className="flex-grow-1" style={{ minWidth: 0 }}>
          <div className="card border-0 shadow-sm" style={{ borderRadius: '16px', overflow: 'visible' }}>
            {/* Tab Navigation */}
            <div className="px-4 py-3 border-bottom bg-white d-flex gap-2 flex-wrap" style={{ borderTopLeftRadius: '16px', borderTopRightRadius: '16px' }}>
              <button
                type="button"
                className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'settings' ? 'btn-primary' : 'btn-light'}`}
                onClick={() => setActiveTab('settings')}
                style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
              >
                <Sliders size={15} />
                1. Setup
              </button>
              <button
                type="button"
                className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'prompt' ? 'btn-primary' : 'btn-light'}`}
                onClick={() => {
                  if (!agentForm.agent_name.trim()) {
                    showToast('Agent display name is required.', 'danger');
                    return;
                  }
                  if (!agentForm.oem || !agentForm.oem.trim()) {
                    showToast('OEM (Manufacturer) is required.', 'danger');
                    return;
                  }
                  if (!agentForm.use_case || !agentForm.use_case.trim()) {
                    showToast('Use Case is required.', 'danger');
                    return;
                  }
                  setActiveTab('prompt');
                }}
                style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
              >
                <FileText size={15} />
                2. Instructions
              </button>
              <button
                type="button"
                className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'parameters' ? 'btn-primary' : 'btn-light'}`}
                onClick={() => {
                  if (!agentForm.agent_name.trim()) {
                    showToast('Agent display name is required.', 'danger');
                    return;
                  }
                  if (!agentForm.oem || !agentForm.oem.trim()) {
                    showToast('OEM (Manufacturer) is required.', 'danger');
                    return;
                  }
                  if (!agentForm.use_case || !agentForm.use_case.trim()) {
                    showToast('Use Case is required.', 'danger');
                    return;
                  }
                  setActiveTab('parameters');
                }}
                style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
              >
                <Layers size={15} />
                3. Settings
              </button>
              <button
                type="button"
                className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'knowledge' ? 'btn-primary' : 'btn-light'}`}
                onClick={() => {
                  if (!agentForm.agent_name.trim()) {
                    showToast('Agent display name is required.', 'danger');
                    return;
                  }
                  if (!agentForm.oem || !agentForm.oem.trim()) {
                    showToast('OEM (Manufacturer) is required.', 'danger');
                    return;
                  }
                  if (!agentForm.use_case || !agentForm.use_case.trim()) {
                    showToast('Use Case is required.', 'danger');
                    return;
                  }
                  setActiveTab('knowledge');
                }}
                style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
              >
                <Database size={15} />
                4. Knowledge Base
                {Array.isArray(agentForm.knowledge_bases) && agentForm.knowledge_bases.length > 0 && (
                  <span className="badge rounded-pill bg-dark-subtle text-dark ms-1" style={{ fontSize: '0.7rem' }}>
                    {agentForm.knowledge_bases.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'transfer' ? 'btn-primary' : 'btn-light'}`}
                onClick={() => {
                  if (!agentForm.agent_name.trim()) {
                    showToast('Agent display name is required.', 'danger');
                    return;
                  }
                  if (!agentForm.oem || !agentForm.oem.trim()) {
                    showToast('OEM (Manufacturer) is required.', 'danger');
                    return;
                  }
                  if (!agentForm.use_case || !agentForm.use_case.trim()) {
                    showToast('Use Case is required.', 'danger');
                    return;
                  }
                  setActiveTab('transfer');
                }}
                style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
              >
                <PhoneForwarded size={15} />
                5. Call Transfer
                {Array.isArray(agentForm.transfer_destinations) && agentForm.transfer_destinations.length > 0 && (
                  <span className="badge rounded-pill bg-dark-subtle text-dark ms-1" style={{ fontSize: '0.7rem' }}>
                    {agentForm.transfer_destinations.reduce((sum, d) => sum + (Array.isArray(d.numbers) ? d.numbers.length : 0), 0)}
                  </span>
                )}
              </button>
              {isSuperAdminEdit && (
                <button
                  type="button"
                  className={`btn btn-sm d-flex align-items-center gap-2 ${activeTab === 'simulator' ? 'btn-primary' : 'btn-light'}`}
                  onClick={() => setActiveTab('simulator')}
                  style={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.85rem', padding: '8px 16px' }}
                >
                  <Play size={15} />
                  6. Test & Simulate
                </button>
              )}
            </div>

            {/* Tab Contents */}
            <div className="card-body p-4 bg-white">
              {/* TAB 1: CORE & TELEPHONY */}
              {activeTab === 'settings' && (
                <div className="row g-4">
                  <div className="col-12">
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

                  {/* OEM Dropdown */}
                  <div className="col-md-6 position-relative" ref={oemDropdownRef}>
                    <label className="form-label small text-dark d-flex align-items-center gap-2" style={{ fontWeight: 700 }}>
                      <Target size={16} className="text-primary flex-shrink-0" style={{ overflow: 'visible' }} />
                      <span>OEM (Manufacturer) <span className="text-danger">*</span></span>
                    </label>
                    <div
                      className="form-select text-start d-flex justify-content-between align-items-center"
                      onClick={() => {
                        setOemDropdownOpen(!oemDropdownOpen);
                        setUseCaseDropdownOpen(false);
                        setVoiceDropdownOpen(false);
                        setLangDropdownOpen(false);
                        setUserDropdownOpen(false);
                        setOemSearchQuery('');
                      }}
                      style={{
                        borderRadius: '10px',
                        fontSize: '0.9rem',
                        cursor: 'pointer',
                        backgroundColor: '#fff',
                        minHeight: '44px',
                        padding: '9px 14px'
                      }}
                    >
                      <span className={agentForm.oem ? "text-dark font-weight-medium" : "text-muted"}>
                        {agentForm.oem || 'Select OEM'}
                      </span>
                      <span
                        className="dropdown-caret"
                        style={{
                          borderTop: '5px solid #6c757d',
                          borderRight: '4px solid transparent',
                          borderLeft: '4px solid transparent',
                          display: 'inline-block',
                          width: 0,
                          height: 0,
                          transform: oemDropdownOpen ? 'rotate(180deg)' : 'none',
                          transition: 'transform 0.15s ease'
                        }}
                      />
                    </div>

                    {oemDropdownOpen && (
                      <div
                        className="card border shadow-sm mt-1 p-2 position-absolute w-100"
                        style={{
                          zIndex: 1045,
                          borderRadius: '10px',
                          maxHeight: '260px',
                          display: 'flex',
                          flexDirection: 'column',
                          top: '100%',
                          left: 0,
                          boxShadow: '0 8px 24px rgba(0,0,0,0.1)',
                          backgroundColor: '#fff'
                        }}
                      >
                        <div className="mb-2">
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Search OEM..."
                            value={oemSearchQuery}
                            onChange={(e) => setOemSearchQuery(e.target.value)}
                            autoFocus
                            style={{ borderRadius: '8px', fontSize: '0.85rem' }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </div>
                        <div style={{ overflowY: 'auto', flex: 1, maxHeight: '190px' }}>
                          {Array.from(new Set(AGENT_OEMS))
                            .filter(o => o.toLowerCase().includes(oemSearchQuery.trim().toLowerCase()))
                            .map((oemName, idx) => {
                              const isSelected = agentForm.oem === oemName;
                              return (
                                <div
                                  key={`${oemName}-${idx}`}
                                  className="dropdown-item py-2 px-3 rounded-1 d-flex justify-content-between align-items-center text-dark"
                                  onClick={() => {
                                    setAgentForm({ ...agentForm, oem: oemName });
                                    setOemDropdownOpen(false);
                                  }}
                                  style={{
                                    cursor: 'pointer',
                                    fontSize: '0.86rem',
                                    background: isSelected ? '#f1f5f9' : 'transparent',
                                    fontWeight: isSelected ? 600 : 400
                                  }}
                                >
                                  <span>{oemName}</span>
                                  {isSelected && <CheckCircle2 size={15} className="text-dark opacity-75 ms-2 flex-shrink-0" />}
                                </div>
                              );
                            })}
                          {AGENT_OEMS.filter(o => o.toLowerCase().includes(oemSearchQuery.toLowerCase())).length === 0 && (
                            <div className="text-muted small text-center py-2">No matching OEM found</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Use Case Dropdown */}
                  <div className="col-md-6 position-relative" ref={useCaseDropdownRef}>
                    <label className="form-label small text-dark d-flex align-items-center gap-2" style={{ fontWeight: 700 }}>
                      <Layers size={16} className="text-primary flex-shrink-0" style={{ overflow: 'visible' }} />
                      <span>Use Case <span className="text-danger">*</span></span>
                    </label>
                    <div
                      className="form-select text-start d-flex justify-content-between align-items-center"
                      onClick={() => {
                        setUseCaseDropdownOpen(!useCaseDropdownOpen);
                        setOemDropdownOpen(false);
                        setVoiceDropdownOpen(false);
                        setLangDropdownOpen(false);
                        setUserDropdownOpen(false);
                        setUseCaseSearchQuery('');
                      }}
                      style={{
                        borderRadius: '10px',
                        fontSize: '0.9rem',
                        cursor: 'pointer',
                        backgroundColor: '#fff',
                        minHeight: '44px',
                        padding: '9px 14px'
                      }}
                    >
                      <span className={agentForm.use_case ? "text-dark font-weight-medium" : "text-muted"}>
                        {agentForm.use_case || 'Select Use Case'}
                      </span>
                      <span
                        className="dropdown-caret"
                        style={{
                          borderTop: '5px solid #6c757d',
                          borderRight: '4px solid transparent',
                          borderLeft: '4px solid transparent',
                          display: 'inline-block',
                          width: 0,
                          height: 0,
                          transform: useCaseDropdownOpen ? 'rotate(180deg)' : 'none',
                          transition: 'transform 0.15s ease'
                        }}
                      />
                    </div>

                    {useCaseDropdownOpen && (
                      <div
                        className="card border shadow-sm mt-1 p-2 position-absolute w-100"
                        style={{
                          zIndex: 1045,
                          borderRadius: '10px',
                          maxHeight: '260px',
                          display: 'flex',
                          flexDirection: 'column',
                          top: '100%',
                          left: 0,
                          boxShadow: '0 8px 24px rgba(0,0,0,0.1)',
                          backgroundColor: '#fff'
                        }}
                      >
                        <div className="mb-2">
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Search use case..."
                            value={useCaseSearchQuery}
                            onChange={(e) => setUseCaseSearchQuery(e.target.value)}
                            autoFocus
                            style={{ borderRadius: '8px', fontSize: '0.85rem' }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </div>
                        <div style={{ overflowY: 'auto', flex: 1, maxHeight: '190px' }}>
                          {Array.from(new Set(AGENT_USE_CASES))
                            .filter(u => u.toLowerCase().includes(useCaseSearchQuery.trim().toLowerCase()))
                            .map((ucName, idx) => {
                              const isSelected = agentForm.use_case === ucName;
                              return (
                                <div
                                  key={`${ucName}-${idx}`}
                                  className="dropdown-item py-2 px-3 rounded-1 d-flex justify-content-between align-items-center text-dark"
                                  onClick={() => {
                                    setAgentForm({ ...agentForm, use_case: ucName });
                                    setUseCaseDropdownOpen(false);
                                  }}
                                  style={{
                                    cursor: 'pointer',
                                    fontSize: '0.86rem',
                                    background: isSelected ? '#f1f5f9' : 'transparent',
                                    fontWeight: isSelected ? 600 : 400
                                  }}
                                >
                                  <span>{ucName}</span>
                                  {isSelected && <CheckCircle2 size={15} className="text-dark opacity-75 ms-2 flex-shrink-0" />}
                                </div>
                              );
                            })}
                          {AGENT_USE_CASES.filter(u => u.toLowerCase().includes(useCaseSearchQuery.toLowerCase())).length === 0 && (
                            <div className="text-muted small text-center py-2">No matching use case found</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="col-md-6 position-relative" ref={voiceDropdownRef}>
                    <label className="form-label small text-dark d-flex align-items-center gap-2" style={{ fontWeight: 700 }}>
                      <Volume2 size={16} className="text-primary flex-shrink-0" style={{ overflow: 'visible' }} />
                      <span>Voice Model</span>
                    </label>
                    {(() => {
                      const curVoice = VOICE_OPTIONS.find(v => v.id.toLowerCase() === (agentForm.voice || 'meera').toLowerCase()) || VOICE_OPTIONS[0];
                      return (
                        <>
                          <div
                            className="form-select text-start d-flex justify-content-between align-items-center"
                            onClick={() => {
                              setVoiceDropdownOpen(!voiceDropdownOpen);
                              setLangDropdownOpen(false);
                              setUserDropdownOpen(false);
                            }}
                            style={{
                              borderRadius: '10px',
                              fontSize: '0.9rem',
                              cursor: 'pointer',
                              backgroundColor: '#fff',
                              minHeight: '44px',
                              padding: '9px 14px'
                            }}
                          >
                            <span className="text-dark">
                              {curVoice.name} ({curVoice.description})
                            </span>
                            <span
                              className="dropdown-caret"
                              style={{
                                borderTop: '5px solid #6c757d',
                                borderRight: '4px solid transparent',
                                borderLeft: '4px solid transparent',
                                display: 'inline-block',
                                width: 0,
                                height: 0,
                                transform: voiceDropdownOpen ? 'rotate(180deg)' : 'none',
                                transition: 'transform 0.15s ease'
                              }}
                            />
                          </div>

                          {voiceDropdownOpen && (
                            <div
                              className="card border shadow-sm mt-1 p-1 position-absolute w-100"
                              style={{
                                zIndex: 1045,
                                borderRadius: '10px',
                                maxHeight: '220px',
                                overflowY: 'auto',
                                top: '100%',
                                left: 0,
                                boxShadow: '0 8px 24px rgba(0,0,0,0.1)',
                                backgroundColor: '#fff'
                              }}
                            >
                              {VOICE_OPTIONS.map(v => {
                                const isSelected = (agentForm.voice || 'meera').toLowerCase() === v.id.toLowerCase();
                                return (
                                  <div
                                    key={v.id}
                                    className="dropdown-item py-2 px-3 rounded-1 d-flex justify-content-between align-items-center text-dark"
                                    onClick={() => {
                                      setAgentForm({ ...agentForm, voice: v.id });
                                      setVoiceDropdownOpen(false);
                                    }}
                                    style={{
                                      cursor: 'pointer',
                                      fontSize: '0.86rem',
                                      background: isSelected ? '#f1f5f9' : 'transparent',
                                      fontWeight: isSelected ? 600 : 400
                                    }}
                                  >
                                    <span>{v.name} ({v.description})</span>
                                    {isSelected && <CheckCircle2 size={15} className="text-dark opacity-75 ms-2 flex-shrink-0" />}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  <div className="col-md-6 position-relative" ref={langDropdownRef}>
                    <label className="form-label small text-dark d-flex align-items-center gap-2" style={{ fontWeight: 700 }}>
                      <Globe size={16} className="text-primary flex-shrink-0" style={{ overflow: 'visible' }} />
                      <span>Primary Call Language</span>
                    </label>
                    {(() => {
                      const curLang = LANGUAGE_OPTIONS.find(l => l.id.toLowerCase() === (agentForm.language || 'Hindi').toLowerCase()) || LANGUAGE_OPTIONS[0];
                      return (
                        <>
                          <div
                            className="form-select text-start d-flex justify-content-between align-items-center"
                            onClick={() => {
                              setLangDropdownOpen(!langDropdownOpen);
                              setVoiceDropdownOpen(false);
                              setUserDropdownOpen(false);
                            }}
                            style={{
                              borderRadius: '10px',
                              fontSize: '0.9rem',
                              cursor: 'pointer',
                              backgroundColor: '#fff',
                              minHeight: '44px',
                              padding: '9px 14px'
                            }}
                          >
                            <span className="text-dark">
                              {curLang.label}
                            </span>
                            <span
                              className="dropdown-caret"
                              style={{
                                borderTop: '5px solid #6c757d',
                                borderRight: '4px solid transparent',
                                borderLeft: '4px solid transparent',
                                display: 'inline-block',
                                width: 0,
                                height: 0,
                                transform: langDropdownOpen ? 'rotate(180deg)' : 'none',
                                transition: 'transform 0.15s ease'
                              }}
                            />
                          </div>

                          {langDropdownOpen && (
                            <div
                              className="card border shadow-sm mt-1 p-1 position-absolute w-100"
                              style={{
                                zIndex: 1045,
                                borderRadius: '10px',
                                maxHeight: '200px',
                                overflowY: 'auto',
                                top: '100%',
                                left: 0,
                                boxShadow: '0 8px 24px rgba(0,0,0,0.1)',
                                backgroundColor: '#fff'
                              }}
                            >
                              {LANGUAGE_OPTIONS.map(lang => {
                                const isSelected = (agentForm.language || 'Hindi').toLowerCase() === lang.id.toLowerCase();
                                return (
                                  <div
                                    key={lang.id}
                                    className="dropdown-item py-2 px-3 rounded-1 d-flex justify-content-between align-items-center text-dark"
                                    onClick={() => {
                                      const newLang = lang.id;
                                      const filteredAdditional = (agentForm.additional_languages || []).filter(
                                        l => l.toLowerCase() !== newLang.toLowerCase() && !(newLang.toLowerCase() === 'hindi' && l.toLowerCase() === 'hinglish')
                                      );
                                      setAgentForm({ ...agentForm, language: newLang, additional_languages: filteredAdditional });
                                      setLangDropdownOpen(false);
                                    }}
                                    style={{
                                      cursor: 'pointer',
                                      fontSize: '0.86rem',
                                      background: isSelected ? '#f1f5f9' : 'transparent',
                                      fontWeight: isSelected ? 600 : 400
                                    }}
                                  >
                                    <span>{lang.label}</span>
                                    {isSelected && <CheckCircle2 size={15} className="text-dark opacity-75 ms-2 flex-shrink-0" />}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  {/* Additional Languages Multi-Selection Checkboxes */}
                  <div className="col-12">
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <label className="form-label small text-dark d-flex align-items-center gap-2 mb-0" style={{ fontWeight: 700 }}>
                        <Globe size={16} className="text-primary flex-shrink-0" style={{ overflow: 'visible' }} />
                        <span>Additional Languages (Multi-Language Auto-Switching)</span>
                      </label>
                      <span className="text-secondary small" style={{ fontSize: '0.78rem' }}>
                        {(agentForm.additional_languages || []).length > 0
                          ? `${(agentForm.additional_languages || []).length} additional language(s) selected`
                          : 'None selected (agent will speak only primary language)'}
                      </span>
                    </div>
                    <p className="text-secondary small mb-2" style={{ fontSize: '0.78rem', lineHeight: '1.4' }}>
                      Select additional languages via checkboxes. The AI agent will automatically detect caller's spoken language during the conversation and switch smoothly in real-time:
                    </p>
                    <div
                      className="p-3 rounded-3 border"
                      style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}
                    >
                      <div className="row g-2">
                        {ADDITIONAL_LANGUAGE_OPTIONS.map(opt => {
                          const isPrimary = (agentForm.language || 'Hindi').toLowerCase() === opt.id.toLowerCase() ||
                            (opt.id === 'Hindi' && (agentForm.language || '').toLowerCase() === 'hinglish');
                          const isChecked = isPrimary || (agentForm.additional_languages || []).some(l => l.toLowerCase() === opt.id.toLowerCase());

                          return (
                            <div key={opt.id} className="col-6 col-sm-4 col-md-3">
                              <label
                                className={`d-flex align-items-center gap-2 p-2 rounded-2 border w-100 mb-0 user-select-none`}
                                style={{
                                  cursor: isPrimary ? 'not-allowed' : 'pointer',
                                  borderColor: isChecked && !isPrimary ? '#FF6B00' : (isPrimary ? '#cbd5e1' : '#e2e8f0'),
                                  backgroundColor: isChecked && !isPrimary ? '#FFF7ED' : (isPrimary ? '#F8FAFC' : '#FFFFFF'),
                                  fontSize: '0.84rem',
                                  fontWeight: isChecked ? 600 : 400
                                }}
                              >
                                <input
                                  type="checkbox"
                                  className="form-check-input mt-0 flex-shrink-0"
                                  style={{
                                    cursor: isPrimary ? 'not-allowed' : 'pointer',
                                    borderColor: isChecked ? '#FF6B00' : '#cbd5e1',
                                    backgroundColor: isChecked ? '#FF6B00' : '#fff'
                                  }}
                                  disabled={isPrimary}
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (isPrimary) return;
                                    const checked = e.target.checked;
                                    const currentList = Array.isArray(agentForm.additional_languages) ? [...agentForm.additional_languages] : [];
                                    let updatedList;
                                    if (checked) {
                                      if (!currentList.some(l => l.toLowerCase() === opt.id.toLowerCase())) {
                                        updatedList = [...currentList, opt.id];
                                      } else {
                                        updatedList = currentList;
                                      }
                                    } else {
                                      updatedList = currentList.filter(l => l.toLowerCase() !== opt.id.toLowerCase());
                                    }
                                    setAgentForm(prev => ({ ...prev, additional_languages: updatedList }));
                                  }}
                                />
                                <span className="text-truncate flex-grow-1" style={{ color: isPrimary ? '#64748b' : '#1e293b' }}>
                                  {opt.label}
                                </span>
                                {isPrimary ? (
                                  <span className="badge bg-secondary-subtle text-secondary" style={{ fontSize: '0.62rem', padding: '3px 6px' }}>Primary</span>
                                ) : (
                                  isChecked && <span className="badge text-white" style={{ fontSize: '0.62rem', backgroundColor: '#FF6B00', padding: '3px 6px' }}>Added</span>
                                )}
                              </label>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* TTS Pace Configuration */}
                  <div className="col-md-6">
                    <div className="d-flex justify-content-between align-items-center form-label mb-2">
                      <span className="small text-dark d-inline-flex align-items-center gap-2" style={{ fontWeight: 700 }}>
                        <Gauge size={16} className="text-primary flex-shrink-0" style={{ overflow: 'visible' }} />
                        <span>TTS Pace (Speech Speed)</span>
                      </span>
                      <span className="text-secondary small" style={{ fontSize: '0.72rem' }}>
                        Default: 1.05x
                      </span>
                    </div>
                    <div
                      className="d-flex align-items-center justify-content-between gap-3 px-3 bg-white border"
                      style={{
                        height: '44px',
                        borderRadius: '10px',
                        borderColor: '#dee2e6'
                      }}
                    >
                      <input
                        type="range"
                        className="form-range flex-grow-1"
                        min="0.5"
                        max="2.0"
                        step="0.05"
                        value={agentForm.tts_pace ?? 1.05}
                        onChange={(e) => setAgentForm({ ...agentForm, tts_pace: parseFloat(e.target.value) })}
                        style={{ accentColor: '#EE5C06', cursor: 'pointer' }}
                      />
                      <div className="d-flex align-items-center gap-0.5 px-2 py-1 rounded-2" style={{ backgroundColor: 'rgba(238, 92, 6, 0.1)', color: '#EE5C06' }}>
                        <input
                          type="number"
                          min="0.5"
                          max="2.0"
                          step="0.05"
                          value={agentForm.tts_pace ?? 1.05}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setAgentForm({ ...agentForm, tts_pace: isNaN(val) ? 1.05 : val });
                          }}
                          style={{
                            width: '42px',
                            border: 'none',
                            background: 'transparent',
                            color: '#EE5C06',
                            fontWeight: 700,
                            fontSize: '0.85rem',
                            textAlign: 'right',
                            outline: 'none',
                            padding: 0
                          }}
                        />
                        <span style={{ fontWeight: 700, fontSize: '0.85rem' }}>x</span>
                      </div>
                    </div>
                  </div>

                  {/* Max Call Duration */}
                  <div className="col-md-6">
                    <label className="form-label small text-dark mb-2 d-flex align-items-center gap-2" style={{ fontWeight: 700 }}>
                      <span>Max Call Duration</span>
                    </label>
                    <select
                      className="form-select"
                      value={agentForm.max_call_duration ?? 5}
                      onChange={(e) => setAgentForm({ ...agentForm, max_call_duration: Number(e.target.value) })}
                      style={{
                        height: '44px',
                        borderRadius: '10px',
                        borderColor: '#dee2e6'
                      }}
                    >
                      <option value={1}>1 minute</option>
                      <option value={2}>2 minutes</option>
                      <option value={3}>3 minutes</option>
                      <option value={5}>5 minutes (Default)</option>
                      <option value={7}>7 minutes</option>
                      <option value={10}>10 minutes</option>
                    </select>
                    <div className="text-secondary mt-1" style={{ fontSize: '0.75rem' }}>
                      Calls automatically wrap up after this limit (1–10 min)
                    </div>
                  </div>

                  <div className="col-md-6">
                    <div className="d-flex align-items-center justify-content-between mb-2">
                      <label
                        className="form-label small text-dark mb-0"
                        htmlFor="dedicatedNumberSwitch"
                        style={{ fontWeight: 700 }}
                      >
                        Use Dedicated Caller ID
                      </label>
                      <div className="form-check form-switch mb-0">
                        <input
                          className="form-check-input"
                          type="checkbox"
                          role="switch"
                          id="dedicatedNumberSwitch"
                          checked={agentForm.calling_number_type === 'dedicated'}
                          onChange={(e) => {
                            const isDedicated = e.target.checked;
                            setAgentForm({
                              ...agentForm,
                              calling_number_type: isDedicated ? 'dedicated' : 'general',
                              calling_number: isDedicated ? (agentForm.calling_number || '') : ''
                            });
                          }}
                          style={{
                            cursor: 'pointer',
                            width: '2.5em',
                            height: '1.25em',
                            ...(agentForm.calling_number_type === 'dedicated'
                              ? { backgroundColor: '#EE5C06', borderColor: '#EE5C06' }
                              : {})
                          }}
                        />
                      </div>
                    </div>
                    {agentForm.calling_number_type === 'dedicated' && (
                      callerIdManualMode ? (
                        <div>
                          <div className="input-group">
                            <span
                              className="input-group-text bg-light fw-semibold text-dark"
                              style={{ borderRadius: '10px 0 0 10px', fontSize: '0.9rem' }}
                            >
                              +91
                            </span>
                            <input
                              type="tel"
                              inputMode="numeric"
                              maxLength={10}
                              className="form-control"
                              placeholder="e.g. 8064341257 (10 digits)"
                              value={(agentForm.calling_number || '').replace(/^\+91/, '')}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                                setAgentForm({
                                  ...agentForm,
                                  calling_number: digits ? `+91${digits}` : ''
                                });
                              }}
                              style={{ borderRadius: '0 10px 10px 0', fontSize: '0.9rem' }}
                            />
                          </div>
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 mt-1 text-decoration-none"
                            style={{ fontSize: '0.75rem', color: '#EE5C06', fontWeight: 600 }}
                            onClick={() => {
                              setCallerIdManualMode(false);
                              setCallerIdSearch('');
                              setCallerIdDropdownOpen(true);
                            }}
                          >
                            Search saved numbers instead
                          </button>
                        </div>
                      ) : (
                        <div className="position-relative" ref={callerIdDropdownRef}>
                          <div
                            className="form-control d-flex align-items-center justify-content-between"
                            onClick={() => {
                              setCallerIdDropdownOpen((prev) => !prev);
                              setCallerIdSearch('');
                            }}
                            style={{
                              borderRadius: '10px',
                              fontSize: '0.9rem',
                              cursor: 'pointer',
                              minHeight: '38px'
                            }}
                          >
                            {agentForm.calling_number ? (
                              <div className="d-flex align-items-center gap-2 text-truncate">
                                <span className="fw-semibold text-dark">{agentForm.calling_number}</span>
                                {(() => {
                                  const matched = callingNumbers.find(
                                    (item) => item.number === agentForm.calling_number
                                  );
                                  return (
                                    <span
                                      className="badge"
                                      style={{
                                        backgroundColor: matched ? '#FFF3E8' : '#F1F5F9',
                                        color: matched ? '#EE5C06' : '#475569',
                                        fontWeight: 600,
                                        fontSize: '0.72rem'
                                      }}
                                    >
                                      {matched?.label || 'Custom'}
                                    </span>
                                  );
                                })()}
                              </div>
                            ) : (
                              <span className="text-muted">Click to search saved numbers...</span>
                            )}
                            <div className="d-flex align-items-center gap-2 ms-2">
                              {agentForm.calling_number && (
                                <button
                                  type="button"
                                  className="btn btn-sm p-0 border-0 text-muted"
                                  title="Clear selected number"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setAgentForm({ ...agentForm, calling_number: '' });
                                    setCallerIdSearch('');
                                    setCallerIdDropdownOpen(true);
                                  }}
                                  style={{ lineHeight: 1, fontSize: '1.1rem', fontWeight: 700 }}
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          </div>

                          {callerIdDropdownOpen && (
                            <div
                              className="dropdown-menu show w-100 p-2 border bg-white"
                              style={{
                                position: 'absolute',
                                top: '100%',
                                left: 0,
                                borderRadius: '10px',
                                marginTop: '6px',
                                zIndex: 1050,
                                boxShadow: '0 8px 24px rgba(15, 23, 42, 0.1)'
                              }}
                            >
                              <input
                                type="text"
                                autoFocus
                                className="form-control form-control-sm"
                                placeholder="Search by number or label..."
                                value={callerIdSearch}
                                onChange={(e) => setCallerIdSearch(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                style={{ borderRadius: '8px', fontSize: '0.85rem' }}
                              />

                              {(() => {
                                const q = callerIdSearch.trim().toLowerCase();
                                const hasShortLabelMatch =
                                  q.length >= 2 &&
                                  callingNumbers.some(
                                    (item) =>
                                      (item.label || '').trim().length > 0 &&
                                      (item.label || '').trim().length <= 2 &&
                                      (item.label || '').trim().toLowerCase().includes(q)
                                  );

                                if (q.length < 3 && !hasShortLabelMatch) {
                                  return (
                                    <div className="text-muted px-2 py-2 text-center" style={{ fontSize: '0.75rem' }}>
                                      Enter 3+ characters to view matching numbers
                                    </div>
                                  );
                                }

                                const matches = callingNumbers.filter((item) => {
                                  const num = (item.number || '').toLowerCase();
                                  const lbl = (item.label || '').toLowerCase();
                                  return num.includes(q) || lbl.includes(q);
                                });

                                if (matches.length === 0) {
                                  return (
                                    <div className="text-muted px-2 py-2 text-center" style={{ fontSize: '0.75rem' }}>
                                      No matching saved numbers found.
                                    </div>
                                  );
                                }

                                return (
                                  <div className="mt-1" style={{ maxHeight: '160px', overflowY: 'auto' }}>
                                    {matches.map((item) => (
                                      <button
                                        key={item.number}
                                        type="button"
                                        className="dropdown-item d-flex align-items-center justify-content-between rounded-2 py-1 px-2"
                                        onClick={() => {
                                          setAgentForm({ ...agentForm, calling_number: item.number });
                                          setCallerIdDropdownOpen(false);
                                          setCallerIdSearch('');
                                        }}
                                        style={{ fontSize: '0.84rem' }}
                                      >
                                        <span className="fw-semibold text-dark">{item.number}</span>
                                        {item.label && (
                                          <span className="text-muted small ms-2 text-truncate">{item.label}</span>
                                        )}
                                      </button>
                                    ))}
                                  </div>
                                );
                              })()}

                              <div className="border-top mt-1 pt-1 text-center">
                                <button
                                  type="button"
                                  className="btn btn-link btn-sm p-0 text-decoration-none"
                                  style={{ fontSize: '0.76rem', color: '#EE5C06', fontWeight: 600 }}
                                  onClick={() => {
                                    setCallerIdManualMode(true);
                                    setCallerIdDropdownOpen(false);
                                  }}
                                >
                                  + Enter number manually
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    )}
                    <div className="form-text text-muted" style={{ fontSize: '0.75rem' }}>
                      {agentForm.calling_number_type === 'dedicated'
                        ? 'Calls will be initiated using this dedicated caller ID.'
                        : 'Calls will use the default shared/general caller ID.'}
                    </div>
                  </div>

                  <div className="col-md-6 position-relative" ref={userDropdownRef}>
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
                      <span className="text-dark">
                        {users.find(u => u.id === agentForm.user_id)?.email || 'Select User (Unassigned / General)'}
                      </span>
                      <span className="dropdown-caret" style={{ borderTop: '5px solid #6c757d', borderRight: '4px solid transparent', borderLeft: '4px solid transparent', display: 'inline-block', width: 0, height: 0 }}></span>
                    </div>

                    {userDropdownOpen && (
                      <div
                        className="card border shadow-sm mt-2 p-2 w-100"
                        style={{
                          borderRadius: '10px',
                          maxHeight: '260px',
                          boxShadow: '0 4px 14px rgba(0,0,0,0.06)',
                          display: 'flex',
                          flexDirection: 'column',
                          backgroundColor: '#fff'
                        }}
                      >
                        <div className="mb-2">
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Search user email or role..."
                            value={userSearchQuery}
                            onChange={(e) => setUserSearchQuery(e.target.value)}
                            autoFocus
                            style={{ borderRadius: '8px', fontSize: '0.85rem' }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </div>
                        <div style={{ overflowY: 'auto', flex: 1, maxHeight: '190px' }}>
                          <div
                            className="dropdown-item py-2 px-3 rounded-1 text-dark"
                            onClick={() => {
                              setAgentForm({ ...agentForm, user_id: '' });
                              setUserDropdownOpen(false);
                            }}
                            style={{
                              cursor: 'pointer',
                              fontSize: '0.86rem',
                              background: !agentForm.user_id ? '#f1f5f9' : 'transparent',
                              fontWeight: !agentForm.user_id ? 600 : 400
                            }}
                          >
                            Select User (Unassigned / General)
                          </div>
                          {users
                            .filter(u => (u.role || '').toUpperCase() !== 'SUPERADMIN')
                            .filter(u => {
                              const q = userSearchQuery.toLowerCase();
                              return (u.email || '').toLowerCase().includes(q) || (u.role || '').toLowerCase().includes(q);
                            })
                            .map(u => {
                              const isSelected = u.id === agentForm.user_id;
                              const roleLabel = u.role === 'ADMIN' ? 'Admin' : 'User';
                              return (
                                <div
                                  key={u.id}
                                  className="dropdown-item py-2 px-3 rounded-1 d-flex justify-content-between align-items-center text-dark"
                                  onClick={() => {
                                    setAgentForm({ ...agentForm, user_id: u.id });
                                    setUserDropdownOpen(false);
                                  }}
                                  style={{
                                    cursor: 'pointer',
                                    fontSize: '0.86rem',
                                    background: isSelected ? '#f1f5f9' : 'transparent',
                                    fontWeight: isSelected ? 600 : 400
                                  }}
                                >
                                  <span>
                                    {u.email} <span className="text-muted small">({roleLabel}{u.org?.name ? ` · ${u.org.name}` : ''})</span>
                                  </span>
                                  {isSelected && <CheckCircle2 size={15} className="text-dark opacity-75 ms-2 flex-shrink-0" />}
                                </div>
                              );
                            })}
                          {users
                            .filter(u => (u.role || '').toUpperCase() !== 'SUPERADMIN')
                            .filter(u => {
                              const q = userSearchQuery.toLowerCase();
                              return (u.email || '').toLowerCase().includes(q) || (u.role || '').toLowerCase().includes(q);
                            }).length === 0 && (
                              <div className="text-muted text-center py-2 small">
                                No dealership users found matching "{userSearchQuery}"
                              </div>
                            )}
                        </div>
                      </div>
                    )}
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
                      💡 <strong>Rule:</strong> Use <code className="text-dark">{'{{customer_name}}'}</code> for greeting personalization. Keep it under 2 sentences to allow the contact to respond immediately.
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
                      {(() => {
                        const charCount = (agentForm.system_instruction || '').length;
                        const isLimitReached = charCount >= 45000;
                        const isWarning = charCount >= 40000;
                        const badgeStyle = isLimitReached
                          ? 'badge bg-danger-subtle text-danger border border-danger-subtle'
                          : isWarning
                            ? 'badge bg-warning-subtle text-warning-emphasis border border-warning-subtle'
                            : 'badge bg-light text-secondary border';
                        return (
                          <span className={badgeStyle} style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                            {charCount.toLocaleString()} / 45,000 characters
                          </span>
                        );
                      })()}
                    </div>
                    <textarea
                      className="form-control font-monospace"
                      rows="20"
                      maxLength={45000}
                      value={agentForm.system_instruction || ''}
                      onChange={(e) => {
                        const truncated = e.target.value.slice(0, 45000);
                        setAgentForm({ ...agentForm, system_instruction: truncated });
                      }}
                      placeholder="# Sakshi — Customer Retention Voice Agent..."
                      style={{
                        borderRadius: '12px',
                        fontSize: '0.84rem',
                        lineHeight: '1.5',
                        backgroundColor: '#fafbfc',
                        padding: '16px'
                      }}
                    />
                    <div className="d-flex justify-content-between align-items-center mt-2 flex-wrap gap-2">
                      <div className="text-secondary small" style={{ fontSize: '0.75rem' }}>
                        Dynamic tokens like <code className="text-dark">{'{{customer_name}}'}</code>, <code className="text-dark">{'{{vehicle_model_1}}'}</code>, <code className="text-dark">{'{{visit_date}}'}</code> are populated per call.
                      </div>
                      <div className="text-muted small" style={{ fontSize: '0.75rem' }}>
                        Max limit: 45,000 characters
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: GOALS & CALL PARAMETERS */}
              {activeTab === 'parameters' && (
                <div className="d-flex flex-column gap-4">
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

                    <div className="table-responsive border rounded-2 w-100" style={{ maxHeight: '350px', overflowY: 'auto' }}>
                      <table className="table table-sm align-middle mb-0 w-100" style={{ fontSize: '0.82rem' }}>
                        <thead className="bg-light sticky-top">
                          <tr>
                            <th style={{ width: '48%', fontWeight: 700, padding: '8px 12px' }} className="text-secondary small">Display Label</th>
                            <th style={{ width: '36%', fontWeight: 700, padding: '8px 12px' }} className="text-secondary small">CRM Field</th>
                            <th style={{ width: '10%', fontWeight: 700, padding: '8px 12px' }} className="text-center text-secondary small">Required</th>
                            <th style={{ width: '6%', fontWeight: 700, padding: '8px 12px' }} className="text-center text-secondary small">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Array.isArray(agentForm.parameters) && agentForm.parameters.map((param, index) => {
                            const isSystem = index === 0 || index === 1;
                            return (
                              <tr key={param.id || `param-field-${index}`}>
                                <td style={{ padding: '6px 10px', width: '48%' }}>
                                  <input
                                    type="text"
                                    required
                                    className="form-control form-control-sm"
                                    value={param.label || ''}
                                    onChange={(e) => handleUpdateParameter(index, 'label', e.target.value)}
                                    placeholder="e.g. Vehicle Model"
                                    style={{ borderRadius: '6px', fontSize: '0.82rem' }}
                                  />
                                </td>
                                <td style={{ padding: '6px 10px', width: '36%' }}>
                                  <select
                                    disabled={isSystem}
                                    className="form-select form-select-sm"
                                    value={param.db_field || ''}
                                    onChange={(e) => handleUpdateParameter(index, 'db_field', e.target.value || undefined)}
                                    style={{ borderRadius: '6px', fontSize: '0.82rem' }}
                                  >
                                    <option value="">None (Custom Input)</option>
                                    <option value="name">Contact Name</option>
                                    <option value="number">Phone Number</option>
                                  </select>
                                </td>
                                <td style={{ padding: '6px 10px', width: '10%' }} className="text-center">
                                  <input
                                    type="checkbox"
                                    disabled={isSystem}
                                    className="form-check-input m-0"
                                    checked={param.required === true || param.required === 'true'}
                                    onChange={(e) => handleUpdateParameter(index, 'required', e.target.checked)}
                                    style={{ cursor: isSystem ? 'not-allowed' : 'pointer' }}
                                  />
                                </td>
                                <td style={{ padding: '6px 10px', width: '6%' }} className="text-center">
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

                  {/* Post-Call Data Extraction Deliverables */}
                  <div className="border rounded-3 p-3 bg-white">
                    <div className="d-flex justify-content-between align-items-center mb-3">
                      <div>
                        <h6 style={{ fontWeight: 800, fontSize: '0.95rem', margin: 0 }} className="text-dark d-flex align-items-center gap-1.5">
                          <Sparkles size={16} className="text-primary" />
                          Post-Call Data Extraction Deliverables
                        </h6>
                        <span className="text-secondary" style={{ fontSize: '0.75rem' }}>
                          Questions evaluated upon call completion and returned in call results. Up to 20 deliverables supported.
                        </span>
                      </div>
                      <div className="d-flex align-items-center gap-2">
                        <span className="badge bg-light text-secondary border font-monospace" style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                          {(agentForm.deliverables || []).length} / 20 Deliverables
                        </span>
                      </div>
                    </div>

                    {(!agentForm.deliverables || agentForm.deliverables.length === 0) ? (
                      <div className="text-center py-4 border rounded-3 bg-light">
                        <Target size={32} className="text-muted mb-2 opacity-50" />
                        <h6 className="text-dark fw-bold mb-1" style={{ fontSize: '0.9rem' }}>No Deliverables Configured</h6>
                        <p className="text-secondary small mb-3">Add extraction questions evaluated after each call to capture leads, appointments, or reasons.</p>
                        <button type="button" className="btn btn-primary btn-sm" onClick={handleAddDeliverable} style={{ borderRadius: '8px' }}>
                          <Plus size={14} className="me-1" /> Add First Deliverable
                        </button>
                      </div>
                    ) : (
                      <>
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
                                    {item.type === 'fixed' && (
                                      <button
                                        type="button"
                                        className={`btn btn-sm d-flex align-items-center gap-1 ${item.isGoal ? 'btn-success text-white' : 'btn-outline-secondary'}`}
                                        onClick={() => handleUpdateDeliverable(idx, 'isGoal', !item.isGoal)}
                                        style={{ borderRadius: '6px', fontSize: '0.74rem', fontWeight: 600, padding: '4px 10px' }}
                                        title={item.isGoal ? 'Primary conversion goal (active)' : 'Set as primary conversion goal for campaign stats'}
                                      >
                                        <Target size={13} />
                                        {item.isGoal ? `Primary Goal (${item.goalValue || agentForm.goal_value || 'Success'})` : 'Set as Goal'}
                                      </button>
                                    )}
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
                                          Strictly classifies the answer into one of these exact tokens.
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
                        <div className="d-flex justify-content-end mt-3">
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
                      </>
                    )}
                  </div>

                  {/* Goal Definition Card - Only visible when at least one fixed deliverable exists */}
                  {Array.isArray(agentForm.deliverables) && agentForm.deliverables.some(d => d.type === 'fixed') && (
                    <div className="p-3 rounded-3" style={{ background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                        <h6 style={{ fontWeight: 800, fontSize: '0.9rem', margin: 0 }} className="text-dark d-flex align-items-center gap-1.5">
                          <CheckCircle2 size={16} className="text-success" />
                          Primary Campaign Conversion Goal
                        </h6>
                        {agentForm.goal_key && (
                          <span className="badge bg-success-subtle text-success border border-success-subtle d-inline-flex align-items-center gap-1" style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                            <CheckCircle2 size={12} /> Active Goal: "{agentForm.goal_key}" = "{agentForm.goal_value || 'Yes'}"
                          </span>
                        )}
                      </div>
                      <div className="row g-3">
                        {/* Goal Deliverable Dropdown */}
                        <div className="col-md-6 position-relative" ref={goalKeyDropdownRef}>
                          <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Goal Deliverable / Parameter Key</label>
                          <div
                            className="form-select text-start d-flex justify-content-between align-items-center"
                            onClick={() => {
                              setGoalKeyDropdownOpen(!goalKeyDropdownOpen);
                              setGoalValueDropdownOpen(false);
                            }}
                            style={{
                              borderRadius: '10px',
                              fontSize: '0.88rem',
                              cursor: 'pointer',
                              backgroundColor: '#fff',
                              minHeight: '42px',
                              padding: '8px 14px'
                            }}
                          >
                            <span className={agentForm.goal_key ? 'text-dark fw-semibold text-truncate' : 'text-muted'}>
                              {agentForm.goal_key || 'Select deliverable for goal...'}
                            </span>
                            <span
                              className="dropdown-caret ms-2 flex-shrink-0"
                              style={{
                                borderTop: '5px solid #6c757d',
                                borderRight: '4px solid transparent',
                                borderLeft: '4px solid transparent',
                                display: 'inline-block',
                                width: 0,
                                height: 0,
                                transform: goalKeyDropdownOpen ? 'rotate(180deg)' : 'none',
                                transition: 'transform 0.15s ease'
                              }}
                            />
                          </div>

                          {goalKeyDropdownOpen && (
                            <div
                              className="card border shadow-sm mt-1 p-1 position-absolute w-100"
                              style={{
                                zIndex: 1050,
                                borderRadius: '10px',
                                maxHeight: '200px',
                                overflowY: 'auto',
                                top: '100%',
                                left: 0,
                                boxShadow: '0 8px 24px rgba(0,0,0,0.1)',
                                backgroundColor: '#fff'
                              }}
                            >
                              {fixedDeliverables.map((d, i) => {
                                const isSelected = (agentForm.goal_key || '').trim().toLowerCase() === (d.question || '').trim().toLowerCase();
                                return (
                                  <div
                                    key={d.id || i}
                                    className="dropdown-item py-2 px-3 rounded-1 d-flex justify-content-between align-items-center text-dark"
                                    onClick={() => {
                                      handleUpdateGoalKey(d.question);
                                      setGoalKeyDropdownOpen(false);
                                    }}
                                    style={{
                                      cursor: 'pointer',
                                      fontSize: '0.86rem',
                                      background: isSelected ? '#f1f5f9' : 'transparent',
                                      fontWeight: isSelected ? 600 : 400
                                    }}
                                  >
                                    <span>{d.question}</span>
                                    {isSelected && <CheckCircle2 size={15} className="text-success ms-2 flex-shrink-0" />}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <span className="text-muted small mt-1 d-block" style={{ fontSize: '0.72rem' }}>
                            Matches the question key from deliverables or dynamic metadata.
                          </span>
                        </div>

                        {/* Goal Success Target Value Dropdown (populated from deliverable allowed options) */}
                        <div className="col-md-6 position-relative" ref={goalValueDropdownRef}>
                          <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Goal Success Target Value</label>
                          <div
                            className="form-select text-start d-flex justify-content-between align-items-center"
                            onClick={() => {
                              setGoalValueDropdownOpen(!goalValueDropdownOpen);
                              setGoalKeyDropdownOpen(false);
                            }}
                            style={{
                              borderRadius: '10px',
                              fontSize: '0.88rem',
                              cursor: 'pointer',
                              backgroundColor: '#fff',
                              minHeight: '42px',
                              padding: '8px 14px'
                            }}
                          >
                            <span className={agentForm.goal_value ? 'text-dark fw-semibold text-truncate' : 'text-muted'}>
                              {agentForm.goal_value || 'Select target success value...'}
                            </span>
                            <span
                              className="dropdown-caret ms-2 flex-shrink-0"
                              style={{
                                borderTop: '5px solid #6c757d',
                                borderRight: '4px solid transparent',
                                borderLeft: '4px solid transparent',
                                display: 'inline-block',
                                width: 0,
                                height: 0,
                                transform: goalValueDropdownOpen ? 'rotate(180deg)' : 'none',
                                transition: 'transform 0.15s ease'
                              }}
                            />
                          </div>

                          {goalValueDropdownOpen && (
                            <div
                              className="card border shadow-sm mt-1 p-1 position-absolute w-100"
                              style={{
                                zIndex: 1050,
                                borderRadius: '10px',
                                maxHeight: '200px',
                                overflowY: 'auto',
                                top: '100%',
                                left: 0,
                                boxShadow: '0 8px 24px rgba(0,0,0,0.1)',
                                backgroundColor: '#fff'
                              }}
                            >
                              {allowedGoalOptions.map((opt, i) => {
                                const isSelected = (agentForm.goal_value || '').trim().toLowerCase() === opt.trim().toLowerCase();
                                return (
                                  <div
                                    key={i}
                                    className="dropdown-item py-2 px-3 rounded-1 d-flex justify-content-between align-items-center text-dark"
                                    onClick={() => {
                                      handleUpdateGoalValue(opt);
                                      setGoalValueDropdownOpen(false);
                                    }}
                                    style={{
                                      cursor: 'pointer',
                                      fontSize: '0.86rem',
                                      background: isSelected ? '#f1f5f9' : 'transparent',
                                      fontWeight: isSelected ? 600 : 400
                                    }}
                                  >
                                    <span>{opt}</span>
                                    {isSelected && <CheckCircle2 size={15} className="text-success ms-2 flex-shrink-0" />}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <span className="text-muted small mt-1 d-block" style={{ fontSize: '0.72rem' }}>
                            When this value is extracted in call results, the call is marked as a positive conversion.
                          </span>
                        </div>

                        {Array.isArray(agentForm.deliverables) && agentForm.deliverables.some(d => d.type === 'fixed' && (d.question || '').trim()) && (
                          <div className="col-12 mt-1">
                            <div className="d-flex align-items-center gap-1.5 flex-wrap">
                              <span className="text-secondary small" style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                                Quick link from extraction deliverable:
                              </span>
                              {agentForm.deliverables.filter(d => d.type === 'fixed' && (d.question || '').trim()).map((d, dIdx) => {
                                const isCurrentGoal = (d.question || '').trim().toLowerCase() === (agentForm.goal_key || '').trim().toLowerCase();
                                return (
                                  <button
                                    key={d.id || dIdx}
                                    type="button"
                                    className={`btn btn-xs py-0.5 px-2 border ${isCurrentGoal ? 'btn-success text-white' : 'btn-light text-dark'}`}
                                    style={{ borderRadius: '6px', fontSize: '0.72rem', fontWeight: 600 }}
                                    onClick={() => handleSelectGoalFromDeliverable(d.question, d.goalValue || d.options?.split(',')[0]?.trim() || 'Yes')}
                                  >
                                    {isCurrentGoal && <CheckCircle2 size={11} className="me-1 inline" />}
                                    {d.question}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: KNOWLEDGE BASE */}
              {activeTab === 'knowledge' && (
                <AgentKnowledgeTab
                  agentForm={agentForm}
                  setAgentForm={setAgentForm}
                  agentId={isEditMode ? id : agentForm.id}
                  showToast={showToast}
                />
              )}

              {/* TAB 5: CALL TRANSFER */}
              {activeTab === 'transfer' && (
                <AgentCallTransferSection
                  agentForm={agentForm}
                  setAgentForm={setAgentForm}
                />
              )}

              {/* TAB 6: PRE-FLIGHT SIMULATOR */}
              {activeTab === 'simulator' && isSuperAdminEdit && (
                <AgentSimulatorTab
                  agentId={isEditMode ? id : agentForm.id}
                  agentForm={agentForm}
                  onKbUpdated={handleHelperApplied}
                  onOpenRealTestCall={openTestCallModal}
                  showToast={showToast}
                />
              )}
            </div>

            {/* Bottom Bar inside Card */}
            <div className="card-footer bg-light px-4 py-3 d-flex justify-content-between align-items-center border-top">
              <div className="text-muted small" style={{ fontSize: '0.8rem' }}>
                {(isEditMode || agentForm.id) ? (
                  <span>
                    Agent ID: <code className="text-dark font-weight-bold">{isEditMode ? id : agentForm.id}</code>
                  </span>
                ) : (
                  <span>New agent will be provisioned directly</span>
                )}
              </div>
              <div className="d-flex gap-2">
                {activeTab === 'settings' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!agentForm.agent_name.trim()) {
                        showToast('Agent display name is required.', 'danger');
                        return;
                      }
                      if (!agentForm.oem || !agentForm.oem.trim()) {
                        showToast('OEM (Manufacturer) is required.', 'danger');
                        return;
                      }
                      if (!agentForm.use_case || !agentForm.use_case.trim()) {
                        showToast('Use Case is required.', 'danger');
                        return;
                      }
                      setActiveTab('prompt');
                    }}
                    className="glass-btn-primary d-inline-flex align-items-center gap-1.5"
                    style={{ borderRadius: '10px', fontSize: '0.85rem', fontWeight: 700, padding: '8px 22px' }}
                  >
                    Next
                    <ArrowRight size={16} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {isSuperAdminEdit && showHelper && (
          <AiHelperDrawer
            docked
            agentId={id}
            agent={{ ...agentForm, content_rev: contentRev }}
            isDirty={isDirty}
            onSaveForm={() => handleSubmit({ preventDefault: () => { } })}
            onDiscardForm={discardFormChanges}
            onApplied={handleHelperApplied}
            onClose={() => setShowHelper(false)}
            initialMessage={helperSeed}
            initialMode={helperMode}
            triggerKey={helperTriggerKey}
          />
        )}
      </div>

      {isSuperAdminEdit && (
        <VersionHistoryModal
          isOpen={showHistory}
          onClose={() => setShowHistory(false)}
          agentId={id}
          contentRev={contentRev}
          onRestored={handleHelperApplied}
        />
      )}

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
                      value={testCallForm.mobile_number || ''}
                      onChange={(e) => updateTestCallFormField('mobile_number', e.target.value)}
                      placeholder="+919876543210"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>

                  <div>
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Customer Name (Optional)</label>
                    <input
                      type="text"
                      className="form-control"
                      value={testCallForm.customer_name || ''}
                      onChange={(e) => updateTestCallFormField('customer_name', e.target.value)}
                      placeholder="e.g. Ramesh Kumar"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>

                  {agentTestParameters.map(param => (
                    <div key={param.key}>
                      <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>
                        {param.label} <span className="text-muted">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={testCallForm[param.key] || ''}
                        onChange={(e) => updateTestCallFormField(param.key, e.target.value)}
                        placeholder={`Enter ${param.label}`}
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
