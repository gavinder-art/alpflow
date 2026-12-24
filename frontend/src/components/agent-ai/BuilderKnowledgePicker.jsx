import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import * as XLSX from 'xlsx';
import {
  BookOpen,
  FileSpreadsheet,
  FileText,
  FolderSearch,
  Globe,
  HelpCircle,
  Loader2,
  Plus,
  Search,
  Upload,
  X
} from 'lucide-react';
import { getCsrfHeaders } from './api';

const MAX_KBS = 5;

function parseSpreadsheetFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read Excel/CSV file.'));
    reader.onload = () => {
      try {
        const workbook = XLSX.read(reader.result, { type: 'array' });
        const sections = [];
        let totalRows = 0;

        for (const sheetName of (workbook.SheetNames || []).slice(0, 5)) {
          const sheet = workbook.Sheets[sheetName];
          if (!sheet) continue;
          const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
            .map(row => row.map(cell => String(cell ?? '').replace(/\s+/g, ' ').trim()))
            .filter(row => row.some(Boolean));
          if (matrix.length < 2) continue;

          // Locate actual header row (handles optional title rows above table)
          let headerIdx = matrix.findIndex(r => r.filter(Boolean).length >= 2);
          if (headerIdx < 0) headerIdx = 0;
          const rawHeaders = matrix[headerIdx];
          const seenTotals = new Map();
          const headers = rawHeaders.map((h, i) => {
            const label = h || `Column_${i + 1}`;
            const count = (seenTotals.get(label.toLowerCase()) || 0) + 1;
            seenTotals.set(label.toLowerCase(), count);
            return count > 1 ? `${label} (${count})` : label;
          });

          const dataRows = matrix.slice(headerIdx + 1);
          const formattedRows = [];
          for (const row of dataRows) {
            const pairs = [];
            for (let c = 0; c < headers.length; c++) {
              const val = row[c] || '';
              if (!val) continue;
              pairs.push(`${headers[c]}: ${val}`);
            }
            if (pairs.length) {
              formattedRows.push(`- ${pairs.join(' | ')}`);
            }
          }
          if (formattedRows.length) {
            totalRows += formattedRows.length;
            sections.push(`Sheet: ${sheetName}\n${formattedRows.join('\n')}`);
          }
        }

        if (!sections.length || totalRows === 0) {
          reject(new Error('No readable table rows were found in that spreadsheet.'));
          return;
        }
        resolve({
          text: sections.join('\n\n'),
          rowCount: totalRows,
          sheetCount: sections.length
        });
      } catch (e) {
        reject(new Error(e?.message || 'Invalid Excel or CSV file.'));
      }
    };
    reader.readAsArrayBuffer(file);
  });
}

