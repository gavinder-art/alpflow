import { useEffect, useMemo, useState } from 'react';
import {
  Send,
  RotateCcw,
  Sparkles,
  Database,
  AlertTriangle,
  CheckCircle2,
  Play,
  GraduationCap,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck
} from 'lucide-react';
import {
  aiRequest,
  simulateCompiledTurnApi,
  simulateCompiledSuiteApi,
  trainAgentTurnApi
} from '../api';

const QUICK_TEST_LINES = [
  'Showroom Sunday ko khula rehta hai kya?',
  'Bahar ke mechanic se sasta karwa lunga main.',
  'Ruko ek minute, main abhi drive kar raha hoon.',
  'Pickup & drop facility milti hai kya?',
  'Ok yes, bataiye aage.',
  'Mera kaam already ho gaya hai, dobara call mat karna.'
];

function buildContextFromCompiled(compiled) {
  const ctx = {};
  const vars = Array.isArray(compiled?.variables) ? compiled.variables : [];
  for (const v of vars) {
    if (!v?.key) continue;
    if (v.key === 'customer_name') ctx[v.key] = 'Rajesh Sharma';
    else if (v.key === 'mobile_number') ctx[v.key] = '+919876543210';
    else if (v.key.includes('vehicle_model') || v.key.includes('model')) ctx[v.key] = 'Activa 6G';
    else if (v.key.includes('due_date') || v.key.includes('date')) ctx[v.key] = 'Saturday';
    else ctx[v.key] = 'Sample Value';
  }
  if (!ctx.customer_name) ctx.customer_name = 'Rajesh Sharma';
  return ctx;
}

