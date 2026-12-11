import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { BookOpen, FileText, Globe, HelpCircle, Loader2, Plus, Upload, X } from 'lucide-react';
import { getCsrfHeaders } from './api';

const MAX_KBS = 5;

export default function BuilderKnowledgePicker({ selected = [], onChange, disabled = false }) {
  const [library, setLibrary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [mode, setMode] = useState('pdf'); // 'pdf' | 'url' | 'faq' | 'text'
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [autoRefresh, setAutoRefresh] = useState('');
  const [text, setText] = useState('');
  const [pdfFile, setPdfFile] = useState(null);
  const [faqs, setFaqs] = useState([{ id: 1, question: '', answer: '' }]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const loadLibrary = useCallback(async () => {
    try {
      const res = await axios.get('/api/knowledge-base', { withCredentials: true });
      const items = res.data?.data?.knowledgeBases || res.data?.knowledgeBases || [];
      if (Array.isArray(items)) setLibrary(items);
    } catch {
      // Non-blocking: wizard works without library items
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const hasProcessing = library.some(kb => kb.status === 'processing' || kb.status === 'queued');
  useEffect(() => {
    if (!hasProcessing) return undefined;
    const t = setInterval(loadLibrary, 3000);
    return () => clearInterval(t);
  }, [hasProcessing, loadLibrary]);

  const selectedIds = new Set(selected.map(s => s.knowledge_base_id));
  const libById = new Map(library.map(k => [k.id, k]));

  const toggleKb = (kb) => {
    if (disabled) return;
    if (selectedIds.has(kb.id)) {
      onChange(selected.filter(s => s.knowledge_base_id !== kb.id));
      return;
    }
    if (selected.length >= MAX_KBS) return;
    onChange([
      ...selected,
      {
        knowledge_base_id: kb.id,
        name: kb.name,
        source_type: kb.source_type,
        enabled: true,
        priority: Math.max(1, MAX_KBS - selected.length),
        usage_hint: ''
      }
    ]);
  };

  const updateHint = (kbId, usage_hint) => {
    onChange(selected.map(s => (s.knowledge_base_id === kbId ? { ...s, usage_hint } : s)));
  };

  const resetForm = () => {
    setName('');
    setUrl('');
    setAutoRefresh('');
    setText('');
    setPdfFile(null);
    setFaqs([{ id: Date.now(), question: '', answer: '' }]);
    setErr('');
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      let created = null;
      const csrfHeaders = getCsrfHeaders();
      if (mode === 'pdf') {
        if (!pdfFile) throw new Error('Choose a PDF file.');
        if (pdfFile.size > 10 * 1024 * 1024) throw new Error('PDF exceeds 10 MB limit.');
        const fd = new FormData();
        fd.append('file', pdfFile);
        if (name.trim()) fd.append('name', name.trim());
        const res = await axios.post('/api/knowledge-base/pdf', fd, { withCredentials: true, headers: csrfHeaders });
        created = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
      } else if (mode === 'url') {
        if (!url.trim()) throw new Error('Enter a website URL.');
        const res = await axios.post('/api/knowledge-base/url', {
          name: name.trim() || undefined,
          url: url.trim(),
          auto_refresh_hours: autoRefresh ? Number(autoRefresh) : null
        }, { withCredentials: true, headers: csrfHeaders });
        created = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
      } else if (mode === 'faq') {
        const valid = faqs.filter(f => f.question.trim() && f.answer.trim());
        if (!name.trim()) throw new Error('Enter a name for this FAQ list.');
        if (!valid.length) throw new Error('Add at least one complete Question & Answer.');
        const res = await axios.post('/api/knowledge-base/text', {
          name: name.trim(),
          source_type: 'faq',
          faqs: valid.map(f => ({ question: f.question.trim(), answer: f.answer.trim() }))
        }, { withCredentials: true, headers: csrfHeaders });
        created = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
      } else {
        if (!name.trim() || !text.trim()) throw new Error('Enter a name and text content.');
        const res = await axios.post('/api/knowledge-base/text', {
          name: name.trim(),
          source_type: 'text',
          text: text.trim()
        }, { withCredentials: true, headers: csrfHeaders });
        created = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
      }

      await loadLibrary();
      if (created && selected.length < MAX_KBS) {
        onChange([
          ...selected,
          {
            knowledge_base_id: created.id,
            name: created.name,
            source_type: created.source_type,
            enabled: true,
            priority: Math.max(1, MAX_KBS - selected.length),
            usage_hint: ''
          }
        ]);
      }
      resetForm();
      setShowAdd(false);
    } catch (error) {
      setErr(error.response?.data?.message || error.response?.data?.error || error.message || 'Could not add source');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="aib-q" style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
      <div className="d-flex justify-content-between align-items-center gap-2 flex-wrap">
        <label className="aib-q-label mb-0">
          Knowledge Base files or website links (optional)
        </label>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
          style={{ borderRadius: '8px', fontSize: '0.78rem', fontWeight: 600 }}
          disabled={disabled || selected.length >= MAX_KBS}
          onClick={() => { resetForm(); setShowAdd(v => !v); }}
        >
          <Plus size={13} /> Add PDF / Link / FAQ
        </button>
      </div>
      <p className="aib-q-help">
        Attach up to {MAX_KBS} sources (brochures, pricing PDFs, website pages, or FAQs). The AI searches them during live calls without bloating the script.
      </p>

      {!loading && library.length > 0 && (
        <div className="aib-options" style={{ marginTop: 6 }}>
          {library.map(kb => {
            const isOn = selectedIds.has(kb.id);
            const blocked = !isOn && selected.length >= MAX_KBS;
            return (
              <label key={kb.id} className={`aib-option${isOn ? ' aib-option-selected' : ''}${blocked ? ' aib-option-disabled' : ''}`}>
                <input
                  type="checkbox"
                  checked={isOn}
                  disabled={disabled || blocked}
                  onChange={() => toggleKb(kb)}
                />
                <span>{kb.name}</span>
                <span style={{ opacity: 0.72, fontSize: '0.74rem' }}>
                  ({String(kb.source_type || 'text').toUpperCase()}{kb.status === 'processing' ? ' · indexing…' : ''})
                </span>
              </label>
            );
          })}
        </div>
      )}

      {selected.length > 0 && (
        <div className="d-flex flex-column gap-2 mt-2">
          {selected.map(item => {
            const live = libById.get(item.knowledge_base_id);
            return (
              <div key={item.knowledge_base_id} className="d-flex gap-2 align-items-center">
                <span className="small fw-semibold text-dark" style={{ minWidth: 140 }}>
                  {live?.name || item.name || 'Knowledge Base'}
                </span>
                <input
                  className="form-control form-control-sm"
                  style={{ borderRadius: '8px', fontSize: '0.82rem' }}
                  value={item.usage_hint || ''}
                  onChange={e => updateHint(item.knowledge_base_id, e.target.value)}
                  placeholder="Optional topic hint (e.g. Pricing & EMI plans)"
                  maxLength={300}
                  disabled={disabled}
                />
              </div>
            );
          })}
        </div>
      )}

      {showAdd && (
        <div className="mt-3 p-3 border rounded-3 bg-light">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <strong className="small text-dark">Add Knowledge Source</strong>
            <button type="button" className="btn-close btn-sm" onClick={() => !saving && setShowAdd(false)} aria-label="Close" />
          </div>
          <div className="d-grid gap-2 mb-3" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            {[
              { id: 'pdf', label: 'PDF', icon: Upload },
              { id: 'url', label: 'Website', icon: Globe },
              { id: 'faq', label: 'FAQs', icon: HelpCircle },
              { id: 'text', label: 'Text', icon: FileText }
            ].map(m => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`btn btn-sm d-inline-flex align-items-center justify-content-center gap-1 ${mode === m.id ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => { setMode(m.id); setErr(''); }}
                >
                  <Icon size={12} /> {m.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleAdd} className="d-flex flex-column gap-2">
            <input
              className="form-control form-control-sm"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={mode === 'url' || mode === 'pdf' ? 'Name (optional — defaults to filename/domain)' : 'Source name (e.g. Pricing & Timings)'}
              maxLength={180}
            />
            {mode === 'pdf' && (
              <input type="file" accept="application/pdf,.pdf" className="form-control form-control-sm" onChange={e => setPdfFile(e.target.files?.[0] || null)} />
            )}
            {mode === 'url' && (
              <>
                <input className="form-control form-control-sm" type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/pricing" />
                <select className="form-select form-select-sm" value={autoRefresh} onChange={e => setAutoRefresh(e.target.value)}>
                  <option value="">Manual sync only</option>
                  <option value="24">Auto-refresh daily</option>
                  <option value="168">Auto-refresh weekly</option>
                </select>
              </>
            )}
            {mode === 'faq' && (
              <div className="d-flex flex-column gap-2">
                {faqs.map((f, idx) => (
                  <div key={f.id} className="d-flex flex-column gap-1">
                    <input
                      className="form-control form-control-sm"
                      value={f.question}
                      onChange={e => setFaqs(list => list.map(x => x.id === f.id ? { ...x, question: e.target.value } : x))}
                      placeholder={`Question #${idx + 1}`}
                    />
                    <textarea
                      className="form-control form-control-sm"
                      rows={2}
                      value={f.answer}
                      onChange={e => setFaqs(list => list.map(x => x.id === f.id ? { ...x, answer: e.target.value } : x))}
                      placeholder="Answer..."
                    />
                  </div>
                ))}
                <button
                  type="button"
                  className="btn btn-sm btn-link text-start p-0 text-decoration-none"
                  onClick={() => setFaqs(l => [...l, { id: Date.now(), question: '', answer: '' }])}
                >
                  <Plus size={12} /> Add another FAQ
                </button>
              </div>
            )}
            {mode === 'text' && (
              <textarea className="form-control form-control-sm" rows={4} value={text} onChange={e => setText(e.target.value)} placeholder="Paste product details, policies, or notes..." />
            )}

            {err && <div className="aib-q-error">{err}</div>}
            <div className="d-flex justify-content-end gap-2 mt-1">
              <button type="button" className="btn btn-sm btn-light" onClick={() => setShowAdd(false)} disabled={saving}>Cancel</button>
              <button type="submit" className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1" disabled={saving}>
                {saving ? <Loader2 size={13} /> : <BookOpen size={13} />}
                {saving ? 'Adding…' : 'Save & Attach'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
