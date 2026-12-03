import { useEffect, useState, useMemo, useRef } from 'react';
import axios from 'axios';
import { Modal, Spinner, Alert } from 'react-bootstrap';
import * as XLSX from 'xlsx';
import Pagination from './Pagination';
import { formatExcelDate, formatExportEntityValue } from '../utils/date';
import { CAMPAIGN_STATUS } from '../config/constants';

function CampaignContacts({ campaignId, campaignName, campaignStatus, showUploadModal, setShowUploadModal, onUploadSuccess, initialGoalFilter, onClearGoalFilter }) {
  const [contacts, setContacts] = useState([]);
  const [totalContactsCount, setTotalContactsCount] = useState(0);
  const [isLoadingContacts, setIsLoadingContacts] = useState(false);
  const [contactPage, setContactPage] = useState(1);
  const [contactItemsPerPage, setContactItemsPerPage] = useState(10);
  const [campaign, setCampaign] = useState(null);
  const [isGoalFiltered, setIsGoalFiltered] = useState(!!initialGoalFilter);

  useEffect(() => {
    setIsGoalFiltered(!!initialGoalFilter);
  }, [initialGoalFilter]);

  const contactTotalPages = useMemo(() => Math.max(1, Math.ceil(totalContactsCount / contactItemsPerPage)), [totalContactsCount, contactItemsPerPage]);

  // Upload modal state
  const [selectedFile, setSelectedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [uploadValidationErrors, setUploadValidationErrors] = useState([]);
  const [uploadSuccess, setUploadSuccess] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Field Mapping multi-step upload states
  const [uploadStep, setUploadStep] = useState(1); // 1: file drop/select, 2: field mapping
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
    return getAgentParams(campaign?.agent);
  }, [campaign]);

  const fileInputRef = useRef(null);

  const activeGoalLabel = useMemo(() => {
    if (initialGoalFilter?.goalLabel) return initialGoalFilter.goalLabel;
    const goalKey = campaign?.agent?.goal_key || 'appointment_status';
    const goalParam = campaign?.agent?.parameters?.find(p => p && p.key === goalKey);
    if (goalParam && goalParam.label) return goalParam.label;
    return goalKey.split('_').map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : '').join(' ');
  }, [initialGoalFilter, campaign]);

  const fetchContacts = async (page = contactPage, limit = contactItemsPerPage, filterGoal = isGoalFiltered) => {
    if (!campaignId) return;
    setIsLoadingContacts(true);
    try {
      const params = { page, limit };
      if (filterGoal) {
        params.goalFilter = 'true';
      }
      const res = await axios.get(`/api/campaign/${campaignId}`, {
        params
      });
      setCampaign(res.data.campaign || null);
      setContacts(res.data.contacts || []);
      setTotalContactsCount(res.data.pagination?.total || 0);
    } catch (err) {
      console.error('Failed to fetch campaign contacts:', err);
    } finally {
      setIsLoadingContacts(false);
    }
  };

  useEffect(() => {
    setContactPage(1);
    fetchContacts(1, contactItemsPerPage, isGoalFiltered);
  }, [campaignId, isGoalFiltered]);

  useEffect(() => {
    fetchContacts(contactPage, contactItemsPerPage, isGoalFiltered);
  }, [contactPage, contactItemsPerPage]);

  const handleContactPageChange = (page) => {
    if (page >= 1 && page <= contactTotalPages) {
      setContactPage(page);
    }
  };

  const handleContactItemsPerPageChange = (newLimit) => {
    setContactItemsPerPage(newLimit);
    setContactPage(1);
  };

  // Exclude selected columns from other dropdowns in field mapping
  const getAvailableHeadersForField = (currentField) => {
    const selectedHeaders = Object.entries(mappings)
      .filter(([field, value]) => field !== currentField && value !== '')
      .map(([field, value]) => value);

    return excelHeaders.filter(header => !selectedHeaders.includes(header));
  };

  // Trigger file dialog
  const triggerFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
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

  // Client-side Excel/CSV Reader and Parser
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
          if (rows.length > 1000) {
            const limitErrMsg = `Maximum allowed limit is 1000 rows. Your file contains ${rows.length} rows.`;
            setUploadError(limitErrMsg);
            setSelectedFile(null);
            setExcelHeaders([]);
            setParsedRows([]);
            if (fileInputRef.current) fileInputRef.current.value = '';
            return;
          }

          // Extract unique headers
          const headers = Array.from(new Set(rows.flatMap(r => Object.keys(r))));
          setExcelHeaders(headers);
          setParsedRows(rows);
          setUploadError(null);

          // Auto-detect columns based on name mapping matches case-insensitively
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

  // useMemo hook to detect duplicate mobile numbers in the uploaded Excel data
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

  const handleUploadContacts = async () => {
    const nameParam = activeParams.find(p => p.db_field === 'name');
    const numberParam = activeParams.find(p => p.db_field === 'number');
    const mappedNameCol = nameParam ? mappings[nameParam.key] : null;
    const mappedNumberCol = numberParam ? mappings[numberParam.key] : null;

    if (!mappedNameCol || !mappedNumberCol) {
      setUploadError(`Please map both ${nameParam?.label || 'Name'} and ${numberParam?.label || 'Mobile Number'} columns before submitting.`);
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
      setUploadError(`Please map required columns: ${missingRequired.join(', ')} before submitting.`);
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    setUploadValidationErrors([]);
    setUploadSuccess(null);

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

      // Also add other unmapped headers to additional_context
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
      const res = await axios.post('/api/contact/upload-mapped', {
        campaign_id: campaignId,
        contacts: mappedContacts
      });
      const { uniqueStored, duplicatesIgnored } = res.data;
      const successMsg = `Contacts uploaded successfully. ${uniqueStored} contacts are ready for calling. ${duplicatesIgnored} duplicate mobile numbers were found and ignored.`;

      setSelectedFile(null);
      setExcelHeaders([]);
      setParsedRows([]);
      setMappings({});
      setUploadStep(1);
      setShowUploadModal(false);

      if (onUploadSuccess) {
        onUploadSuccess(successMsg);
      }
      setContactPage(1);
      fetchContacts(1);
    } catch (err) {
      console.error('Mapped Upload failed:', err);
      const resData = err.response?.data;
      if (err.response?.status === 413) {
        setUploadError('File payload is too large for the server. Please reduce row count or file size.');
      } else if (resData?.errors && Array.isArray(resData.errors)) {
        setUploadValidationErrors(resData.errors);
        setUploadError('Spreadsheet row validation failed. See row errors below.');
      } else {
        setUploadError(resData?.message || 'An error occurred during mapped file upload. Please verify column mappings.');
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownloadCSV = async () => {
    if (!campaignId) return;

    try {
      const isWorkflow = !!campaign?.workflow_enabled;
      const res = await axios.get(`/api/campaign/${campaignId}`, {
        params: {
          export: isWorkflow ? 'excel' : 'csv',
          ...(isGoalFiltered ? { goalFilter: 'true' } : {})
        },
        responseType: 'blob'
      });

      const contentType = res.headers['content-type'] || '';
      if (contentType.includes('spreadsheetml') || contentType.includes('excel') || isWorkflow) {
        const blob = new Blob([res.data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `workflow-campaign-${(campaignName || campaignId).toString().replace(/\s+/g, '_')}-contacts.xlsx`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        return;
      }

      if (contentType.includes('text/csv')) {
        const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `workflow-campaign-${campaignId}-contacts.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        return;
      }

      const text = await res.data.text();
      const fullDetails = JSON.parse(text);
      if (!fullDetails.contacts || fullDetails.contacts.length === 0) {
        alert('No contact records found in this campaign to download.');
        return;
      }

      const formatDuration = (seconds) => {
        if (!seconds) return '0s';
        if (seconds < 60) return `${seconds}s`;
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}m ${secs}s`;
      };

      const histories = fullDetails.histories || [];
      const contactHistoriesMap = {};
      histories.forEach(h => {
        if (!h.contact_id) return;
        if (!contactHistoriesMap[h.contact_id]) contactHistoriesMap[h.contact_id] = [];
        contactHistoriesMap[h.contact_id].push(h);
      });
      Object.values(contactHistoriesMap).forEach(calls => {
        calls.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      });

      const goalKey = campaign?.agent?.goal_key || 'appointment_status';
      const goalValue = campaign?.agent?.goal_value;
      const isGoalAchieved = (val) => {
        if (val === null || val === undefined) return false;
        if (typeof val === 'boolean') {
          if (goalValue !== undefined && goalValue !== null && goalValue !== '') {
            return String(val).toLowerCase().trim() === String(goalValue).toLowerCase().trim();
          }
          return val === true;
        }
        const str = String(val).toLowerCase().trim();
        if (goalValue !== undefined && goalValue !== null && goalValue !== '') {
          return str === String(goalValue).toLowerCase().trim();
        }
        return str === 'yes' || str === 'true' || str === 'success' || str === 'booked' || str === 'completed';
      };

      const isExcludedExportEntity = (key) => {
        if (!key) return true;
        const normalized = String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
        const excludedKeys = [
          'answers',
          'tenantid',
          'userturns',
          'customermobile',
          'contactid',
          'appcallid',
          'campaignid',
          'lastsyncedat',
          'lastsyncat',
          'customername',
          'name',
          'mobile',
          'phone',
          'orgid',
          'workflowid',
          'agentid',
          'userid',
          'providercallid',
          'isdirectcall',
          'istestcall'
        ];
        if (excludedKeys.includes(normalized)) return true;

        // Also exclude dynamic entity key if it duplicates any imported contact parameter header
        return activeParams.some(p => {
          const pKeyNorm = String(p.key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const pLabelNorm = String(p.label || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const pFieldNorm = String(p.db_field || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          return normalized === pKeyNorm || normalized === pLabelNorm || normalized === pFieldNorm;
        });
      };

      // Gather unique entity keys dynamically from histories (excluding system metadata and duplicate contact fields)
      const entityKeysSet = new Set();
      histories.forEach(h => {
        const ent = h.extracted_entities;
        if (ent && typeof ent === 'object') {
          Object.keys(ent).forEach(k => {
            if (!isExcludedExportEntity(k)) {
              entityKeysSet.add(k);
            }
          });
        }
      });
      const entityKeys = Array.from(entityKeysSet);

      const formatHeaderLabel = (key) => {
        return key
          .split('_')
          .map(word => {
            if (word === '&') return '&';
            return word.charAt(0).toUpperCase() + word.slice(1);
          })
          .join(' ');
      };

      const contactHeaders = activeParams.map(p => p.label);
      const outcomeHeaders = [
        'Date Imported', 'Call Status', 'Call Duration',
        'Last Call Date', 'Recording URL',
        'Conversation Tone', 'Meaningful Conversation', 'Conversation Summary',
        ...entityKeys.map(k => formatHeaderLabel(k))
      ];

      const headers = [...contactHeaders, ...outcomeHeaders];

      const rows = fullDetails.contacts.map(c => {
        const contactCalls = contactHistoriesMap[c.id] || [];
        const latestCall = contactCalls[0] || null;
        const goalAchievedCall = contactCalls.find(call => {
          const e = call.extracted_entities;
          return e && typeof e === 'object' && isGoalAchieved(e[goalKey]);
        });

        const primaryCall = goalAchievedCall || latestCall;

        const mergedEntities = {};
        for (let i = contactCalls.length - 1; i >= 0; i--) {
          const callEnt = contactCalls[i].extracted_entities;
          if (callEnt && typeof callEnt === 'object') {
            Object.assign(mergedEntities, callEnt);
          }
        }
        if (goalAchievedCall && goalAchievedCall.extracted_entities) {
          Object.assign(mergedEntities, goalAchievedCall.extracted_entities);
        }
        const ent = Object.keys(mergedEntities).length > 0 ? mergedEntities : (primaryCall ? primaryCall.extracted_entities : null);

        const contactValues = activeParams.map(p => {
          let val = '';
          if (p.db_field === 'name') {
            val = c.name || '';
          } else if (p.db_field === 'number') {
            val = c.number || '';
          } else {
            val = c.additional_context?.[p.key] || '';
          }
          return `"${String(val).replace(/"/g, '""')}"`;
        });

        const toneVal = primaryCall
          ? (primaryCall.conversation_tone || ent?.conversation_tone || '')
          : '';
        const meaningfulVal = primaryCall
          ? (goalAchievedCall ? true : (primaryCall.meaningful_conversation !== undefined && primaryCall.meaningful_conversation !== null
            ? primaryCall.meaningful_conversation
            : (ent?.meaningful_conversation !== undefined && ent?.meaningful_conversation !== null ? ent.meaningful_conversation : '')))
          : '';
        const summaryVal = primaryCall
          ? (primaryCall.voice_call_summary_default || ent?.voice_call_summary_default || ent?.conversation_summary || '')
          : '';

        let meaningfulText = '';
        if (meaningfulVal === true || meaningfulVal === 'true' || String(meaningfulVal).toLowerCase() === 'yes') meaningfulText = 'Yes';
        else if (meaningfulVal === false || meaningfulVal === 'false' || String(meaningfulVal).toLowerCase() === 'no') meaningfulText = 'No';

        const displayStatus = goalAchievedCall ? 'CONNECTED' : (latestCall && latestCall.status ? latestCall.status.replace('_', ' ') : 'Not Called');
        const displayDuration = primaryCall && primaryCall.duration ? formatDuration(primaryCall.duration) : '0s';
        const displayCallDate = primaryCall && primaryCall.created_date ? new Date(primaryCall.created_date).toLocaleString() : '';
        const displayRecording = primaryCall && primaryCall.recording_url ? primaryCall.recording_url : (latestCall && latestCall.recording_url ? latestCall.recording_url : '');

        const outcomeValues = [
          `"${new Date(c.created_date).toLocaleString()}"`,
          `"${displayStatus}"`,
          `"${displayDuration}"`,
          `"${displayCallDate}"`,
          `"${displayRecording}"`,
          `"${String(toneVal).replace(/"/g, '""')}"`,
          `"${meaningfulText}"`,
          `"${String(summaryVal).replace(/"/g, '""')}"`
        ];

        const dynamicEntityValues = entityKeys.map(key => {
          const val = ent?.[key];
          if (val === undefined || val === null) return '""';
          const formatted = formatExportEntityValue(key, val);
          return `"${formatted.replace(/"/g, '""')}"`;
        });

        return [...contactValues, ...outcomeValues, ...dynamicEntityValues];
      });

      const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
      const blob = new Blob(['\uFEFF', csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `campaign_${(campaignName || 'contacts').replace(/\s+/g, '_')}_contacts.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Failed to export CSV:', err);
      alert('Failed to generate export file. Please try again.');
    }
  };

  return (
    <div className="campaign-contacts-tab animate-fade-in">
      {isLoadingContacts ? (
        <div className="row g-4">
          <div className="col-12">
            <div className="glass-panel h-100 skeleton-card">
              <div className="skeleton-line m-4" style={{ width: '200px', height: '20px' }}></div>
              <div className="table-responsive">
                <table className="table border align-middle small" style={{ margin: 0 }}>
                  <thead className="bg-light">
                    <tr>
                      <th className="py-2.5 text-secondary px-3">CONTACT NAME</th>
                      <th className="py-2.5 text-secondary px-3">PHONE NUMBER</th>
                      <th className="py-2.5 text-secondary px-3">VEHICLE NUMBER</th>
                      <th className="py-2.5 text-secondary px-3">DUE DATE</th>
                      <th className="py-2.5 text-secondary px-3">CITY</th>
                      <th className="py-2.5 text-secondary px-3">DEALERSHIP</th>
                      <th className="py-2.5 text-secondary px-3">VEHICLE MODEL</th>
                      <th className="py-2.5 text-secondary px-3">SERVICE TYPE</th>
                      <th className="py-2.5 text-secondary px-3 text-end">DATE IMPORTED</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx} className="skeleton-row">
                        <td className="py-2.5 px-3"><div className="skeleton-line" style={{ width: '100px', height: '14px' }}></div></td>
                        <td className="py-2.5 px-3"><div className="skeleton-line" style={{ width: '120px', height: '14px' }}></div></td>
                        <td className="py-2.5 px-3"><div className="skeleton-line" style={{ width: '90px', height: '14px' }}></div></td>
                        <td className="py-2.5 px-3"><div className="skeleton-line" style={{ width: '80px', height: '14px' }}></div></td>
                        <td className="py-2.5 px-3"><div className="skeleton-line" style={{ width: '70px', height: '14px' }}></div></td>
                        <td className="py-2.5 px-3"><div className="skeleton-line" style={{ width: '110px', height: '14px' }}></div></td>
                        <td className="py-2.5 px-3"><div className="skeleton-line" style={{ width: '100px', height: '14px' }}></div></td>
                        <td className="py-2.5 px-3"><div className="skeleton-line" style={{ width: '100px', height: '14px' }}></div></td>
                        <td className="py-2.5 px-3 text-end"><div className="skeleton-line" style={{ width: '130px', height: '14px' }}></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="row g-4">
          <div className="col-12">
            <div className="glass-panel p-4 h-100">
              <div className="d-flex justify-content-between align-items-center mb-4">
                <div className="d-flex align-items-center gap-3">
                  <h4 className="campaign-table-title mb-0" style={{ fontWeight: 800 }}>Associated Contacts</h4>
                  {isGoalFiltered && (
                    <div
                      className="d-flex align-items-center gap-2 px-3 py-1 rounded-pill"
                      style={{
                        background: 'rgba(139, 92, 246, 0.08)',
                        border: '1px solid rgba(139, 92, 246, 0.2)',
                        fontSize: '0.75rem',
                        color: '#8b5cf6',
                        fontWeight: 600
                      }}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
                      </svg>
                      <span>Filter: {activeGoalLabel} = {campaign?.agent?.goal_value || 'Yes'}</span>
                      <button
                        type="button"
                        className="btn-close ms-1"
                        style={{ fontSize: '0.55rem', padding: '2px', cursor: 'pointer' }}
                        onClick={() => {
                          setIsGoalFiltered(false);
                          if (onClearGoalFilter) onClearGoalFilter();
                        }}
                        title="Clear filter and view all contacts"
                      />
                    </div>
                  )}
                </div>
                {contacts.length > 0 && (
                  <button
                    className="btn btn-sm btn-outline-primary d-flex align-items-center gap-2"
                    onClick={handleDownloadCSV}
                    style={{ borderRadius: '10px', fontSize: '0.8rem', padding: '6px 12px', fontWeight: '600' }}
                    title={campaign?.workflow_enabled ? "Download Multi-Agent Excel Report" : "Download CSV Report"}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="7 10 12 15 17 10"></polyline>
                      <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                    <span>{campaign?.workflow_enabled ? 'Excel' : 'CSV'}</span>
                  </button>
                )}
              </div>

              <div className="table-responsive" style={{ maxHeight: '450px', overflowY: 'auto' }}>
                <table className="table border align-middle small text-nowrap" style={{ margin: 0 }}>
                  <thead className="bg-light sticky-top">
                    <tr>
                      {activeParams.map(p => (
                        <th key={p.key} className="py-2.5 text-secondary px-3 text-uppercase" style={{ whiteSpace: 'nowrap' }}>
                          {p.label}
                        </th>
                      ))}
                      <th className="py-2.5 text-secondary px-3 text-end text-uppercase" style={{ whiteSpace: 'nowrap' }}>DATE IMPORTED</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contacts.length === 0 ? (
                      <tr>
                        <td colSpan={activeParams.length + 1} className="py-5 text-center text-muted">
                          No contacts uploaded yet. Click "Upload Contacts" in the header to begin importing dialing sheets.
                        </td>
                      </tr>
                    ) : (
                      contacts.map((contact) => (
                        <tr key={contact.id}>
                          {activeParams.map(p => {
                            if (p.db_field === 'name') {
                              return (
                                <td key={p.key} className="py-2.5 px-3 font-weight-bold" style={{ whiteSpace: 'nowrap' }}>
                                  {contact.name}
                                </td>
                              );
                            }
                            if (p.db_field === 'number') {
                              return (
                                <td key={p.key} className="py-2.5 px-3 font-monospace" style={{ whiteSpace: 'nowrap' }}>
                                  {contact.number}
                                </td>
                              );
                            }

                            const val = contact.additional_context?.[p.key];

                            // Dynamically format date values
                            if (p.key.includes('date') && val) {
                              try {
                                const d = new Date(val);
                                if (!isNaN(d.getTime())) {
                                  const year = d.getUTCFullYear();
                                  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
                                  const day = String(d.getUTCDate()).padStart(2, '0');
                                  return (
                                    <td key={p.key} className="py-2.5 px-3" style={{ whiteSpace: 'nowrap' }}>
                                      {`${year}-${month}-${day}`}
                                    </td>
                                  );
                                }
                              } catch (e) { }
                            }

                            const displayVal = val !== undefined && val !== null ? String(val) : 'N/A';

                            return (
                              <td key={p.key} className="py-2.5 px-3" style={{ maxWidth: '280px' }}>
                                <div
                                  className="text-truncate"
                                  style={{ maxWidth: '280px' }}
                                  title={displayVal !== 'N/A' ? displayVal : undefined}
                                >
                                  {displayVal}
                                </div>
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-3 text-end text-secondary" style={{ whiteSpace: 'nowrap' }}>
                            {new Date(contact.created_date).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                              hour12: false
                            })}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {contacts.length > 0 && (
                <Pagination
                  currentPage={contactPage}
                  totalPages={contactTotalPages}
                  totalItems={totalContactsCount}
                  itemsPerPage={contactItemsPerPage}
                  onPageChange={handleContactPageChange}
                  onItemsPerPageChange={handleContactItemsPerPageChange}
                  itemName="contacts"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* EXTRA-LARGE (XL) UPLOAD CONTACTS MODAL */}
      <Modal show={showUploadModal} onHide={() => setShowUploadModal(false)} centered size="xl">
        <Modal.Header closeButton style={{ borderBottom: '1px solid rgba(22, 22, 22, 0.08)' }}>
          <Modal.Title style={{ fontWeight: 800, fontSize: '1.25rem' }}>Upload Campaign Contacts</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <div className="mb-4 text-center">
            <h6 className="text-secondary small mb-1">TARGET CAMPAIGN</h6>
            <h5 className="mb-0 text-primary" style={{ fontWeight: 700 }}>{campaignName}</h5>
          </div>

          {uploadStep === 1 ? (
            <div className="row g-4">
              {/* Split Left Column: File Drop & Actions */}
              <div className="col-md-6">
                <div className="p-3 border rounded-3 bg-light h-100 d-flex flex-column">
                  <h5 style={{ fontWeight: 800, fontSize: '1rem' }} className="mb-3">Select Spreadsheet</h5>

                  {/* Premium Drag & Drop Area */}
                  <div
                    className={`upload-drop-zone p-4 text-center d-flex flex-column align-items-center justify-content-center flex-grow-1 ${isDragOver ? 'drag-over' : ''} ${selectedFile ? 'file-loaded' : ''}`}
                    onDragEnter={handleDragEnter}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={triggerFileInput}
                    style={{
                      border: '2px dashed rgba(22, 22, 22, 0.15)',
                      borderRadius: '16px',
                      cursor: 'pointer',
                      background: isDragOver ? 'rgba(255, 144, 19, 0.04)' : '#ffffff',
                      borderColor: isDragOver ? '#EE5C06' : 'rgba(22, 22, 22, 0.15)',
                      transition: 'all 0.25s ease',
                      minHeight: '220px'
                    }}
                  >
                    <input
                      type="file"
                      ref={fileInputRef}
                      className="d-none"
                      accept=".csv, .xlsx, .xls"
                      onChange={handleFileSelectChange}
                    />

                    {!selectedFile ? (
                      <>
                        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-secondary mb-3">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                          <polyline points="14 2 14 8 20 8"></polyline>
                          <line x1="12" y1="18" x2="12" y2="12"></line>
                          <polyline points="9 15 12 12 15 15"></polyline>
                        </svg>
                        <h6 style={{ fontWeight: 700 }} className="mb-1 text-primary">Drag & drop CSV or Excel here</h6>
                        <p className="text-muted small mb-0">or click to browse local files (max 5MB)</p>
                      </>
                    ) : (
                      <>
                        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="1.5" className="mb-3">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                          <polyline points="14 2 14 8 20 8"></polyline>
                          <circle cx="12" cy="14" r="3"></circle>
                          <polyline points="12 12 12 14 14 14"></polyline>
                        </svg>
                        <h6 style={{ fontWeight: 700, color: '#10b981' }} className="mb-1">Spreadsheet Loaded!</h6>
                        <p className="text-secondary font-monospace small mb-2 text-truncate w-100 px-3">{selectedFile.name}</p>
                        <p className="text-muted small mb-0">({(selectedFile.size / 1024).toFixed(1)} KB) - Click to replace file</p>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Split Right Column: Alerts, Validation Errors, Guidelines */}
              <div className="col-md-6">
                <div className="p-3 border rounded-3 bg-light h-100 d-flex flex-column">
                  <h5 style={{ fontWeight: 800, fontSize: '1rem' }} className="mb-3">Processing Status & Logs</h5>

                  {uploadError && (
                    <Alert variant="danger" className="glass-alert mb-3">
                      <div className="d-flex align-items-start gap-2">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="8" x2="12" y2="12"></line>
                          <line x1="12" y1="16" x2="12.01" y2="16"></line>
                        </svg>
                        <span>{uploadError}</span>
                      </div>
                    </Alert>
                  )}

                  {uploadSuccess && (
                    <Alert variant="success" className="mb-3 d-flex align-items-center gap-2" style={{ borderRadius: '12px' }}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                        <polyline points="22 4 12 14.01 9 11.01"></polyline>
                      </svg>
                      <span>{uploadSuccess}</span>
                    </Alert>
                  )}

                  {uploadValidationErrors.length > 0 && (
                    <div className="mb-3 flex-grow-1">
                      <h6 className="text-secondary small font-weight-bold mb-2">VALIDATION FAILURE SUMMARY ({uploadValidationErrors.length})</h6>
                      <div
                        className="p-3 border bg-white rounded-3 font-monospace small text-danger"
                        style={{ maxHeight: '150px', overflowY: 'auto', fontSize: '0.8rem' }}
                      >
                        {uploadValidationErrors.map((err, idx) => (
                          <div key={idx} className="mb-1">• {err}</div>
                        ))}
                      </div>
                    </div>
                  )}

                  {!uploadError && !uploadSuccess && uploadValidationErrors.length === 0 && (
                    <div className="flex-grow-1 d-flex align-items-center justify-content-center text-muted p-4 text-center border bg-white rounded-3 mb-3">
                      <p className="small mb-0">No active uploads in progress. Select a spreadsheet on the left and click "Next" to configure field mappings.</p>
                    </div>
                  )}

                  <div className="p-3 bg-white border rounded-3 small mt-auto" style={{ fontSize: '0.8rem' }}>
                    <span style={{ fontWeight: 700 }}>Spreadsheet Structure Guidelines:</span>
                    <ul className="mb-0 mt-2 pl-3 text-secondary d-flex flex-column gap-1.5" style={{ paddingLeft: '20px' }}>
                      <li>Maximum allowed records: <strong>1000 rows</strong></li>
                      <li>Name and Mobile Number are <strong className="text-danger">required</strong> fields.</li>
                      <li>Mobile numbers must be <strong>valid</strong>.</li>
                      <li>Duplicate mobile numbers within the Excel file will be <strong>detected and highlighted</strong>.</li>
                      <li>Duplicate mobile numbers already existing in the campaign will be <strong>ignored during upload</strong>.</li>
                      <li>Only <strong>unique contacts</strong> will be stored and used for calling.</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="row g-4">
              {/* Left Column: Field Mapping Controls */}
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

              {/* Right Column: Spreadsheet Preview Panel */}
              <div className="col-md-6">
                <div className="p-3 border rounded-3 bg-light h-100 d-flex flex-column">
                  <h5 style={{ fontWeight: 800, fontSize: '1rem' }} className="mb-3">Spreadsheet Preview (Top 5 rows)</h5>
                  <p className="text-secondary small mb-3">
                    Confirm how headers and rows have been parsed from <strong>{selectedFile?.name}</strong>.
                  </p>

                  {uploadError && (
                    <Alert variant="danger" className="glass-alert mb-3">
                      <span>{uploadError}</span>
                    </Alert>
                  )}

                  <div className="table-responsive border bg-white rounded-3 flex-grow-1" style={{ maxHeight: '320px', overflowY: 'auto' }}>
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
                    <div className="mt-3 p-3 bg-danger bg-opacity-10 border border-danger border-opacity-30 rounded-3 d-flex align-items-center gap-2 text-danger">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="flex-shrink-0">
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                        <line x1="12" y1="9" x2="12" y2="13"></line>
                        <line x1="12" y1="17" x2="12.01" y2="17"></line>
                      </svg>
                      <div className="small font-weight-bold">
                        Found {duplicateInfo.count} duplicate mobile number rows within the spreadsheet. Please resolve them before submitting.
                      </div>
                    </div>
                  )}

                  <div className="p-2 border rounded-3 bg-white mt-3 text-muted small" style={{ fontSize: '0.725rem' }}>
                    Successfully parsed <strong>{parsedRows.length}</strong> total data rows from spreadsheet.
                  </div>
                </div>
              </div>
            </div>
          )}
        </Modal.Body>
        <Modal.Footer style={{ borderTop: '1px solid rgba(22, 22, 22, 0.08)' }}>
          {uploadStep === 1 ? (
            <>
              <button className="glass-btn-secondary py-2 px-3.5" onClick={() => setShowUploadModal(false)}>
                Close
              </button>
              <button
                className="glass-btn-primary py-2 px-3.5"
                onClick={() => {
                  setUploadError(null);
                  setUploadStep(2);
                }}
                disabled={!selectedFile || excelHeaders.length === 0}
              >
                Next
              </button>
            </>
          ) : (
            <>
              <button
                className="glass-btn-secondary py-2 px-3.5"
                onClick={() => {
                  setUploadStep(1);
                  setUploadError(null);
                }}
                disabled={isUploading}
              >
                Back
              </button>
              <button
                className="glass-btn-primary py-2 px-3.5"
                onClick={handleUploadContacts}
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
                    Processing...
                  </>
                ) : 'Submit'}
              </button>
            </>
          )}
        </Modal.Footer>
      </Modal>
    </div>
  );
}

export default CampaignContacts;
