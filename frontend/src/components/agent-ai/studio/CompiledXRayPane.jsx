import { useRef, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Volume2,
  Square,
  GitBranch,
  MessageCircle,
  Database,
  Tags,
  ChevronDown,
  ChevronUp,
  Lock,
  Sparkles,
  Pencil,
  Check,
  X,
  Plus,
  Trash2,
  GripVertical
} from 'lucide-react';

const XRAY_TABS = [
  { id: 'flow', label: 'Flow Steps', icon: GitBranch },
  { id: 'fewshot', label: 'Sample Replies', icon: MessageCircle },
  { id: 'rag', label: 'Knowledge & Replies', icon: Database },
  { id: 'crm', label: 'Fields & CRM', icon: Tags }
];

export default function CompiledXRayPane({
  compiled,
  onUpdateOpeningLine,
  onUpdateCompiled,
  onApplyGapChip,
  language = 'Hindi',
  disabled = false
}) {
  const [activeTab, setActiveTab] = useState('flow');
  const [showAudit, setShowAudit] = useState(false);
  const [gapsExpanded, setGapsExpanded] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [customGapDrafts, setCustomGapDrafts] = useState({});
  const [editTarget, setEditTarget] = useState(null); // { section, key, draft }
  const [dragIdx, setDragIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const openingInputRef = useRef(null);
  const xrayScrollRef = useRef(null);

  const toggleGapsPanel = () => {
    setGapsExpanded(prev => {
      const next = !prev;
      if (next) {
        setShowAudit(false);
        requestAnimationFrame(() => {
          xrayScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }
      return next;
    });
  };

  const toggleAuditPanel = () => {
    setShowAudit(prev => {
      const next = !prev;
      if (next) {
        setGapsExpanded(false);
        requestAnimationFrame(() => {
          xrayScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }
      return next;
    });
  };

  if (!compiled) {
    return (
      <div className="ss-pane ss-xray-pane is-empty">
        <div className="ss-xray-empty-box">
          <div className="ss-empty-icon"><Sparkles size={24} /></div>
          <h4>Script Blueprint &amp; Preview</h4>
          <p>
            Paste your script on the left or pick a template, then click <strong>Compile Script</strong> to preview the structured blueprint.
          </p>
          <div className="ss-empty-grid">
            <div className="ss-empty-tile">
              <span className="ss-empty-step">01</span>
              <strong>Verbatim Opening</strong>
              <small>Locks exact greeting + cursor <code>{'{{variables}}'}</code></small>
            </div>
            <div className="ss-empty-tile">
              <span className="ss-empty-step">02</span>
              <strong>Conversation Flow</strong>
              <small>Natural step transitions + Voice AI Golden Turns</small>
            </div>
            <div className="ss-empty-tile">
              <span className="ss-empty-step">03</span>
              <strong>Auto Price &amp; Objections KB</strong>
              <small>Excel tables, models &amp; objections split automatically</small>
            </div>
            <div className="ss-empty-tile">
              <span className="ss-empty-step">04</span>
              <strong>12-Point Call Guardrails</strong>
              <small>Spoken numbers in words + 1-click gap fixes</small>
            </div>
          </div>
          <div className="ss-empty-tip">
            Tip: To restrict the agent to specific vehicles only, add this line to your script: <code>Strictly sell only: Activa 125, Shine 125</code>
          </div>
        </div>
      </div>
    );
  }

  const openingLine = compiled.openingLine || '';
  const variables = Array.isArray(compiled.variables) ? compiled.variables : [];
  const gaps = Array.isArray(compiled.gaps) ? compiled.gaps : [];
  const audit = compiled.safetyAudit || { score: '12/12', checks: [] };
  const stats = compiled.stats || {};
  const objectionEntries = compiled?.objectionPlaybook?.entries || [];
  const facts = Array.isArray(compiled.factsAndPolicies) ? compiled.factsAndPolicies : [];
  const flowStages = Array.isArray(compiled.flowStages) ? compiled.flowStages : [];
  const stageTitleById = new Map(
    flowStages.map((s, idx) => [s.id, s.title || `Step ${idx + 1}`])
  );
  const formatBranchLabel = (rawNext = '') => {
    const clean = String(rawNext || '').trim();
    if (!clean) return 'Next uncovered step';
    return stageTitleById.get(clean) || clean;
  };
  const fewShotTurns = Array.isArray(compiled.fewShotTurns) ? compiled.fewShotTurns : [];
  const deliverables = Array.isArray(compiled.deliverables) ? compiled.deliverables : [];

  const insertVarAtCursor = (varKey) => {
    if (disabled) return;
    const token = `{{${varKey}}}`;
    const input = openingInputRef.current;
    if (!input) {
      onUpdateOpeningLine(`${openingLine} ${token}`.trim());
      return;
    }
    const start = input.selectionStart ?? openingLine.length;
    const end = input.selectionEnd ?? start;
    const before = openingLine.slice(0, start);
    const after = openingLine.slice(end);
    const needsLeadSpace = before && !/\s$/.test(before);
    const needsTrailSpace = after && !/^[\s,।.!?]/.test(after);
    const inserted = `${needsLeadSpace ? ' ' : ''}${token}${needsTrailSpace ? ' ' : ''}`;
    const nextVal = `${before}${inserted}${after}`;
    onUpdateOpeningLine(nextVal);
    requestAnimationFrame(() => {
      if (!openingInputRef.current) return;
      const pos = start + inserted.length;
      openingInputRef.current.focus();
      openingInputRef.current.setSelectionRange(pos, pos);
    });
  };

  const toggleListen = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const langCodeMap = {
      Hindi: 'hi-IN', English: 'en-IN', Marathi: 'mr-IN', Gujarati: 'gu-IN',
      Bengali: 'bn-IN', Tamil: 'ta-IN', Telugu: 'te-IN', Kannada: 'kn-IN',
      Malayalam: 'ml-IN', Punjabi: 'pa-IN'
    };
    window.speechSynthesis.cancel();
    const spoken = openingLine.replace(/\{\{[^{}]+\}\}/g, 'Rajesh');
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = langCodeMap[language] || 'hi-IN';
    utter.rate = 0.96;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const canEdit = typeof onUpdateCompiled === 'function' && !disabled;

  const syncStats = (next) => ({
    ...next,
    stats: {
      ...(next.stats || {}),
      stagesCount: (next.flowStages || []).length,
      fewShotCount: (next.fewShotTurns || []).length,
      kbFactsCount: (next.factsAndPolicies || []).filter(f => f.target === 'kb').length,
      customObjectionsCount: next.objectionPlaybook?.customCount ?? (next.objections || []).length,
      totalObjectionPairsCount: (next.objectionPlaybook?.entries || []).length,
      variablesCount: (next.variables || []).length,
      deliverablesCount: (next.deliverables || []).length
    }
  });

  const startEdit = (section, key, draft) => {
    if (!canEdit) return;
    setEditTarget({ section, key, draft: { ...draft } });
  };

  const patchDraft = (patch) => {
    setEditTarget(prev => (prev ? { ...prev, draft: { ...prev.draft, ...patch } } : prev));
  };

  const saveEdit = () => {
    if (!editTarget || !canEdit) return;
    const { section, key, draft } = editTarget;

    onUpdateCompiled(prev => {
      if (section === 'stage') {
        const list = [...(prev.flowStages || [])];
        const cleanItem = {
          id: key === '__new__' ? `stage_${Date.now().toString(36)}` : (draft.id || key),
          title: String(draft.title || '').trim() || 'Untitled Step',
          goal: String(draft.goal || '').trim() || 'Assist caller politely',
          condition: String(draft.condition || '').trim() || 'Always follow naturally',
          spokenSample: String(draft.spokenSample || '').trim(),
          onYesNext: String(draft.onYesNext || '').trim() || 'Next step',
          onNoNext: String(draft.onNoNext || '').trim() || 'Handle calmly or close'
        };
        if (key === '__new__') {
          list.push(cleanItem);
        } else {
          const idx = list.findIndex((s, i) => (s.id || i) === key);
          if (idx >= 0) list[idx] = { ...list[idx], ...cleanItem };
        }
        return syncStats({ ...prev, flowStages: list });
      }

      if (section === 'turn') {
        const list = [...(prev.fewShotTurns || [])];
        const cust = String(draft.customerSays || '').trim();
        const rep = String(draft.idealAgentReply || '').trim();
        if (!cust || !rep) return prev;
        const cleanItem = {
          id: key === '__new__' ? `turn_${Date.now().toString(36)}` : (draft.id || key),
          stage: String(draft.stage || '').trim() || 'General',
          customerSays: cust,
          idealAgentReply: rep,
          hasDigitsHint: /[0-9०-९]/.test(rep)
        };
        if (key === '__new__') {
          list.push(cleanItem);
        } else {
          const idx = list.findIndex((t, i) => (t.id || i) === key);
          if (idx >= 0) list[idx] = { ...list[idx], ...cleanItem };
        }
        return syncStats({ ...prev, fewShotTurns: list });
      }

      if (section === 'fact') {
        const list = [...(prev.factsAndPolicies || [])];
        const topic = String(draft.topic || '').trim();
        const detail = String(draft.detail || '').trim();
        if (!topic || !detail) return prev;
        const cleanItem = {
          id: key === '__new__' ? `fact_${Date.now().toString(36)}` : (draft.id || key),
          topic,
          target: draft.target === 'prompt' ? 'prompt' : 'kb',
          detail,
          faqQuestion: `${topic}?`,
          faqAnswer: detail
        };
        if (key === '__new__') {
          list.unshift(cleanItem);
        } else {
          const idx = list.findIndex((f, i) => (f.id || i) === key);
          if (idx >= 0) list[idx] = { ...list[idx], ...cleanItem };
        }
        return syncStats({ ...prev, factsAndPolicies: list });
      }

      if (section === 'objection') {
        const entries = [...(prev.objectionPlaybook?.entries || [])];
        const trigger = String(draft.trigger || '').trim();
        const response = String(draft.response || '').trim();
        if (!trigger || !response) return prev;

        const cleanEntry = {
          id: key === '__new__' ? `obj_custom_${Date.now().toString(36)}` : (draft.id || key),
          source: 'custom_override',
          question: trigger,
          trigger,
          answer: response,
          response,
          chunkText: `[CUSTOM OBJECTION] Customer says "${trigger}": ${response}`
        };

        if (key === '__new__') {
          entries.unshift(cleanEntry);
        } else {
          const idx = entries.findIndex((o, i) => (o.id || i) === key);
          if (idx >= 0) entries[idx] = { ...entries[idx], ...cleanEntry };
        }

        const customList = entries
          .filter(o => o.source === 'custom_override')
          .map(o => ({ trigger: o.question || o.trigger, response: o.answer || o.response, nextAction: 'Acknowledge & guide politely' }));
        const autoCount = entries.filter(o => o.source !== 'custom_override').length;

        return syncStats({
          ...prev,
          objections: customList,
          objectionPlaybook: {
            ...(prev.objectionPlaybook || {}),
            customCount: customList.length,
            autoSafetyCount: autoCount,
            entries
          }
        });
      }

      if (section === 'variable') {
        const list = [...(prev.variables || [])].map(v => (
          v.key === key
            ? {
              ...v,
              label: String(draft.label || '').trim() || v.label,
              emptyFallback: String(draft.emptyFallback || '').trim()
            }
            : v
        ));
        return syncStats({ ...prev, variables: list });
      }

      if (section === 'deliverable') {
        const list = [...(prev.deliverables || [])].map(d => (
          d.key === key
            ? {
              ...d,
              label: String(draft.label || '').trim() || d.label,
              options: String(draft.options || '').trim(),
              isGoal: Boolean(draft.isGoal)
            }
            : d
        ));
        return syncStats({ ...prev, deliverables: list });
      }

      return prev;
    });

    setEditTarget(null);
  };

  const deleteItem = (section, key) => {
    if (!canEdit) return;
    onUpdateCompiled(prev => {
      if (section === 'stage') {
        const list = (prev.flowStages || []).filter((s, i) => (s.id || i) !== key);
        if (!list.length) return prev;
        return syncStats({ ...prev, flowStages: list });
      }
      if (section === 'turn') {
        const list = (prev.fewShotTurns || []).filter((t, i) => (t.id || i) !== key);
        return syncStats({ ...prev, fewShotTurns: list });
      }
      if (section === 'fact') {
        const list = (prev.factsAndPolicies || []).filter((f, i) => (f.id || i) !== key);
        return syncStats({ ...prev, factsAndPolicies: list });
      }
      if (section === 'objection') {
        const entries = (prev.objectionPlaybook?.entries || []).filter((o, i) => (o.id || i) !== key);
        const customList = entries
          .filter(o => o.source === 'custom_override')
          .map(o => ({ trigger: o.question || o.trigger, response: o.answer || o.response }));
        return syncStats({
          ...prev,
          objections: customList,
          objectionPlaybook: {
            ...(prev.objectionPlaybook || {}),
            customCount: customList.length,
            autoSafetyCount: entries.filter(o => o.source !== 'custom_override').length,
            entries
          }
        });
      }
      return prev;
    });
    if (editTarget?.key === key) setEditTarget(null);
  };

  const reorderStages = (fromIdx, toIdx) => {
    if (!canEdit || fromIdx === null || toIdx === null || fromIdx === toIdx) return;
    onUpdateCompiled(prev => {
      const list = [...(prev.flowStages || [])];
      if (fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return syncStats({ ...prev, flowStages: list });
    });
  };

  return (
    <div className="ss-pane ss-xray-pane">
      {/* Pinned Compact Header */}
      <div className="ss-pane-head">
        <div className="ss-pane-head-copy">
          <h3 className="ss-pane-title">
            <ShieldCheck size={16} /> Script Blueprint
          </h3>
          <p className="ss-pane-sub">
            Drag <GripVertical size={11} style={{ verticalAlign: '-1px' }} /> to reorder steps or click <Pencil size={11} style={{ verticalAlign: '-1px' }} /> to edit anytime.
          </p>
        </div>

        <div className="ss-xray-head-pills">
          {gaps.length > 0 && (
            <button
              type="button"
              aria-pressed={gapsExpanded}
              className={`ss-gap-head-pill${gapsExpanded ? ' is-open' : ''}`}
              onClick={toggleGapsPanel}
            >
              <AlertTriangle size={12} />
              <span>{gaps.length} Missing {gaps.length === 1 ? 'Detail' : 'Details'}</span>
              {gapsExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          )}
          <button
            type="button"
            aria-pressed={showAudit}
            className={`ss-audit-pill${gaps.length === 0 ? ' is-ready' : ' is-neutral'}${showAudit ? ' is-open' : ''}`}
            onClick={toggleAuditPanel}
          >
            <CheckCircle2 size={12} />
            <span>{audit.score} Quality Checks</span>
            {showAudit ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>
      </div>

      {/* Single Smooth Unified Scrollable Blueprint Area */}
      <div ref={xrayScrollRef} className="ss-xray-scroll">
        {/* Micro KPI Tiles */}
        <div className="ss-kpi-strip">
          <div className="ss-kpi-tile">
            <span className="ss-kpi-val">{stats.stagesCount || flowStages.length}</span>
            <span className="ss-kpi-lbl">Call Steps</span>
          </div>
          <div className="ss-kpi-tile">
            <span className="ss-kpi-val">{stats.priceModelsCount || stats.kbFactsCount || facts.length}</span>
            <span className="ss-kpi-lbl">{stats.priceModelsCount ? 'Model Prices' : 'Knowledge Facts'}</span>
          </div>
          <div className="ss-kpi-tile">
            <span className="ss-kpi-val">{stats.totalObjectionPairsCount || objectionEntries.length}</span>
            <span className="ss-kpi-lbl">Saved Replies</span>
          </div>
          <div className="ss-kpi-tile">
            <span className="ss-kpi-val">{stats.fewShotCount || fewShotTurns.length}</span>
            <span className="ss-kpi-lbl">Sample Turns</span>
          </div>
        </div>

        {compiled?.inventoryConfig?.inventorySummary && (
          <div className="ss-lineup-pill">
            <strong>Offered Lineup:</strong> {compiled.inventoryConfig.inventorySummary}
          </div>
        )}

        {showAudit && (
          <div className="ss-audit-grid">
            {(audit.checks || []).map(c => (
              <div key={c.id} className={`ss-audit-item is-${c.status}`}>
                <CheckCircle2 size={13} />
                <span>{c.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* Expandable 1-Click Gap Chips */}
        {gaps.length > 0 && gapsExpanded && (
          <div className="ss-gaps-box">
            <div className="ss-gaps-top-note">
              <span>Fill missing operational rules in 1 click — saved items can always be edited later under <strong>KB &amp; Objections</strong>.</span>
              <button type="button" className="ss-gap-close-link" onClick={() => setGapsExpanded(false)}>Collapse</button>
            </div>
            {gaps.map(gap => (
              <div key={gap.id} className="ss-gap-item">
                <div className="ss-gap-q">{gap.question}</div>
                <div className="ss-gap-why">{gap.whyItMatters}</div>
                <div className="ss-gap-chips">
                  {(gap.chips || []).map(chip => (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={disabled}
                      className="ss-gap-chip"
                      onClick={() => onApplyGapChip({ gapId: gap.id, chipId: chip.id })}
                    >
                      + {chip.label}
                    </button>
                  ))}
                </div>
                <div className="ss-gap-custom-row">
                  <input
                    type="text"
                    className="ss-gap-custom-input"
                    placeholder="Or type your exact rule and press Enter..."
                    value={customGapDrafts[gap.id] || ''}
                    disabled={disabled}
                    onChange={(e) => setCustomGapDrafts(prev => ({ ...prev, [gap.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && customGapDrafts[gap.id]?.trim()) {
                        e.preventDefault();
                        onApplyGapChip({ gapId: gap.id, chipId: 'custom', customValue: customGapDrafts[gap.id].trim() });
                        setCustomGapDrafts(prev => ({ ...prev, [gap.id]: '' }));
                      }
                    }}
                  />
                  {customGapDrafts[gap.id]?.trim() && (
                    <button
                      type="button"
                      className="ss-gap-apply-btn"
                      onClick={() => {
                        onApplyGapChip({ gapId: gap.id, chipId: 'custom', customValue: customGapDrafts[gap.id].trim() });
                        setCustomGapDrafts(prev => ({ ...prev, [gap.id]: '' }));
                      }}
                    >
                      Apply
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Verbatim Opening Greeting Card */}
        <div className="ss-opener-card">
          <div className="ss-opener-top">
            <span className="ss-opener-label">
              <Lock size={12} /> Opening Greeting <span className="ss-soft-lock-tag">Locked Verbatim</span>
            </span>
            <button type="button" className="ss-listen-btn" onClick={toggleListen}>
              {speaking ? <Square size={12} /> : <Volume2 size={12} />}
              {speaking ? 'Stop' : 'Listen'}
            </button>
          </div>
          <textarea
            ref={openingInputRef}
            rows={2}
            className="ss-opener-input"
            disabled={disabled}
            value={openingLine}
            onChange={(e) => onUpdateOpeningLine(e.target.value)}
          />
          <div className="ss-var-insert-row">
            <span className="ss-sub-label">Insert variable at cursor:</span>
            {variables.slice(0, 6).map(v => (
              <button
                key={v.key}
                type="button"
                disabled={disabled}
                className="ss-var-chip"
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertVarAtCursor(v.key);
                }}
              >
                + {v.label}
              </button>
            ))}
          </div>
        </div>

        {/* Inspect Subtabs */}
        <div className="ss-xray-tabs">
          {XRAY_TABS.map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`ss-xray-tab${activeTab === tab.id ? ' is-active' : ''}`}
                onClick={() => { setEditTarget(null); setActiveTab(tab.id); }}
              >
                <Icon size={13} /> {tab.label}
              </button>
            );
          })}
        </div>

        <div className="ss-xray-body">
          {activeTab === 'flow' && (
            <div className="ss-stage-list">
              {canEdit && (
                <div className="ss-section-toolbar">
                  <span className="ss-sub-label">{flowStages.length} conversation {flowStages.length === 1 ? 'stage' : 'stages'}</span>
                  <button
                    type="button"
                    className="ss-mini-add-btn"
                    onClick={() => startEdit('stage', '__new__', { title: '', goal: '', spokenSample: '', onYesNext: 'Next step', onNoNext: 'Handle calmly or close' })}
                  >
                    <Plus size={12} /> Add Stage
                  </button>
                </div>
              )}

              {editTarget?.section === 'stage' && editTarget.key === '__new__' && (
                <div className="ss-stage-card is-editing">
                  <div className="ss-inline-edit-form">
                    <input className="ss-kb-input" placeholder="Stage Title (e.g. Confirm Test Ride)" value={editTarget.draft.title} onChange={e => patchDraft({ title: e.target.value })} />
                    <textarea className="ss-kb-textarea" rows={2} placeholder="Goal / instruction for AI..." value={editTarget.draft.goal} onChange={e => patchDraft({ goal: e.target.value })} />
                    <div className="ss-inline-edit-2col">
                      <input className="ss-kb-input" placeholder="If Yes -> Next step" value={editTarget.draft.onYesNext} onChange={e => patchDraft({ onYesNext: e.target.value })} />
                      <input className="ss-kb-input" placeholder="If No / Hesitant -> Branch" value={editTarget.draft.onNoNext} onChange={e => patchDraft({ onNoNext: e.target.value })} />
                    </div>
                    <div className="ss-inline-edit-actions">
                      <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                      <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save Stage</button>
                    </div>
                  </div>
                </div>
              )}

              {flowStages.map((st, idx) => {
                const itemKey = st.id || idx;
                const isEditing = editTarget?.section === 'stage' && editTarget.key === itemKey;
                const isDragging = dragIdx === idx;
                const isDragOver = dragOverIdx === idx && dragIdx !== null && dragIdx !== idx;
                return (
                  <div
                    key={itemKey}
                    draggable={canEdit && !isEditing}
                    onDragStart={(e) => {
                      setDragIdx(idx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(idx));
                    }}
                    onDragOver={(e) => {
                      if (dragIdx === null) return;
                      e.preventDefault();
                      if (dragOverIdx !== idx) setDragOverIdx(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      reorderStages(dragIdx, idx);
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    className={`ss-stage-card${isEditing ? ' is-editing' : ''}${isDragging ? ' is-dragging' : ''}${isDragOver ? ' is-drag-over' : ''}`}
                  >
                    {isEditing ? (
                      <div className="ss-inline-edit-form">
                        <input className="ss-kb-input" placeholder="Stage Title" value={editTarget.draft.title} onChange={e => patchDraft({ title: e.target.value })} />
                        <textarea className="ss-kb-textarea" rows={2} placeholder="Goal / instruction" value={editTarget.draft.goal} onChange={e => patchDraft({ goal: e.target.value })} />
                        <input className="ss-kb-input" placeholder="Optional example spoken line" value={editTarget.draft.spokenSample || ''} onChange={e => patchDraft({ spokenSample: e.target.value })} />
                        <div className="ss-inline-edit-2col">
                          <input className="ss-kb-input" placeholder="If Yes -> Next" value={editTarget.draft.onYesNext} onChange={e => patchDraft({ onYesNext: e.target.value })} />
                          <input className="ss-kb-input" placeholder="If No / Hesitant -> Next" value={editTarget.draft.onNoNext} onChange={e => patchDraft({ onNoNext: e.target.value })} />
                        </div>
                        <div className="ss-inline-edit-actions">
                          {flowStages.length > 1 && (
                            <button type="button" className="ss-mini-del-btn" onClick={() => deleteItem('stage', itemKey)}><Trash2 size={12} /> Delete</button>
                          )}
                          <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                          <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="ss-stage-head">
                          <div className="ss-stage-title-wrap">
                            {canEdit && (
                              <span className="ss-drag-handle" title="Drag to reorder step">
                                <GripVertical size={14} />
                              </span>
                            )}
                            <span className="ss-stage-num">{idx + 1}</span>
                            <strong>{st.title}</strong>
                          </div>
                          {canEdit && (
                            <button type="button" className="ss-pencil-btn" title="Edit step" onClick={() => startEdit('stage', itemKey, st)}>
                              <Pencil size={12} />
                            </button>
                          )}
                        </div>
                        <div className="ss-stage-goal">{st.goal}</div>
                        {st.spokenSample && (
                          <div className="ss-stage-sample">"{st.spokenSample}"</div>
                        )}
                        <div className="ss-stage-branches">
                          <span className="ss-branch-pill is-yes">Yes → {formatBranchLabel(st.onYesNext)}</span>
                          <span className="ss-branch-pill is-no">No / Hesitant → {formatBranchLabel(st.onNoNext)}</span>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'fewshot' && (
            <div className="ss-fewshot-list">
              <div className="ss-info-note">
                Voice AI follows these example turns closely — locking natural tone, short sentence length &amp; zero numeric digits.
              </div>
              {canEdit && (
                <div className="ss-section-toolbar">
                  <span className="ss-sub-label">{fewShotTurns.length} example {fewShotTurns.length === 1 ? 'turn' : 'turns'}</span>
                  <button
                    type="button"
                    className="ss-mini-add-btn"
                    onClick={() => startEdit('turn', '__new__', { stage: 'General', customerSays: '', idealAgentReply: '' })}
                  >
                    <Plus size={12} /> Add Golden Turn
                  </button>
                </div>
              )}

              {editTarget?.section === 'turn' && editTarget.key === '__new__' && (
                <div className="ss-turn-pair is-editing">
                  <div className="ss-inline-edit-form">
                    <input className="ss-kb-input" placeholder="Stage / Context (e.g. Price Inquiry)" value={editTarget.draft.stage} onChange={e => patchDraft({ stage: e.target.value })} />
                    <input className="ss-kb-input" placeholder="Caller says..." value={editTarget.draft.customerSays} onChange={e => patchDraft({ customerSays: e.target.value })} />
                    <textarea className="ss-kb-textarea" rows={2} placeholder="Ideal spoken agent reply (no digits)..." value={editTarget.draft.idealAgentReply} onChange={e => patchDraft({ idealAgentReply: e.target.value })} />
                    <div className="ss-inline-edit-actions">
                      <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                      <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save Turn</button>
                    </div>
                  </div>
                </div>
              )}

              {fewShotTurns.map((t, idx) => {
                const itemKey = t.id || idx;
                const isEditing = editTarget?.section === 'turn' && editTarget.key === itemKey;
                return (
                  <div key={itemKey} className={`ss-turn-pair${isEditing ? ' is-editing' : ''}`}>
                    {isEditing ? (
                      <div className="ss-inline-edit-form">
                        <input className="ss-kb-input" placeholder="Stage / Context" value={editTarget.draft.stage} onChange={e => patchDraft({ stage: e.target.value })} />
                        <input className="ss-kb-input" placeholder="Caller says..." value={editTarget.draft.customerSays} onChange={e => patchDraft({ customerSays: e.target.value })} />
                        <textarea className="ss-kb-textarea" rows={2} placeholder="Ideal spoken agent reply..." value={editTarget.draft.idealAgentReply} onChange={e => patchDraft({ idealAgentReply: e.target.value })} />
                        <div className="ss-inline-edit-actions">
                          <button type="button" className="ss-mini-del-btn" onClick={() => deleteItem('turn', itemKey)}><Trash2 size={12} /> Delete</button>
                          <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                          <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="ss-card-top-row">
                          <div className="ss-turn-stage">{t.stage || `Example ${idx + 1}`}</div>
                          {canEdit && (
                            <button type="button" className="ss-pencil-btn" title="Edit turn" onClick={() => startEdit('turn', itemKey, t)}>
                              <Pencil size={12} />
                            </button>
                          )}
                        </div>
                        <div className="ss-turn-cust"><strong>Caller:</strong> "{t.customerSays}"</div>
                        <div className="ss-turn-agent"><strong>Agent:</strong> "{t.idealAgentReply}"</div>
                      </>
                    )}
                  </div>
                );
              })}
              {fewShotTurns.length === 0 && !editTarget && (
                <div className="ss-muted-empty">No example turns yet — click Add Golden Turn above or train in Step 2.</div>
              )}
            </div>
          )}

          {activeTab === 'rag' && (
            <div className="ss-rag-split-preview">
              <div className="ss-rag-group">
                <div className="ss-section-toolbar">
                  <h5>Facts, Model Prices &amp; Timings ({facts.length})</h5>
                  {canEdit && (
                    <button
                      type="button"
                      className="ss-mini-add-btn"
                      onClick={() => startEdit('fact', '__new__', { topic: '', target: 'kb', detail: '' })}
                    >
                      <Plus size={12} /> Add Rule / Fact
                    </button>
                  )}
                </div>

                {editTarget?.section === 'fact' && editTarget.key === '__new__' && (
                  <div className="ss-rag-row is-editing">
                    <div className="ss-inline-edit-form" style={{ width: '100%' }}>
                      <div className="ss-inline-edit-2col">
                        <input className="ss-kb-input" placeholder="Topic (e.g. Showroom Hours)" value={editTarget.draft.topic} onChange={e => patchDraft({ topic: e.target.value })} />
                        <select className="ss-kb-input" value={editTarget.draft.target} onChange={e => patchDraft({ target: e.target.value })}>
                          <option value="kb">RAG KB (Searchable)</option>
                          <option value="prompt">Core Prompt Anchor</option>
                        </select>
                      </div>
                      <textarea className="ss-kb-textarea" rows={2} placeholder="Exact fact or rule..." value={editTarget.draft.detail} onChange={e => patchDraft({ detail: e.target.value })} />
                      <div className="ss-inline-edit-actions">
                        <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                        <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save</button>
                      </div>
                    </div>
                  </div>
                )}

                {facts.slice(0, 40).map((f, idx) => {
                  const itemKey = f.id || idx;
                  const isEditing = editTarget?.section === 'fact' && editTarget.key === itemKey;
                  return (
                    <div key={itemKey} className={`ss-rag-row${isEditing ? ' is-editing' : ''}`}>
                      {isEditing ? (
                        <div className="ss-inline-edit-form" style={{ width: '100%' }}>
                          <div className="ss-inline-edit-2col">
                            <input className="ss-kb-input" placeholder="Topic" value={editTarget.draft.topic} onChange={e => patchDraft({ topic: e.target.value })} />
                            <select className="ss-kb-input" value={editTarget.draft.target} onChange={e => patchDraft({ target: e.target.value })}>
                              <option value="kb">RAG KB (Searchable)</option>
                              <option value="prompt">Core Prompt Anchor</option>
                            </select>
                          </div>
                          <textarea className="ss-kb-textarea" rows={2} placeholder="Exact detail" value={editTarget.draft.detail} onChange={e => patchDraft({ detail: e.target.value })} />
                          <div className="ss-inline-edit-actions">
                            <button type="button" className="ss-mini-del-btn" onClick={() => deleteItem('fact', itemKey)}><Trash2 size={12} /> Delete</button>
                            <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                            <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <span className={`ss-target-tag is-${f.target}`}>{f.target === 'prompt' ? 'Prompt' : 'RAG KB'}</span>
                          <div className="ss-rag-text-col">
                            <strong>{f.topic}:</strong> {f.detail}
                          </div>
                          {canEdit && (
                            <button type="button" className="ss-pencil-btn" title="Edit fact" onClick={() => startEdit('fact', itemKey, f)}>
                              <Pencil size={12} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="ss-rag-group">
                <div className="ss-section-toolbar">
                  <h5>
                    Objection Engine ({compiled?.objectionPlaybook?.customCount || 0} Script + {compiled?.objectionPlaybook?.autoSafetyCount || 0} Safety)
                  </h5>
                  {canEdit && (
                    <button
                      type="button"
                      className="ss-mini-add-btn"
                      onClick={() => startEdit('objection', '__new__', { trigger: '', response: '' })}
                    >
                      <Plus size={12} /> Add Objection
                    </button>
                  )}
                </div>

                {editTarget?.section === 'objection' && editTarget.key === '__new__' && (
                  <div className="ss-rag-row is-editing">
                    <div className="ss-inline-edit-form" style={{ width: '100%' }}>
                      <input className="ss-kb-input" placeholder="If customer says..." value={editTarget.draft.trigger} onChange={e => patchDraft({ trigger: e.target.value })} />
                      <textarea className="ss-kb-textarea" rows={2} placeholder="Ideal agent response..." value={editTarget.draft.response} onChange={e => patchDraft({ response: e.target.value })} />
                      <div className="ss-inline-edit-actions">
                        <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                        <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save</button>
                      </div>
                    </div>
                  </div>
                )}

                {objectionEntries.slice(0, 20).map((o, idx) => {
                  const itemKey = o.id || idx;
                  const isEditing = editTarget?.section === 'objection' && editTarget.key === itemKey;
                  return (
                    <div key={itemKey} className={`ss-rag-row${isEditing ? ' is-editing' : ''}`}>
                      {isEditing ? (
                        <div className="ss-inline-edit-form" style={{ width: '100%' }}>
                          <input className="ss-kb-input" placeholder="Customer Trigger" value={editTarget.draft.trigger} onChange={e => patchDraft({ trigger: e.target.value })} />
                          <textarea className="ss-kb-textarea" rows={2} placeholder="Agent Reply" value={editTarget.draft.response} onChange={e => patchDraft({ response: e.target.value })} />
                          <div className="ss-inline-edit-actions">
                            <button type="button" className="ss-mini-del-btn" onClick={() => deleteItem('objection', itemKey)}><Trash2 size={12} /> Delete</button>
                            <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                            <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <span className={`ss-target-tag ${o.source === 'custom_override' ? 'is-custom' : 'is-auto'}`}>
                            {o.source === 'custom_override' ? 'Script' : 'Safety'}
                          </span>
                          <div className="ss-rag-text-col">
                            <strong>{o.question || o.trigger}</strong>
                            <div className="ss-rag-ans">{o.answer || o.response}</div>
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              className="ss-pencil-btn"
                              title="Edit objection"
                              onClick={() => startEdit('objection', itemKey, {
                                id: o.id,
                                trigger: o.question || o.trigger || '',
                                response: o.answer || o.response || ''
                              })}
                            >
                              <Pencil size={12} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'crm' && (
            <div className="ss-crm-grid">
              <div className="ss-crm-col">
                <h5>Auto Campaign Variables ({variables.length})</h5>
                {variables.map(v => {
                  const isEditing = editTarget?.section === 'variable' && editTarget.key === v.key;
                  return (
                    <div key={v.key} className={`ss-crm-item${isEditing ? ' is-editing' : ''}`}>
                      {isEditing ? (
                        <div className="ss-inline-edit-form">
                          <input className="ss-kb-input" placeholder="Variable label" value={editTarget.draft.label} onChange={e => patchDraft({ label: e.target.value })} />
                          <input className="ss-kb-input" placeholder="Fallback when missing" value={editTarget.draft.emptyFallback} onChange={e => patchDraft({ emptyFallback: e.target.value })} />
                          <div className="ss-inline-edit-actions">
                            <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                            <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save</button>
                          </div>
                        </div>
                      ) : (
                        <div className="ss-card-top-row">
                          <div>
                            <code>{`{{${v.key}}}`}</code> — <span>{v.label}</span>
                            <small>{v.emptyFallback}</small>
                          </div>
                          {canEdit && (
                            <button type="button" className="ss-pencil-btn" title="Edit variable" onClick={() => startEdit('variable', v.key, v)}>
                              <Pencil size={12} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="ss-crm-col">
                <h5>Post-Call CRM Deliverables ({deliverables.length})</h5>
                {deliverables.map(d => {
                  const isEditing = editTarget?.section === 'deliverable' && editTarget.key === d.key;
                  return (
                    <div key={d.key} className={`ss-crm-item${isEditing ? ' is-editing' : ''}`}>
                      {isEditing ? (
                        <div className="ss-inline-edit-form">
                          <input className="ss-kb-input" placeholder="Deliverable Label" value={editTarget.draft.label} onChange={e => patchDraft({ label: e.target.value })} />
                          <input className="ss-kb-input" placeholder="Fixed options (comma-separated, optional)" value={editTarget.draft.options || ''} onChange={e => patchDraft({ options: e.target.value })} />
                          <label className="ss-inline-check">
                            <input type="checkbox" checked={Boolean(editTarget.draft.isGoal)} onChange={e => patchDraft({ isGoal: e.target.checked })} />
                            <span>Mark as Primary Call Goal</span>
                          </label>
                          <div className="ss-inline-edit-actions">
                            <button type="button" className="ss-kb-btn" onClick={() => setEditTarget(null)}><X size={12} /> Cancel</button>
                            <button type="button" className="ss-kb-btn is-primary" onClick={saveEdit}><Check size={12} /> Save</button>
                          </div>
                        </div>
                      ) : (
                        <div className="ss-card-top-row">
                          <div>
                            <strong>{d.label}</strong>
                            {d.isGoal && <span className="ss-goal-badge">Goal</span>}
                            {d.options && <small>Options: {d.options}</small>}
                          </div>
                          {canEdit && (
                            <button type="button" className="ss-pencil-btn" title="Edit deliverable" onClick={() => startEdit('deliverable', d.key, d)}>
                              <Pencil size={12} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