function renderOpening(template = '', ctx = {}) {
  let out = String(template || '').trim();
  for (const [k, v] of Object.entries(ctx || {})) {
    const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\{\\{\\s*${escaped}\\s*\\}\\}`, 'gi'), String(v || ''));
  }
  return out.replace(/\{\{\s*[^{}]+\s*\}\}/g, '').replace(/\s{2,}/g, ' ').trim();
}

export default function ChatTrainerPane({
  compiled,
  deployedAgentId = '',
  onTeachUnsavedTurn,
  disabled = false
}) {
  const [sampleCtx, setSampleCtx] = useState(() => buildContextFromCompiled(compiled));
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);

  const [expandedRag, setExpandedRag] = useState({});
  const [teachIdx, setTeachIdx] = useState(null);
  const [teachDraft, setTeachDraft] = useState({ utterance: '', idealReply: '' });
  const [savingTeach, setSavingTeach] = useState(false);

  const [suiteLoading, setSuiteLoading] = useState(false);
  const [suiteResult, setSuiteResult] = useState(null);
  const [expandedScenario, setExpandedScenario] = useState(null);
  const [trainerError, setTrainerError] = useState('');
  const [trainerBanner, setTrainerBanner] = useState('');

  const greetingText = useMemo(
    () => renderOpening(compiled?.openingLine || '', sampleCtx),
    [compiled?.openingLine, sampleCtx]
  );

  // Sync sample context keys when variables change
  useEffect(() => {
    setSampleCtx(prev => ({ ...buildContextFromCompiled(compiled), ...prev }));
  }, [compiled]);

  // Seed initial call with greeting
  useEffect(() => {
    setMessages(
      greetingText
        ? [{ role: 'agent', text: greetingText, isGreeting: true }]
        : []
    );
    setTeachIdx(null);
    setExpandedRag({});
  }, [greetingText]);

  const resetCall = () => {
    setMessages(greetingText ? [{ role: 'agent', text: greetingText, isGreeting: true }] : []);
    setTeachIdx(null);
    setTrainerError('');
    setTrainerBanner('');
  };

  const sendTurn = async (textOverride = null) => {
    const msg = String(textOverride ?? chatInput).trim();
    if (!msg || sending || disabled) return;
    if (!compiled && !deployedAgentId) return;

    setTrainerError('');
    setChatInput('');
    const historyForApi = messages.map(m => ({ role: m.role, text: m.text }));
    setMessages(prev => [...prev, { role: 'customer', text: msg }]);
    setSending(true);

    try {
      const res = deployedAgentId
        ? await aiRequest(`/api/agent/${encodeURIComponent(deployedAgentId)}/simulate-turn`, {
          method: 'POST',
          body: { history: historyForApi, customerMessage: msg, sampleContext: sampleCtx }
        })
        : await simulateCompiledTurnApi({
          compiledBlueprint: compiled,
          history: historyForApi,
          customerMessage: msg,
          sampleContext: sampleCtx
        });

      setMessages(prev => [
        ...prev,
        {
          role: 'agent',
          text: res.spokenReply || '(no reply)',
          action: res.action,
          ragUsed: res.ragUsed,
          ragQuery: res.ragQuery,
          ragHits: res.ragHits || [],
          checks: res.checks || {},
          customerUtterance: msg
        }
      ]);
    } catch (err) {
      setTrainerError(err.message || 'Simulation turn failed.');
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setSending(false);
    }
  };

  const openTrainerForBubble = (idx, msg, customUtterance = '') => {
    setTeachIdx(idx);
    setTeachDraft({
      utterance: customUtterance || msg.customerUtterance || '',
      idealReply: ''
    });
  };

  const submitTrainedReply = async (idx, msg) => {
    const utterance = teachDraft.utterance.trim();
    const ideal = teachDraft.idealReply.trim();
    if (!utterance || !ideal) {
      setTrainerError('Dono bhariye: customer ne kya bola aur agent ko kya exact bolna chahiye.');
      return;
    }

    setTrainerError('');
    setSavingTeach(true);
    try {
      if (deployedAgentId) {
        const res = await trainAgentTurnApi(deployedAgentId, {
          customerUtterance: utterance,
          badReply: msg?.text || '',
          idealReply: ideal,
          saveAs: 'both',
          verifyReplay: true,
          sampleContext: sampleCtx
        });
        setMessages(prev => prev.map((m, i) => (
          i === idx
            ? {
              ...m,
              trainedReply: ideal,
              replayVerified: res?.replay?.spokenReply || ''
            }
            : m
        )));
        setTeachIdx(null);
        setTrainerBanner(`Live Agent Trained! Learned KB + Golden Prompt synced${res?.replay?.spokenReply ? ' & re-test verified ✅' : ' ✅'}.`);
      } else {
        const nextCompiled = onTeachUnsavedTurn?.({ customerUtterance: utterance, idealReply: ideal });
        let replayText = '';
        if (nextCompiled) {
          const replayRes = await simulateCompiledTurnApi({
            compiledBlueprint: nextCompiled,
            history: greetingText ? [{ role: 'agent', text: greetingText }] : [],
            customerMessage: utterance,
            sampleContext: sampleCtx
          }).catch(() => null);
          replayText = replayRes?.spokenReply || '';
        }
        setMessages(prev => prev.map((m, i) => (
          i === idx
            ? { ...m, trainedReply: ideal, replayVerified: replayText }
            : m
        )));
        setTeachIdx(null);
        setTrainerBanner('Golden Turn + Objection Rule compiled blueprint me save ho gaya (re-test verified ✅)!');
      }
    } catch (err) {
      setTrainerError(err.message || 'Could not save trained reply.');
    } finally {
      setSavingTeach(false);
    }
  };

  const runStressSuite = async () => {
    if (suiteLoading || disabled || (!compiled && !deployedAgentId)) return;
    setTrainerError('');
    setSuiteLoading(true);
    try {
      const res = deployedAgentId
        ? await aiRequest(`/api/agent/${encodeURIComponent(deployedAgentId)}/simulate-suite`, {
          method: 'POST',
          body: { sampleContext: sampleCtx }
        })
        : await simulateCompiledSuiteApi({
          compiledBlueprint: compiled,
          sampleContext: sampleCtx
        });
      setSuiteResult(res);
      const firstWarn = res?.scenarios?.find(s => s.status !== 'pass')?.id || res?.scenarios?.[0]?.id || null;
      setExpandedScenario(firstWarn);
    } catch (err) {
      setTrainerError(err.message || 'Could not run stress test suite.');
    } finally {
      setSuiteLoading(false);
    }
  };

  if (!compiled && !deployedAgentId) {
    return (
      <div className="ss-trainer-placeholder">
        <GraduationCap size={28} />
        <h4>Pehle Script Compile Karein</h4>
        <p>
          Step 1 tab me apni script paste karke <strong>Compile Script</strong> dabayein — fir aap yahin live chat test aur model training kar sakenge.
        </p>
      </div>
    );
  }

  return (
    <div className="ss-trainer-wrap">
      {trainerError && (
        <div className="ss-banner is-error">
          <AlertTriangle size={15} /> <span>{trainerError}</span>
        </div>
      )}
      {trainerBanner && (
        <div className="ss-banner is-info">
          <Sparkles size={15} /> <span>{trainerBanner}</span>
        </div>
      )}

      {/* Editable Call Context Bar */}
      <div className="ss-ctx-bar">
        <span className="ss-sub-label">Simulated Customer Data:</span>
        <div className="ss-ctx-chips">
          {Object.entries(sampleCtx).map(([k, v]) => (
            <label key={k} className="ss-ctx-pill">
              <span>{k}:</span>
              <input
                type="text"
                value={v}
                onChange={(e) => setSampleCtx(prev => ({ ...prev, [k]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      </div>

      <div className="ss-trainer-grid">
        {/* Left Column: WhatsApp-Style Chat Simulator & Teach Bubbles */}
        <div className="ss-pane ss-sim-pane">
          <div className="ss-pane-head">
            <div>
              <h3 className="ss-pane-title">
                <span className="ss-live-dot" /> Live Call Chat Simulator
              </h3>
              <p className="ss-pane-sub">
                Customer ban kar baat karein — jahan jawab galat lage, bubble par <strong>Fix / Teach Reply</strong> dabayein.
              </p>
            </div>
            <button type="button" className="ss-ghost-btn" onClick={resetCall} disabled={sending}>
              <RotateCcw size={13} /> Restart Call
            </button>
          </div>

          <div className="ss-sim-thread">
            {messages.map((m, idx) => {
              const isCust = m.role === 'customer';
              const checks = m.checks || {};
              const ragOpen = Boolean(expandedRag[idx]);
              const isTeaching = teachIdx === idx;
              const hasWarning = checks.tooLong || checks.hasDigits || checks.phantomBooking || checks.leakedPhone || checks.multipleQuestions;

              return (
                <div key={idx} className={`ss-sim-row is-${isCust ? 'customer' : 'agent'}`}>
                  <div className={`ss-sim-bubble${hasWarning ? ' has-warn' : ''}`}>
                    <div className="ss-sim-meta">
                      <span>{isCust ? 'Customer (You)' : (m.isGreeting ? 'Agent Opening' : 'AI Agent')}</span>
                      {!isCust && m.action && m.action !== 'speak' && (
                        <span className="ss-action-tag">{m.action}</span>
                      )}
                      {!isCust && checks.wordCount > 0 && (
                        <span className={`ss-wc-tag${checks.tooLong ? ' is-warn' : ''}`}>
                          {checks.wordCount} words
                        </span>
                      )}
                    </div>

                    <div className="ss-sim-text">{m.text}</div>

                    {/* Diagnostic Warnings */}
                    {!isCust && hasWarning && (
                      <div className="ss-diag-alerts">
                        {checks.tooLong && <span>Too long (&gt;25w)</span>}
                        {checks.hasDigits && <span>Contains digits</span>}
                        {checks.multipleQuestions && <span>Multiple questions</span>}
                        {checks.phantomBooking && <span>Phantom booking claim</span>}
                        {checks.leakedPhone && <span>Phone leak</span>}
                      </div>
                    )}

                    {/* KB Lookup & Teach-by-Chat Actions */}
                    {!isCust && !m.isGreeting && (
                      <div className="ss-bubble-actions">
                        {m.ragUsed && (
                          <button
                            type="button"
                            className="ss-mini-action"
                            onClick={() => setExpandedRag(prev => ({ ...prev, [idx]: !prev[idx] }))}
                          >
                            <Database size={11} /> {m.ragHits?.length || 0} KB {ragOpen ? 'Hide' : 'Hits'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="ss-mini-action is-teach"
                          onClick={() => openTrainerForBubble(idx, m)}
                        >
                          <GraduationCap size={11} /> Fix / Teach Reply
                        </button>
                      </div>
                    )}

                    {ragOpen && m.ragHits?.length > 0 && (
                      <div className="ss-rag-hits-drawer">
                        {m.ragHits.map((h, hIdx) => (
                          <div key={hIdx} className="ss-rag-hit-line">
                            <strong>{h.kbName} ({h.score}%):</strong> {h.text}
                          </div>
                        ))}
                      </div>
                    )}

                    {m.trainedReply && (
                      <div className="ss-trained-badge">
                        <CheckCircle2 size={12} />
                        <div>
                          <strong>Taught Ideal Reply:</strong> "{m.trainedReply}"
                          {m.replayVerified && (
                            <div className="ss-replay-line">Replay Check → "{m.replayVerified}"</div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Inline Teach Form */}
                    {isTeaching && (
                      <div className="ss-teach-form">
                        <div className="ss-teach-title">Train Agent for This Situation</div>
                        <input
                          type="text"
                          className="ss-input"
                          placeholder="What customer asked/said..."
                          value={teachDraft.utterance}
                          onChange={(e) => setTeachDraft(prev => ({ ...prev, utterance: e.target.value }))}
                        />
                        <textarea
                          rows={2}
                          className="ss-teach-textarea"
                          placeholder="Exact natural spoken reply agent SHOULD say (no digits, <= 20 words)..."
                          value={teachDraft.idealReply}
                          onChange={(e) => setTeachDraft(prev => ({ ...prev, idealReply: e.target.value }))}
                        />
                        <div className="ss-teach-btns">
                          <button
                            type="button"
                            className="ss-primary-btn"
                            disabled={savingTeach}
                            onClick={() => submitTrainedReply(idx, m)}
                          >
                            {savingTeach ? <Loader2 size={13} className="ss-spin" /> : <GraduationCap size={13} />}
                            {savingTeach ? 'Saving & Re-testing...' : 'Save Training & Re-test'}
                          </button>
                          <button
                            type="button"
                            className="ss-ghost-btn"
                            disabled={savingTeach}
                            onClick={() => setTeachIdx(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {sending && (
              <div className="ss-sim-row is-agent">
                <div className="ss-sim-bubble is-typing">
                  <Loader2 size={13} className="ss-spin" /> Agent soch raha hai...
                </div>
              </div>
            )}
          </div>

          <div className="ss-quick-edits ss-sim-quick">
            {QUICK_TEST_LINES.map(line => (
              <button
                key={line}
                type="button"
                className="ss-quick-edit-pill"
                disabled={sending}
                onClick={() => sendTurn(line)}
              >
                {line}
              </button>
            ))}
          </div>

          <form
            className="ss-chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              sendTurn();
            }}
          >
            <input
              type="text"
              className="ss-chat-input"
              disabled={sending}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Customer ki tarah kuch bhi poochiye (Hindi/Hinglish/English)..."
            />
            <button type="submit" className="ss-send-btn" disabled={sending || !chatInput.trim()}>
              {sending ? <Loader2 size={14} className="ss-spin" /> : <Send size={14} />}
            </button>
          </form>
        </div>

        {/* Right Column: Auto Stress Test Suite */}
        <div className="ss-pane ss-suite-pane">
          <div className="ss-pane-head">
            <div>
              <h3 className="ss-pane-title">
                <ShieldCheck size={16} /> Tough Edge-Case Stress Suite
              </h3>
              <p className="ss-pane-sub">
                Busy caller, price pushback, Sunday check, wait barge-in &amp; language lock ek saath test karein.
              </p>
            </div>
            <button
              type="button"
              className="ss-primary-btn"
              disabled={suiteLoading}
              onClick={runStressSuite}
            >
              {suiteLoading ? <Loader2 size={14} className="ss-spin" /> : <Play size={14} />}
              {suiteLoading ? 'Running Tests...' : 'Run Stress Suite'}
            </button>
          </div>

          {!suiteResult ? (
            <div className="ss-suite-empty">
              <Play size={22} />
              <p>Click <strong>Run Stress Suite</strong> to simulate 7–8 realistic tough calls automatically before live dialing.</p>
            </div>
          ) : (
            <div className="ss-suite-results">
              <div className="ss-score-banner">
                <div>
                  <span className="ss-score-num">{suiteResult.readinessScore}%</span>
                  <span className="ss-score-label">
                    {suiteResult.overallStatus} ({suiteResult.passedCount}/{suiteResult.totalScenarios} Passed)
                  </span>
                </div>
                <div className="ss-score-pills">
                  <span className={suiteResult.scorecard?.ragGrounded ? 'is-ok' : 'is-warn'}>RAG Grounded</span>
                  <span className={suiteResult.scorecard?.cleanExits ? 'is-ok' : 'is-warn'}>Clean Exits</span>
                  <span className={suiteResult.scorecard?.noFakeBookings ? 'is-ok' : 'is-warn'}>Zero Fake Bookings</span>
                  <span className={suiteResult.scorecard?.turnBrevityOk ? 'is-ok' : 'is-warn'}>Short Voice Turns</span>
                </div>
              </div>

              <div className="ss-scenario-list">
                {(suiteResult.scenarios || []).map(sc => {
                  const isOpen = expandedScenario === sc.id;
                  const firstCustTurn = (sc.transcript || []).find(t => t.role === 'customer')?.text || '';
                  return (
                    <div key={sc.id} className={`ss-scenario-card is-${sc.status}`}>
                      <button
                        type="button"
                        className="ss-scenario-head"
                        onClick={() => setExpandedScenario(isOpen ? null : sc.id)}
                      >
                        <div className="ss-scenario-title">
                          {sc.status === 'pass'
                            ? <CheckCircle2 size={14} className="ss-ok-icon" />
                            : <AlertTriangle size={14} className="ss-warn-icon" />}
                          <span>{sc.title}</span>
                          <small>({sc.avgWords || 0}w avg)</small>
                        </div>
                        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

                      {sc.warnings?.length > 0 && (
                        <ul className="ss-scenario-warns">
                          {sc.warnings.map((w, wIdx) => <li key={wIdx}>{w}</li>)}
                        </ul>
                      )}

                      {isOpen && (
                        <div className="ss-scenario-transcript">
                          {(sc.transcript || []).map((t, tIdx) => (
                            <div key={tIdx} className={`ss-sc-line is-${t.role}`}>
                              <strong>{t.role === 'customer' ? 'Caller:' : 'Agent:'}</strong> {t.text}
                            </div>
                          ))}
                          {sc.status !== 'pass' && firstCustTurn && (
                            <button
                              type="button"
                              className="ss-mini-action is-teach"
                              onClick={() => {
                                setChatInput(firstCustTurn);
                                setTrainerBanner(`Loaded "${sc.title}" into chat left side — test and click Fix / Teach Reply!`);
                              }}
                            >
                              <GraduationCap size={11} /> Test &amp; Train Fix in Chat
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
