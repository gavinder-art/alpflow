import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Database,
  FileCode2,
  PencilLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wrench,
  X
} from 'lucide-react';
import { aiRequest } from './api';

export default function Step3ReviewStudio({
  alpflowMeta,
  step2Data,
  step3Overrides,
  splitPreview,
  knowledgeBases = [],
  selectedUserLabel,
  callerIdSummary,
  displayAgentName,
  onEditStep1,
  onEditStep2,
  onChangeOverrides,
  busy = false
}) {
  const [kbTab, setKbTab] = useState('chunks'); // 'chunks' | 'faqs' | 'library'
  const [editingSections, setEditingSections] = useState(false);
  const [newColumn, setNewColumn] = useState('');

  // RAG Preview Tester state
  const [testQuery, setTestQuery] = useState('');
  const [testBusy, setTestBusy] = useState(false);
  const [testError, setTestError] = useState('');
  const [testResults, setTestResults] = useState(null);

  // 1-Click Auto RAG Coverage state
  const [coverageBusy, setCoverageBusy] = useState(false);
  const [coverageReport, setCoverageReport] = useState(null);

  // Quick add FAQ from RAG test gap
  const [addingGapFaq, setAddingGapFaq] = useState(false);
  const [gapFaqAnswer, setGapFaqAnswer] = useState('');

  const scriptData = splitPreview?.scriptData || {};
  const kbData = splitPreview?.kbData || {};
  const chunks = Array.isArray(kbData.chunks) ? kbData.chunks : [];
  const faqs = Array.isArray(kbData.faqs) ? kbData.faqs : [];
  const sections = Array.isArray(kbData.sections) ? kbData.sections : [];
  const dataColumns = Array.isArray(scriptData.dataColumns) ? scriptData.dataColumns : [];

  const movedToKbIds = useMemo(
    () => new Set(step3Overrides?.movedToKbIds || []),
    [step3Overrides?.movedToKbIds]
  );

  const NATIVE_SAMPLE_QUERY = {
    Hindi: 'रविवार को खुला रहता है क्या?',
    Marathi: 'रविवारी शोरूम सुरू असते का?',
    Gujarati: 'રવિવારે શોરૂમ ખુલ્લો રહે છે?',
    Bengali: 'রবিবার কি খোলা থাকে?',
    Tamil: 'ஞாயிற்றுக்கிழமை திறந்திருக்குமா?',
    Telugu: 'ఆదివారం షోరూమ్ తెరిచి ఉంటుందా?',
    Kannada: 'ಭಾನುವಾರ ಶೋರೂಂ ತೆರೆದಿರುತ್ತದೆಯೇ?',
    Malayalam: 'ഞായറാഴ്ച തുറന്നിരിക്കുമോ?',
    Punjabi: 'ਕੀ ਐਤਵਾਰ ਨੂੰ ਖੁੱਲ੍ਹਾ ਰਹਿੰਦਾ ਹੈ?'
  };

  const sampleQueries = useMemo(() => {
    const firstModel = (step2Data?.selectedModels || [])[0];
    const uc = String(alpflowMeta?.use_case || '').toLowerCase();
    const lang = step2Data?.voice?.language || 'Hindi';
    const items = [
      'Kya Sunday ko showroom khula rehta hai?',
      'Showroom address kya hai?'
    ];
    if (firstModel) items.push(`${firstModel} ka price kya hai?`);
    if (uc.includes('service-offer')) items.push('Service carnival offer mein kya discount hai aur kab tak valid hai?');
    else if (uc.includes('offer')) items.push('Abhi kya offer chal raha hai aur kab tak valid hai?');
    else if (uc.includes('annual')) items.push('AMC Joyride package mein kya benefits milte hain?');
    else if (uc.includes('insurance')) items.push('Insurance ke liye documents RC aur cashless claim kaise milta hai?');
    else if (uc.includes('inbound')) items.push('Emergency breakdown ya spare parts helpline kaise milegi?');
    else if (uc.includes('feedback')) items.push('Service quality ya complaint escalate kaise hoti hai?');
    else if (uc.includes('service')) items.push('Pickup drop ya express service facility milti hai kya?');
    else items.push('EMI loan finance aur exchange milta hai kya?');

    if (NATIVE_SAMPLE_QUERY[lang]) items.push(NATIVE_SAMPLE_QUERY[lang]);
    return [...new Set(items)].slice(0, 5);
  }, [step2Data?.selectedModels, step2Data?.voice?.language, alpflowMeta?.use_case]);

  const toggleRuleLocation = (ruleId, currentlyInScript) => {
    const nextMovedToKb = new Set(step3Overrides?.movedToKbIds || []);
    const nextMovedToScript = new Set(step3Overrides?.movedToScriptIds || []);
    if (currentlyInScript) {
      nextMovedToKb.add(ruleId);
      nextMovedToScript.delete(ruleId);
    } else {
      nextMovedToKb.delete(ruleId);
      nextMovedToScript.add(ruleId);
    }
    onChangeOverrides({
      ...step3Overrides,
      movedToKbIds: [...nextMovedToKb],
      movedToScriptIds: [...nextMovedToScript]
    });
  };

  const addColumn = () => {
    const col = newColumn.trim();
    if (!col || dataColumns.includes(col)) return;
    onChangeOverrides({
      ...step3Overrides,
      dataColumns: [...dataColumns, col]
    });
    setNewColumn('');
  };

  const removeColumn = (col) => {
    if (dataColumns.length <= 1) return;
    onChangeOverrides({
      ...step3Overrides,
      dataColumns: dataColumns.filter((c) => c !== col)
    });
  };

  const updateSectionText = (idx, nextText) => {
    const nextSections = sections.map((sec, i) => (i === idx ? { ...sec, text: nextText } : sec));
    onChangeOverrides({
      ...step3Overrides,
      editedSections: nextSections
    });
  };

  const updateFaq = (idx, patch) => {
    const nextFaqs = faqs.map((f, i) => (i === idx ? { ...f, ...patch } : f));
    onChangeOverrides({
      ...step3Overrides,
      editedFaqs: nextFaqs
    });
  };

  const addFaq = (question = '', answer = '') => {
    const nextFaqs = [...faqs, { question, answer }];
    onChangeOverrides({
      ...step3Overrides,
      editedFaqs: nextFaqs
    });
    setKbTab('faqs');
  };

  const removeFaq = (idx) => {
    onChangeOverrides({
      ...step3Overrides,
      editedFaqs: faqs.filter((_, i) => i !== idx)
    });
  };

  const runRagTest = async (overrideQuery = null) => {
    const q = String(overrideQuery ?? testQuery).trim();
    if (!q) return;
    if (overrideQuery !== null) setTestQuery(q);
    setTestBusy(true);
    setTestError('');
    setAddingGapFaq(false);
    try {
      const res = await aiRequest('/api/ai-agent/test-rag-preview', {
        method: 'POST',
        body: { query: q, alpflowMeta, step2Data, step3Overrides }
      });
      setTestResults(res);
    } catch (err) {
      setTestError(err.message || 'Could not test retrieval.');
    } finally {
      setTestBusy(false);
    }
  };

  const runRagCoverage = async (overridesArg = step3Overrides) => {
    setCoverageBusy(true);
    setTestError('');
    try {
      const res = await aiRequest('/api/ai-agent/test-rag-coverage', {
        method: 'POST',
        body: { alpflowMeta, step2Data, step3Overrides: overridesArg }
      });
      setCoverageReport(res);
    } catch (err) {
      setTestError(err.message || 'Could not run automatic RAG coverage check.');
    } finally {
      setCoverageBusy(false);
    }
  };

  const saveGapAsFaq = async () => {
    const q = testQuery.trim();
    const a = gapFaqAnswer.trim();
    if (!q || !a) return;
    const nextOverrides = {
      ...step3Overrides,
      editedFaqs: [...faqs, { question: q, answer: a }]
    };
    onChangeOverrides(nextOverrides);
    setGapFaqAnswer('');
    setAddingGapFaq(false);
    setKbTab('faqs');
    // Immediately re-test with updated FAQs
    setTestBusy(true);
    try {
      const res = await aiRequest('/api/ai-agent/test-rag-preview', {
        method: 'POST',
        body: { query: q, alpflowMeta, step2Data, step3Overrides: nextOverrides }
      });
      setTestResults(res);
      if (coverageReport) {
        await runRagCoverage(nextOverrides);
      }
    } catch {
      // Non-fatal
    } finally {
      setTestBusy(false);
    }
  };

  const allRules = [
    ...(scriptData.scriptRules || []),
    ...(scriptData.kbOnlyRules || [])
  ];

  const hasTransfer = step2Data?.voice?.handoff === 'transfer' && step2Data?.voice?.handoff_phone;

  return (
    <div className="d-grid gap-3">
      {/* Top Script Budget & Tools Summary Bar */}
      <div className="aib-context-strip">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <span className="aib-preview-pill is-filled">{alpflowMeta.oem}</span>
          <span className="aib-preview-pill is-filled">{alpflowMeta.use_case}</span>
          <span className="fw-bold text-dark small">{alpflowMeta.dealer_name}</span>
          <span className="aib-budget-badge">
            <Sparkles size={12} /> RAG-First Compact Script (Target 3.5K–5.5K chars)
          </span>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2 small">
          <span className="aib-tool-pill"><Wrench size={11} /> end_call</span>
          <span className="aib-tool-pill is-active"><Database size={11} /> search_knowledge_base</span>
          {hasTransfer && <span className="aib-tool-pill is-active"><Wrench size={11} /> transfer_call</span>}
        </div>
      </div>

      {/* Main 2-Column Split Studio */}
      <div className="aib-split-grid">
        {/* Left Card: Short Live Call Script Blueprint */}
        <section className="aib-step2-card">
          <div className="aib-section-head">
            <div className="aib-section-badge">
              <FileCode2 size={15} />
            </div>
            <div>
              <h2 className="aib-section-title">Short Live Call Script Plan</h2>
              <p className="aib-section-desc">
                Behavior, greeting, flow &amp; guardrails only. Toggle rules between Script and RAG below.
              </p>
            </div>
          </div>

          <dl className="aib-kv mb-3">
            <dt>Dealer / Agent</dt>
            <dd>{alpflowMeta.dealer_name} ({displayAgentName})</dd>
            <dt>Mapped Dealership</dt>
            <dd>{selectedUserLabel}</dd>
            <dt>Caller ID</dt>
            <dd>{callerIdSummary}</dd>
            <dt>Language &amp; Voice</dt>
            <dd>
              {step2Data?.voice?.language || 'Hindi'} ({step2Data?.voice?.voice_gender || 'female'}, {step2Data?.voice?.tone || 'warm'})
            </dd>
            {scriptData.priceGuardrail && (
              <>
                <dt>Pricing Guardrail</dt>
                <dd>{scriptData.priceGuardrail}</dd>
              </>
            )}
          </dl>

          {/* Script <-> RAG Toggleable Rules */}
          {allRules.length > 0 && (
            <div className="mb-3 pt-3" style={{ borderTop: '1px solid #f1f5f9' }}>
              <span className="aib-field-label mb-2">Call Flow Rules (Toggle Script ↔ Knowledge Base)</span>
              <div className="d-grid gap-2">
                {allRules.map((rule) => {
                  const inScript = Boolean(rule.inScript) && !movedToKbIds.has(rule.id);
                  return (
                    <div key={rule.id} className="aib-rule-toggle-row">
                      <div className="min-w-0">
                        <div className="small fw-semibold text-dark">{rule.label}</div>
                        <div className="text-secondary" style={{ fontSize: '0.78rem' }}>{rule.answer}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        className={`aib-target-toggle-btn${inScript ? ' is-script' : ' is-kb'}`}
                        onClick={() => toggleRuleLocation(rule.id, inScript)}
                        title="Switch between Short Script and Knowledge Base"
                      >
                        <ArrowLeftRight size={12} />
                        <span>{inScript ? 'In Script' : 'KB Only'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Call Goals, Pasted Flow & Auto RAG Objections Summary */}
          {scriptData.flowMode === 'pasted' && Array.isArray(scriptData.pastedFlowGoals) && scriptData.pastedFlowGoals.length > 0 ? (
            <div className="mb-3 pt-3" style={{ borderTop: '1px solid #f1f5f9' }}>
              <span className="aib-field-label mb-2">
                Pasted Custom Conversation Flow ({scriptData.pastedFlowGoals.length} Stages · Guardrailed)
              </span>
              <ol className="mb-0 ps-3 d-grid gap-1 small text-dark">
                {scriptData.pastedFlowGoals.map((st, i) => (
                  <li key={i}>{st}</li>
                ))}
              </ol>
            </div>
          ) : Array.isArray(scriptData.flowSteps) && scriptData.flowSteps.length > 0 && (
            <div className="mb-3 pt-3" style={{ borderTop: '1px solid #f1f5f9' }}>
              <span className="aib-field-label mb-2">
                Flexible Call Goals ({scriptData.flowSteps.length}
                {scriptData.persuasionConfig?.askReasonOnNo ? ' · Asks Polite Reason on Soft No' : ''})
              </span>
              <ol className="mb-0 ps-3 d-grid gap-1 small text-dark">
                {scriptData.flowSteps.map((st, i) => (
                  <li key={st.id || i}>
                    <strong>{st.title}:</strong> <span className="text-secondary">{st.goal}</span>
                  </li>
                ))}
              </ol>
              {scriptData.openingConfig?.mode === 'custom_opener' && scriptData.openingConfig?.customLine && (
                <div className="mt-2 p-2 rounded-3 bg-light border small text-dark">
                  <strong>Custom Opening Greeting:</strong> &ldquo;{scriptData.openingConfig.customLine}&rdquo;
                </div>
              )}
            </div>
          )}

          {Number(scriptData.tailoredObjectionsCount || 0) > 0 && (
            <div className="mb-3 p-3 rounded-3 border small text-dark" style={{ background: '#F8FAFC', borderColor: '#DCE3EC' }}>
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                <strong>Objection Handling Playbook (RAG)</strong>
                <div className="d-flex flex-wrap gap-1">
                  {scriptData.objectionFamily && (
                    <span className="badge rounded-pill bg-white text-dark border text-capitalize" style={{ fontSize: '0.7rem' }}>
                      {scriptData.objectionFamily === 'feedback' ? 'PSF / Feedback' : scriptData.objectionFamily}
                    </span>
                  )}
                  {Number(scriptData.customOverridesCount || 0) > 0 && (
                    <span className="badge rounded-pill" style={{ background: '#FFF2EB', color: '#EE5C06', fontSize: '0.7rem' }}>
                      {scriptData.customOverridesCount} Custom Override{scriptData.customOverridesCount > 1 ? 's' : ''}
                    </span>
                  )}
                  <span className="badge rounded-pill bg-success-subtle text-success border border-success-subtle" style={{ fontSize: '0.7rem' }}>
                    {scriptData.tailoredObjectionsCount} Active in KB
                  </span>
                </div>
              </div>
              <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                Tailored for <strong>{alpflowMeta.dealer_name}</strong> · <strong>{alpflowMeta.oem}</strong> ·{' '}
                <strong>{alpflowMeta.use_case === 'Service-Offer' ? 'Service Offer' : alpflowMeta.use_case}</strong>.
                {Number(scriptData.overriddenDefaultsCount || 0) > 0
                  ? ` Your custom rules replaced ${scriptData.overriddenDefaultsCount} matching default objection${scriptData.overriddenDefaultsCount > 1 ? 's' : ''}.`
                  : ' Custom objections you paste always override matching defaults.'}
              </div>
              {Array.isArray(scriptData.detectedScriptVariables) && scriptData.detectedScriptVariables.length > 0 && (
                <div className="mt-2 d-flex flex-wrap align-items-center gap-1">
                  <span className="text-secondary fw-semibold" style={{ fontSize: '0.72rem' }}>Detected Script Fields:</span>
                  {scriptData.detectedScriptVariables.map(v => (
                    <span key={v} className="badge bg-white text-dark border" style={{ fontSize: '0.69rem' }}>{`{{${v}}}`}</span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Feedback Questions Preview */}
          {Array.isArray(scriptData.feedbackQuestions) && scriptData.feedbackQuestions.length > 0 && (
            <div className="mb-3 pt-3" style={{ borderTop: '1px solid #f1f5f9' }}>
              <span className="aib-field-label mb-2">
                Feedback Flow &amp; Auto Deliverables ({scriptData.feedbackQuestions.length})
              </span>
              <ul className="list-unstyled d-grid gap-1 small mb-0">
                {scriptData.feedbackQuestions.map((fb, idx) => (
                  <li key={fb.id || idx} className="text-dark">
                    <strong>Q{idx + 1}:</strong> {fb.question}{' '}
                    <span className="text-secondary">({fb.type})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Editable Campaign Sheet Columns */}
          <div className="pt-3" style={{ borderTop: '1px solid #f1f5f9' }}>
            <span className="aib-field-label mb-2">Lead Data Columns (Excel / CRM)</span>
            <div className="d-flex flex-wrap gap-1 mb-2">
              {dataColumns.map((col) => (
                <span key={col} className="aib-col-chip">
                  <span>{col}</span>
                  {dataColumns.length > 1 && (
                    <button
                      type="button"
                      className="aib-col-remove"
                      onClick={() => removeColumn(col)}
                      disabled={busy}
                      aria-label={`Remove ${col}`}
                    >
                      <X size={12} />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="d-flex gap-2" style={{ maxWidth: 320 }}>
              <input
                type="text"
                className="form-control form-control-sm"
                style={{ borderRadius: '9px' }}
                placeholder="Add sheet column (e.g. Policy Expiry)..."
                value={newColumn}
                onChange={(e) => setNewColumn(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addColumn();
                  }
                }}
                disabled={busy}
              />
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                style={{ borderRadius: '9px', whiteSpace: 'nowrap' }}
                onClick={addColumn}
                disabled={busy || !newColumn.trim()}
              >
                <Plus size={13} /> Add
              </button>
            </div>
          </div>

          <div className="d-flex gap-2 mt-4">
            <button type="button" className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1" style={{ borderRadius: '8px' }} onClick={onEditStep1}>
              <PencilLine size={13} /> Edit Setup
            </button>
            <button type="button" className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1" style={{ borderRadius: '8px' }} onClick={onEditStep2}>
              <PencilLine size={13} /> Edit Step 2 Details
            </button>
          </div>
        </section>

        {/* Right Card: Main Knowledge Base & RAG Inspector */}
        <section className="aib-step2-card">
          <div className="aib-section-head">
            <div className="aib-section-badge">
              <Database size={15} />
            </div>
            <div>
              <h2 className="aib-section-title">Main Knowledge Base &amp; RAG Inspector</h2>
              <p className="aib-section-desc">
                Edit split text sections or FAQs below before syncing to Knowledge Base RAG.
              </p>
            </div>
          </div>

          <div className="aib-rag-stats mb-3">
            <div className="aib-rag-stat">
              <span className="aib-rag-num">{chunks.length}</span>
              <span className="aib-rag-label">Semantic Chunks</span>
            </div>
            <div className="aib-rag-stat">
              <span className="aib-rag-num">{faqs.length}</span>
              <span className="aib-rag-label">Auto FAQs</span>
            </div>
            <div className="aib-rag-stat">
              <span className="aib-rag-num">{knowledgeBases.length}</span>
              <span className="aib-rag-label">Library Sources</span>
            </div>
          </div>

          {/* 3 Tabs */}
          <div className="aib-tabs mb-3">
            <button
              type="button"
              className={`aib-tab${kbTab === 'chunks' ? ' is-active' : ''}`}
              onClick={() => setKbTab('chunks')}
            >
              Chunks ({chunks.length})
            </button>
            <button
              type="button"
              className={`aib-tab${kbTab === 'faqs' ? ' is-active' : ''}`}
              onClick={() => setKbTab('faqs')}
            >
              FAQs ({faqs.length})
            </button>
            <button
              type="button"
              className={`aib-tab${kbTab === 'library' ? ' is-active' : ''}`}
              onClick={() => setKbTab('library')}
            >
              Library ({knowledgeBases.length})
            </button>
          </div>

          {/* Tab 1: Chunks & Editable Sections */}
          {kbTab === 'chunks' && (
            <div>
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="small text-secondary">
                  {editingSections ? 'Edit raw KB sections (auto re-chunked):' : 'Header-pinned semantic chunks (<= 400 chars):'}
                </span>
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                  style={{ color: '#EE5C06', fontSize: '0.78rem' }}
                  onClick={() => setEditingSections((prev) => !prev)}
                >
                  {editingSections ? 'Done editing (View Chunks)' : 'Edit Sections'}
                </button>
              </div>

              {editingSections ? (
                <div className="aib-chunk-list">
                  {sections.map((sec, idx) => (
                    <div key={sec.title + idx} className="aib-chunk-item">
                      <label className="aib-chunk-tag d-block">{sec.title}</label>
                      <textarea
                        rows={3}
                        className="form-control form-control-sm"
                        style={{ borderRadius: '9px' }}
                        value={sec.text}
                        onChange={(e) => updateSectionText(idx, e.target.value)}
                        disabled={busy}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="aib-chunk-list">
                  {chunks.map((chunk, idx) => (
                    <div key={idx} className="aib-chunk-item">
                      <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
                        <span className="aib-chunk-tag mb-0">Chunk #{idx + 1} · {chunk.section}</span>
                        <span className="text-muted" style={{ fontSize: '0.7rem' }}>{chunk.text.length} chars</span>
                      </div>
                      <pre className="aib-chunk-text">{chunk.text}</pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Editable FAQ Pairs */}
          {kbTab === 'faqs' && (
            <div>
              <div className="aib-chunk-list mb-2">
                {faqs.map((faq, idx) => (
                  <div key={idx} className="aib-chunk-item">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <span className="aib-chunk-tag mb-0">FAQ #{idx + 1}</span>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-danger"
                        onClick={() => removeFaq(idx)}
                        disabled={busy}
                        title="Remove FAQ"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <input
                      type="text"
                      className="form-control form-control-sm mb-1 fw-semibold"
                      style={{ borderRadius: '8px' }}
                      placeholder="Question..."
                      value={faq.question}
                      onChange={(e) => updateFaq(idx, { question: e.target.value })}
                      disabled={busy}
                    />
                    <textarea
                      rows={2}
                      className="form-control form-control-sm"
                      style={{ borderRadius: '8px' }}
                      placeholder="Approved spoken answer..."
                      value={faq.answer}
                      onChange={(e) => updateFaq(idx, { answer: e.target.value })}
                      disabled={busy}
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                style={{ borderRadius: '9px', fontWeight: 600 }}
                onClick={() => addFaq('', '')}
                disabled={busy}
              >
                <Plus size={13} /> Add FAQ Pair
              </button>
            </div>
          )}

          {/* Tab 3: Library Sources */}
          {kbTab === 'library' && (
            <div>
              {knowledgeBases.length === 0 ? (
                <p className="text-secondary small mb-0">
                  No external library documents attached. Your auto-generated Facts &amp; FAQs above will power RAG retrieval.
                </p>
              ) : (
                <ul className="list-unstyled d-grid gap-2 mb-0">
                  {knowledgeBases.map((kb) => (
                    <li key={kb.knowledge_base_id} className="aib-chunk-item d-flex justify-content-between align-items-center">
                      <div>
                        <div className="small fw-bold text-dark">{kb.name || kb.knowledge_base_id}</div>
                        <div className="text-secondary" style={{ fontSize: '0.75rem' }}>
                          {kb.usage_hint || 'General lookup'}
                        </div>
                      </div>
                      <span className="aib-schedule-pill">Priority {kb.priority ?? 1}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Full-Width Pre-Build RAG Retrieval Tester */}
      <section className="aib-step2-card">
        <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-2">
          <div className="aib-section-head mb-0">
            <div className="aib-section-badge">
              <Search size={15} />
            </div>
            <div>
              <h2 className="aib-section-title">Pre-Build RAG Retrieval Test</h2>
              <p className="aib-section-desc">
                Test what the voice agent retrieves across English, Hinglish, or native scripts before building.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
            style={{ borderRadius: '10px', fontWeight: 600 }}
            onClick={() => runRagCoverage()}
            disabled={coverageBusy || testBusy || busy}
          >
            <Sparkles size={14} />
            <span>{coverageBusy ? 'Checking Coverage…' : 'Check All Key Questions'}</span>
          </button>
        </div>

        {coverageReport && (
          <div className="mb-3 p-3" style={{ borderRadius: '12px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
              <div className="small fw-bold text-dark">
                Auto RAG Coverage: {coverageReport.passedCount}/{coverageReport.totalCount} Key Questions Matched ({coverageReport.coveragePct}%)
              </div>
              <span className={`aib-score-pill ${coverageReport.coveragePct >= 80 ? 'is-high' : coverageReport.coveragePct >= 50 ? 'is-medium' : 'is-low'}`}>
                {coverageReport.coveragePct >= 80 ? 'Ready for Live Calls' : 'Review Gaps'}
              </span>
            </div>
            <div className="d-grid gap-2">
              {(coverageReport.probes || []).map((probe, pIdx) => (
                <div
                  key={`${probe.category}-${pIdx}`}
                  className="d-flex justify-content-between align-items-center flex-wrap gap-2 p-2 bg-white"
                  style={{ borderRadius: '9px', border: '1px solid #e2e8f0' }}
                >
                  <div style={{ minWidth: '220px', flex: '1 1 260px' }}>
                    <span className="aib-chunk-tag me-2">{probe.category}</span>
                    <span className="small text-dark fw-semibold">{probe.query}</span>
                    {probe.topMatch?.title && (
                      <div className="text-secondary mt-1" style={{ fontSize: '0.75rem' }}>
                        Top hit: [{probe.topMatch.sourceType}] {probe.topMatch.title}
                      </div>
                    )}
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span className={`aib-score-pill is-${(probe.topConfidence || 'low').toLowerCase()}`}>
                      {probe.matched ? `${probe.topScore}% (${probe.topConfidence})` : `${probe.topScore || 0}% Missing`}
                    </span>
                    {!probe.matched && (
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 fw-semibold text-decoration-none"
                        style={{ color: '#EE5C06', fontSize: '0.76rem' }}
                        onClick={() => {
                          setTestQuery(probe.query);
                          setAddingGapFaq(true);
                          setTestResults({ query: probe.query, matches: [] });
                        }}
                      >
                        + Fix Gap
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="d-flex flex-wrap gap-2 mb-2">
          {sampleQueries.map((sq) => (
            <button
              key={sq}
              type="button"
              className="aib-model-chip"
              style={{ fontSize: '0.75rem', padding: '5px 10px' }}
              onClick={() => runRagTest(sq)}
              disabled={testBusy}
            >
              {sq}
            </button>
          ))}
        </div>

        <div className="d-flex gap-2">
          <input
            type="text"
            className="form-control"
            style={{ borderRadius: '11px', fontSize: '0.88rem' }}
            placeholder="Ask a test customer question (e.g. Sunday ko khula hai? Price kya hai?)"
            value={testQuery}
            onChange={(e) => setTestQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                runRagTest();
              }
            }}
            disabled={testBusy}
          />
          <button
            type="button"
            className="btn btn-primary px-3 d-inline-flex align-items-center gap-1"
            style={{ borderRadius: '11px', fontWeight: 600, whiteSpace: 'nowrap' }}
            onClick={() => runRagTest()}
            disabled={testBusy || !testQuery.trim()}
          >
            <Search size={15} />
            <span>{testBusy ? 'Testing…' : 'Test Retrieval'}</span>
          </button>
        </div>

        {testError && <div className="aib-q-error mt-2">{testError}</div>}

        {testResults && (
          <div className="mt-3 pt-3" style={{ borderTop: '1px solid #f1f5f9' }}>
            {testResults.matches?.length > 0 ? (
              <div className="d-grid gap-2">
                {testResults.matches.map((m) => (
                  <div key={m.id} className="aib-rag-hit">
                    <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
                      <span className="small fw-bold text-dark">
                        <Check size={13} style={{ color: '#15803d' }} className="me-1" />
                        [{m.sourceType}] {m.title}
                      </span>
                      <span className={`aib-score-pill is-${m.confidence.toLowerCase()}`}>
                        {m.score}% ({m.confidence})
                      </span>
                    </div>
                    <div className="small text-secondary" style={{ whiteSpace: 'pre-wrap' }}>
                      {m.displayAnswer}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="small text-secondary">
                No strong match found in the current chunks/FAQs for &ldquo;{testResults.query}&rdquo;.
              </div>
            )}

            <div className="mt-2">
              {!addingGapFaq ? (
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                  style={{ color: '#EE5C06', fontSize: '0.8rem' }}
                  onClick={() => setAddingGapFaq(true)}
                >
                  + Add Answer for &ldquo;{testResults.query}&rdquo; as FAQ
                </button>
              ) : (
                <div className="aib-fb-guide mt-2">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    Approved answer for &ldquo;{testResults.query}&rdquo;
                  </label>
                  <div className="d-flex gap-2">
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      style={{ borderRadius: '9px' }}
                      placeholder="Enter exact factual answer..."
                      value={gapFaqAnswer}
                      onChange={(e) => setGapFaqAnswer(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      style={{ borderRadius: '9px', whiteSpace: 'nowrap' }}
                      onClick={saveGapAsFaq}
                      disabled={!gapFaqAnswer.trim()}
                    >
                      Save &amp; Re-Test
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      style={{ borderRadius: '9px' }}
                      onClick={() => setAddingGapFaq(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
