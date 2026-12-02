import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Database,
  Edit3,
  FileText,
  Globe,
  HelpCircle,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X
} from 'lucide-react';

const MAX_ATTACHED = 5;

const SOURCE_META = {
  pdf: { label: 'PDF', icon: FileText, bg: '#FFF7ED', color: '#C2410C' },
  url: { label: 'Website', icon: Globe, bg: '#EFF6FF', color: '#1D4ED8' },
  faq: { label: 'FAQs', icon: HelpCircle, bg: '#ECFDF5', color: '#047857' },
  text: { label: 'Text', icon: BookOpen, bg: '#F5F3FF', color: '#6D28D9' }
};

function getCsrfHeaders() {
  const csrfToken = document.cookie.match(/__Secure-csrf=([^;]+)/)?.[1] || '';
  return csrfToken ? { 'X-CSRF-Token': csrfToken } : {};
}

function StatusBadge({ status, error }) {
  if (status === 'ready') {
    return (
      <span className="badge d-inline-flex align-items-center gap-1" style={{ background: '#DCFCE7', color: '#15803D', fontWeight: 600 }}>
        <CheckCircle2 size={11} /> Ready
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="badge d-inline-flex align-items-center gap-1" style={{ background: '#FEE2E2', color: '#B91C1C', fontWeight: 600 }} title={error || 'Indexing failed'}>
        <AlertCircle size={11} /> Failed
      </span>
    );
  }
  return (
    <span className="badge d-inline-flex align-items-center gap-1" style={{ background: '#FEF3C7', color: '#B45309', fontWeight: 600 }}>
      <Loader2 size={11} className="spinner-border spinner-border-sm border-0" /> Indexing
    </span>
  );
}

