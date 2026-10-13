import { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import axios from 'axios';
import { Line, Bar, Doughnut } from 'react-chartjs-2';
import CustomDropdown from '../components/CustomDropdown';
import Pagination from '../components/Pagination';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js';

// Register necessary ChartJS components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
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
        font: { family: 'Inter, sans-serif', size: 11, weight: '600' },
        color: '#4b5563',
        usePointStyle: true,
        padding: 15
      }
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
        font: { family: 'Inter, sans-serif', size: 10 },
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
        font: { family: 'Inter, sans-serif', size: 10 }
      }
    }
  }
};

const doughnutOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'right',
      labels: {
        font: { family: 'Inter, sans-serif', size: 10, weight: '600' },
        color: '#4b5563',
        usePointStyle: true,
        padding: 10
      }
    },
    tooltip: {
      backgroundColor: '#1f2937',
      titleFont: { family: 'Inter, sans-serif', weight: '700' },
      bodyFont: { family: 'Inter, sans-serif' },
      padding: 10,
      borderRadius: 8
    }
  },
  cutout: '65%'
};

function AdminPanel({ tab }) {
  const { user: currentUser } = useAuth();

  // Navigation state
  const [activeTab, setActiveTab] = useState(tab || 'analytics');

  useEffect(() => {
    if (tab) {
      setActiveTab(tab);
    }
  }, [tab]);

  // Date Filter State
  const [dateRange, setDateRange] = useState('Last7Days');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Data States
  const [users, setUsers] = useState([]);
  const [agents, setAgents] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [denialReasons, setDenialReasons] = useState([]);
  const [endReasons, setEndReasons] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [oems, setOems] = useState([]);

  // Load States
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingAgents, setLoadingAgents] = useState(false);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [loadingOrgs, setLoadingOrgs] = useState(false);
  const [loadingOems, setLoadingOems] = useState(false);

  // Form States (Modals)
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [confirmRoleModalOpen, setConfirmRoleModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null); // null for create, user object for edit
  const [userForm, setUserForm] = useState({ email: '', password: '', role: 'USER', org_id: '' });
  const [newOrgName, setNewOrgName] = useState('');
  const [creatingOrg, setCreatingOrg] = useState(false);
  const [newOemName, setNewOemName] = useState('');
  const [creatingOem, setCreatingOem] = useState(false);
  const [orgCreateModalOpen, setOrgCreateModalOpen] = useState(false);
  const [createOrgForm, setCreateOrgForm] = useState({ name: '', ratePerMinute: '', expiryDate: '' });
  const [orgDetailsEditModalOpen, setOrgDetailsEditModalOpen] = useState(false);
  const [editOrgForm, setEditOrgForm] = useState({ name: '', ratePerMinute: '', expiryDate: '' });
  const location = useLocation();
  const navigate = useNavigate();

  const locationState = location.state || {};
  const selectedOrgId = location.pathname === '/admin/orgs' ? locationState.oemId : null;
  const selectedOrgName = location.pathname === '/admin/orgs' ? locationState.oemName || '' : '';

  useEffect(() => {
    if (location.pathname === '/admin/orgs' && !location.state?.oemId) {
      navigate('/admin/oems', { replace: true });
    }
  }, [location.pathname, location.state, navigate]);
  const [selectedOemId, setSelectedOemId] = useState(null);
  const [selectedOemName, setSelectedOemName] = useState('');

  const [orgEditModalOpen, setOrgEditModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState(null);
  const [editOrgName, setEditOrgName] = useState('');
  const [updatingOrg, setUpdatingOrg] = useState(false);

  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null); // null for create, agent object for edit
  const [agentModalTab, setAgentModalTab] = useState('settings'); // 'settings' | 'prompt' | 'parameters'
  const [agentForm, setAgentForm] = useState({
    agent_name: '',
    provider: 'Vistara AI',
    workflow_id: '',
    source: 'vistara-ai',
    description: '',
    parameters: [],
    goal_key: '',
    goal_value: '',
    user_id: '',
    system_instruction: '',
    first_message: '',
    language: 'Hindi',
    voice: 'meera',
    calling_method: 'traditional',
    deliverables: []
  });
  const [testCallModalOpen, setTestCallModalOpen] = useState(false);
  const [testCallForm, setTestCallForm] = useState({ mobile_number: '', customer_name: 'Test User' });
  const [testCalling, setTestCalling] = useState(false);
  const testCallInFlight = useRef(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');

  // Agent Table Filter & Pagination State (Super Administrator / ORG Admin - Telephony Agents tab)
  const [agentNameFilter, setAgentNameFilter] = useState('');
  const [agentMappedUserFilter, setAgentMappedUserFilter] = useState('');
  const [agentPage, setAgentPage] = useState(1);
  const [agentLimit, setAgentLimit] = useState(10);
  const [totalAgentsCount, setTotalAgentsCount] = useState(0);
  const [totalAgentPages, setTotalAgentPages] = useState(1);

  // Single date-filter: choose which field (created/updated) + one From-To range
  const [dateFilterField, setDateFilterField] = useState('created'); // 'created' | 'updated'
  const [dateFilterFrom, setDateFilterFrom] = useState('');
  const [dateFilterTo, setDateFilterTo] = useState('');
  const [dateFilterDropdownOpen, setDateFilterDropdownOpen] = useState(false);
  const [agentDateRange, setAgentDateRange] = useState('All');

  const getAgentPresetDates = (preset) => {
    const now = new Date();
    const todayStr = now.toLocaleDateString('en-CA');
    if (preset === 'Today') {
      return { from: todayStr, to: todayStr };
    }
    if (preset === 'Last7Days') {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      return { from: d.toLocaleDateString('en-CA'), to: todayStr };
    }
    if (preset === 'Last30Days') {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      return { from: d.toLocaleDateString('en-CA'), to: todayStr };
    }
    if (preset === 'ThisMonth') {
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: startOfMonth.toLocaleDateString('en-CA'), to: todayStr };
    }
    return { from: '', to: '' };
  };

  // Error/Success Notification States
  const [toast, setToast] = useState({ message: '', type: '' }); // type: success, danger

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast({ message: '', type: '' }), 5000);
  };

  // Fetch functions
  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await axios.get('/api/users');
      setUsers(res.data);
    } catch (err) {
      console.error('Failed to load users:', err);
      showToast('Failed to load user list.', 'danger');
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchAgents = async (page = agentPage, limit = agentLimit, overrideFilters = null) => {
    setLoadingAgents(true);
    try {
      const params = { page, limit };
      const name = overrideFilters && overrideFilters.agentName !== undefined ? overrideFilters.agentName : agentNameFilter;
      const mapped = overrideFilters && overrideFilters.mappedUser !== undefined ? overrideFilters.mappedUser : agentMappedUserFilter;
      const field = overrideFilters && overrideFilters.dateField !== undefined ? overrideFilters.dateField : dateFilterField;
      const from = overrideFilters && overrideFilters.dateFrom !== undefined ? overrideFilters.dateFrom : dateFilterFrom;
      const to = overrideFilters && overrideFilters.dateTo !== undefined ? overrideFilters.dateTo : dateFilterTo;

      if (name && name.trim()) params.agentName = name.trim();
      if (mapped && mapped.trim()) params.mappedUser = mapped.trim();
      if (from || to) {
        params.dateField = field;
        if (from) params.dateFrom = from;
        if (to) params.dateTo = to;
      }

      const res = await axios.get('/api/agent', { params });
      if (res.data && res.data.pagination) {
        setAgents(res.data.data || []);
        setTotalAgentsCount(res.data.pagination.total || 0);
        setTotalAgentPages(res.data.pagination.totalPages || 1);
      } else {
        const dataList = Array.isArray(res.data) ? res.data : [];
        setAgents(dataList);
        setTotalAgentsCount(dataList.length);
        setTotalAgentPages(Math.ceil(dataList.length / limit) || 1);
      }
    } catch (err) {
      console.error('Failed to load agents:', err);
      showToast('Failed to load agent list.', 'danger');
    } finally {
      setLoadingAgents(false);
    }
  };

  const fetchOrgs = async (orgId = selectedOrgId) => {
    setLoadingOrgs(true);
    try {
      const params = {};
      if (orgId) {
        params.organizationId = orgId;
      }
      const res = await axios.get('/api/orgs', { params });
      setOrgs(res.data);
    } catch (err) {
      console.error('Failed to load OEMs:', err);
      showToast('Failed to load OEM list.', 'danger');
    } finally {
      setLoadingOrgs(false);
    }
  };

  const fetchOems = async () => {
    setLoadingOems(true);
    try {
      const res = await axios.get('/api/organizations');
      setOems(res.data);
    } catch (err) {
      console.error('Failed to load OEMs:', err);
      showToast('Failed to load OEM list.', 'danger');
    } finally {
      setLoadingOems(false);
    }
  };

  const handleCreateOrg = async (e) => {
    e.preventDefault();
    if (!createOrgForm.name || createOrgForm.name.trim() === '') {
      showToast('ORG name is required.', 'danger');
      return;
    }
    if (createOrgForm.ratePerMinute === undefined || createOrgForm.ratePerMinute === null || createOrgForm.ratePerMinute === '' || isNaN(parseFloat(createOrgForm.ratePerMinute)) || parseFloat(createOrgForm.ratePerMinute) < 0) {
      showToast('Rate per minute is required and must be a non-negative number.', 'danger');
      return;
    }
    if (!createOrgForm.expiryDate) {
      showToast('Expiry date is required.', 'danger');
      return;
    }
    setCreatingOrg(true);
    try {
      const payload = {
        name: createOrgForm.name.trim(),
        organization_id: selectedOrgId,
        ratePerMinute: parseFloat(createOrgForm.ratePerMinute),
        expiryDate: new Date(createOrgForm.expiryDate).toISOString()
      };

      await axios.post('/api/orgs', payload, {
        headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
      });
      showToast('ORG created successfully.');
      setOrgCreateModalOpen(false);
      setCreateOrgForm({ name: '', ratePerMinute: '', expiryDate: '' });
      fetchOrgs(selectedOrgId);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to create ORG.', 'danger');
    } finally {
      setCreatingOrg(false);
    }
  };

  const handleUpdateOrgDetails = async (e) => {
    e.preventDefault();
    if (!editOrgForm.name || editOrgForm.name.trim() === '') {
      showToast('ORG name is required.', 'danger');
      return;
    }
    if (editOrgForm.ratePerMinute === undefined || editOrgForm.ratePerMinute === null || editOrgForm.ratePerMinute === '' || isNaN(parseFloat(editOrgForm.ratePerMinute)) || parseFloat(editOrgForm.ratePerMinute) < 0) {
      showToast('Rate per minute is required and must be a non-negative number.', 'danger');
      return;
    }
    if (!editOrgForm.expiryDate) {
      showToast('Expiry date is required.', 'danger');
      return;
    }
    setUpdatingOrg(true);
    try {
      const payload = {
        name: editOrgForm.name.trim(),
        ratePerMinute: parseFloat(editOrgForm.ratePerMinute),
        expiryDate: new Date(editOrgForm.expiryDate).toISOString()
      };

      await axios.put(`/api/orgs/${editingOrg.id}`, payload, {
        headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
      });
      showToast('ORG updated successfully.');
      setOrgDetailsEditModalOpen(false);
      setEditingOrg(null);
      fetchOrgs(selectedOrgId);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update ORG.', 'danger');
    } finally {
      setUpdatingOrg(false);
    }
  };

  const handleUpdateOrgName = async (e) => {
    e.preventDefault();
    if (!editOrgName.trim()) {
      showToast('OEM name is required.', 'danger');
      return;
    }

    setUpdatingOrg(true);
    try {
      await axios.put(`/api/organizations/${editingOrg.id}`, {
        name: editOrgName.trim()
      }, {
        headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
      });
      showToast('OEM name updated successfully.');
      setOrgEditModalOpen(false);
      setEditingOrg(null);
      fetchOems();
    } catch (err) {
      console.error('Failed to update OEM name:', err);
      showToast(err.response?.data?.message || 'Failed to update OEM name.', 'danger');
    } finally {
      setUpdatingOrg(false);
    }
  };

  const handleCreateOem = async (e) => {
    e.preventDefault();
    if (!newOemName || newOemName.trim() === '') {
      showToast('OEM name is required.', 'danger');
      return;
    }
    setCreatingOem(true);
    try {
      await axios.post('/api/organizations', { name: newOemName.trim() }, {
        headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
      });
      showToast('OEM created successfully.');
      setNewOemName('');
      fetchOems();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to create OEM.', 'danger');
    } finally {
      setCreatingOem(false);
    }
  };

  const fetchAnalytics = async (range = dateRange, start = customStartDate, end = customEndDate) => {
    setLoadingAnalytics(true);
    try {
      const params = { dateRange: range };
      if (range === 'Custom') {
        if (start) params.startDate = start;
        if (end) params.endDate = end;
      }

      const [analyticsRes, denialRes, endRes] = await Promise.all([
        axios.get('/api/report/analytics', { params }),
        axios.get('/api/report/denial-reasons', { params }),
        axios.get('/api/report/call-end-reasons', { params })
      ]);

      setAnalytics(analyticsRes.data || null);
      setDenialReasons(denialRes.data || []);
      setEndReasons(endRes.data || []);
    } catch (err) {
      console.error('Failed to load analytics:', err);
      showToast('Failed to retrieve dashboard analytics.', 'danger');
    } finally {
      setLoadingAnalytics(false);
    }
  };

  // Lifecycle effects
  useEffect(() => {
    if (activeTab === 'users' && currentUser?.role === 'SUPERADMIN') {
      setActiveTab('orgs');
      return;
    }

    if (activeTab === 'analytics') {
      fetchAnalytics();
      fetchUsers(); // to count users
      fetchAgents(); // to count agents
    } else if (activeTab === 'users') {
      fetchUsers();
    } else if (activeTab === 'agents') {
      fetchAgents();
      fetchUsers();
    } else if (activeTab === 'orgs') {
      if (!selectedOrgId) {
        fetchOems();
      } else {
        fetchOrgs(selectedOrgId);
      }
      fetchUsers();
    }

    // Set up auto-refresh interval for ORG balances when viewing ORGs
    let pollInterval = null;
    if (activeTab === 'orgs' && selectedOrgId) {
      pollInterval = setInterval(() => {
        fetchOrgs(selectedOrgId);
      }, 5000);
    }

    return () => {
      if (pollInterval) {
        clearInterval(pollInterval);
      }
    };
  }, [activeTab, currentUser, selectedOrgId]);

  const handleDateRangeChange = (newRange) => {
    setDateRange(newRange);
    if (newRange !== 'Custom') {
      fetchAnalytics(newRange);
    }
  };

  const handleApplyCustomRange = () => {
    if (customStartDate || customEndDate) {
      fetchAnalytics('Custom', customStartDate, customEndDate);
    }
  };

  // User form actions
  const openUserCreate = () => {
    setEditingUser(null);
    setUserForm({ email: '', password: '', role: 'USER', org_id: selectedOemId || '' });
    setConfirmRoleModalOpen(false);
    if (currentUser?.role === 'SUPERADMIN') {
      fetchOrgs(selectedOrgId);
    }
    setUserModalOpen(true);
  };

  const openUserEdit = (user) => {
    setEditingUser(user);
    setUserForm({ email: user.email, password: '', role: user.role, org_id: user.org_id || '' });
    setConfirmRoleModalOpen(false);
    if (currentUser?.role === 'SUPERADMIN') {
      fetchOrgs(selectedOrgId);
    }
    setUserModalOpen(true);
  };

  const executeSaveUser = async () => {
    try {
      if (editingUser) {
        // Edit User
        const payload = {
          email: userForm.email,
          role: userForm.role
        };
        if (userForm.password.trim() !== '') {
          payload.password = userForm.password;
        }
        if (currentUser?.role === 'SUPERADMIN') {
          payload.org_id = userForm.org_id || selectedOemId || null;
        }
        await axios.put(`/api/users/${editingUser.id}`, payload, {
          headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
        });
        showToast('User updated successfully.');
      } else {
        // Create User
        const payload = { ...userForm };
        if (currentUser?.role === 'SUPERADMIN') {
          payload.org_id = userForm.org_id || selectedOemId || null;
        }
        await axios.post('/api/users', payload, {
          headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
        });
        showToast('User created successfully.');
      }
      setUserModalOpen(false);
      setConfirmRoleModalOpen(false);
      fetchUsers();
    } catch (err) {
      const errorMsg = err.response?.data?.message || 'Failed to save user.';
      showToast(errorMsg, 'danger');
    }
  };

  const saveUser = async (e) => {
    if (e && e.preventDefault) e.preventDefault();

    const isSuperAdmin = currentUser?.role === 'SUPERADMIN';
    const isTargetingSuperAdminRole = userForm.role === 'SUPERADMIN';
    const isNewUser = !editingUser;
    const isPromotingExistingUser = editingUser && (editingUser.role === 'USER' || editingUser.role === 'ADMIN');

    if (isSuperAdmin && isTargetingSuperAdminRole && (isNewUser || isPromotingExistingUser)) {
      setConfirmRoleModalOpen(true);
      return;
    }

    await executeSaveUser();
  };

  const confirmSaveUser = async () => {
    setConfirmRoleModalOpen(false);
    await executeSaveUser();
  };

  const deleteUser = async (userId) => {
    if (!window.confirm('Are you sure you want to delete this user?')) return;
    try {
      await axios.delete(`/api/users/${userId}`, {
        headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
      });
      showToast('User deleted successfully.');
      fetchUsers();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete user.', 'danger');
    }
  };

  const defaultParameters = [
    { label: "Customer name", key: "customer_name", required: true, db_field: "name" },
    { label: "Mobile Number", key: "mobile_number", required: true, db_field: "number" },
    { label: "Vehicle Number", key: "vehicle_number", required: false },
    { label: "Due Date", key: "service_due_date", required: false },
    { label: "City", key: "city", required: false },
    { label: "Company Name", key: "dealership_name", required: false },
    { label: "Vehicle Model", key: "vehicle_model", required: false },
    { label: "Service Type", key: "service_type", required: false }
  ];

  // Agent form actions
  const openAgentCreate = () => {
    setEditingAgent(null);
    setUserDropdownOpen(false);
    setUserSearchQuery('');
    setAgentModalTab('settings');
    setAgentForm({
      agent_name: '',
      provider: 'Vistara AI',
      workflow_id: '',
      source: 'vistara-ai',
      description: '',
      parameters: [
        { label: "Customer Name", key: "customer_name", required: true, db_field: "name" },
        { label: "Mobile Number", key: "mobile_number", required: true, db_field: "number" }
      ],
      goal_key: '',
      goal_value: '',
      user_id: '',
      system_instruction: '',
      first_message: '',
      language: 'Hindi',
      voice: 'meera',
      calling_method: 'traditional',
      deliverables: []
    });
    setAgentModalOpen(true);
  };

  const parseAgentParameters = (params) => {
    if (!params) return [];
    if (Array.isArray(params)) return params;
    if (typeof params === 'string') {
      try {
        const parsed = JSON.parse(params);
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        return [];
      }
    }
    return [];
  };

  const openAgentEdit = (agent) => {
    setEditingAgent(agent);
    setUserDropdownOpen(false);
    setUserSearchQuery('');
    setAgentModalTab('settings');
    const parsed = parseAgentParameters(agent.parameters);
    setAgentForm({
      agent_name: agent.agent_name || '',
      provider: agent.provider || 'Vistara AI',
      workflow_id: agent.workflow_id || '',
      source: agent.source || 'vistara-ai',
      description: agent.description || '',
      parameters: parsed.length > 0
        ? parsed.map(p => ({ ...p }))
        : defaultParameters.map(p => ({ ...p })),
      goal_key: agent.goal_key || '',
      goal_value: agent.goal_value || '',
      user_id: agent.user_id || '',
      system_instruction: agent.system_instruction || '',
      first_message: agent.first_message || '',
      language: agent.language || 'Hindi',
      voice: agent.voice || 'meera',
      calling_method: agent.calling_method || 'traditional',
      deliverables: Array.isArray(agent.deliverables) ? agent.deliverables : []
    });
    setAgentModalOpen(true);
  };

  const agentTestParameters = useMemo(() => {
    const rawForm = parseAgentParameters(agentForm?.parameters);
    const rawEditing = parseAgentParameters(editingAgent?.parameters);
    const rawParams = rawForm.length > 0 ? rawForm : rawEditing;

    return rawParams.filter(p => {
      if (!p || typeof p !== 'object') return false;
      const key = (p.key || '').trim().toLowerCase();
      const dbField = (p.db_field || '').trim().toLowerCase();
      return dbField !== 'name' && dbField !== 'number' && key !== 'customer_name' && key !== 'mobile_number';
    });
  }, [agentForm, editingAgent]);

  const getInitialTestValue = (param) => {
    const key = (param.key || '').trim().toLowerCase();
    const label = (param.label || '').trim().toLowerCase();

    if (key.includes('vehicle_number') || key.includes('car_number') || key.includes('reg') || label.includes('vehicle number')) {
      return 'RJ14AB7777';
    }
    if (key.includes('date') || label.includes('date')) {
      return '08-08-2026';
    }
    if (key.includes('city') || label.includes('city')) {
      return 'Jaipur';
    }
    if (key.includes('company') || key.includes('dealership') || label.includes('company') || label.includes('dealership')) {
      return 'Test Motors';
    }
    if (key.includes('model') || label.includes('model')) {
      return 'Safari';
    }
    if (key.includes('policy') || label.includes('policy')) {
      return 'POL-123456';
    }
    if (key.includes('product') || label.includes('product')) {
      return 'Premium Care';
    }
    if (key.includes('stage') || label.includes('stage')) {
      return 'Interested';
    }
    if (key.includes('amount') || key.includes('price') || label.includes('amount') || label.includes('price')) {
      return '5000';
    }

    return `Test ${param.label || param.key}`;
  };

  const openTestCallModal = () => {
    const initialForm = {
      mobile_number: '',
      customer_name: 'Test User'
    };
    agentTestParameters.forEach(param => {
      if (param.key) {
        initialForm[param.key] = getInitialTestValue(param);
      }
    });
    setTestCallForm(initialForm);
    setTestCallModalOpen(true);
  };

  const closeTestCallModal = () => {
    if (testCalling) return;
    setTestCallModalOpen(false);
    setTestCallForm({ mobile_number: '', customer_name: 'Test User' });
  };

  const submitTestCall = async (e) => {
    e.preventDefault();
    if (!editingAgent || testCallInFlight.current) return;

    const mobileNumber = testCallForm.mobile_number.replace(/[\s-()]/g, '');
    if (!/^\+?[1-9]\d{7,14}$/.test(mobileNumber)) {
      showToast('Enter a valid mobile number.', 'danger');
      return;
    }

    testCallInFlight.current = true;
    setTestCalling(true);
    try {
      await axios.post(`/api/agent/${editingAgent.id}/test-call`, testCallForm, {
        headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
      });
      showToast('Test call queued successfully.');
      setTestCallModalOpen(false);
      setTestCallForm({ mobile_number: '', customer_name: 'Test User' });
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to queue test call.', 'danger');
    } finally {
      testCallInFlight.current = false;
      setTestCalling(false);
    }
  };

  // Duplicate Agent action (SUPERADMIN only) - opens the Create Agent modal
  // pre-filled with the selected agent's data, but always creates a NEW agent
  // (editingAgent stays null so saveAgent() takes the "create" path), and the
  // Mapped User field is always reset to Unassigned.
  const openAgentDuplicate = (agent) => {
    setEditingAgent(null);
    setUserDropdownOpen(false);
    setUserSearchQuery('');
    setAgentModalTab('settings');
    const parsed = parseAgentParameters(agent.parameters);
    setAgentForm({
      agent_name: `${agent.agent_name} (Copy)`,
      provider: agent.provider || 'Vistara AI',
      workflow_id: '',
      source: agent.source || 'vistara-ai',
      description: agent.description || '',
      parameters: parsed.length > 0
        ? parsed.map(p => ({ ...p }))
        : defaultParameters.map(p => ({ ...p })),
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
    setAgentModalOpen(true);
  };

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

  const saveAgent = async (e) => {
    e.preventDefault();

    // Validate parameter keys
    if (Array.isArray(agentForm.parameters)) {
      const keys = agentForm.parameters.map(p => (p.key || '').trim().toLowerCase());
      const hasEmptyKey = agentForm.parameters.some(p => !(p.key || '').trim());
      if (hasEmptyKey) {
        showToast('All parameter keys must be filled out.', 'danger');
        return;
      }
      const uniqueKeys = new Set(keys);
      if (uniqueKeys.size !== keys.length) {
        showToast('Parameter keys must be unique. Duplicate keys are not allowed.', 'danger');
        return;
      }

      const hasEmptyLabel = agentForm.parameters.some(p => !(p.label || '').trim());
      if (hasEmptyLabel) {
        showToast('All parameter labels must be filled out.', 'danger');
        return;
      }

      if (agentForm.goal_key) {
        const goalKeyTrimmed = agentForm.goal_key.trim();
        const goalKeyRegex = /^[a-zA-Z0-9_]+$/;
        if (!goalKeyRegex.test(goalKeyTrimmed)) {
          showToast('Goal Parameter Key must contain only letters, numbers, and underscores (no spaces or special characters).', 'danger');
          return;
        }
      }
    }

    try {
      if (editingAgent) {
        // Edit Agent
        await axios.put(`/api/agent/${editingAgent.id}`, agentForm, {
          headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
        });
        showToast('Agent updated successfully.');
      } else {
        // Create Agent
        await axios.post('/api/agent', agentForm, {
          headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
        });
        showToast('Agent deployed successfully.');
      }
      setAgentModalOpen(false);
      fetchAgents();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save agent.', 'danger');
    }
  };

  const deleteAgent = async (agentId) => {
    if (!window.confirm('Are you sure you want to delete this agent?')) return;
    try {
      await axios.delete(`/api/agent/${agentId}`, {
        headers: { 'X-CSRF-Token': document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '' }
      });
      showToast('Agent deleted successfully.');
      fetchAgents();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete agent.', 'danger');
    }
  };

  // Derived Analytics Data for Charts
  const metrics = useMemo(() => {
    return analytics?.summary || { totalCalls: 0, connectedCalls: 0, successRate: 0, avgDuration: 0 };
  }, [analytics]);

  const trendsChartData = useMemo(() => {
    const dailyTrends = analytics?.dailyTrends || [];
    const labels = dailyTrends.map(d => d.label);
    return {
      labels,
      datasets: [
        {
          label: 'Total Calls Dials',
          data: dailyTrends.map(d => d.callsMade),
          borderColor: '#FF6B00',
          backgroundColor: 'rgba(255, 107, 0, 0.05)',
          tension: 0.35,
          borderWidth: 2.5,
          pointRadius: 4,
          pointBackgroundColor: '#FF6B00',
        },
        {
          label: 'Connected Calls',
          data: dailyTrends.map(d => d.connected),
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.05)',
          tension: 0.35,
          borderWidth: 2.5,
          pointRadius: 4,
          pointBackgroundColor: '#10b981',
        }
      ]
    };
  }, [analytics]);

  const outcomesChartData = useMemo(() => {
    const dist = analytics?.statusDistribution || { CONNECTED: 0, BUSY: 0, NO_ANSWER: 0, FAILED: 0, CANCELED: 0, FAILED_DND: 0, INITIATED: 0 };

    const mapping = [
      { key: 'CONNECTED', label: 'Connected', color: '#10b981' },
      { key: 'BUSY', label: 'Busy', color: '#EE5C06' },
      { key: 'NO_ANSWER', label: 'No Answer', color: '#3b82f6' },
      { key: 'FAILED', label: 'Failed', color: '#ef4444' },
      { key: 'FAILED_DND', label: 'Failed (DND)', color: '#ec4899' },
      { key: 'CANCELED', label: 'Canceled', color: '#6b7280' },
      { key: 'INITIATED', label: 'Initiated', color: '#06b6d4' }
    ].filter(m => (dist[m.key] || 0) > 0);

    return {
      labels: mapping.map(m => m.label),
      datasets: [
        {
          data: mapping.map(m => dist[m.key] || 0),
          backgroundColor: mapping.map(m => m.color),
          borderWidth: 2,
          borderColor: '#ffffff'
        }
      ]
    };
  }, [analytics]);

  const endReasonsChartData = useMemo(() => {
    const labels = endReasons.map(r => r.reason.replace(/_/g, ' '));
    const data = endReasons.map(r => r.count);

    return {
      labels,
      datasets: [
        {
          label: 'Call End Reason Count',
          data,
          backgroundColor: 'rgba(139, 92, 246, 0.75)',
          borderColor: '#8b5cf6',
          borderWidth: 1.5,
          borderRadius: 8,
          barThickness: 20
        }
      ]
    };
  }, [endReasons]);

  const denialReasonsChartData = useMemo(() => {
    const labels = denialReasons.map(r => r.reason.length > 25 ? r.reason.slice(0, 22) + '...' : r.reason);
    const data = denialReasons.map(r => r.count);

    return {
      labels,
      datasets: [
        {
          label: 'Denial Reason Count',
          data,
          backgroundColor: 'rgba(245, 158, 11, 0.75)',
          borderColor: '#f59e0b',
          borderWidth: 1.5,
          borderRadius: 8,
          barThickness: 20
        }
      ]
    };
  }, [denialReasons]);

  // Format a date/time value into a clean, readable string (e.g. "16 Jul 2026, 06:11 PM")
  const formatDateTime = (value) => {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  // Filtered agents for the Super Administrator / ORG Admin Telephony Agents table.
  // Filtering runs entirely on already-loaded data (no API calls / reloads).
  const filteredAgents = useMemo(() => {
    if (currentUser?.role !== 'SUPERADMIN' && currentUser?.role !== 'ADMIN') return agents;

    return agents.filter(a => {
      if (agentNameFilter.trim()) {
        const nameMatch = (a.agent_name || '').toLowerCase().includes(agentNameFilter.trim().toLowerCase());
        if (!nameMatch) return false;
      }

      if (agentMappedUserFilter.trim()) {
        if (!a.user || !a.user.email) return false;
        const userEmailMatch = a.user.email.toLowerCase().includes(agentMappedUserFilter.trim().toLowerCase());
        if (!userEmailMatch) return false;
      }

      if (dateFilterFrom || dateFilterTo) {
        const rawDate = dateFilterField === 'created' ? a.created_at : a.updated_at;
        if (!rawDate) return false;
        const dateStr = new Date(rawDate).toLocaleDateString('en-CA'); // YYYY-MM-DD
        if (dateFilterFrom && dateStr < dateFilterFrom) return false;
        if (dateFilterTo && dateStr > dateFilterTo) return false;
      }

      return true;
    });
  }, [agents, agentNameFilter, agentMappedUserFilter, dateFilterField, dateFilterFrom, dateFilterTo, currentUser]);

  // Automatically trigger server-side search/filter and reset to Page 1 when filters change
  useEffect(() => {
    if (activeTab === 'agents') {
      const timer = setTimeout(() => {
        setAgentPage(1);
        fetchAgents(1, agentLimit);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [agentNameFilter, agentMappedUserFilter, dateFilterField, dateFilterFrom, dateFilterTo]);

  const handleClearAgentFilters = () => {
    setAgentNameFilter('');
    setAgentMappedUserFilter('');
    setDateFilterField('created');
    setDateFilterFrom('');
    setDateFilterTo('');
    setAgentDateRange('All');
    setDateFilterDropdownOpen(false);
    setAgentPage(1);
    fetchAgents(1, agentLimit, { agentName: '', mappedUser: '', dateField: 'created', dateFrom: '', dateTo: '' });
  };

  const hasActiveAgentFilters =
    agentNameFilter.trim() !== '' ||
    agentMappedUserFilter.trim() !== '' ||
    dateFilterFrom !== '' ||
    dateFilterTo !== '';

  // const hasActiveAgentFilters = agentNameFilter.trim() !== '' || agentMappedUserFilter.trim() !== '' || agentCreatedDateFilter !== '' || agentUpdatedDateFilter !== '';

  return (
    <div className="dashboard-page-container">
      {/* Toast Notification */}
      {toast.message && (
        <div className={`alert alert-${toast.type} position-fixed top-3 end-3 shadow-lg`} style={{ zIndex: 1100, borderRadius: '12px', right: '20px', top: '20px' }} role="alert">
          {toast.message}
        </div>
      )}

      {/* TAB CONTENTS: ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="animate-fade-in">
          {/* Top filter row */}
          <div className="filter-panel mb-3 d-flex flex-wrap align-items-end gap-2" style={{ background: 'hsl(var(--surface))' }}>
            <div className="filter-group m-0" style={{ minWidth: '140px' }}>
              <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem' }}>Time Interval</label>
              <CustomDropdown
                value={dateRange}
                onChange={handleDateRangeChange}
                options={[
                  { id: 'Today', name: 'Today' },
                  { id: 'Last7Days', name: 'Last 7 Days' },
                  { id: 'Last30Days', name: 'Last 30 Days' },
                  { id: 'ThisMonth', name: 'This Month' },
                  { id: 'Custom', name: 'Custom Range' }
                ]}
              />
            </div>

            {dateRange === 'Custom' && (
              <>
                <div className="filter-group m-0">
                  <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem' }}>Start Date</label>
                  <input
                    type="date"
                    className="form-control"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', width: '130px', border: '1px solid hsl(var(--border))' }}
                  />
                </div>
                <div className="filter-group m-0">
                  <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem' }}>End Date</label>
                  <input
                    type="date"
                    className="form-control"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', width: '130px', border: '1px solid hsl(var(--border))' }}
                  />
                </div>
                <button
                  className="glass-btn-primary d-inline-flex align-items-center justify-content-center"
                  onClick={handleApplyCustomRange}
                  style={{ height: '32px', borderRadius: '6px', fontSize: '0.78rem', padding: '0 12px', fontWeight: '600' }}
                >
                  Apply
                </button>
              </>
            )}
          </div>

          {/* High level KPI summary blocks */}
          <div className="row g-3 mb-4">
            <div className="col-md-3 col-6">
              <div className="metric-card p-3 d-flex align-items-center gap-3 theme-orange">
                <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(255, 107, 0, 0.05)', color: '#FF6B00', flexShrink: 0 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                  </svg>
                </div>
                <div>
                  <h3 className="mb-0 text-dark" style={{ fontWeight: 800, fontSize: '1.2rem', lineHeight: 1.2 }}>{users.length}</h3>
                  <span className="text-secondary small" style={{ fontSize: '0.7rem', fontWeight: 600 }}>Total Users</span>
                </div>
              </div>
            </div>

            <div className="col-md-3 col-6">
              <div className="metric-card p-3 d-flex align-items-center gap-3 theme-purple">
                <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(139, 92, 246, 0.05)', color: '#8b5cf6', flexShrink: 0 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect>
                    <path d="M8 21V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v16"></path>
                  </svg>
                </div>
                <div>
                  <h3 className="mb-0 text-dark" style={{ fontWeight: 800, fontSize: '1.2rem', lineHeight: 1.2 }}>{agents.length}</h3>
                  <span className="text-secondary small" style={{ fontSize: '0.7rem', fontWeight: 600 }}>Active Agents</span>
                </div>
              </div>
            </div>

            <div className="col-md-3 col-6">
              <div className="metric-card p-3 d-flex align-items-center gap-3 theme-cyan">
                <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(6, 182, 212, 0.05)', color: '#06b6d4', flexShrink: 0 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                  </svg>
                </div>
                <div>
                  <h3 className="mb-0 text-dark" style={{ fontWeight: 800, fontSize: '1.2rem', lineHeight: 1.2 }}>{metrics.totalCalls}</h3>
                  <span className="text-secondary small" style={{ fontSize: '0.7rem', fontWeight: 600 }}>Total Call Attempts</span>
                </div>
              </div>
            </div>

            <div className="col-md-3 col-6">
              <div className="metric-card p-3 d-flex align-items-center gap-3 theme-green">
                <div className="d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.05)', color: '#10b981', flexShrink: 0 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10"></circle>
                    <polyline points="12 6 12 12 16 14"></polyline>
                  </svg>
                </div>
                <div>
                  <h3 className="mb-0 text-dark" style={{ fontWeight: 800, fontSize: '1.2rem', lineHeight: 1.2 }}>{metrics.successRate}%</h3>
                  <span className="text-secondary small" style={{ fontSize: '0.7rem', fontWeight: 600 }}>Success Ratio</span>
                </div>
              </div>
            </div>
          </div>

          {/* Charts visual grid */}
          {loadingAnalytics ? (
            <div className="row g-4">
              <div className="col-md-6"><div className="glass-panel skeleton-card" style={{ height: '300px' }} /></div>
              <div className="col-md-6"><div className="glass-panel skeleton-card" style={{ height: '300px' }} /></div>
            </div>
          ) : metrics.totalCalls === 0 ? (
            <div className="glass-panel p-5 text-center text-secondary">
              No calling activity recorded in this period. Configure campaigns to trigger call flows.
            </div>
          ) : (
            <div className="row g-4">
              <div className="col-lg-8 col-12">
                <div className="glass-panel p-4 d-flex flex-column h-100" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)', minHeight: '350px' }}>
                  <h5 className="mb-3 text-dark" style={{ fontWeight: 700, fontSize: '0.9rem' }}>Call Traffic & Connectivity Trends</h5>
                  <div className="chart-container flex-grow-1" style={{ minHeight: '260px', position: 'relative' }}>
                    <Line data={trendsChartData} options={chartOptionsBase} />
                  </div>
                </div>
              </div>

              <div className="col-lg-4 col-12">
                <div className="glass-panel p-4 d-flex flex-column h-100" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)', minHeight: '350px' }}>
                  <h5 className="mb-3 text-dark" style={{ fontWeight: 700, fontSize: '0.9rem' }}>Dial Outcomes Distribution</h5>
                  <div className="chart-container flex-grow-1 d-flex align-items-center justify-content-center" style={{ minHeight: '260px', position: 'relative' }}>
                    <Doughnut data={outcomesChartData} options={doughnutOptions} />
                  </div>
                </div>
              </div>

              {/* <div className="col-md-6 col-12">
                <div className="glass-panel p-4 d-flex flex-column h-100" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)', minHeight: '320px' }}>
                  <h5 className="mb-3 text-dark" style={{ fontWeight: 700, fontSize: '0.9rem' }}>Call Terminating Reasons</h5>
                  <div className="chart-container flex-grow-1" style={{ minHeight: '240px', position: 'relative' }}>
                    {endReasons.length > 0 ? (
                      <Bar data={endReasonsChartData} options={chartOptionsBase} />
                    ) : (
                      <p className="text-secondary small text-center pt-5">No Call Terminating data available.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="col-md-6 col-12">
                <div className="glass-panel p-4 d-flex flex-column h-100" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)', minHeight: '320px' }}>
                  <h5 className="mb-3 text-dark" style={{ fontWeight: 700, fontSize: '0.9rem' }}>Appointment Booking Denial Reasons</h5>
                  <div className="chart-container flex-grow-1" style={{ minHeight: '240px', position: 'relative' }}>
                    {denialReasons.length > 0 ? (
                      <Bar data={denialReasonsChartData} options={chartOptionsBase} />
                    ) : (
                      <p className="text-secondary small text-center pt-5">No service booking denial reasons logged.</p>
                    )}
                  </div>
                </div> */}
              {/* </div> */}
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENTS: USER MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="glass-panel p-4 animate-fade-in" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)' }}>
          <div className="d-flex justify-content-between align-items-center mb-4">
            <div>
              <h5 className="mb-1 text-dark" style={{ fontWeight: 700 }}>Tenant User Management</h5>
              <p className="text-secondary small mb-0">Control credentialed user profiles who can access this tenant workspace.</p>
            </div>
            <button className="glass-btn-primary py-2 px-3.5" style={{ borderRadius: '10px', fontSize: '0.85rem' }} onClick={openUserCreate}>
              Create User Profile
            </button>
          </div>

          {loadingUsers ? (
            <div className="py-5 text-center"><div className="spinner-border text-primary" /></div>
          ) : (
            <div className="table-responsive">
              <table className="table premium-table align-middle">
                <thead>
                  <tr>
                    <th>Email Address</th>
                    {currentUser?.role === 'SUPERADMIN' && <th>ORG</th>}
                    <th>Security Role</th>
                    <th>Created On</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u.id}>
                      <td className="font-weight-semibold text-dark">{u.email}</td>
                      {currentUser?.role === 'SUPERADMIN' && (
                        <td className="text-secondary small">{u.org?.name || 'Global (None)'}</td>
                      )}
                      <td>
                        <span
                          className={`badge px-2.5 py-1.5 rounded-2 ${u.role === 'SUPERADMIN'
                            ? 'bg-warning-subtle text-warning'
                            : (u.role === 'ADMIN'
                              ? 'bg-danger-subtle text-danger'
                              : 'bg-secondary-subtle text-secondary')
                            }`}
                          style={{ fontSize: '0.725rem', fontWeight: 600 }}
                        >
                          {u.role === 'SUPERADMIN'
                            ? 'Super Administrator'
                            : u.role === 'ADMIN'
                              ? 'ORG Admin'
                              : 'Dealer Agent'}
                        </span>
                      </td>
                      <td className="text-secondary">{new Date(u.created_date).toLocaleDateString()}</td>
                      <td className="text-end">
                        <div className="d-flex justify-content-end gap-2">
                          <button className="btn btn-sm btn-outline-secondary border-0 p-1.5" onClick={() => openUserEdit(u)} style={{ borderRadius: '6px' }} title="Edit user settings">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                              <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                            </svg>
                          </button>
                          <button
                            className="btn btn-sm btn-outline-danger border-0 p-1.5"
                            onClick={() => deleteUser(u.id)}
                            style={{ borderRadius: '6px' }}
                            title="Soft delete user account"
                            disabled={u.id === currentUser?.id}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <polyline points="3 6 5 6 21 6"></polyline>
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                              <line x1="10" y1="11" x2="10" y2="17"></line>
                              <line x1="14" y1="11" x2="14" y2="17"></line>
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && (
                    <tr>
                      <td colSpan={currentUser?.role === 'SUPERADMIN' ? 5 : 4} className="text-center py-4 text-secondary">No user records found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENTS: ORGS MANAGEMENT */}
      {activeTab === 'orgs' && currentUser?.role === 'SUPERADMIN' && (
        <div className="glass-panel p-4 animate-fade-in" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)' }}>
          {selectedOrgId && selectedOemId ? (
            /* Level 2: Users within the selected ORG */
            <div>
              <div className="d-flex justify-content-between align-items-center mb-4 pb-2 border-bottom">
                <div className="d-flex align-items-center gap-3">
                  <button
                    className="btn btn-sm btn-outline-secondary d-flex align-items-center gap-1 py-1.5 px-3"
                    onClick={() => {
                      setSelectedOemId(null);
                      setSelectedOemName('');
                    }}
                    style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <line x1="19" y1="12" x2="5" y2="12"></line>
                      <polyline points="12 19 5 12 12 5"></polyline>
                    </svg>
                    <span>Back to ORGs</span>
                  </button>
                  <div>
                    <h5 className="mb-0 text-dark" style={{ fontWeight: 700 }}>{selectedOemName} Directory</h5>
                    <p className="text-secondary small mb-0">Manage user accounts and access roles for this ORG.</p>
                  </div>
                </div>
                <button
                  className="glass-btn-primary py-2 px-3.5"
                  style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  onClick={openUserCreate}
                >
                  Create User / Admin
                </button>
              </div>

              {loadingUsers ? (
                <div className="py-5 text-center"><div className="spinner-border text-primary" /></div>
              ) : (
                <div className="table-responsive">
                  <table className="table premium-table align-middle">
                    <thead>
                      <tr>
                        <th>Email Address</th>
                        <th>Security Role</th>
                        <th>Created On</th>
                        <th className="text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.filter(u => u.org_id === selectedOemId).map(u => (
                        <tr key={u.id}>
                          <td className="font-weight-semibold text-dark">{u.email}</td>
                          <td>
                            <span
                              className={`badge px-2.5 py-1.5 rounded-2 ${u.role === 'SUPERADMIN'
                                ? 'bg-warning-subtle text-warning'
                                : (u.role === 'ADMIN'
                                  ? 'bg-danger-subtle text-danger'
                                  : 'bg-secondary-subtle text-secondary')
                                }`}
                              style={{ fontSize: '0.725rem', fontWeight: 600 }}
                            >
                              {u.role === 'SUPERADMIN'
                                ? 'Super Administrator'
                                : u.role === 'ADMIN'
                                  ? 'ORG Admin'
                                  : 'Dealer Agent'}
                            </span>
                          </td>
                          <td className="text-secondary">{new Date(u.created_date).toLocaleDateString()}</td>
                          <td className="text-end">
                            <div className="d-flex justify-content-end gap-2">
                              <button className="btn btn-sm btn-outline-secondary border-0 p-1.5" onClick={() => openUserEdit(u)} style={{ borderRadius: '6px' }} title="Edit user settings">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                                  <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                                </svg>
                              </button>
                              <button
                                className="btn btn-sm btn-outline-danger border-0 p-1.5"
                                onClick={() => deleteUser(u.id)}
                                style={{ borderRadius: '6px' }}
                                title="Soft delete user account"
                                disabled={u.id === currentUser?.id}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <polyline points="3 6 5 6 21 6"></polyline>
                                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                  <line x1="10" y1="11" x2="10" y2="17"></line>
                                  <line x1="14" y1="11" x2="14" y2="17"></line>
                                </svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {users.filter(u => u.org_id === selectedOemId).length === 0 && (
                        <tr>
                          <td colSpan="4" className="text-center py-4 text-secondary">No user profiles created for this ORG.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : selectedOrgId ? (
            /* Level 1: ORGs within the selected OEM */
            <div>
              <div className="d-flex justify-content-between align-items-center mb-4 pb-2 border-bottom">
                <div className="d-flex align-items-center gap-3">
                  <button
                    className="btn btn-sm btn-outline-secondary d-flex align-items-center gap-1 py-1.5 px-3"
                    onClick={() => {
                      navigate('/admin/oems');
                    }}
                    style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <line x1="19" y1="12" x2="5" y2="12"></line>
                      <polyline points="12 19 5 12 12 5"></polyline>
                    </svg>
                    <span>Back to OEMs</span>
                  </button>
                  <div>
                    <h5 className="mb-0 text-dark" style={{ fontWeight: 700 }}>{selectedOrgName} ORGs</h5>
                    <p className="text-secondary small mb-0">Create and manage ORGs for this OEM.</p>
                  </div>
                </div>
                <button
                  className="glass-btn-primary py-2 px-3.5"
                  style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  onClick={() => {
                    setCreateOrgForm({ name: '', ratePerMinute: '', expiryDate: '' });
                    setOrgCreateModalOpen(true);
                  }}
                >
                  Create ORG
                </button>
              </div>

              {loadingOrgs ? (
                <div className="py-5 text-center"><div className="spinner-border text-primary" /></div>
              ) : (
                <div className="table-responsive">
                  <table className="table premium-table align-middle">
                    <thead>
                      <tr>
                        <th>ORG Name</th>
                        <th>ORG ID</th>
                        <th>Current Wallet Balance</th>
                        <th>Rate Per Minute</th>
                        <th>Remaining Minutes</th>
                        <th className="text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orgs.map(org => {
                        const isExpired = org.expiryDate && new Date() >= new Date(org.expiryDate);
                        return (
                          <tr key={org.id}>
                            <td>
                              <div className="d-flex flex-column">
                                <div className="d-flex align-items-center">
                                  <span className="font-weight-semibold text-dark">{org.name}</span>
                                  <span
                                    className={`badge px-2 py-1 ms-2 rounded-2 ${isExpired ? 'bg-danger-subtle text-danger' : 'bg-success-subtle text-success'}`}
                                    style={{ fontSize: '0.7rem', fontWeight: 600 }}
                                  >
                                    {isExpired ? 'Inactive' : 'Active'}
                                  </span>
                                </div>
                                <span className="text-muted small mt-1" style={{ fontSize: '0.75rem' }}>
                                  Expiry: {org.expiryDate ? new Date(org.expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' }) : 'N/A'}
                                </span>
                              </div>
                            </td>
                            <td className="text-secondary small font-monospace">{org.id}</td>
                            <td className="text-secondary fw-semibold">₹{org.walletAmount?.toFixed(2) ?? '0.00'}</td>
                            <td className="text-secondary">₹{org.ratePerMinute?.toFixed(2) ?? '0.00'}/min</td>
                            <td className="text-secondary">{(org.remainingMinutes ?? 0).toFixed(2)} mins</td>
                            <td className="text-end">
                              <div className="d-flex justify-content-end align-items-center gap-2">
                                <button
                                  className="btn btn-sm btn-outline-secondary border-0 p-1.5"
                                  onClick={() => {
                                    setEditingOrg(org);
                                    setEditOrgForm({
                                      name: org.name,
                                      ratePerMinute: org.ratePerMinute ?? 0,
                                      expiryDate: org.expiryDate ? new Date(org.expiryDate).toISOString().split('T')[0] : ''
                                    });
                                    setOrgDetailsEditModalOpen(true);
                                  }}
                                  style={{ borderRadius: '6px' }}
                                  title="Edit ORG Details"
                                >
                                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                                    <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                                  </svg>
                                </button>
                                <button
                                  className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1 py-1.5 px-3"
                                  onClick={() => {
                                    setSelectedOemId(org.id);
                                    setSelectedOemName(org.name);
                                  }}
                                  style={{ borderRadius: '8px', fontSize: '0.8rem', fontWeight: 600 }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                                    <circle cx="9" cy="7" r="4"></circle>
                                    <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                                  </svg>
                                  <span>Manage Dealer</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {orgs.length === 0 && (
                        <tr>
                          <td colSpan="6" className="text-center py-4 text-secondary">No ORGs created for this OEM.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            /* Level 0: OEMs list */
            <div>
              <div className="mb-4">
                <h5 className="mb-1 text-dark" style={{ fontWeight: 700 }}>OEMs Admin</h5>
                <p className="text-secondary small mb-0">Create and manage OEMs to isolate access and group ORGs.</p>
              </div>

              <form onSubmit={handleCreateOem} className="mb-4 d-flex gap-2 align-items-center">
                <input
                  type="text"
                  required
                  className="form-control"
                  value={newOemName}
                  onChange={(e) => setNewOemName(e.target.value)}
                  placeholder="Enter OEM name (e.g. Hero Jaipur)"
                  style={{ borderRadius: '10px', fontSize: '0.85rem', maxWidth: '300px' }}
                />
                <button
                  type="submit"
                  disabled={creatingOem}
                  className="glass-btn-primary py-2 px-3.5"
                  style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                >
                  {creatingOem ? 'Creating...' : 'Create OEM'}
                </button>
              </form>

              {loadingOems ? (
                <div className="py-5 text-center"><div className="spinner-border text-primary" /></div>
              ) : (
                <div className="table-responsive">
                  <table className="table premium-table align-middle">
                    <thead>
                      <tr>
                        <th>OEM Name</th>
                        <th>ID / Token</th>
                        <th>Created On</th>
                        <th className="text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {oems.map(org => (
                        <tr key={org.id}>
                          <td className="font-weight-semibold text-dark">{org.name}</td>
                          <td className="text-secondary small font-monospace">{org.id}</td>
                          <td className="text-secondary">{new Date(org.created_date).toLocaleDateString()}</td>
                          <td className="text-end">
                            <div className="d-flex justify-content-end align-items-center gap-2">
                              {currentUser?.role === 'SUPERADMIN' && (
                                <button
                                  className="btn btn-sm btn-outline-secondary border-0 p-1.5"
                                  onClick={() => {
                                    setEditingOrg(org);
                                    setEditOrgName(org.name);
                                    setOrgEditModalOpen(true);
                                  }}
                                  style={{ borderRadius: '6px' }}
                                  title="Edit OEM Name"
                                >
                                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                                    <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                                  </svg>
                                </button>
                              )}
                              <button
                                className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1 py-1.5 px-3"
                                onClick={() => {
                                  navigate('/admin/orgs', { state: { oemId: org.id, oemName: org.name } });
                                }}
                                style={{ borderRadius: '8px', fontSize: '0.8rem', fontWeight: 600 }}
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                                  <circle cx="9" cy="7" r="4"></circle>
                                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                                </svg>
                                <span>Manage ORGs</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {oems.length === 0 && (
                        <tr>
                          <td colSpan="4" className="text-center py-4 text-secondary">No ORG records found.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENTS: AGENT MANAGEMENT */}
      {activeTab === 'agents' && (
        <div className="glass-panel p-4 animate-fade-in" style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid rgba(22,22,22,0.05)' }}>
          <div className="d-flex justify-content-between align-items-center mb-4">
            <div>
              <h5 className="mb-1 text-dark" style={{ fontWeight: 700 }}>Telephony Agents</h5>
              <p className="text-secondary small mb-0">Manage provider credentials and call scripts linked to your tenant.</p>
            </div>
            {currentUser?.role === 'SUPERADMIN' && (
              <button className="glass-btn-primary py-2 px-3.5" style={{ borderRadius: '10px', fontSize: '0.85rem' }} onClick={openAgentCreate}>
                Create Agent
              </button>
            )}
          </div>

          {/* Filter Section: Super Administrator / ORG Admin - Telephony Agents only */}
          {(currentUser?.role === 'SUPERADMIN' || currentUser?.role === 'ADMIN') && (
            <div className="filter-panel mb-4 d-flex flex-wrap align-items-end gap-2 p-3" style={{ background: 'rgba(22, 22, 22, 0.015)', borderRadius: '12px', border: '1px solid rgba(22,22,22,0.06)' }}>
              <div className="filter-group m-0" style={{ minWidth: '220px', flex: '1 1 220px' }}>
                <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem' }}>Agent Name</label>
                <input
                  type="text"
                  className="form-control"
                  value={agentNameFilter}
                  onChange={(e) => setAgentNameFilter(e.target.value)}
                  placeholder="Search by agent name..."
                  style={{ height: '34px', borderRadius: '8px', fontSize: '0.8rem', border: '1px solid hsl(var(--border))' }}
                />
              </div>

              <div className="filter-group m-0" style={{ minWidth: '220px', flex: '1 1 220px' }}>
                <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem' }}>Mapped User</label>
                <input
                  type="text"
                  className="form-control"
                  value={agentMappedUserFilter}
                  onChange={(e) => setAgentMappedUserFilter(e.target.value)}
                  placeholder="Search by mapped user..."
                  style={{ height: '34px', borderRadius: '8px', fontSize: '0.8rem', border: '1px solid hsl(var(--border))' }}
                />
              </div>

              {/* Single Date Filter: field selector dropdown + range calendar */}
              <div className="filter-group m-0 position-relative" style={{ minWidth: '230px' }}>
                <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem' }}>Date Filter</label>
                <CustomDropdown
                  value={agentDateRange}
                  onChange={(val) => {
                    setAgentDateRange(val);
                    setAgentPage(1);
                    if (val === 'Custom') {
                      setDateFilterDropdownOpen(true);
                    } else {
                      setDateFilterDropdownOpen(false);
                      const { from, to } = getAgentPresetDates(val);
                      setDateFilterFrom(from);
                      setDateFilterTo(to);
                    }
                  }}
                  options={[
                    { id: 'All', name: 'All Time' },
                    { id: 'Today', name: 'Today' },
                    { id: 'Last7Days', name: 'Last 7 Days' },
                    { id: 'Last30Days', name: 'Last 30 Days' },
                    { id: 'ThisMonth', name: 'This Month' },
                    { id: 'Custom', name: 'Custom Range' }
                  ]}
                />

                {dateFilterDropdownOpen && agentDateRange === 'Custom' && (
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
                      {/* Field selector: Created vs Updated */}
                      <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>FILTER BY</label>
                      <div className="d-flex gap-2 mb-3">
                        <button
                          type="button"
                          className={`btn btn-sm flex-fill ${dateFilterField === 'created' ? 'glass-btn-primary' : 'btn-outline-secondary'}`}
                          onClick={() => setDateFilterField('created')}
                          style={{ borderRadius: '6px', fontSize: '0.75rem' }}
                        >
                          Created Date
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm flex-fill ${dateFilterField === 'updated' ? 'glass-btn-primary' : 'btn-outline-secondary'}`}
                          onClick={() => setDateFilterField('updated')}
                          style={{ borderRadius: '6px', fontSize: '0.75rem' }}
                        >
                          Updated Date
                        </button>
                      </div>

                      {/* Range calendar */}
                      <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>FROM</label>
                      <input
                        type="date"
                        className="form-control mb-2"
                        value={dateFilterFrom}
                        max={dateFilterTo || undefined}
                        onChange={(e) => { setDateFilterFrom(e.target.value); setAgentPage(1); }}
                        style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem', border: '1px solid hsl(var(--border))' }}
                      />
                      <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>TO</label>
                      <input
                        type="date"
                        className="form-control mb-2"
                        value={dateFilterTo}
                        min={dateFilterFrom || undefined}
                        onChange={(e) => { setDateFilterTo(e.target.value); setAgentPage(1); }}
                        style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem', border: '1px solid hsl(var(--border))' }}
                      />

                      <div className="d-flex justify-content-between mt-1 pt-1 border-top">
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
                          className="glass-btn-primary"
                          onClick={() => setDateFilterDropdownOpen(false)}
                          style={{ borderRadius: '6px', fontSize: '0.75rem', padding: '4px 14px' }}
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {hasActiveAgentFilters && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                  onClick={handleClearAgentFilters}
                  style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem', padding: '0 12px', fontWeight: 600 }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Clear Filters
                </button>
              )}

              <div className="ms-auto text-secondary small" style={{ fontSize: '0.72rem', fontWeight: 600, paddingBottom: '6px' }}>
                Showing {agents.length} of {totalAgentsCount} agents
              </div>
            </div>
          )}

          {loadingAgents ? (
            <div className="py-5 text-center"><div className="spinner-border text-primary" /></div>
          ) : (
            <>
              <div className="table-responsive">
                <table className="table premium-table align-middle">
                  <thead>
                    <tr>
                      <th>Agent Name</th>
                      <th>Description</th>
                      <th>Mapped User</th>
                      {(currentUser?.role === 'SUPERADMIN' || currentUser?.role === 'ADMIN') && <th>Created At</th>}
                      {(currentUser?.role === 'SUPERADMIN' || currentUser?.role === 'ADMIN') && <th>Updated At</th>}
                      {currentUser?.role === 'SUPERADMIN' && <th className="text-end">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {agents.map(a => (
                      <tr key={a.id}>
                        <td className="font-weight-semibold text-dark">{a.agent_name}</td>
                        <td className="text-secondary" style={{ fontSize: '0.8rem' }}>
                          {a.description ? a.description : <span className="text-muted small">No description</span>}
                        </td>
                        <td className="text-secondary" style={{ fontSize: '0.825rem' }}>
                          {a.user ? a.user.email : <span className="text-muted small">Unassigned</span>}
                        </td>
                        {(currentUser?.role === 'SUPERADMIN' || currentUser?.role === 'ADMIN') && (
                          <td className="text-secondary" style={{ fontSize: '0.8rem' }}>{formatDateTime(a.created_at)}</td>
                        )}
                        {(currentUser?.role === 'SUPERADMIN' || currentUser?.role === 'ADMIN') && (
                          <td className="text-secondary" style={{ fontSize: '0.8rem' }}>{formatDateTime(a.updated_at)}</td>
                        )}
                        {currentUser?.role === 'SUPERADMIN' && (
                          <td className="text-end">
                            <div className="d-flex justify-content-end gap-2">
                              <button className="btn btn-sm btn-outline-secondary border-0 p-1.5" onClick={() => openAgentEdit(a)} style={{ borderRadius: '6px' }} title="Update agent configurations">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                                  <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                                </svg>
                              </button>
                              <button className="btn btn-sm btn-outline-primary border-0 p-1.5" onClick={() => openAgentDuplicate(a)} style={{ borderRadius: '6px' }} title="Duplicate this agent as a new agent">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                                </svg>
                              </button>
                              <button className="btn btn-sm btn-outline-danger border-0 p-1.5" onClick={() => deleteAgent(a.id)} style={{ borderRadius: '6px' }} title="Deactivate/Delete agent">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <polyline points="3 6 5 6 21 6"></polyline>
                                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                  <line x1="10" y1="11" x2="10" y2="17"></line>
                                  <line x1="14" y1="11" x2="14" y2="17"></line>
                                </svg>
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                    {agents.length === 0 && (
                      <tr>
                        <td colSpan={currentUser?.role === 'SUPERADMIN' ? 6 : (currentUser?.role === 'ADMIN' ? 5 : 3)} className="text-center py-4 text-secondary">
                          {hasActiveAgentFilters
                            ? 'No agents match the selected filters.'
                            : 'No telephony agents configured.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={agentPage}
                totalPages={totalAgentPages}
                totalItemsCount={totalAgentsCount}
                itemsPerPage={agentLimit}
                onPageChange={(page) => {
                  setAgentPage(page);
                  fetchAgents(page, agentLimit);
                }}
                onItemsPerPageChange={(limit) => {
                  setAgentLimit(limit);
                  setAgentPage(1);
                  fetchAgents(1, limit);
                }}
                itemName="telephony agents"
              />
            </>
          )}
        </div>
      )}

      {/* USER CREATE/EDIT BOOTSTRAP MODAL DIALOG */}
      {userModalOpen && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1050 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px' }}>
            <div className="modal-content border-0 p-3 shadow-lg" style={{ borderRadius: '18px' }}>
              <div className="modal-header border-0 pb-1">
                <h5 className="modal-title font-weight-bold" style={{ fontWeight: 800 }}>
                  {editingUser ? 'Edit User Credentials' : 'Create User Profile'}
                </h5>
                <button type="button" className="btn-close" onClick={() => setUserModalOpen(false)} aria-label="Close"></button>
              </div>
              <form onSubmit={saveUser}>
                <div className="modal-body border-0 py-3">
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Email Address</label>
                    <input
                      type="email"
                      required
                      className="form-control"
                      value={userForm.email}
                      onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                      placeholder="e.g. associate@alpever.com"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>
                      {editingUser ? 'Reset Password (Leave blank to keep current)' : 'Password'}
                    </label>
                    <input
                      type="password"
                      required={!editingUser}
                      className="form-control"
                      value={userForm.password}
                      onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                      placeholder={editingUser ? 'Enter new password if updating' : 'Minimum 8 characters'}
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div className="mb-1">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Security Access Role</label>
                    <select
                      className="form-select"
                      value={userForm.role}
                      onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    >
                      <option value="USER"> Dealer Agent (Campaign Operator)</option>
                      <option value="ADMIN">ORG Admin (Workspace Control)</option>
                      {currentUser?.role === 'SUPERADMIN' && (
                        <option value="SUPERADMIN">Super Administrator (Global Control)</option>
                      )}
                    </select>
                  </div>
                  {currentUser?.role === 'SUPERADMIN' && (
                    <div className="mb-3 mt-3">
                      <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Assign OEM</label>
                      <select
                        className="form-select"
                        value={userForm.org_id || ''}
                        onChange={(e) => setUserForm({ ...userForm, org_id: e.target.value })}
                        style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        disabled={!!selectedOemId}
                      >
                        {!selectedOemId && <option value="">Global (None - Superadmin only)</option>}
                        {orgs.map(org => (
                          <option key={org.id} value={org.id}>{org.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                <div className="modal-footer border-0 pt-1">
                  <button type="button" className="btn btn-light py-2 px-3" style={{ borderRadius: '10px', fontSize: '0.85rem' }} onClick={() => { setUserModalOpen(false); setConfirmRoleModalOpen(false); }}>Cancel</button>
                  <button type="submit" className="glass-btn-primary py-2 px-4" style={{ borderRadius: '10px', fontSize: '0.85rem' }}>Save profile</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION MODAL FOR PROMOTING USER TO SUPERADMIN */}
      {confirmRoleModalOpen && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px' }}>
            <div className="modal-content border-0 p-3 shadow-lg" style={{ borderRadius: '18px' }}>
              <div className="modal-header border-0 pb-1">
                <h5 className="modal-title font-weight-bold" style={{ fontWeight: 800 }}>Confirm Role Change</h5>
                <button type="button" className="btn-close" onClick={() => setConfirmRoleModalOpen(false)} aria-label="Close"></button>
              </div>
              <div className="modal-body border-0 py-3">
                <p className="mb-2 text-dark" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                  Are you sure you want to make this user a Super Administrator?
                </p>
                <p className="mb-0 text-secondary" style={{ fontSize: '0.85rem' }}>
                  This will give the user Super Administrator (Global Control) access.
                </p>
              </div>
              <div className="modal-footer border-0 pt-1">
                <button
                  type="button"
                  className="btn btn-light py-2 px-3"
                  style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  onClick={() => setConfirmRoleModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="glass-btn-primary py-2 px-4"
                  style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  onClick={confirmSaveUser}
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AGENT CREATE/EDIT BOOTSTRAP MODAL DIALOG */}
      {agentModalOpen && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1050 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '980px' }}>
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '18px', overflow: 'hidden' }}>
              <div className="modal-header border-bottom px-4 pt-4 pb-3" style={{ background: '#fafbfc' }}>
                <div className="d-flex align-items-center gap-2">
                  <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'linear-gradient(135deg, #FF6B00 0%, #FF8800 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                      <line x1="12" x2="12" y1="19" y2="22"></line>
                    </svg>
                  </div>
                  <div>
                    <div className="d-flex align-items-center gap-2">
                      <h5 className="modal-title font-weight-bold mb-0" style={{ fontWeight: 800 }}>
                        {editingAgent ? 'Configure Voice Agent' : 'Create Voice Agent'}
                      </h5>
                      <span className="badge" style={{ backgroundColor: 'rgba(255, 107, 0, 0.1)', color: '#FF6B00', fontSize: '0.72rem', fontWeight: 700, borderRadius: '6px', padding: '4px 8px' }}>
                        Vistara AI Provider
                      </span>
                    </div>
                    <p className="text-secondary small mb-0" style={{ fontSize: '0.75rem' }}>
                      Automated 2-way sync: modifications in this builder immediately sync with the voice telephony provider.
                    </p>
                  </div>
                </div>
                <div className="d-flex align-items-center gap-2">
                  {editingAgent && currentUser?.role === 'SUPERADMIN' && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1.5"
                      onClick={openTestCallModal}
                      style={{ borderRadius: '8px', fontWeight: 600, fontSize: '0.8rem', padding: '6px 12px' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                      </svg>
                      Test Call
                    </button>
                  )}
                  <button type="button" className="btn-close" onClick={() => setAgentModalOpen(false)} aria-label="Close"></button>
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="px-4 pt-3 border-bottom bg-white d-flex gap-2">
                <button
                  type="button"
                  className={`btn btn-sm ${agentModalTab === 'settings' ? 'btn-primary' : 'btn-light'}`}
                  onClick={() => setAgentModalTab('settings')}
                  style={{ borderRadius: '8px', fontWeight: 600, fontSize: '0.8rem', padding: '6px 14px' }}
                >
                  1. Core & Telephony
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${agentModalTab === 'prompt' ? 'btn-primary' : 'btn-light'}`}
                  onClick={() => setAgentModalTab('prompt')}
                  style={{ borderRadius: '8px', fontWeight: 600, fontSize: '0.8rem', padding: '6px 14px' }}
                >
                  2. Voice Persona & Instructions
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${agentModalTab === 'parameters' ? 'btn-primary' : 'btn-light'}`}
                  onClick={() => setAgentModalTab('parameters')}
                  style={{ borderRadius: '8px', fontWeight: 600, fontSize: '0.8rem', padding: '6px 14px' }}
                >
                  3. Goals & Call Parameters
                </button>
              </div>

              <form onSubmit={saveAgent}>
                <div className="modal-body p-4" style={{ maxHeight: '68vh', overflowY: 'auto' }}>
                  {/* TAB 1: CORE & TELEPHONY */}
                  {agentModalTab === 'settings' && (
                    <div className="row g-3">
                      <div className="col-md-6">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Agent Display Name *</label>
                        <input
                          type="text"
                          required
                          className="form-control"
                          value={agentForm.agent_name}
                          onChange={(e) => setAgentForm({ ...agentForm, agent_name: e.target.value })}
                          placeholder="e.g. Sales Hyundai (Priya)"
                          style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        />
                      </div>
                      <div className="col-md-6">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Telephony Provider</label>
                        <input
                          type="text"
                          disabled
                          className="form-control bg-light"
                          value="Vistara AI (Active Integration)"
                          style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        />
                      </div>

                      <div className="col-12">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Description</label>
                        <textarea
                          className="form-control"
                          rows="2"
                          value={agentForm.description || ''}
                          onChange={(e) => setAgentForm({ ...agentForm, description: e.target.value })}
                          placeholder="e.g. Hyundai automobile outbound booking verification voice agent"
                          style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        />
                      </div>

                      <div className="col-md-4">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Voice</label>
                        <select
                          className="form-select"
                          value={agentForm.voice || 'meera'}
                          onChange={(e) => setAgentForm({ ...agentForm, voice: e.target.value })}
                          style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        >
                          <option value="meera">Meera (Female Hindi - Natural & Warm)</option>
                          <option value="mishka">Mishka (Female Hindi - Conversational)</option>
                          <option value="aarti">Aarti (Female Hindi - Professional)</option>
                          <option value="rohan">Rohan (Male Hindi - Energetic)</option>
                          <option value="aravind">Aravind (Male Hindi - Executive)</option>
                        </select>
                      </div>

                      <div className="col-md-4">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Primary Language</label>
                        <select
                          className="form-select"
                          value={agentForm.language || 'Hindi'}
                          onChange={(e) => setAgentForm({ ...agentForm, language: e.target.value })}
                          style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        >
                          <option value="Hindi">Hindi (Devanagari)</option>
                          <option value="English">English</option>
                          <option value="Hinglish">Hinglish</option>
                          <option value="Marathi">Marathi</option>
                          <option value="Gujarati">Gujarati</option>
                          <option value="Tamil">Tamil</option>
                          <option value="Telugu">Telugu</option>
                          <option value="Kannada">Kannada</option>
                          <option value="Bengali">Bengali</option>
                          <option value="Punjabi">Punjabi</option>
                        </select>
                      </div>

                      <div className="col-md-4">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Calling Method</label>
                        <select
                          className="form-select"
                          value={agentForm.calling_method || 'traditional'}
                          onChange={(e) => setAgentForm({ ...agentForm, calling_method: e.target.value })}
                          style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        >
                          <option value="traditional">Traditional (Outbound PSTN)</option>
                        </select>
                      </div>

                      <div className="col-md-6">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>
                          Provider Workflow / Agent ID <span className="text-muted">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          className="form-control"
                          value={agentForm.workflow_id || ''}
                          onChange={(e) => setAgentForm({ ...agentForm, workflow_id: e.target.value })}
                          placeholder="Auto-provisioned on Vistara AI if blank"
                          style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        />
                        <div className="text-muted small mt-1" style={{ fontSize: '0.72rem' }}>
                          Leave empty to automatically create a new agent on Vistara AI, or paste an existing agent ID.
                        </div>
                      </div>

                      <div className="col-md-6 position-relative">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Mapped Dealership User</label>
                        <div
                          className="form-select text-start d-flex justify-content-between align-items-center"
                          onClick={() => {
                            if (editingAgent?.user_id) return;
                            setUserDropdownOpen(!userDropdownOpen);
                            setUserSearchQuery('');
                          }}
                          style={{
                            borderRadius: '10px',
                            fontSize: '0.85rem',
                            cursor: editingAgent?.user_id ? 'not-allowed' : 'pointer',
                            backgroundColor: editingAgent?.user_id ? '#e9ecef' : '#fff',
                            opacity: editingAgent?.user_id ? 0.85 : 1,
                            minHeight: '38px'
                          }}
                        >
                          <span className={agentForm.user_id ? 'text-dark' : 'text-muted'}>
                            {users.find(u => u.id === agentForm.user_id)?.email || 'Select User (Unassigned)'}
                          </span>
                          {!editingAgent?.user_id && (
                            <span className="dropdown-caret" style={{ borderTop: '4px solid #6c757d', borderRight: '4px solid transparent', borderLeft: '4px solid transparent', display: 'inline-block', width: 0, height: 0, marginLeft: '5px' }}></span>
                          )}
                        </div>

                        {userDropdownOpen && (
                          <>
                            <div
                              style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setUserDropdownOpen(false);
                              }}
                            />
                            <div
                              className="card border shadow-lg mt-1 p-2 position-absolute w-100"
                              style={{
                                zIndex: 1000,
                                borderRadius: '12px',
                                maxHeight: '250px',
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
                                  placeholder="Search user..."
                                  value={userSearchQuery}
                                  onChange={(e) => setUserSearchQuery(e.target.value)}
                                  autoFocus
                                  style={{ borderRadius: '8px', fontSize: '0.85rem' }}
                                  onClick={(e) => e.stopPropagation()}
                                />
                              </div>
                              <div style={{ overflowY: 'auto', flex: 1, maxHeight: '180px' }}>
                                <div
                                  className="dropdown-item py-2 px-2.5 text-muted"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setAgentForm({ ...agentForm, user_id: '' });
                                    setUserDropdownOpen(false);
                                  }}
                                  style={{ cursor: 'pointer', fontSize: '0.875rem', borderBottom: '1px solid rgba(0, 0, 0, 0.06)' }}
                                >
                                  Select User (Unassigned)
                                </div>
                                {users
                                  .filter(u => (u.email || '').toLowerCase().includes(userSearchQuery.toLowerCase()))
                                  .map(u => (
                                    <div
                                      key={u.id}
                                      className={`dropdown-item py-2 px-2.5 ${u.id === agentForm.user_id ? 'bg-primary text-white' : 'text-dark'}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setAgentForm({ ...agentForm, user_id: u.id });
                                        setUserDropdownOpen(false);
                                      }}
                                      style={{ cursor: 'pointer', fontSize: '0.875rem', borderBottom: '1px solid rgba(0, 0, 0, 0.06)' }}
                                    >
                                      {u.email}
                                    </div>
                                  ))
                                }
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 2: VOICE PERSONA & INSTRUCTIONS */}
                  {agentModalTab === 'prompt' && (
                    <div className="d-flex flex-column gap-3">
                      <div>
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <label className="form-label small text-dark mb-0" style={{ fontWeight: 700 }}>
                            First Message / Opening Line
                          </label>
                          <span className="badge bg-warning-subtle text-warning-emphasis" style={{ fontSize: '0.68rem', fontWeight: 600 }}>
                            Spoken directly as audio
                          </span>
                        </div>
                        <input
                          type="text"
                          className="form-control"
                          value={agentForm.first_message || ''}
                          onChange={(e) => setAgentForm({ ...agentForm, first_message: e.target.value })}
                          placeholder="नमस्ते.. मैं हुंडई से प्रिया बोल रही हूँ। आपकी कार बुकिंग को लेकर बस दो मिनट बात हो सकती है?"
                          style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        />
                        <div className="text-secondary small mt-1" style={{ fontSize: '0.73rem' }}>
                          ⚠️ <strong>Vistara Rule:</strong> Do NOT put <code className="text-dark">{'{{tokens}}'}</code> in the first message. It is converted to audio immediately by TTS.
                        </div>
                      </div>

                      <div>
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <label className="form-label small text-dark mb-0" style={{ fontWeight: 700 }}>
                            System Instruction (Agent Persona & Master Script)
                          </label>
                          <span className="text-muted small" style={{ fontSize: '0.72rem' }}>
                            Full 10-section instructions for Priya / Agent
                          </span>
                        </div>
                        <textarea
                          className="form-control font-monospace"
                          rows="14"
                          value={agentForm.system_instruction || ''}
                          onChange={(e) => setAgentForm({ ...agentForm, system_instruction: e.target.value })}
                          placeholder="# PRIYA — Booking & Delivery Verification Voice Agent&#10;&#10;## 1. Identity & Persona&#10;You are Priya, a customer care executive calling on behalf of Hyundai...&#10;&#10;## 2. Language & Speech Rules&#10;Speak in natural Devanagari Hindi..."
                          style={{ borderRadius: '10px', fontSize: '0.82rem', lineHeight: '1.45', backgroundColor: '#fafbfc' }}
                        />
                        <div className="text-secondary small mt-1" style={{ fontSize: '0.73rem' }}>
                          Placeholders like <code className="text-dark">{'{{customer_name}}'}</code>, <code className="text-dark">{'{{vehicle_model}}'}</code> are dynamically injected at call time.
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: GOALS & CALL PARAMETERS */}
                  {agentModalTab === 'parameters' && (
                    <div className="d-flex flex-column gap-3">
                      <div className="row g-3 p-3 bg-light rounded-3 border">
                        <div className="col-md-6">
                          <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Goal Parameter Key</label>
                          <input
                            type="text"
                            className="form-control"
                            value={agentForm.goal_key || ''}
                            onChange={(e) => setAgentForm({ ...agentForm, goal_key: e.target.value.trim() })}
                            placeholder="e.g. Booking Confirmed"
                            style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                          />
                        </div>
                        <div className="col-md-6">
                          <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Goal Success Value</label>
                          <input
                            type="text"
                            className="form-control"
                            value={agentForm.goal_value || ''}
                            onChange={(e) => setAgentForm({ ...agentForm, goal_value: e.target.value })}
                            placeholder="e.g. Yes"
                            style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                          />
                        </div>
                      </div>

                      <div className="border rounded-3 p-3 bg-white">
                        <div className="d-flex justify-content-between align-items-center mb-2">
                          <div>
                            <h6 style={{ fontWeight: 800, fontSize: '0.875rem', margin: 0 }} className="text-dark">Dynamic Call Variables</h6>
                            <span className="text-secondary" style={{ fontSize: '0.72rem' }}>Mapped fields injected into call script & webhook results.</span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary d-flex align-items-center gap-1"
                            onClick={handleAddParameter}
                            style={{ fontSize: '0.75rem', borderRadius: '6px', padding: '4px 10px' }}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <line x1="12" y1="5" x2="12" y2="19"></line>
                              <line x1="5" y1="12" x2="19" y2="12"></line>
                            </svg>
                            Add Field
                          </button>
                        </div>

                        <div className="table-responsive border rounded-2" style={{ maxHeight: '280px', overflowY: 'auto' }}>
                          <table className="table table-sm align-middle mb-0" style={{ fontSize: '0.8rem' }}>
                            <thead className="bg-light sticky-top">
                              <tr>
                                <th style={{ width: '28%', fontWeight: 700, padding: '6px' }} className="text-secondary small">Display Label</th>
                                <th style={{ width: '28%', fontWeight: 700, padding: '6px' }} className="text-secondary small">Variable Key</th>
                                <th style={{ width: '14%', fontWeight: 700, padding: '6px' }} className="text-center text-secondary small">Required</th>
                                <th style={{ width: '20%', fontWeight: 700, padding: '6px' }} className="text-secondary small">DB Field</th>
                                <th style={{ width: '10%', fontWeight: 700, padding: '6px' }} className="text-center text-secondary small">Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {Array.isArray(agentForm.parameters) && agentForm.parameters.map((param, index) => {
                                const isSystem = index === 0 || index === 1;
                                return (
                                  <tr key={param.key || `param-${index}`}>
                                    <td style={{ padding: '4px' }}>
                                      <input
                                        type="text"
                                        required
                                        className="form-control form-control-sm"
                                        value={param.label}
                                        onChange={(e) => handleUpdateParameter(index, 'label', e.target.value)}
                                        placeholder="e.g. Vehicle Model"
                                        style={{ borderRadius: '6px', fontSize: '0.75rem' }}
                                      />
                                    </td>
                                    <td style={{ padding: '4px' }}>
                                      <input
                                        type="text"
                                        required
                                        disabled={isSystem}
                                        className="form-control form-control-sm font-monospace"
                                        value={param.key}
                                        onChange={(e) => handleUpdateParameter(index, 'key', e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                                        placeholder="e.g. vehicle_model"
                                        style={{ borderRadius: '6px', fontSize: '0.725rem' }}
                                      />
                                    </td>
                                    <td style={{ padding: '4px' }} className="text-center">
                                      <input
                                        type="checkbox"
                                        disabled={isSystem}
                                        className="form-check-input m-0"
                                        checked={param.required === true || param.required === 'true'}
                                        onChange={(e) => handleUpdateParameter(index, 'required', e.target.checked)}
                                        style={{ cursor: 'pointer' }}
                                      />
                                    </td>
                                    <td style={{ padding: '4px' }}>
                                      <select
                                        disabled={isSystem}
                                        className="form-select form-select-sm"
                                        value={param.db_field || ''}
                                        onChange={(e) => handleUpdateParameter(index, 'db_field', e.target.value || undefined)}
                                        style={{ borderRadius: '6px', fontSize: '0.725rem' }}
                                      >
                                        <option value="">None</option>
                                        <option value="name">Name</option>
                                        <option value="number">Number</option>
                                      </select>
                                    </td>
                                    <td style={{ padding: '4px' }} className="text-center">
                                      <button
                                        type="button"
                                        disabled={isSystem}
                                        className="btn btn-sm btn-outline-danger border-0 p-1"
                                        onClick={() => handleRemoveParameter(index)}
                                        style={{ borderRadius: '6px' }}
                                      >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                          <polyline points="3 6 5 6 21 6"></polyline>
                                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                        </svg>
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
                </div>

                <div className="modal-footer border-top bg-light px-4 py-3 d-flex justify-content-between">
                  <div className="text-muted small" style={{ fontSize: '0.75rem' }}>
                    {agentForm.workflow_id ? `Provider Agent: ${agentForm.workflow_id}` : 'Will be automatically created at Vistara AI'}
                  </div>
                  <div className="d-flex gap-2">
                    <button type="button" className="btn btn-light py-2 px-3" style={{ borderRadius: '10px', fontSize: '0.85rem' }} onClick={() => setAgentModalOpen(false)}>
                      Cancel
                    </button>
                    <button type="submit" className="glass-btn-primary py-2 px-4" style={{ borderRadius: '10px', fontSize: '0.85rem' }}>
                      {editingAgent ? 'Save & Sync with Provider' : 'Create & Provision Agent'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {testCallModalOpen && editingAgent && currentUser?.role === 'SUPERADMIN' && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px' }}>
            <div className="modal-content border-0 p-3 shadow-lg" style={{ borderRadius: '18px' }}>
              <div className="modal-header border-0 pb-1">
                <div>
                  <h5 className="modal-title font-weight-bold mb-1" style={{ fontWeight: 800 }}>Test Call</h5>
                  <div className="small text-secondary">{editingAgent.agent_name}</div>
                </div>
                <button type="button" className="btn-close" onClick={closeTestCallModal} disabled={testCalling} aria-label="Close"></button>
              </div>
              <form onSubmit={submitTestCall}>
                <div className="modal-body border-0 py-3" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Mobile Number</label>
                    <input
                      type="tel"
                      required
                      autoFocus
                      className="form-control"
                      value={testCallForm.mobile_number}
                      onChange={(e) => setTestCallForm({ ...testCallForm, mobile_number: e.target.value })}
                      placeholder="e.g. +919876543210"
                      disabled={testCalling}
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Customer Name <span className="text-muted">(Optional)</span></label>
                    <input
                      type="text"
                      className="form-control"
                      value={testCallForm.customer_name}
                      onChange={(e) => setTestCallForm({ ...testCallForm, customer_name: e.target.value })}
                      disabled={testCalling}
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                  {agentTestParameters.map((param, idx) => {
                    return (
                      <div key={param.key || `test-param-${idx}`} className="mb-3">
                        <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>
                          {param.label || param.key} <span className="text-muted">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          className="form-control"
                          value={testCallForm[param.key] || ''}
                          onChange={(e) => setTestCallForm({ ...testCallForm, [param.key]: e.target.value })}
                          placeholder={`Enter ${param.label || param.key}`}
                          disabled={testCalling}
                          style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="modal-footer border-0 pt-1">
                  <button type="button" className="btn btn-light py-2 px-3" onClick={closeTestCallModal} disabled={testCalling} style={{ borderRadius: '10px', fontSize: '0.85rem' }}>Cancel</button>
                  <button type="submit" className="glass-btn-primary py-2 px-4" disabled={testCalling} style={{ borderRadius: '10px', fontSize: '0.85rem' }}>
                    {testCalling ? 'Calling...' : 'Call'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* EDIT ORG NAME MODAL DIALOG */}
      {orgEditModalOpen && editingOrg && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1050 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px' }}>
            <div className="modal-content border-0 p-3 shadow-lg" style={{ borderRadius: '18px' }}>
              <div className="modal-header border-0 pb-1">
                <h5 className="modal-title font-weight-bold" style={{ fontWeight: 800 }}>
                  Edit OEM Name
                </h5>
                <button type="button" className="btn-close" onClick={() => { setOrgEditModalOpen(false); setEditingOrg(null); }} aria-label="Close"></button>
              </div>
              <form onSubmit={handleUpdateOrgName}>
                <div className="modal-body border-0 py-3">
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>OEM Name</label>
                    <input
                      type="text"
                      required
                      className="form-control"
                      value={editOrgName}
                      onChange={(e) => setEditOrgName(e.target.value)}
                      placeholder="Enter new OEM name"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>
                <div className="modal-footer border-0 pt-1">
                  <button type="button" className="btn btn-light py-2 px-3" style={{ borderRadius: '10px', fontSize: '0.85rem' }} onClick={() => { setOrgEditModalOpen(false); setEditingOrg(null); }}>Cancel</button>
                  <button type="submit" className="glass-btn-primary py-2 px-4" disabled={updatingOrg} style={{ borderRadius: '10px', fontSize: '0.85rem' }}>
                    {updatingOrg ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* CREATE ORG MODAL DIALOG */}
      {orgCreateModalOpen && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1050 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px' }}>
            <div className="modal-content border-0 p-3 shadow-lg" style={{ borderRadius: '18px' }}>
              <div className="modal-header border-0 pb-1">
                <h5 className="modal-title font-weight-bold" style={{ fontWeight: 800 }}>
                  Create ORG
                </h5>
                <button type="button" className="btn-close" onClick={() => setOrgCreateModalOpen(false)} aria-label="Close"></button>
              </div>
              <form onSubmit={handleCreateOrg}>
                <div className="modal-body border-0 py-3">
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>ORG Name</label>
                    <input
                      type="text"
                      required
                      className="form-control"
                      value={createOrgForm.name}
                      onChange={(e) => setCreateOrgForm({ ...createOrgForm, name: e.target.value })}
                      placeholder="e.g. Hero MotoCorp"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Rate Per Minute (₹)</label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      className="form-control"
                      value={createOrgForm.ratePerMinute}
                      onChange={(e) => setCreateOrgForm({ ...createOrgForm, ratePerMinute: e.target.value })}
                      placeholder="e.g. 2.50"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Expiry Date</label>
                    <input
                      type="date"
                      required
                      className="form-control"
                      value={createOrgForm.expiryDate}
                      onChange={(e) => setCreateOrgForm({ ...createOrgForm, expiryDate: e.target.value })}
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>
                <div className="modal-footer border-0 pt-1">
                  <button type="button" className="btn btn-light py-2 px-3" style={{ borderRadius: '10px', fontSize: '0.85rem' }} onClick={() => setOrgCreateModalOpen(false)}>Cancel</button>
                  <button type="submit" className="glass-btn-primary py-2 px-4" disabled={creatingOrg} style={{ borderRadius: '10px', fontSize: '0.85rem' }}>
                    {creatingOrg ? 'Creating...' : 'Create'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* EDIT ORG DETAILS MODAL DIALOG */}
      {orgDetailsEditModalOpen && editingOrg && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1050 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px' }}>
            <div className="modal-content border-0 p-3 shadow-lg" style={{ borderRadius: '18px' }}>
              <div className="modal-header border-0 pb-1">
                <h5 className="modal-title font-weight-bold" style={{ fontWeight: 800 }}>
                  Edit ORG Details
                </h5>
                <button type="button" className="btn-close" onClick={() => { setOrgDetailsEditModalOpen(false); setEditingOrg(null); }} aria-label="Close"></button>
              </div>
              <form onSubmit={handleUpdateOrgDetails}>
                <div className="modal-body border-0 py-3">
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>ORG Name</label>
                    <input
                      type="text"
                      required
                      className="form-control"
                      value={editOrgForm.name}
                      onChange={(e) => setEditOrgForm({ ...editOrgForm, name: e.target.value })}
                      placeholder="e.g. Hero MotoCorp"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Rate Per Minute (₹)</label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      className="form-control"
                      value={editOrgForm.ratePerMinute}
                      onChange={(e) => setEditOrgForm({ ...editOrgForm, ratePerMinute: e.target.value })}
                      placeholder="e.g. 2.50"
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small text-secondary" style={{ fontWeight: 600 }}>Expiry Date</label>
                    <input
                      type="date"
                      required
                      className="form-control"
                      value={editOrgForm.expiryDate}
                      onChange={(e) => setEditOrgForm({ ...editOrgForm, expiryDate: e.target.value })}
                      style={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>
                <div className="modal-footer border-0 pt-1">
                  <button type="button" className="btn btn-light py-2 px-3" style={{ borderRadius: '10px', fontSize: '0.85rem' }} onClick={() => { setOrgDetailsEditModalOpen(false); setEditingOrg(null); }}>Cancel</button>
                  <button type="submit" className="glass-btn-primary py-2 px-4" disabled={updatingOrg} style={{ borderRadius: '10px', fontSize: '0.85rem' }}>
                    {updatingOrg ? 'Saving...' : 'Save'}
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

export default AdminPanel;
