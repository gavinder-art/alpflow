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
  Sparkles
} from 'lucide-react';

const XRAY_TABS = [
  { id: 'flow', label: 'State Flow', icon: GitBranch },
  { id: 'fewshot', label: 'Golden Turns', icon: MessageCircle },
  { id: 'rag', label: 'Objections & KB', icon: Database },
  { id: 'crm', label: 'Vars & CRM', icon: Tags }
];

export default function CompiledXRayPane({
  compiled,
  onUpdateOpeningLine,
  onApplyGapChip,
  language = 'Hindi',
  disabled = false
}) {
  const [activeTab, setActiveTab] = useState('flow');
  const [showAudit, setShowAudit] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [customGapDrafts, setCustomGapDrafts] = useState({});
  const openingInputRef = useRef(null);

  if (!compiled) {
    return (
      <div className="ss-pane ss-xray-pane is-empty">
        <div className="ss-xray-empty-box">
          <div className="ss-empty-icon"><Sparkles size={24} /></div>
          <h4>Live Script &amp; Auto-RAG X-Ray</h4>
          <p>
            Left side me apni script, vehicle models, Excel price sheet, aur objections paste karke <strong>Compile Script</strong> dabayein.
          </p>
          <div className="ss-empty-grid">
            <div className="ss-empty-tile">
              <span className="ss-empty-step">01</span>
              <strong>Verbatim Opening</strong>
              <small>Exact first line lock + cursor <code>{'{{variables}}'}</code></small>
            </div>
            <div className="ss-empty-tile">
              <span className="ss-empty-step">02</span>
              <strong>Non-Linear State Flow</strong>
              <small>Natural step transitions + Sarvam Golden Turns</small>
            </div>
            <div className="ss-empty-tile">
              <span className="ss-empty-step">03</span>
              <strong>Auto Price &amp; Objections RAG</strong>
              <small>Excel tables, models &amp; objections khud split honge</small>
            </div>
            <div className="ss-empty-tile">
              <span className="ss-empty-step">04</span>
              <strong>12-Point Telephony Guard</strong>
              <small>Zero digits in voice + 1-click Gap Chips</small>
            </div>
          </div>
          <div className="ss-empty-tip">
            Tip: Agar kisi specific vehicles par lock lagana ho to script me likh dein: <code>Strictly sell only: Activa 125, Shine 125</code>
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

  return (
    <div className="ss-pane ss-xray-pane">
      {/* Header + 12-Point Guardrail Score */}
      <div className="ss-pane-head">
        <div>
          <h3 className="ss-pane-title">
            <ShieldCheck size={16} /> Compiled Blueprint X-Ray
          </h3>
          <p className="ss-pane-sub">
            Live structured blueprint auto-extracted from your script.
          </p>
        </div>

        <button
          type="button"
          className={`ss-audit-pill${gaps.some(g => g.severity === 'high') ? ' is-warn' : ' is-ready'}`}
          onClick={() => setShowAudit(prev => !prev)}
        >
          {audit.score} Guardrails
          {showAudit ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {/* Micro KPI Tiles */}
      <div className="ss-kpi-strip">
        <div className="ss-kpi-tile">
          <span className="ss-kpi-val">{stats.stagesCount || flowStages.length}</span>
          <span className="ss-kpi-lbl">Flow Stages</span>
        </div>
        <div className="ss-kpi-tile">
          <span className="ss-kpi-val">{stats.priceModelsCount || stats.kbFactsCount || facts.length}</span>
          <span className="ss-kpi-lbl">{stats.priceModelsCount ? 'Model Prices in KB' : 'KB Facts'}</span>
        </div>
        <div className="ss-kpi-tile">
          <span className="ss-kpi-val">{stats.totalObjectionPairsCount || objectionEntries.length}</span>
          <span className="ss-kpi-lbl">Objections (RAG)</span>
        </div>
        <div className="ss-kpi-tile">
          <span className="ss-kpi-val">{stats.fewShotCount || fewShotTurns.length}</span>
          <span className="ss-kpi-lbl">Golden Turns</span>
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

      {/* Interactive 1-Click Gap Chips (only shown when genuinely needed!) */}
      {gaps.length > 0 && (
        <div className="ss-gaps-box">
          <div className="ss-gaps-head">
            <AlertTriangle size={14} />
            <span>
              <strong>{gaps.length} Missing Operational {gaps.length === 1 ? 'Detail' : 'Details'}</strong> — 1 click me fix karein (zero form!):
            </span>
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
                  placeholder="Ya apna exact rule likh kar Enter dabayein..."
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

      {/* Verbatim Opening Line Card */}
      <div className="ss-opener-card">
        <div className="ss-opener-top">
          <span className="ss-opener-label">
            <Lock size={12} /> Opening Line (<code>first_message</code> locked verbatim)
          </span>
          <button type="button" className="ss-listen-btn" onClick={toggleListen}>
            {speaking ? <Square size={12} /> : <Volume2 size={12} />}
            {speaking ? 'Stop' : 'Listen'}
          </button>
        </div>
        <input
          ref={openingInputRef}
          type="text"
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
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={13} /> {tab.label}
            </button>
          );
        })}
      </div>

      <div className="ss-xray-body">
        {activeTab === 'flow' && (
          <div className="ss-stage-list">
            {flowStages.map((st, idx) => (
              <div key={st.id || idx} className="ss-stage-card">
                <div className="ss-stage-head">
                  <span className="ss-stage-num">{idx + 1}</span>
                  <strong>{st.title}</strong>
                </div>
                <div className="ss-stage-goal">{st.goal}</div>
                {st.spokenSample && (
                  <div className="ss-stage-sample">"{st.spokenSample}"</div>
                )}
                <div className="ss-stage-branches">
                  <span className="is-yes">Yes → {st.onYesNext}</span>
                  <span className="is-no">No / Hesitant → {st.onNoNext}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'fewshot' && (
          <div className="ss-fewshot-list">
            <div className="ss-info-note">
              Sarvam 105B copies exact conversation patterns literally — these golden turns lock tone, short sentence length &amp; zero digits.
            </div>
            {fewShotTurns.map((t, idx) => (
              <div key={t.id || idx} className="ss-turn-pair">
                <div className="ss-turn-stage">{t.stage || `Example ${idx + 1}`}</div>
                <div className="ss-turn-cust"><strong>Caller:</strong> "{t.customerSays}"</div>
                <div className="ss-turn-agent"><strong>Agent:</strong> "{t.idealAgentReply}"</div>
              </div>
            ))}
            {fewShotTurns.length === 0 && (
              <div className="ss-muted-empty">No example turns extracted yet — paste Customer/Agent turns or use Train-by-Chat after compile.</div>
            )}
          </div>
        )}

        {activeTab === 'rag' && (
          <div className="ss-rag-split-preview">
            <div className="ss-rag-group">
              <h5>Auto Facts, Model Prices &amp; Timings ({facts.length})</h5>
              {facts.slice(0, 30).map(f => (
                <div key={f.id} className="ss-rag-row">
                  <span className={`ss-target-tag is-${f.target}`}>{f.target === 'prompt' ? 'Prompt' : 'RAG KB'}</span>
                  <div>
                    <strong>{f.topic}:</strong> {f.detail}
                  </div>
                </div>
              ))}
            </div>
            <div className="ss-rag-group">
              <h5>
                Objection Engine ({compiled?.objectionPlaybook?.customCount || 0} Script Custom + {compiled?.objectionPlaybook?.autoSafetyCount || 0} Auto Safety)
              </h5>
              {objectionEntries.slice(0, 12).map((o, idx) => (
                <div key={o.id || idx} className="ss-rag-row">
                  <span className={`ss-target-tag ${o.source === 'custom_override' ? 'is-custom' : 'is-auto'}`}>
                    {o.source === 'custom_override' ? 'Script' : 'Safety'}
                  </span>
                  <div>
                    <strong>{o.question || o.trigger}</strong>
                    <div className="ss-rag-ans">{o.answer || o.response}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'crm' && (
          <div className="ss-crm-grid">
            <div className="ss-crm-col">
              <h5>Auto Campaign Variables ({variables.length})</h5>
              {variables.map(v => (
                <div key={v.key} className="ss-crm-item">
                  <code>{`{{${v.key}}}`}</code> — <span>{v.label}</span>
                  <small>{v.emptyFallback}</small>
                </div>
              ))}
            </div>
            <div className="ss-crm-col">
              <h5>Post-Call CRM Deliverables ({deliverables.length})</h5>
              {deliverables.map(d => (
                <div key={d.key} className="ss-crm-item">
                  <strong>{d.label}</strong>
                  {d.isGoal && <span className="ss-goal-badge">Goal</span>}
                  {d.options && <small>Options: {d.options}</small>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