export default function AgentKnowledgeTab({ agentForm, setAgentForm, agentId, showToast }) {
  const attached = useMemo(
    () => (Array.isArray(agentForm.knowledge_bases) ? agentForm.knowledge_bases : []),
    [agentForm.knowledge_bases]
  );

  const [library, setLibrary] = useState([]);
  const [loadingLib, setLoadingLib] = useState(true);
  const [libError, setLibError] = useState('');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingKb, setEditingKb] = useState(null); // null => create, object => edit
  const [sourceMode, setSourceMode] = useState('pdf'); // 'pdf' | 'url' | 'faq' | 'text'
  const [srcName, setSrcName] = useState('');
  const [srcDescription, setSrcDescription] = useState('');
  const [srcUrl, setSrcUrl] = useState('');
  const [autoRefresh, setAutoRefresh] = useState('');
  const [srcText, setSrcText] = useState('');
  const [pdfFile, setPdfFile] = useState(null);
  const [faqs, setFaqs] = useState([{ id: 1, question: '', answer: '' }]);
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState('');
  const [loadingEditId, setLoadingEditId] = useState('');

  const [syncingId, setSyncingId] = useState('');
  const [deletingId, setDeletingId] = useState('');

  // Retrieval test state
  const [testQuery, setTestQuery] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testErr, setTestErr] = useState('');

  const loadLibrary = useCallback(async () => {
    try {
      setLibError('');
      const res = await axios.get('/api/knowledge-base');
      const items = res.data?.data?.knowledgeBases || res.data?.knowledgeBases || [];
      setLibrary(Array.isArray(items) ? items : []);
    } catch (err) {
      setLibError(err.response?.data?.message || err.response?.data?.error || 'Could not load knowledge base library.');
    } finally {
      setLoadingLib(false);
    }
  }, []);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const hasProcessing = useMemo(
    () => library.some((kb) => kb.status === 'processing' || kb.status === 'queued'),
    [library]
  );

  useEffect(() => {
    if (!hasProcessing) return undefined;
    const timer = setInterval(() => {
      loadLibrary();
    }, 3000);
    return () => clearInterval(timer);
  }, [hasProcessing, loadLibrary]);

  const libMap = useMemo(() => {
    const map = new Map();
    library.forEach((kb) => map.set(kb.id, kb));
    return map;
  }, [library]);

  const attachedIds = useMemo(() => new Set(attached.map((a) => a.knowledge_base_id)), [attached]);
  const unattachedLibrary = useMemo(
    () => library.filter((kb) => !attachedIds.has(kb.id)),
    [library, attachedIds]
  );

  const attachKb = (kb, { usage_hint = '' } = {}) => {
    if (!kb?.id) return;
    if (attached.length >= MAX_ATTACHED) {
      setLibError(`An agent can attach at most ${MAX_ATTACHED} knowledge bases.`);
      return;
    }
    if (attachedIds.has(kb.id)) return;
    setAgentForm((prev) => ({
      ...prev,
      knowledge_bases: [
        ...(prev.knowledge_bases || []),
        {
          knowledge_base_id: kb.id,
          enabled: true,
          priority: Math.max(1, MAX_ATTACHED - (prev.knowledge_bases || []).length),
          usage_hint,
          name: kb.name,
          description: kb.description || null,
          source_type: kb.source_type,
          source_url: kb.source_url,
          file_name: kb.file_name,
          status: kb.status,
          error_message: kb.error_message,
          chunk_count: kb.chunk_count,
          char_count: kb.char_count
        }
      ]
    }));
  };

  const detachKb = (kbId) => {
    setAgentForm((prev) => ({
      ...prev,
      knowledge_bases: (prev.knowledge_bases || []).filter((item) => item.knowledge_base_id !== kbId)
    }));
  };

  const updateAttached = (kbId, patch) => {
    setAgentForm((prev) => ({
      ...prev,
      knowledge_bases: (prev.knowledge_bases || []).map((item) =>
        item.knowledge_base_id === kbId ? { ...item, ...patch } : item
      )
    }));
  };

  const resetModal = () => {
    setEditingKb(null);
    setSourceMode('pdf');
    setSrcName('');
    setSrcDescription('');
    setSrcUrl('');
    setAutoRefresh('');
    setSrcText('');
    setPdfFile(null);
    setFaqs([{ id: Date.now(), question: '', answer: '' }]);
    setSubmitErr('');
  };

  const openCreateModal = () => {
    resetModal();
    setModalOpen(true);
  };

  const openEditModal = async (kb) => {
    setLoadingEditId(kb.id);
    setSubmitErr('');
    try {
      const res = await axios.get(`/api/knowledge-base/${kb.id}`);
      const detail = res.data?.data?.knowledgeBase || res.data?.knowledgeBase || kb;
      setEditingKb(detail);
      setSourceMode(detail.source_type || 'text');
      setSrcName(detail.name || '');
      setSrcDescription(detail.description || '');
      setSrcUrl(detail.source_url || '');
      setAutoRefresh(detail.auto_refresh_hours ? String(detail.auto_refresh_hours) : '');
      setSrcText(detail.raw_text || '');
      const loadedFaqs = Array.isArray(detail.faqs) && detail.faqs.length > 0
        ? detail.faqs.map((f, idx) => ({ id: idx + 1, question: f.question || '', answer: f.answer || '' }))
        : [{ id: Date.now(), question: '', answer: '' }];
      setFaqs(loadedFaqs);
      setPdfFile(null);
      setModalOpen(true);
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Could not load knowledge source details.', 'danger');
    } finally {
      setLoadingEditId('');
    }
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    setSubmitErr('');
    setSubmitting(true);
    try {
      if (editingKb) {
        const payload = {
          name: srcName.trim(),
          description: srcDescription.trim() || null
        };
        if (editingKb.source_type === 'text') {
          if (!srcText.trim()) throw new Error('Text content cannot be empty.');
          payload.text = srcText.trim();
        } else if (editingKb.source_type === 'faq') {
          const validFaqs = faqs.filter((f) => f.question.trim() && f.answer.trim());
          if (validFaqs.length === 0) throw new Error('Add at least one complete Question & Answer.');
          payload.faqs = validFaqs.map(({ question, answer }) => ({
            question: question.trim(),
            answer: answer.trim()
          }));
        } else if (editingKb.source_type === 'url') {
          if (!srcUrl.trim()) throw new Error('Website URL is required.');
          payload.url = srcUrl.trim();
          payload.auto_refresh_hours = autoRefresh ? Number(autoRefresh) : null;
        }

        const res = await axios.put(`/api/knowledge-base/${editingKb.id}`, payload, {
          headers: getCsrfHeaders()
        });
        const updated = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
        if (updated) {
          updateAttached(updated.id, {
            name: updated.name,
            description: updated.description,
            source_url: updated.source_url,
            status: updated.status,
            chunk_count: updated.chunk_count,
            char_count: updated.char_count
          });
        }
        await loadLibrary();
        showToast?.('Knowledge source updated and synced with Vistara.');
        setModalOpen(false);
        resetModal();
        return;
      }

      let created = null;
      if (sourceMode === 'pdf') {
        if (!pdfFile) throw new Error('Please choose a PDF file.');
        if (pdfFile.size > 10 * 1024 * 1024) throw new Error('PDF exceeds 10 MB limit.');
        const fd = new FormData();
        fd.append('file', pdfFile);
        if (srcName.trim()) fd.append('name', srcName.trim());
        if (srcDescription.trim()) fd.append('description', srcDescription.trim());
        const res = await axios.post('/api/knowledge-base/pdf', fd, {
          headers: getCsrfHeaders()
        });
        created = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
      } else if (sourceMode === 'url') {
        if (!srcUrl.trim()) throw new Error('Please enter a website URL.');
        const res = await axios.post('/api/knowledge-base/url', {
          name: srcName.trim() || undefined,
          description: srcDescription.trim() || undefined,
          url: srcUrl.trim(),
          auto_refresh_hours: autoRefresh ? Number(autoRefresh) : null
        }, { headers: getCsrfHeaders() });
        created = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
      } else if (sourceMode === 'faq') {
        if (!srcName.trim()) throw new Error('Please give this FAQ list a name.');
        const validFaqs = faqs.filter((f) => f.question.trim() && f.answer.trim());
        if (validFaqs.length === 0) throw new Error('Add at least one complete Question & Answer.');
        const res = await axios.post('/api/knowledge-base/text', {
          name: srcName.trim(),
          description: srcDescription.trim() || undefined,
          source_type: 'faq',
          faqs: validFaqs.map(({ question, answer }) => ({
            question: question.trim(),
            answer: answer.trim()
          }))
        }, { headers: getCsrfHeaders() });
        created = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
      } else {
        if (!srcName.trim()) throw new Error('Please give this knowledge source a name.');
        if (!srcText.trim()) throw new Error('Please enter text content.');
        const res = await axios.post('/api/knowledge-base/text', {
          name: srcName.trim(),
          description: srcDescription.trim() || undefined,
          source_type: 'text',
          text: srcText.trim()
        }, { headers: getCsrfHeaders() });
        created = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
      }

      await loadLibrary();
      if (created && attached.length < MAX_ATTACHED) {
        attachKb(created);
      }
      showToast?.('Knowledge source created! Click Save to attach changes to this agent.');
      setModalOpen(false);
      resetModal();
    } catch (err) {
      setSubmitErr(err.response?.data?.message || err.response?.data?.error || err.message || 'Could not save knowledge source.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncUrl = async (kbId) => {
    setSyncingId(kbId);
    try {
      await axios.post(`/api/knowledge-base/${kbId}/sync`, {}, { headers: getCsrfHeaders() });
      await loadLibrary();
      showToast?.('Website knowledge source synced.');
    } catch (err) {
      setLibError(err.response?.data?.message || 'Sync failed.');
    } finally {
      setSyncingId('');
    }
  };

  const handleDeleteSource = async (kbId) => {
    if (!window.confirm('Delete this knowledge source permanently from Alpflow and Vistara?')) return;
    setDeletingId(kbId);
    try {
      await axios.delete(`/api/knowledge-base/${kbId}`, { headers: getCsrfHeaders() });
      detachKb(kbId);
      await loadLibrary();
      showToast?.('Knowledge source deleted.');
    } catch (err) {
      setLibError(err.response?.data?.message || 'Delete failed.');
    } finally {
      setDeletingId('');
    }
  };

  const handleSearchTest = async (e) => {
    e.preventDefault();
    if (!testQuery.trim()) return;
    const enabledIds = attached.filter((a) => a.enabled !== false).map((a) => a.knowledge_base_id);
    if (enabledIds.length === 0) {
      setTestErr('Attach and enable at least one knowledge source above to test retrieval.');
      return;
    }

    setTesting(true);
    setTestErr('');
    setTestResult(null);
    try {
      const res = await axios.post('/api/knowledge-base/search-test', {
        query: testQuery.trim(),
        knowledgeBaseIds: enabledIds,
        bypassCache: true
      }, { headers: getCsrfHeaders() });
      setTestResult(res.data?.data || res.data);
    } catch (err) {
      setTestErr(err.response?.data?.message || 'Retrieval test failed.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="d-flex flex-column gap-4">
      {/* Header Banner */}
      <div className="p-3 rounded-3 d-flex flex-wrap justify-content-between align-items-center gap-3" style={{ background: 'rgba(255, 107, 0, 0.05)', border: '1px solid rgba(255, 107, 0, 0.15)' }}>
        <div className="d-flex align-items-center gap-2.5">
          <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'rgba(255, 107, 0, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FF6B00' }}>
            <Database size={18} />
          </div>
          <div>
            <div className="text-dark" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
              Knowledge Base & Retrieval Grounding
            </div>
            <div className="text-secondary" style={{ fontSize: '0.78rem' }}>
              Attach up to {MAX_ATTACHED} PDFs, websites, FAQs, or text documents. Remember to click <strong>Save</strong> to sync attachments with Vistara.
            </div>
          </div>
        </div>
        <button
          type="button"
          className="glass-btn-primary d-inline-flex align-items-center gap-1.5"
          style={{ borderRadius: '10px', fontSize: '0.84rem', fontWeight: 700, padding: '8px 16px' }}
          onClick={openCreateModal}
        >
          <Plus size={15} />
          Add Knowledge Source
        </button>
      </div>

      {libError && (
        <div className="alert alert-danger d-flex align-items-center gap-2 mb-0" style={{ borderRadius: '10px', fontSize: '0.84rem' }}>
          <AlertCircle size={16} />
          <span>{libError}</span>
        </div>
      )}

      {/* Attached Knowledge Sources */}
      <div className="card border shadow-none" style={{ borderRadius: '12px' }}>
        <div className="card-header bg-light px-3 py-2.5 d-flex justify-content-between align-items-center">
          <span className="text-dark" style={{ fontWeight: 700, fontSize: '0.86rem' }}>
            Attached to This Agent ({attached.length}/{MAX_ATTACHED})
          </span>
          {agentId && (
            <span className="text-muted small" style={{ fontSize: '0.74rem' }}>
              Agent ID: <code>{agentId}</code>
            </span>
          )}
        </div>
        <div className="card-body p-3">
          {attached.length === 0 ? (
            <div className="text-center text-muted py-3" style={{ fontSize: '0.84rem' }}>
              No knowledge sources attached yet. Select one from your library below or add a new source.
            </div>
          ) : (
            <div className="d-flex flex-column gap-3">
              {attached.map((item) => {
                const live = libMap.get(item.knowledge_base_id) || item;
                const meta = SOURCE_META[live.source_type] || SOURCE_META.text;
                const Icon = meta.icon;
                return (
                  <div key={item.knowledge_base_id} className="p-3 border rounded-3 bg-white d-flex flex-column gap-2">
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                      <div className="d-flex align-items-center gap-2 flex-wrap">
                        <span className="badge d-inline-flex align-items-center gap-1" style={{ background: meta.bg, color: meta.color, fontWeight: 700 }}>
                          <Icon size={12} /> {meta.label}
                        </span>
                        <strong className="text-dark" style={{ fontSize: '0.9rem' }}>{live.name || 'Knowledge Source'}</strong>
                        <StatusBadge status={live.status} error={live.error_message} />
                        <span className="text-muted small" style={{ fontSize: '0.76rem' }}>
                          {live.chunk_count || 0} chunks
                        </span>
                      </div>
                      <div className="d-flex align-items-center gap-2">
                        <div className="form-check form-switch mb-0">
                          <input
                            className="form-check-input"
                            type="checkbox"
                            id={`kb-en-${item.knowledge_base_id}`}
                            checked={item.enabled !== false}
                            onChange={(e) => updateAttached(item.knowledge_base_id, { enabled: e.target.checked })}
                          />
                          <label className="form-check-label small" htmlFor={`kb-en-${item.knowledge_base_id}`}>
                            Enabled
                          </label>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          title="Edit knowledge source"
                          disabled={loadingEditId === item.knowledge_base_id}
                          onClick={() => openEditModal(live)}
                          style={{ borderRadius: '8px' }}
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          title="Detach from agent"
                          onClick={() => detachKb(item.knowledge_base_id)}
                          style={{ borderRadius: '8px' }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="row g-2">
                      <div className="col-md-9">
                        <label className="form-label text-secondary mb-1" style={{ fontSize: '0.74rem', fontWeight: 600 }}>
                          When should the agent search this source? (Usage Hint)
                        </label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          maxLength={300}
                          placeholder="e.g. Service pricing, workshop timings, and warranty terms"
                          value={item.usage_hint || ''}
                          onChange={(e) => updateAttached(item.knowledge_base_id, { usage_hint: e.target.value })}
                          style={{ borderRadius: '8px', fontSize: '0.82rem' }}
                        />
                      </div>
                      <div className="col-md-3">
                        <label className="form-label text-secondary mb-1" style={{ fontSize: '0.74rem', fontWeight: 600 }}>
                          Priority (0–100)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          className="form-control form-control-sm"
                          value={item.priority ?? 1}
                          onChange={(e) => updateAttached(item.knowledge_base_id, { priority: Number(e.target.value) })}
                          style={{ borderRadius: '8px', fontSize: '0.82rem' }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Knowledge Library */}
      <div className="card border shadow-none" style={{ borderRadius: '12px' }}>
        <div className="card-header bg-light px-3 py-2.5 d-flex justify-content-between align-items-center">
          <span className="text-dark" style={{ fontWeight: 700, fontSize: '0.86rem' }}>
            Available Knowledge Library ({unattachedLibrary.length})
          </span>
          <button
            type="button"
            className="btn btn-sm btn-light border d-inline-flex align-items-center gap-1"
            onClick={loadLibrary}
            style={{ borderRadius: '8px', fontSize: '0.78rem' }}
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
        <div className="card-body p-3">
          {loadingLib ? (
            <div className="text-center py-3 text-muted small">Loading knowledge library...</div>
          ) : unattachedLibrary.length === 0 ? (
            <div className="text-center py-3 text-muted small">
              {library.length === 0
                ? 'No knowledge sources in your organization yet. Click "Add Knowledge Source" above.'
                : 'All available knowledge sources in your library are already attached to this agent.'}
            </div>
          ) : (
            <div className="d-flex flex-column gap-2">
              {unattachedLibrary.map((kb) => {
                const meta = SOURCE_META[kb.source_type] || SOURCE_META.text;
                const Icon = meta.icon;
                return (
                  <div key={kb.id} className="p-2.5 border rounded-3 d-flex flex-wrap justify-content-between align-items-center gap-2 bg-white">
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                      <span className="badge d-inline-flex align-items-center gap-1" style={{ background: meta.bg, color: meta.color, fontWeight: 700 }}>
                        <Icon size={12} /> {meta.label}
                      </span>
                      <span className="text-dark" style={{ fontWeight: 600, fontSize: '0.86rem' }}>{kb.name}</span>
                      <StatusBadge status={kb.status} error={kb.error_message} />
                      <span className="text-muted small" style={{ fontSize: '0.75rem' }}>
                        {kb.chunk_count || 0} chunks
                      </span>
                    </div>
                    <div className="d-flex align-items-center gap-1.5">
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={attached.length >= MAX_ATTACHED}
                        onClick={() => attachKb(kb)}
                        style={{ borderRadius: '8px', fontSize: '0.78rem', fontWeight: 600 }}
                      >
                        <Plus size={13} className="me-1" /> Attach
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        disabled={loadingEditId === kb.id}
                        onClick={() => openEditModal(kb)}
                        title="Edit"
                        style={{ borderRadius: '8px' }}
                      >
                        <Edit3 size={13} />
                      </button>
                      {kb.source_type === 'url' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          disabled={syncingId === kb.id}
                          onClick={() => handleSyncUrl(kb.id)}
                          title="Sync URL now"
                          style={{ borderRadius: '8px' }}
                        >
                          <RefreshCw size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        disabled={deletingId === kb.id}
                        onClick={() => handleDeleteSource(kb.id)}
                        title="Delete permanently"
                        style={{ borderRadius: '8px' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Retrieval Test Playground */}
      <div className="card border shadow-none" style={{ borderRadius: '12px' }}>
        <div className="card-header bg-light px-3 py-2.5">
          <span className="text-dark" style={{ fontWeight: 700, fontSize: '0.86rem' }}>
            Retrieval Test Playground
          </span>
        </div>
        <div className="card-body p-3">
          <form onSubmit={handleSearchTest} className="d-flex gap-2">
            <input
              type="text"
              className="form-control"
              placeholder="Ask a caller question (e.g. What are your workshop hours or service charges?)"
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              style={{ borderRadius: '10px', fontSize: '0.85rem' }}
            />
            <button
              type="submit"
              disabled={testing || !testQuery.trim()}
              className="btn btn-dark d-inline-flex align-items-center gap-1.5"
              style={{ borderRadius: '10px', fontSize: '0.84rem', fontWeight: 600, whiteSpace: 'nowrap' }}
            >
              <Search size={14} />
              {testing ? 'Searching...' : 'Test Search'}
            </button>
          </form>
          {testErr && <div className="text-danger small mt-2">{testErr}</div>}
          {testResult && (
            <div className="mt-3 p-3 rounded-3 bg-light border">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <strong style={{ fontSize: '0.8rem' }}>
                  {testResult.found ? `Matched ${testResult.hits?.length || 0} snippet(s)` : 'No match found'}
                </strong>
                <span className="text-muted small" style={{ fontSize: '0.75rem' }}>
                  {testResult.latencyMs ?? 0}ms
                </span>
              </div>
              <pre className="mb-0 small text-dark" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '0.8rem' }}>
                {testResult.text}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Knowledge Modal */}
      {modalOpen && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(22, 22, 22, 0.5)', backdropFilter: 'blur(4px)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px', overflow: 'hidden' }}>
              <div className="modal-header border-bottom px-4 py-3 bg-light">
                <h5 className="modal-title mb-0" style={{ fontWeight: 800, fontSize: '1rem' }}>
                  {editingKb ? `Edit Knowledge Source (${(editingKb.source_type || '').toUpperCase()})` : 'Add Knowledge Source'}
                </h5>
                <button type="button" className="btn-close" onClick={() => setModalOpen(false)}></button>
              </div>
              <form onSubmit={handleSaveModal}>
                <div className="modal-body p-4 d-flex flex-column gap-3">
                  {submitErr && (
                    <div className="alert alert-danger py-2 px-3 mb-0 small">{submitErr}</div>
                  )}

                  {!editingKb && (
                    <div className="d-flex gap-2 flex-wrap">
                      {[
                        { id: 'pdf', label: 'PDF Upload', icon: Upload },
                        { id: 'url', label: 'Website URL', icon: Globe },
                        { id: 'faq', label: 'FAQs (Q&A)', icon: HelpCircle },
                        { id: 'text', label: 'Plain Text', icon: BookOpen }
                      ].map((tab) => {
                        const TabIcon = tab.icon;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            className={`btn btn-sm d-inline-flex align-items-center gap-1.5 ${sourceMode === tab.id ? 'btn-primary' : 'btn-light border'}`}
                            onClick={() => setSourceMode(tab.id)}
                            style={{ borderRadius: '8px', fontWeight: 600 }}
                          >
                            <TabIcon size={14} /> {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label small fw-bold">Source Name {(sourceMode === 'text' || sourceMode === 'faq' || editingKb) && '*'}</label>
                      <input
                        type="text"
                        className="form-control"
                        maxLength={180}
                        value={srcName}
                        onChange={(e) => setSrcName(e.target.value)}
                        placeholder={sourceMode === 'pdf' ? 'Optional (defaults to file name)' : 'e.g. Royal Enfield Service FAQs'}
                        required={sourceMode === 'text' || sourceMode === 'faq' || Boolean(editingKb)}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-bold">Description (Optional)</label>
                      <input
                        type="text"
                        className="form-control"
                        maxLength={500}
                        value={srcDescription}
                        onChange={(e) => setSrcDescription(e.target.value)}
                        placeholder="Short note about what this covers"
                      />
                    </div>
                  </div>

                  {!editingKb && sourceMode === 'pdf' && (
                    <div>
                      <label className="form-label small fw-bold">PDF File (max 10 MB, selectable text) *</label>
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="form-control"
                        onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                      />
                    </div>
                  )}

                  {sourceMode === 'url' && (
                    <div className="row g-3">
                      <div className="col-md-8">
                        <label className="form-label small fw-bold">Website URL *</label>
                        <input
                          type="url"
                          className="form-control"
                          value={srcUrl}
                          onChange={(e) => setSrcUrl(e.target.value)}
                          placeholder="https://example.com/service-pricing"
                          required
                        />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label small fw-bold">Auto-Refresh</label>
                        <select
                          className="form-select"
                          value={autoRefresh}
                          onChange={(e) => setAutoRefresh(e.target.value)}
                        >
                          <option value="">Manual only</option>
                          <option value="24">Every 24 hours</option>
                          <option value="168">Every 7 days</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {sourceMode === 'text' && (
                    <div>
                      <label className="form-label small fw-bold">Knowledge Text Content *</label>
                      <textarea
                        rows={7}
                        className="form-control"
                        value={srcText}
                        onChange={(e) => setSrcText(e.target.value)}
                        placeholder="# Service Packages&#10;Standard paid service includes..."
                        required
                      />
                    </div>
                  )}

                  {sourceMode === 'faq' && (
                    <div className="d-flex flex-column gap-2">
                      <div className="d-flex justify-content-between align-items-center">
                        <label className="form-label small fw-bold mb-0">FAQ Pairs *</label>
                        <button
                          type="button"
                          className="btn btn-xs btn-outline-primary"
                          onClick={() => setFaqs((prev) => [...prev, { id: Date.now(), question: '', answer: '' }])}
                        >
                          <Plus size={12} /> Add Question
                        </button>
                      </div>
                      <div style={{ maxHeight: '260px', overflowY: 'auto' }} className="d-flex flex-column gap-2 pe-1">
                        {faqs.map((faq, idx) => (
                          <div key={faq.id || idx} className="p-2.5 border rounded-3 bg-light d-flex flex-column gap-2">
                            <div className="d-flex justify-content-between align-items-center">
                              <span className="small fw-bold text-secondary">Q&A #{idx + 1}</span>
                              {faqs.length > 1 && (
                                <button
                                  type="button"
                                  className="btn btn-xs btn-link text-danger p-0"
                                  onClick={() => setFaqs((prev) => prev.filter((_, i) => i !== idx))}
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              placeholder="Customer question..."
                              value={faq.question}
                              onChange={(e) => setFaqs((prev) => prev.map((row, i) => (i === idx ? { ...row, question: e.target.value } : row)))}
                            />
                            <textarea
                              rows={2}
                              className="form-control form-control-sm"
                              placeholder="Answer..."
                              value={faq.answer}
                              onChange={(e) => setFaqs((prev) => prev.map((row, i) => (i === idx ? { ...row, answer: e.target.value } : row)))}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="modal-footer border-top bg-light px-4 py-3">
                  <button type="button" className="btn btn-light" onClick={() => setModalOpen(false)}>Cancel</button>
                  <button type="submit" disabled={submitting} className="glass-btn-primary" style={{ borderRadius: '10px', padding: '8px 18px', fontWeight: 700 }}>
                    {submitting ? 'Saving...' : (editingKb ? 'Update Source' : 'Create Source')}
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