export default function BuilderKnowledgePicker({ selected = [], onChange, disabled = false }) {
  const [library, setLibrary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activePanel, setActivePanel] = useState(null); // null | 'existing' | 'add'
  const [kbQuery, setKbQuery] = useState('');
  const [mode, setMode] = useState('excel'); // 'excel' | 'pdf' | 'url' | 'faq' | 'text'
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [autoRefresh, setAutoRefresh] = useState('');
  const [text, setText] = useState('');
  const [pdfFile, setPdfFile] = useState(null);
  const [excelFile, setExcelFile] = useState(null);
  const [excelParsed, setExcelParsed] = useState(null);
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
    setExcelFile(null);
    setExcelParsed(null);
    setFaqs([{ id: Date.now(), question: '', answer: '' }]);
    setErr('');
  };

  const handleExcelPick = async (file) => {
    setErr('');
    setExcelFile(file || null);
    setExcelParsed(null);
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErr('Spreadsheet file exceeds 10 MB limit.');
      return;
    }
    try {
      const parsed = await parseSpreadsheetFile(file);
      setExcelParsed(parsed);
      if (!name.trim()) {
        setName(file.name.replace(/\.(xlsx|xls|csv)$/i, ''));
      }
    } catch (parseErr) {
      setErr(parseErr.message || 'Could not parse spreadsheet.');
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      let created = null;
      const csrfHeaders = getCsrfHeaders();
      if (mode === 'excel') {
        if (!excelFile) throw new Error('Choose an Excel (.xlsx / .xls) or CSV file.');
        const parsed = excelParsed || await parseSpreadsheetFile(excelFile);
        const kbTitle = name.trim() || excelFile.name.replace(/\.(xlsx|xls|csv)$/i, '') || 'Excel Sheet Data';
        const res = await axios.post('/api/knowledge-base/text', {
          name: kbTitle,
          source_type: 'text',
          text: parsed.text
        }, { withCredentials: true, headers: csrfHeaders });
        created = res.data?.data?.knowledgeBase || res.data?.knowledgeBase;
      } else if (mode === 'pdf') {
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
      setActivePanel(null);
    } catch (error) {
      setErr(error.response?.data?.message || error.response?.data?.error || error.message || 'Could not add source');
    } finally {
      setSaving(false);
    }
  };

  const filteredLibrary = library.filter(kb => {
    if (!kbQuery.trim()) return true;
    const q = kbQuery.trim().toLowerCase();
    return String(kb.name || '').toLowerCase().includes(q)
      || String(kb.source_type || '').toLowerCase().includes(q);
  });

  return (
    <div className="ss-kb-picker">
      <div className="ss-kb-head">
        <div>
          <div className="ss-kb-title">
            Knowledge Sources <span className="ss-kb-count-pill">{selected.length}/{MAX_KBS}</span>
          </div>
          <p className="ss-kb-sub">
            Attach Excel/CSV sheets, pricing PDFs, website links, or FAQs for this agent only.
          </p>
        </div>
        <div className="ss-kb-actions">
          <button
            type="button"
            className={`ss-kb-btn${activePanel === 'existing' ? ' is-active' : ''}`}
            disabled={disabled || loading || library.length === 0}
            title={library.length === 0 && !loading ? 'No existing Knowledge Bases found yet' : 'Browse existing Knowledge Bases'}
            onClick={() => setActivePanel(prev => (prev === 'existing' ? null : 'existing'))}
          >
            <FolderSearch size={13} />
            {loading ? 'Choose Existing (…)' : `Choose Existing (${library.length})`}
          </button>
          <button
            type="button"
            className={`ss-kb-btn is-accent${activePanel === 'add' ? ' is-active' : ''}`}
            disabled={disabled || selected.length >= MAX_KBS}
            onClick={() => {
              resetForm();
              setActivePanel(prev => (prev === 'add' ? null : 'add'));
            }}
          >
            <Plus size={13} /> Add Excel / PDF / Link
          </button>
        </div>
      </div>

      {/* Empty placeholder when nothing attached yet */}
      {selected.length === 0 && activePanel === null && (
        <div className="ss-kb-empty">
          No sources attached for this agent yet. Click <strong>Add Excel / PDF / Link</strong> to upload a sheet/file, or <strong>Choose Existing</strong> to pick one.
        </div>
      )}

      {/* Selected / Attached KBs for THIS agent only */}
      {selected.length > 0 && (
        <div className="ss-kb-attached-list">
          {selected.map(item => {
            const live = libById.get(item.knowledge_base_id);
            const kbName = live?.name || item.name || 'Knowledge Base';
            const srcType = String(live?.source_type || item.source_type || 'text').toUpperCase();
            return (
              <div key={item.knowledge_base_id} className="ss-kb-attached-item">
                <div className="ss-kb-item-meta">
                  <span className="ss-kb-type-tag">{srcType}</span>
                  <span className="ss-kb-item-name" title={kbName}>{kbName}</span>
                </div>
                <input
                  className="ss-kb-hint-input"
                  value={item.usage_hint || ''}
                  onChange={e => updateHint(item.knowledge_base_id, e.target.value)}
                  placeholder="Optional topic hint (e.g. Pricing & EMI plans)"
                  maxLength={300}
                  disabled={disabled}
                />
                <button
                  type="button"
                  className="ss-kb-remove-btn"
                  disabled={disabled}
                  title="Remove from this agent"
                  onClick={() => onChange(selected.filter(s => s.knowledge_base_id !== item.knowledge_base_id))}
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* On-demand Existing Library Picker (mutually exclusive with Add panel) */}
      {activePanel === 'existing' && !loading && library.length > 0 && (
        <div className="ss-kb-popover">
          <div className="ss-kb-popover-top">
            <div className="ss-kb-search-wrap">
              <Search size={13} className="ss-kb-search-icon" />
              <input
                type="text"
                className="ss-kb-search-input"
                placeholder="Search existing Knowledge Bases..."
                value={kbQuery}
                onChange={e => setKbQuery(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="ss-kb-btn"
              onClick={() => setActivePanel(null)}
            >
              Done
            </button>
          </div>
          <div className="ss-kb-library-scroll">
            {filteredLibrary.map(kb => {
              const isOn = selectedIds.has(kb.id);
              const blocked = !isOn && selected.length >= MAX_KBS;
              return (
                <label
                  key={kb.id}
                  className={`ss-kb-lib-row${isOn ? ' is-selected' : ''}${blocked ? ' is-disabled' : ''}`}
                >
                  <span className="ss-kb-lib-left">
                    <input
                      type="checkbox"
                      checked={isOn}
                      disabled={disabled || blocked}
                      onChange={() => toggleKb(kb)}
                    />
                    <span className="ss-kb-lib-name">{kb.name}</span>
                  </span>
                  <span className="ss-kb-type-tag">
                    {String(kb.source_type || 'text').toUpperCase()}{kb.status === 'processing' ? ' · indexing…' : ''}
                  </span>
                </label>
              );
            })}
            {filteredLibrary.length === 0 && (
              <div className="ss-kb-empty">No matching Knowledge Bases found.</div>
            )}
          </div>
        </div>
      )}

      {activePanel === 'add' && (
        <div className="ss-kb-form-card">
          <div className="ss-kb-form-head">
            <strong>Add Knowledge Source</strong>
            <button
              type="button"
              className="ss-kb-icon-close"
              onClick={() => !saving && setActivePanel(null)}
              aria-label="Close"
            >
              <X size={14} />
            </button>
          </div>
          <div className="ss-kb-mode-tabs">
            {[
              { id: 'excel', label: 'Excel / CSV', icon: FileSpreadsheet },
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
                  className={`ss-kb-mode-tab${mode === m.id ? ' is-active' : ''}`}
                  onClick={() => { setMode(m.id); setErr(''); }}
                >
                  <Icon size={13} /> <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleAdd} className="ss-kb-form-fields">
            <input
              className="ss-kb-input"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={mode === 'excel' || mode === 'url' || mode === 'pdf' ? 'Name (optional — defaults to filename or domain)' : 'Source name (e.g. Pricing & Timings)'}
              maxLength={180}
            />
            {mode === 'excel' && (
              <>
                <label className={`ss-kb-dropzone${excelFile ? ' has-file' : ''}`}>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                    className="ss-kb-file-hidden"
                    onChange={e => handleExcelPick(e.target.files?.[0] || null)}
                  />
                  <FileSpreadsheet size={18} className="ss-kb-drop-icon" />
                  <div className="ss-kb-drop-copy">
                    <strong>{excelFile ? excelFile.name : 'Click to upload Excel or CSV file'}</strong>
                    <small>
                      {excelParsed
                        ? `Parsed ${excelParsed.rowCount} rows across ${excelParsed.sheetCount} sheet${excelParsed.sheetCount > 1 ? 's' : ''} — ready to index`
                        : 'Supports .xlsx, .xls, and .csv up to 10 MB'}
                    </small>
                  </div>
                </label>
              </>
            )}
            {mode === 'pdf' && (
              <label className={`ss-kb-dropzone${pdfFile ? ' has-file' : ''}`}>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="ss-kb-file-hidden"
                  onChange={e => setPdfFile(e.target.files?.[0] || null)}
                />
                <Upload size={18} className="ss-kb-drop-icon" />
                <div className="ss-kb-drop-copy">
                  <strong>{pdfFile ? pdfFile.name : 'Click to upload PDF brochure or price list'}</strong>
                  <small>
                    {pdfFile
                      ? `${Math.max(1, Math.round(pdfFile.size / 1024))} KB PDF selected`
                      : 'Supports .pdf files up to 10 MB'}
                  </small>
                </div>
              </label>
            )}
            {mode === 'url' && (
              <>
                <input
                  className="ss-kb-input"
                  type="url"
                  value={url}
                  onChange={e => setUrl(e.target.value)}
                  placeholder="https://example.com/pricing"
                />
                <select
                  className="ss-kb-input"
                  value={autoRefresh}
                  onChange={e => setAutoRefresh(e.target.value)}
                >
                  <option value="">Manual sync only</option>
                  <option value="24">Auto-refresh daily</option>
                  <option value="168">Auto-refresh weekly</option>
                </select>
              </>
            )}
            {mode === 'faq' && (
              <div className="ss-kb-faq-stack">
                {faqs.map((f, idx) => (
                  <div key={f.id} className="ss-kb-faq-pair">
                    <input
                      className="ss-kb-input"
                      value={f.question}
                      onChange={e => setFaqs(list => list.map(x => x.id === f.id ? { ...x, question: e.target.value } : x))}
                      placeholder={`Question #${idx + 1}`}
                    />
                    <textarea
                      className="ss-kb-textarea"
                      rows={2}
                      value={f.answer}
                      onChange={e => setFaqs(list => list.map(x => x.id === f.id ? { ...x, answer: e.target.value } : x))}
                      placeholder="Ideal answer..."
                    />
                  </div>
                ))}
                <button
                  type="button"
                  className="ss-kb-add-faq-link"
                  onClick={() => setFaqs(l => [...l, { id: Date.now(), question: '', answer: '' }])}
                >
                  <Plus size={12} /> Add another FAQ
                </button>
              </div>
            )}
            {mode === 'text' && (
              <textarea
                className="ss-kb-textarea"
                rows={4}
                value={text}
                onChange={e => setText(e.target.value)}
                placeholder="Paste product details, policies, or notes..."
              />
            )}

            {err && <div className="ss-kb-err">{err}</div>}
            <div className="ss-kb-form-actions">
              <button
                type="button"
                className="ss-kb-btn"
                onClick={() => setActivePanel(null)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="ss-kb-btn is-primary"
                disabled={saving}
              >
                {saving ? <Loader2 size={13} className="ss-spin" /> : <BookOpen size={13} />}
                {saving ? 'Saving…' : 'Save & Attach'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
