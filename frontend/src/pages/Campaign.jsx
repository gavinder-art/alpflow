import { useEffect, useState, useRef, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Modal, Spinner, Alert, OverlayTrigger, Popover } from 'react-bootstrap';
import * as XLSX from 'xlsx';
import { CAMPAIGN_STATUS, AGENT_USE_CASES, AGENT_OEMS } from '../config/constants';
import { formatExcelDate } from '../utils/date';
import Pagination from '../components/Pagination';
import SearchableDropdown from '../components/SearchableDropdown';
import CustomDropdown from '../components/CustomDropdown';

const renderRetryPopover = (item) => {
  if (item.workflow_enabled) {
    return (
      <Popover id={`retry-popover-${item.id}`} className="campaign-retry-popover border-0">
        <div className="campaign-retry-popover-card">
          <div className="popover-header-compact d-flex align-items-center justify-content-between">
            <span className="popover-title-text">Workflow Retries</span>
            <span className="popover-count-text">Node Config</span>
          </div>
          <div className="text-secondary" style={{ fontSize: '0.72rem', lineHeight: 1.4, padding: '2px 4px' }}>
            Retries are configured inside assigned workflow nodes.
          </div>
        </div>
      </Popover>
    );
  }

  if (!item.retry_enabled) {
    return (
      <Popover id={`retry-popover-${item.id}`} className="campaign-retry-popover border-0">
        <div className="campaign-retry-popover-card">
          <div className="popover-header-compact d-flex align-items-center justify-content-between">
            <span className="popover-title-text">Retry Schedule</span>
            <span className="text-muted" style={{ fontSize: '0.68rem' }}>Disabled</span>
          </div>
          <div className="text-secondary" style={{ fontSize: '0.72rem', padding: '2px 4px' }}>
            Automatic retries are disabled (0 retries).
          </div>
        </div>
      </Popover>
    );
  }

  let intervals = [];
  try {
    if (Array.isArray(item.retry_intervals)) {
      intervals = item.retry_intervals;
    } else if (typeof item.retry_intervals === 'string') {
      intervals = JSON.parse(item.retry_intervals);
    }
  } catch (e) {
    intervals = [];
  }

  const max = item.retry_max || (intervals.length > 0 ? intervals.length : 1);
  const startDate = item.created_date ? new Date(item.created_date) : null;
  let runningDate = (startDate && !isNaN(startDate.getTime())) ? new Date(startDate.getTime()) : null;

  const retryList = [];
  for (let i = 0; i < max; i++) {
    const interval = intervals[i] || { type: 'HOUR', value: 1 };
    const val = Number(interval.value) || 1;
    const rawType = String(interval.type || 'HOUR').toUpperCase();
    let unitLabel = 'day';
    if (rawType.startsWith('MIN')) unitLabel = 'min';
    else if (rawType.startsWith('HOUR')) unitLabel = 'hr';
    else unitLabel = 'day';

    const formattedUnit = val === 1 ? unitLabel : `${unitLabel}s`;

    let timeStr = null;
    if (runningDate) {
      if (unitLabel === 'min') {
        runningDate.setMinutes(runningDate.getMinutes() + val);
      } else if (unitLabel === 'hr') {
        runningDate.setHours(runningDate.getHours() + val);
      } else {
        runningDate.setDate(runningDate.getDate() + val);
      }

      const datePart = runningDate.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short'
      });
      const timePart = runningDate.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
      timeStr = `${datePart}, ${timePart}`;
    }

    retryList.push({
      step: i + 1,
      delayText: `After ${val} ${formattedUnit}`,
      timeStr
    });
  }

  return (
    <Popover id={`retry-popover-${item.id}`} className="campaign-retry-popover border-0">
      <div className="campaign-retry-popover-card">
        <div className="popover-header-compact d-flex align-items-center justify-content-between">
          <span className="popover-title-text">Retry Schedule</span>
          <span className="popover-count-text">{max} attempts</span>
        </div>
        <div className="popover-rows-compact">
          {retryList.map((retry) => (
            <div key={retry.step} className="compact-retry-row d-flex align-items-center justify-content-between">
              <div className="d-flex align-items-center gap-1.5">
                <span className="compact-step-tag">#{retry.step}</span>
                <span className="compact-delay-text">{retry.delayText}</span>
              </div>
              {retry.timeStr && (
                <span className="compact-time-text">{retry.timeStr}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Popover>
  );
};

function Campaign() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [campaigns, setCampaigns] = useState([]);
  const [agents, setAgents] = useState([]);
  const [name, setName] = useState('');
  const [agentId, setAgentId] = useState('');
  const [searchName, setSearchName] = useState('');
  const [searchAgent, setSearchAgent] = useState('');
  const [createError, setCreateError] = useState(null);
  const [createSuccess, setCreateSuccess] = useState(null);
  const [retryEnabled, setRetryEnabled] = useState(false);
  const [retryOnNonMeaningful, setRetryOnNonMeaningful] = useState(false);
  const [retryMax, setRetryMax] = useState(1);
  const [retryIntervals, setRetryIntervals] = useState([
    { type: 'HOUR', value: 1 }
  ]);
  const [isApi, setIsApi] = useState(false);
  const [webhookTargetUrl, setWebhookTargetUrl] = useState('');

  const [campaignPage, setCampaignPage] = useState(1);
  const [campaignItemsPerPage, setCampaignItemsPerPage] = useState(10);

  const [modalAgentOemFilter, setModalAgentOemFilter] = useState('All');
  const [modalAgentUseCaseFilter, setModalAgentUseCaseFilter] = useState('All');

  const modalFilteredAgents = useMemo(() => {
    return agents.filter(a => {
      if (modalAgentOemFilter !== 'All' && (a.oem || '').toLowerCase() !== modalAgentOemFilter.toLowerCase()) {
        return false;
      }
      if (modalAgentUseCaseFilter !== 'All' && (a.use_case || '').toLowerCase() !== modalAgentUseCaseFilter.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [agents, modalAgentOemFilter, modalAgentUseCaseFilter]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  // Selected Context States
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [editName, setEditName] = useState('');
  const [editAgentId, setEditAgentId] = useState('');
  const [editStatus, setEditStatus] = useState(CAMPAIGN_STATUS.RUNNING);
  const [editError, setEditError] = useState(null);
  const [editRetryEnabled, setEditRetryEnabled] = useState(false);
  const [editRetryOnNonMeaningful, setEditRetryOnNonMeaningful] = useState(false);
  const [editRetryMax, setEditRetryMax] = useState(3);
  const [editRetryIntervals, setEditRetryIntervals] = useState([
    { type: 'HOUR', value: 1 },
    { type: 'HOUR', value: 1 }
  ]);
  const [filterStatus, setFilterStatus] = useState('All');
  const [selectedUserFilter, setSelectedUserFilter] = useState('All');
  const [selectedCampaignFilter, setSelectedCampaignFilter] = useState('All');
  const [selectedAgentFilter, setSelectedAgentFilter] = useState('All');
  const [dateRange, setDateRange] = useState('All');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [dateFilterDropdownOpen, setDateFilterDropdownOpen] = useState(false);
  const [users, setUsers] = useState([]);
  const [editIsApi, setEditIsApi] = useState(false);
  const [editWebhookTargetUrl, setEditWebhookTargetUrl] = useState('');

  const [workflowEnabled, setWorkflowEnabled] = useState(false);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState('');
  const [activeWorkflows, setActiveWorkflows] = useState([]);
  const [stopModalCampaign, setStopModalCampaign] = useState(null);
  const [statusActionLoadingId, setStatusActionLoadingId] = useState(null);

  const fetchActiveWorkflows = async () => {
    try {
      const res = await axios.get('/api/workflow?status=ACTIVE', { withCredentials: true });
      if (res.data?.success) {
        setActiveWorkflows(res.data.data || []);
      } else if (Array.isArray(res.data)) {
        setActiveWorkflows(res.data.filter(w => w.status === 'ACTIVE'));
      }
    } catch (err) {
      console.error('Error fetching active workflows:', err);
    }
  };

  useEffect(() => {
    fetchActiveWorkflows();
  }, []);

  const [isLoadingCampaigns, setIsLoadingCampaigns] = useState(true);

  // File upload states (Triggered via Create Modal)
  const [selectedFile, setSelectedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [uploadValidationErrors, setUploadValidationErrors] = useState([]);
  const [isDragOver, setIsDragOver] = useState(false);

  const [createStep, setCreateStep] = useState(1); // 1: campaign specifications + optional file upload, 2: field mapping
  const [excelHeaders, setExcelHeaders] = useState([]);
  const [parsedRows, setParsedRows] = useState([]);
  const [mappings, setMappings] = useState({});

  const getAgentParams = (agent) => {
    if (agent && Array.isArray(agent.parameters) && agent.parameters.length > 0) {
      return agent.parameters;
    }
    return [
      { label: "Customer name", key: "customer_name", required: true, db_field: "name" },
      { label: "Mobile Number", key: "mobile_number", required: true, db_field: "number" },
      { label: "Vehicle Number", key: "vehicle_number", required: false },
      { label: "Due Date", key: "service_due_date", required: false },
      { label: "City", key: "city", required: false },
      { label: "Company Name", key: "dealership_name", required: false },
      { label: "Vehicle Model", key: "vehicle_model", required: false },
      { label: "Service Type", key: "service_type", required: false }
    ];
  };

  const activeParams = useMemo(() => {
    const selectedAgent = agents.find(a => a.id === agentId);
    return getAgentParams(selectedAgent);
  }, [agents, agentId]);

  const createFileInputRef = useRef(null);

  const [editingCampaignId, setEditingCampaignId] = useState(null);
  const [tempCampaignName, setTempCampaignName] = useState('');

  const fetchCampaigns = async () => {
    setIsLoadingCampaigns(true);
    try {
      const res = await axios.get('/api/campaign');
      const data = Array.isArray(res.data) ? res.data : (Array.isArray(res.data?.data) ? res.data.data : []);
      setCampaigns(data);
    } catch (err) {
      console.error('Failed to fetch campaigns:', err);
    } finally {
      setIsLoadingCampaigns(false);
    }
  };

  const handleSaveInlineName = async (campaign) => {
    if (!tempCampaignName.trim()) return;

    // Frontend uniqueness check
    const nameExists = campaigns.some(
      c => c.id !== campaign.id && c.name.trim().toLowerCase() === tempCampaignName.trim().toLowerCase()
    );
    if (nameExists) {
      alert('A campaign with this name already exists. Please choose a unique name.');
      return;
    }

    try {
      const updated = {
        name: tempCampaignName.trim(),
        agent_id: campaign.agent_id
      };
      await axios.put(`/api/campaign/${campaign.id}`, updated);
      setEditingCampaignId(null);
      fetchCampaigns(campaignPage);
    } catch (err) {
      console.error('Failed to update inline campaign name:', err);
    }
  };

  const handleQuickStatusUpdate = async (campaignId, newStatus) => {
    setStatusActionLoadingId(campaignId);
    try {
      await axios.patch(`/api/campaign/${campaignId}/status`, { status: newStatus });
      setCampaigns(prev => prev.map(c => c.id === campaignId ? { ...c, status: newStatus } : c));
    } catch (err) {
      console.error('Failed to update campaign status:', err);
      alert(err.response?.data?.message || err.response?.data?.error || 'Failed to update campaign status.');
    } finally {
      setStatusActionLoadingId(null);
    }
  };

  const canViewUserFilter = user?.role === 'SUPERADMIN' || user?.role === 'ADMIN';

  const fetchAgents = async () => {
    try {
      const res = await axios.get('/api/agent');
      setAgents(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to fetch agents:', err);
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await axios.get('/api/users');
      setUsers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to fetch users:', err);
    }
  };

  useEffect(() => {
    fetchAgents();
    if (canViewUserFilter) {
      fetchUsers();
    }
  }, [canViewUserFilter]);

  useEffect(() => {
    setCampaignPage(1);
    fetchCampaigns();
  }, [filterStatus]);

  useEffect(() => {
    setCampaignPage(1);
  }, [searchName, searchAgent]);

  const handleDeployCampaignFlow = async () => {
    setCreateError(null);
    setCreateSuccess(null);

    // Step 1 Validation
    if (!name.trim()) {
      setCreateError('Campaign name is mandatory.');
      return;
    }
    if (workflowEnabled && !selectedWorkflowId) {
      setCreateError('Please select an active workflow.');
      return;
    }
    if (!workflowEnabled && !agentId) {
      setCreateError('Assigned call agent selection is mandatory.');
      return;
    }

    // Frontend uniqueness check
    const nameExists = campaigns.some(
      c => c.name.trim().toLowerCase() === name.trim().toLowerCase()
    );
    if (nameExists) {
      setCreateError('A campaign with this name already exists. Please choose a unique name.');
      return;
    }

    if (isApi) {
      if (!webhookTargetUrl.trim()) {
        setCreateError('Webhook Target URL is required for API Trigger Enabled campaigns.');
        return;
      }
      try {
        new URL(webhookTargetUrl.trim());
      } catch (e) {
        setCreateError('Invalid Webhook Target URL format (e.g. https://server.com/webhook).');
        return;
      }
    }

    // If there is a file, but we are still on Step 1, advance to Step 2
    if (selectedFile && createStep === 1) {
      setCreateStep(2);
      return;
    }

    // If on Step 2 mapping page, validate mapping before calling backend
    if (selectedFile && createStep === 2) {
      const nameParam = activeParams.find(p => p.db_field === 'name');
      const numberParam = activeParams.find(p => p.db_field === 'number');
      const mappedNameCol = nameParam ? mappings[nameParam.key] : null;
      const mappedNumberCol = numberParam ? mappings[numberParam.key] : null;

      if (!mappedNameCol || !mappedNumberCol) {
        setCreateError(`Please map both ${nameParam?.label || 'Name'} and ${numberParam?.label || 'Mobile Number'} columns before submitting.`);
        return;
      }

      // Validate other required parameters are mapped
      let missingRequired = [];
      activeParams.forEach(p => {
        if ((p.required === true || p.required === 'true') && !mappings[p.key]) {
          missingRequired.push(p.label);
        }
      });
      if (missingRequired.length > 0) {
        setCreateError(`Please map required columns: ${missingRequired.join(', ')} before submitting.`);
        return;
      }
    }

    setIsUploading(true);
    setUploadValidationErrors([]);

    let createdCampaign = null;
    let uploadStats = null;

    try {
      // 1. Create the campaign
      const campaignRes = await axios.post('/api/campaign', {
        name: name.trim(),
        agent_id: workflowEnabled ? null : agentId,
        workflow_enabled: workflowEnabled,
        workflow_id: workflowEnabled ? selectedWorkflowId : null,
        status: CAMPAIGN_STATUS.RUNNING,
        retry_enabled: isApi ? false : retryEnabled,
        retry_on_non_meaningful: isApi ? false : retryOnNonMeaningful,
        retry_max: isApi ? 0 : retryMax,
        retry_intervals: isApi ? [] : retryIntervals,
        is_api: isApi,
        webhookTargetUrl: isApi ? webhookTargetUrl.trim() : null
      });
      createdCampaign = campaignRes.data;

      // 2. If spreadsheet is loaded, upload and map contacts
      if (selectedFile) {
        const nameParam = activeParams.find(p => p.db_field === 'name');
        const numberParam = activeParams.find(p => p.db_field === 'number');
        const mappedNameCol = nameParam ? mappings[nameParam.key] : null;
        const mappedNumberCol = numberParam ? mappings[numberParam.key] : null;

        if (!mappedNameCol || !mappedNumberCol) {
          setCreateError(`Please map both ${nameParam?.label || 'Name'} and ${numberParam?.label || 'Mobile Number'} columns before submitting.`);
          setIsUploading(false);
          // Try to clean up the campaign that was just created to ensure atomicity
          try {
            await axios.delete(`/api/campaign/${createdCampaign.id}`);
          } catch (delErr) {
            console.error('Failed to clean up failed campaign:', delErr);
          }
          return;
        }

        // Validate other required parameters are mapped
        let missingRequired = [];
        activeParams.forEach(p => {
          if ((p.required === true || p.required === 'true') && !mappings[p.key]) {
            missingRequired.push(p.label);
          }
        });
        if (missingRequired.length > 0) {
          setCreateError(`Please map required columns: ${missingRequired.join(', ')} before submitting.`);
          setIsUploading(false);
          // Try to clean up the campaign that was just created to ensure atomicity
          try {
            await axios.delete(`/api/campaign/${createdCampaign.id}`);
          } catch (delErr) {
            console.error('Failed to clean up failed campaign:', delErr);
          }
          return;
        }

        const mappedHeaderValues = Object.values(mappings).filter(v => v !== '');
        const mappedContacts = parsedRows.map(row => {
          const nameVal = row[mappedNameCol] ? String(row[mappedNameCol]).trim() : '';
          const numberVal = row[mappedNumberCol] ? String(row[mappedNumberCol]).trim() : '';

          const contactObj = {
            name: nameVal,
            number: numberVal,
            additional_context: {}
          };

          activeParams.forEach(p => {
            if (p.db_field !== 'name' && p.db_field !== 'number') {
              const colName = mappings[p.key];
              if (colName && row[colName] !== undefined && row[colName] !== null) {
                let val = row[colName];
                if (p.key.includes('date')) {
                  val = formatExcelDate(val);
                } else {
                  val = String(val).trim();
                }
                contactObj[p.key] = val;
              }
            }
          });

          // Also add other unmapped headers to additional_context if desired
          Object.entries(row).forEach(([key, val]) => {
            if (!mappedHeaderValues.includes(key)) {
              contactObj.additional_context[key] = val;
            }
          });

          return contactObj;
        }).filter(c => {
          const hasName = Boolean(c.name && c.name.trim());
          const hasNumber = Boolean(c.number && c.number.trim());
          const hasContext = Boolean(c.additional_context && Object.values(c.additional_context).some(v => v !== undefined && v !== null && String(v).trim() !== ''));
          return hasName || hasNumber || hasContext;
        });

        try {
          const uploadRes = await axios.post('/api/contact/upload-mapped', {
            campaign_id: createdCampaign.id,
            contacts: mappedContacts
          });
          uploadStats = uploadRes.data;
        } catch (uploadErr) {
          console.error('Contact upload failed after campaign creation:', uploadErr);
          const resData = uploadErr.response?.data;

          if (uploadErr.response?.status === 413) {
            setCreateError('File payload is too large for the server. Please reduce row count or file size.');
          } else if (resData?.errors && Array.isArray(resData.errors)) {
            setUploadValidationErrors(resData.errors);
            setCreateError(`Spreadsheet validation failed. See row errors below.`);
          } else {
            setCreateError(resData?.message || 'An error occurred during contact upload. Please verify column mappings.');
          }

          // Clean up the campaign since contacts failed to upload
          try {
            await axios.delete(`/api/campaign/${createdCampaign.id}`);
          } catch (delErr) {
            console.error('Failed to clean up failed campaign:', delErr);
          }

          setIsUploading(false);
          return;
        }
      }

      // Success cleanup!
      setName('');
      setAgentId('');
      setWorkflowEnabled(false);
      setSelectedWorkflowId('');
      setRetryEnabled(false);
      setRetryOnNonMeaningful(false);
      setRetryMax(3);
      setRetryIntervals([
        { type: 'HOUR', value: 1 },
        { type: 'HOUR', value: 1 }
      ]);
      setSelectedFile(null);
      setExcelHeaders([]);
      setParsedRows([]);
      setMappings({});
      setCreateStep(1);
      setCreateSuccess(selectedFile && uploadStats ? `Campaign successfully created. Contacts uploaded successfully. ${uploadStats.uniqueStored} contacts are ready for calling. ${uploadStats.duplicatesIgnored} duplicate mobile numbers were found and ignored.` : 'Campaign successfully deployed!');
      setCampaignPage(1);
      setIsApi(false);
      setWebhookTargetUrl('');
      setShowCreateModal(false);
      setTimeout(() => setCreateSuccess(null), 10000);
    } catch (err) {
      console.error('Failed to deploy campaign flow:', err);
      setCreateError(err.response?.data?.message || 'Failed to deploy campaign. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const duplicateInfo = useMemo(() => {
    const numberParam = activeParams.find(p => p.db_field === 'number');
    const numberKey = numberParam ? mappings[numberParam.key] : null;

    if (!selectedFile || !numberKey || parsedRows.length === 0) {
      return { count: 0, duplicateNumbers: new Set(), duplicateRowIndices: new Set() };
    }

    const seen = new Map();
    const duplicateRowIndices = new Set();
    const duplicateNumbers = new Set();

    parsedRows.forEach((row, index) => {
      let numVal = row[numberKey] !== undefined ? String(row[numberKey]).trim() : '';
      const cleaned = numVal.replace(/[\s-()]/g, '');
      if (cleaned) {
        if (seen.has(cleaned)) {
          seen.get(cleaned).push(index);
          duplicateNumbers.add(cleaned);
        } else {
          seen.set(cleaned, [index]);
        }
      }
    });

    duplicateNumbers.forEach(num => {
      seen.get(num).forEach(idx => duplicateRowIndices.add(idx));
    });

    return {
      count: duplicateRowIndices.size,
      duplicateNumbers,
      duplicateRowIndices
    };
  }, [selectedFile, mappings, parsedRows, activeParams]);

  const handleCampaignPageChange = (page) => {
    if (page >= 1 && page <= campaignTotalPages) {
      setCampaignPage(page);
    }
  };

  const handleCampaignItemsPerPageChange = (newLimit) => {
    setCampaignItemsPerPage(newLimit);
    setCampaignPage(1);
  };

  const handleOpenEdit = (campaign) => {
    if (!campaign) return;
    const isApi = campaign.is_api === true || campaign.is_api === 'true' || campaign.is_api === 1;
    const roleUpper = user?.role ? String(user.role).toUpperCase() : '';
    const isAdmin = roleUpper === 'ADMIN' || roleUpper === 'SUPERADMIN';

    if (!isApi || !isAdmin) {
      return;
    }
    setSelectedCampaign(campaign);
    setEditName(campaign.name || '');
    setEditAgentId(campaign.agent_id || campaign.agent?.id || '');
    setEditStatus(campaign.status || CAMPAIGN_STATUS.RUNNING);
    setEditRetryEnabled(Boolean(campaign.retry_enabled));
    setEditRetryOnNonMeaningful(Boolean(campaign.retry_on_non_meaningful));
    setEditRetryMax(campaign.retry_max || 1);

    const intervals = Array.isArray(campaign.retry_intervals) ? campaign.retry_intervals : [];
    const max = campaign.retry_max || 1;
    const adjusted = [...intervals];
    if (adjusted.length < max) {
      while (adjusted.length < max) {
        adjusted.push({ type: 'HOUR', value: 1 });
      }
    } else if (adjusted.length > max) {
      adjusted.splice(max);
    }
    setEditRetryIntervals(adjusted);
    setEditIsApi(true);
    setEditWebhookTargetUrl(campaign.webhookTargetUrl || '');
    setEditError(null);
    setShowEditModal(true);
  };

  const handleOpenDelete = (campaign) => {
    setSelectedCampaign(campaign);
    setShowDeleteModal(true);
  };

  const handleUpdateCampaign = async () => {
    setEditError(null);
    const targetAgentId = editAgentId || selectedCampaign?.agent_id || selectedCampaign?.agent?.id;
    if (!editName.trim() || !targetAgentId) {
      setEditError('Campaign name and assigned call agent are mandatory.');
      return;
    }

    const nameExists = campaigns.some(
      c => c.id !== selectedCampaign.id && c.name.trim().toLowerCase() === editName.trim().toLowerCase()
    );
    if (nameExists) {
      setEditError('A campaign with this name already exists. Please choose a unique name.');
      return;
    }

    if (editIsApi) {
      if (!editWebhookTargetUrl.trim()) {
        setEditError('Webhook Target URL is required for API Trigger Enabled campaigns.');
        return;
      }
      try {
        new URL(editWebhookTargetUrl.trim());
      } catch (e) {
        setEditError('Invalid Webhook Target URL format (e.g. https://server.com/webhook).');
        return;
      }
    }

    try {
      await axios.put(`/api/campaign/${selectedCampaign.id}`, {
        name: editName.trim(),
        agent_id: editAgentId,
        status: editStatus,
        retry_enabled: editRetryEnabled,
        retry_on_non_meaningful: editIsApi ? false : editRetryOnNonMeaningful,
        retry_max: editRetryMax,
        retry_intervals: editRetryIntervals,
        is_api: editIsApi,
        webhookTargetUrl: editIsApi ? editWebhookTargetUrl.trim() : null
      });
      fetchCampaigns(campaignPage);
      setShowEditModal(false);
    } catch (err) {
      console.error('Failed to update campaign:', err);
      setEditError(err.response?.data?.message || 'Failed to update campaign details.');
    }
  };

  const handleDeleteCampaign = async () => {
    try {
      await axios.delete(`/api/campaign/${selectedCampaign.id}`);
      fetchCampaigns(campaignPage);
      setShowDeleteModal(false);
    } catch (err) {
      console.error('Failed to delete campaign:', err);
    }
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const parseFile = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array', raw: true });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(sheet);

        if (rows && rows.length > 0) {
          if (rows.length > 3000) {
            const limitErrMsg = `Maximum allowed limit is 3000 rows. Your file contains ${rows.length} rows.`;
            setUploadError(limitErrMsg);
            setCreateError(limitErrMsg);
            setSelectedFile(null);
            setExcelHeaders([]);
            setParsedRows([]);
            if (createFileInputRef.current) createFileInputRef.current.value = '';
            return;
          }

          const headers = Array.from(new Set(rows.flatMap(r => Object.keys(r))));
          setExcelHeaders(headers);
          setParsedRows(rows);
          setUploadError(null);

          const initialMappings = {};
          activeParams.forEach(p => {
            initialMappings[p.key] = '';
            // Try automatic mapping based on label and regexes
            const labelRegex = new RegExp(p.label.replace(/[\-\[\]\/\{\}\(\)\*\+\?\.\\\^\$\|]/g, "\\$&"), "i");
            let matchedHeader = headers.find(h => labelRegex.test(h));
            if (!matchedHeader) {
              if (p.db_field === 'name') {
                matchedHeader = headers.find(h => /name/i.test(h));
              } else if (p.db_field === 'number') {
                matchedHeader = headers.find(h => /number|phone|mobile/i.test(h));
              } else if (p.key.includes('vehicle') && !p.key.includes('model')) {
                matchedHeader = headers.find(h => /vehicle\s*(number|no)/i.test(h) || (/vehicle/i.test(h) && !/model/i.test(h)));
              } else if (p.key.includes('due') || p.key.includes('date')) {
                matchedHeader = headers.find(h => /due|date/i.test(h));
              } else if (p.key.includes('city')) {
                matchedHeader = headers.find(h => /city/i.test(h));
              } else if (p.key.includes('dealership') || p.key.includes('company')) {
                matchedHeader = headers.find(h => /dealership|company/i.test(h));
              } else if (p.key.includes('model')) {
                matchedHeader = headers.find(h => /model/i.test(h));
              } else if (p.key.includes('type')) {
                matchedHeader = headers.find(h => /service|type/i.test(h));
              }
            }
            if (matchedHeader) {
              initialMappings[p.key] = matchedHeader;
            }
          });
          setMappings(initialMappings);
        } else {
          setUploadError('The selected spreadsheet contains no data or columns.');
        }
      } catch (err) {
        console.error(err);
        setUploadError('Failed to parse the spreadsheet. Ensure it is a valid CSV or Excel file.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      setSelectedFile(file);
      parseFile(file);
    }
  };

  const handleFileSelectChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      parseFile(file);
    }
  };

  const triggerCreateFileInput = () => {
    if (createFileInputRef.current) {
      createFileInputRef.current.click();
    }
  };

  const getAvailableHeadersForField = (currentField) => {
    const selectedHeaders = Object.entries(mappings)
      .filter(([field, value]) => field !== currentField && value !== '')
      .map(([field, value]) => value);

    return excelHeaders.filter(header => !selectedHeaders.includes(header));
  };

  const handleResetFilters = () => {
    setFilterStatus('All');
    setSelectedUserFilter('All');
    setSelectedCampaignFilter('All');
    setSelectedAgentFilter('All');
    setDateRange('All');
    setCustomStartDate('');
    setCustomEndDate('');
    setDateFilterDropdownOpen(false);
    setSearchName('');
    setSearchAgent('');
    setCampaignPage(1);
  };

  const filteredCampaigns = useMemo(() => {
    const nameQuery = searchName.trim().toLowerCase();
    const agentQuery = searchAgent.trim().toLowerCase();

    return (Array.isArray(campaigns) ? campaigns : []).filter(c => {
      // 1. Status Filter
      if (filterStatus && filterStatus !== 'All') {
        const statusLower = (c.status || '').toLowerCase();
        if (filterStatus === 'Live') {
          if (!c.is_api || statusLower !== 'running') return false;
        } else if (filterStatus === 'Running') {
          if (c.is_api || statusLower !== 'running') return false;
        } else if (statusLower !== filterStatus.toLowerCase()) {
          return false;
        }
      }
      // 2. User Filter
      if (selectedUserFilter && selectedUserFilter !== 'All') {
        if (c.user_id !== selectedUserFilter && c.user?.id !== selectedUserFilter) {
          return false;
        }
      }
      // 3. Campaign Filter
      if (selectedCampaignFilter && selectedCampaignFilter !== 'All') {
        if (c.id !== selectedCampaignFilter) {
          return false;
        }
      }
      // 4. Agent Filter
      if (selectedAgentFilter && selectedAgentFilter !== 'All') {
        if (c.agent_id !== selectedAgentFilter && c.agent?.id !== selectedAgentFilter) {
          return false;
        }
      }
      // 4. Name Match
      if (nameQuery && !c.name.toLowerCase().includes(nameQuery)) {
        return false;
      }
      // 5. Agent Match
      const agentName = c.agent?.agent_name || 'Unassigned';
      if (agentQuery && !agentName.toLowerCase().includes(agentQuery)) {
        return false;
      }
      // 6. Started Date Filter
      if (dateRange && dateRange !== 'All') {
        if (!c.created_date) return false;
        const createdDate = new Date(c.created_date);
        if (isNaN(createdDate.getTime())) return false;

        const now = new Date();

        if (dateRange === 'Today') {
          const todayStart = new Date();
          todayStart.setHours(0, 0, 0, 0);
          const todayEnd = new Date();
          todayEnd.setHours(23, 59, 59, 999);
          if (createdDate < todayStart || createdDate > todayEnd) return false;
        } else if (dateRange === 'Last7Days') {
          const sevenDaysAgo = new Date();
          sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
          sevenDaysAgo.setHours(0, 0, 0, 0);
          const todayEnd = new Date();
          todayEnd.setHours(23, 59, 59, 999);
          if (createdDate < sevenDaysAgo || createdDate > todayEnd) return false;
        } else if (dateRange === 'Last30Days') {
          const thirtyDaysAgo = new Date();
          thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
          thirtyDaysAgo.setHours(0, 0, 0, 0);
          const todayEnd = new Date();
          todayEnd.setHours(23, 59, 59, 999);
          if (createdDate < thirtyDaysAgo || createdDate > todayEnd) return false;
        } else if (dateRange === 'ThisMonth') {
          const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
          const todayEnd = new Date();
          todayEnd.setHours(23, 59, 59, 999);
          if (createdDate < startOfMonth || createdDate > todayEnd) return false;
        } else if (dateRange === 'Custom') {
          if (customStartDate) {
            const start = new Date(customStartDate);
            start.setHours(0, 0, 0, 0);
            if (createdDate < start) return false;
          }
          if (customEndDate) {
            const end = new Date(customEndDate);
            end.setHours(23, 59, 59, 999);
            if (createdDate > end) return false;
          }
        }
      }
      return true;
    });
  }, [campaigns, filterStatus, selectedUserFilter, selectedCampaignFilter, selectedAgentFilter, dateRange, customStartDate, customEndDate, searchName, searchAgent]);

  const pageCampaigns = useMemo(() => {
    const start = (campaignPage - 1) * campaignItemsPerPage;
    const end = start + campaignItemsPerPage;
    return filteredCampaigns.slice(start, end);
  }, [filteredCampaigns, campaignPage, campaignItemsPerPage]);

  const totalCampaignsCount = filteredCampaigns.length;

  const campaignTotalPages = useMemo(() => Math.max(1, Math.ceil(totalCampaignsCount / campaignItemsPerPage)), [totalCampaignsCount, campaignItemsPerPage]);

  // KPI stats derived from all loaded campaigns
  const kpiStats = {
    total: totalCampaignsCount,
    running: campaigns.filter(c => (c.status || '').toUpperCase() === 'RUNNING').length,
    totalContacts: campaigns.reduce((sum, c) => sum + (c.total_contacts || 0), 0),
    totalCallsMade: campaigns.reduce((sum, c) => sum + (c.calls_made || 0), 0),
  };


  return (
    <div className="campaign-page-container dashboard-page-container animate-fade-in">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <span className="page-subtitle text-uppercase font-weight-bold" style={{ letterSpacing: '0.5px' }}>Outbound Campaigns Manager</span>

        <div className="d-flex align-items-center gap-2">
          <button
            className="btn-secondary-nav btn-sm d-flex align-items-center gap-1.5"
            onClick={() => navigate('/admin/call-history')}
            style={{ height: '28px', fontSize: '0.75rem', borderRadius: '6px' }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
            </svg>
            <span>Call History</span>
          </button>

          <button
            className="btn-primary btn-sm d-flex align-items-center gap-1.5"
            onClick={() => {
              setName('');
              setAgentId('');
              setWorkflowEnabled(false);
              setSelectedWorkflowId('');
              fetchActiveWorkflows();
              setCreateError(null);
              setCreateStep(1);
              setSelectedFile(null);
              setUploadError(null);
              setUploadValidationErrors([]);
              setExcelHeaders([]);
              setParsedRows([]);
              setMappings({});
              setIsApi(false);
              setWebhookTargetUrl('');
              setShowCreateModal(true);
            }}
            style={{ height: '28px', fontSize: '0.75rem', borderRadius: '6px' }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            <span>Create Campaign</span>
          </button>
        </div>
      </div>

      {createSuccess && (
        <Alert variant="success" className="mb-3 d-flex align-items-center gap-2" style={{ borderRadius: '6px' }} onClose={() => setCreateSuccess(null)} dismissible>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
            <polyline points="22 4 12 14.01 9 11.01"></polyline>
          </svg>
          <span>{createSuccess}</span>
        </Alert>
      )}



      {/* Multi-Dimensional Filter Control Panel */}
      <section className="filter-panel mb-4">
        <div className="row g-2 align-items-end">
          {canViewUserFilter && (
            <div className="col-md-2">
              <div className="filter-group">
                <label>User</label>
                <SearchableDropdown
                  value={selectedUserFilter}
                  onChange={(val) => { setSelectedUserFilter(val); setCampaignPage(1); }}
                  options={[
                    { id: 'All', name: 'All Users' },
                    ...(Array.isArray(users) ? users.map(u => ({ id: u.id, name: u.name || u.email })) : [])
                  ]}
                  placeholder="Search users..."
                />
              </div>
            </div>
          )}
          <div className="col-md-2">
            <div className="filter-group">
              <label>Campaign</label>
              <SearchableDropdown
                value={selectedCampaignFilter}
                onChange={(val) => { setSelectedCampaignFilter(val); setCampaignPage(1); }}
                options={[
                  { id: 'All', name: 'All Campaigns' },
                  ...(Array.isArray(campaigns) ? campaigns.map(c => ({ id: c.id, name: c.name })) : [])
                ]}
                placeholder="Search campaigns..."
              />
            </div>
          </div>

          <div className="col-md-2">
            <div className="filter-group">
              <label>Call Agent</label>
              <SearchableDropdown
                value={selectedAgentFilter}
                onChange={(val) => { setSelectedAgentFilter(val); setCampaignPage(1); }}
                options={[
                  { id: 'All', name: 'All Agents' },
                  ...(Array.isArray(agents) ? agents.map(a => ({
                    id: a.id,
                    name: `${a.agent_name}${a.oem || a.use_case ? ` (${[a.oem, a.use_case].filter(Boolean).join(' · ')})` : ''}`
                  })) : [])
                ]}
                placeholder="Search agents..."
              />
            </div>
          </div>

          <div className="col-md-2">
            <div className="filter-group">
              <label>Status</label>
              <SearchableDropdown
                value={filterStatus}
                onChange={(val) => { setFilterStatus(val); setCampaignPage(1); }}
                options={[
                  { id: 'All', name: 'All Statuses' },
                  { id: 'Running', name: 'Running' },
                  { id: 'Live', name: 'Live' },
                  { id: 'Paused', name: 'Paused' },
                  { id: 'Stopped', name: 'Stopped' },
                  { id: 'Completed', name: 'Completed' }
                ]}
                placeholder="Search status..."
              />
            </div>
          </div>

          <div className="col-md-2 position-relative">
            <div className="filter-group">
              <label>Started Date</label>
              <CustomDropdown
                value={dateRange}
                onChange={(val) => {
                  setDateRange(val);
                  setCampaignPage(1);
                  if (val === 'Custom') {
                    setDateFilterDropdownOpen(true);
                  } else {
                    setDateFilterDropdownOpen(false);
                    setCustomStartDate('');
                    setCustomEndDate('');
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
                    onChange={(e) => { setCustomStartDate(e.target.value); setCampaignPage(1); }}
                    style={{ height: '34px', borderRadius: '8px', fontSize: '0.78rem', border: '1px solid hsl(var(--border))' }}
                  />
                  <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase' }}>TO</label>
                  <input
                    type="date"
                    className="form-control mb-2"
                    value={customEndDate}
                    min={customStartDate || undefined}
                    onChange={(e) => { setCustomEndDate(e.target.value); setCampaignPage(1); }}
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

          <div className="col-md-auto ms-auto d-flex gap-2">
            <button
              className="glass-btn-secondary py-1 px-3 d-flex align-items-center justify-content-center"
              onClick={handleResetFilters}
              style={{ fontSize: '0.8rem', height: '32px', borderRadius: '8px' }}
            >
              Reset
            </button>
          </div>
        </div>
      </section>


      {/* Campaigns Listing Card */}
      <div className="row g-4">
        <div className="col-12">
          <div className="glass-panel p-4 h-100">
            <div className="d-flex justify-content-between align-items-center mb-4">
              <h4 className="campaign-table-title mb-0" style={{ fontWeight: 800 }}>Active Campaigns</h4>
            </div>

            <div className="table-responsive">
              <table className="campaign-table table align-middle" style={{ margin: 0 }}>
                <thead>
                  <tr className="table-header-row" style={{ borderBottom: '2px solid rgba(22, 22, 22, 0.04)' }}>
                    <th className="text-secondary campaign-th">CAMPAIGN</th>
                    <th className="text-secondary campaign-th">AGENT</th>
                    <th className="text-secondary campaign-th">STATUS</th>
                    <th className="text-secondary campaign-th">RETRIES</th>
                    <th className="text-secondary campaign-th" style={{ minWidth: '150px' }}>PROGRESS</th>
                    <th className="text-secondary campaign-th">CONNECTED</th>
                    <th className="text-secondary campaign-th">SUCCESS</th>
                    <th className="text-secondary campaign-th text-end" style={{ width: '120px' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoadingCampaigns ? (
                    Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx} className="skeleton-row">
                        <td><div className="skeleton-line" style={{ width: '150px', height: '14px' }}></div></td>
                        <td><div className="skeleton-line" style={{ width: '100px', height: '14px' }}></div></td>
                        <td><div className="skeleton-line" style={{ width: '80px', height: '14px', borderRadius: '12px' }}></div></td>
                        <td><div className="skeleton-line" style={{ width: '50px', height: '14px', borderRadius: '12px' }}></div></td>
                        <td><div className="skeleton-line" style={{ width: '120px', height: '14px' }}></div></td>
                        <td><div className="skeleton-line" style={{ width: '60px', height: '14px' }}></div></td>
                        <td><div className="skeleton-line" style={{ width: '50px', height: '14px' }}></div></td>
                        <td className="text-end"><div className="skeleton-line" style={{ width: '40px', height: '14px', marginLeft: 'auto' }}></div></td>
                      </tr>
                    ))
                  ) : campaigns.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="py-5 text-center text-muted">
                        No active campaigns found. Click "Create Campaign" above to deploy your first dialer.
                      </td>
                    </tr>
                  ) : pageCampaigns.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="py-5 text-center text-muted">
                        No campaigns found matching the search criteria.
                      </td>
                    </tr>
                  ) : (
                    pageCampaigns.map((item) => (
                      <tr
                        key={item.id}
                        className="table-data-row cursor-pointer"
                        onClick={() => navigate(`/campaign/${item.id}`)}
                        style={{ borderBottom: '1px solid rgba(22, 22, 22, 0.04)' }}
                      >
                        <td className="campaign-name">
                          <div className="d-flex align-items-center gap-2">
                            {editingCampaignId === item.id ? (
                              <input
                                type="text"
                                className="form-control form-control-sm border-primary"
                                value={tempCampaignName}
                                onChange={(e) => setTempCampaignName(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveInlineName(item);
                                  if (e.key === 'Escape') setEditingCampaignId(null);
                                }}
                                autoFocus
                                style={{ maxWidth: '200px', height: '28px', borderRadius: '6px', fontSize: '0.75rem' }}
                              />
                            ) : (
                              <div style={{ fontWeight: 700, color: '#161616' }}>{item.name}</div>
                            )}
                            {item.is_api && (
                              <span
                                className="badge px-2 py-0.5"
                                style={{
                                  borderRadius: '10px',
                                  fontSize: '0.6rem',
                                  fontWeight: 800,
                                  background: 'rgba(99, 102, 241, 0.08)',
                                  color: '#6366f1',
                                  letterSpacing: '0.05em'
                                }}
                              >
                                API
                              </span>
                            )}
                          </div>
                          <div className="text-secondary" style={{ fontSize: '0.725rem', marginTop: '2px' }}>
                            Started {item.created_date ? new Date(item.created_date).toISOString().split('T')[0] : 'N/A'}
                          </div>
                        </td>
                        <td className="campaign-agent" style={{ color: '#4b5563', fontSize: '0.85rem', fontWeight: 500 }}>
                          {item.workflow_enabled ? 'Multi-Agent' : (item.agent ? item.agent.agent_name : 'Unassigned')}
                        </td>
                        <td>
                          <span
                            className="badge px-3 py-1.5"
                            style={{
                              borderRadius: '20px',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              background:
                                (item.is_api && (item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.RUNNING.toLowerCase()) ? 'rgba(239, 68, 68, 0.08)' :
                                  (item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.COMPLETED.toLowerCase() ? 'rgba(59, 130, 246, 0.08)' :
                                    (item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.RUNNING.toLowerCase() ? 'rgba(16, 185, 129, 0.08)' :
                                      (item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.STOPPED?.toLowerCase() ? 'rgba(239, 68, 68, 0.08)' :
                                        'rgba(245, 158, 11, 0.08)',
                              color:
                                (item.is_api && (item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.RUNNING.toLowerCase()) ? '#ef4444' :
                                  (item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.COMPLETED.toLowerCase() ? '#3b82f6' :
                                    (item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.RUNNING.toLowerCase() ? '#10b981' :
                                      (item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.STOPPED?.toLowerCase() ? '#ef4444' :
                                        '#f59e0b'
                            }}
                          >
                            {item.is_api && (item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.RUNNING.toLowerCase()
                              ? 'Live'
                              : (CAMPAIGN_STATUS[item.status?.toUpperCase()] || item.status || CAMPAIGN_STATUS.RUNNING)}
                          </span>
                        </td>
                        <td>
                          <OverlayTrigger
                            placement="top"
                            trigger={['hover', 'focus']}
                            delay={{ show: 80, hide: 150 }}
                            overlay={renderRetryPopover(item)}
                          >
                            <span
                              className={`badge px-3 py-1.5 ${item.workflow_enabled ? '' : (item.retry_enabled ? 'campaign-retries-badge' : 'campaign-retries-disabled-badge')}`}
                              style={item.workflow_enabled ? {
                                background: 'rgba(238, 92, 6, 0.08)',
                                color: '#EE5C06',
                                borderRadius: '20px',
                                fontSize: '0.7rem',
                                fontWeight: 600,
                                cursor: 'pointer'
                              } : { cursor: 'pointer' }}
                            >
                              {item.workflow_enabled ? 'Workflow Defined' : (item.retry_enabled ? `${item.retry_max || 1} ${item.retry_max === 1 ? 'retry' : 'retries'}` : '0 retries')}
                            </span>
                          </OverlayTrigger>
                        </td>
                        <td>
                          {(() => {
                            const total = item.total_contacts || 0;
                            const pendingCallbacks = item.pending_callbacks || 0;
                            let processed = item.processed_contacts !== undefined
                              ? item.processed_contacts
                              : (item.status === 'Completed'
                                  ? total
                                  : Math.min(total, Math.max(0, (item.connected || 0) + (item.calls_not_connected || 0))));
                            if (item.status !== 'Completed' && pendingCallbacks > 0) {
                              processed = Math.min(processed, Math.max(0, total - pendingCallbacks));
                            }
                            const progressPercent = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;

                            return (
                              <div className="d-flex align-items-center gap-2" style={{ minWidth: '130px' }}>
                                <div className="progress flex-grow-1" style={{ height: '6px', borderRadius: '4px', background: 'rgba(0,0,0,0.06)', overflow: 'hidden' }}>
                                  <div
                                    className="progress-bar"
                                    role="progressbar"
                                    style={{
                                      width: `${progressPercent}%`,
                                      background: '#FF8A00',
                                      borderRadius: '4px'
                                    }}
                                  />
                                </div>
                                <span className="small text-secondary" style={{ fontSize: '0.75rem', fontWeight: 600, minWidth: '24px' }}>
                                  {processed}/{total}
                                </span>
                              </div>
                            );
                          })()}
                        </td>
                        <td style={{ fontSize: '0.85rem', fontWeight: 600, color: '#161616' }}>
                          {item.connected || 0}
                        </td>
                        <td>
                          <span
                            style={{
                              fontSize: '0.85rem',
                              fontWeight: 700,
                              color: (item.success_rate || 0) > 0 ? '#10b981' : '#4b5563'
                            }}
                          >
                            {item.success_rate || 0}%
                          </span>
                        </td>
                        <td className="text-end" onClick={(e) => e.stopPropagation()}>
                          <div className="d-flex align-items-center justify-content-end gap-1">
                            {/* Quick Pause Action (When Running) */}
                            {(item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.RUNNING.toLowerCase() && (
                              <button
                                className="btn btn-sm btn-link p-1 text-muted"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickStatusUpdate(item.id, CAMPAIGN_STATUS.PAUSED);
                                }}
                                disabled={statusActionLoadingId === item.id}
                                title="Pause Campaign"
                                style={{ border: 'none', background: 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#e28743', cursor: 'pointer' }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <rect x="6" y="4" width="4" height="16"></rect>
                                  <rect x="14" y="4" width="4" height="16"></rect>
                                </svg>
                              </button>
                            )}

                            {/* Quick Resume Action (Only When Paused - Stopped cannot be resumed) */}
                            {(item.status || '').toLowerCase() === CAMPAIGN_STATUS.PAUSED.toLowerCase() && (
                              <button
                                className="btn btn-sm btn-link p-1 text-muted"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickStatusUpdate(item.id, CAMPAIGN_STATUS.RUNNING);
                                }}
                                disabled={statusActionLoadingId === item.id}
                                title="Resume Campaign"
                                style={{ border: 'none', background: 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#10b981', cursor: 'pointer' }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <polygon points="5 3 19 12 5 21 5 3"></polygon>
                                </svg>
                              </button>
                            )}

                            {/* Quick Stop Action (When Running or Paused) */}
                            {((item.status || CAMPAIGN_STATUS.RUNNING).toLowerCase() === CAMPAIGN_STATUS.RUNNING.toLowerCase() || (item.status || '').toLowerCase() === CAMPAIGN_STATUS.PAUSED.toLowerCase()) && (
                              <button
                                className="btn btn-sm btn-link p-1 text-muted"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setStopModalCampaign(item);
                                }}
                                disabled={statusActionLoadingId === item.id}
                                title="Stop Campaign"
                                style={{ border: 'none', background: 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#ef4444', cursor: 'pointer' }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <rect x="5" y="5" width="14" height="14" rx="2" ry="2"></rect>
                                </svg>
                              </button>
                            )}

                            {/* Edit API Campaign Webhook */}
                            {(item.is_api === true || item.is_api === 'true' || item.is_api === 1) &&
                             (user?.role?.toUpperCase() === 'ADMIN' || user?.role?.toUpperCase() === 'SUPERADMIN') && (
                              <button
                                className="btn btn-sm btn-link p-1 text-muted"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEdit(item);
                                }}
                                title="Edit API Campaign Webhook"
                                style={{ border: 'none', background: 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#9CA3AF', transition: 'color 0.2s', cursor: 'pointer' }}
                                onMouseEnter={e => e.currentTarget.style.color = '#EE5C06'}
                                onMouseLeave={e => e.currentTarget.style.color = '#9CA3AF'}
                              >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                                  <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                                </svg>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!isLoadingCampaigns && campaigns.length > 0 && (
              <Pagination
                currentPage={campaignPage}
                totalPages={campaignTotalPages}
                totalItems={totalCampaignsCount}
                itemsPerPage={campaignItemsPerPage}
                onPageChange={handleCampaignPageChange}
                onItemsPerPageChange={handleCampaignItemsPerPageChange}
                itemName="campaigns"
              />
            )}
          </div>
        </div>
      </div>

      {/* CREATE CAMPAIGN MODAL WITH COLUMN MAPPINGS */}
      <Modal show={showCreateModal} onHide={() => setShowCreateModal(false)} centered size="xl">
        <Modal.Header closeButton style={{ borderBottom: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <Modal.Title style={{ fontWeight: 800, fontSize: '1.25rem' }}>Create Dialer Campaign</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {createError && (
            <Alert variant="danger" className="mb-4 d-flex align-items-center gap-2" style={{ borderRadius: '12px' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <span>{createError}</span>
            </Alert>
          )}

          {uploadValidationErrors && uploadValidationErrors.length > 0 && (
            <div className="mb-4 p-3 bg-light border border-danger rounded text-danger small" style={{ borderRadius: '12px' }}>
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="text-danger small font-weight-bold mb-0">VALIDATION FAILURE SUMMARY ({uploadValidationErrors.length})</h6>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger py-0 px-2"
                  style={{ fontSize: '0.75rem', borderRadius: '6px' }}
                  onClick={() => setUploadValidationErrors([])}
                >
                  Dismiss
                </button>
              </div>
              <ul className="ps-3 mb-0" style={{ maxHeight: '180px', overflowY: 'auto' }}>
                {uploadValidationErrors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {createStep === 1 ? (
            <div className="row g-4">
              <div className={isApi ? "col-12" : "col-md-6 border-end"} style={{ borderColor: 'rgba(22, 22, 22, 0.08)' }}>
                <h5 style={{ fontWeight: 800, fontSize: '1rem' }} className="mb-3">Campaign Specifications</h5>
                <div className="mb-3">
                  <label htmlFor="campaign-name-input" className="form-label small text-secondary" style={{ fontWeight: 700 }}>Campaign Name <span className="text-danger">*</span></label>
                  <input
                    id="campaign-name-input"
                    type="text"
                    className="form-control glass-input py-2 px-3"
                    placeholder="Enter campaign name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    style={{ borderRadius: '10px' }}
                  />
                </div>
                <div className="form-check form-switch mb-3 p-0 d-flex align-items-center justify-content-between">
                  <label htmlFor="campaign-workflow-switch" className="form-check-label small text-secondary" style={{ fontWeight: 700, cursor: 'pointer' }}>Enable Workflow</label>
                  <input
                    id="campaign-workflow-switch"
                    className="form-check-input ms-0"
                    type="checkbox"
                    checked={workflowEnabled}
                    onChange={(e) => {
                      const isChecked = e.target.checked;
                      setWorkflowEnabled(isChecked);
                      if (isChecked) {
                        setRetryEnabled(false);
                      }
                    }}
                    style={{ width: '40px', height: '20px', cursor: 'pointer' }}
                  />
                </div>

                {!workflowEnabled ? (
                  <div className="mb-3">
                    {/* OEM and Use Case Filters to easily find agents (Super Admin Only) */}
                    {user?.role?.toUpperCase() === 'SUPERADMIN' && (
                      <div className="row g-2 mb-2">
                        <div className="col-md-6">
                          <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.72rem' }}>
                            Filter by OEM
                          </label>
                          <SearchableDropdown
                            value={modalAgentOemFilter}
                            onChange={(val) => setModalAgentOemFilter(val)}
                            options={[
                              { id: 'All', name: 'All OEMs' },
                              ...AGENT_OEMS.map(o => ({ id: o, name: o }))
                            ]}
                            placeholder="Search OEM..."
                          />
                        </div>
                        <div className="col-md-6">
                          <label className="form-label small text-secondary mb-1" style={{ fontWeight: 700, fontSize: '0.72rem' }}>
                            Filter by Use Case
                          </label>
                          <SearchableDropdown
                            value={modalAgentUseCaseFilter}
                            onChange={(val) => setModalAgentUseCaseFilter(val)}
                            options={[
                              { id: 'All', name: 'All Use Cases' },
                              ...AGENT_USE_CASES.map(u => ({ id: u, name: u }))
                            ]}
                            placeholder="Search Use Case..."
                          />
                        </div>
                      </div>
                    )}

                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <label htmlFor="campaign-agent-select" className="form-label small text-secondary mb-0" style={{ fontWeight: 700 }}>
                        Assign Call Agent <span className="text-danger">*</span>
                      </label>
                      {user?.role?.toUpperCase() === 'SUPERADMIN' && (modalAgentOemFilter !== 'All' || modalAgentUseCaseFilter !== 'All') && (
                        <button
                          type="button"
                          className="btn btn-link p-0 text-decoration-none text-muted"
                          style={{ fontSize: '0.72rem' }}
                          onClick={() => {
                            setModalAgentOemFilter('All');
                            setModalAgentUseCaseFilter('All');
                          }}
                        >
                          Clear Filters ({modalFilteredAgents.length} agents)
                        </button>
                      )}
                    </div>
                    <SearchableDropdown
                      id="campaign-agent-select"
                      options={[
                        { id: '', name: '-- Choose Agent Profile --' },
                        ...modalFilteredAgents.map(a => ({
                          id: a.id,
                          name: `${a.agent_name}${a.oem || a.use_case ? ` (${[a.oem, a.use_case].filter(Boolean).join(' · ')})` : ''}`
                        }))
                      ]}
                      value={agentId}
                      onChange={(val) => setAgentId(val)}
                      placeholder="Search agent by name, OEM, or use case..."
                    />
                  </div>
                ) : (
                  <div className="mb-3">
                    <label htmlFor="campaign-workflow-select" className="form-label small text-secondary" style={{ fontWeight: 700 }}>Select Workflow <span className="text-danger">*</span></label>
                    <CustomDropdown
                      id="campaign-workflow-select"
                      options={[
                        { id: '', name: '-- Select Active Workflow --' },
                        ...activeWorkflows.map(w => ({ id: w.id, name: w.name }))
                      ]}
                      value={selectedWorkflowId}
                      onChange={(val) => setSelectedWorkflowId(val)}
                    />
                    {activeWorkflows.length === 0 && (
                      <small className="text-warning d-block mt-1">No active workflows found. Create and publish a workflow under Workflows sidebar menu first.</small>
                    )}
                  </div>
                )}
                <div className="form-check form-switch mb-3 p-0 d-flex align-items-center justify-content-between">
                  <label htmlFor="campaign-api-switch" className="form-check-label small text-secondary" style={{ fontWeight: 700, cursor: 'pointer' }}>API Trigger Enabled</label>
                  <input
                    id="campaign-api-switch"
                    className="form-check-input ms-0"
                    type="checkbox"
                    checked={isApi}
                    onChange={(e) => setIsApi(e.target.checked)}
                    style={{ width: '40px', height: '20px', cursor: 'pointer' }}
                  />
                </div>

                {isApi && (
                  <div className="mb-3">
                    <label htmlFor="campaign-webhook-url-input" className="form-label small text-secondary" style={{ fontWeight: 700 }}>
                      Webhook Target URL <span className="text-danger">*</span>
                    </label>
                    <input
                      id="campaign-webhook-url-input"
                      type="url"
                      className="form-control glass-input py-2 px-3"
                      placeholder="https://your-server.com/webhook"
                      value={webhookTargetUrl}
                      onChange={(e) => setWebhookTargetUrl(e.target.value)}
                      style={{ borderRadius: '10px' }}
                      required
                    />
                  </div>
                )}

                {!isApi && !workflowEnabled && (
                  <>
                    <div className="form-check form-switch mb-3 p-0 d-flex align-items-center justify-content-between">
                      <label htmlFor="campaign-retry-switch" className="form-check-label small text-secondary" style={{ fontWeight: 700, cursor: 'pointer' }}>Enable Automatic Retries</label>
                      <input
                        id="campaign-retry-switch"
                        className="form-check-input ms-0"
                        type="checkbox"
                        checked={retryEnabled}
                        onChange={(e) => {
                          setRetryEnabled(e.target.checked);
                          if (e.target.checked && retryIntervals.length === 0) {
                            setRetryIntervals([{ type: 'HOUR', value: 1 }]);
                          }
                        }}
                        style={{ width: '40px', height: '20px', cursor: 'pointer' }}
                      />
                    </div>

                    {retryEnabled && (
                      <div className="p-3 bg-light rounded-3 mb-3 border">
                        <div className="d-flex align-items-center justify-content-between mb-3">
                          <label htmlFor="campaign-retry-max-select" className="form-label small text-secondary m-0" style={{ fontWeight: 700 }}>Retry Attempts (Additional Retries):</label>
                          <div style={{ width: '220px' }}>
                            <CustomDropdown
                              id="campaign-retry-max-select"
                              options={[
                                { id: 1, name: '1 retry (2 total calls)' },
                                { id: 2, name: '2 retries (3 total calls)' },
                                { id: 3, name: '3 retries (4 total calls)' },
                                { id: 4, name: '4 retries (5 total calls)' }
                              ]}
                              value={retryMax}
                              onChange={(val) => {
                                setRetryMax(val);
                                const count = val;
                                const current = [...retryIntervals];
                                if (current.length < count) {
                                  while (current.length < count) current.push({ type: 'HOUR', value: 1 });
                                } else {
                                  current.splice(count);
                                }
                                setRetryIntervals(current);
                              }}
                            />
                          </div>
                        </div>

                        <h6 style={{ fontWeight: 700, fontSize: '0.85rem' }} className="mb-2 text-dark">Retry Delay Progressive Intervals:</h6>
                        <div className='row'>
                          {retryIntervals.map((interval, idx) => (
                            <div className="col-6" key={idx}>
                              <div className="d-flex align-items-center gap-2 mb-2">
                                <span className="small text-secondary font-weight-bold" style={{ minWidth: '70px', fontSize: '0.75rem' }}>Retry #{idx + 1}:</span>
                                <input
                                  type="number"
                                  className="form-control text-center form-control-sm"
                                  min={1}
                                  value={interval.value}
                                  onChange={(e) => {
                                    const val = parseInt(e.target.value, 10) || 1;
                                    setRetryIntervals(prev => prev.map((item, i) => i === idx ? { ...item, value: val } : item));
                                  }}
                                  style={{ width: '60px', borderRadius: '6px' }}
                                />
                                <select
                                  className="form-select form-select-sm"
                                  value={interval.type}
                                  onChange={(e) => {
                                    setRetryIntervals(prev => prev.map((item, i) => i === idx ? { ...item, type: e.target.value } : item));
                                  }}
                                  style={{ width: '100px', borderRadius: '6px' }}
                                >
                                  <option value="MINUTE">Minutes</option>
                                  <option value="HOUR">Hours</option>
                                  <option value="DAY">Days</option>
                                </select>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="form-check form-switch p-0 d-flex align-items-center justify-content-between pt-3 mt-3 border-top">
                          <div>
                            <label htmlFor="campaign-retry-non-meaningful-switch" className="form-check-label small text-dark m-0" style={{ fontWeight: 700, cursor: 'pointer' }}>
                              Retry on Non-Meaningful Conversation
                            </label>
                            <p className="text-secondary small m-0" style={{ fontSize: '0.75rem' }}>
                              Automatically retry if customer answered but conversation wasn't meaningful.
                            </p>
                          </div>
                          <input
                            id="campaign-retry-non-meaningful-switch"
                            className="form-check-input ms-0"
                            type="checkbox"
                            checked={retryOnNonMeaningful}
                            onChange={(e) => setRetryOnNonMeaningful(e.target.checked)}
                            style={{ width: '40px', height: '20px', cursor: 'pointer' }}
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {!isApi && (
                <div className="col-md-6 d-flex flex-column justify-content-between">
                  <div>
                    <h5 style={{ fontWeight: 800, fontSize: '1rem', color: '#111827' }} className="mb-3">Import Contact Database (Optional)</h5>
                    <p className="text-secondary small mb-3">
                      Load contacts from a dialing sheet (.xlsx or .csv) immediately. You can also skip this and upload contacts later from the campaign page.
                    </p>
                    <div
                      className={`upload-drop-zone p-4 text-center d-flex flex-column align-items-center justify-content-center ${isDragOver ? 'drag-over' : ''} ${selectedFile ? 'file-loaded' : ''}`}
                      onDragEnter={handleDragEnter}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={triggerCreateFileInput}
                      style={{
                        border: '1.5px dashed',
                        borderRadius: '16px',
                        cursor: 'pointer',
                        background: isDragOver ? 'rgba(255, 144, 19, 0.04)' : '#ffffff',
                        borderColor: isDragOver ? '#EE5C06' : '#e2e8f0',
                        transition: 'all 0.25s ease',
                        minHeight: '180px'
                      }}
                    >
                      <input
                        type="file"
                        ref={createFileInputRef}
                        className="d-none"
                        accept=".csv, .xlsx, .xls"
                        onChange={handleFileSelectChange}
                      />

                      {!selectedFile ? (
                        <>
                          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="1.5" className="mb-3">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="12" y1="18" x2="12" y2="12"></line>
                            <polyline points="9 15 12 12 15 15"></polyline>
                          </svg>
                          <h6 style={{ fontWeight: 700, color: '#EE5C06' }} className="mb-2">Drag & drop CSV or Excel here</h6>
                          <p className="text-muted small mb-0">or click to browse local files (max 5MB)</p>
                        </>
                      ) : (
                        <>
                          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="1.5" className="mb-3">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <circle cx="12" cy="14" r="3"></circle>
                          </svg>
                          <h6 style={{ fontWeight: 700, color: '#10b981' }} className="mb-1">Spreadsheet Loaded!</h6>
                          <p className="text-secondary font-monospace small mb-1 text-truncate w-100 px-3">{selectedFile.name}</p>
                          <p className="text-muted small mb-0">({(selectedFile.size / 1024).toFixed(1)} KB) - Click to replace</p>
                        </>
                      )}
                    </div>
                  </div>

                  {!selectedFile ? (
                    <div className="p-3 bg-white border rounded-3 mt-3" style={{ borderRadius: '12px', borderColor: '#e2e8f0' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.825rem', color: '#1f2937', marginBottom: '8px' }}>Spreadsheet Structure Guidelines:</div>
                      <ul className="mb-0 text-secondary" style={{ paddingLeft: '20px', fontSize: '0.785rem', lineHeight: '1.6', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <li>Maximum allowed records: <strong>1000 rows</strong></li>
                        <li>Name and Mobile Number are <strong className="text-danger">required</strong> fields.</li>
                        <li>Mobile numbers must be <strong>valid</strong>.</li>
                        <li>Duplicate mobile numbers within the Excel file will be <strong>detected and highlighted</strong>.</li>
                        <li>Duplicate mobile numbers already existing in the campaign will be <strong>ignored during upload</strong>.</li>
                        <li>Only <strong>unique contacts</strong> will be stored and used for calling.</li>
                      </ul>
                    </div>
                  ) : (
                    <div className="p-3 bg-white border rounded-3 small mt-3" style={{ fontSize: '0.8rem', borderRadius: '12px', borderColor: '#e2e8f0' }}>
                      <div className="d-flex align-items-center gap-2 text-primary" style={{ fontWeight: 700 }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="16" x2="12" y2="12"></line>
                          <line x1="12" y1="8" x2="12.01" y2="8"></line>
                        </svg>
                        <span>Column Mapping Required</span>
                      </div>
                      <p className="mb-0 mt-1 text-secondary">
                        Clicking "Next" will open the column mappings screen to align your file headers with contact fields before deploying.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="row g-4">
              <div className="col-md-6">
                <div className="p-3 border rounded-3 bg-light h-100 d-flex flex-column">
                  <h5 style={{ fontWeight: 800, fontSize: '1rem' }} className="mb-3">Configure Column Mappings</h5>
                  <p className="text-secondary small mb-4">
                    Link your Excel column headers to the target fields. Selected headers will be filtered out from other dropdowns.
                  </p>

                  <div className="row g-3 flex-grow-1">
                    {activeParams.map(field => {
                      const available = getAvailableHeadersForField(field.key);
                      const currentValue = mappings[field.key] || '';
                      const isRequired = field.required === true || field.required === 'true';
                      return (
                        <div className="col-6" key={field.key}>
                          <label className="form-label mb-1 small text-secondary" style={{ fontWeight: 700 }}>
                            {field.label} {isRequired ? <span className="text-danger">*</span> : <></>}
                          </label>
                          <select
                            className="form-control glass-input py-2 px-3"
                            value={currentValue}
                            onChange={(e) => {
                              setMappings(prev => ({ ...prev, [field.key]: e.target.value }));
                            }}
                            style={{
                              background: '#ffffff',
                              color: '#161616',
                              cursor: 'pointer',
                              borderRadius: '10px',
                              border: isRequired && !currentValue ? '1px solid #ef4444' : '1px solid rgba(22, 22, 22, 0.12)'
                            }}
                          >
                            <option value="">-- Choose Excel Column --</option>
                            {currentValue && !available.includes(currentValue) && (
                              <option value={currentValue}>{currentValue}</option>
                            )}
                            {available.map(h => (
                              <option key={h} value={h}>{h}</option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="p-3 border rounded-3 bg-light h-100 d-flex flex-column">
                  <h5 style={{ fontWeight: 800, fontSize: '1rem' }} className="mb-3">Spreadsheet Preview & Diagnostics</h5>
                  <p className="text-secondary small mb-3">
                    Confirm how headers and rows have been parsed from <strong>{selectedFile?.name}</strong>.
                  </p>

                  <div className="table-responsive border bg-white rounded-3 flex-grow-1" style={{ maxHeight: '240px', overflowY: 'auto' }}>
                    <table className="table align-middle mb-0" style={{ fontSize: '0.775rem' }}>
                      <thead className="bg-light sticky-top">
                        <tr>
                          {excelHeaders.map(h => (
                            <th key={h} className="text-secondary py-2 px-2" style={{ fontWeight: 700 }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {parsedRows.slice(0, 5).map((row, idx) => {
                          const isDuplicate = duplicateInfo.duplicateRowIndices.has(idx);
                          return (
                            <tr key={idx} style={isDuplicate ? { backgroundColor: 'rgba(239, 68, 68, 0.15)', borderLeft: '4px solid #ef4444' } : {}}>
                              {excelHeaders.map(h => (
                                <td key={h} className="py-2 px-2 text-truncate" style={{ maxWidth: '120px', color: isDuplicate && h === mappings.number ? '#ef4444' : 'inherit', fontWeight: isDuplicate && h === mappings.number ? 'bold' : 'normal' }}>
                                  {h === mappings.due_date
                                    ? formatExcelDate(row[h])
                                    : (row[h] instanceof Date ? formatExcelDate(row[h]) : (row[h] !== undefined ? String(row[h]) : '-'))
                                  }
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {duplicateInfo.count > 0 && (
                    <div className="mt-3 p-2 bg-danger bg-opacity-10 border border-danger border-opacity-30 rounded-3 d-flex align-items-center gap-2 text-danger">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="flex-shrink-0">
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                        <line x1="12" y1="9" x2="12" y2="13"></line>
                        <line x1="12" y1="17" x2="12.01" y2="17"></line>
                      </svg>
                      <div className="small font-weight-bold" style={{ fontSize: '0.725rem' }}>
                        Found {duplicateInfo.count} duplicate mobile number rows. Resolve these in your spreadsheet before submitting.
                      </div>
                    </div>
                  )}

                  <div className="p-2 border rounded-3 bg-white mt-3 text-muted small" style={{ fontSize: '0.725rem' }}>
                    Successfully parsed <strong>{parsedRows.length}</strong> total data rows.
                  </div>
                </div>
              </div>
            </div>
          )}
        </Modal.Body>
        <Modal.Footer style={{ borderTop: '1px solid rgba(22, 22, 22, 0.08)' }}>
          {createStep === 1 ? (
            <>
              <button className="glass-btn-secondary py-2 px-3.5" onClick={() => setShowCreateModal(false)}>
                Cancel
              </button>
              <button
                className="glass-btn-primary py-2 px-3.5"
                onClick={handleDeployCampaignFlow}
                disabled={isUploading}
              >
                {selectedFile ? 'Next' : 'Deploy Campaign'}
              </button>
            </>
          ) : (
            <>
              <button
                className="glass-btn-secondary py-2 px-3.5"
                onClick={() => {
                  setCreateStep(1);
                  setCreateError(null);
                }}
                disabled={isUploading}
              >
                Back
              </button>
              <button
                className="glass-btn-primary py-2 px-3.5"
                onClick={handleDeployCampaignFlow}
                disabled={
                  isUploading ||
                  (activeParams.find(p => p.db_field === 'name') ? !mappings[activeParams.find(p => p.db_field === 'name').key] : true) ||
                  (activeParams.find(p => p.db_field === 'number') ? !mappings[activeParams.find(p => p.db_field === 'number').key] : true) ||
                  activeParams.some(p => (p.required === true || p.required === 'true') && !mappings[p.key]) ||
                  duplicateInfo.count > 0
                }
              >
                {isUploading ? (
                  <>
                    <Spinner size="sm" animation="border" className="me-2" />
                    Deploying...
                  </>
                ) : 'Deploy Campaign'}
              </button>
            </>
          )}
        </Modal.Footer>
      </Modal>

      {/* EDIT CAMPAIGN MODAL */}
      <Modal show={showEditModal} onHide={() => setShowEditModal(false)} centered size="xl">
        <Modal.Header closeButton style={{ borderBottom: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <Modal.Title style={{ fontWeight: 800, fontSize: '1.25rem' }}>Edit Dialer Campaign</Modal.Title>
        </Modal.Header>

        <Modal.Body>
          {editError && (
            <div className="d-flex align-items-center gap-2 mb-4 p-3" style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.18)', borderRadius: '10px', color: '#dc2626', fontSize: '0.875rem' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <span>{editError}</span>
            </div>
          )}

          <div className="row g-4">
            {/* ── Left: Campaign Specifications ─────────────────────────── */}
            <div className="col-md-6 border-end" style={{ borderColor: 'rgba(22, 22, 22, 0.08)' }}>
              <h5 style={{ fontWeight: 800, fontSize: '1rem' }} className="mb-3">Campaign Specifications</h5>

              {/* Campaign Name */}
              <div className="mb-3">
                <label htmlFor="edit-campaign-name-input" className="form-label small text-secondary" style={{ fontWeight: 700 }}>Campaign Name <span className="text-danger">*</span></label>
                <input
                  id="edit-campaign-name-input"
                  type="text"
                  className="form-control glass-input py-2 px-3"
                  placeholder="Enter campaign name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  style={{ borderRadius: '10px' }}
                />
              </div>

              <div className="mb-3">
                <label htmlFor="edit-campaign-agent-select" className="form-label small text-secondary" style={{ fontWeight: 700 }}>Assign Call Agent <span className="text-danger">*</span></label>
                <CustomDropdown
                  id="edit-campaign-agent-select"
                  options={[
                    { id: '', name: '-- Choose Agent Profile --' },
                    ...agents.map(a => ({ id: a.id, name: a.agent_name }))
                  ]}
                  value={editAgentId}
                  onChange={(val) => setEditAgentId(val)}
                  disabled={true}
                />
              </div>

              {/* Toggle row: API switch & Retry switch */}
              <div className="form-check form-switch mb-3 p-0 d-flex align-items-center justify-content-between">
                <label htmlFor="edit-campaign-api-switch" className="form-check-label small text-secondary" style={{ fontWeight: 700, cursor: 'pointer' }}>API Trigger Enabled</label>
                <input
                  id="edit-campaign-api-switch"
                  className="form-check-input ms-0"
                  type="checkbox"
                  checked={editIsApi}
                  disabled={true}
                  style={{ width: '40px', height: '20px', cursor: 'not-allowed' }}
                />
              </div>

              {editIsApi && (
                <div className="mb-3">
                  <label htmlFor="edit-campaign-webhook-url-input" className="form-label small text-secondary" style={{ fontWeight: 700 }}>
                    Webhook Target URL <span className="text-danger">*</span>
                  </label>
                  <input
                    id="edit-campaign-webhook-url-input"
                    type="url"
                    className="form-control glass-input py-2 px-3"
                    placeholder="https://your-server.com/webhook"
                    value={editWebhookTargetUrl}
                    onChange={(e) => setEditWebhookTargetUrl(e.target.value)}
                    style={{ borderRadius: '10px' }}
                    required
                  />
                </div>
              )}

              {!editIsApi && (
                <>
                  <div className="form-check form-switch mb-3 p-0 d-flex align-items-center justify-content-between">
                    <label htmlFor="edit-campaign-retry-switch" className="form-check-label small text-secondary" style={{ fontWeight: 700, cursor: 'pointer' }}>Enable Automatic Retries</label>
                    <input
                      id="edit-campaign-retry-switch"
                      className="form-check-input ms-0"
                      type="checkbox"
                      checked={editRetryEnabled}
                      onChange={(e) => {
                        setEditRetryEnabled(e.target.checked);
                        if (e.target.checked && editRetryIntervals.length === 0) {
                          setEditRetryIntervals([{ type: 'HOUR', value: 1 }]);
                        }
                      }}
                      style={{ width: '40px', height: '20px', cursor: 'pointer' }}
                    />
                  </div>

                  {/* Retry config — shown when retry enabled */}
                  {editRetryEnabled && (
                    <div className="p-3 bg-light rounded-3 mb-3 border">
                      <div className="d-flex align-items-center justify-content-between mb-3">
                        <label htmlFor="edit-campaign-retry-max-select" className="form-label small text-secondary m-0" style={{ fontWeight: 700 }}>Retry Attempts (Additional Retries):</label>
                        <div style={{ width: '220px' }}>
                          <CustomDropdown
                            id="edit-campaign-retry-max-select"
                            options={[
                              { id: 1, name: '1 retry (2 total calls)' },
                              { id: 2, name: '2 retries (3 total calls)' },
                              { id: 3, name: '3 retries (4 total calls)' },
                              { id: 4, name: '4 retries (5 total calls)' }
                            ]}
                            value={editRetryMax}
                            onChange={(val) => {
                              setEditRetryMax(val);
                              const count = val;
                              const current = [...editRetryIntervals];
                              if (current.length < count) {
                                while (current.length < count) current.push({ type: 'HOUR', value: 1 });
                              } else {
                                current.splice(count);
                              }
                              setEditRetryIntervals(current);
                            }}
                          />
                        </div>
                      </div>

                      <h6 style={{ fontWeight: 700, fontSize: '0.85rem' }} className="mb-2 text-dark">Retry Delay Progressive Intervals:</h6>
                      <div className='row'>
                        {editRetryIntervals.map((interval, idx) => (
                          <div className="col-6" key={idx}>
                            <div className="d-flex align-items-center gap-2 mb-2">
                              <span className="small text-secondary font-weight-bold" style={{ minWidth: '70px', fontSize: '0.75rem' }}>Retry #{idx + 1}:</span>
                              <input
                                type="number"
                                className="form-control text-center form-control-sm"
                                min={1}
                                value={interval.value}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10) || 1;
                                  setEditRetryIntervals(prev => prev.map((item, i) => i === idx ? { ...item, value: val } : item));
                                }}
                                style={{ width: '60px', borderRadius: '6px' }}
                              />
                              <select
                                className="form-select form-select-sm"
                                value={interval.type}
                                onChange={(e) => {
                                  setEditRetryIntervals(prev => prev.map((item, i) => i === idx ? { ...item, type: e.target.value } : item));
                                }}
                                style={{ width: '100px', borderRadius: '6px' }}
                              >
                                <option value="MINUTE">Minutes</option>
                                <option value="HOUR">Hours</option>
                                <option value="DAY">Days</option>
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="form-check form-switch p-0 d-flex align-items-center justify-content-between pt-3 mt-3 border-top">
                        <div>
                          <label htmlFor="edit-campaign-retry-non-meaningful-switch" className="form-check-label small text-dark m-0" style={{ fontWeight: 700, cursor: 'pointer' }}>
                            Retry on Non-Meaningful Conversation
                          </label>
                          <p className="text-secondary small m-0" style={{ fontSize: '0.75rem' }}>
                            Automatically retry if customer answered but conversation wasn't meaningful.
                          </p>
                        </div>
                        <input
                          id="edit-campaign-retry-non-meaningful-switch"
                          className="form-check-input ms-0"
                          type="checkbox"
                          checked={editRetryOnNonMeaningful}
                          onChange={(e) => setEditRetryOnNonMeaningful(e.target.checked)}
                          style={{ width: '40px', height: '20px', cursor: 'pointer' }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* ── Right: Info / Guidelines ───────────────────────────────── */}
            <div className="col-md-6 d-flex flex-column justify-content-between">
              <div>
                <h5 style={{ fontWeight: 800, fontSize: '1rem', color: '#111827' }} className="mb-3">Campaign Info</h5>

                {/* Campaign badge */}
                <div className="d-flex align-items-center gap-3 mb-4 p-3" style={{ background: 'rgba(255,144,19,0.06)', border: '1px dashed rgba(255,144,19,0.3)', borderRadius: '12px' }}>
                  <div style={{ width: 44, height: 44, borderRadius: 10, background: 'rgba(255,144,19,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#EE5C06' }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    </svg>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#111827' }}>{editName || 'Campaign Name'}</div>
                    <div style={{ fontSize: '0.78rem', color: '#6B7280', marginTop: 2 }}>
                      {agents.find(a => a.id === editAgentId)?.agent_name || 'No agent assigned'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Guidelines / Info Card */}
              <div className="p-3 bg-white border rounded-3 mt-3" style={{ borderRadius: '12px', borderColor: '#e2e8f0' }}>
                <div style={{ fontWeight: 700, fontSize: '0.825rem', color: '#1f2937', marginBottom: '8px' }}>Update Guidelines:</div>
                <ul className="mb-0 text-secondary" style={{ paddingLeft: '20px', fontSize: '0.785rem', lineHeight: '1.6', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <li>Agent changes take effect on the <strong>next call cycle</strong>.</li>
                  <li>Retry settings update immediately for <strong>pending contacts</strong>.</li>
                  <li>Changes to the campaign name will sync across all historical call logs.</li>
                </ul>
              </div>
            </div>
          </div>
        </Modal.Body>

        <Modal.Footer style={{ borderTop: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <button
            className="glass-btn-secondary py-2 px-3.5"
            onClick={() => setShowEditModal(false)}
          >
            Cancel
          </button>
          <button
            className="glass-btn-primary py-2 px-3.5"
            onClick={handleUpdateCampaign}
          >
            Save Changes
          </button>
        </Modal.Footer>
      </Modal>


      {/* DELETE CAMPAIGN CONFIRMATION MODAL */}
      <Modal show={showDeleteModal} onHide={() => setShowDeleteModal(false)} centered>
        <Modal.Header closeButton style={{ borderBottom: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <Modal.Title style={{ fontWeight: 800, fontSize: '1.25rem' }}>Soft-Delete Dialer Channel</Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4">
          <div className="d-flex align-items-start gap-3">
            <div className="p-2 bg-danger bg-opacity-10 text-danger rounded-circle">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                <line x1="12" y1="9" x2="12" y2="13"></line>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
              </svg>
            </div>
            <div>
              <h5 style={{ fontWeight: 700 }} className="mb-2 text-dark">Confirm Campaign Deletion</h5>
              <p className="text-secondary small mb-3">
                Are you sure you want to delete campaign <strong className="text-primary">{selectedCampaign?.name}</strong>?
              </p>
              <div className="p-3 bg-light rounded-3 text-secondary small" style={{ fontSize: '0.75rem' }}>
                Note: Deleting a campaign does not purge historical call records, but will immediately disable automatic dialing, terminate trigger channels, and set active call channels to inactive.
              </div>
            </div>
          </div>
        </Modal.Body>
        <Modal.Footer style={{ borderTop: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <button className="glass-btn-secondary py-2 px-3.5" onClick={() => setShowDeleteModal(false)}>
            Cancel
          </button>
          <button className="btn btn-danger py-2 px-3.5 font-weight-bold" onClick={handleDeleteCampaign} style={{ borderRadius: '12px' }}>
            Yes, Delete Channel
          </button>
        </Modal.Footer>
      </Modal>
      {/* Quick Stop Campaign Confirmation Modal */}
      <Modal show={Boolean(stopModalCampaign)} onHide={() => setStopModalCampaign(null)} centered>
        <Modal.Header closeButton style={{ borderBottom: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <Modal.Title style={{ fontWeight: 800, fontSize: '1.2rem', color: '#ef4444' }}>Stop Campaign</Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4">
          <p className="text-secondary mb-2" style={{ fontSize: '0.9rem' }}>
            Are you sure you want to stop campaign <strong>"{stopModalCampaign?.name}"</strong>?
          </p>
          <p className="small text-muted mb-0">
            Stopping the campaign will halt ongoing dialing and freeze pending retries. <strong>Note: A stopped campaign cannot be resumed.</strong>
          </p>
        </Modal.Body>
        <Modal.Footer style={{ borderTop: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <button className="glass-btn-secondary py-2 px-3.5" onClick={() => setStopModalCampaign(null)}>
            Cancel
          </button>
          <button
            className="btn btn-danger py-2 px-3.5"
            onClick={async () => {
              const camp = stopModalCampaign;
              setStopModalCampaign(null);
              if (camp) {
                await handleQuickStatusUpdate(camp.id, CAMPAIGN_STATUS.STOPPED);
              }
            }}
            style={{ borderRadius: '10px', fontWeight: 600 }}
          >
            Yes, Stop Campaign
          </button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}

export default Campaign;
